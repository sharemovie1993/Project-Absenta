import { prisma } from '@/utils/prisma';
import { Prisma } from '@prisma/client';
import { getRedisConnection } from '@/infra/redis/redisClient';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { getTenantTimezone } from '@/utils/timezone.utils';
import { CbtSettingsService } from './cbt-settings.service';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import {
  CbtScoringEngine,
  normalizeJenisSoal,
  type CbtScoringRuleItem,
} from '../helpers/cbt-scoring.engine';
import crypto from 'crypto';

export class CbtJadwalService {
  private static formatLocalDateKey(dt: Date | string, timezone: string): string {
    const d = typeof dt === 'string' ? new Date(dt) : dt;
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    } catch {
      return d.toISOString().split('T')[0];
    }
  }

  private static parseTingkatInt(raw?: string | number | null): number | null {
    if (raw === undefined || raw === null || raw === '') return null;
    const s = String(raw).trim().toUpperCase();
    const roman: Record<string, number> = {
      I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6,
      VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13,
    };
    if (roman[s]) return roman[s];
    const n = Number(s);
    return Number.isInteger(n) ? n : null;
  }

  private static async invalidateScheduleCaches(
    tenantId: string,
    schedules: Array<{ id?: string; token_ujian?: string | null; target_kelas_ids?: any }>,
    options?: {
      preserveBundles?: boolean;
      reason?: string;
      status?: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';
    }
  ) {
    try {
      const { CbtTestEngineService } = await import('./cbt-test-engine.service');
      const { clearDashboardActionHubCache } = await import('../../dashboard/services/sub/dashboard-action-hub.service');
      CbtTestEngineService.invalidateClassExamsCache(tenantId);
      clearDashboardActionHubCache(tenantId);
    } catch {}

    const jadwalIds = new Set<string>();
    const kelasIds = new Set<string>();
    for (const s of schedules || []) {
      if (s.id) jadwalIds.add(String(s.id));
      let parsedKelasIds: unknown = s.target_kelas_ids;
      if (typeof parsedKelasIds === 'string') {
        try {
          parsedKelasIds = JSON.parse(parsedKelasIds);
        } catch {
          parsedKelasIds = [];
        }
      }
      if (Array.isArray(parsedKelasIds)) {
        for (const kid of parsedKelasIds) {
          if (typeof kid === 'string' && kid.trim()) {
            kelasIds.add(kid.trim());
          }
        }
      }
    }

    const statePayload = {
      tenant_id: tenantId,
      reason: options?.reason || 'schedule_changed',
      jadwal_ids: Array.from(jadwalIds),
      target_kelas_ids: Array.from(kelasIds),
      ...(options?.status ? { status: options.status } : {}),
      timestamp: Date.now(),
    };

    const redis = getRedisConnection();
    if (!redis) {
      try {
        const { emitLocalCbtStateUpdate } = await import('../../../infra/realtime/socket.events');
        emitLocalCbtStateUpdate(statePayload);
      } catch {}
      return;
    }

    for (const s of schedules || []) {
      if (s.id) {
        if (!options?.preserveBundles) {
          await redis.del(`cbt:${tenantId}:bundle:${s.id}`).catch(() => null);
          if (s.token_ujian) {
            await redis.del(`cbt:${tenantId}:token:${s.token_ujian}`).catch(() => null);
          }
        }
        await redis.del(`cbt:${tenantId}:jadwal-entry:${s.id}`).catch(() => null);
      }
    }
    for (const kid of kelasIds) {
      await redis.del(`cbt:${tenantId}:my-exams-meta:${kid}`).catch(() => null);
    }
    await redis
      .publish('events:cbt_state_update', JSON.stringify(statePayload))
      .catch(() => null);
  }
  /**
   * Menghasilkan 6 karakter token acak (tanpa karakter ambigu seperti 0/O, 1/I)
   */
  static generateToken(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let token = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      token += chars[bytes[i] % chars.length];
    }
    return token;
  }

  /**
   * Mengambil daftar Jadwal Ujian dengan paginasi dan filter
   */
  static async list(tenantId: string, query: any) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(2000, Math.max(1, Number(query.limit || 10)));
    const skip = (page - 1) * limit;

    const andConditions: Prisma.CbtJadwalUjianWhereInput[] = [
      { tenant_id: tenantId },
    ];

    if (query.status) {
      andConditions.push({ status: query.status });
    }
    if (query.bank_soal_id) {
      andConditions.push({ bank_soal_id: query.bank_soal_id });
    }
    if (query.tahun_pelajaran_id) {
      andConditions.push({ tahun_pelajaran_id: query.tahun_pelajaran_id });
    }
    if (query.semester_id) {
      andConditions.push({ semester_id: query.semester_id });
    }
    if (query.guru_id) {
      // Dapatkan penugasan kelas dan mapel guru (UnitPengajaran, JadwalKBM, maupun GuruMapel)
      const [assignedGuruMapel, assignedUnits, delegatedJadwals] = await Promise.all([
        prisma.guruMapel.findMany({
          where: { tenant_id: tenantId, guru_id: query.guru_id },
          select: { mapel_id: true, kelas_id: true },
        }),
        prisma.unitPengajaran.findMany({
          where: { tenant_id: tenantId, guru_id: query.guru_id, is_active: true },
          select: { mapel_id: true, kelas_id: true },
        }),
        prisma.jadwalKBM.findMany({
          where: {
            tenant_id: tenantId,
            OR: [{ guru_id: query.guru_id }, { guru_pelaksana_id: query.guru_id }],
          },
          select: { mapel_id: true, kelas_id: true },
        }),
      ]);

      const orConditions: Prisma.CbtJadwalUjianWhereInput[] = [
        {
          setting_keamanan: {
            path: ['created_by_guru_id'],
            equals: query.guru_id,
          },
        },
        {
          setting_keamanan: {
            path: ['guru_mapel_id'],
            equals: query.guru_id,
          },
        },
      ];

      const seenPair = new Set<string>();
      const allAssignedKelasIds = new Set<string>();
      const mapelsWithClassScope = new Set<string>();
      const mapelsWithoutClassScope = new Set<string>();

      const collectPairs = (rows: Array<{ mapel_id?: string | null; kelas_id?: string | null }>) => {
        for (const row of rows) {
          if (row.kelas_id) {
            allAssignedKelasIds.add(row.kelas_id);
          }
          if (!row.mapel_id) continue;
          if (row.kelas_id) {
            mapelsWithClassScope.add(row.mapel_id);
            const key = `${row.mapel_id}::${row.kelas_id}`;
            if (!seenPair.has(key)) {
              seenPair.add(key);
              orConditions.push({
                BankSoal: { mapel_id: row.mapel_id },
                target_kelas_ids: { array_contains: [row.kelas_id] },
              });
            }
          } else {
            mapelsWithoutClassScope.add(row.mapel_id);
          }
        }
      };

      collectPairs(assignedUnits);
      collectPairs(delegatedJadwals);
      collectPairs(assignedGuruMapel);

      // Pastikan guru penerima share (Kontributor Bank Soal) tetap melihat sesi ujian & remedial
      // untuk kelas binaannya, termasuk bila mapel_id Bank Soal shared berbeda atau dibuat rekan MGMP.
      if (allAssignedKelasIds.size > 0) {
        for (const kelasId of allAssignedKelasIds) {
          orConditions.push({
            BankSoal: {
              Kontributor: { some: { guru_id: query.guru_id, tenant_id: tenantId } },
            },
            target_kelas_ids: { array_contains: [kelasId] },
          });
        }
      } else {
        orConditions.push({
          BankSoal: {
            Kontributor: { some: { guru_id: query.guru_id, tenant_id: tenantId } },
          },
        });
      }

      // Fallback hanya jika mapel di GuruMapel belum punya pemetaan kelas sama sekali di UnitPengajaran/JadwalKBM
      for (const mapelId of mapelsWithoutClassScope) {
        if (!mapelsWithClassScope.has(mapelId)) {
          orConditions.push({
            BankSoal: { mapel_id: mapelId },
          });
        }
      }

      andConditions.push({
        OR: orConditions,
      });
    }
    if (query.event_id && query.include_all_events !== 'true') {
      andConditions.push({
        OR: [
          {
            setting_keamanan: {
              path: ['event_id'],
              equals: query.event_id,
            },
          },
          {
            BankSoal: {
              event_id: query.event_id,
            },
          },
        ],
      });
    }
    if (query.pengawas_guru_id) {
      // Meja Pengawas murni untuk sesi orkestrasi kepanitiaan ujian sekolah, kecualikan sesi remedial/susulan
      andConditions.push({
        NOT: {
          nama_sesi: { contains: '[REMEDIAL', mode: 'insensitive' },
        },
      });
      if (query.include_all_events !== 'true' && !query.event_id) {
        const activeEvent = await CbtSettingsService.getActiveEvent(tenantId);
        const targetEventId = activeEvent?.id;
        if (targetEventId) {
          andConditions.push({
            OR: [
              {
                setting_keamanan: {
                  path: ['event_id'],
                  equals: targetEventId,
                },
              },
              {
                BankSoal: {
                  event_id: targetEventId,
                },
              },
            ],
          });
        }
      }
      andConditions.push({
        OR: [
          {
            setting_keamanan: {
              path: ['pengawas_1_id'],
              equals: query.pengawas_guru_id,
            },
          },
          {
            setting_keamanan: {
              path: ['pengawas_2_id'],
              equals: query.pengawas_guru_id,
            },
          },
          {
            setting_keamanan: {
              path: ['proktor_id'],
              equals: query.pengawas_guru_id,
            },
          },
        ],
      });
    }
    if (query.search) {
      andConditions.push({
        OR: [
          { nama_sesi: { contains: query.search, mode: 'insensitive' } },
          { token_ujian: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.CbtJadwalUjianWhereInput =
      andConditions.length === 1 ? andConditions[0] : { AND: andConditions };

    const [total, rawItems] = await Promise.all([
      prisma.cbtJadwalUjian.count({ where }),
      prisma.cbtJadwalUjian.findMany({
        where,
        skip,
        take: limit,
        orderBy: { tanggal_mulai: query.sort_direction === 'asc' ? 'asc' : 'desc' },
        include: {
          BankSoal: {
            select: {
              id: true,
              event_id: true,
              guru_id: true,
              kode_bank: true,
              judul: true,
              tingkat: true,
              jumlah_soal: true,
              mapel_id: true,
              unit_pengajaran_id: true,
              tahun_pelajaran_id: true,
              semester_id: true,
              Mapel: { select: { id: true, nama_mapel: true } },
              Guru: { select: { id: true, nama_guru: true, nip: true } },
              UnitPengajaran: {
                select: {
                  id: true,
                  nama_unit: true,
                  guru_id: true,
                  Guru: { select: { id: true, nama_guru: true } },
                },
              },
              Kontributor: {
                select: { guru_id: true, unit_pengajaran_id: true },
              },
            },
          },
          TahunPelajaran: { select: { id: true, tahun: true, is_active: true } },
          Semester: { select: { id: true, nama_semester: true, is_active: true } },
          _count: { select: { Peserta: true } },
        },
      }),
    ]);

    const mapelIds = Array.from(new Set(rawItems.map((it) => it.BankSoal?.mapel_id).filter(Boolean) as string[]));
    const collabGm = mapelIds.length > 0
      ? await prisma.guruMapel.findMany({
          where: { tenant_id: tenantId, mapel_id: { in: mapelIds }, teaching_mode: 'COLLABORATION' },
          select: { mapel_id: true, tahun_pelajaran_id: true, semester_id: true },
        })
      : [];

    const redis = getRedisConnection();
    const prefetchCounts = new Map<string, number>();
    if (redis && rawItems.length > 0) {
      try {
        const pipe = redis.pipeline();
        rawItems.forEach((it) => pipe.scard(`cbt:${tenantId}:prefetched:${it.id}`));
        const resArr = await pipe.exec();
        if (Array.isArray(resArr)) {
          resArr.forEach((r: any, idx: number) => {
            if (!r[0] && typeof r[1] === 'number') {
              prefetchCounts.set(rawItems[idx].id, r[1]);
            }
          });
        }
      } catch {}
    }

    // Hitung jumlah siswa terdaftar (target_siswa_count) & status peserta (finished/in_progress/disqualified) per jadwal
    const jadwalIds = rawItems.map((it) => it.id);
    const allTargetKelasIds = Array.from(
      new Set(
        rawItems.flatMap((it) =>
          Array.isArray(it.target_kelas_ids) ? (it.target_kelas_ids as string[]).filter(Boolean) : []
        )
      )
    );

    const statusCountsByJadwal = new Map<
      string,
      { finished: number; inProgress: number; disqualified: number }
    >();
    const activeSiswaByKelas = new Map<string, number>();

    if (jadwalIds.length > 0) {
      const [pesertaGroups, kelasGroups] = await Promise.all([
        prisma.cbtPesertaUjian.groupBy({
          by: ['jadwal_ujian_id', 'status'],
          where: {
            tenant_id: tenantId,
            jadwal_ujian_id: { in: jadwalIds },
          },
          _count: { _all: true },
        }),
        allTargetKelasIds.length > 0
          ? prisma.siswa.groupBy({
              by: ['kelas_id'],
              where: {
                tenant_id: tenantId,
                kelas_id: { in: allTargetKelasIds },
                status: 'AKTIF',
              },
              _count: { _all: true },
            })
          : Promise.resolve([]),
      ]);

      for (const row of pesertaGroups) {
        const cur = statusCountsByJadwal.get(row.jadwal_ujian_id) || {
          finished: 0,
          inProgress: 0,
          disqualified: 0,
        };
        const c = row._count._all || 0;
        if (row.status === 'FINISHED') cur.finished += c;
        else if (row.status === 'IN_PROGRESS') cur.inProgress += c;
        else if (row.status === 'DISQUALIFIED') cur.disqualified += c;
        statusCountsByJadwal.set(row.jadwal_ujian_id, cur);
      }

      for (const row of kelasGroups as any[]) {
        if (row.kelas_id) {
          activeSiswaByKelas.set(row.kelas_id, row._count._all || 0);
        }
      }
    }

    const items = rawItems.map((it) => {
      const bank = it.BankSoal;
      const isCollabMapel = Boolean(
        bank?.mapel_id &&
          collabGm.some(
            (gm) =>
              gm.mapel_id === bank.mapel_id &&
              (!it.tahun_pelajaran_id || gm.tahun_pelajaran_id === it.tahun_pelajaran_id)
          )
      );
      const isKuisUnit = Boolean(bank?.unit_pengajaran_id);
      const unitNama = bank?.UnitPengajaran?.nama_unit || null;
      const baseMapel = bank?.Mapel?.nama_mapel || '-';
      const isKolaborasiResmi = !isKuisUnit && isCollabMapel;

      const sec = (it.setting_keamanan as any) || {};
      const explicitTargetSiswa = Array.isArray(sec.target_siswa_ids) ? sec.target_siswa_ids.length : 0;
      const kelasList = Array.isArray(it.target_kelas_ids) ? (it.target_kelas_ids as string[]) : [];
      const enrolledFromKelas = kelasList.reduce((acc, kid) => acc + (activeSiswaByKelas.get(kid) || 0), 0);
      const targetSiswaCount = explicitTargetSiswa > 0 ? explicitTargetSiswa : enrolledFromKelas;
      const st = statusCountsByJadwal.get(it.id) || { finished: 0, inProgress: 0, disqualified: 0 };
      const effectiveTarget = Math.max(targetSiswaCount, st.finished + st.inProgress + st.disqualified);
      const remainingCount = Math.max(0, effectiveTarget - st.finished);

      return {
        ...it,
        prefetched_count: prefetchCounts.get(it.id) || 0,
        target_siswa_count: effectiveTarget,
        finished_count: st.finished,
        in_progress_count: st.inProgress,
        disqualified_count: st.disqualified,
        remaining_count: remainingCount,
        is_kolaborasi: isKolaborasiResmi,
        kolaborasi_badge: isKolaborasiResmi ? 'Kolaborasi' : null,
        display_mapel: isKuisUnit && unitNama ? `${baseMapel} — ${unitNama}` : baseMapel,
        unit_nama: unitNama,
      };
    });

    return {
      items,
      pagination: {
        page,
        limit,
        totalItems: total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Mengambil detail Jadwal Ujian
   */
  static async getById(tenantId: string, id: string) {
    const jadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        BankSoal: {
          include: {
            Mapel: { select: { nama_mapel: true, kode_mapel: true } },
            Guru: { select: { nama_guru: true, nip: true } },
            UnitPengajaran: {
              select: {
                id: true,
                nama_unit: true,
                guru_id: true,
                target_sumatif_slot: true,
                Guru: { select: { id: true, nama_guru: true } },
              },
            },
            Kontributor: {
              select: { guru_id: true, unit_pengajaran_id: true },
            },
            Soal: {
              select: {
                id: true,
                nomor_urut: true,
                jenis_soal: true,
                konten_pertanyaan: true,
                gambar_stimulus_url: true,
                opsi_jawaban_json: true,
                kunci_jawaban: true,
                bobot: true,
              },
              orderBy: { nomor_urut: 'asc' },
            },
          },
        },
        TahunPelajaran: { select: { id: true, tahun: true, is_active: true } },
        Semester: { select: { id: true, nama_semester: true, is_active: true } },
        _count: { select: { Peserta: true } },
      },
    });

    if (!jadwal) {
      throw new Error('Jadwal ujian tidak ditemukan');
    }

    return jadwal;
  }

  /**
   * Membuat Jadwal Ujian baru
   */
  static async create(tenantId: string, data: any, userRole?: string) {
    const isRemedial = Boolean(data.setting_keamanan?.is_remedial);

    // 1. Guard Kunci Jadwal Guru Mandiri saat Event Massal Aktif
    // Catatan: Remedial dikecualikan agar guru tetap bisa membuka sesi remedial siswa binaan
    const normalizedRole = (userRole || '').toUpperCase();
    if (normalizedRole === 'GURU' && !isRemedial) {
      const activeEvent = await CbtSettingsService.getActiveEvent(tenantId);
      if (activeEvent && activeEvent.lock_teacher_scheduling) {
        throw new Error(
          `Pembuatan jadwal ujian mandiri guru dikunci selama event ujian massal (${activeEvent.nama_event}) berlangsung. Silakan hubungi Panitia CBT / Bidang Kurikulum.`
        );
      }
    }

    // Pastikan bank soal valid dan memiliki butir soal
    const bankSoal = await prisma.cbtBankSoal.findFirst({
      where: { id: data.bank_soal_id, tenant_id: tenantId },
      include: { _count: { select: { Soal: true } } },
    });

    if (!bankSoal) {
      throw new Error('Bank soal tidak ditemukan');
    }
    // Catatan: Memperbolehkan penjadwalan ujian lebih awal meskipun naskah butir soal
    // masih dalam proses penyusunan oleh guru (cangkang draft bank soal).
    // Validasi kelengkapan soal ditegakkan saat siswa mulai mengerjakan ujian di test-engine.

    // 2. Guard Deteksi Bentrok Jadwal Kelas (Overlap Schedule Guard)
    // Sesi remedial dikecualikan dari bentrok karena berjalan asinkron/fleksibel khusus siswa remedial
    const newStart = new Date(data.tanggal_mulai);
    const newEnd = new Date(data.tanggal_selesai);
    const targetKelas: string[] = Array.isArray(data.target_kelas_ids) ? data.target_kelas_ids : [];

    if (targetKelas.length > 0 && !data.bypass_overlap_guard && !isRemedial) {
      const conflictingJadwals = await prisma.cbtJadwalUjian.findMany({
        where: {
          tenant_id: tenantId,
          status: { in: ['DRAFT', 'ACTIVE', 'PAUSED'] },
          tanggal_mulai: { lt: newEnd },
          tanggal_selesai: { gt: newStart },
        },
        select: {
          id: true,
          nama_sesi: true,
          target_kelas_ids: true,
          BankSoal: { select: { judul: true, kode_bank: true } },
        },
      });

      for (const conf of conflictingJadwals) {
        const confKelas: string[] = Array.isArray(conf.target_kelas_ids) ? (conf.target_kelas_ids as string[]) : [];
        const hasOverlapClass = targetKelas.some((kId) => confKelas.includes(kId));
        if (hasOverlapClass) {
          throw new Error(
            `Jadwal ujian bentrok dengan sesi '${conf.nama_sesi}' (${conf.BankSoal?.judul || conf.BankSoal?.kode_bank || 'Ujian Lain'}) untuk kelas binaan pada rentang jam tersebut.`
          );
        }
      }
    }

    let eventCustomToken: string | null = null;
    const reqEventId = (data.setting_keamanan as any)?.event_id;
    if (!data.token_ujian && reqEventId) {
      const ev = await prisma.cbtEvent.findFirst({
        where: { tenant_id: tenantId, id: String(reqEventId) },
        select: { custom_token: true },
      });
      if (ev?.custom_token) eventCustomToken = ev.custom_token;
    }

    const token = data.token_ujian
      ? String(data.token_ujian).trim().toUpperCase()
      : eventCustomToken || this.generateToken();

    // ── BEHAVIOR KHUSUS SESI REMEDIAL & SUSULAN ──
    // Sesi yang dibuat dari remedial otomatis diaktifkan (status: 'ACTIVE')
    // agar guru tidak perlu mengaktifkannya secara manual, dan siswa bisa langsung mulai ujian.
    const initialStatus = isRemedial || data.status === 'ACTIVE' ? 'ACTIVE' : (data.status as any) || 'DRAFT';
    const waktuAktif = initialStatus === 'ACTIVE' ? new Date() : null;

    // Sanitasi setting_keamanan: Sesi remedial TIDAK BOLEH mewarisi tanda tangan digital pengawas sesi induk!
    const incomingSetting = { ...(data.setting_keamanan || {}) };
    if (isRemedial) {
      // Guard Pencegahan Duplikat Sesi Remedial Aktif (mencegah klik dobel / sesi kembar)
      // Tetap mengizinkan guru MGMP berbeda pada Bank Soal shared membuat sesi remedial
      // selama kelas/siswa sasaran atau parent_jadwal_id tidak bertabrakan.
      if (!(incomingSetting as any).force_create) {
        const parentId = (incomingSetting as any).parent_jadwal_id;
        const incomingKelasSet = new Set<string>(targetKelas.filter(Boolean));
        const incomingSiswaSet = new Set<string>(
          Array.isArray((incomingSetting as any).target_siswa_ids)
            ? (incomingSetting as any).target_siswa_ids.filter(Boolean)
            : []
        );
        const incomingCreatorId = String((incomingSetting as any).created_by_guru_id || '').trim();
        const activeRemedials = await prisma.cbtJadwalUjian.findMany({
          where: {
            tenant_id: tenantId,
            bank_soal_id: data.bank_soal_id,
            status: { in: ['ACTIVE', 'DRAFT', 'PAUSED'] },
          },
          select: { id: true, nama_sesi: true, status: true, target_kelas_ids: true, setting_keamanan: true },
        });
        const duplicate = activeRemedials.find((r) => {
          const sec = (r.setting_keamanan as any) || {};
          const isRem = Boolean(sec.is_remedial) || r.nama_sesi.toUpperCase().startsWith('[REMEDIAL');
          if (!isRem) return false;
          if (parentId && sec.parent_jadwal_id) return sec.parent_jadwal_id === parentId;
          if (incomingSiswaSet.size > 0 && Array.isArray(sec.target_siswa_ids) && sec.target_siswa_ids.length > 0) {
            return sec.target_siswa_ids.some((sid: string) => incomingSiswaSet.has(sid));
          }
          if (incomingKelasSet.size > 0 && Array.isArray(r.target_kelas_ids) && (r.target_kelas_ids as string[]).length > 0) {
            return (r.target_kelas_ids as string[]).some((kid) => incomingKelasSet.has(kid));
          }
          if (incomingCreatorId && sec.created_by_guru_id) {
            return String(sec.created_by_guru_id).trim() === incomingCreatorId;
          }
          return true;
        });
        if (duplicate) {
          throw new Error(
            `Sudah ada sesi remedial yang masih aktif ("${duplicate.nama_sesi}"). Gunakan sesi tersebut atau selesaikan/tutup terlebih dahulu sebelum membuat sesi remedial baru.`
          );
        }
      }
      delete (incomingSetting as any).force_create;
      delete (incomingSetting as any).tanda_tangan_pengawas_1;
      delete (incomingSetting as any).waktu_ttd_pengawas_1;
      delete (incomingSetting as any).tanda_tangan_pengawas_2;
      delete (incomingSetting as any).waktu_ttd_pengawas_2;
      delete (incomingSetting as any).tanda_tangan_proktor;
      delete (incomingSetting as any).waktu_ttd_proktor;
      delete (incomingSetting as any).catatan_kejadian_khusus;
    }

    const newJadwal = await prisma.cbtJadwalUjian.create({
      data: {
        tenant_id: tenantId,
        bank_soal_id: data.bank_soal_id,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
        nama_sesi: data.nama_sesi.trim(),
        token_ujian: token,
        tanggal_mulai: new Date(data.tanggal_mulai),
        tanggal_selesai: new Date(data.tanggal_selesai),
        durasi_menit: data.durasi_menit ?? (bankSoal.alokasi_menit || 60),
        toleransi_terlambat_menit: data.toleransi_terlambat_menit ?? 15,
        target_kelas_ids: data.target_kelas_ids,
        setting_keamanan: {
          lock_device: true,
          block_tab_switching: true,
          max_tab_switches: 3,
          shuffle_questions: bankSoal.acak_soal,
          shuffle_options: bankSoal.acak_opsi,
          show_result_instant: false,
          token_refresh_interval: 0,
          ...incomingSetting,
        },
        status: initialStatus,
        waktu_diaktifkan: waktuAktif,
      },
      include: {
        BankSoal: { select: { kode_bank: true, judul: true } },
      },
    });

    // Jika langsung AKTIF (seperti sesi Remedial), pre-heat bundle ke Redis agar instan siap dikerjakan siswa
    if (initialStatus === 'ACTIVE') {
      try {
        const redis = getRedisConnection();
        if (redis) {
          const soalList = await prisma.cbtSoal.findMany({
            where: { tenant_id: tenantId, bank_soal_id: newJadwal.bank_soal_id },
            orderBy: { nomor_urut: 'asc' },
            select: {
              id: true,
              nomor_urut: true,
              jenis_soal: true,
              konten_pertanyaan: true,
              gambar_stimulus_url: true,
              bobot: true,
              opsi_jawaban_json: true,
            },
          });

          const bundlePayload = JSON.stringify({
            jadwal_id: newJadwal.id,
            nama_sesi: newJadwal.nama_sesi,
            durasi_menit: newJadwal.durasi_menit,
            setting_keamanan: newJadwal.setting_keamanan,
            total_soal: soalList.length,
            soal: soalList,
          });

          await redis.set(`cbt:${tenantId}:bundle:${newJadwal.id}`, bundlePayload, 'EX', 86400).catch(() => null);
          await redis.set(`cbt:${tenantId}:token:${newJadwal.token_ujian}`, newJadwal.id, 'EX', 86400).catch(() => null);
        }
      } catch (redisErr: any) {
        console.warn('[CBT Remedial Auto-Activate Redis Pre-heat Warn]', redisErr?.message);
      }
    }

    await this.invalidateScheduleCaches(tenantId, [newJadwal], {
      preserveBundles: initialStatus === 'ACTIVE',
      reason: 'schedule_created',
      status: initialStatus as any,
    });

    return newJadwal;
  }

  /**
   * Mengupdate Jadwal Ujian
   * - Panitia CBT / Admin / Kurikulum: bebas mengedit seluruh sesi
   * - Guru Pengampu Mapel: HANYA diizinkan mengedit sesi Remedial/Susulan (yang dibuat guru sendiri)
   *   atau sesi DRAFT mandiri; sesi utama hasil orkestrasi Panitia mutlak terkunci.
   */
  static async update(tenantId: string, id: string, data: any, currentUser?: any) {
    const existing = await this.getById(tenantId, id);

    if (currentUser) {
      const role = String(
        currentUser.roleName || currentUser.role?.name || currentUser.role || ''
      ).toUpperCase();
      const isPrivileged = [
        'ADMIN',
        'SUPERADMIN',
        'KEPALA_SEKOLAH',
        'WAKIL_KURIKULUM',
        'KURIKULUM',
        'PANITIA_CBT',
        'ADMIN_CBT',
      ].includes(role);

      if (!isPrivileged) {
        // Izinkan guru pengawas / mapel menyimpan metadata operasional (Berita Acara, TTD Pengawas,
        // Daftar Hadir, catatan proktor) yang hanya memperbarui `setting_keamanan` tanpa mengubah jadwal inti.
        const isChangingCoreSchedule = Boolean(
          data.bank_soal_id !== undefined ||
          data.tahun_pelajaran_id !== undefined ||
          data.semester_id !== undefined ||
          data.nama_sesi !== undefined ||
          data.tanggal_mulai !== undefined ||
          data.tanggal_selesai !== undefined ||
          data.durasi_menit !== undefined ||
          data.toleransi_terlambat_menit !== undefined ||
          data.target_kelas_ids !== undefined
        );

        if (isChangingCoreSchedule) {
          const existingSec = (existing.setting_keamanan as Record<string, any>) || {};
          const upperName = String(existing.nama_sesi || '').toUpperCase();
          const isRemedialOrSusulan = Boolean(
            existingSec.is_remedial ||
            existingSec.parent_jadwal_id ||
            upperName.includes('REMEDIAL') ||
            upperName.includes('SUSULAN')
          );
          const isMandiriEvent = Boolean(
            !existingSec.event_id ||
            String(existingSec.event_id).toLowerCase().includes('mandiri')
          );
          const isOrchestratedParent = Boolean(existingSec.event_id) && !isMandiriEvent && !isRemedialOrSusulan;

          if (!isRemedialOrSusulan && !isMandiriEvent && (isOrchestratedParent || existing.status !== 'DRAFT')) {
            const err: any = new Error(
              'Sesi ujian utama/orkestrasi tidak dapat diubah oleh guru. Hanya sesi Remedial/Susulan atau jadwal mandiri yang dapat diedit.'
            );
            err.statusCode = 403;
            throw err;
          }
        }
      }
    }

    const mergedSecurity = data.setting_keamanan
      ? {
          ...((existing.setting_keamanan as Record<string, any>) || {}),
          ...data.setting_keamanan,
        }
      : undefined;

    // Jika sesi yang sudah COMPLETED di-reschedule ke waktu masa depan tanpa memaksa status,
    // otomatis kembalikan status ke DRAFT dan bersihkan waktu_diaktifkan lama agar di dashboard siswa
    // muncul sebagai "Akan Datang" (bukan "Sesi Terlewat").
    const nextEndDate = data.tanggal_selesai ? new Date(data.tanggal_selesai) : null;
    const shouldReopenToDraft = Boolean(
      existing.status === 'COMPLETED' &&
      !data.status &&
      nextEndDate &&
      !Number.isNaN(nextEndDate.getTime()) &&
      nextEndDate.getTime() > Date.now()
    );

    const updated = await prisma.cbtJadwalUjian.update({
      where: { id },
      data: {
        ...(data.bank_soal_id ? { bank_soal_id: data.bank_soal_id } : {}),
        ...(data.tahun_pelajaran_id ? { tahun_pelajaran_id: data.tahun_pelajaran_id } : {}),
        ...(data.semester_id ? { semester_id: data.semester_id } : {}),
        ...(data.nama_sesi ? { nama_sesi: data.nama_sesi.trim() } : {}),
        ...(data.tanggal_mulai ? { tanggal_mulai: new Date(data.tanggal_mulai) } : {}),
        ...(data.tanggal_selesai ? { tanggal_selesai: new Date(data.tanggal_selesai) } : {}),
        ...(data.durasi_menit !== undefined ? { durasi_menit: data.durasi_menit } : {}),
        ...(data.toleransi_terlambat_menit !== undefined ? { toleransi_terlambat_menit: data.toleransi_terlambat_menit } : {}),
        ...(data.target_kelas_ids ? { target_kelas_ids: data.target_kelas_ids } : {}),
        ...(mergedSecurity ? { setting_keamanan: mergedSecurity } : {}),
        ...(data.status ? { status: data.status } : shouldReopenToDraft ? { status: 'DRAFT', waktu_diaktifkan: null } : {}),
      },
    });

    await this.invalidateScheduleCaches(tenantId, [updated]);
    return updated;
  }

  /**
   * Validasi Otorisasi Pengawas / Proktor / Panitia
   * Memastikan pengawas ruang HANYA dapat mengontrol sesi di ruangan miliknya sendiri
   */
  private static async assertProctorOrPanitiaPermission(tenantId: string, jadwal: any, currentUser?: any) {
    if (!currentUser) return;
    const role = String(currentUser.roleName || currentUser.role?.name || currentUser.role || '').toUpperCase();
    const isPrivileged = [
      'ADMIN',
      'SUPERADMIN',
      'KEPALA_SEKOLAH',
      'WAKIL_KURIKULUM',
      'KURIKULUM',
      'PANITIA_CBT',
      'ADMIN_CBT',
    ].includes(role);

    if (isPrivileged) return;

    let sec: Record<string, any> = {};
    if (typeof jadwal?.setting_keamanan === 'string') {
      try {
        sec = JSON.parse(jadwal.setting_keamanan) || {};
      } catch {
        sec = {};
      }
    } else if (jadwal?.setting_keamanan && typeof jadwal.setting_keamanan === 'object') {
      sec = jadwal.setting_keamanan;
    }

    const p1Id = String(sec.pengawas_1_id || sec.pengawas_1_guru_id || '').trim();
    const p2Id = String(sec.pengawas_2_id || sec.pengawas_2_guru_id || '').trim();
    const proktorId = String(sec.proktor_id || sec.pengawas_id || sec.pengawas_guru_id || '').trim();
    const assignedIds = [p1Id, p2Id, proktorId].filter(Boolean);

    const effectiveUserId = String(currentUser.id || currentUser.userId || currentUser.user_id || '').trim();
    let effectiveGuruId = String(currentUser.guru_profile?.id || currentUser.guru_id || '').trim();

    if (!effectiveGuruId && effectiveUserId) {
      const guru = await prisma.guru.findFirst({
        where: { user_id: effectiveUserId, ...(tenantId ? { tenant_id: tenantId } : {}) },
        select: { id: true },
      });
      effectiveGuruId = guru?.id ? String(guru.id).trim() : '';
    }

    const isAssigned = Boolean(
      assignedIds.length > 0 &&
        ((effectiveGuruId && assignedIds.includes(effectiveGuruId)) ||
          (effectiveUserId && assignedIds.includes(effectiveUserId)))
    );

    if (isAssigned) return;

    // Self-hydration: pastikan nama_sesi, bank_soal_id, target_kelas_ids, dan metadata BankSoal
    // selalu tersedia meski pemanggil hanya melakukan select parsial (resetPeserta, blockAbsent, dispensasi, bulk).
    let effectiveJadwal = jadwal;
    if (
      jadwal?.id &&
      (!jadwal.nama_sesi ||
        !jadwal.bank_soal_id ||
        !jadwal.BankSoal ||
        jadwal.BankSoal.mapel_id === undefined ||
        jadwal.BankSoal.is_shared === undefined)
    ) {
      const hydrated = await prisma.cbtJadwalUjian.findFirst({
        where: { id: jadwal.id, ...(tenantId ? { tenant_id: tenantId } : {}) },
        select: {
          id: true,
          nama_sesi: true,
          bank_soal_id: true,
          target_kelas_ids: true,
          setting_keamanan: true,
          BankSoal: { select: { guru_id: true, mapel_id: true, is_shared: true } },
        },
      });
      if (hydrated) {
        effectiveJadwal = {
          ...jadwal,
          ...hydrated,
          BankSoal: { ...(jadwal.BankSoal || {}), ...(hydrated.BankSoal || {}) },
        };
      }
    }

    // Khusus Sesi Remedial / Susulan: Guru pemilik Bank Soal / pembuat sesi / guru mapel pengampu
    // kelas binaan (termasuk bila memakai Bank Soal yang di-share rekan sejawat) otomatis berhak penuh
    // mengontrol sesi (aktifkan, jeda, selesaikan, lihat/regenerate token, buka blokir, dispensasi,
    // ulang dari nol / retake) layaknya Pengawas Ruang.
    const upperName = String(effectiveJadwal?.nama_sesi || '').toUpperCase();
    const isRemedialOrSusulan = Boolean(
      sec.is_remedial ||
      sec.parent_jadwal_id ||
      upperName.includes('REMEDIAL') ||
      upperName.includes('SUSULAN')
    );

    if (effectiveGuruId) {
      const ownerGuruIds = [
        sec.created_by_guru_id,
        sec.guru_mapel_id,
        effectiveJadwal?.BankSoal?.guru_id,
      ]
        .map((v: any) => String(v || '').trim())
        .filter(Boolean);

      if (isRemedialOrSusulan) {
        if (ownerGuruIds.includes(effectiveGuruId)) {
          return;
        }
        // Cek apakah guru ini adalah kontributor Bank Soal
        if (effectiveJadwal?.bank_soal_id) {
          const isContributor = await prisma.cbtBankSoalKontributor.findFirst({
            where: { bank_soal_id: effectiveJadwal.bank_soal_id, guru_id: effectiveGuruId },
            select: { id: true },
          });
          if (isContributor) return;
        }
        const bankMapelId = effectiveJadwal?.BankSoal?.mapel_id;
        const isSharedBank = Boolean(effectiveJadwal?.BankSoal?.is_shared);
        const targetKelasIds = Array.isArray(effectiveJadwal?.target_kelas_ids)
          ? (effectiveJadwal.target_kelas_ids as any[]).map((k) => String(k || '').trim()).filter(Boolean)
          : [];

        // Cek pengampu mapel di GuruMapel
        if (bankMapelId) {
          const isMapelTeacher = await prisma.guruMapel.findFirst({
            where: {
              tenant_id: tenantId,
              guru_id: effectiveGuruId,
              mapel_id: bankMapelId,
            },
            select: { id: true },
          });
          if (isMapelTeacher) return;
        }

        // Cek penugasan kelas binaan di UnitPengajaran & JadwalKBM (krusial untuk Bank Soal shared)
        if (targetKelasIds.length > 0 || bankMapelId) {
          const classScopeFilter = targetKelasIds.length > 0 ? { kelas_id: { in: targetKelasIds } } : {};
          const mapelScopeFilter = !isSharedBank && bankMapelId ? { mapel_id: bankMapelId } : {};

          const [isUnitTeacher, isKbmTeacher] = await Promise.all([
            prisma.unitPengajaran.findFirst({
              where: {
                tenant_id: tenantId,
                guru_id: effectiveGuruId,
                is_active: true,
                ...classScopeFilter,
                ...mapelScopeFilter,
              },
              select: { id: true },
            }),
            prisma.jadwalKBM.findFirst({
              where: {
                tenant_id: tenantId,
                OR: [{ guru_id: effectiveGuruId }, { guru_pelaksana_id: effectiveGuruId }],
                ...classScopeFilter,
                ...mapelScopeFilter,
              },
              select: { id: true },
            }),
          ]);
          if (isUnitTeacher || isKbmTeacher) return;
        }
      } else if (assignedIds.length === 0 && ownerGuruIds.includes(effectiveGuruId)) {
        return;
      }
    }

    if (effectiveUserId) {
      const authRes = await authorizationService.isUserAuthorized(
        effectiveUserId,
        ['cbt.jadwal.manage'],
        { user: currentUser }
      );
      if (authRes.allowed) return;
    }

    throw new Error('Akses ditolak: Anda bukan pengawas atau proktor yang ditugaskan pada ruangan ini.');
  }

  /**
   * Generate token baru untuk jadwal yang aktif
   */
  static async regenerateToken(tenantId: string, id: string, currentUser?: any) {
    const jadwal = await this.getById(tenantId, id);
    await this.assertProctorOrPanitiaPermission(tenantId, jadwal, currentUser);
    const newToken = this.generateToken();

    await prisma.cbtJadwalUjian.update({
      where: { id },
      data: { token_ujian: newToken },
    });

    // Perbarui token di Redis jika sesi aktif
    const redis = getRedisConnection();
    if (redis) {
      if (jadwal.token_ujian && jadwal.token_ujian !== newToken) {
        await redis.del(`cbt:${tenantId}:token:${jadwal.token_ujian}`).catch(() => null);
      }
      await redis.set(`cbt:${tenantId}:token:${newToken}`, id, 'EX', 86400).catch(() => null);
    }

    await this.invalidateScheduleCaches(tenantId, [jadwal], {
      preserveBundles: true,
      reason: 'token_regenerated',
    });

    return { token_ujian: newToken };
  }

  /**
   * Cek apakah pengguna adalah Panitia CBT / Kurikulum / Admin (memiliki hak override sesi)
   */
  private static async isPanitiaOrAdmin(currentUser?: any): Promise<boolean> {
    if (!currentUser) return true; // System / internal call
    const role = String(currentUser.role || '').toUpperCase();
    if (['ADMIN', 'SUPERADMIN', 'KURIKULUM', 'KEPSEK', 'WAKAKUR'].includes(role)) {
      return true;
    }
    const effectiveUserId = String(currentUser.id || currentUser.userId || currentUser.user_id || '').trim();
    if (!effectiveUserId) return false;
    const authRes = await authorizationService.isUserAuthorized(
      effectiveUserId,
      ['cbt.jadwal.manage'],
      { user: currentUser }
    );
    return Boolean(authRes.allowed);
  }

  /**
   * Mengaktifkan Sesi Ujian & Pre-heating Redis Cache Bundle
   * Memastikan 3000 user dapat mengambil bundle soal secara instan tanpa query database berulang.
   *
   * Proteksi Integritas:
   * - Jika sesi berstatus `COMPLETED` (reaktivasi darurat), hanya Panitia CBT / Kurikulum / Admin
   *   (`cbt.jadwal.manage`) yang diizinkan mengaktifkan kembali agar keabsahan Berita Acara Pengawas terjaga.
   */
  static async activateJadwal(tenantId: string, id: string, currentUser?: any) {
    const jadwal = await this.getById(tenantId, id);
    await this.assertProctorOrPanitiaPermission(tenantId, jadwal, currentUser);

    if (jadwal.status === 'COMPLETED' && currentUser) {
      const sec = (jadwal.setting_keamanan as Record<string, any>) || {};
      const upperName = String(jadwal.nama_sesi || '').toUpperCase();
      const isRemedialOrSusulan = Boolean(
        sec.is_remedial ||
        sec.parent_jadwal_id ||
        upperName.includes('REMEDIAL') ||
        upperName.includes('SUSULAN')
      );
      const isPanitia = await this.isPanitiaOrAdmin(currentUser);
      if (!isPanitia && !isRemedialOrSusulan) {
        throw new Error(
          'Sesi yang sudah selesai (COMPLETED) hanya dapat direaktivasi oleh Panitia CBT atau Admin.'
        );
      }
    }

    // Ambil butir soal lengkap
    const soalList = await prisma.cbtSoal.findMany({
      where: { tenant_id: tenantId, bank_soal_id: jadwal.bank_soal_id },
      orderBy: { nomor_urut: 'asc' },
      select: {
        id: true,
        nomor_urut: true,
        jenis_soal: true,
        konten_pertanyaan: true,
        gambar_stimulus_url: true,
        bobot: true,
        opsi_jawaban_json: true,
        // Kunci jawaban TIDAK dikirimkan ke client/redis bundle publik demi keamanan
      },
    });

    // Simpan bundle terkompilasi ke Redis
    const redis = getRedisConnection();
    if (redis) {
      const bundlePayload = JSON.stringify({
        jadwal_id: jadwal.id,
        nama_sesi: jadwal.nama_sesi,
        durasi_menit: jadwal.durasi_menit,
        setting_keamanan: jadwal.setting_keamanan,
        total_soal: soalList.length,
        soal: soalList,
      });

      // TTL 24 jam (86400 detik)
      await redis.set(`cbt:${tenantId}:bundle:${jadwal.id}`, bundlePayload, 'EX', 86400).catch((err: any) => {
        console.warn('[CBT Redis Pre-heat Warn]', err.message);
      });

      // Mapping token -> jadwal_id untuk verifikasi cepat
      await redis.set(`cbt:${tenantId}:token:${jadwal.token_ujian}`, jadwal.id, 'EX', 86400).catch(() => null);
    }

    // Update status di PostgreSQL + catat waktu pengawas mengaktifkan sesi
    const updated = await prisma.cbtJadwalUjian.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        waktu_diaktifkan: new Date(), // ← Toleransi keterlambatan dihitung dari sini
      },
    });

    await this.invalidateScheduleCaches(tenantId, [jadwal], {
      preserveBundles: true,
      reason: 'schedule_activated',
      status: 'ACTIVE',
    });

    return updated;
  }

  /**
   * Pause Jadwal Ujian
   */
  static async pauseJadwal(tenantId: string, id: string, currentUser?: any) {
    const jadwal = await this.getById(tenantId, id);
    await this.assertProctorOrPanitiaPermission(tenantId, jadwal, currentUser);

    const updated = await prisma.cbtJadwalUjian.update({
      where: { id },
      data: { status: 'PAUSED' },
    });

    await this.invalidateScheduleCaches(tenantId, [jadwal], {
      preserveBundles: true,
      reason: 'schedule_paused',
      status: 'PAUSED',
    });

    return updated;
  }

  /**
   * Menyelesaikan Jadwal Ujian:
   * 0. STRICT GUARD (Khusus Pengawas Ruang non-Panitia/Admin):
   *    - DILARANG menutup sesi jika masih ada siswa `IN_PROGRESS` yang memiliki hak waktu ujian > 0.
   *    - DILARANG menutup sesi selama masa toleransi keterlambatan (`waktu_diaktifkan + toleransi_terlambat_menit`)
   *      masih aktif dan masih ada siswa target yang belum hadir/selesai.
   * 1. Auto-finalisasi seluruh peserta IN_PROGRESS / STANDBY yang sudah memiliki jawaban tersimpan
   *    (atau sudah memulai ujian) agar nilai tidak nyangkut & langsung masuk rekap / e-Rapor.
   * 2. Ubah status sesi menjadi COMPLETED & bersihkan bundle Redis.
   * 3. Jalankan Auto-Transfer ke e-Rapor jika diaktifkan.
   */
  static async completeJadwal(tenantId: string, id: string, currentUser?: any) {
    const jadwal = await this.getById(tenantId, id);
    await this.assertProctorOrPanitiaPermission(tenantId, jadwal, currentUser);

    const isPanitia = await this.isPanitiaOrAdmin(currentUser);
    const nowMs = Date.now();

    const pendingPeserta = await prisma.cbtPesertaUjian.findMany({
      where: {
        tenant_id: tenantId,
        jadwal_ujian_id: id,
        status: { in: ['IN_PROGRESS', 'STANDBY'] },
      },
      select: {
        id: true,
        siswa_id: true,
        status: true,
        waktu_mulai: true,
        sisa_waktu_detik: true,
        updated_at: true,
        jawaban_json: true,
        Siswa: { select: { nama_siswa: true } },
      },
    });

    // 0. STRICT GUARD HAK WAKTU SISWA (Pengawas Ruang tidak boleh memotong waktu siswa aktif / telat dalam toleransi)
    if (!isPanitia) {
      const durasiMs = (Number(jadwal.durasi_menit) || 60) * 60 * 1000;
      const scheduleEndMs = jadwal.tanggal_selesai ? new Date(jadwal.tanggal_selesai).getTime() : 0;

      const activeWithRemainingTime = pendingPeserta.filter((p) => {
        if (p.status !== 'IN_PROGRESS') return false;
        const sisaDetik = Number(p.sisa_waktu_detik ?? 0);
        if (sisaDetik <= 0) return false;
        const endFromStart = p.waktu_mulai ? new Date(p.waktu_mulai).getTime() + durasiMs : 0;
        const endFromSync = p.updated_at ? new Date(p.updated_at).getTime() + sisaDetik * 1000 : 0;
        const effectiveDeadlineMs = Math.max(endFromStart, endFromSync, scheduleEndMs);
        return effectiveDeadlineMs > nowMs;
      });

      if (activeWithRemainingTime.length > 0) {
        const sampleNames = activeWithRemainingTime
          .slice(0, 3)
          .map((p) => p.Siswa?.nama_siswa || 'Siswa')
          .join(', ');
        const extra = activeWithRemainingTime.length > 3 ? ` (+${activeWithRemainingTime.length - 3} lainnya)` : '';
        const err: any = new Error(
          `Tidak dapat menyelesaikan sesi: masih ada ${activeWithRemainingTime.length} siswa sedang mengerjakan dengan hak waktu ujian aktif (${sampleNames}${extra}). Tunggu hingga seluruh siswa selesai atau hak waktunya berakhir.`
        );
        err.statusCode = 400;
        throw err;
      }

      // Guard hak siswa yang datang terlambat selama masa toleransi keterlambatan masih terbuka
      const toleransiMenit = Number(jadwal.toleransi_terlambat_menit ?? 0);
      if (jadwal.waktu_diaktifkan && toleransiMenit > 0) {
        const toleranceEndMs = new Date(jadwal.waktu_diaktifkan).getTime() + toleransiMenit * 60 * 1000;
        if (nowMs < toleranceEndMs) {
          const targetKelasIds = Array.isArray(jadwal.target_kelas_ids)
            ? (jadwal.target_kelas_ids as string[]).filter(Boolean)
            : [];
          const [totalTargetSiswa, finishedCount] = await Promise.all([
            targetKelasIds.length > 0
              ? prisma.siswa.count({
                  where: { tenant_id: tenantId, kelas_id: { in: targetKelasIds }, status: 'AKTIF' },
                })
              : Promise.resolve(0),
            prisma.cbtPesertaUjian.count({
              where: { tenant_id: tenantId, jadwal_ujian_id: id, status: 'FINISHED' },
            }),
          ]);
          const hasUnfinishedStudents = totalTargetSiswa > 0 ? finishedCount < totalTargetSiswa : pendingPeserta.length > 0;
          if (hasUnfinishedStudents) {
            const sisaMenitToleransi = Math.max(1, Math.ceil((toleranceEndMs - nowMs) / 60000));
            const err: any = new Error(
              `Tidak dapat menyelesaikan sesi: masa toleransi keterlambatan siswa masih berlaku (${sisaMenitToleransi} menit tersisa) dan masih ada siswa yang belum menyelesaikan ujian.`
            );
            err.statusCode = 400;
            throw err;
          }
        }
      }
    }

    // 1. Auto-finalisasi peserta tertinggal (IN_PROGRESS / STANDBY dengan jawaban tersimpan di Redis atau PostgreSQL)
    let autoFinalizedCount = 0;
    try {
      if (pendingPeserta.length > 0) {
        const { CbtTestEngineService } = await import('./cbt-test-engine.service');
        for (const p of pendingPeserta) {
          try {
            const mergedAnswers = await CbtTestEngineService.getBufferedSessionAnswers(
              tenantId,
              id,
              p.siswa_id,
              p.jawaban_json
            );
            const hasAnswers = Array.isArray(mergedAnswers) && mergedAnswers.length > 0;
            if (!hasAnswers && p.waktu_mulai === null) {
              continue;
            }
            await CbtTestEngineService.submitFinal(tenantId, id, p.siswa_id, {
              jawaban_final: mergedAnswers,
            });
            autoFinalizedCount += 1;
          } catch (finalizeErr: any) {
            console.warn(
              `[CBT Complete Auto-Finalize Warn] siswa=${p.siswa_id}:`,
              finalizeErr?.message || finalizeErr
            );
          }
        }
      }
    } catch (scanErr: any) {
      console.warn('[CBT Complete Scan Pending Warn]', scanErr?.message || scanErr);
    }

    const redis = getRedisConnection();
    if (redis) {
      await redis.del(`cbt:${tenantId}:bundle:${jadwal.id}`).catch(() => null);
      await redis.del(`cbt:${tenantId}:token:${jadwal.token_ujian}`).catch(() => null);
    }

    const updated = await prisma.cbtJadwalUjian.update({
      where: { id },
      data: { status: 'COMPLETED' },
    });

    await this.invalidateScheduleCaches(tenantId, [jadwal], {
      reason: 'schedule_completed',
      status: 'COMPLETED',
    });

    // Jaring pengaman: jika auto_transfer_rapor aktif, sinkronkan seluruh peserta FINISHED ke slot tujuan
    const cfg = (jadwal.setting_keamanan as any) || {};
    if (cfg.auto_transfer_rapor && cfg.target_rapor_slot) {
      await this.transferToRapor(tenantId, id, {
        target_slot: cfg.target_rapor_slot,
        tahun_pelajaran_id: jadwal.tahun_pelajaran_id,
        semester_id: jadwal.semester_id,
        mapel_id: jadwal.BankSoal.mapel_id,
        overwrite_existing: true,
        round_integer: true,
      }).catch((err: any) => {
        console.warn('[CBT Complete Jadwal Auto-Transfer Warn]', err?.message);
      });
    }

    return {
      ...updated,
      auto_finalized_count: autoFinalizedCount,
    };
  }

  /**
   * Menghapus Jadwal Ujian / Sesi CBT beserta relasi peserta secara permanen.
   * Dilengkapi proteksi berlapis agar penghapusan sesi Remedial/Susulan TIDAK PERNAH
   * bisa menghapus sesi induknya secara tidak sengaja.
   */
  static async delete(
    tenantId: string,
    id: string,
    currentUser?: any,
    options?: { remedialOnly?: boolean }
  ) {
    const jadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id, tenant_id: tenantId },
      select: {
        id: true,
        nama_sesi: true,
        status: true,
        bank_soal_id: true,
        token_ujian: true,
        target_kelas_ids: true,
        setting_keamanan: true,
        BankSoal: {
          select: {
            event_id: true,
          },
        },
        _count: {
          select: {
            Peserta: true,
          },
        },
      },
    });

    if (!jadwal) {
      throw new Error('Jadwal ujian tidak ditemukan');
    }

    const sec = (jadwal.setting_keamanan as Record<string, any>) || {};
    const upperName = String(jadwal.nama_sesi || '').toUpperCase();
    const isRemedialOrSusulan = Boolean(
      sec.is_remedial ||
      sec.parent_jadwal_id ||
      (Array.isArray(sec.parent_jadwal_ids) && sec.parent_jadwal_ids.length > 0) ||
      upperName.includes('REMEDIAL') ||
      upperName.includes('SUSULAN')
    );

    // GUARD 1 (Mutlak lintas seluruh role): Jika dipanggil dari tombol khusus "Hapus Sesi Remedial",
    // tolak keras bila target ID ternyata adalah Sesi Induk (bukan remedial/susulan).
    if (options?.remedialOnly && !isRemedialOrSusulan) {
      const err: any = new Error(
        'Operasi hapus remedial ditolak: sesi target adalah Sesi Utama (Induk), bukan sesi Remedial/Susulan.'
      );
      err.statusCode = 403;
      throw err;
    }

    // Otorisasi Hapus Sesi:
    // - Panitia CBT / Admin / Kurikulum: berhak menghapus seluruh sesi
    // - Guru non-panitia: HANYA berhak menghapus sesi Remedial/Susulan, ATAU sesi Mandiri yang masih DRAFT kosong (0 peserta)
    //   (Sesi Utama / Orkestrasi / Sesi yang sudah berjalan atau memiliki peserta MUTLAK terkunci dari penghapusan guru)
    let isPrivileged = false;
    if (currentUser) {
      const role = String(
        currentUser.roleName || currentUser.role?.name || currentUser.role || ''
      ).toUpperCase();
      isPrivileged = [
        'ADMIN',
        'SUPERADMIN',
        'KEPALA_SEKOLAH',
        'WAKIL_KURIKULUM',
        'KURIKULUM',
        'PANITIA_CBT',
        'ADMIN_CBT',
      ].includes(role);

      if (!isPrivileged) {
        const effectiveEventId = sec.event_id || jadwal.BankSoal?.event_id || null;
        const isMandiriEvent = Boolean(
          !effectiveEventId ||
          String(effectiveEventId).toLowerCase().includes('mandiri')
        );
        const pesertaCount = jadwal._count?.Peserta ?? 0;
        const isEmptyDraftMandiri = isMandiriEvent && jadwal.status === 'DRAFT' && pesertaCount === 0;

        if (!isRemedialOrSusulan && !isEmptyDraftMandiri) {
          const err: any = new Error(
            'Sesi ujian utama/induk tidak dapat dihapus oleh guru. Hanya sesi Remedial/Susulan atau jadwal mandiri berstatus DRAFT tanpa peserta yang dapat dihapus.'
          );
          err.statusCode = 403;
          throw err;
        }
      }
    }

    // GUARD 3: Cegah penghapusan Sesi Induk apabila masih memiliki anak sesi Remedial/Susulan yang terhubung
    if (!isRemedialOrSusulan && jadwal.bank_soal_id) {
      const siblingSchedules = await prisma.cbtJadwalUjian.findMany({
        where: {
          tenant_id: tenantId,
          bank_soal_id: jadwal.bank_soal_id,
          id: { not: id },
        },
        select: {
          id: true,
          nama_sesi: true,
          setting_keamanan: true,
        },
      });

      const linkedRemedials = siblingSchedules.filter((s) => {
        const sSec = (s.setting_keamanan as Record<string, any>) || {};
        if (String(sSec.parent_jadwal_id || '') === String(id)) return true;
        if (
          Array.isArray(sSec.parent_jadwal_ids) &&
          sSec.parent_jadwal_ids.map(String).includes(String(id))
        ) {
          return true;
        }
        return false;
      });

      if (linkedRemedials.length > 0) {
        const err: any = new Error(
          `Sesi induk "${jadwal.nama_sesi}" tidak dapat dihapus karena masih memiliki ${linkedRemedials.length} sesi Remedial/Susulan yang terhubung. Hapus sesi remedialnya terlebih dahulu.`
        );
        err.statusCode = 409;
        throw err;
      }
    }

    await this.invalidateScheduleCaches(tenantId, [jadwal], { reason: 'schedule_deleted' });

    // Cascade delete relasi peserta HANYA untuk jadwal id ini (tidak menyentuh sesi induk/lain)
    await prisma.cbtPesertaUjian.deleteMany({
      where: { tenant_id: tenantId, jadwal_ujian_id: id },
    });

    // Hapus HANYA jadwal id ini
    await prisma.cbtJadwalUjian.delete({
      where: { id },
    });

    // Bersihkan cangkang draft bank soal kosong jika tidak ada jadwal lain dan belum berisi butir soal
    if (jadwal.bank_soal_id) {
      const emptyOrphaned = await prisma.cbtBankSoal.findFirst({
        where: {
          tenant_id: tenantId,
          id: jadwal.bank_soal_id,
          jumlah_soal: 0,
          Soal: { none: {} },
          JadwalUjian: { none: {} },
        },
        select: { id: true },
      });

      if (emptyOrphaned) {
        await prisma.cbtBankSoalKontributor.deleteMany({
          where: { bank_soal_id: emptyOrphaned.id },
        });
        await prisma.cbtBankSoal.delete({
          where: { id: emptyOrphaned.id },
        });
      }
    }

    return {
      id,
      is_remedial: isRemedialOrSusulan,
      message: isRemedialOrSusulan
        ? 'Sesi remedial/susulan berhasil dihapus permanen (sesi induk tetap aman)'
        : 'Jadwal ujian berhasil dihapus permanen',
    };
  }

  /**
   * Menghapus massal Jadwal Ujian (Misal: reset jadwal event untuk diterbitkan ulang dari nol)
   */
  static async bulkDelete(
    tenantId: string,
    params: {
      ids?: string[];
      event_id?: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      target_tingkat?: number[];
      force?: boolean;
      delete_empty_banks?: boolean;
    },
    currentUser?: any
  ) {
    let isPrivileged = true;
    if (currentUser) {
      const role = String(
        currentUser.roleName || currentUser.role?.name || currentUser.role || ''
      ).toUpperCase();
      isPrivileged = [
        'ADMIN',
        'SUPERADMIN',
        'KEPALA_SEKOLAH',
        'WAKIL_KURIKULUM',
        'KURIKULUM',
        'PANITIA_CBT',
        'ADMIN_CBT',
      ].includes(role);
    }

    const whereClause: any = { tenant_id: tenantId };

    if (Array.isArray(params.ids) && params.ids.length > 0) {
      whereClause.id = { in: params.ids };
    } else {
      if (params.tahun_pelajaran_id) whereClause.tahun_pelajaran_id = params.tahun_pelajaran_id;
      if (params.semester_id) whereClause.semester_id = params.semester_id;
    }

    const schedules = await prisma.cbtJadwalUjian.findMany({
      where: whereClause,
      select: {
        id: true,
        nama_sesi: true,
        bank_soal_id: true,
        token_ujian: true,
        status: true,
        target_kelas_ids: true,
        setting_keamanan: true,
        BankSoal: {
          select: {
            event_id: true,
            tingkat: true,
            tingkat_num: true,
          },
        },
        _count: {
          select: {
            Peserta: true,
          },
        },
      },
    });

    const allowedTingkatSet =
      Array.isArray(params.target_tingkat) && params.target_tingkat.length > 0
        ? new Set(params.target_tingkat.map(Number).filter((n) => !Number.isNaN(n)))
        : null;

    // Saring jadwal yang strictly sesuai event & tingkat sasaran (mencegah jadwal event lain atau mandiri tanpa event_id ikut terhapus)
    const targetSchedules = schedules.filter((s) => {
      if (!isPrivileged) {
        const sSec = (s.setting_keamanan as Record<string, any>) || {};
        const sUpper = String(s.nama_sesi || '').toUpperCase();
        const isRem = Boolean(
          sSec.is_remedial ||
          sSec.parent_jadwal_id ||
          (Array.isArray(sSec.parent_jadwal_ids) && sSec.parent_jadwal_ids.length > 0) ||
          sUpper.includes('REMEDIAL') ||
          sUpper.includes('SUSULAN')
        );
        const effEventId = sSec.event_id || s.BankSoal?.event_id || null;
        const isMandiri = !effEventId || String(effEventId).toLowerCase().includes('mandiri');
        const isEmptyDraftMandiri = isMandiri && s.status === 'DRAFT' && (s._count?.Peserta ?? 0) === 0;
        if (!isRem && !isEmptyDraftMandiri) {
          return false;
        }
      }
      if (params.event_id) {
        const schedEventId = (s.setting_keamanan as any)?.event_id || s.BankSoal?.event_id || null;
        if (schedEventId !== params.event_id) return false;
      }
      if (allowedTingkatSet) {
        const tNum = s.BankSoal?.tingkat_num ?? this.parseTingkatInt(s.BankSoal?.tingkat);
        if (tNum !== null && !allowedTingkatSet.has(tNum)) return false;
      }
      // Jangan hapus jadwal yang sudah selesai (COMPLETED) atau aktif kecuali diminta paksa (force) atau IDs dipilih eksplisit
      const isExplicitIds = Array.isArray(params.ids) && params.ids.length > 0;
      if (!params.force && !isExplicitIds && (s.status === 'COMPLETED' || s.status === 'ACTIVE')) {
        return false;
      }
      return true;
    });

    if (targetSchedules.length === 0) {
      return { deleted_count: 0, message: 'Tidak ada jadwal ujian yang memenuhi kriteria untuk dihapus.' };
    }

    const targetIds = targetSchedules.map((s) => s.id);
    const candidateBankIds = Array.from(
      new Set(
        targetSchedules
          .map((s) => s.bank_soal_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    await this.invalidateScheduleCaches(tenantId, targetSchedules);

    // Cascade delete peserta jika ada
    await prisma.cbtPesertaUjian.deleteMany({
      where: {
        tenant_id: tenantId,
        jadwal_ujian_id: { in: targetIds },
      },
    });

    // Hapus jadwal
    const deleteRes = await prisma.cbtJadwalUjian.deleteMany({
      where: {
        tenant_id: tenantId,
        id: { in: targetIds },
      },
    });

    // Bersihkan cangkang draft Bank Soal HANYA JIKA diminta secara eksplisit (default: FALSE untuk melindungi bank soal guru)
    let cleanedEmptyBanksCount = 0;
    if (params.delete_empty_banks === true && candidateBankIds.length > 0) {
      const emptyOrphanedBanks = await prisma.cbtBankSoal.findMany({
        where: {
          tenant_id: tenantId,
          id: { in: candidateBankIds },
          jumlah_soal: 0,
          Soal: { none: {} },
          JadwalUjian: { none: {} },
        },
        select: { id: true },
      });

      if (emptyOrphanedBanks.length > 0) {
        const bankIdsToDelete = emptyOrphanedBanks.map((b) => b.id);

        await prisma.cbtBankSoalKontributor.deleteMany({
          where: {
            bank_soal_id: { in: bankIdsToDelete },
          },
        });

        const delBankRes = await prisma.cbtBankSoal.deleteMany({
          where: {
            tenant_id: tenantId,
            id: { in: bankIdsToDelete },
          },
        });
        cleanedEmptyBanksCount = delBankRes.count;
      }
    }

    const bankCleanupMsg =
      cleanedEmptyBanksCount > 0
        ? ` serta membersihkan ${cleanedEmptyBanksCount} cangkang draft Bank Soal kosong otomatis.`
        : ' (Seluruh wadah Bank Soal guru tetap utuh dan terlindungi).';

    return {
      deleted_count: deleteRes.count,
      cleaned_empty_banks_count: cleanedEmptyBanksCount,
      message: `Berhasil menghapus ${deleteRes.count} sesi jadwal ujian${bankCleanupMsg} Matriks kini bersih dan siap diterbitkan ulang.`,
    };
  }

  /**
   * Auto-Transfer Nilai 1 Siswa secara Real-Time saat siswa menyelesaikan ujian (Submit Final)
   */
  static async autoTransferSingleStudentIfEnabled(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    rawScore: number
  ) {
    const jadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id: jadwalId, tenant_id: tenantId },
      include: {
        BankSoal: { select: { mapel_id: true } },
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true, tahun_pelajaran_id: true } },
      },
    });

    if (!jadwal) return null;

    const cfg = (jadwal.setting_keamanan as any) || {};
    const targetSlot = cfg.target_rapor_slot as
      | 'sumatif_1'
      | 'sumatif_2'
      | 'sumatif_3'
      | 'sumatif_4'
      | 'sumatif_akhir'
      | undefined;

    if (!cfg.auto_transfer_rapor || !targetSlot) {
      return null;
    }

    const effectiveMapelId = jadwal.BankSoal.mapel_id;
    let effectiveTpId = jadwal.tahun_pelajaran_id;
    let effectiveSemId = jadwal.semester_id;

    // Pastikan semester selaras dengan tahun pelajaran
    if (jadwal.Semester && jadwal.Semester.tahun_pelajaran_id !== effectiveTpId) {
      const matchedSem = await prisma.semester.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: effectiveTpId,
          nama_semester: { equals: jadwal.Semester.nama_semester, mode: 'insensitive' },
        },
      });
      if (matchedSem) {
        effectiveSemId = matchedSem.id;
      }
    }

    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, tenant_id: tenantId },
      select: { id: true, kelas_id: true },
    });

    if (!siswa) return null;

    let saId: string | null = null;
    if (siswa.kelas_id) {
      const sa = await prisma.siswaAkademik.upsert({
        where: {
          siswa_id_tahun_pelajaran_id_semester_id: {
            siswa_id: siswaId,
            tahun_pelajaran_id: effectiveTpId,
            semester_id: effectiveSemId,
          },
        },
        create: {
          siswa_id: siswaId,
          kelas_id: siswa.kelas_id,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          status: 'AKTIF',
        },
        update: {
          kelas_id: siswa.kelas_id,
          status: 'AKTIF',
        },
        select: { id: true },
      });
      saId = sa.id;
    }

    const [tpSumberCfg, globalSumberCfg, existing] = await Promise.all([
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: `RAPOR_SUMBER_NILAI_${effectiveTpId}` },
      }),
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: 'RAPOR_SUMBER_NILAI' },
      }),
      prisma.nilaiSiswa.findUnique({
        where: {
          siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
            siswa_id: siswaId,
            mapel_id: effectiveMapelId,
            tahun_pelajaran_id: effectiveTpId,
            semester_id: effectiveSemId,
          },
        },
      }),
    ]);

    const startYear = parseInt((jadwal.TahunPelajaran?.tahun || '').split('/')[0].trim(), 10) || 2024;
    const defaultMode = startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF';
    const activeSumberNilai = (tpSumberCfg?.value || globalSumberCfg?.value || defaultMode) as
      | 'FORMULA_SUMATIF'
      | 'MURNI_CP_MANUAL';

    const cbtScore = Math.round(Number(rawScore ?? 0));

    const sum1 = targetSlot === 'sumatif_1' ? cbtScore : (existing?.sumatif_1 ?? null);
    const sum2 = targetSlot === 'sumatif_2' ? cbtScore : (existing?.sumatif_2 ?? null);
    const sum3 = targetSlot === 'sumatif_3' ? cbtScore : (existing?.sumatif_3 ?? null);
    const sum4 = targetSlot === 'sumatif_4' ? cbtScore : (existing?.sumatif_4 ?? null);
    const nilaiAkhir =
      targetSlot === 'sumatif_akhir' ? cbtScore : (existing?.nilai_akhir_sumatif ?? null);

    const sumatifList = [sum1, sum2, sum3, sum4].filter(
      (v): v is number => v !== undefined && v !== null && !isNaN(v)
    );

    let rataRataSumatif: number | null = null;
    if (sumatifList.length > 0) {
      const total = sumatifList.reduce((acc, curr) => acc + curr, 0);
      rataRataSumatif = Number((total / sumatifList.length).toFixed(2));
    }

    let nilaiRaporFinal: number | null = null;
    if (activeSumberNilai === 'MURNI_CP_MANUAL') {
      nilaiRaporFinal = existing?.nilai_rapor_final ?? nilaiAkhir ?? rataRataSumatif ?? cbtScore;
    } else {
      if (rataRataSumatif !== null && nilaiAkhir !== null) {
        nilaiRaporFinal = Number(((rataRataSumatif + nilaiAkhir) / 2).toFixed(2));
      } else if (nilaiAkhir !== null) {
        nilaiRaporFinal = nilaiAkhir;
      } else if (rataRataSumatif !== null) {
        nilaiRaporFinal = rataRataSumatif;
      }
    }

    const mainNilai = nilaiRaporFinal ?? cbtScore;

    await prisma.nilaiSiswa.upsert({
      where: {
        siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
          siswa_id: siswaId,
          mapel_id: effectiveMapelId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
        },
      },
      update: {
        sumatif_1: sum1,
        sumatif_2: sum2,
        sumatif_3: sum3,
        sumatif_4: sum4,
        rata_rata_sumatif: rataRataSumatif,
        nilai_akhir_sumatif: nilaiAkhir,
        nilai_rapor_final: nilaiRaporFinal,
        nilai: mainNilai,
        ...(saId ? { siswa_akademik_id: saId } : {}),
      },
      create: {
        tenant_id: tenantId,
        siswa_id: siswaId,
        siswa_akademik_id: saId,
        mapel_id: effectiveMapelId,
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
        sumatif_1: sum1,
        sumatif_2: sum2,
        sumatif_3: sum3,
        sumatif_4: sum4,
        rata_rata_sumatif: rataRataSumatif,
        nilai_akhir_sumatif: nilaiAkhir,
        nilai_rapor_final: nilaiRaporFinal,
        nilai: mainNilai,
      },
    });

    void cacheInvalidationService.invalidateRaporCache(tenantId);

    return {
      auto_transferred: true,
      target_slot: targetSlot,
      score: cbtScore,
    };
  }

  /**
   * Monitoring Peserta Ujian (Proctor Live View) dengan Kalkulasi Waktu Dinamis & Auto-Finalize
   */
  static async getPesertaList(tenantId: string, jadwalId: string, query: any) {
    const where: Prisma.CbtPesertaUjianWhereInput = {
      tenant_id: tenantId,
      jadwal_ujian_id: jadwalId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            Siswa: {
              OR: [
                { nama_siswa: { contains: query.search, mode: 'insensitive' } },
                { nis: { contains: query.search, mode: 'insensitive' } },
                { nisn: { contains: query.search, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };

    const [items, jadwal] = await Promise.all([
      prisma.cbtPesertaUjian.findMany({
        where,
        orderBy: { created_at: 'desc' },
        include: {
          Siswa: {
            select: {
              id: true,
              nama_siswa: true,
              nis: true,
              nisn: true,
              kelas_id: true,
              Kelas: { select: { id: true, nama_kelas: true } },
            },
          },
        },
      }),
      prisma.cbtJadwalUjian.findFirst({
        where: { id: jadwalId, tenant_id: tenantId },
        select: {
          bank_soal_id: true,
          durasi_menit: true,
          tanggal_selesai: true,
          setting_keamanan: true,
          target_kelas_ids: true,
          tanggal_mulai: true,
        },
      }),
    ]);

    const now = new Date();
    const durasiTotalDetik = (jadwal?.durasi_menit || 90) * 60;
    const tanggalSelesai = jadwal?.tanggal_selesai ? new Date(jadwal.tanggal_selesai) : null;
    const secondsUntilScheduleEnd = tanggalSelesai
      ? Math.max(0, Math.floor((tanggalSelesai.getTime() - now.getTime()) / 1000))
      : 999999;
    // Konsisten dengan engine: default TRUE (durasi penuh) kecuali panitia set floating_duration: false
    const allowFloating = (jadwal?.setting_keamanan as any)?.floating_duration !== false;

    // Ambil data sesi Redis secara batch (O(1) Redis Pipeline) untuk peserta yang sedang mengerjakan
    // Memungkinkan pengawas ruang melihat jumlah butir soal terjawab secara langsung (live-sync)
    const redis = getRedisConnection();
    const inProgressSiswaIds = items.filter((it) => it.status === 'IN_PROGRESS').map((it) => it.siswa_id);
    const redisSessionMap = new Map<string, { jawaban: any[]; last_sync: number }>();
    let prefetchedSet = new Set<string>();

    if (redis) {
      const prefetchedMembers = await redis.smembers(`cbt:${tenantId}:prefetched:${jadwalId}`).catch(() => [] as string[]);
      if (Array.isArray(prefetchedMembers) && prefetchedMembers.length > 0) {
        prefetchedSet = new Set(prefetchedMembers);
      }
    }

    if (redis && inProgressSiswaIds.length > 0) {
      try {
        const pipeline = redis.pipeline();
        inProgressSiswaIds.forEach((sId) => {
          pipeline.hgetall(`cbt:${tenantId}:session:${sId}`);
        });
        const results = await pipeline.exec();
        if (Array.isArray(results)) {
          results.forEach((res: any, idx: number) => {
            const err = res[0];
            const data = res[1];
            if (!err && data && data.jawaban) {
              try {
                const parsedAnswers = JSON.parse(data.jawaban);
                const sId = inProgressSiswaIds[idx];
                redisSessionMap.set(sId, {
                  jawaban: parsedAnswers,
                  last_sync: Number(data.last_sync) || 0,
                });
              } catch {}
            }
          });
        }
      } catch {}
    }

    // Ambil struktur butir soal di Bank Soal (untuk validasi kunci jawaban & breakdown kolaborasi)
    const bankSoalQuestions = jadwal?.bank_soal_id
      ? await prisma.cbtSoal.findMany({
          where: {
            tenant_id: tenantId,
            bank_soal_id: jadwal.bank_soal_id,
          },
          select: {
            id: true,
            nomor_urut: true,
            jenis_soal: true,
            bobot: true,
            kunci_jawaban: true,
            opsi_jawaban_json: true,
            unit_pengajaran_id: true,
            UnitPengajaran: {
              select: {
                id: true,
                nama_unit: true,
                guru_id: true,
                Guru: { select: { nama_guru: true } },
              },
            },
          },
          orderBy: { nomor_urut: 'asc' },
        })
      : [];

    const bankHasEssay = bankSoalQuestions.some((q) => normalizeJenisSoal(q.jenis_soal) === 'URAIAN');
    const bankEssayTotal = bankSoalQuestions.filter((q) => normalizeJenisSoal(q.jenis_soal) === 'URAIAN').length;

    const unitTaggedQuestions = bankSoalQuestions.filter((q) => q.unit_pengajaran_id !== null);
    const hasUnitTaggedQuestions = unitTaggedQuestions.length > 0;
    const soalMetaById = new Map(
      unitTaggedQuestions.map((q) => [
        q.id,
        {
          id: q.id,
          unitId: q.unit_pengajaran_id!,
          unitName: q.UnitPengajaran?.nama_unit || 'Unit',
          guruName: q.UnitPengajaran?.Guru?.nama_guru || null,
          jenis_soal: normalizeJenisSoal(q.jenis_soal),
          bobot: Number(q.bobot) || 1,
          kunci_jawaban: String(q.kunci_jawaban || ''),
          opsi_jawaban_json: q.opsi_jawaban_json,
        },
      ])
    );

    const allSoalMetaById = new Map<string, CbtScoringRuleItem>(
      bankSoalQuestions.map((q) => [
        q.id,
        {
          id: q.id,
          nomor_urut: q.nomor_urut,
          jenis_soal: normalizeJenisSoal(q.jenis_soal),
          kunci_jawaban: String(q.kunci_jawaban || ''),
          bobot: Number(q.bobot) || 1,
          opsi_jawaban_json: q.opsi_jawaban_json,
        },
      ])
    );

    const processedItems = await Promise.all(
      items.map(async (item) => {
        let dynamicSisaWaktu = item.sisa_waktu_detik;
        let durasiPengerjaanDetik = 0;

        if (item.waktu_mulai) {
          const startMs = new Date(item.waktu_mulai).getTime();
          const endMs = item.waktu_selesai ? new Date(item.waktu_selesai).getTime() : now.getTime();
          durasiPengerjaanDetik = Math.max(0, Math.floor((endMs - startMs) / 1000));
        }

        if (item.status === 'IN_PROGRESS' && item.waktu_mulai) {
          const elapsed = Math.floor((now.getTime() - new Date(item.waktu_mulai).getTime()) / 1000);
          const remainingByDuration = Math.max(0, durasiTotalDetik - elapsed);
          dynamicSisaWaktu = allowFloating
            ? remainingByDuration
            : Math.min(remainingByDuration, secondsUntilScheduleEnd);

          // Auto-Finalize jika waktu siswa sudah habis di server
          if (dynamicSisaWaktu <= 0) {
            await prisma.cbtPesertaUjian.update({
              where: { id: item.id },
              data: { status: 'FINISHED', sisa_waktu_detik: 0, waktu_selesai: now },
            });
            item.status = 'FINISHED';
            dynamicSisaWaktu = 0;
            item.waktu_selesai = now;
          }
        }

        let effectiveJawabanJson = item.jawaban_json;
        let liveStatusSinkron = item.status_sinkron;
        let lastSyncTimestamp: number | null = null;

        if (item.status === 'IN_PROGRESS' && redisSessionMap.has(item.siswa_id)) {
          const rSession = redisSessionMap.get(item.siswa_id)!;
          effectiveJawabanJson = rSession.jawaban;
          liveStatusSinkron = 'SYNCED';
          lastSyncTimestamp = rSession.last_sync;
        }

        // Enrich jawaban_json dengan metadata kunci jawaban & status kebenaran (SSOT CbtScoringEngine)
        let essayGradedCount = 0;
        let pendingEssayCount = 0;
        if (Array.isArray(effectiveJawabanJson)) {
          effectiveJawabanJson = (effectiveJawabanJson as any[]).map((ans, idx) => {
            const fallbackQ = bankSoalQuestions[idx];
            const meta: CbtScoringRuleItem | null = ans?.soal_id
              ? allSoalMetaById.get(ans.soal_id) || null
              : fallbackQ
                ? {
                    id: fallbackQ.id,
                    nomor_urut: fallbackQ.nomor_urut,
                    jenis_soal: normalizeJenisSoal(fallbackQ.jenis_soal),
                    kunci_jawaban: String(fallbackQ.kunci_jawaban || ''),
                    bobot: Number(fallbackQ.bobot) || 1,
                    opsi_jawaban_json: fallbackQ.opsi_jawaban_json,
                  }
                : null;

            if (!meta) {
              return {
                ...ans,
                nomor: ans?.nomor || idx + 1,
                is_benar: Boolean(ans?.is_benar),
              };
            }

            const manualVal =
              ans?.skor_manual !== undefined && ans?.skor_manual !== null ? Number(ans.skor_manual) : null;
            const ev = CbtScoringEngine.evaluateSingleQuestion(meta, ans?.jawaban_siswa, manualVal);
            if (ev.jenis_soal === 'URAIAN') {
              if (ev.skor_manual !== null) essayGradedCount += 1;
              else if (ev.is_filled) pendingEssayCount += 1;
            }

            return {
              ...ans,
              nomor: ans?.nomor || meta.nomor_urut || idx + 1,
              jenis_soal: ev.jenis_soal,
              kunci_jawaban: ev.jenis_soal === 'URAIAN' ? undefined : ev.kunci_jawaban || ans?.kunci_jawaban || undefined,
              is_benar: ev.is_benar,
              is_parsial: ev.is_parsial,
              rasio_skor: ev.rasio_skor,
              bobot_soal: ev.bobot_maksimal,
              skor_diperoleh: ev.skor_diperoleh,
              perlu_koreksi_manual: ev.perlu_koreksi_manual,
            };
          });
        }

        // Hitung breakdown skor per UnitPengajaran (khusus ujian kolaborasi dengan soal tagged unit)
        let unitScores: Array<{
          unit_pengajaran_id: string;
          nama_unit: string;
          guru_nama: string | null;
          benar: number;
          total_soal: number;
          bobot_diperoleh: number;
          bobot_total: number;
          skor: number;
        }> | undefined = undefined;

        if (hasUnitTaggedQuestions) {
          const answerObjMap = new Map<string, any>();
          if (Array.isArray(effectiveJawabanJson)) {
            for (const ans of effectiveJawabanJson as any[]) {
              if (ans?.soal_id) {
                answerObjMap.set(ans.soal_id, ans);
              }
            }
          }

          const agg = new Map<
            string,
            { nama_unit: string; guru_nama: string | null; benar: number; total_soal: number; bobot_diperoleh: number; bobot_total: number }
          >();

          for (const [soalId, meta] of soalMetaById.entries()) {
            const bucket = agg.get(meta.unitId) || {
              nama_unit: meta.unitName,
              guru_nama: meta.guruName,
              benar: 0,
              total_soal: 0,
              bobot_diperoleh: 0,
              bobot_total: 0,
            };
            bucket.total_soal += 1;
            bucket.bobot_total += meta.bobot;
            const ansItem = answerObjMap.get(soalId);
            if (ansItem) {
              const manualVal =
                ansItem.skor_manual !== undefined && ansItem.skor_manual !== null
                  ? Number(ansItem.skor_manual)
                  : null;
              const ev = CbtScoringEngine.evaluateSingleQuestion(meta, ansItem.jawaban_siswa, manualVal);
              if (ev.is_benar) bucket.benar += 1;
              bucket.bobot_diperoleh += ev.skor_diperoleh;
            }
            agg.set(meta.unitId, bucket);
          }

          unitScores = Array.from(agg.entries()).map(([unitId, b]) => ({
            unit_pengajaran_id: unitId,
            nama_unit: b.nama_unit,
            guru_nama: b.guru_nama,
            benar: b.benar,
            total_soal: b.total_soal,
            bobot_diperoleh: Number(b.bobot_diperoleh.toFixed(2)),
            bobot_total: Number(b.bobot_total.toFixed(2)),
            skor: b.bobot_total > 0 ? Number(((b.bobot_diperoleh / b.bobot_total) * 100).toFixed(2)) : 0,
          }));
        }

        const gradingSummary = {
          has_essay: bankHasEssay,
          essay_total: bankEssayTotal,
          essay_graded: essayGradedCount,
          pending_essay_count: pendingEssayCount,
        };

        return {
          ...item,
          sisa_waktu_detik: dynamicSisaWaktu,
          durasi_pengerjaan_detik: durasiPengerjaanDetik,
          status_sinkron: liveStatusSinkron,
          last_sync_timestamp: lastSyncTimestamp,
          soal_prefetched: prefetchedSet.has(item.siswa_id),
          jawaban_json: effectiveJawabanJson,
          grading_summary: gradingSummary,
          ...(unitScores ? { unit_scores: unitScores } : {}),
          Siswa: item.Siswa
            ? {
                ...item.Siswa,
                nama_lengkap: item.Siswa.nama_siswa,
              }
            : undefined,
        };
      })
    );

    // ── PRE-POPULASI SISWA STANDBY (BELUM MASUK UJIAN) ──
    // Menampilkan seluruh siswa terdaftar pada kelas/sesi agar Meja Pengawas & Cetak Berita Acara/Daftar Hadir
    // tidak kosong melompong (0 siswa) sebelum siswa memasukkan token.
    const targetClassIds: string[] = Array.isArray(jadwal?.target_kelas_ids)
      ? (jadwal.target_kelas_ids as string[])
      : [];
    const targetSiswaIds: string[] = Array.isArray((jadwal?.setting_keamanan as any)?.target_siswa_ids)
      ? (jadwal?.setting_keamanan as any).target_siswa_ids
      : [];

    let enrolledStudents: any[] = [];
    if (targetSiswaIds.length > 0) {
      enrolledStudents = await prisma.siswa.findMany({
        where: {
          tenant_id: tenantId,
          id: { in: targetSiswaIds },
          status: 'AKTIF',
        },
        select: {
          id: true,
          nama_siswa: true,
          nis: true,
          nisn: true,
          kelas_id: true,
          Kelas: { select: { id: true, nama_kelas: true } },
        },
        orderBy: { nama_siswa: 'asc' },
      });
    } else if (targetClassIds.length > 0) {
      enrolledStudents = await prisma.siswa.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: { in: targetClassIds },
          status: 'AKTIF',
        },
        select: {
          id: true,
          nama_siswa: true,
          nis: true,
          nisn: true,
          kelas_id: true,
          Kelas: { select: { id: true, nama_kelas: true } },
        },
        orderBy: { nama_siswa: 'asc' },
      });
    }

    if (query?.search && typeof query.search === 'string' && query.search.trim()) {
      const q = query.search.trim().toLowerCase();
      enrolledStudents = enrolledStudents.filter(
        (s) =>
          (s.nama_siswa && s.nama_siswa.toLowerCase().includes(q)) ||
          (s.nis && s.nis.toLowerCase().includes(q)) ||
          (s.nisn && s.nisn.toLowerCase().includes(q))
      );
    }

    const existingSiswaIds = new Set(processedItems.map((it) => it.siswa_id));
    const standbyItems = enrolledStudents
      .filter((s) => !existingSiswaIds.has(s.id))
      .map((s) => ({
        id: `standby-${s.id}`,
        tenant_id: tenantId,
        jadwal_ujian_id: jadwalId,
        siswa_id: s.id,
        token_masuk: '-',
        waktu_mulai: null,
        waktu_selesai: null,
        sisa_waktu_detik: durasiTotalDetik,
        status: 'STANDBY' as const,
        status_sinkron: 'IDLE',
        soal_prefetched: prefetchedSet.has(s.id),
        jawaban_json: null,
        jumlah_benar: 0,
        jumlah_salah: 0,
        nilai_akhir: null,
        log_pelanggaran_json: null,
        metadata_perangkat: null,
        created_at: jadwal?.tanggal_mulai || now,
        updated_at: jadwal?.tanggal_mulai || now,
        durasi_pengerjaan_detik: 0,
        Siswa: {
          id: s.id,
          nama_siswa: s.nama_siswa,
          nama_lengkap: s.nama_siswa,
          nis: s.nis,
          nisn: s.nisn,
          kelas_id: s.kelas_id,
          Kelas: s.Kelas,
        },
      }));

    const shouldIncludeStandby = !query?.status || query.status === 'ALL' || query.status === 'STANDBY';
    const combined = shouldIncludeStandby ? [...processedItems, ...standbyItems] : processedItems;

    // ── ENRICH PRESENSI HARI INI (Gerbang & Izin/Sakit) untuk Deteksi Anomali Ujian dari Rumah ──
    const allSiswaIds = Array.from(new Set(combined.map((it: any) => it.siswa_id).filter(Boolean)));
    if (allSiswaIds.length > 0) {
      try {
        const examRefDate = jadwal?.tanggal_mulai ? new Date(jadwal.tanggal_mulai) : now;
        const tenantTz = await getTenantTimezone(tenantId);
        const dateStr = this.formatLocalDateKey(examRefDate, tenantTz); // YYYY-MM-DD
        const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
        const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
        const tapWindowStart = new Date(dayStart.getTime() - 12 * 60 * 60 * 1000);
        const tapWindowEnd = new Date(dayEnd.getTime() + 12 * 60 * 60 * 1000);

        const [gateLogs, leaveLogs] = await Promise.all([
          prisma.absenGerbangSiswa.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: { in: allSiswaIds },
              arah: 'MASUK',
              created_at: { gte: tapWindowStart, lte: tapWindowEnd },
            },
            select: {
              siswa_id: true,
              status: true,
              waktu_tap: true,
              created_at: true,
            },
            orderBy: { created_at: 'desc' },
          }),
          prisma.permohonanIzinSiswa.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: { in: allSiswaIds },
              status: { in: ['DISETUJUI', 'PENDING'] },
              tanggal_mulai: { lte: dayEnd },
              tanggal_selesai: { gte: dayStart },
            },
            select: {
              siswa_id: true,
              tipe_izin: true,
              alasan: true,
              status: true,
            },
          }),
        ]);

        const gateBySiswa = new Map<string, { status: string; waktu_tap: string | null }>();
        for (const g of gateLogs) {
          const tapDateKey = this.formatLocalDateKey(g.waktu_tap || g.created_at, tenantTz);
          if (tapDateKey !== dateStr) continue;
          if (!gateBySiswa.has(g.siswa_id)) {
            gateBySiswa.set(g.siswa_id, {
              status: String(g.status || 'HADIR').toUpperCase(),
              waktu_tap: (g.waktu_tap || g.created_at).toISOString(),
            });
          }
        }

        const leaveBySiswa = new Map<string, { tipe_izin: string; alasan: string }>();
        for (const lv of leaveLogs) {
          if (!leaveBySiswa.has(lv.siswa_id)) {
            leaveBySiswa.set(lv.siswa_id, {
              tipe_izin: String(lv.tipe_izin || 'IZIN').toUpperCase(),
              alasan: lv.alasan || '',
            });
          }
        }

        const anyGateTapInRoom = gateBySiswa.size > 0;

        return combined.map((it: any) => {
          const gate = gateBySiswa.get(it.siswa_id);
          const leave = leaveBySiswa.get(it.siswa_id);

          let attStatus: 'HADIR' | 'SAKIT' | 'IZIN' | 'BELUM_TAP' = 'BELUM_TAP';
          let waktuTap: string | null = null;
          let keterangan: string | null = null;

          if (gate && gate.status === 'HADIR') {
            attStatus = 'HADIR';
            waktuTap = gate.waktu_tap;
          } else if (leave) {
            attStatus = leave.tipe_izin === 'SAKIT' ? 'SAKIT' : 'IZIN';
            keterangan = leave.alasan || leave.tipe_izin;
          } else if (gate) {
            attStatus = gate.status === 'SAKIT' ? 'SAKIT' : gate.status === 'IZIN' ? 'IZIN' : 'BELUM_TAP';
          }

          const isWorkingOrDone = it.status === 'IN_PROGRESS' || it.status === 'FINISHED';
          const isAnomaliFisik =
            isWorkingOrDone &&
            (attStatus === 'SAKIT' || attStatus === 'IZIN' || (attStatus === 'BELUM_TAP' && anyGateTapInRoom));

          return {
            ...it,
            kehadiran_hari_ini: {
              status: attStatus,
              waktu_tap: waktuTap,
              keterangan,
              gate_active_in_room: anyGateTapInRoom,
              is_anomali_fisik: isAnomaliFisik,
            },
          };
        });
      } catch (attErr: any) {
        console.warn('[CBT Attendance Enrich Warn]', attErr?.message || attErr);
      }
    }

    return combined;
  }

  /**
   * Reset Sesi Peserta (Jika terjadi mati listrik, kendala laptop rusak, dsb.)
   */
  static async resetPeserta(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    mode?: 'reconnect' | 'retake',
    currentUser?: any
  ) {
    const jadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id: jadwalId, tenant_id: tenantId },
      select: {
        id: true,
        nama_sesi: true,
        bank_soal_id: true,
        token_ujian: true,
        target_kelas_ids: true,
        setting_keamanan: true,
        BankSoal: { select: { guru_id: true, mapel_id: true, is_shared: true } },
      },
    });
    if (!jadwal) {
      throw new Error('Jadwal ujian tidak ditemukan');
    }
    await this.assertProctorOrPanitiaPermission(tenantId, jadwal, currentUser);

    const peserta = await prisma.cbtPesertaUjian.findFirst({
      where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId, siswa_id: siswaId },
    });

    if (!peserta) {
      throw new Error('Data peserta tidak ditemukan');
    }

    const redis = getRedisConnection();
    if (redis) {
      // Hapus session lock di Redis agar siswa bisa login kembali
      await redis.del(`cbt:${tenantId}:session:${siswaId}`).catch(() => null);
    }

    // Berikan dispensasi keterlambatan otomatis pada setting_keamanan agar siswa tidak terblokir
    const currentSetting = (jadwal.setting_keamanan as any) || {};
    const currentDispensasi = Array.isArray(currentSetting.dispensasi_terlambat_siswa_ids)
      ? currentSetting.dispensasi_terlambat_siswa_ids
      : [];
    if (!currentDispensasi.includes(siswaId)) {
      await prisma.cbtJadwalUjian.update({
        where: { id: jadwalId },
        data: {
          setting_keamanan: {
            ...currentSetting,
            dispensasi_terlambat_siswa_ids: [...currentDispensasi, siswaId],
          },
        },
      });
    }

    const existingMeta = ((peserta.metadata_perangkat as Record<string, any>) || {});
    const cleanedMeta = {
      ...existingMeta,
      blocked_absent: false,
    };

    const updatedPeserta =
      mode === 'retake'
        ? await prisma.cbtPesertaUjian.update({
            where: { id: peserta.id },
            data: {
              status: 'STANDBY',
              status_sinkron: 'IDLE',
              waktu_mulai: null,
              waktu_selesai: null,
              jawaban_json: [],
              jumlah_benar: 0,
              jumlah_salah: 0,
              nilai_akhir: 0,
              log_pelanggaran_json: [],
              metadata_perangkat: cleanedMeta,
            },
          })
        : await prisma.cbtPesertaUjian.update({
            where: { id: peserta.id },
            data: {
              status: 'STANDBY',
              status_sinkron: 'IDLE',
              waktu_selesai: null,
              ...(peserta.status === 'DISQUALIFIED' ? { log_pelanggaran_json: [], metadata_perangkat: cleanedMeta } : {}),
            },
          });

    await this.invalidateScheduleCaches(tenantId, [jadwal], {
      preserveBundles: true,
      reason: mode === 'retake' ? 'participant_retake' : 'participant_reset',
    });

    return updatedPeserta;
  }

  /**
   * Tandai Siswa Tidak Hadir Fisik di Ruang Ujian & Blokir Akses Token (Anti Ujian dari Rumah via WA)
   * - Bisa dilakukan sejak siswa masih STANDBY (belum punya record CbtPesertaUjian) maupun saat IN_PROGRESS/FINISHED.
   * - Pengawas/Panitia dapat membuka blokir kembali kapan saja melalui resetPeserta() bila siswa hadir fisik.
   */
  static async blockAbsentPeserta(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    reason?: string,
    currentUser?: any
  ) {
    const jadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id: jadwalId, tenant_id: tenantId },
      select: {
        id: true,
        nama_sesi: true,
        bank_soal_id: true,
        token_ujian: true,
        target_kelas_ids: true,
        setting_keamanan: true,
        BankSoal: { select: { guru_id: true, mapel_id: true, is_shared: true } },
      },
    });
    if (!jadwal) {
      throw new Error('Jadwal ujian tidak ditemukan');
    }
    await this.assertProctorOrPanitiaPermission(tenantId, jadwal, currentUser);

    const blockedReason =
      reason && reason.length > 0
        ? reason
        : 'Tidak hadir fisik di ruang ujian (diblokir Pengawas/Panitia untuk mencegah ujian dari luar ruang)';
    const now = new Date();
    const blockedByName =
      currentUser?.guru_profile?.nama_guru || currentUser?.full_name || currentUser?.name || 'Pengawas/Panitia';

    const existing = await prisma.cbtPesertaUjian.findFirst({
      where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId, siswa_id: siswaId },
    });

    const violationEntry = {
      tipe_pelanggaran: 'ABSENT_BLOCKED',
      detail: blockedReason,
      waktu: now.toISOString(),
      oleh: blockedByName,
    };

    let result: any;
    if (existing) {
      const prevMeta = (existing.metadata_perangkat as Record<string, any>) || {};
      const prevLogs = Array.isArray(existing.log_pelanggaran_json) ? (existing.log_pelanggaran_json as any[]) : [];
      result = await prisma.cbtPesertaUjian.update({
        where: { id: existing.id },
        data: {
          status: 'DISQUALIFIED',
          status_sinkron: 'BLOCKED',
          sisa_waktu_detik: 0,
          nilai_akhir: 0,
          metadata_perangkat: {
            ...prevMeta,
            blocked_absent: true,
            blocked_reason: blockedReason,
            blocked_at: now.toISOString(),
            blocked_by: blockedByName,
          },
          log_pelanggaran_json: [...prevLogs, violationEntry],
        },
      });
    } else {
      result = await prisma.cbtPesertaUjian.create({
        data: {
          tenant_id: tenantId,
          jadwal_ujian_id: jadwalId,
          siswa_id: siswaId,
          token_masuk: jadwal.token_ujian || '-',
          status: 'DISQUALIFIED',
          status_sinkron: 'BLOCKED',
          sisa_waktu_detik: 0,
          nilai_akhir: 0,
          metadata_perangkat: {
            blocked_absent: true,
            blocked_reason: blockedReason,
            blocked_at: now.toISOString(),
            blocked_by: blockedByName,
          },
          log_pelanggaran_json: [violationEntry],
        },
      });
    }

    const redis = getRedisConnection();
    if (redis) {
      await redis.del(`cbt:${tenantId}:session:${siswaId}`).catch(() => null);
    }

    await this.invalidateScheduleCaches(tenantId, [jadwal], {
      preserveBundles: true,
      reason: 'participant_absent_blocked',
    });

    return result;
  }

  /**
   * Aksi Monitoring Massal oleh Panitia CBT (untuk Simulasi & Penanganan Serentak):
   * - RETAKE_ALL: Ulang massal seluruh peserta pada sesi terpilih
   * - COMPLETE_ALL: Selesaikan massal seluruh sesi yang masih berjalan (DRAFT/ACTIVE/PAUSED)
   * - UNBLOCK_ALL: Buka blokir massal seluruh peserta berstatus DISQUALIFIED
   */
  static async bulkMonitoringAction(
    tenantId: string,
    jadwalIds: string[],
    action: 'RETAKE_ALL' | 'COMPLETE_ALL' | 'UNBLOCK_ALL',
    currentUser?: any,
    eventId?: string
  ) {
    const cleanIds = Array.from(new Set((jadwalIds || []).filter((id) => typeof id === 'string' && id.trim())));
    if (cleanIds.length === 0) {
      throw new Error('Tidak ada sesi ujian yang dipilih.');
    }

    const rawJadwals = await prisma.cbtJadwalUjian.findMany({
      where: { tenant_id: tenantId, id: { in: cleanIds } },
      select: {
        id: true,
        nama_sesi: true,
        bank_soal_id: true,
        status: true,
        tanggal_selesai: true,
        token_ujian: true,
        target_kelas_ids: true,
        setting_keamanan: true,
        BankSoal: { select: { event_id: true, guru_id: true, mapel_id: true, is_shared: true } },
      },
    });

    const jadwals = eventId
      ? rawJadwals.filter((j) => {
          const jEventId = (j.setting_keamanan as any)?.event_id || j.BankSoal?.event_id || null;
          return jEventId === eventId;
        })
      : rawJadwals;

    if (jadwals.length === 0) {
      throw new Error('Tidak ada jadwal ujian yang sesuai dengan event aktif.');
    }

    // Pastikan izin panitia/pengawas terpenuhi untuk seluruh jadwal yang ditargetkan
    for (const j of jadwals) {
      await this.assertProctorOrPanitiaPermission(tenantId, j, currentUser);
    }

    const redis = getRedisConnection();
    const validIds = jadwals.map((j) => j.id);

    if (action === 'COMPLETE_ALL') {
      const targetToComplete = jadwals.filter((j) => j.status !== 'COMPLETED').map((j) => j.id);
      if (targetToComplete.length > 0) {
        await prisma.cbtJadwalUjian.updateMany({
          where: { tenant_id: tenantId, id: { in: targetToComplete } },
          data: { status: 'COMPLETED' },
        });
      }

      const pesertaUpdated = await prisma.cbtPesertaUjian.updateMany({
        where: {
          tenant_id: tenantId,
          jadwal_ujian_id: { in: validIds },
          status: 'IN_PROGRESS',
        },
        data: {
          status: 'FINISHED',
          waktu_selesai: new Date(),
        },
      });

      await this.invalidateScheduleCaches(tenantId, jadwals, {
        reason: 'bulk_complete_all',
        status: 'COMPLETED',
      });

      return {
        action,
        affected_schedules: targetToComplete.length,
        affected_participants: pesertaUpdated.count,
        message: `${targetToComplete.length} sesi diselesaikan (${pesertaUpdated.count} peserta difinalisasi).`,
      };
    }

    if (action === 'RETAKE_ALL') {
      const pesertaList = await prisma.cbtPesertaUjian.findMany({
        where: { tenant_id: tenantId, jadwal_ujian_id: { in: validIds } },
        select: { siswa_id: true },
      });

      if (redis && pesertaList.length > 0) {
        const keys = Array.from(new Set(pesertaList.map((p) => `cbt:${tenantId}:session:${p.siswa_id}`)));
        for (let i = 0; i < keys.length; i += 200) {
          await redis.del(...keys.slice(i, i + 200)).catch(() => null);
        }
      }

      const updated = await prisma.cbtPesertaUjian.updateMany({
        where: { tenant_id: tenantId, jadwal_ujian_id: { in: validIds } },
        data: {
          status: 'STANDBY',
          status_sinkron: 'IDLE',
          waktu_mulai: null,
          waktu_selesai: null,
          jawaban_json: [],
          jumlah_benar: 0,
          jumlah_salah: 0,
          nilai_akhir: 0,
          log_pelanggaran_json: [],
          metadata_perangkat: {},
        },
      });

      // Jika sesi masih berstatus COMPLETED namun jadwalnya di-reschedule ke masa depan,
      // kembalikan ke DRAFT & reset waktu_diaktifkan agar siswa melihatnya sebagai "Akan Datang" (bukan "Terlewat")
      const nowMs = Date.now();
      const futureCompletedIds = jadwals
        .filter((j) => j.status === 'COMPLETED' && j.tanggal_selesai && new Date(j.tanggal_selesai).getTime() > nowMs)
        .map((j) => j.id);
      if (futureCompletedIds.length > 0) {
        await prisma.cbtJadwalUjian.updateMany({
          where: { tenant_id: tenantId, id: { in: futureCompletedIds } },
          data: { status: 'DRAFT', waktu_diaktifkan: null },
        });
      }

      await this.invalidateScheduleCaches(tenantId, jadwals, {
        preserveBundles: false,
        reason: 'bulk_retake_all',
      });

      return {
        action,
        affected_schedules: validIds.length,
        affected_participants: updated.count,
        message: `Ulang massal berhasil: ${updated.count} peserta di-reset ke STANDBY.`,
      };
    }

    // UNBLOCK_ALL
    const blockedList = await prisma.cbtPesertaUjian.findMany({
      where: {
        tenant_id: tenantId,
        jadwal_ujian_id: { in: validIds },
        status: 'DISQUALIFIED',
      },
      select: { siswa_id: true },
    });

    if (redis && blockedList.length > 0) {
      const keys = Array.from(new Set(blockedList.map((p) => `cbt:${tenantId}:session:${p.siswa_id}`)));
      for (let i = 0; i < keys.length; i += 200) {
        await redis.del(...keys.slice(i, i + 200)).catch(() => null);
      }
    }

    const unblocked = await prisma.cbtPesertaUjian.updateMany({
      where: {
        tenant_id: tenantId,
        jadwal_ujian_id: { in: validIds },
        status: 'DISQUALIFIED',
      },
      data: {
        status: 'STANDBY',
        status_sinkron: 'IDLE',
        log_pelanggaran_json: [],
      },
    });

    await this.invalidateScheduleCaches(tenantId, jadwals, {
      preserveBundles: true,
      reason: 'bulk_unblock_all',
    });

    return {
      action,
      affected_schedules: validIds.length,
      affected_participants: unblocked.count,
      message: `Buka blokir massal berhasil: ${unblocked.count} peserta dibuka kembali.`,
    };
  }

  /**
   * Beri dispensasi keterlambatan siswa oleh Pengawas
   */
  static async grantDispensasiTerlambat(tenantId: string, jadwalId: string, siswaId: string, currentUser?: any) {
    const jadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id: jadwalId, tenant_id: tenantId },
      select: {
        id: true,
        nama_sesi: true,
        bank_soal_id: true,
        token_ujian: true,
        target_kelas_ids: true,
        setting_keamanan: true,
        BankSoal: { select: { guru_id: true, mapel_id: true, is_shared: true } },
      },
    });
    if (!jadwal) throw new Error('Jadwal tidak ditemukan');
    await this.assertProctorOrPanitiaPermission(tenantId, jadwal, currentUser);

    const currentSetting = (jadwal.setting_keamanan as any) || {};
    const currentDispensasi = Array.isArray(currentSetting.dispensasi_terlambat_siswa_ids)
      ? currentSetting.dispensasi_terlambat_siswa_ids
      : [];
    if (!currentDispensasi.includes(siswaId)) {
      await prisma.cbtJadwalUjian.update({
        where: { id: jadwalId },
        data: {
          setting_keamanan: {
            ...currentSetting,
            dispensasi_terlambat_siswa_ids: [...currentDispensasi, siswaId],
          },
        },
      });
    }
    await this.invalidateScheduleCaches(tenantId, [jadwal], {
      preserveBundles: true,
      reason: 'participant_dispensasi',
    });

    return { success: true };
  }

  /**
   * Transfer Nilai Hasil Ujian CBT ke Lembar Input Nilai e-Rapor (Hak Prerogatif Guru)
   * Mendukung pemilihan slot (sumatif_1, sumatif_2, sumatif_3, sumatif_akhir),
   * Tahun Pelajaran, Semester, Mapel, dan filter Kelas sasaran.
   */
  static async transferToRapor(
    tenantId: string,
    jadwalId: string,
    payload: {
      target_slot: 'sumatif_1' | 'sumatif_2' | 'sumatif_3' | 'sumatif_4' | 'sumatif_akhir';
      tahun_pelajaran_id: string;
      semester_id: string;
      mapel_id?: string;
      kelas_ids?: string[];
      siswa_ids?: string[];
      overwrite_existing?: boolean;
      round_integer?: boolean;
    }
  ) {
    const jadwal = await this.getById(tenantId, jadwalId);
    const effectiveMapelId = payload.mapel_id || jadwal.BankSoal.mapel_id;
    const overwrite = payload.overwrite_existing ?? true;
    const roundInt = payload.round_integer ?? true;

    // Validasi Tahun Pelajaran & Semester milik tenant
    const [tp, rawSem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { id: payload.tahun_pelajaran_id, tenant_id: tenantId },
      }),
      prisma.semester.findFirst({
        where: { id: payload.semester_id, tenant_id: tenantId },
      }),
    ]);

    if (!tp) {
      throw new Error('Tahun Pelajaran tujuan tidak ditemukan.');
    }
    if (!rawSem) {
      throw new Error('Semester tujuan tidak ditemukan.');
    }

    // Pastikan Semester sinkron dengan Tahun Pelajaran tujuan (Cascading Academic Context)
    let sem = rawSem;
    if (rawSem.tahun_pelajaran_id !== tp.id) {
      const matchedSem = await prisma.semester.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          nama_semester: { equals: rawSem.nama_semester, mode: 'insensitive' },
        },
      });
      const fallbackSem =
        matchedSem ||
        (await prisma.semester.findFirst({
          where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id },
          orderBy: { is_active: 'desc' },
        }));
      if (fallbackSem) {
        sem = fallbackSem;
      }
    }
    const effectiveTpId = tp.id;
    const effectiveSemId = sem.id;

    // Ambil seluruh peserta yang telah menyelesaikan ujian (FINISHED)
    const pesertaList = await prisma.cbtPesertaUjian.findMany({
      where: {
        tenant_id: tenantId,
        jadwal_ujian_id: jadwalId,
        status: 'FINISHED',
        ...(payload.kelas_ids && payload.kelas_ids.length > 0
          ? { Siswa: { kelas_id: { in: payload.kelas_ids } } }
          : {}),
        ...(payload.siswa_ids && payload.siswa_ids.length > 0
          ? { siswa_id: { in: payload.siswa_ids } }
          : {}),
      },
      include: {
        Siswa: {
          select: {
            id: true,
            nama_siswa: true,
            kelas_id: true,
          },
        },
      },
    });

    if (pesertaList.length === 0) {
      throw new Error('Belum ada peserta berstatus Selesai (FINISHED) pada rombel yang dipilih untuk ditransfer.');
    }

    // Cek otoritas pengaturan sumber nilai rapor (MURNI_CP_MANUAL vs FORMULA_SUMATIF)
    const [tpSumberCfg, globalSumberCfg] = await Promise.all([
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: `RAPOR_SUMBER_NILAI_${effectiveTpId}` },
      }),
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: 'RAPOR_SUMBER_NILAI' },
      }),
    ]);

    const startYear = parseInt((tp.tahun || '').split('/')[0].trim(), 10) || 2024;
    const defaultMode = startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF';
    const activeSumberNilai = (tpSumberCfg?.value || globalSumberCfg?.value || defaultMode) as
      | 'FORMULA_SUMATIF'
      | 'MURNI_CP_MANUAL';

    const siswaIds = pesertaList.map((p) => p.siswa_id);

    // Ambil nilai rapor yang sudah ada agar slot lain tidak tertimpa
    const existingGrades = await prisma.nilaiSiswa.findMany({
      where: {
        tenant_id: tenantId,
        mapel_id: effectiveMapelId,
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
        siswa_id: { in: siswaIds },
      },
    });

    const existingMap = new Map(existingGrades.map((g) => [g.siswa_id, g]));

    // Pastikan SiswaAkademik ter-snapshot secara BULK (1x findMany + 1x createMany, nol N+1 connection spike!)
    const saMap = new Map<string, string>();
    const pesertaWithKelas = pesertaList.filter((p) => Boolean(p.Siswa?.kelas_id));
    if (pesertaWithKelas.length > 0) {
      const targetSiswaIds = Array.from(new Set(pesertaWithKelas.map((p) => p.siswa_id)));
      const existingSa = await prisma.siswaAkademik.findMany({
        where: {
          siswa_id: { in: targetSiswaIds },
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
        },
        select: { id: true, siswa_id: true },
      });
      existingSa.forEach((sa) => saMap.set(sa.siswa_id, sa.id));

      const missingSaPayload = pesertaWithKelas
        .filter((p) => !saMap.has(p.siswa_id))
        .map((p) => ({
          siswa_id: p.siswa_id,
          kelas_id: p.Siswa!.kelas_id!,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          status: 'AKTIF' as const,
        }));

      if (missingSaPayload.length > 0) {
        await prisma.siswaAkademik.createMany({
          data: missingSaPayload,
          skipDuplicates: true,
        });
        const createdSa = await prisma.siswaAkademik.findMany({
          where: {
            siswa_id: { in: missingSaPayload.map((m) => m.siswa_id) },
            tahun_pelajaran_id: effectiveTpId,
            semester_id: effectiveSemId,
          },
          select: { id: true, siswa_id: true },
        });
        createdSa.forEach((sa) => saMap.set(sa.siswa_id, sa.id));
      }
    }

    const operations: Prisma.PrismaPromise<any>[] = [];
    let transferredCount = 0;
    let skippedCount = 0;

    for (const p of pesertaList) {
      const existing = existingMap.get(p.siswa_id);
      const rawScore = Number(p.nilai_akhir ?? 0);
      const cbtScore = roundInt ? Math.round(rawScore) : Math.round(rawScore * 100) / 100;

      // Cek apakah slot tujuan sudah terisi dan guru memilih tidak menimpa
      if (!overwrite && existing) {
        const currentSlotVal =
          payload.target_slot === 'sumatif_1'
            ? existing.sumatif_1
            : payload.target_slot === 'sumatif_2'
            ? existing.sumatif_2
            : payload.target_slot === 'sumatif_3'
            ? existing.sumatif_3
            : payload.target_slot === 'sumatif_4'
            ? existing.sumatif_4
            : existing.nilai_akhir_sumatif;

        if (currentSlotVal !== null && currentSlotVal !== undefined) {
          skippedCount++;
          continue;
        }
      }

      const sum1 = payload.target_slot === 'sumatif_1' ? cbtScore : (existing?.sumatif_1 ?? null);
      const sum2 = payload.target_slot === 'sumatif_2' ? cbtScore : (existing?.sumatif_2 ?? null);
      const sum3 = payload.target_slot === 'sumatif_3' ? cbtScore : (existing?.sumatif_3 ?? null);
      const sum4 = payload.target_slot === 'sumatif_4' ? cbtScore : (existing?.sumatif_4 ?? null);
      const nilaiAkhir =
        payload.target_slot === 'sumatif_akhir' ? cbtScore : (existing?.nilai_akhir_sumatif ?? null);

      const sumatifList = [sum1, sum2, sum3, sum4].filter(
        (v): v is number => v !== undefined && v !== null && !isNaN(v)
      );

      let rataRataSumatif: number | null = null;
      if (sumatifList.length > 0) {
        const total = sumatifList.reduce((acc, curr) => acc + curr, 0);
        rataRataSumatif = Number((total / sumatifList.length).toFixed(2));
      }

      let nilaiRaporFinal: number | null = null;
      if (activeSumberNilai === 'MURNI_CP_MANUAL') {
        nilaiRaporFinal = existing?.nilai_rapor_final ?? nilaiAkhir ?? rataRataSumatif ?? cbtScore;
      } else {
        if (rataRataSumatif !== null && nilaiAkhir !== null) {
          nilaiRaporFinal = Number(((rataRataSumatif + nilaiAkhir) / 2).toFixed(2));
        } else if (nilaiAkhir !== null) {
          nilaiRaporFinal = nilaiAkhir;
        } else if (rataRataSumatif !== null) {
          nilaiRaporFinal = rataRataSumatif;
        }
      }

      const mainNilai = nilaiRaporFinal ?? cbtScore;
      const saId = saMap.get(p.siswa_id) || null;

      operations.push(
        prisma.nilaiSiswa.upsert({
          where: {
            siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
              siswa_id: p.siswa_id,
              mapel_id: effectiveMapelId,
              tahun_pelajaran_id: effectiveTpId,
              semester_id: effectiveSemId,
            },
          },
          update: {
            sumatif_1: sum1,
            sumatif_2: sum2,
            sumatif_3: sum3,
            sumatif_4: sum4,
            rata_rata_sumatif: rataRataSumatif,
            nilai_akhir_sumatif: nilaiAkhir,
            nilai_rapor_final: nilaiRaporFinal,
            nilai: mainNilai,
            ...(saId ? { siswa_akademik_id: saId } : {}),
          },
          create: {
            tenant_id: tenantId,
            siswa_id: p.siswa_id,
            siswa_akademik_id: saId,
            mapel_id: effectiveMapelId,
            tahun_pelajaran_id: effectiveTpId,
            semester_id: effectiveSemId,
            sumatif_1: sum1,
            sumatif_2: sum2,
            sumatif_3: sum3,
            sumatif_4: sum4,
            rata_rata_sumatif: rataRataSumatif,
            nilai_akhir_sumatif: nilaiAkhir,
            nilai_rapor_final: nilaiRaporFinal,
            nilai: mainNilai,
          },
        })
      );

      transferredCount++;
    }

    if (operations.length > 0) {
      const TX_CHUNK_SIZE = 100;
      for (let i = 0; i < operations.length; i += TX_CHUNK_SIZE) {
        await prisma.$transaction(operations.slice(i, i + TX_CHUNK_SIZE));
      }
      void cacheInvalidationService.invalidateRaporCache(tenantId);
    }

    return {
      transferred_count: transferredCount,
      skipped_count: skippedCount,
      total_finished: pesertaList.length,
      target_slot: payload.target_slot,
      mapel_id: effectiveMapelId,
      tahun_pelajaran_id: effectiveTpId,
      semester_id: effectiveSemId,
    };
  }

  /**
   * Kosongkan (Batalkan Transfer) nilai pada 1 slot sumatif e-Rapor tertentu secara aman.
   * Hanya mengosongkan target_slot (sumatif_1..4 atau nilai_akhir_sumatif), slot lain & CP tetap utuh,
   * lalu menghitung ulang rata_rata_sumatif dan nilai_rapor_final secara atomik.
   */
  static async clearRaporSlot(
    tenantId: string,
    jadwalId: string,
    payload: {
      target_slot: 'sumatif_1' | 'sumatif_2' | 'sumatif_3' | 'sumatif_4' | 'sumatif_akhir';
      tahun_pelajaran_id: string;
      semester_id: string;
      mapel_id?: string;
      kelas_ids?: string[];
      siswa_ids?: string[];
    }
  ) {
    const jadwal = await this.getById(tenantId, jadwalId);
    const effectiveMapelId = payload.mapel_id || jadwal.BankSoal.mapel_id;

    const [tp, rawSem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { id: payload.tahun_pelajaran_id, tenant_id: tenantId },
      }),
      prisma.semester.findFirst({
        where: { id: payload.semester_id, tenant_id: tenantId },
      }),
    ]);

    if (!tp) throw new Error('Tahun Pelajaran tujuan tidak ditemukan.');
    if (!rawSem) throw new Error('Semester tujuan tidak ditemukan.');

    let sem = rawSem;
    if (rawSem.tahun_pelajaran_id !== tp.id) {
      const matchedSem = await prisma.semester.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tp.id,
          nama_semester: { equals: rawSem.nama_semester, mode: 'insensitive' },
        },
      });
      const fallbackSem =
        matchedSem ||
        (await prisma.semester.findFirst({
          where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id },
          orderBy: { is_active: 'desc' },
        }));
      if (fallbackSem) sem = fallbackSem;
    }

    const effectiveTpId = tp.id;
    const effectiveSemId = sem.id;

    let targetSiswaIds: string[] = [];
    if (payload.siswa_ids && payload.siswa_ids.length > 0) {
      targetSiswaIds = payload.siswa_ids;
    } else if (payload.kelas_ids && payload.kelas_ids.length > 0) {
      const students = await prisma.siswa.findMany({
        where: { tenant_id: tenantId, kelas_id: { in: payload.kelas_ids } },
        select: { id: true },
      });
      targetSiswaIds = students.map((s) => s.id);
    } else {
      const peserta = await prisma.cbtPesertaUjian.findMany({
        where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId },
        select: { siswa_id: true },
      });
      targetSiswaIds = peserta.map((p) => p.siswa_id);
    }

    if (targetSiswaIds.length === 0) {
      throw new Error('Tidak ada siswa yang dipilih untuk dikosongkan nilainya.');
    }

    const [tpSumberCfg, globalSumberCfg, existingGrades] = await Promise.all([
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: `RAPOR_SUMBER_NILAI_${effectiveTpId}` },
      }),
      prisma.config.findFirst({
        where: { tenant_id: tenantId, key: 'RAPOR_SUMBER_NILAI' },
      }),
      prisma.nilaiSiswa.findMany({
        where: {
          tenant_id: tenantId,
          mapel_id: effectiveMapelId,
          tahun_pelajaran_id: effectiveTpId,
          semester_id: effectiveSemId,
          siswa_id: { in: targetSiswaIds },
        },
      }),
    ]);

    const startYear = parseInt((tp.tahun || '').split('/')[0].trim(), 10) || 2024;
    const defaultMode = startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF';
    const activeSumberNilai = (tpSumberCfg?.value || globalSumberCfg?.value || defaultMode) as
      | 'FORMULA_SUMATIF'
      | 'MURNI_CP_MANUAL';

    const operations: Prisma.PrismaPromise<any>[] = [];
    let clearedCount = 0;
    let skippedCount = 0;

    for (const g of existingGrades) {
      const currentSlotVal =
        payload.target_slot === 'sumatif_1'
          ? g.sumatif_1
          : payload.target_slot === 'sumatif_2'
            ? g.sumatif_2
            : payload.target_slot === 'sumatif_3'
              ? g.sumatif_3
              : payload.target_slot === 'sumatif_4'
                ? g.sumatif_4
                : g.nilai_akhir_sumatif;

      if (currentSlotVal === null || currentSlotVal === undefined) {
        skippedCount++;
        continue;
      }

      const sum1 = payload.target_slot === 'sumatif_1' ? null : (g.sumatif_1 ?? null);
      const sum2 = payload.target_slot === 'sumatif_2' ? null : (g.sumatif_2 ?? null);
      const sum3 = payload.target_slot === 'sumatif_3' ? null : (g.sumatif_3 ?? null);
      const sum4 = payload.target_slot === 'sumatif_4' ? null : (g.sumatif_4 ?? null);
      const nilaiAkhir =
        payload.target_slot === 'sumatif_akhir' ? null : (g.nilai_akhir_sumatif ?? null);

      const sumatifList = [sum1, sum2, sum3, sum4].filter(
        (v): v is number => v !== undefined && v !== null && !isNaN(v)
      );

      let rataRataSumatif: number | null = null;
      if (sumatifList.length > 0) {
        const total = sumatifList.reduce((acc, curr) => acc + curr, 0);
        rataRataSumatif = Number((total / sumatifList.length).toFixed(2));
      }

      let nilaiRaporFinal: number | null = null;
      if (activeSumberNilai === 'MURNI_CP_MANUAL') {
        nilaiRaporFinal = g.nilai_rapor_final ?? nilaiAkhir ?? rataRataSumatif ?? null;
      } else {
        if (rataRataSumatif !== null && nilaiAkhir !== null) {
          nilaiRaporFinal = Number(((rataRataSumatif + nilaiAkhir) / 2).toFixed(2));
        } else if (nilaiAkhir !== null) {
          nilaiRaporFinal = nilaiAkhir;
        } else if (rataRataSumatif !== null) {
          nilaiRaporFinal = rataRataSumatif;
        }
      }

      operations.push(
        prisma.nilaiSiswa.update({
          where: { id: g.id },
          data: {
            sumatif_1: sum1,
            sumatif_2: sum2,
            sumatif_3: sum3,
            sumatif_4: sum4,
            rata_rata_sumatif: rataRataSumatif,
            nilai_akhir_sumatif: nilaiAkhir,
            nilai_rapor_final: nilaiRaporFinal,
            nilai: nilaiRaporFinal ?? 0,
          },
        })
      );
      clearedCount++;
    }

    if (operations.length > 0) {
      const TX_CHUNK_SIZE = 100;
      for (let i = 0; i < operations.length; i += TX_CHUNK_SIZE) {
        await prisma.$transaction(operations.slice(i, i + TX_CHUNK_SIZE));
      }
      void cacheInvalidationService.invalidateRaporCache(tenantId);
    }

    return {
      cleared_count: clearedCount,
      skipped_count: skippedCount,
      target_slot: payload.target_slot,
      mapel_id: effectiveMapelId,
      tahun_pelajaran_id: effectiveTpId,
      semester_id: effectiveSemId,
    };
  }

  /**
   * Gabungkan (Merge) 2 sesi Remedial/Susulan pada Bank Soal yang sama menjadi 1 sesi tunggal.
   * - Peserta yang hanya ada di sesi sumber dipindahkan utuh (beserta jawaban & skor) ke sesi target.
   * - Jika siswa mengerjakan di keduanya, otomatis dipertahankan status terbaik (FINISHED > DISQUALIFIED > IN_PROGRESS > STANDBY)
   *   dan apabila sama-sama FINISHED, diambil nilai_akhir TERTINGGI.
   * - Daftar target_kelas_ids & target_siswa_ids digabungkan (union).
   * - Sesi sumber duplikat dihapus setelah seluruh data aman di sesi target.
   */
  static async mergeRemedialSessions(
    tenantId: string,
    targetJadwalId: string,
    sourceJadwalId: string
  ) {
    if (!sourceJadwalId || targetJadwalId === sourceJadwalId) {
      throw new Error('Pilih dua sesi remedial yang berbeda untuk digabungkan.');
    }

    const [targetJadwal, sourceJadwal] = await Promise.all([
      prisma.cbtJadwalUjian.findFirst({
        where: { id: targetJadwalId, tenant_id: tenantId },
      }),
      prisma.cbtJadwalUjian.findFirst({
        where: { id: sourceJadwalId, tenant_id: tenantId },
      }),
    ]);

    if (!targetJadwal) throw new Error('Sesi remedial tujuan tidak ditemukan.');
    if (!sourceJadwal) throw new Error('Sesi remedial sumber tidak ditemukan.');

    const isRemedialSession = (j: { nama_sesi: string; setting_keamanan: any }) =>
      Boolean((j.setting_keamanan as any)?.is_remedial) ||
      j.nama_sesi.toUpperCase().startsWith('[REMEDIAL');

    if (!isRemedialSession(targetJadwal) || !isRemedialSession(sourceJadwal)) {
      throw new Error('Hanya sesi Remedial / Susulan yang dapat digabungkan.');
    }

    if (targetJadwal.bank_soal_id !== sourceJadwal.bank_soal_id) {
      throw new Error('Kedua sesi remedial harus berasal dari Bank Soal yang sama.');
    }

    const statusRank = (st: string): number => {
      switch (st) {
        case 'FINISHED':
          return 4;
        case 'DISQUALIFIED':
          return 3;
        case 'IN_PROGRESS':
          return 2;
        default:
          return 1;
      }
    };

    const result = await prisma.$transaction(async (tx) => {
      const [targetPesertaList, sourcePesertaList] = await Promise.all([
        tx.cbtPesertaUjian.findMany({
          where: { tenant_id: tenantId, jadwal_ujian_id: targetJadwalId },
        }),
        tx.cbtPesertaUjian.findMany({
          where: { tenant_id: tenantId, jadwal_ujian_id: sourceJadwalId },
        }),
      ]);

      const targetBySiswa = new Map(targetPesertaList.map((p) => [p.siswa_id, p]));
      let movedCount = 0;
      let upgradedCount = 0;
      let keptTargetCount = 0;

      for (const src of sourcePesertaList) {
        const tgt = targetBySiswa.get(src.siswa_id);
        if (!tgt) {
          await tx.cbtPesertaUjian.update({
            where: { id: src.id },
            data: { jadwal_ujian_id: targetJadwalId },
          });
          movedCount++;
        } else {
          const srcRank = statusRank(src.status);
          const tgtRank = statusRank(tgt.status);
          const srcScore = Number(src.nilai_akhir ?? 0);
          const tgtScore = Number(tgt.nilai_akhir ?? 0);

          const srcWins =
            srcRank > tgtRank ||
            (srcRank === tgtRank && srcRank === 4 && srcScore > tgtScore);

          if (srcWins) {
            await tx.cbtPesertaUjian.delete({ where: { id: tgt.id } });
            await tx.cbtPesertaUjian.update({
              where: { id: src.id },
              data: { jadwal_ujian_id: targetJadwalId },
            });
            upgradedCount++;
          } else {
            await tx.cbtPesertaUjian.delete({ where: { id: src.id } });
            keptTargetCount++;
          }
        }
      }

      // Union target_kelas_ids & target_siswa_ids
      const tgtKelas = Array.isArray(targetJadwal.target_kelas_ids)
        ? (targetJadwal.target_kelas_ids as string[])
        : [];
      const srcKelas = Array.isArray(sourceJadwal.target_kelas_ids)
        ? (sourceJadwal.target_kelas_ids as string[])
        : [];
      const mergedKelas = Array.from(new Set([...tgtKelas, ...srcKelas]));

      const tgtSec = (targetJadwal.setting_keamanan as Record<string, any>) || {};
      const srcSec = (sourceJadwal.setting_keamanan as Record<string, any>) || {};
      const tgtSiswa = Array.isArray(tgtSec.target_siswa_ids) ? (tgtSec.target_siswa_ids as string[]) : [];
      const srcSiswa = Array.isArray(srcSec.target_siswa_ids) ? (srcSec.target_siswa_ids as string[]) : [];
      const mergedSiswa = Array.from(new Set([...tgtSiswa, ...srcSiswa]));

      const prevMerged = Array.isArray(tgtSec.merged_from_history) ? tgtSec.merged_from_history : [];
      await tx.cbtJadwalUjian.update({
        where: { id: targetJadwalId },
        data: {
          target_kelas_ids: mergedKelas,
          setting_keamanan: {
            ...tgtSec,
            ...(mergedSiswa.length > 0 ? { target_siswa_ids: mergedSiswa } : {}),
            merged_from_history: [
              ...prevMerged,
              {
                source_id: sourceJadwalId,
                source_nama: sourceJadwal.nama_sesi,
                merged_at: new Date().toISOString(),
                moved_count: movedCount,
                upgraded_count: upgradedCount,
                kept_target_count: keptTargetCount,
              },
            ],
          },
        },
      });

      await tx.cbtJadwalUjian.delete({
        where: { id: sourceJadwalId },
      });

      const finalCount = await tx.cbtPesertaUjian.count({
        where: { tenant_id: tenantId, jadwal_ujian_id: targetJadwalId },
      });

      return {
        target_id: targetJadwalId,
        target_nama: targetJadwal.nama_sesi,
        deleted_source_id: sourceJadwalId,
        deleted_source_nama: sourceJadwal.nama_sesi,
        moved_count: movedCount,
        upgraded_count: upgradedCount,
        kept_target_count: keptTargetCount,
        total_peserta_target: finalCount,
      };
    });

    await this.invalidateScheduleCaches(tenantId, [targetJadwal, sourceJadwal]);
    return result;
  }

  /**
   * Rekap Historis Nilai Before (Sesi Utama) -> After (Sesi Remedial/Susulan)
   * Mendukung baik Remedial 1 kelas maupun Remedial Akbar lintas kelas (berbasis bank_soal_id).
   */
  static async getRemedialHistory(tenantId: string, remedialJadwalId: string) {
    const remedialJadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id: remedialJadwalId, tenant_id: tenantId },
      include: {
        BankSoal: {
          select: {
            id: true,
            judul: true,
            kode_bank: true,
            Mapel: { select: { id: true, nama_mapel: true } },
          },
        },
      },
    });

    if (!remedialJadwal) {
      throw new Error('Sesi remedial tidak ditemukan.');
    }

    const sec = (remedialJadwal.setting_keamanan as Record<string, any>) || {};
    const kktp = Number(sec.kktp_threshold ?? sec.kktp ?? 75) || 75;
    const rawPolicy = String(
      sec.remedial_score_policy || sec.score_policy || sec.kebijakan_nilai || 'max_kktp'
    ).toLowerCase();
    const scorePolicy: 'max_kktp' | 'highest' | 'murni' =
      rawPolicy === 'highest' || rawPolicy === 'tertinggi'
        ? 'highest'
        : rawPolicy === 'murni' || rawPolicy === 'nilai_terakhir'
          ? 'murni'
          : 'max_kktp';

    // 1. Cari seluruh sesi utama (non-remedial) pada bank_soal_id & periode yang sama
    const allSameBankSessions = await prisma.cbtJadwalUjian.findMany({
      where: {
        tenant_id: tenantId,
        bank_soal_id: remedialJadwal.bank_soal_id,
        tahun_pelajaran_id: remedialJadwal.tahun_pelajaran_id,
        semester_id: remedialJadwal.semester_id,
        id: { not: remedialJadwalId },
      },
      select: { id: true, nama_sesi: true, setting_keamanan: true },
    });

    const mainSessionIds = allSameBankSessions
      .filter((s) => {
        const sSec = (s.setting_keamanan as any) || {};
        return !Boolean(sSec.is_remedial) && !s.nama_sesi.toUpperCase().startsWith('[REMEDIAL');
      })
      .map((s) => s.id);

    // Pastikan parent_jadwal_id ikut masuk jika ada
    if (sec.parent_jadwal_id && !mainSessionIds.includes(sec.parent_jadwal_id)) {
      mainSessionIds.push(sec.parent_jadwal_id);
    }

    // 2. Ambil peserta remedial + peserta sesi utama
    const [remedialPesertaList, mainPesertaList] = await Promise.all([
      prisma.cbtPesertaUjian.findMany({
        where: { tenant_id: tenantId, jadwal_ujian_id: remedialJadwalId },
        include: {
          Siswa: {
            select: {
              id: true,
              nis: true,
              nama_siswa: true,
              kelas_id: true,
              Kelas: { select: { id: true, nama_kelas: true } },
            },
          },
        },
      }),
      mainSessionIds.length > 0
        ? prisma.cbtPesertaUjian.findMany({
            where: { tenant_id: tenantId, jadwal_ujian_id: { in: mainSessionIds } },
            select: {
              siswa_id: true,
              status: true,
              nilai_akhir: true,
              waktu_selesai: true,
            },
          })
        : Promise.resolve([]),
    ]);

    // 3. Kumpulkan seluruh siswa terdaftar (dari target_siswa_ids + peserta remedial yang sudah masuk)
    const explicitTargetIds: string[] = Array.isArray(sec.target_siswa_ids) ? sec.target_siswa_ids : [];
    const targetKelasIds: string[] = Array.isArray(remedialJadwal.target_kelas_ids)
      ? (remedialJadwal.target_kelas_ids as string[])
      : [];

    const studentMap = new Map<
      string,
      { id: string; nis: string; nama_siswa: string; kelas_id: string; nama_kelas: string }
    >();

    remedialPesertaList.forEach((p) => {
      if (p.Siswa) {
        studentMap.set(p.siswa_id, {
          id: p.Siswa.id,
          nis: p.Siswa.nis || '-',
          nama_siswa: p.Siswa.nama_siswa,
          kelas_id: p.Siswa.kelas_id || '',
          nama_kelas: p.Siswa.Kelas?.nama_kelas || '-',
        });
      }
    });

    const missingTargetIds = explicitTargetIds.filter((sid) => !studentMap.has(sid));
    if (missingTargetIds.length > 0) {
      const extraStudents = await prisma.siswa.findMany({
        where: { tenant_id: tenantId, id: { in: missingTargetIds } },
        select: {
          id: true,
          nis: true,
          nama_siswa: true,
          kelas_id: true,
          Kelas: { select: { id: true, nama_kelas: true } },
        },
      });
      extraStudents.forEach((st) => {
        studentMap.set(st.id, {
          id: st.id,
          nis: st.nis || '-',
          nama_siswa: st.nama_siswa,
          kelas_id: st.kelas_id || '',
          nama_kelas: st.Kelas?.nama_kelas || '-',
        });
      });
    } else if (studentMap.size === 0 && targetKelasIds.length > 0) {
      const classStudents = await prisma.siswa.findMany({
        where: { tenant_id: tenantId, kelas_id: { in: targetKelasIds }, status: 'AKTIF' },
        select: {
          id: true,
          nis: true,
          nama_siswa: true,
          kelas_id: true,
          Kelas: { select: { id: true, nama_kelas: true } },
        },
      });
      classStudents.forEach((st) => {
        studentMap.set(st.id, {
          id: st.id,
          nis: st.nis || '-',
          nama_siswa: st.nama_siswa,
          kelas_id: st.kelas_id || '',
          nama_kelas: st.Kelas?.nama_kelas || '-',
        });
      });
    }

    // 4. Petakan nilai BEFORE (terbaik di sesi utama) & AFTER (sesi remedial ini)
    const beforeMap = new Map<string, { score: number | null; status: string }>();
    for (const mp of mainPesertaList) {
      const prev = beforeMap.get(mp.siswa_id);
      const mpFinished = mp.status === 'FINISHED';
      const mpScore = mpFinished ? Number(mp.nilai_akhir ?? 0) : null;
      if (!prev) {
        beforeMap.set(mp.siswa_id, { score: mpScore, status: mp.status });
      } else if (mpFinished && (prev.score === null || (mpScore !== null && mpScore > prev.score))) {
        beforeMap.set(mp.siswa_id, { score: mpScore, status: 'FINISHED' });
      }
    }

    const remedialMap = new Map(remedialPesertaList.map((p) => [p.siswa_id, p]));

    const round1 = (n: number) => Math.round(n * 10) / 10;

    const rows = Array.from(studentMap.values())
      .map((st) => {
        const before = beforeMap.get(st.id);
        const rem = remedialMap.get(st.id);

        const beforeScore = before && before.score !== null ? round1(before.score) : null;
        const isSusulan = beforeScore === null;

        const afterStatus = rem?.status || 'NOT_STARTED';
        const remMeta = (rem?.metadata_perangkat as Record<string, any>) || {};
        const remAudit = remMeta.remedial_audit || null;
        const afterFinalFromDb =
          rem && rem.status === 'FINISHED' ? round1(Number(rem.nilai_akhir ?? 0)) : null;

        // Jejak digital skor murni asli hasil pengerjaan remedial (sebelum disesuaikan ke KKTP)
        const rawFromAudit =
          remAudit?.raw_remedial_score !== undefined && remAudit?.raw_remedial_score !== null
            ? Number(remAudit.raw_remedial_score)
            : remAudit?.raw_score !== undefined && remAudit?.raw_score !== null
              ? Number(remAudit.raw_score)
              : null;
        const afterRawScore =
          rem && rem.status === 'FINISHED'
            ? round1(rawFromAudit !== null && !isNaN(rawFromAudit) ? rawFromAudit : Number(rem.nilai_akhir ?? 0))
            : null;

        const afterScore = afterFinalFromDb;

        const delta =
          beforeScore !== null && afterScore !== null
            ? round1(afterScore - beforeScore)
            : null;

        // Nilai final mengikuti nilai_akhir yang sudah diputuskan saat submit ujian
        const finalScore: number | null = afterScore !== null ? afterScore : beforeScore;
        const isTuntas = finalScore !== null && finalScore >= kktp;

        return {
          siswa_id: st.id,
          nis: st.nis,
          nama_siswa: st.nama_siswa,
          kelas_id: st.kelas_id,
          nama_kelas: st.nama_kelas,
          is_susulan: isSusulan,
          before_score: beforeScore,
          before_status: before?.status || 'NOT_TAKEN',
          after_raw_score: afterRawScore,
          after_score: afterScore,
          after_status: afterStatus,
          jumlah_benar: rem?.status === 'FINISHED' ? (rem.jumlah_benar ?? null) : null,
          jumlah_salah: rem?.status === 'FINISHED' ? (rem.jumlah_salah ?? null) : null,
          delta,
          final_score: finalScore,
          is_tuntas: isTuntas,
          waktu_selesai_remedial: rem?.waktu_selesai || null,
        };
      })
      .sort((a, b) => {
        const kCmp = a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true });
        if (kCmp !== 0) return kCmp;
        return a.nama_siswa.localeCompare(b.nama_siswa, 'id');
      });

    const finishedRows = rows.filter((r) => r.after_score !== null);
    const deltaRows = rows.filter((r) => r.delta !== null);
    const beforeRows = rows.filter((r) => r.before_score !== null);

    const avgBefore =
      beforeRows.length > 0
        ? round1(beforeRows.reduce((acc, r) => acc + (r.before_score || 0), 0) / beforeRows.length)
        : null;
    const avgAfter =
      finishedRows.length > 0
        ? round1(finishedRows.reduce((acc, r) => acc + (r.after_score || 0), 0) / finishedRows.length)
        : null;
    const avgDelta =
      deltaRows.length > 0
        ? round1(deltaRows.reduce((acc, r) => acc + (r.delta || 0), 0) / deltaRows.length)
        : null;

    return {
      remedial_id: remedialJadwal.id,
      remedial_nama: remedialJadwal.nama_sesi,
      mapel_nama: remedialJadwal.BankSoal?.Mapel?.nama_mapel || remedialJadwal.BankSoal?.judul || '-',
      kktp,
      score_policy: scorePolicy,
      summary: {
        total_peserta: rows.length,
        selesai_remedial: finishedRows.length,
        belum_selesai: rows.length - finishedRows.length,
        tuntas_count: rows.filter((r) => r.is_tuntas).length,
        belum_tuntas_count: rows.filter((r) => r.after_score !== null && !r.is_tuntas).length,
        susulan_count: rows.filter((r) => r.is_susulan).length,
        avg_before: avgBefore,
        avg_after: avgAfter,
        avg_delta: avgDelta,
      },
      rows,
    };
  }

  /**
   * Tarik daftar sesi CBT & nilai FINISHED untuk 1 kelas & mapel tertentu langsung dari halaman Input Nilai e-Rapor.
   */
  static async getSessionsForRaporPull(
    tenantId: string,
    params: {
      kelas_id: string;
      mapel_id: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
    }
  ) {
    if (!params.kelas_id || !params.mapel_id) {
      throw new Error('Parameter kelas_id dan mapel_id wajib diisi.');
    }

    const sessions = await prisma.cbtJadwalUjian.findMany({
      where: {
        tenant_id: tenantId,
        BankSoal: { mapel_id: params.mapel_id },
        ...(params.tahun_pelajaran_id ? { tahun_pelajaran_id: params.tahun_pelajaran_id } : {}),
        ...(params.semester_id ? { semester_id: params.semester_id } : {}),
      },
      orderBy: { tanggal_mulai: 'desc' },
      include: {
        BankSoal: {
          select: {
            id: true,
            judul: true,
            kode_bank: true,
            Mapel: { select: { id: true, nama_mapel: true } },
          },
        },
        Peserta: {
          where: {
            tenant_id: tenantId,
            Siswa: { kelas_id: params.kelas_id },
          },
          select: {
            siswa_id: true,
            status: true,
            nilai_akhir: true,
            waktu_selesai: true,
          },
        },
      },
    });

    const filtered = sessions.filter((s) => {
      const targetKelas = Array.isArray(s.target_kelas_ids) ? (s.target_kelas_ids as string[]) : [];
      return targetKelas.includes(params.kelas_id) || s.Peserta.length > 0;
    });

    return filtered.map((s) => {
      const sec = (s.setting_keamanan as Record<string, any>) || {};
      const isRemedial = Boolean(sec.is_remedial) || s.nama_sesi.toUpperCase().startsWith('[REMEDIAL');
      const finishedPeserta = s.Peserta.filter((p) => p.status === 'FINISHED');
      return {
        id: s.id,
        nama_sesi: s.nama_sesi,
        bank_soal_id: s.bank_soal_id,
        bank_soal_judul: s.BankSoal?.judul || '-',
        mapel_nama: s.BankSoal?.Mapel?.nama_mapel || '-',
        status: s.status,
        is_remedial: isRemedial,
        tanggal_mulai: s.tanggal_mulai,
        tanggal_selesai: s.tanggal_selesai,
        finished_count: finishedPeserta.length,
        total_peserta_kelas: s.Peserta.length,
        scores: finishedPeserta.map((p) => ({
          siswa_id: p.siswa_id,
          nilai_akhir: Number(p.nilai_akhir ?? 0),
          status: p.status,
        })),
      };
    });
  }

  /**
   * Ploting massal Ruang, Pengawas Ruang, dan Proktor pada banyak Jadwal Ujian sekaligus (Oleh Kurikulum / Panitia)
   */
  static async bulkUpdatePlotting(tenantId: string, items: any[]) {
    const jadwalIds = items.map((i) => i.jadwal_id);
    const existingList = await prisma.cbtJadwalUjian.findMany({
      where: {
        tenant_id: tenantId,
        id: { in: jadwalIds },
      },
      select: {
        id: true,
        token_ujian: true,
        target_kelas_ids: true,
        setting_keamanan: true,
      },
    });

    const existingMap = new Map(existingList.map((j) => [j.id, j]));
    const operations: any[] = [];
    const affectedSchedules: Array<{ id: string; token_ujian?: string | null; target_kelas_ids?: any }> = [];

    for (const item of items) {
      const existingRow = existingMap.get(item.jadwal_id);
      if (!existingRow) continue;
      const currentSetting = (existingRow.setting_keamanan as Record<string, any>) || {};

      const mergedSetting: Record<string, any> = {
        ...currentSetting,
        ...(item.ruang_ujian !== undefined ? { ruang_ujian: item.ruang_ujian } : {}),
        ...(item.pengawas_1_id !== undefined ? { pengawas_1_id: item.pengawas_1_id } : {}),
        ...(item.pengawas_1_nama !== undefined ? { pengawas_1_nama: item.pengawas_1_nama } : {}),
        ...(item.pengawas_1_nip !== undefined ? { pengawas_1_nip: item.pengawas_1_nip } : {}),
        ...(item.pengawas_2_id !== undefined ? { pengawas_2_id: item.pengawas_2_id } : {}),
        ...(item.pengawas_2_nama !== undefined ? { pengawas_2_nama: item.pengawas_2_nama } : {}),
        ...(item.pengawas_2_nip !== undefined ? { pengawas_2_nip: item.pengawas_2_nip } : {}),
        ...(item.proktor_id !== undefined ? { proktor_id: item.proktor_id } : {}),
        ...(item.proktor_nama !== undefined ? { proktor_nama: item.proktor_nama } : {}),
        ...(item.proktor_nip !== undefined ? { proktor_nip: item.proktor_nip } : {}),
      };

      // Hapus tanda tangan digital lama jika identitas pengawas/proktor berubah atau dikosongkan
      if (
        item.pengawas_1_id !== undefined &&
        String(item.pengawas_1_id || '') !== String(currentSetting.pengawas_1_id || '')
      ) {
        delete mergedSetting.tanda_tangan_pengawas_1;
        delete mergedSetting.waktu_ttd_pengawas_1;
      }
      if (
        (item.proktor_id !== undefined &&
          String(item.proktor_id || '') !== String(currentSetting.proktor_id || '')) ||
        (item.pengawas_2_id !== undefined &&
          String(item.pengawas_2_id || '') !== String(currentSetting.pengawas_2_id || ''))
      ) {
        delete mergedSetting.tanda_tangan_proktor;
        delete mergedSetting.waktu_ttd_proktor;
        delete mergedSetting.tanda_tangan_pengawas_2;
        delete mergedSetting.waktu_ttd_pengawas_2;
      }

      const updateData: any = {
        setting_keamanan: mergedSetting,
      };
      if (item.tanggal_mulai) updateData.tanggal_mulai = new Date(item.tanggal_mulai);
      if (item.tanggal_selesai) updateData.tanggal_selesai = new Date(item.tanggal_selesai);

      operations.push(
        prisma.cbtJadwalUjian.update({
          where: { id: item.jadwal_id },
          data: updateData,
        })
      );
      affectedSchedules.push(existingRow);
    }

    if (operations.length > 0) {
      await prisma.$transaction(operations);
      await this.invalidateScheduleCaches(tenantId, affectedSchedules);
      authorizationService.invalidateUserCapabilities();
    }

    return {
      updated_count: operations.length,
    };
  }

  /**
   * Merangkai / Membuat Banyak Jadwal Ujian Serentak Sekaligus dari Daftar Bank Soal (Oleh Kurikulum / Panitia)
   * Idempoten: Tidak akan membuat duplikasi sesi ujian jika kombinasi bank_soal, waktu, dan rombel sudah ada.
   */
  static async bulkCreate(tenantId: string, items: any[]) {
    const bankIds = Array.from(new Set(items.map((i) => i.bank_soal_id)));
    const validStartMs = items
      .map((i) => new Date(i.tanggal_mulai).getTime())
      .filter((t) => Number.isFinite(t));
    const validEndMs = items
      .map((i) => new Date(i.tanggal_selesai).getTime())
      .filter((t) => Number.isFinite(t));
    const minWindowStart =
      validStartMs.length > 0 ? new Date(Math.min(...validStartMs) - 24 * 60 * 60 * 1000) : null;
    const maxWindowEnd =
      validEndMs.length > 0 ? new Date(Math.max(...validEndMs) + 24 * 60 * 60 * 1000) : null;

    const [tenantTz, banks, existingJadwal] = await Promise.all([
      getTenantTimezone(tenantId),
      prisma.cbtBankSoal.findMany({
        where: {
          tenant_id: tenantId,
          id: { in: bankIds },
        },
        include: { _count: { select: { Soal: true } } },
      }),
      // 1. Ambil jadwal eksisting berdasarkan bank soal ATAU irisan jendela waktu batch
      //    agar penggantian Bank Soal tidak pernah menciptakan jadwal duplikat di kelas/ruang/sesi yang sama.
      prisma.cbtJadwalUjian.findMany({
        where: {
          tenant_id: tenantId,
          OR: [
            { bank_soal_id: { in: bankIds } },
            ...(minWindowStart && maxWindowEnd
              ? [{ tanggal_mulai: { lte: maxWindowEnd }, tanggal_selesai: { gte: minWindowStart } }]
              : []),
          ],
        },
        select: {
          id: true,
          bank_soal_id: true,
          tahun_pelajaran_id: true,
          semester_id: true,
          token_ujian: true,
          tanggal_mulai: true,
          tanggal_selesai: true,
          durasi_menit: true,
          nama_sesi: true,
          status: true,
          target_kelas_ids: true,
          setting_keamanan: true,
          BankSoal: { select: { event_id: true } },
        },
      }),
    ]);

    const bankMap = new Map(banks.map((b) => [b.id, b]));

    const eventIdsInBatch = Array.from(
      new Set(
        items
          .map((it) => (it.setting_keamanan as any)?.event_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const customTokenByEventId = new Map<string, string>();
    if (eventIdsInBatch.length > 0) {
      const eventsWithToken = await prisma.cbtEvent.findMany({
        where: { tenant_id: tenantId, id: { in: eventIdsInBatch }, custom_token: { not: null } },
        select: { id: true, custom_token: true },
      });
      eventsWithToken.forEach((ev) => {
        if (ev.custom_token) customTokenByEventId.set(ev.id, ev.custom_token);
      });
    }

    const operations: any[] = [];
    const affectedForCache: Array<{ id?: string; token_ujian?: string | null; target_kelas_ids?: any }> = [];
    const claimedExistingIds = new Set<string>();
    const claimedNewSlots: Array<{
      startMs: number;
      endMs: number;
      eventId: string | null;
      ruang: string;
      kelasIds: string[];
    }> = [];
    const updatedBankSoalIds = new Set<string>();
    let skippedCount = 0;
    let updatedCount = 0;
    let createdCount = 0;

    for (const data of items) {
      const bankSoal = bankMap.get(data.bank_soal_id);
      // Mendukung penjadwalan ujian lebih awal (cangkang bank soal) tanpa harus menunggu butir soal selesai
      if (!bankSoal) continue;

      const itemStartDate = new Date(data.tanggal_mulai);
      const itemDateStr = this.formatLocalDateKey(itemStartDate, tenantTz);
      const itemTargetKelas: string[] = Array.isArray(data.target_kelas_ids) ? data.target_kelas_ids : [];
      const itemEventId = (data.setting_keamanan as any)?.event_id || null;

      // Sinkronisasi alokasi_menit pada Bank Soal jika durasi di jadwal/sesi ujian diubah atau berbeda
      if (
        data.durasi_menit &&
        bankSoal.alokasi_menit !== data.durasi_menit &&
        !updatedBankSoalIds.has(bankSoal.id)
      ) {
        operations.push(
          prisma.cbtBankSoal.update({
            where: { id: bankSoal.id },
            data: { alokasi_menit: data.durasi_menit },
          })
        );
        updatedBankSoalIds.add(bankSoal.id);
        bankSoal.alokasi_menit = data.durasi_menit;
      }

      const matchesEventAndPeriod = (exist: (typeof existingJadwal)[number]) => {
        if (data.tahun_pelajaran_id && exist.tahun_pelajaran_id !== data.tahun_pelajaran_id) return false;
        if (data.semester_id && exist.semester_id !== data.semester_id) return false;
        const existEventId = (exist.setting_keamanan as any)?.event_id || exist.BankSoal?.event_id || null;
        if (itemEventId && existEventId !== itemEventId) return false;
        return true;
      };

      // Cari jadwal eksisting yang cocok (Idempoten & Terisolasi Event/Periode)
      // Prioritas 1: Cocok pada hari lokal yang sama untuk event, periode, bank soal, dan rombel target yang sama
      let matchedExisting = existingJadwal.find((exist) => {
        if (claimedExistingIds.has(exist.id)) return false;
        if (exist.bank_soal_id !== data.bank_soal_id) return false;
        if (!matchesEventAndPeriod(exist)) return false;
        const existDateStr = this.formatLocalDateKey(exist.tanggal_mulai, tenantTz);
        if (existDateStr !== itemDateStr) return false;

        const existTargetKelas: string[] = Array.isArray(exist.target_kelas_ids)
          ? (exist.target_kelas_ids as string[])
          : [];

        return itemTargetKelas.some((kId: string) => existTargetKelas.includes(kId));
      });

      // Prioritas 2: Jika hari pelaksanaan dipindahkan (reschedule), cocokkan jadwal DRAFT pada event, periode, bank soal & rombel yang sama
      if (!matchedExisting) {
        matchedExisting = existingJadwal.find((exist) => {
          if (claimedExistingIds.has(exist.id)) return false;
          if (exist.bank_soal_id !== data.bank_soal_id) return false;
          if (!matchesEventAndPeriod(exist)) return false;
          // Jangan geser jadwal yang sedang berlangsung atau sudah selesai
          if (exist.status && exist.status !== 'DRAFT') return false;

          const existTargetKelas: string[] = Array.isArray(exist.target_kelas_ids)
            ? (exist.target_kelas_ids as string[])
            : [];

          return itemTargetKelas.some((kId: string) => existTargetKelas.includes(kId));
        });
      }

      // Prioritas 3 (Anti-Duplikat Ruang/Kelas/Sesi):
      // Jika Bank Soal diganti ke ID baru pada event/periode & jam yang sama, cocokkan berdasarkan
      // irisan waktu + rombel target (atau ruang ujian yang sama) agar tidak pernah lahir 2 jadwal
      // dan 2 pengawas berbeda di ruang & sesi yang sama!
      const itemStartMsForMatch = itemStartDate.getTime();
      const itemEndMsForMatch = new Date(data.tanggal_selesai).getTime();
      const itemRuangForMatch = String((data.setting_keamanan as any)?.ruang_ujian || '')
        .trim()
        .toUpperCase();

      if (!matchedExisting) {
        matchedExisting = existingJadwal.find((exist) => {
          if (claimedExistingIds.has(exist.id)) return false;
          if (!matchesEventAndPeriod(exist)) return false;
          if (Boolean((exist.setting_keamanan as any)?.is_remedial)) return false;

          const existStartMs = new Date(exist.tanggal_mulai).getTime();
          const existEndMs = new Date(exist.tanggal_selesai).getTime();
          const overlapsTime = existStartMs < itemEndMsForMatch && existEndMs > itemStartMsForMatch;
          if (!overlapsTime) return false;

          const existTargetKelas: string[] = Array.isArray(exist.target_kelas_ids)
            ? (exist.target_kelas_ids as string[])
            : [];
          const hasOverlapClass = itemTargetKelas.some((kId: string) => existTargetKelas.includes(kId));
          const existRuang = String((exist.setting_keamanan as any)?.ruang_ujian || '')
            .trim()
            .toUpperCase();
          const sameRoom = Boolean(itemRuangForMatch && existRuang && itemRuangForMatch === existRuang);

          return hasOverlapClass || sameRoom;
        });
      }

      if (matchedExisting) {
        claimedExistingIds.add(matchedExisting.id);

        // Proteksi sesi ACTIVE/PAUSED/COMPLETED: jangan ubah jam/nama/ruang sesi berjalan agar jadwal mengawas tidak bergeser diam-diam
        if (matchedExisting.status && matchedExisting.status !== 'DRAFT') {
          skippedCount++;
          continue;
        }

        const existStartMs = new Date(matchedExisting.tanggal_mulai).getTime();
        const itemStartMs = itemStartDate.getTime();
        const existEndMs = new Date(matchedExisting.tanggal_selesai).getTime();
        const itemEndMs = new Date(data.tanggal_selesai).getTime();
        const targetDuration = data.durasi_menit ?? bankSoal.alokasi_menit;
        const isBankDiff = matchedExisting.bank_soal_id !== data.bank_soal_id;
        const isDurationDiff = (matchedExisting.durasi_menit || 0) !== targetDuration;
        const isNameDiff = (matchedExisting.nama_sesi || '').trim() !== (data.nama_sesi || '').trim();
        const existDateStr = this.formatLocalDateKey(matchedExisting.tanggal_mulai, tenantTz);
        const isDateDiff = existDateStr !== itemDateStr;

        const existSecurity = (matchedExisting.setting_keamanan as Record<string, any>) || {};
        const newSecurity = (data.setting_keamanan as Record<string, any>) || {};
        const existRuang = String(existSecurity.ruang_ujian || '').trim();
        const newRuang = String(newSecurity.ruang_ujian || '').trim();
        const isRoomDiff = newRuang.length > 0 && existRuang !== newRuang;
        const isRoomNamaDiff =
          String(newSecurity.ruang_ujian_nama || '').trim().length > 0 &&
          String(newSecurity.ruang_ujian_nama || '').trim() !== String(existSecurity.ruang_ujian_nama || '').trim();
        const existKelasJson = JSON.stringify(Array.isArray(matchedExisting.target_kelas_ids) ? matchedExisting.target_kelas_ids : []);
        const newKelasJson = JSON.stringify(itemTargetKelas);
        const isTargetKelasDiff = existKelasJson !== newKelasJson;

        // Jika bank soal, jam mulai/selesai (selisih > 60 detik), tanggal, durasi, nama sesi, target kelas, atau pemetaan ruang diedit:
        if (
          isBankDiff ||
          Math.abs(existStartMs - itemStartMs) > 60000 ||
          Math.abs(existEndMs - itemEndMs) > 60000 ||
          isDateDiff ||
          isDurationDiff ||
          isNameDiff ||
          isRoomDiff ||
          isRoomNamaDiff ||
          isTargetKelasDiff
        ) {
          const mergedSecurity = {
            ...existSecurity,
            ...newSecurity,
            // Pertahankan pengawas & proktor eksisting jika sudah ada di database
            pengawas_1_id: newSecurity.pengawas_1_id || existSecurity.pengawas_1_id,
            pengawas_1_nama: newSecurity.pengawas_1_nama || existSecurity.pengawas_1_nama,
            pengawas_1_nip: newSecurity.pengawas_1_nip || existSecurity.pengawas_1_nip,
            tanda_tangan_pengawas_1: newSecurity.tanda_tangan_pengawas_1 || existSecurity.tanda_tangan_pengawas_1,
            pengawas_2_id: newSecurity.pengawas_2_id || existSecurity.pengawas_2_id,
            pengawas_2_nama: newSecurity.pengawas_2_nama || existSecurity.pengawas_2_nama,
            pengawas_2_nip: newSecurity.pengawas_2_nip || existSecurity.pengawas_2_nip,
            tanda_tangan_pengawas_2: newSecurity.tanda_tangan_pengawas_2 || existSecurity.tanda_tangan_pengawas_2,
            proktor_id: newSecurity.proktor_id || existSecurity.proktor_id,
            proktor_nama: newSecurity.proktor_nama || existSecurity.proktor_nama,
            proktor_nip: newSecurity.proktor_nip || existSecurity.proktor_nip,
            tanda_tangan_proktor: newSecurity.tanda_tangan_proktor || existSecurity.tanda_tangan_proktor,
            ruang_ujian: newSecurity.ruang_ujian || existSecurity.ruang_ujian,
            ruang_ujian_nama: newSecurity.ruang_ujian_nama || existSecurity.ruang_ujian_nama,
          };

          operations.push(
            prisma.cbtJadwalUjian.update({
              where: { id: matchedExisting.id },
              data: {
                bank_soal_id: data.bank_soal_id,
                tanggal_mulai: new Date(data.tanggal_mulai),
                tanggal_selesai: new Date(data.tanggal_selesai),
                durasi_menit: targetDuration,
                nama_sesi: data.nama_sesi.trim(),
                target_kelas_ids: itemTargetKelas,
                setting_keamanan: mergedSecurity,
              },
            })
          );
          affectedForCache.push({
            id: matchedExisting.id,
            token_ujian: matchedExisting.token_ujian,
            target_kelas_ids: itemTargetKelas,
          });
          updatedCount++;
        } else {
          skippedCount++;
        }
        continue;
      }

      // Guard Intra-Batch: cegah duplikasi slot (kelas/ruang + irisan waktu) di dalam satu payload bulkCreate yang sama
      const hasInBatchCollision = claimedNewSlots.some((slot) => {
        if (itemEventId && slot.eventId && slot.eventId !== itemEventId) return false;
        const overlaps = slot.startMs < itemEndMsForMatch && slot.endMs > itemStartMsForMatch;
        if (!overlaps) return false;
        const sameRoom = Boolean(itemRuangForMatch && slot.ruang && itemRuangForMatch === slot.ruang);
        const sameClass = itemTargetKelas.some((kId: string) => slot.kelasIds.includes(kId));
        return sameRoom || sameClass;
      });
      if (hasInBatchCollision) {
        skippedCount++;
        continue;
      }
      claimedNewSlots.push({
        startMs: itemStartMsForMatch,
        endMs: itemEndMsForMatch,
        eventId: itemEventId,
        ruang: itemRuangForMatch,
        kelasIds: itemTargetKelas,
      });

      // Jika belum ada jadwal pada hari dan rombel tersebut, buat jadwal baru
      const customEvToken = itemEventId ? customTokenByEventId.get(String(itemEventId)) : undefined;
      const token = customEvToken || (data.token_ujian ? String(data.token_ujian).trim().toUpperCase() : this.generateToken());
      const normalizedSetting = {
        lock_device: true,
        block_tab_switching: true,
        max_tab_switches: 3,
        shuffle_questions: bankSoal.acak_soal,
        shuffle_options: bankSoal.acak_opsi,
        show_result_instant: false,
        ...(data.setting_keamanan || {}),
      };
      operations.push(
        prisma.cbtJadwalUjian.create({
          data: {
            tenant_id: tenantId,
            bank_soal_id: data.bank_soal_id,
            tahun_pelajaran_id: data.tahun_pelajaran_id,
            semester_id: data.semester_id,
            nama_sesi: data.nama_sesi.trim(),
            token_ujian: token,
            tanggal_mulai: new Date(data.tanggal_mulai),
            tanggal_selesai: new Date(data.tanggal_selesai),
            durasi_menit: data.durasi_menit ?? bankSoal.alokasi_menit,
            toleransi_terlambat_menit: data.toleransi_terlambat_menit ?? 15,
            target_kelas_ids: data.target_kelas_ids,
            setting_keamanan: normalizedSetting,
            status: 'DRAFT',
          },
        })
      );
      affectedForCache.push({
        token_ujian: token,
        target_kelas_ids: data.target_kelas_ids,
      });
      createdCount++;
    }

    if (operations.length === 0) {
      if (skippedCount > 0) {
        return {
          created_count: 0,
          updated_count: 0,
          skipped_count: skippedCount,
          items: [],
          message: `Seluruh ${skippedCount} jadwal ujian yang dipilih sudah sesuai di database (idempoten). Tidak ada jadwal duplikat yang dibuat.`,
        };
      }
      throw new Error('Tidak ada bank soal valid yang memiliki butir soal untuk dijadwalkan');
    }

    const results = await prisma.$transaction(operations);
    await this.invalidateScheduleCaches(tenantId, affectedForCache);

    return {
      created_count: createdCount,
      updated_count: updatedCount,
      skipped_count: skippedCount,
      items: results,
    };
  }

  /**
   * Kirim token ujian via WhatsApp Gateway secara personal ke masing-masing pengawas
   * (hanya berisi daftar sesi & token yang menjadi tugas pengawas tersebut pada hari yang dipilih).
   */
  static async sendTokensToProctorsWa(tenantId: string, jadwalIds: string[], customNote = '') {
    const schedules = await prisma.cbtJadwalUjian.findMany({
      where: {
        tenant_id: tenantId,
        id: { in: jadwalIds },
        status: { notIn: ['COMPLETED', 'ARCHIVED'] },
      },
      include: {
        BankSoal: {
          select: {
            judul: true,
            Mapel: { select: { nama_mapel: true } },
          },
        },
      },
      orderBy: { tanggal_mulai: 'asc' },
    });

    if (schedules.length === 0) {
      throw new Error('Tidak ada jadwal aktif/menunggu untuk dikirim');
    }

    const proctorIdSet = new Set<string>();
    const jadwalByProctor = new Map<string, typeof schedules>();

    for (const j of schedules) {
      const sec = (j.setting_keamanan as any) || {};
      const ids = [sec.pengawas_1_id, sec.pengawas_2_id, sec.proktor_id].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      );
      const uniqueIds = Array.from(new Set(ids));
      for (const pid of uniqueIds) {
        proctorIdSet.add(pid);
        const list = jadwalByProctor.get(pid) || [];
        list.push(j);
        jadwalByProctor.set(pid, list);
      }
    }

    if (proctorIdSet.size === 0) {
      throw new Error('Belum ada pengawas yang di-plot pada jadwal terpilih');
    }

    const gurus = await prisma.guru.findMany({
      where: { tenant_id: tenantId, id: { in: Array.from(proctorIdSet) } },
      select: { id: true, nama_guru: true, no_hp: true },
    });

    const tz = await getTenantTimezone(tenantId);
    const fmtDate = (d: Date) =>
      new Intl.DateTimeFormat('id-ID', {
        timeZone: tz,
        weekday: 'long',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(d);
    const fmtTime = (d: Date) =>
      new Intl.DateTimeFormat('id-ID', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d);

    const { waGatewayService } = await import('@/services/wa-gateway.service');

    let sentCount = 0;
    const skippedNoPhone: string[] = [];
    const failedRecipients: string[] = [];

    for (const guru of gurus) {
      const assigned = jadwalByProctor.get(guru.id) || [];
      if (assigned.length === 0) continue;
      if (!guru.no_hp || guru.no_hp.trim().length < 8) {
        skippedNoPhone.push(guru.nama_guru);
        continue;
      }

      const dateLabel = fmtDate(new Date(assigned[0].tanggal_mulai));
      // Kelompokkan per ruang, lalu di dalam tiap ruang urutkan per waktu/Sesi
      const byRoom = new Map<string, typeof assigned>();
      for (const j of assigned) {
        const sec = (j.setting_keamanan as any) || {};
        const room = (sec.ruang_ujian || sec.ruang_ujian_nama || 'Ruang Ujian').trim();
        const arr = byRoom.get(room) || [];
        arr.push(j);
        byRoom.set(room, arr);
      }
      const sortedRooms = Array.from(byRoom.keys()).sort((a, b) =>
        a.localeCompare(b, 'id', { numeric: true })
      );

      const lines: string[] = [];
      for (const room of sortedRooms) {
        const roomSchedules = [...(byRoom.get(room) || [])].sort(
          (a, b) => new Date(a.tanggal_mulai).getTime() - new Date(b.tanggal_mulai).getTime()
        );
        lines.push(`🏫 *Ruang ${room}*`);
        roomSchedules.forEach((j, idx) => {
          const sec = (j.setting_keamanan as any) || {};
          const mapel = j.BankSoal?.Mapel?.nama_mapel || j.BankSoal?.judul || j.nama_sesi;
          const timeStr = `${fmtTime(new Date(j.tanggal_mulai))}–${fmtTime(new Date(j.tanggal_selesai))}`;
          const tokenStr = sec.tokenless ? 'BEBAS TOKEN' : j.token_ujian || '-';
          lines.push(`  ${idx + 1}. *Sesi ${idx + 1}* (${timeStr}) — ${mapel}`);
          lines.push(`     Token: *${tokenStr}* (${j.status})`);
        });
        lines.push('');
      }

      const msgParts = [
        `*INFO TOKEN PENGAWAS CBT*`,
        `Yth. Bapak/Ibu *${guru.nama_guru}*`,
        `Jadwal Tugas: *${dateLabel}*`,
        '',
        ...lines,
      ];
      if (customNote) {
        msgParts.push('', `Catatan Panitia: ${customNote}`);
      }
      msgParts.push('', '_Mohon simpan token ini sebagai cadangan apabila aplikasi pengawas terkendala di ruang ujian._');

      try {
        await waGatewayService.sendMessageSoft(tenantId, guru.no_hp, msgParts.join('\n'), 'CBT_PROCTOR_TOKEN');
        sentCount++;
      } catch {
        failedRecipients.push(guru.nama_guru);
      }
    }

    return {
      total_proctors: gurus.length,
      sent_count: sentCount,
      skipped_no_phone: skippedNoPhone,
      failed_recipients: failedRecipients,
    };
  }

  /**
   * Detail Jawaban Uraian/Esai Peserta untuk Panel Koreksi Guru
   */
  static async getEssayGradingDetail(tenantId: string, jadwalId: string, siswaId: string) {
    const peserta = await prisma.cbtPesertaUjian.findFirst({
      where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId, siswa_id: siswaId },
      include: {
        Siswa: {
          select: {
            id: true,
            nama_siswa: true,
            nis: true,
            Kelas: { select: { id: true, nama_kelas: true } },
          },
        },
        JadwalUjian: {
          include: {
            BankSoal: {
              include: {
                Mapel: { select: { id: true, nama_mapel: true } },
              },
            },
          },
        },
      },
    });

    if (!peserta) {
      throw new Error('Data pengerjaan siswa tidak ditemukan.');
    }

    const soalList = await prisma.cbtSoal.findMany({
      where: { tenant_id: tenantId, bank_soal_id: peserta.JadwalUjian.bank_soal_id },
      orderBy: { nomor_urut: 'asc' },
    });

    const rawAnswers = Array.isArray(peserta.jawaban_json) ? (peserta.jawaban_json as any[]) : [];
    const ansBySoalId = new Map<string, any>();
    rawAnswers.forEach((a) => {
      if (a?.soal_id) ansBySoalId.set(String(a.soal_id), a);
    });

    const rulesMap = new Map<string, CbtScoringRuleItem>();
    soalList.forEach((s) => {
      rulesMap.set(s.id, {
        id: s.id,
        nomor_urut: s.nomor_urut,
        jenis_soal: normalizeJenisSoal(s.jenis_soal),
        kunci_jawaban: s.kunci_jawaban,
        bobot: Number(s.bobot) || 1,
        opsi_jawaban_json: s.opsi_jawaban_json,
      });
    });

    const evalRes = CbtScoringEngine.evaluateSubmission(rulesMap, rawAnswers, soalList.length);

    const essayItems = soalList
      .filter((s) => normalizeJenisSoal(s.jenis_soal) === 'URAIAN')
      .map((s) => {
        const ans = ansBySoalId.get(s.id);
        return {
          soal_id: s.id,
          nomor_urut: s.nomor_urut,
          konten_pertanyaan: s.konten_pertanyaan,
          gambar_stimulus_url: s.gambar_stimulus_url,
          bobot_maksimal: Number(s.bobot) || 1,
          pedoman_penskoran: s.kunci_jawaban || '',
          pembahasan: s.pembahasan || null,
          jawaban_siswa: String(ans?.jawaban_siswa ?? ''),
          skor_manual:
            ans?.skor_manual !== undefined && ans?.skor_manual !== null ? Number(ans.skor_manual) : null,
          catatan_guru: ans?.catatan_guru || null,
        };
      });

    return {
      jadwal_id: jadwalId,
      nama_sesi: peserta.JadwalUjian.nama_sesi,
      mapel_nama: peserta.JadwalUjian.BankSoal?.Mapel?.nama_mapel || peserta.JadwalUjian.BankSoal?.judul || '-',
      siswa: {
        id: peserta.Siswa.id,
        nama_lengkap: peserta.Siswa.nama_siswa,
        nis: peserta.Siswa.nis,
        nama_kelas: peserta.Siswa.Kelas?.nama_kelas || '-',
      },
      status_peserta: peserta.status,
      nilai_akhir: Number(peserta.nilai_akhir ?? 0),
      nilai_murni: evalRes.raw_score,
      bobot_diperoleh: evalRes.bobot_diperoleh,
      bobot_total: evalRes.bobot_total,
      essay_total: evalRes.essay_total,
      essay_graded: evalRes.essay_graded,
      pending_essay_count: evalRes.pending_essay_count,
      essay_items: essayItems,
    };
  }

  /**
   * Simpan Penilaian Manual Soal Uraian/Esai oleh Guru & Kalkulasi Ulang Nilai Akhir (SSOT)
   */
  static async gradeEssayAnswers(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    grades: Array<{ soal_id: string; skor_manual: number; catatan_guru?: string | null }>,
    user?: any
  ) {
    const peserta = await prisma.cbtPesertaUjian.findFirst({
      where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId, siswa_id: siswaId },
      include: {
        JadwalUjian: {
          include: {
            BankSoal: true,
          },
        },
      },
    });

    if (!peserta) {
      throw new Error('Data peserta ujian tidak ditemukan.');
    }

    const soalList = await prisma.cbtSoal.findMany({
      where: { tenant_id: tenantId, bank_soal_id: peserta.JadwalUjian.bank_soal_id },
      orderBy: { nomor_urut: 'asc' },
    });

    const rulesMap = new Map<string, CbtScoringRuleItem>();
    soalList.forEach((s) => {
      rulesMap.set(s.id, {
        id: s.id,
        nomor_urut: s.nomor_urut,
        jenis_soal: normalizeJenisSoal(s.jenis_soal),
        kunci_jawaban: s.kunci_jawaban,
        bobot: Number(s.bobot) || 1,
        opsi_jawaban_json: s.opsi_jawaban_json,
      });
    });

    const gradeBySoalId = new Map(grades.map((g) => [g.soal_id, g]));
    const existingAnswers: any[] = Array.isArray(peserta.jawaban_json) ? [...(peserta.jawaban_json as any[])] : [];
    const seenIds = new Set<string>();

    const mergedAnswers = existingAnswers.map((ans) => {
      const sid = String(ans?.soal_id || '');
      if (sid) seenIds.add(sid);
      const g = gradeBySoalId.get(sid);
      if (!g) return ans;
      return {
        ...ans,
        skor_manual: g.skor_manual,
        catatan_guru: g.catatan_guru ?? ans?.catatan_guru ?? null,
      };
    });

    for (const [sid, g] of gradeBySoalId.entries()) {
      if (!seenIds.has(sid) && rulesMap.has(sid)) {
        mergedAnswers.push({
          soal_id: sid,
          jawaban_siswa: '',
          is_ragu: false,
          timestamp: Date.now(),
          skor_manual: g.skor_manual,
          catatan_guru: g.catatan_guru ?? null,
        });
      }
    }

    const evaluation = CbtScoringEngine.evaluateSubmission(
      rulesMap,
      mergedAnswers,
      soalList.length || 1
    );

    const { CbtTestEngineService } = await import('./cbt-test-engine.service');
    const { nilaiAkhir, remedialAudit } = await CbtTestEngineService.decideFinalScoreByPolicy(
      tenantId,
      peserta,
      siswaId,
      evaluation.raw_score
    );

    const isDisqualified = peserta.status === 'DISQUALIFIED';
    const existingMeta = (peserta.metadata_perangkat as Record<string, any>) || {};
    const graderName =
      user?.guru_profile?.nama_guru || user?.full_name || user?.nama || user?.email || 'Guru Pengampu';

    const updatedMeta = {
      ...existingMeta,
      grading_summary: {
        has_essay: evaluation.has_essay,
        essay_total: evaluation.essay_total,
        essay_graded: evaluation.essay_graded,
        pending_essay_count: evaluation.pending_essay_count,
        jumlah_parsial: evaluation.jumlah_parsial,
        bobot_diperoleh: evaluation.bobot_diperoleh,
        bobot_total: evaluation.bobot_total,
      },
      essay_grading_audit: {
        graded_by: graderName,
        graded_at: new Date().toISOString(),
      },
      ...(remedialAudit ? { remedial_audit: remedialAudit } : {}),
    };

    const finalStoredScore = isDisqualified ? 0 : nilaiAkhir;

    await prisma.cbtPesertaUjian.update({
      where: { id: peserta.id },
      data: {
        jawaban_json: evaluation.enrichedAnswers,
        jumlah_benar: evaluation.jumlah_benar,
        jumlah_salah: evaluation.jumlah_salah,
        nilai_akhir: new Prisma.Decimal(finalStoredScore),
        metadata_perangkat: updatedMeta,
      },
    });

    if (evaluation.pending_essay_count === 0 && !isDisqualified) {
      setImmediate(() => {
        CbtJadwalService.autoTransferSingleStudentIfEnabled(
          tenantId,
          jadwalId,
          siswaId,
          finalStoredScore
        ).catch(() => null);
      });
    }

    CbtTestEngineService.invalidateClassExamsCache(tenantId);

    return {
      siswa_id: siswaId,
      nilai_akhir: finalStoredScore,
      nilai_murni: evaluation.raw_score,
      bobot_diperoleh: evaluation.bobot_diperoleh,
      bobot_total: evaluation.bobot_total,
      jumlah_benar: evaluation.jumlah_benar,
      jumlah_parsial: evaluation.jumlah_parsial,
      jumlah_salah: evaluation.jumlah_salah,
      pending_essay_count: evaluation.pending_essay_count,
    };
  }
}
