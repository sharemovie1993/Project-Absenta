import { prisma } from '../../../../utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { getTenantTimezone, getTenantOffsetString } from '@/utils/timezone.utils';
import { clearDashboardActionHubCache } from '@/modules/dashboard/services/sub/dashboard-action-hub.service';
import crypto from 'crypto';

const RAPAT_CACHE_TTL = 60; // 1 menit
const AUTO_CLOSE_HOURS_AFTER_END = 12;
const AUTO_CLOSE_COOLDOWN_MS = 2 * 60 * 1000; // 2 menit throttle on-demand per tenant
const autoCloseLastRunMap = new Map<string, number>();

/**
 * Hitung timestamp selesai aktual rapat & batas auto-close (12 jam setelah jam selesai, atau H+1 bila jam_selesai kosong).
 */
export function computeRapatTimeBounds(
  tanggalRapat: Date | string,
  jamMulai?: string | null,
  jamSelesai?: string | null,
  tz: string = 'Asia/Jakarta',
  tzOffset: string = '+07:00'
): { endMs: number; autoCloseMs: number } {
  const dateObj = tanggalRapat instanceof Date ? tanggalRapat : new Date(tanggalRapat);
  const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(dateObj);
  const hhmmRegex = /^([01]?\d|2[0-3]):([0-5]\d)/;

  const endMatch = String(jamSelesai || '').trim().match(hhmmRegex);
  if (endMatch) {
    const hh = endMatch[1].padStart(2, '0');
    const mm = endMatch[2].padStart(2, '0');
    const endMs = new Date(`${dateStr}T${hh}:${mm}:00.000${tzOffset}`).getTime();
    return {
      endMs,
      autoCloseMs: endMs + AUTO_CLOSE_HOURS_AFTER_END * 60 * 60 * 1000,
    };
  }

  // Fallback jika jam_selesai belum diisi:
  // endMs = jam_mulai + 2 jam (atau 17:00 lokal), dan autoCloseMs = max(H+1 00:00 lokal, jam_mulai + 12 jam)
  const startOfDayMs = new Date(`${dateStr}T00:00:00.000${tzOffset}`).getTime();
  const nextDayStartMs = startOfDayMs + 24 * 60 * 60 * 1000;

  const startMatch = String(jamMulai || '').trim().match(hhmmRegex);
  if (startMatch) {
    const hh = startMatch[1].padStart(2, '0');
    const mm = startMatch[2].padStart(2, '0');
    const startMs = new Date(`${dateStr}T${hh}:${mm}:00.000${tzOffset}`).getTime();
    return {
      endMs: startMs + 2 * 60 * 60 * 1000,
      autoCloseMs: Math.max(nextDayStartMs, startMs + AUTO_CLOSE_HOURS_AFTER_END * 60 * 60 * 1000),
    };
  }

  return {
    endMs: startOfDayMs + 17 * 60 * 60 * 1000,
    autoCloseMs: nextDayStartMs,
  };
}

export interface RapatFilterParams {
  status?: string;
  kategori?: string;
  target?: string;
  search?: string;
  tanggalMulai?: string;
  tanggalAkhir?: string;
  tahun_pelajaran_id?: string;
  semester_id?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  page?: number;
  limit?: number;
}

export interface CreateRapatDto {
  nomor_surat?: string;
  judul_rapat: string;
  kategori_rapat?: any; // KategoriRapat enum
  target_peserta?: any; // TargetPesertaRapat enum
  deskripsi?: string;
  tanggal_rapat: string; // ISO date string or YYYY-MM-DD
  jam_mulai: string;
  jam_selesai?: string;
  tempat: string;
  link_daring?: string;
  pimpinan_rapat?: string;
  notulis?: string;
  agenda?: string[] | any;
  notulen_hasil?: string;
  file_lampiran?: string[];
  status?: any; // StatusRapat enum
  tahun_pelajaran_id?: string | null;
  semester_id?: string | null;
  autoPopulatePeserta?: boolean;
  target_mapel_ids?: string[];
}

export class RapatService {
  /**
   * Menyelesaikan konteks akademik (Tahun Pelajaran & Semester), dengan fallback ke periode aktif tenant.
   */
  static async resolveAcademicContext(
    tenantId: string,
    tahunPelajaranId?: string | null,
    semesterId?: string | null
  ): Promise<{ tahun_pelajaran_id: string | null; semester_id: string | null }> {
    let resolvedTpId =
      tahunPelajaranId && tahunPelajaranId !== 'ALL' ? String(tahunPelajaranId).trim() : null;
    let resolvedSemId =
      semesterId && semesterId !== 'ALL' ? String(semesterId).trim() : null;

    if (resolvedSemId && !resolvedTpId) {
      const sem = await prisma.semester.findFirst({
        where: { id: resolvedSemId, tenant_id: tenantId },
        select: { id: true, tahun_pelajaran_id: true },
      });
      if (sem) {
        resolvedTpId = sem.tahun_pelajaran_id;
      }
    }

    if (!resolvedTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      resolvedTpId = activeTp?.id || null;
    }

    if (!resolvedSemId && resolvedTpId) {
      const activeSem = await prisma.semester.findFirst({
        where: { tenant_id: tenantId, tahun_pelajaran_id: resolvedTpId, is_active: true },
        select: { id: true },
      });
      if (activeSem) {
        resolvedSemId = activeSem.id;
      } else {
        const fallbackSem = await prisma.semester.findFirst({
          where: { tenant_id: tenantId, tahun_pelajaran_id: resolvedTpId },
          orderBy: { created_at: 'desc' },
          select: { id: true },
        });
        resolvedSemId = fallbackSem?.id || null;
      }
    }

    return {
      tahun_pelajaran_id: resolvedTpId,
      semester_id: resolvedSemId,
    };
  }

  static async invalidateRapatCache(tenantId: string): Promise<void> {
    try {
      await Promise.all([
        cacheService.deletePattern(`rapat:${tenantId}:*`),
        cacheService.deletePattern(`pkks:${tenantId}:*`),
      ]);
    } catch {
      // Abaikan kegagalan invalidasi cache agar mutasi tetap berhasil
    }
    clearDashboardActionHubCache(tenantId);
  }

  /**
   * Auto-selesai rapat kadaluarsa:
   * Menutup otomatis rapat berstatus DIJADWALKAN / BERLANGSUNG yang sudah melewati
   * 12 jam pasca jam_selesai (atau H+1 jika jam_selesai kosong).
   */
  static async autoCloseExpiredMeetings(
    tenantId?: string,
    force: boolean = false
  ): Promise<{ closedCount: number; affectedTenants: string[] }> {
    const nowMs = Date.now();
    const throttleKey = tenantId || '__ALL__';
    if (!force) {
      const lastRun = autoCloseLastRunMap.get(throttleKey) || 0;
      if (nowMs - lastRun < AUTO_CLOSE_COOLDOWN_MS) {
        return { closedCount: 0, affectedTenants: [] };
      }
    }
    autoCloseLastRunMap.set(throttleKey, nowMs);

    try {
      const candidates = await prisma.rapatMaster.findMany({
        where: {
          ...(tenantId ? { tenant_id: tenantId } : {}),
          status: { in: ['DIJADWALKAN', 'BERLANGSUNG'] },
        },
        select: {
          id: true,
          tenant_id: true,
          tanggal_rapat: true,
          jam_mulai: true,
          jam_selesai: true,
        },
      });

      if (candidates.length === 0) {
        return { closedCount: 0, affectedTenants: [] };
      }

      const tzCache = new Map<string, { tz: string; offset: string }>();
      const idsToClose: string[] = [];
      const affectedTenantSet = new Set<string>();

      for (const r of candidates) {
        let tzInfo = tzCache.get(r.tenant_id);
        if (!tzInfo) {
          const tz = await getTenantTimezone(r.tenant_id);
          tzInfo = { tz, offset: getTenantOffsetString(tz) };
          tzCache.set(r.tenant_id, tzInfo);
        }
        const { autoCloseMs } = computeRapatTimeBounds(
          r.tanggal_rapat,
          r.jam_mulai,
          r.jam_selesai,
          tzInfo.tz,
          tzInfo.offset
        );
        if (nowMs >= autoCloseMs) {
          idsToClose.push(r.id);
          affectedTenantSet.add(r.tenant_id);
        }
      }

      if (idsToClose.length === 0) {
        return { closedCount: 0, affectedTenants: [] };
      }

      await prisma.rapatMaster.updateMany({
        where: {
          id: { in: idsToClose },
          status: { in: ['DIJADWALKAN', 'BERLANGSUNG'] },
        },
        data: {
          status: 'SELESAI',
          updated_at: new Date(),
        },
      });

      const affectedTenants = Array.from(affectedTenantSet);
      await Promise.all(affectedTenants.map((tid) => this.invalidateRapatCache(tid)));

      return { closedCount: idsToClose.length, affectedTenants };
    } catch {
      return { closedCount: 0, affectedTenants: [] };
    }
  }

  /**
   * Mengambil daftar seluruh rapat di tenant dengan filter, statistik kehadiran, dan pagination
   */
  static async listRapat(tenantId: string, params: RapatFilterParams = {}) {
    await this.autoCloseExpiredMeetings(tenantId);
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
    const skip = (page - 1) * limit;

    const rawTpId = params.tahun_pelajaran_id || params.tahunPelajaranId;
    const rawSemId = params.semester_id || params.semesterId;
    const tpId = rawTpId && rawTpId !== 'ALL' ? String(rawTpId).trim() : '';
    const semId = rawSemId && rawSemId !== 'ALL' ? String(rawSemId).trim() : '';
    const searchKey = (params.search || '').trim().toLowerCase();

    const cacheKey = `rapat:${tenantId}:list:${params.status || 'ALL'}:${params.kategori || 'ALL'}:${params.target || 'ALL'}:${tpId || 'ALL'}:${semId || 'ALL'}:${params.tanggalMulai || ''}:${params.tanggalAkhir || ''}:${searchKey}:${page}:${limit}`;
    try {
      const cached = await cacheService.get<any>(cacheKey);
      if (cached) return cached;
    } catch {
      // Lanjutkan ke query database
    }

    const where: any = {
      tenant_id: tenantId,
    };
    const andConditions: any[] = [];

    if (params.status && params.status !== 'ALL') {
      where.status = params.status;
    }

    if (params.kategori && params.kategori !== 'ALL') {
      where.kategori_rapat = params.kategori;
    }

    if (params.target && params.target !== 'ALL') {
      where.target_peserta = params.target;
    }

    if (params.search && params.search.trim() !== '') {
      const q = params.search.trim();
      andConditions.push({
        OR: [
          { judul_rapat: { contains: q, mode: 'insensitive' } },
          { tempat: { contains: q, mode: 'insensitive' } },
          { pimpinan_rapat: { contains: q, mode: 'insensitive' } },
          { nomor_surat: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    if (tpId) {
      const activeCtx = await this.resolveAcademicContext(tenantId);
      if (semId) {
        if (tpId === activeCtx.tahun_pelajaran_id && semId === activeCtx.semester_id) {
          andConditions.push({
            OR: [
              { tahun_pelajaran_id: tpId, semester_id: semId },
              { tahun_pelajaran_id: null, semester_id: null },
            ],
          });
        } else {
          andConditions.push({ tahun_pelajaran_id: tpId, semester_id: semId });
        }
      } else if (tpId === activeCtx.tahun_pelajaran_id) {
        andConditions.push({
          OR: [{ tahun_pelajaran_id: tpId }, { tahun_pelajaran_id: null }],
        });
      } else {
        andConditions.push({ tahun_pelajaran_id: tpId });
      }
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    if (params.tanggalMulai || params.tanggalAkhir) {
      where.tanggal_rapat = {};
      if (params.tanggalMulai) {
        where.tanggal_rapat.gte = new Date(params.tanggalMulai);
      }
      if (params.tanggalAkhir) {
        const endDate = new Date(params.tanggalAkhir);
        endDate.setHours(23, 59, 59, 999);
        where.tanggal_rapat.lte = endDate;
      }
    }

    const [total, items] = await Promise.all([
      prisma.rapatMaster.count({ where }),
      prisma.rapatMaster.findMany({
        where,
        include: {
          TahunPelajaran: { select: { id: true, tahun: true } },
          Semester: { select: { id: true, nama_semester: true } },
          PesertaRapat: {
            select: {
              id: true,
              is_hadir: true,
              metode_kehadiran: true,
            },
          },
        },
        orderBy: [
          { tanggal_rapat: 'desc' },
          { jam_mulai: 'desc' },
        ],
        skip,
        take: limit,
      }),
    ]);

    const formattedItems = items.map((r: any) => {
      const totalPeserta = r.PesertaRapat.length;
      const hadirCount = r.PesertaRapat.filter((p: any) => p.is_hadir).length;
      const persentaseHadir = totalPeserta > 0 ? Math.round((hadirCount / totalPeserta) * 100) : 0;

      // Exclude raw peserta list for light list payloads
      const { PesertaRapat, ...rest } = r;
      return {
        ...rest,
        stats: {
          totalPeserta,
          hadirCount,
          belumHadirCount: totalPeserta - hadirCount,
          persentaseHadir,
        },
      };
    });

    const result = {
      items: formattedItems,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };

    try {
      await cacheService.set(cacheKey, result, RAPAT_CACHE_TTL);
    } catch {
      // Abaikan kegagalan penulisan cache
    }
    return result;
  }

  /**
   * Mengambil detail lengkap rapat tertentu beserta daftar seluruh pesertanya
   */
  static async getRapatDetail(tenantId: string, rapatId: string) {
    let rapat = await prisma.rapatMaster.findFirst({
      where: { id: rapatId, tenant_id: tenantId },
      include: {
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true } },
        PesertaRapat: {
          orderBy: [
            { is_hadir: 'desc' },
            { nama_peserta: 'asc' },
          ],
        },
      },
    });

    if (!rapat) {
      throw new Error('Data rapat tidak ditemukan.');
    }

    // Pastikan seluruh target undangan broadcast terdaftar di PesertaRapat agar hitungan DIUNDANG / BELUM HADIR akurat
    const targetUpper = String(rapat.target_peserta || '').toUpperCase();
    const isAutoSyncTarget =
      targetUpper === 'SEMUA_GURU' ||
      targetUpper === 'GURU_DAN_STAF' ||
      targetUpper === 'WALI_KELAS';
    const hasOnlyScannedOrEmpty =
      rapat.PesertaRapat.length === 0 || rapat.PesertaRapat.every((p: any) => p.is_hadir);

    if (isAutoSyncTarget && hasOnlyScannedOrEmpty && rapat.status !== 'SELESAI' && rapat.status !== 'DIBATALKAN') {
      const insertedCount = await this.populateInitialAttendees(
        tenantId,
        rapatId,
        rapat.target_peserta,
        rapat.tahun_pelajaran_id
      ).catch(() => 0);
      if (insertedCount > 0) {
        rapat = (await prisma.rapatMaster.findFirst({
          where: { id: rapatId, tenant_id: tenantId },
          include: {
            TahunPelajaran: { select: { id: true, tahun: true } },
            Semester: { select: { id: true, nama_semester: true } },
            PesertaRapat: {
              orderBy: [
                { is_hadir: 'desc' },
                { nama_peserta: 'asc' },
              ],
            },
          },
        }))!;
      }
    }

    const pesertaIds = Array.from(
      new Set(
        rapat.PesertaRapat.map((p: any) => p.peserta_id).filter((id: any): id is string => Boolean(id))
      )
    );
    const photoMap = new Map<string, string>();
    if (pesertaIds.length > 0) {
      const [gurus, siswas] = await Promise.all([
        prisma.guru
          .findMany({
            where: { tenant_id: tenantId, id: { in: pesertaIds } },
            select: { id: true, foto: true },
          })
          .catch(() => []),
        prisma.siswa
          .findMany({
            where: { tenant_id: tenantId, id: { in: pesertaIds } },
            select: { id: true, foto: true },
          })
          .catch(() => []),
      ]);
      gurus.forEach((g: any) => {
        if (g.foto) photoMap.set(g.id, g.foto);
      });
      siswas.forEach((s: any) => {
        if (s.foto && !photoMap.has(s.id)) photoMap.set(s.id, s.foto);
      });
    }

    const enrichedPeserta = rapat.PesertaRapat.map((p: any) => ({
      ...p,
      foto_url: p.peserta_id ? photoMap.get(p.peserta_id) || null : null,
    }));

    const totalPeserta = enrichedPeserta.length;
    const hadirCount = enrichedPeserta.filter((p: any) => p.is_hadir).length;
    const izinCount = enrichedPeserta.filter((p: any) => p.metode_kehadiran === 'IZIN').length;
    const sakitCount = enrichedPeserta.filter((p: any) => p.metode_kehadiran === 'SAKIT').length;
    const belumHadirCount = totalPeserta - hadirCount - izinCount - sakitCount;
    const persentaseHadir = totalPeserta > 0 ? Math.round((hadirCount / totalPeserta) * 100) : 0;

    const pollings = await this.getPollings(tenantId, rapatId).catch(() => []);

    return {
      ...rapat,
      PesertaRapat: enrichedPeserta,
      Pollings: pollings,
      stats: {
        totalPeserta,
        hadirCount,
        izinCount,
        sakitCount,
        belumHadirCount: Math.max(0, belumHadirCount),
        persentaseHadir,
      },
    };
  }

  /**
   * Membuat rapat baru lengkap dengan token QR presensi unik dan auto-populate peserta awal
   */
  static async createRapat(tenantId: string, payload: CreateRapatDto, createdByUserId?: string) {
    const qrToken = `RAPAT-${Date.now()}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    const parsedDate = new Date(payload.tanggal_rapat);
    const { tahun_pelajaran_id, semester_id } = await this.resolveAcademicContext(
      tenantId,
      payload.tahun_pelajaran_id,
      payload.semester_id
    );

    const rapat = await prisma.rapatMaster.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id,
        semester_id,
        nomor_surat: payload.nomor_surat,
        judul_rapat: payload.judul_rapat,
        kategori_rapat: payload.kategori_rapat || 'DEWAN_GURU',
        target_peserta: payload.target_peserta || 'SEMUA_GURU',
        deskripsi: payload.deskripsi,
        tanggal_rapat: parsedDate,
        jam_mulai: payload.jam_mulai || '08:00',
        jam_selesai: payload.jam_selesai,
        tempat: payload.tempat || 'Aula Utama',
        link_daring: payload.link_daring,
        pimpinan_rapat: payload.pimpinan_rapat,
        notulis: payload.notulis,
        agenda: payload.agenda ? JSON.parse(JSON.stringify(payload.agenda)) : undefined,
        notulen_hasil: payload.notulen_hasil,
        file_lampiran: payload.file_lampiran ? JSON.parse(JSON.stringify(payload.file_lampiran)) : undefined,
        qr_token: qrToken,
        status: payload.status || 'DIJADWALKAN',
        created_by_user_id: createdByUserId,
      },
    });

    // Otomatis populasi daftar peserta awal jika diminta
    if (payload.autoPopulatePeserta !== false) {
      await this.populateInitialAttendees(
        tenantId,
        rapat.id,
        rapat.target_peserta,
        tahun_pelajaran_id,
        payload.target_mapel_ids
      );
    }

    await this.invalidateRapatCache(tenantId);
    return this.getRapatDetail(tenantId, rapat.id);
  }

  /**
   * Mengisi daftar peserta rapat secara otomatis sesuai target_peserta
   */
  static async populateInitialAttendees(
    tenantId: string,
    rapatId: string,
    targetPeserta: string,
    tahunPelajaranId?: string | null,
    targetMapelIds?: string[]
  ): Promise<number> {
    const existingRows = await prisma.rapatPeserta.findMany({
      where: { rapat_id: rapatId },
      select: { peserta_id: true, nomor_identitas: true },
    });
    const existingIds = new Set(existingRows.map((e) => e.peserta_id).filter(Boolean));
    const existingNums = new Set(
      existingRows
        .map((e) => String(e.nomor_identitas || '').trim())
        .filter((v) => v && v !== '-')
    );

    const insertMissing = async (rows: any[]): Promise<number> => {
      const toInsert = rows
        .filter(
          (r) =>
            !(r.peserta_id && existingIds.has(r.peserta_id)) &&
            !(r.nomor_identitas && r.nomor_identitas !== '-' && existingNums.has(String(r.nomor_identitas).trim()))
        )
        .map((r) => ({
          ...r,
          nama_peserta: String(r.nama_peserta || 'Peserta').slice(0, 150),
          nomor_identitas: r.nomor_identitas ? String(r.nomor_identitas).slice(0, 50) : null,
          jabatan_keterangan: r.jabatan_keterangan ? String(r.jabatan_keterangan).slice(0, 150) : null,
          no_hp: r.no_hp ? String(r.no_hp).slice(0, 30) : undefined,
        }));
      if (toInsert.length > 0) {
        await prisma.rapatPeserta.createMany({
          data: toInsert,
          skipDuplicates: true,
        });
      }
      return toInsert.length;
    };

    if (targetPeserta === 'SEMUA_GURU' || targetPeserta === 'GURU_DAN_STAF' || targetPeserta === 'GURU_MAPEL') {
      const mapelFilter = Array.isArray(targetMapelIds) && targetMapelIds.length > 0 ? targetMapelIds : null;
      const whereGuru: any = { tenant_id: tenantId };

      if (targetPeserta === 'SEMUA_GURU') {
        whereGuru.OR = [
          { jenis_ptk: { in: ['PENDIDIK', 'GURU', 'KEPALA_SEKOLAH'] } },
          { jenis_ptk: null },
        ];
      } else if (targetPeserta === 'GURU_MAPEL') {
        whereGuru.GuruMapel = {
          some: {
            tenant_id: tenantId,
            ...(mapelFilter ? { mapel_id: { in: mapelFilter } } : {}),
            ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
          },
        };
      }

      const rawGurus = await prisma.guru.findMany({
        where: whereGuru,
        select: {
          id: true,
          nama_guru: true,
          nip: true,
          nuptk: true,
          jabatan: true,
          jenis_ptk: true,
          no_hp: true,
          GuruMapel: {
            where: mapelFilter ? { mapel_id: { in: mapelFilter } } : undefined,
            select: { Mapel: { select: { nama_mapel: true } } },
            take: 3,
          },
        },
        orderBy: { nama_guru: 'asc' },
      });

      const gurus = targetPeserta === 'SEMUA_GURU'
        ? rawGurus.filter((g: any) => {
            if (g.jenis_ptk) return String(g.jenis_ptk).toUpperCase() !== 'TENAGA_KEPENDIDIKAN';
            const jab = String(g.jabatan || '').toUpperCase();
            return !(jab.includes('TATA USAHA') || jab === 'TU' || jab.startsWith('STAF TU'));
          })
        : rawGurus;

      const pesertaData = gurus.map((g: any) => {
        const mapelNames = (g.GuruMapel || [])
          .map((gm: any) => gm.Mapel?.nama_mapel)
          .filter(Boolean)
          .join(', ');
        return {
          tenant_id: tenantId,
          rapat_id: rapatId,
          tipe_peserta: (g.jenis_ptk?.toUpperCase().includes('TENDIK') || g.jabatan?.toUpperCase().includes('TU') ? 'STAF_TU' : 'GURU') as any,
          peserta_id: g.id,
          nama_peserta: g.nama_guru,
          nomor_identitas: g.nip || g.nuptk || '-',
          jabatan_keterangan: mapelNames || g.jabatan || g.jenis_ptk || 'Tenaga Pendidik',
          no_hp: g.no_hp || undefined,
          is_hadir: false,
          metode_kehadiran: 'BELUM_HADIR' as any,
        };
      });

      return await insertMissing(pesertaData);
    } else if (targetPeserta === 'SISWA') {
      const siswas = await prisma.siswa.findMany({
        where: { tenant_id: tenantId, status: 'AKTIF' },
        select: {
          id: true,
          nama_siswa: true,
          nisn: true,
          nis: true,
          no_hp: true,
          Kelas: { select: { nama_kelas: true } },
        },
        orderBy: { nama_siswa: 'asc' },
        take: 500, // Batas aman untuk bulk
      });

      const pesertaData = siswas.map((s: any) => ({
        tenant_id: tenantId,
        rapat_id: rapatId,
        tipe_peserta: 'SISWA' as any,
        peserta_id: s.id,
        nama_peserta: s.nama_siswa,
        nomor_identitas: s.nisn || s.nis || '-',
        jabatan_keterangan: `Siswa (${s.Kelas?.nama_kelas || 'Kelas'})`,
        no_hp: s.no_hp || undefined,
        is_hadir: false,
        metode_kehadiran: 'BELUM_HADIR' as any,
      }));

      return await insertMissing(pesertaData);
    } else if (targetPeserta === 'WALI_MURID') {
      const orangTuas = await prisma.orangTuaSiswa.findMany({
        where: { Siswa: { tenant_id: tenantId } },
        include: {
          Siswa: {
            select: {
              nama_siswa: true,
              Kelas: { select: { nama_kelas: true } },
            },
          },
        },
        take: 500,
      });

      const pesertaData = orangTuas.map((ot: any) => ({
        tenant_id: tenantId,
        rapat_id: rapatId,
        tipe_peserta: 'ORANG_TUA' as any,
        peserta_id: ot.id,
        nama_peserta: ot.nama_ayah || ot.nama_ibu || `Wali dari ${ot.Siswa?.nama_siswa || 'Siswa'}`,
        nomor_identitas: ot.no_hp_ayah || ot.no_hp_ibu || '-',
        jabatan_keterangan: `Orang Tua (${ot.Siswa?.nama_siswa || ''} - ${ot.Siswa?.Kelas?.nama_kelas || ''})`,
        no_hp: ot.no_hp_ayah || ot.no_hp_ibu || undefined,
        is_hadir: false,
        metode_kehadiran: 'BELUM_HADIR' as any,
      }));

      return await insertMissing(pesertaData);
    } else if (targetPeserta === 'WALI_KELAS') {
      const targetTpId =
        tahunPelajaranId ||
        (
          await prisma.tahunPelajaran.findFirst({
            where: { tenant_id: tenantId, is_active: true },
            select: { id: true },
          })
        )?.id;

      const assignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          kelas_id: { not: null },
          Position: { code: { in: ['WALIKELAS', 'WALI_KELAS', 'WALI'] } },
          ...(targetTpId ? { OR: [{ tahun_pelajaran_id: targetTpId }, { tahun_pelajaran_id: null }] } : {}),
        },
        include: {
          Kelas: { select: { nama_kelas: true } },
          User: {
            include: {
              Guru: {
                select: {
                  id: true,
                  nama_guru: true,
                  nip: true,
                  nuptk: true,
                  jabatan: true,
                  jenis_ptk: true,
                  no_hp: true,
                },
              },
            },
          },
        },
      });

      const guruMap = new Map<string, { guru: any; kelasNames: Set<string> }>();
      for (const a of assignments as any[]) {
        const guru = a.User?.Guru;
        if (!guru?.id) continue;
        if (!guruMap.has(guru.id)) {
          guruMap.set(guru.id, { guru, kelasNames: new Set<string>() });
        }
        if (a.Kelas?.nama_kelas) {
          guruMap.get(guru.id)!.kelasNames.add(a.Kelas.nama_kelas);
        }
      }

      const pesertaData = Array.from(guruMap.values())
        .sort((a, b) => String(a.guru.nama_guru || '').localeCompare(String(b.guru.nama_guru || '')))
        .map(({ guru, kelasNames }) => {
          const kelasList = Array.from(kelasNames).sort().join(', ');
          return {
            tenant_id: tenantId,
            rapat_id: rapatId,
            tipe_peserta: 'GURU' as any,
            peserta_id: guru.id,
            nama_peserta: guru.nama_guru,
            nomor_identitas: guru.nip || guru.nuptk || '-',
            jabatan_keterangan: kelasList ? `Wali Kelas ${kelasList}` : 'Wali Kelas',
            no_hp: guru.no_hp || undefined,
            is_hadir: false,
            metode_kehadiran: 'BELUM_HADIR' as any,
          };
        });

      return await insertMissing(pesertaData);
    }
    return 0;
  }

  /**
   * Memperbarui informasi rapat, status, dan notulen keputusan
   */
  static async updateRapat(tenantId: string, rapatId: string, payload: Partial<CreateRapatDto>) {
    const existing = await prisma.rapatMaster.findFirst({
      where: { id: rapatId, tenant_id: tenantId },
    });

    if (!existing) {
      throw new Error('Data rapat tidak ditemukan.');
    }

    const dataToUpdate: any = {};

    if (payload.nomor_surat !== undefined) dataToUpdate.nomor_surat = payload.nomor_surat;
    if (payload.judul_rapat !== undefined) dataToUpdate.judul_rapat = payload.judul_rapat;
    if (payload.kategori_rapat !== undefined) dataToUpdate.kategori_rapat = payload.kategori_rapat;
    if (payload.target_peserta !== undefined) dataToUpdate.target_peserta = payload.target_peserta;
    if (payload.deskripsi !== undefined) dataToUpdate.deskripsi = payload.deskripsi;
    if (payload.tanggal_rapat !== undefined) dataToUpdate.tanggal_rapat = new Date(payload.tanggal_rapat);
    if (payload.jam_mulai !== undefined) dataToUpdate.jam_mulai = payload.jam_mulai;
    if (payload.jam_selesai !== undefined) dataToUpdate.jam_selesai = payload.jam_selesai;
    if (payload.tempat !== undefined) dataToUpdate.tempat = payload.tempat;
    if (payload.link_daring !== undefined) dataToUpdate.link_daring = payload.link_daring;
    if (payload.pimpinan_rapat !== undefined) dataToUpdate.pimpinan_rapat = payload.pimpinan_rapat;
    if (payload.notulis !== undefined) dataToUpdate.notulis = payload.notulis;
    if (payload.agenda !== undefined) dataToUpdate.agenda = payload.agenda ? JSON.parse(JSON.stringify(payload.agenda)) : null;
    if (payload.notulen_hasil !== undefined) dataToUpdate.notulen_hasil = payload.notulen_hasil;
    if (payload.file_lampiran !== undefined) {
      dataToUpdate.file_lampiran = payload.file_lampiran ? JSON.parse(JSON.stringify(payload.file_lampiran)) : null;
    }
    if (payload.status !== undefined) dataToUpdate.status = payload.status;
    if (payload.tahun_pelajaran_id !== undefined) dataToUpdate.tahun_pelajaran_id = payload.tahun_pelajaran_id || null;
    if (payload.semester_id !== undefined) dataToUpdate.semester_id = payload.semester_id || null;

    await prisma.rapatMaster.update({
      where: { id: rapatId },
      data: dataToUpdate,
    });

    const targetChanged =
      (payload.target_peserta !== undefined && payload.target_peserta !== existing.target_peserta) ||
      (Array.isArray(payload.target_mapel_ids) && payload.target_mapel_ids.length > 0);
    if (targetChanged) {
      await prisma.rapatPeserta.deleteMany({
        where: {
          rapat_id: rapatId,
          is_hadir: false,
          metode_kehadiran: 'BELUM_HADIR',
        },
      });
      await this.populateInitialAttendees(
        tenantId,
        rapatId,
        payload.target_peserta ?? existing.target_peserta,
        dataToUpdate.tahun_pelajaran_id !== undefined ? dataToUpdate.tahun_pelajaran_id : existing.tahun_pelajaran_id,
        payload.target_mapel_ids
      );
    }

    await this.invalidateRapatCache(tenantId);
    return this.getRapatDetail(tenantId, rapatId);
  }

  /**
   * Menghapus rapat
   */
  static async deleteRapat(tenantId: string, rapatId: string) {
    const existing = await prisma.rapatMaster.findFirst({
      where: { id: rapatId, tenant_id: tenantId },
    });

    if (!existing) {
      throw new Error('Data rapat tidak ditemukan.');
    }

    await prisma.rapatMaster.delete({
      where: { id: rapatId },
    });

    await this.invalidateRapatCache(tenantId);
    return { success: true, message: 'Rapat dan data pesertanya berhasil dihapus.' };
  }

  /**
   * Sinkronkan status kehadiran peserta dari Master Rapat ke AcademicPlenoAttendance (jika rapat tertaut ke Sidang Pleno)
   */
  static async syncAttendeeToLinkedPleno(
    tenantId: string,
    rapatId: string,
    peserta: { peserta_id?: string | null; is_hadir: boolean; waktu_hadir?: Date | null }
  ) {
    if (!peserta.peserta_id) return;

    const plenoSession = await prisma.academicPlenoSession.findFirst({
      where: { tenant_id: tenantId, rapat_id: rapatId },
      select: { id: true },
    });
    if (!plenoSession) return;

    const guru = await prisma.guru.findFirst({
      where: { id: peserta.peserta_id, tenant_id: tenantId },
      select: { user_id: true },
    });
    if (!guru?.user_id) return;

    await prisma.academicPlenoAttendance.upsert({
      where: {
        session_id_user_id: {
          session_id: plenoSession.id,
          user_id: guru.user_id,
        },
      },
      update: {
        is_present: peserta.is_hadir,
        attended_at: peserta.is_hadir ? peserta.waktu_hadir || new Date() : null,
      },
      create: {
        session_id: plenoSession.id,
        user_id: guru.user_id,
        role_in_meeting: 'GURU_MAPEL',
        is_present: peserta.is_hadir,
        attended_at: peserta.is_hadir ? peserta.waktu_hadir || new Date() : null,
      },
    });
  }

  /**
   * Panitia atau admin menandai kehadiran peserta secara manual / scanner panitia
   */
  static async recordAttendance(
    tenantId: string,
    rapatId: string,
    params: {
      pesertaId: string;
      isHadir: boolean;
      metodeKehadiran?: any; // MetodeHadirRapat
      catatan?: string;
    }
  ) {
    const peserta = await prisma.rapatPeserta.findFirst({
      where: { id: params.pesertaId, rapat_id: rapatId, tenant_id: tenantId },
    });

    if (!peserta) {
      throw new Error('Data peserta rapat tidak ditemukan.');
    }

    const updated = await prisma.rapatPeserta.update({
      where: { id: params.pesertaId },
      data: {
        is_hadir: params.isHadir,
        waktu_hadir: params.isHadir ? new Date() : null,
        metode_kehadiran: params.metodeKehadiran || (params.isHadir ? 'MANUAL_PANITIA' : 'BELUM_HADIR'),
        catatan: params.catatan,
      },
    });

    await this.syncAttendeeToLinkedPleno(tenantId, rapatId, updated).catch(() => {});
    await this.invalidateRapatCache(tenantId);

    return updated;
  }

  /**
   * Verifikasi publik sesi rapat berdasarkan QR Token / Rapat ID untuk halaman scan mandiri
   */
  static async publicVerifySession(
    tenantId: string,
    params: {
      qrToken?: string;
      rapatId?: string;
    }
  ) {
    const where: any = { tenant_id: tenantId };
    if (params.rapatId) {
      where.id = params.rapatId;
    } else if (params.qrToken) {
      where.qr_token = params.qrToken;
    } else {
      throw new Error('Parameter token QR atau ID rapat wajib disertakan.');
    }

    const rapat = await prisma.rapatMaster.findFirst({
      where,
      include: {
        PesertaRapat: {
          orderBy: { nama_peserta: 'asc' },
          select: {
            id: true,
            peserta_id: true,
            nama_peserta: true,
            nomor_identitas: true,
            jabatan_keterangan: true,
            is_hadir: true,
            waktu_hadir: true,
          },
        },
      },
    });

    if (!rapat) {
      throw new Error('Kode QR presensi rapat tidak valid atau rapat tidak ditemukan.');
    }

    if (params.qrToken && rapat.qr_token !== params.qrToken) {
      throw new Error('Kode QR presensi rapat tidak sesuai atau sudah kadaluarsa.');
    }

    if (rapat.status === 'SELESAI') {
      throw new Error('Sesi rapat ini telah selesai/ditutup oleh panitia.');
    }

    if (rapat.status === 'DIBATALKAN') {
      throw new Error('Sesi rapat ini telah dibatalkan oleh panitia.');
    }

    const tanggalStr =
      rapat.tanggal_rapat instanceof Date
        ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(rapat.tanggal_rapat)
        : String(rapat.tanggal_rapat || '').slice(0, 10);

    const pesertaByKey = new Map<string, any>();
    rapat.PesertaRapat.forEach((p) => {
      if (p.peserta_id) pesertaByKey.set(`id:${p.peserta_id}`, p);
      if (p.nomor_identitas && p.nomor_identitas !== '-') {
        pesertaByKey.set(`num:${String(p.nomor_identitas).trim()}`, p);
      }
    });

    const targetUpper = String(rapat.target_peserta || '').toUpperCase();
    const isTeacherBroadcast =
      targetUpper === 'SEMUA_GURU' ||
      targetUpper === 'GURU_DAN_STAF' ||
      targetUpper === 'GURU_MAPEL' ||
      targetUpper === 'WALI_KELAS';

    let teachers: Array<{
      id: string;
      nama: string;
      nip: string;
      mapel_jabatan: string;
      is_hadir: boolean;
      waktu_hadir?: string;
    }> = [];

    if (isTeacherBroadcast || rapat.PesertaRapat.length === 0) {
      let gurus = await prisma.guru.findMany({
        where: {
          tenant_id: tenantId,
          ...(targetUpper === 'SEMUA_GURU'
            ? { NOT: { jenis_ptk: 'TENAGA_KEPENDIDIKAN' } }
            : {}),
        },
        select: {
          id: true,
          nama_guru: true,
          nip: true,
          nuptk: true,
          jabatan: true,
          jenis_ptk: true,
          user_id: true,
        },
        orderBy: { nama_guru: 'asc' },
      });

      if (targetUpper === 'WALI_KELAS') {
        const walasAssignments = await prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
            kelas_id: { not: null },
            Position: { code: { in: ['WALIKELAS', 'WALI_KELAS', 'WALI'] } },
          },
          select: { user_id: true },
        });
        const walasUserIds = new Set(walasAssignments.map((w) => w.user_id).filter(Boolean));
        if (walasUserIds.size > 0) {
          gurus = gurus.filter((g) => g.user_id && walasUserIds.has(g.user_id));
        }
      }

      const seenIds = new Set<string>();
      teachers = gurus.map((g) => {
        seenIds.add(g.id);
        const nipClean = g.nip && g.nip !== '-' ? g.nip : g.nuptk || '-';
        const matched =
          pesertaByKey.get(`id:${g.id}`) ||
          (nipClean !== '-' ? pesertaByKey.get(`num:${String(nipClean).trim()}`) : undefined);
        return {
          id: g.id,
          nama: g.nama_guru,
          nip: nipClean,
          mapel_jabatan: matched?.jabatan_keterangan || g.jabatan || g.jenis_ptk || 'Tenaga Pendidik',
          is_hadir: Boolean(matched?.is_hadir),
          waktu_hadir: matched?.waktu_hadir ? matched.waktu_hadir.toISOString() : undefined,
        };
      });

      // Sertakan peserta tambahan dari PesertaRapat jika ada yang di luar master Guru
      rapat.PesertaRapat.forEach((p) => {
        const keyId = p.peserta_id || p.id;
        if (!seenIds.has(keyId)) {
          teachers.push({
            id: keyId,
            nama: p.nama_peserta,
            nip: p.nomor_identitas || '-',
            mapel_jabatan: p.jabatan_keterangan || 'Peserta Rapat',
            is_hadir: Boolean(p.is_hadir),
            waktu_hadir: p.waktu_hadir ? p.waktu_hadir.toISOString() : undefined,
          });
        }
      });
    } else {
      teachers = rapat.PesertaRapat.map((p) => ({
        id: p.peserta_id || p.id,
        nama: p.nama_peserta,
        nip: p.nomor_identitas || '-',
        mapel_jabatan: p.jabatan_keterangan || 'Peserta Rapat',
        is_hadir: Boolean(p.is_hadir),
        waktu_hadir: p.waktu_hadir ? p.waktu_hadir.toISOString() : undefined,
      }));
    }

    return {
      session: {
        id: rapat.id,
        nama_acara: rapat.judul_rapat,
        tanggal: tanggalStr,
        waktu_mulai: rapat.jam_mulai,
        waktu_selesai: rapat.jam_selesai || 'Selesai',
        tempat: rapat.tempat,
        status: rapat.status,
        qr_token: rapat.qr_token,
      },
      teachers,
    };
  }

  /**
   * Scan Mandiri Peserta (Guru, Siswa, Orang Tua) melalui QR Code Rapat
   */
  static async selfAttendViaQr(
    tenantId: string,
    params: {
      qrToken: string;
      nomorIdentitasOrId: string;
      rapatId?: string;
    }
  ) {
    const rapat = await prisma.rapatMaster.findFirst({
      where: {
        tenant_id: tenantId,
        qr_token: params.qrToken,
        ...(params.rapatId ? { id: params.rapatId } : {}),
      },
    });

    if (!rapat) {
      throw new Error('Kode QR presensi rapat tidak valid atau tidak terdaftar.');
    }

    if (rapat.status === 'SELESAI') {
      throw new Error('Rapat ini telah selesai/ditutup oleh panitia.');
    }

    if (rapat.status === 'DIBATALKAN') {
      throw new Error('Rapat ini telah dibatalkan.');
    }

    const queryIdentitas = params.nomorIdentitasOrId.trim();

    // 1. Cek apakah sudah ada di RapatPeserta
    let peserta = await prisma.rapatPeserta.findFirst({
      where: {
        rapat_id: rapat.id,
        tenant_id: tenantId,
        OR: [
          { peserta_id: queryIdentitas },
          { nomor_identitas: queryIdentitas },
          { nama_peserta: { equals: queryIdentitas, mode: 'insensitive' } },
        ],
      },
    });

    // 2. Jika belum ada di list peserta, cari di database Guru atau Siswa
    if (!peserta) {
      const guru = await prisma.guru.findFirst({
        where: {
          tenant_id: tenantId,
          OR: [
            { id: queryIdentitas },
            { nip: queryIdentitas },
            { nuptk: queryIdentitas },
            { nik: queryIdentitas },
            { nama_guru: { equals: queryIdentitas, mode: 'insensitive' } },
          ],
        },
        include: {
          GuruMapel: {
            select: { Mapel: { select: { nama_mapel: true } } },
            take: 1,
          },
        },
      });

      if (guru) {
        peserta = await prisma.rapatPeserta.create({
          data: {
            tenant_id: tenantId,
            rapat_id: rapat.id,
            tipe_peserta: (guru.jenis_ptk?.toUpperCase().includes('TENDIK') || guru.jabatan?.toUpperCase().includes('TU') ? 'STAF_TU' : 'GURU') as any,
            peserta_id: guru.id,
            nama_peserta: guru.nama_guru,
            nomor_identitas: guru.nip || guru.nuptk || '-',
            jabatan_keterangan: guru.GuruMapel?.[0]?.Mapel?.nama_mapel || guru.jabatan || guru.jenis_ptk || 'Tenaga Pendidik',
            no_hp: guru.no_hp || undefined,
            is_hadir: true,
            waktu_hadir: new Date(),
            metode_kehadiran: 'SCAN_QR_MANDIRI',
            catatan: 'Scan QR Presensi Mandiri',
          },
        });
      } else {
        const siswa = await prisma.siswa.findFirst({
          where: {
            tenant_id: tenantId,
            OR: [
              { id: queryIdentitas },
              { nisn: queryIdentitas },
              { nis: queryIdentitas },
              { nik: queryIdentitas },
              { nama_siswa: { equals: queryIdentitas, mode: 'insensitive' } },
            ],
          },
          include: { Kelas: { select: { nama_kelas: true } } },
        });

        if (siswa) {
          peserta = await prisma.rapatPeserta.create({
            data: {
              tenant_id: tenantId,
              rapat_id: rapat.id,
              tipe_peserta: 'SISWA',
              peserta_id: siswa.id,
              nama_peserta: siswa.nama_siswa,
              nomor_identitas: siswa.nisn || siswa.nis || '-',
              jabatan_keterangan: `Siswa (${siswa.Kelas?.nama_kelas || 'Kelas'})`,
              no_hp: siswa.no_hp || undefined,
              is_hadir: true,
              waktu_hadir: new Date(),
              metode_kehadiran: 'SCAN_QR_MANDIRI',
              catatan: 'Scan QR Presensi Mandiri Siswa',
            },
          });
        }
      }
    } else {
      // Update peserta yang sudah terdaftar menjadi hadir
      peserta = await prisma.rapatPeserta.update({
        where: { id: peserta.id },
        data: {
          is_hadir: true,
          waktu_hadir: new Date(),
          metode_kehadiran: 'SCAN_QR_MANDIRI',
          catatan: 'Scan QR Presensi Mandiri',
        },
      });
    }

    if (!peserta) {
      throw new Error('Identitas Anda tidak ditemukan di sistem. Pastikan memasukkan NIP/NISN/Nama yang sesuai.');
    }

    await this.syncAttendeeToLinkedPleno(tenantId, rapat.id, peserta).catch(() => {});
    await this.invalidateRapatCache(tenantId);

    return {
      success: true,
      message: `Terima kasih! Kehadiran ${peserta.nama_peserta} pada ${rapat.judul_rapat} berhasil dicatat.`,
      rapat: {
        id: rapat.id,
        judul: rapat.judul_rapat,
        tempat: rapat.tempat,
        tanggal: rapat.tanggal_rapat,
      },
      peserta: {
        id: peserta.id,
        nama: peserta.nama_peserta,
        nomor_identitas: peserta.nomor_identitas,
        jabatan: peserta.jabatan_keterangan,
        waktuHadir: peserta.waktu_hadir,
      },
    };
  }

  /**
   * Mengambil sesi rapat aktif (BERLANGSUNG atau DIJADWALKAN hari ini WIB) yang relevan bagi user yang login
   * berdasarkan keanggotaan PesertaRapat atau fallback target_peserta jika daftar peserta masih kosong.
   */
  static async getActiveMeeting(
    tenantId: string,
    userCtx?: string | { userId?: string; role?: string; guruId?: string; siswaId?: string }
  ) {
    await this.autoCloseExpiredMeetings(tenantId);
    const ctx =
      typeof userCtx === 'string'
        ? { role: userCtx }
        : userCtx || {};

    if (!ctx.userId && !ctx.guruId && !ctx.siswaId) {
      return null;
    }

    const roleUpper = ctx.role ? String(ctx.role).trim().toUpperCase() : '';
    const todayWibStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const startOfDay = new Date(`${todayWibStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${todayWibStr}T23:59:59.999Z`);

    const pesertaSelect = {
      id: true,
      peserta_id: true,
      nomor_identitas: true,
      nama_peserta: true,
      is_hadir: true,
      waktu_hadir: true,
    };

    const candidates = await prisma.rapatMaster.findMany({
      where: {
        tenant_id: tenantId,
        OR: [
          { status: 'BERLANGSUNG' },
          {
            status: 'DIJADWALKAN',
            tanggal_rapat: { gte: startOfDay, lte: endOfDay },
          },
        ],
      },
      include: {
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true } },
        PesertaRapat: { select: pesertaSelect },
      },
    });

    if (candidates.length === 0) {
      return null;
    }

    candidates.sort((a: any, b: any) => {
      const aLive = a.status === 'BERLANGSUNG' ? 0 : 1;
      const bLive = b.status === 'BERLANGSUNG' ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      if (aLive === 0) {
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      }
      const jamCmp = String(a.jam_mulai || '').localeCompare(String(b.jam_mulai || ''));
      if (jamCmp !== 0) return jamCmp;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });

    const guru =
      ctx.guruId || ctx.userId
        ? await prisma.guru.findFirst({
            where: {
              tenant_id: tenantId,
              ...(ctx.guruId ? { id: ctx.guruId } : { user_id: ctx.userId }),
            },
            select: { id: true, nip: true, nuptk: true },
          })
        : null;

    const siswa =
      !guru && (ctx.siswaId || ctx.userId)
        ? await prisma.siswa.findFirst({
            where: {
              tenant_id: tenantId,
              ...(ctx.siswaId ? { id: ctx.siswaId } : { user_id: ctx.userId }),
            },
            select: { id: true, nisn: true, nis: true },
          })
        : null;

    const identityIds = new Set<string>(
      [guru?.id, siswa?.id].filter((v): v is string => Boolean(v))
    );
    const identityNumbers = new Set<string>(
      [guru?.nip, guru?.nuptk, siswa?.nisn, siswa?.nis]
        .map((v) => String(v || '').trim())
        .filter((v) => Boolean(v) && v !== '-')
    );

    let cachedIsWaliKelas: boolean | null = null;
    const checkIsWaliKelas = async (): Promise<boolean> => {
      if (cachedIsWaliKelas !== null) return cachedIsWaliKelas;
      if (!ctx.userId) {
        cachedIsWaliKelas = false;
        return false;
      }
      const count = await prisma.organizationalAssignment.count({
        where: {
          tenant_id: tenantId,
          user_id: ctx.userId,
          is_active: true,
          kelas_id: { not: null },
          Position: { code: { in: ['WALIKELAS', 'WALI_KELAS', 'WALI'] } },
        },
      });
      cachedIsWaliKelas = count > 0;
      return cachedIsWaliKelas;
    };

    let selectedRapat: any = null;
    let matchedAttendee: any = null;
    const BROADCAST_TARGETS = new Set([
      'SEMUA_GURU',
      'GURU_DAN_STAF',
      'GURU_MAPEL',
      'WALI_KELAS',
      'SISWA',
      'WALI_MURID',
    ]);

    for (const rapat of candidates as any[]) {
      const pesertaList = Array.isArray(rapat.PesertaRapat) ? rapat.PesertaRapat : [];
      const target = String(rapat.target_peserta || '').toUpperCase();

      const match =
        pesertaList.length > 0
          ? pesertaList.find((p: any) => {
              if (p.peserta_id && identityIds.has(p.peserta_id)) return true;
              const idNum = String(p.nomor_identitas || '').trim();
              return Boolean(idNum) && idNum !== '-' && identityNumbers.has(idNum);
            })
          : null;

      if (match) {
        selectedRapat = rapat;
        matchedAttendee = match;
        break;
      }

      // Untuk target broadcast (SEMUA_GURU, GURU_DAN_STAF, WALI_KELAS, dll.), tetap evaluasi target_peserta
      // meskipun PesertaRapat sudah terisi sebagian oleh peserta yang baru saja scan QR.
      if (pesertaList.length === 0 || BROADCAST_TARGETS.has(target)) {
        let isEligible = false;
        if (target === 'SEMUA_GURU') {
          isEligible = Boolean(guru) && String((guru as any).jenis_ptk || '').toUpperCase() !== 'TENAGA_KEPENDIDIKAN';
        } else if (target === 'GURU_DAN_STAF' || target === 'GURU_MAPEL') {
          isEligible = Boolean(guru);
        } else if (target === 'WALI_KELAS') {
          isEligible = Boolean(guru) && (await checkIsWaliKelas());
        } else if (target === 'SISWA') {
          isEligible = Boolean(siswa) || roleUpper === 'SISWA';
        } else if (target === 'WALI_MURID') {
          isEligible = roleUpper === 'ORANG_TUA' || roleUpper === 'WALI_MURID';
        }
        if (isEligible) {
          selectedRapat = rapat;
          matchedAttendee = null;
          break;
        }
      }
    }

    if (!selectedRapat) {
      return null;
    }

    const totalPeserta = selectedRapat.PesertaRapat.length;
    const hadirCount = selectedRapat.PesertaRapat.filter((p: any) => p.is_hadir).length;
    const voterKey = guru?.id
      ? `guru:${guru.id}`
      : siswa?.id
        ? `siswa:${siswa.id}`
        : ctx.userId
          ? `user:${ctx.userId}`
          : undefined;
    const pollings = await this.getPollings(tenantId, selectedRapat.id, voterKey).catch(() => []);

    return {
      id: selectedRapat.id,
      tenant_id: selectedRapat.tenant_id,
      tahun_pelajaran_id: selectedRapat.tahun_pelajaran_id,
      semester_id: selectedRapat.semester_id,
      TahunPelajaran: selectedRapat.TahunPelajaran || null,
      Semester: selectedRapat.Semester || null,
      judul_rapat: selectedRapat.judul_rapat,
      kategori_rapat: selectedRapat.kategori_rapat,
      target_peserta: selectedRapat.target_peserta,
      tanggal_rapat: selectedRapat.tanggal_rapat,
      jam_mulai: selectedRapat.jam_mulai,
      jam_selesai: selectedRapat.jam_selesai,
      tempat: selectedRapat.tempat,
      link_daring: selectedRapat.link_daring,
      pimpinan_rapat: selectedRapat.pimpinan_rapat,
      notulis: selectedRapat.notulis,
      agenda: selectedRapat.agenda,
      notulen_hasil: selectedRapat.notulen_hasil,
      qr_token: selectedRapat.qr_token,
      status: selectedRapat.status,
      is_user_invited: true,
      my_attendance: matchedAttendee || null,
      pollings,
      stats: {
        totalPeserta,
        hadirCount,
        persentaseHadir: totalPeserta > 0 ? Math.round((hadirCount / totalPeserta) * 100) : 0,
      },
      attendees: selectedRapat.PesertaRapat,
    };
  }

  /**
   * Mengambil daftar polling/voting untuk suatu rapat beserta hasil rekap per opsi
   */
  static async getPollings(tenantId: string, rapatId: string, voterKey?: string) {
    const pollings = await prisma.rapatPolling.findMany({
      where: { tenant_id: tenantId, rapat_id: rapatId },
      include: {
        Votes: {
          select: {
            voter_key: true,
            voter_name: true,
            option_id: true,
            created_at: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    return pollings.map((poll) => {
      const rawOptions = Array.isArray(poll.opsi_json) ? (poll.opsi_json as any[]) : [];
      const votes = poll.Votes || [];
      const totalVotes = votes.length;

      const countMap = new Map<string, number>();
      const votersMap = new Map<string, string[]>();
      let myVoteOptionId: string | null = null;

      votes.forEach((v) => {
        countMap.set(v.option_id, (countMap.get(v.option_id) || 0) + 1);
        if (!poll.is_anonymous && v.voter_name) {
          const arr = votersMap.get(v.option_id) || [];
          arr.push(v.voter_name);
          votersMap.set(v.option_id, arr);
        }
        if (voterKey && v.voter_key === voterKey) {
          myVoteOptionId = v.option_id;
        }
      });

      const options = rawOptions.map((opt: any) => {
        const optId = String(opt?.id || '');
        const count = countMap.get(optId) || 0;
        const percentage = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
        return {
          id: optId,
          label: String(opt?.label || optId),
          count,
          percentage,
          voters: poll.is_anonymous ? undefined : votersMap.get(optId) || [],
        };
      });

      return {
        id: poll.id,
        tenant_id: poll.tenant_id,
        rapat_id: poll.rapat_id,
        judul_voting: poll.judul_voting,
        deskripsi: poll.deskripsi,
        is_anonymous: poll.is_anonymous,
        require_attendance: poll.require_attendance,
        status: poll.status as 'DRAFT' | 'OPEN' | 'CLOSED',
        total_votes: totalVotes,
        my_vote_option_id: myVoteOptionId,
        options,
        created_at: poll.created_at,
        updated_at: poll.updated_at,
      };
    });
  }

  /**
   * Membuat sesi voting/polling baru pada rapat
   */
  static async createPolling(
    tenantId: string,
    rapatId: string,
    payload: {
      judul_voting: string;
      deskripsi?: string;
      options: string[];
      is_anonymous?: boolean;
      require_attendance?: boolean;
      status?: 'DRAFT' | 'OPEN' | 'CLOSED';
    }
  ) {
    const rapat = await prisma.rapatMaster.findFirst({
      where: { id: rapatId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!rapat) {
      throw new Error('Data rapat tidak ditemukan.');
    }

    const cleanOptions = (payload.options || [])
      .map((s) => String(s || '').trim())
      .filter(Boolean);

    if (cleanOptions.length < 2) {
      throw new Error('Minimal harus ada 2 opsi pilihan voting.');
    }

    const opsiJson = cleanOptions.map((label, idx) => ({
      id: `opt_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
      label,
    }));

    const created = await prisma.rapatPolling.create({
      data: {
        tenant_id: tenantId,
        rapat_id: rapatId,
        judul_voting: payload.judul_voting.trim(),
        deskripsi: payload.deskripsi?.trim() || null,
        opsi_json: opsiJson,
        is_anonymous: payload.is_anonymous !== undefined ? Boolean(payload.is_anonymous) : true,
        require_attendance: Boolean(payload.require_attendance),
        status: payload.status || 'OPEN',
      },
    });

    const list = await this.getPollings(tenantId, rapatId);
    return list.find((p) => p.id === created.id) || created;
  }

  /**
   * Mengubah status voting (DRAFT / OPEN / CLOSED)
   */
  static async updatePollingStatus(
    tenantId: string,
    pollingId: string,
    status: 'DRAFT' | 'OPEN' | 'CLOSED'
  ) {
    const existing = await prisma.rapatPolling.findFirst({
      where: { id: pollingId, tenant_id: tenantId },
    });
    if (!existing) {
      throw new Error('Data voting tidak ditemukan.');
    }

    await prisma.rapatPolling.update({
      where: { id: pollingId },
      data: { status },
    });

    const list = await this.getPollings(tenantId, existing.rapat_id);
    return list.find((p) => p.id === pollingId);
  }

  /**
   * Menghapus topik voting
   */
  static async deletePolling(tenantId: string, pollingId: string) {
    const existing = await prisma.rapatPolling.findFirst({
      where: { id: pollingId, tenant_id: tenantId },
    });
    if (!existing) {
      throw new Error('Data voting tidak ditemukan.');
    }

    await prisma.rapatPolling.delete({
      where: { id: pollingId },
    });

    return { success: true, message: 'Topik voting berhasil dihapus.' };
  }

  /**
   * Memberikan suara pada polling rapat (1 peserta = 1 suara)
   */
  static async castVote(
    tenantId: string,
    pollingId: string,
    params: {
      optionId: string;
      voterKey: string;
      voterName?: string;
      pesertaId?: string;
    }
  ) {
    const polling = await prisma.rapatPolling.findFirst({
      where: { id: pollingId, tenant_id: tenantId },
    });
    if (!polling) {
      throw new Error('Topik voting tidak ditemukan.');
    }
    if (polling.status !== 'OPEN') {
      throw new Error('Voting saat ini sedang ditutup oleh panitia.');
    }

    const opsiList = Array.isArray(polling.opsi_json) ? (polling.opsi_json as any[]) : [];
    const validOption = opsiList.find((o) => String(o?.id) === String(params.optionId));
    if (!validOption) {
      throw new Error('Opsi pilihan voting tidak valid.');
    }

    if (polling.require_attendance && params.pesertaId) {
      const attended = await prisma.rapatPeserta.findFirst({
        where: {
          tenant_id: tenantId,
          rapat_id: polling.rapat_id,
          is_hadir: true,
          OR: [{ id: params.pesertaId }, { peserta_id: params.pesertaId }],
        },
        select: { id: true },
      });
      if (!attended) {
        throw new Error('Anda harus melakukan presensi hadir terlebih dahulu sebelum mengikuti voting ini.');
      }
    }

    const existingVote = await prisma.rapatPollingVote.findUnique({
      where: {
        polling_id_voter_key: {
          polling_id: pollingId,
          voter_key: params.voterKey,
        },
      },
    });
    if (existingVote) {
      throw new Error('Anda sudah memberikan suara pada voting ini.');
    }

    await prisma.rapatPollingVote.create({
      data: {
        tenant_id: tenantId,
        polling_id: pollingId,
        voter_key: params.voterKey,
        voter_name: params.voterName || null,
        option_id: params.optionId,
      },
    });

    const list = await this.getPollings(tenantId, polling.rapat_id, params.voterKey);
    return {
      success: true,
      message: 'Suara Anda berhasil dicatat.',
      polling: list.find((p) => p.id === pollingId) || null,
    };
  }

  /**
   * Voting publik via QR rapat (tanpa login penuh)
   */
  static async publicCastVote(
    tenantId: string,
    pollingId: string,
    params: {
      qrToken: string;
      nomorIdentitasOrId: string;
      optionId: string;
    }
  ) {
    const polling = await prisma.rapatPolling.findFirst({
      where: { id: pollingId, tenant_id: tenantId },
      include: { RapatMaster: { select: { id: true, qr_token: true } } },
    });
    if (!polling || !polling.RapatMaster) {
      throw new Error('Topik voting tidak ditemukan.');
    }
    if (polling.RapatMaster.qr_token !== params.qrToken) {
      throw new Error('Token QR rapat tidak valid.');
    }

    const identity = String(params.nomorIdentitasOrId || '').trim();
    const guru = await prisma.guru.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [{ id: identity }, { nip: identity }, { nuptk: identity }],
      },
      select: { id: true, nama_guru: true },
    });

    const voterKey = guru ? `guru:${guru.id}` : `peserta:${identity}`;
    const voterName = guru?.nama_guru || identity;

    return this.castVote(tenantId, pollingId, {
      optionId: params.optionId,
      voterKey,
      voterName,
      pesertaId: guru?.id || identity,
    });
  }

  /**
   * Menghasilkan dataset terstruktur untuk Berita Acara & Daftar Hadir PDF resmi
   */
  static async getBeritaAcaraData(tenantId: string, rapatId: string) {
    const [sekolah, rapat] = await Promise.all([
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId } }),
      this.getRapatDetail(tenantId, rapatId),
    ]);

    return {
      sekolah: {
        nama_sekolah: sekolah?.nama || 'SMK PUSAT KEUNGGULAN',
        npsn: sekolah?.npsn || '-',
        alamat: sekolah?.alamat || '',
        logo_url: sekolah?.logo_url || null,
        kabupaten: sekolah?.kota || '',
        provinsi: sekolah?.provinsi || '',
      },
      rapat,
    };
  }
}
