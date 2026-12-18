import crypto from 'crypto';
import { prisma } from '@/utils/prisma';
import { getRedisConnection } from '@/infra/redis/redisClient';
import { Prisma } from '@prisma/client';
import { getTenantTimezone, getTimezoneLabel } from '@/utils/timezone.utils';
import { CbtJadwalService } from './cbt-jadwal.service';
import {
  CbtScoringEngine,
  normalizeJenisSoal,
  type CbtScoringRuleItem,
} from '../helpers/cbt-scoring.engine';

export class CbtTestEngineService {
  /**
   * MurmurHash3 / Cyrb53 53-bit fast hash algorithm
   * Menghasilkan integer 53-bit unik dari string input seed.
   */
  private static cyrb53(str: string, seed = 0): number {
    let h1 = 0xdeadbeef ^ seed,
      h2 = 0x41c6ce57 ^ seed;
    for (let i = 0, ch: number; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }

  /**
   * Mulberry32 fast deterministic PRNG generator
   */
  private static mulberry32(a: number): () => number {
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Fisher-Yates Shuffle deterministik berbasis seed (pure, non-mutating)
   * Menjamin konsistensi urutan antar-reload untuk siswa yang sama dan teracak unik antar-siswa.
   */
  private static seededShuffle<T>(array: T[], seedStr: string): T[] {
    if (!array || array.length <= 1) return array ? [...array] : [];
    const seed = CbtTestEngineService.cyrb53(seedStr);
    const rand = CbtTestEngineService.mulberry32(seed);
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  // In-memory cache untuk master data (Denah, Kelas, GuruMapel) guna mengeliminasi 6.000+ query DB saat 2.000 siswa polling
  private static denahCache = new Map<string, { data: any[]; exp: number }>();
  private static classesCache = new Map<string, { data: any[]; exp: number }>();
  private static guruMapelCache = new Map<string, { data: any[]; exp: number }>();
  private static classExamsCache = new Map<string, { data: any; exp: number }>();

  static invalidateClassExamsCache(tenantId?: string) {
    if (!tenantId) {
      CbtTestEngineService.classExamsCache.clear();
      return;
    }
    const prefix = `${tenantId}:`;
    for (const key of CbtTestEngineService.classExamsCache.keys()) {
      if (key.startsWith(prefix)) {
        CbtTestEngineService.classExamsCache.delete(key);
      }
    }
  }

  private static async getCachedClassExamsMeta(tenantId: string, kelasId: string) {
    const memKey = `${tenantId}:${kelasId}`;
    const now = Date.now();
    const redis = getRedisConnection();
    const redisKey = `cbt:${tenantId}:my-exams-meta:${kelasId}`;

    if (redis) {
      const redisRaw = await redis.get(redisKey).catch(() => null);
      if (redisRaw) {
        try {
          return JSON.parse(redisRaw);
        } catch {}
      }
    } else {
      // Gunakan in-memory cache per proses HANYA jika Redis tidak tersedia (mencegah stale antar-worker PM2)
      const memCached = CbtTestEngineService.classExamsCache.get(memKey);
      if (memCached && memCached.exp > now) return memCached.data;
    }

    const [activeTp, activeSem, allEvents] = await Promise.all([
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      }),
      prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_semester: true },
      }),
      prisma.cbtEvent.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, is_active: true, tahun_pelajaran_id: true, semester: true, tokenless: true },
      }),
    ]);

    // Selaras 100% dengan CbtSettingsService.getActiveEvent: isolasi oleh is_active & tahun_pelajaran_id,
    // jangan menyembunyikan event aktif hanya karena perbedaan label semester sistem.
    const activeEventIds = allEvents
      .filter((ev) => {
        if (!ev.is_active) return false;
        if (ev.tahun_pelajaran_id && activeTp?.id && ev.tahun_pelajaran_id !== activeTp.id) {
          return false;
        }
        return true;
      })
      .map((ev) => ev.id);

    const tokenlessEventIds = allEvents.filter((ev) => ev.tokenless).map((ev) => ev.id);

    const jadwalList = await prisma.cbtJadwalUjian.findMany({
      where: {
        tenant_id: tenantId,
        status: { in: ['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED'] },
        target_kelas_ids: { array_contains: [kelasId] },
        ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
        ...(activeEventIds.length > 0
          ? {
              OR: [
                ...activeEventIds.map((evId) => ({
                  setting_keamanan: { path: ['event_id'], equals: evId },
                })),
                { BankSoal: { event_id: { in: activeEventIds } } },
                ...(activeSem?.id ? [{ semester_id: activeSem.id }] : []),
              ],
            }
          : activeSem?.id
          ? { semester_id: activeSem.id }
          : {}),
      },
      orderBy: { tanggal_mulai: 'desc' },
      take: 250,
      select: {
        id: true,
        nama_sesi: true,
        tanggal_mulai: true,
        tanggal_selesai: true,
        durasi_menit: true,
        status: true,
        setting_keamanan: true,
        TahunPelajaran: { select: { tahun: true } },
        Semester: { select: { nama_semester: true } },
        BankSoal: {
          select: {
            id: true,
            event_id: true,
            mapel_id: true,
            unit_pengajaran_id: true,
            kode_bank: true,
            judul: true,
            tingkat: true,
            jumlah_soal: true,
            Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
            Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
            UnitPengajaran: {
              select: {
                id: true,
                nama_unit: true,
                guru_id: true,
                Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
              },
            },
          },
        },
      },
    });

    const proctorIds = new Set<string>();
    for (const j of jadwalList) {
      const sec = (j.setting_keamanan as any) || {};
      const roomMappings = sec.room_mappings || sec.kelas_room_map || {};
      const studentRoom = kelasId ? roomMappings[kelasId] : null;
      const candidates = [
        studentRoom?.pengawas_1_id,
        studentRoom?.pengawas_1_guru_id,
        studentRoom?.pengawas_2_id,
        studentRoom?.pengawas_2_guru_id,
        studentRoom?.proktor_id,
        sec.pengawas_1_id,
        sec.pengawas_1_guru_id,
        sec.pengawas_2_id,
        sec.pengawas_2_guru_id,
        sec.proktor_id,
        sec.pengawas_guru_id,
        sec.pengawas_id,
      ];
      for (const cid of candidates) {
        if (typeof cid === 'string' && cid.trim()) {
          proctorIds.add(cid.trim());
        }
      }
    }

    const proctorGuruEntries: Array<[string, { id: string; nama_guru: string; nip: string | null; foto: string | null }]> = [];
    if (proctorIds.size > 0) {
      const proctors = await prisma.guru.findMany({
        where: { tenant_id: tenantId, id: { in: Array.from(proctorIds) } },
        select: {
          id: true,
          nama_guru: true,
          nip: true,
          foto: true,
          GuruDocument: {
            where: { kategori: 'FOTO' },
            orderBy: { created_at: 'desc' },
            take: 1,
            select: { file_storage_path: true },
          },
        },
      });
      for (const g of proctors) {
        proctorGuruEntries.push([
          g.id,
          {
            id: g.id,
            nama_guru: g.nama_guru,
            nip: g.nip,
            foto: g.foto || g.GuruDocument?.[0]?.file_storage_path || null,
          },
        ]);
      }
    }

    const payload = {
      activeEventIds,
      tokenlessEventIds,
      jadwalList,
      proctorGuruEntries,
    };

    if (redis) {
      await redis.set(redisKey, JSON.stringify(payload), 'EX', 20).catch(() => null);
    } else {
      CbtTestEngineService.classExamsCache.set(memKey, { data: payload, exp: now + 15000 });
    }
    return payload;
  }

  private static async getCachedDenahs(tenantId: string) {
    const now = Date.now();
    const cached = CbtTestEngineService.denahCache.get(tenantId);
    if (cached && cached.exp > now) return cached.data;

    const data = await prisma.denahSpasial.findMany({
      where: { tenant_id: tenantId, is_active: true },
      orderBy: [{ tipe: 'desc' }, { updated_at: 'desc' }],
      select: { id: true, tipe: true, elements: true },
    });
    CbtTestEngineService.denahCache.set(tenantId, { data, exp: now + 600000 }); // 10 menit
    return data;
  }

  private static async getCachedClasses(tenantId: string) {
    const now = Date.now();
    const cached = CbtTestEngineService.classesCache.get(tenantId);
    if (cached && cached.exp > now) return cached.data;

    const data = await prisma.kelas.findMany({
      where: { tenant_id: tenantId, is_active: true },
      include: { Jurusan: true },
    });
    CbtTestEngineService.classesCache.set(tenantId, { data, exp: now + 600000 }); // 10 menit
    return data;
  }

  private static async getCachedClassGuruMapels(tenantId: string, kelasId: string) {
    const cacheKey = `${tenantId}:${kelasId}`;
    const now = Date.now();
    const cached = CbtTestEngineService.guruMapelCache.get(cacheKey);
    if (cached && cached.exp > now) return cached.data;

    const data = await prisma.guruMapel.findMany({
      where: { tenant_id: tenantId, kelas_id: kelasId },
      include: {
        Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
        UnitPengajaran: {
          where: { is_active: true },
          select: { id: true, nama_unit: true, guru_id: true, Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } } },
        },
      },
    });
    CbtTestEngineService.guruMapelCache.set(cacheKey, { data, exp: now + 300000 }); // 5 menit
    return data;
  }

  private static async getCachedSiswaClassProfile(tenantId: string, siswaId: string) {
    const redis = getRedisConnection();
    const redisKey = `cbt:${tenantId}:siswa-kelas:${siswaId}`;
    if (redis) {
      const cachedRaw = await redis.get(redisKey).catch(() => null);
      if (cachedRaw) {
        try {
          return JSON.parse(cachedRaw);
        } catch {}
      }
    }

    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, tenant_id: tenantId },
      select: {
        id: true,
        kelas_id: true,
        Kelas: {
          select: {
            id: true,
            nama_kelas: true,
            tingkat: true,
            Jurusan: { select: { kode: true, singkatan: true, nama: true } },
          },
        },
      },
    });

    if (siswa && redis) {
      await redis.set(redisKey, JSON.stringify(siswa), 'EX', 300).catch(() => null); // 5 menit
    }
    return siswa;
  }

  /**
   * Daftar jadwal ujian milik siswa (berdasarkan kelas siswa) beserta status & hasil pengerjaannya.
   * Token ujian TIDAK pernah dikirim ke siswa — token tetap diumumkan oleh pengawas.
   */
  static async getMyExams(tenantId: string, siswaId: string) {
    const siswa = await CbtTestEngineService.getCachedSiswaClassProfile(tenantId, siswaId);

    if (!siswa) {
      throw new Error('Data siswa tidak ditemukan.');
    }

    if (!siswa.kelas_id) {
      return [];
    }

    const [classExamsMeta, activeDenahs, allClasses, classGuruMapels] = await Promise.all([
      CbtTestEngineService.getCachedClassExamsMeta(tenantId, siswa.kelas_id),
      CbtTestEngineService.getCachedDenahs(tenantId),
      CbtTestEngineService.getCachedClasses(tenantId),
      CbtTestEngineService.getCachedClassGuruMapels(tenantId, siswa.kelas_id),
    ]);

    const activeEventIds = new Set<string>(classExamsMeta.activeEventIds || []);
    const tokenlessEventIds = new Set<string>(classExamsMeta.tokenlessEventIds || []);
    const jadwalList: any[] = classExamsMeta.jadwalList || [];
    const proctorGuruMap = new Map<string, { id: string; nama_guru: string; nip: string | null; foto: string | null }>(
      classExamsMeta.proctorGuruEntries || []
    );

    const jadwalIds = jadwalList.map((j) => j.id);
    const pesertaRecords =
      jadwalIds.length > 0
        ? await prisma.cbtPesertaUjian.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: siswaId,
              jadwal_ujian_id: { in: jadwalIds },
            },
            select: {
              jadwal_ujian_id: true,
              status: true,
              waktu_mulai: true,
              waktu_selesai: true,
              nilai_akhir: true,
              jumlah_benar: true,
              jumlah_salah: true,
              jawaban_json: true,
              log_pelanggaran_json: true,
              metadata_perangkat: true,
            },
          })
        : [];
    const pesertaByJadwalId = new Map(pesertaRecords.map((p) => [p.jadwal_ujian_id, p]));

    // 1. Ekstrak pemetaan ruang dari Denah Spasial Kampus (Master Sarpras & Event Ujian)
    const denahRoomByKelasId = new Map<string, { slot_ruang: string; nama_ruang: string }>();
    const denahRoomByKelasName = new Map<string, { slot_ruang: string; nama_ruang: string }>();

    for (const d of activeDenahs) {
      const elems = Array.isArray(d.elements) ? (d.elements as any[]) : [];
      for (const el of elems) {
        if (!el || !el.label_utama) continue;
        const slot = String(el.label_utama).trim();
        const nama = el.catatan || el.label_sub || slot;

        if (el.kelas_id && !denahRoomByKelasId.has(el.kelas_id)) {
          denahRoomByKelasId.set(el.kelas_id, { slot_ruang: slot, nama_ruang: nama });
        }
        if (el.label_sub && typeof el.label_sub === 'string') {
          const subLower = el.label_sub.trim().toLowerCase();
          if (!denahRoomByKelasName.has(subLower)) {
            denahRoomByKelasName.set(subLower, { slot_ruang: slot, nama_ruang: nama });
          }
        }
      }
    }

    // 2. Pemetaan ruang deterministik standar industri (R.01 s/d R.XX berdasar urutan Tingkat & Jurusan)
    const standardClassRoomMap = new Map<string, { slot_ruang: string; nama_ruang: string }>();
    const sortedClasses = [...allClasses].sort((a, b) => {
      const numA = Number(a.tingkat) || 0;
      const numB = Number(b.tingkat) || 0;
      if (numA !== numB) return numA - numB;

      const jurA = a.Jurusan?.kode || a.Jurusan?.singkatan || a.Jurusan?.nama || '';
      const jurB = b.Jurusan?.kode || b.Jurusan?.singkatan || b.Jurusan?.nama || '';
      if (jurA !== jurB) return jurA.localeCompare(jurB);

      const nameA = a.nama_kelas || '';
      const nameB = b.nama_kelas || '';
      return nameA.localeCompare(nameB);
    });

    const padLength = sortedClasses.length > 99 ? 3 : 2;
    sortedClasses.forEach((k, idx) => {
      const numStr = String(idx + 1).padStart(padLength, '0');
      const slotCode = `R.${numStr}`;
      const roomName = `Ruang ${numStr}`;
      standardClassRoomMap.set(k.id, { slot_ruang: slotCode, nama_ruang: roomName });
    });

    // 3. Pemetaan Guru Mapel Kelas Siswa (Smart Class Teacher & Collaboration Mapel Resolution)
    const classTeacherByMapelId = new Map<string, string>();
    const classTeacherObjByMapelId = new Map<string, { id?: string; nama_guru?: string; nip?: string | null; foto?: string | null }>();
    const collabMapelIdSet = new Set<string>();
    const collabTeachersByMapelId = new Map<string, string[]>();
    for (const gm of classGuruMapels) {
      if (gm.mapel_id && gm.Guru?.nama_guru) {
        classTeacherByMapelId.set(gm.mapel_id, gm.Guru.nama_guru);
        classTeacherObjByMapelId.set(gm.mapel_id, gm.Guru);
      }
      if (gm.teaching_mode === 'COLLABORATION' && gm.mapel_id) {
        collabMapelIdSet.add(gm.mapel_id);
        const unitTeachers = (gm.UnitPengajaran || [])
          .map((u: any) => u.Guru?.nama_guru)
          .filter(Boolean);
        collabTeachersByMapelId.set(gm.mapel_id, Array.from(new Set(unitTeachers)));
      }
    }

    // 4. Batch-Fetch Profil & Foto Pengawas Ruang Ujian (Zero N+1)
    const rawResult = jadwalList
      .filter((j) => {
        const sec = (j.setting_keamanan as any) || {};
        const jadwalEventId = sec.event_id || (j.BankSoal as any)?.event_id || null;
        if (jadwalEventId && !activeEventIds.has(jadwalEventId)) {
          return false;
        }
        // Sesi remedial hanya tampil di dashboard siswa yang memang terdaftar di target_siswa_ids
        if (sec.is_remedial && Array.isArray(sec.target_siswa_ids) && !sec.target_siswa_ids.includes(siswaId)) {
          return false;
        }
        return true;
      })
      .map((j) => {
        const peserta = pesertaByJadwalId.get(j.id);
        const showResult = (j.setting_keamanan as any)?.show_result_instant ?? true;
        const isFinished = peserta?.status === 'FINISHED';
        const jawabanArr = Array.isArray(peserta?.jawaban_json) ? (peserta.jawaban_json as any[]) : [];
        const jumlahTerjawab = jawabanArr.filter((ans) => ans && String(ans.jawaban_siswa || '').trim() !== '').length;
        const pelanggaranArr = Array.isArray(peserta?.log_pelanggaran_json) ? (peserta.log_pelanggaran_json as any[]) : [];

        let durasiPengerjaanMenit: number | null = null;
        if (peserta?.waktu_mulai && peserta?.waktu_selesai) {
          const diffMs = new Date(peserta.waktu_selesai).getTime() - new Date(peserta.waktu_mulai).getTime();
          if (diffMs >= 0) {
            durasiPengerjaanMenit = Math.max(1, Math.round(diffMs / 60000));
          }
        }

        // Resolusi Presisi Ruang Fisik Siswa (100% Akurat, Zero Fallback, Eliminasi Total 'Multi-Ruang')
        const sec = (j.setting_keamanan as any) || {};
        const roomMappings = sec.room_mappings || sec.kelas_room_map || {};
        const studentRoom = siswa.kelas_id ? roomMappings[siswa.kelas_id] : null;

        let resolvedSlotRuang: string | null = null;
        let resolvedNamaRuang: string | null = null;

        // Prioritas 1: Mapping eksplisit per kelas dalam konfigurasi jadwal
        if (studentRoom?.slot_ruang) {
          resolvedSlotRuang = studentRoom.slot_ruang;
          resolvedNamaRuang = studentRoom.nama_ruang || studentRoom.slot_ruang;
        }
        // Prioritas 2: Ruang spesifik non-multi yang sudah terekam di jadwal (misal 'R.05' atau 'Lab Komputer 1')
        else if (sec.ruang_ujian && !String(sec.ruang_ujian).toLowerCase().includes('multi') && String(sec.ruang_ujian).toLowerCase() !== 'ruang kelas') {
          resolvedSlotRuang = sec.ruang_ujian;
          resolvedNamaRuang = sec.ruang_ujian_nama || sec.ruang_ujian;
        }
        // Prioritas 3: Deteksi langsung dari Denah Spasial Kampus (Master Sarpras & Event Ujian)
        else if (siswa.kelas_id && denahRoomByKelasId.has(siswa.kelas_id)) {
          const dRoom = denahRoomByKelasId.get(siswa.kelas_id)!;
          resolvedSlotRuang = dRoom.slot_ruang;
          resolvedNamaRuang = dRoom.nama_ruang;
        } else if (siswa.Kelas?.nama_kelas && denahRoomByKelasName.has(siswa.Kelas.nama_kelas.trim().toLowerCase())) {
          const dRoom = denahRoomByKelasName.get(siswa.Kelas.nama_kelas.trim().toLowerCase())!;
          resolvedSlotRuang = dRoom.slot_ruang;
          resolvedNamaRuang = dRoom.nama_ruang;
        }
        // Prioritas 4: Penomoran ruang deterministik standar industri (R.01, R.02, dst berdasar daftar kelas)
        else if (siswa.kelas_id && standardClassRoomMap.has(siswa.kelas_id)) {
          const sRoom = standardClassRoomMap.get(siswa.kelas_id)!;
          resolvedSlotRuang = sRoom.slot_ruang;
          resolvedNamaRuang = sRoom.nama_ruang;
        }
        // Prioritas 5: Ruang R.01
        else {
          resolvedSlotRuang = 'R.01';
          resolvedNamaRuang = 'Ruang 01';
        }

        // Resolusi Guru Pengampu Kelas & Jenis Sesi (Ujian Resmi Kolaborasi vs Kuis Unit Mandiri)
        const targetMapelId = j.BankSoal?.mapel_id || (j.BankSoal?.Mapel as any)?.id;
        const unitId = j.BankSoal?.unit_pengajaran_id || null;
        const unitNama = j.BankSoal?.UnitPengajaran?.nama_unit || null;
        const unitTeacherName = j.BankSoal?.UnitPengajaran?.Guru?.nama_guru || null;
        const baseMapel = j.BankSoal?.Mapel?.nama_mapel || '-';
        const isCollabMapel = Boolean(targetMapelId && collabMapelIdSet.has(targetMapelId));
        const isKolaborasi = !unitId && isCollabMapel;
        const isKuisUnit = Boolean(unitId);

        const collabTeamNames = targetMapelId ? collabTeachersByMapelId.get(targetMapelId) || [] : [];
        const classSubjectTeacher = targetMapelId ? classTeacherByMapelId.get(targetMapelId) : null;
        const classSubjectTeacherObj = targetMapelId ? classTeacherObjByMapelId.get(targetMapelId) : null;
        const resolvedGuruObj = isKuisUnit
          ? j.BankSoal?.UnitPengajaran?.Guru || classSubjectTeacherObj || j.BankSoal?.Guru || null
          : classSubjectTeacherObj || j.BankSoal?.Guru || null;
        const resolvedGuru = isKuisUnit
          ? unitTeacherName || classSubjectTeacher || j.BankSoal?.Guru?.nama_guru || null
          : isKolaborasi && collabTeamNames.length > 1
          ? `Tim ${baseMapel} (${collabTeamNames.join(', ')})`
          : classSubjectTeacher || j.BankSoal?.Guru?.nama_guru || null;

        const displayMapel = isKuisUnit && unitNama ? `${baseMapel} — ${unitNama}` : baseMapel;

        const isRemedialSchedule = Boolean(sec.is_remedial);
        const isSusulanSchedule =
          Boolean(sec.is_susulan) ||
          String(j.nama_sesi || '').toUpperCase().includes('SUSULAN');
        const isEventTokenless = Boolean(sec.event_id && tokenlessEventIds.has(String(sec.event_id)));
        const isTokenless =
          (j as any).token_ujian === 'TOKENLESS' ||
          sec.tokenless === true ||
          sec.bypass_token === true ||
          isEventTokenless ||
          ((isRemedialSchedule || isSusulanSchedule) && sec.tokenless !== false && sec.bypass_token !== false);
        const parentJadwalId = (sec.parent_jadwal_id || sec.original_jadwal_id || null) as string | null;

        // Deteksi Otomatis Susulan vs Remedial Berbasis Hak Regulasi Kurikulum Merdeka
        let isSusulan = false;
        if (isRemedialSchedule) {
          const pMeta = ((peserta as any)?.metadata_perangkat as any) || {};
          if (pMeta?.remedial_audit?.is_susulan) {
            isSusulan = true;
          } else if (parentJadwalId) {
            const parentJadwal = jadwalList.find((x) => x.id === parentJadwalId);
            const parentPeserta = parentJadwal?.Peserta?.[0];
            if (!parentPeserta || parentPeserta.status !== 'FINISHED' || parentPeserta.nilai_akhir === null) {
              isSusulan = true;
            }
          } else {
            isSusulan = true;
          }
        }
        const isRemedial = isRemedialSchedule && !isSusulan;

        // Resolusi Pengawas Ruang & Foto Pengawas
        const p1Id = studentRoom?.pengawas_1_id || studentRoom?.pengawas_1_guru_id || sec.pengawas_1_id || sec.pengawas_1_guru_id || sec.proktor_id || sec.pengawas_guru_id || sec.pengawas_id || null;
        const p2Id = studentRoom?.pengawas_2_id || studentRoom?.pengawas_2_guru_id || sec.pengawas_2_id || sec.pengawas_2_guru_id || null;
        const p1Guru = p1Id ? proctorGuruMap.get(String(p1Id).trim()) : undefined;
        const p2Guru = p2Id && String(p2Id).trim() !== String(p1Id || '').trim() ? proctorGuruMap.get(String(p2Id).trim()) : undefined;

        const p1Nama = p1Guru?.nama_guru || studentRoom?.pengawas_1_nama || sec.pengawas_1_nama || sec.proktor_nama || null;
        const p2Nama = p2Guru?.nama_guru || studentRoom?.pengawas_2_nama || sec.pengawas_2_nama || null;

        const pengawasList: Array<{ id: string | null; nama: string; nip: string | null; foto: string | null }> = [];
        if (p1Nama) {
          pengawasList.push({
            id: p1Guru?.id || (p1Id ? String(p1Id) : null),
            nama: p1Nama,
            nip: p1Guru?.nip || studentRoom?.pengawas_1_nip || sec.pengawas_1_nip || null,
            foto: p1Guru?.foto || null,
          });
        }
        if (p2Nama && p2Nama !== p1Nama) {
          pengawasList.push({
            id: p2Guru?.id || (p2Id ? String(p2Id) : null),
            nama: p2Nama,
            nip: p2Guru?.nip || studentRoom?.pengawas_2_nip || sec.pengawas_2_nip || null,
            foto: p2Guru?.foto || null,
          });
        }

        const pengawasNamaDisplay = pengawasList.length > 0 ? pengawasList.map((p) => p.nama).join(' • ') : null;
        const pengawasFotoDisplay = pengawasList[0]?.foto || null;

        return {
          id: j.id,
          nama_sesi: j.nama_sesi,
          mapel: displayMapel,
          mapel_induk: baseMapel,
          unit_pengajaran_id: unitId,
          unit_nama: unitNama,
          is_kolaborasi: isKolaborasi,
          kolaborasi_badge: isKolaborasi ? 'Kolaborasi' : null,
          kode_mapel: j.BankSoal?.Mapel?.kode_mapel || null,
          kode_bank: j.BankSoal?.kode_bank || null,
          judul_bank: j.BankSoal?.judul || '-',
          tingkat: j.BankSoal?.tingkat || null,
          tahun_ajaran: j.TahunPelajaran?.tahun || null,
          semester: j.Semester?.nama_semester || null,
          guru: resolvedGuru,
          guru_foto: resolvedGuruObj?.foto || null,
          guru_nip: resolvedGuruObj?.nip || null,
          pengawas_nama: pengawasNamaDisplay,
          pengawas_foto: pengawasFotoDisplay,
          pengawas_list: pengawasList,
          total_soal: j.BankSoal?.jumlah_soal || 0,
          tanggal_mulai: j.tanggal_mulai,
          tanggal_selesai: j.tanggal_selesai,
          durasi_menit: j.durasi_menit,
          status_jadwal: j.status,
          nama_sesi_waktu: sec?.nama_sesi_waktu || null,
          ruang_ujian: resolvedSlotRuang,
          ruang_ujian_nama: resolvedNamaRuang,
          kelas_siswa: siswa.Kelas?.nama_kelas || null,
          status_peserta: peserta?.status || 'BELUM_MULAI',
          waktu_mulai: peserta?.waktu_mulai || null,
          waktu_selesai: peserta?.waktu_selesai || null,
          durasi_pengerjaan_menit: durasiPengerjaanMenit,
          jumlah_terjawab: jumlahTerjawab,
          pelanggaran_count: pelanggaranArr.length,
          is_remedial: isRemedial,
          is_susulan: isSusulan,
          tipe_peserta: isSusulan ? 'SUSULAN' : isRemedial ? 'REMEDIAL' : 'REGULER',
          parent_jadwal_id: parentJadwalId,
          kktp_threshold: isRemedialSchedule ? Number(sec.kktp_threshold || 75) : null,
          remedial_policy: isRemedial ? (sec.remedial_policy || 'max_kktp') : null,
          is_tokenless: isTokenless,
          token_ujian: isTokenless ? (j as any).token_ujian : null,
          hasil:
            isFinished && (showResult || isRemedialSchedule || j.status === 'COMPLETED')
              ? {
                  nilai_akhir: Number(peserta?.nilai_akhir ?? 0),
                  jumlah_benar: peserta?.jumlah_benar ?? 0,
                  jumlah_salah: peserta?.jumlah_salah ?? 0,
                }
              : null,
        };
      });

    // ── DEDUP GUARD INDUSTRIAL STANDARD ──
    // Mencegah siswa melihat jadwal ganda/dobel pada slot waktu yang sama jika pernah ada jadwal fallback rombel
    const slotSeen = new Map<string, typeof rawResult[0]>();
    const studentJur = (siswa.Kelas?.Jurusan?.kode || siswa.Kelas?.Jurusan?.singkatan || '').toUpperCase().trim();
    const studentCls = (siswa.Kelas?.nama_kelas || '').toUpperCase().trim();

    for (const item of rawResult) {
      const dateIso = item.tanggal_mulai ? new Date(item.tanggal_mulai).toISOString() : 'no-date';
      const slotKey = `${dateIso}__${item.nama_sesi_waktu || item.durasi_menit}__${item.mapel_induk || item.mapel}`;
      const existing = slotSeen.get(slotKey);

      if (!existing) {
        slotSeen.set(slotKey, item);
      } else {
        // Prioritas 1: Jika salah satu sudah mulai atau selesai dikerjakan siswa
        const existActive = existing.status_peserta === 'IN_PROGRESS' || existing.status_peserta === 'FINISHED';
        const itemActive = item.status_peserta === 'IN_PROGRESS' || item.status_peserta === 'FINISHED';
        if (itemActive && !existActive) {
          slotSeen.set(slotKey, item);
          continue;
        }
        if (existActive && !itemActive) continue;

        // Prioritas 2: Kesesuaian spesifik dengan nama rombel atau jurusan siswa
        const existMatch = (studentJur && (existing.judul_bank.toUpperCase().includes(studentJur) || existing.nama_sesi.toUpperCase().includes(studentJur))) ||
                           (studentCls && existing.nama_sesi.toUpperCase().includes(studentCls));
        const itemMatch = (studentJur && (item.judul_bank.toUpperCase().includes(studentJur) || item.nama_sesi.toUpperCase().includes(studentJur))) ||
                          (studentCls && item.nama_sesi.toUpperCase().includes(studentCls));

        if (itemMatch && !existMatch) {
          slotSeen.set(slotKey, item);
          continue;
        }
      }
    }

    return Array.from(slotSeen.values());
  }

  /**
   * Helper format key tanggal lokal tenant ('YYYY-MM-DD') untuk menghindari pergeseran hari UTC
   */
  private static formatLocalDateKey(d: Date | string, timezone: string = 'Asia/Jakarta'): string {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(d));
    } catch {
      return new Date(d).toISOString().slice(0, 10);
    }
  }

  /**
   * Helper SSOT kalkulasi sisa waktu ujian otoritatif di sisi server
   */
  private static computeAuthoritativeRemainingSeconds(
    waktuMulai: Date,
    durasiMenit: number,
    tanggalSelesai: Date,
    allowFloating: boolean,
    nowMs: number = Date.now()
  ): number {
    const durasiTotalDetik = Math.max(0, durasiMenit * 60);
    const elapsedSeconds = Math.max(0, Math.floor((nowMs - waktuMulai.getTime()) / 1000));
    const remainingByStart = Math.max(0, durasiTotalDetik - elapsedSeconds);
    const secondsUntilScheduleEnd = Math.max(0, Math.floor((tanggalSelesai.getTime() - nowMs) / 1000));
    return allowFloating ? remainingByStart : Math.min(remainingByStart, secondsUntilScheduleEnd);
  }

  /**
   * Helper format waktu jam:menit sesuai zona waktu tenant untuk pesan error presisi
   */
  private static formatJamIndo(d: Date | string, timezone: string = 'Asia/Jakarta'): string {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: timezone,
        hour12: false,
      }).format(new Date(d)).replace('.', ':');
    } catch {
      return '';
    }
  }

  /**
   * Helper format tanggal Indonesia sesuai zona waktu tenant untuk pesan error presisi
   */
  private static formatTanggalIndo(d: Date | string, timezone: string = 'Asia/Jakarta'): string {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: timezone,
      }).format(new Date(d));
    } catch {
      return '';
    }
  }

  /**
   * Verifikasi token ujian sebelum siswa masuk dengan diagnosis presisi & spesifik
   */
  static async verifyToken(tenantId: string, tokenUjian: string, siswaId: string, jadwalId?: string) {
    const cleanToken = (tokenUjian || '').trim().toUpperCase();

    // 1. Ambil data profil siswa dan rombel kelasnya terlebih dahulu
    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, tenant_id: tenantId },
      select: {
        id: true,
        nama_siswa: true,
        nis: true,
        kelas_id: true,
        Kelas: { select: { id: true, nama_kelas: true } },
      },
    });

    if (!siswa) {
      const err: any = new Error('Data profil siswa tidak ditemukan atau belum terdaftar.');
      err.statusCode = 404;
      err.code = 'STUDENT_NOT_FOUND';
      throw err;
    }

    const redis = getRedisConnection();
    const jadwalSelectWithBank = {
      BankSoal: {
        select: {
          id: true,
          mapel_id: true,
          judul: true,
          jumlah_soal: true,
          alokasi_menit: true,
          Mapel: { select: { id: true, nama_mapel: true } },
          Guru: { select: { id: true, nama_guru: true } },
        },
      },
    };

    // 2. Cari jadwal berdasarkan jadwalId (jika 1-klik remedial) atau token ujian
    //    PENTING: Pada mode Token Bersama (shared token), 1 token dipakai oleh banyak kelas/ruang berbeda.
    //    Maka pencarian WAJIB memprioritaskan jadwal yang menargetkan siswa.kelas_id terlebih dahulu!
    let jadwal: any = null;
    if (jadwalId) {
      jadwal = await prisma.cbtJadwalUjian.findFirst({
        where: { id: jadwalId, tenant_id: tenantId },
        include: jadwalSelectWithBank,
      });
    } else {
      const classTokenKey =
        siswa.kelas_id && cleanToken !== 'TOKENLESS'
          ? `cbt:${tenantId}:token:${cleanToken}:kelas:${siswa.kelas_id}`
          : null;

      let classCachedId: string | null = null;
      if (redis && classTokenKey) {
        classCachedId = await redis.get(classTokenKey).catch(() => null);
      }

      if (classCachedId) {
        jadwal = await prisma.cbtJadwalUjian.findFirst({
          where: { id: classCachedId, tenant_id: tenantId },
          include: jadwalSelectWithBank,
        });
      }

      if (!jadwal && siswa.kelas_id) {
        // Prioritaskan sesi ACTIVE untuk kelas siswa terlebih dahulu (penting untuk Token Bersama antar hari/sesi)
        jadwal = await prisma.cbtJadwalUjian.findFirst({
          where: {
            tenant_id: tenantId,
            token_ujian: cleanToken,
            status: 'ACTIVE',
            target_kelas_ids: { array_contains: [siswa.kelas_id] },
          },
          orderBy: { tanggal_mulai: 'desc' },
          include: jadwalSelectWithBank,
        });

        if (!jadwal) {
          jadwal = await prisma.cbtJadwalUjian.findFirst({
            where: {
              tenant_id: tenantId,
              token_ujian: cleanToken,
              target_kelas_ids: { array_contains: [siswa.kelas_id] },
            },
            orderBy: { tanggal_mulai: 'desc' },
            include: jadwalSelectWithBank,
          });
        }

        if (jadwal && jadwal.status === 'ACTIVE' && redis && classTokenKey) {
          await redis.set(classTokenKey, jadwal.id, 'EX', 300).catch(() => null);
        }
      }

      // Fallback hanya jika token tidak ditemukan untuk kelas siswa (untuk diagnosis WRONG_CLASS / DRAFT / dll)
      if (!jadwal) {
        let cachedJadwalId: string | null = null;
        if (redis && cleanToken !== 'TOKENLESS') {
          cachedJadwalId = await redis.get(`cbt:${tenantId}:token:${cleanToken}`).catch(() => null);
        }
        jadwal = await prisma.cbtJadwalUjian.findFirst({
          where: cachedJadwalId
            ? { id: cachedJadwalId, tenant_id: tenantId }
            : { tenant_id: tenantId, token_ujian: cleanToken },
          include: jadwalSelectWithBank,
        });
      }
    }

    // ── DIAGNOSIS 1: TOKEN TIDAK DITEMUKAN DI SISTEM ──
    if (!jadwal) {
      let classContext = '';
      if (siswa.kelas_id) {
        const activeSchedulesForClass = await prisma.cbtJadwalUjian.findMany({
          where: {
            tenant_id: tenantId,
            target_kelas_ids: { array_contains: [siswa.kelas_id] },
            status: { in: ['ACTIVE', 'DRAFT', 'PAUSED'] },
          },
          include: {
            BankSoal: {
              include: {
                Mapel: true,
              },
            },
          },
          orderBy: { tanggal_mulai: 'desc' },
          take: 2,
        });

        if (activeSchedulesForClass.length > 0) {
          const infoList = activeSchedulesForClass.map((s: any) => {
            const mapel = s.BankSoal?.Mapel?.nama_mapel || s.nama_sesi;
            const ruang = (s.setting_keamanan as any)?.ruang_ujian || 'Ruang Ujian';
            const statusLabel = s.status === 'ACTIVE' ? 'Aktif' : s.status === 'DRAFT' ? 'DRAFT' : 'Dijeda';
            return `"${mapel}" (${statusLabel} di ${ruang})`;
          });
          classContext = ` Untuk kelas Anda (${siswa.Kelas?.nama_kelas || 'Kelas'}), saat ini terdaftar sesi ${infoList.join(' dan ')}.`;
        }
      }

      const err: any = new Error(
        `Token "${cleanToken}" tidak terdaftar di sistem.${classContext} Mohon periksa kembali kombinasi 6 karakter token pada layar/papan tulis pengawas (waspadai kemiripan angka 0 dengan huruf O, atau angka 1 dengan huruf I).`
      );
      err.statusCode = 404;
      err.code = 'TOKEN_NOT_FOUND';
      err.details = {
        token: cleanToken,
        siswa_kelas: siswa.Kelas?.nama_kelas,
        hint: 'Minta token resmi yang sedang ditampilkan pengawas di depan ruang ujian Anda.',
      };
      throw err;
    }

    const mapelName =
      jadwal.BankSoal?.Mapel?.nama_mapel ||
      jadwal.BankSoal?.judul ||
      jadwal.nama_sesi ||
      'Mata Pelajaran';
    const ruangName = (jadwal.setting_keamanan as any)?.ruang_ujian || 'Ruang CBT';

    const isRemedial = Boolean((jadwal.setting_keamanan as any)?.is_remedial);
    const isSusulan =
      Boolean((jadwal.setting_keamanan as any)?.is_susulan) ||
      String(jadwal.nama_sesi || '').toUpperCase().includes('SUSULAN');
    const jenisSesi = isRemedial ? 'REMEDIAL' : isSusulan ? 'SUSULAN' : 'UTAMA';

    const linkedEventId = (jadwal.setting_keamanan as any)?.event_id;
    const linkedEvent = linkedEventId
      ? await prisma.cbtEvent.findFirst({
          where: { tenant_id: tenantId, id: String(linkedEventId) },
          select: { tokenless: true, nama_event: true },
        })
      : null;

    if (jadwalId) {
      const sec = (jadwal.setting_keamanan as any) || {};
      const isTokenless =
        jadwal.token_ujian === 'TOKENLESS' ||
        sec.tokenless === true ||
        sec.bypass_token === true ||
        Boolean(linkedEvent?.tokenless) ||
        ((isRemedial || isSusulan) && sec.tokenless !== false && sec.bypass_token !== false);

      if (!isTokenless && jadwal.token_ujian !== cleanToken) {
        const err: any = new Error(
          'Sesi ujian ini memerlukan token resmi dari pengawas. Silakan masukkan 6 karakter token ujian.'
        );
        err.statusCode = 400;
        err.code = 'TOKEN_REQUIRED';
        throw err;
      }
    }

    // ── DIAGNOSIS 2: SESI MASIH DRAFT (BELUM DIAKTIFKAN OLEH PENGAWAS) ──
    if (!isRemedial && jadwal.status === 'DRAFT') {
      const err: any = new Error(
        `Sesi ujian "${mapelName}" (${ruangName}) belum diaktifkan oleh pengawas (Status: DRAFT). Mohon beri tahu pengawas di ruang Anda untuk menekan tombol hijau "Aktifkan" pada layar pengawas.`
      );
      err.statusCode = 400;
      err.code = 'SESSION_DRAFT';
      err.details = {
        token: cleanToken,
        mapel: mapelName,
        ruang: ruangName,
        status: 'DRAFT',
        hint: 'Pengawas ruang harus menekan tombol "Aktifkan" di Meja Pengawas agar peserta dapat mulai masuk.',
      };
      throw err;
    }

    // ── DIAGNOSIS 3: SESI SEDANG DIJEDA OLEH PENGAWAS ──
    if (jadwal.status === 'PAUSED') {
      const err: any = new Error(
        `Sesi ujian "${mapelName}" (${ruangName}) sedang dijeda sementara oleh pengawas. Mohon tunggu hingga pengawas melanjutkan (resume) sesi ujian.`
      );
      err.statusCode = 400;
      err.code = 'SESSION_PAUSED';
      err.details = {
        token: cleanToken,
        mapel: mapelName,
        ruang: ruangName,
        status: 'PAUSED',
        hint: 'Pengawas sedang menjeda ujian untuk instruksi atau perbaikan teknis.',
      };
      throw err;
    }

    // ── DIAGNOSIS 4: SESI SUDAH RESMI DITUTUP / SELESAI ──
    if (jadwal.status === 'COMPLETED') {
      const err: any = new Error(
        `Sesi ujian "${mapelName}" (${ruangName}) telah resmi selesai/ditutup. Siswa tidak dapat masuk lagi ke sesi ini.`
      );
      err.statusCode = 400;
      err.code = 'SESSION_COMPLETED';
      err.details = {
        token: cleanToken,
        mapel: mapelName,
        ruang: ruangName,
        status: 'COMPLETED',
        hint: 'Jika Anda terlambat atau memerlukan jadwal susulan, silakan melapor ke Panitia CBT.',
      };
      throw err;
    }

    // ── DIAGNOSIS 4B: NASKAH SOAL BELUM DIISI OLEH GURU PENGAMPU (DRAFT BANK SOAL) ──
    if ((jadwal.BankSoal?.jumlah_soal || 0) === 0) {
      const actualCount = await prisma.cbtSoal.count({
        where: { tenant_id: tenantId, bank_soal_id: jadwal.bank_soal_id },
      });
      if (actualCount === 0) {
        const guruLabel = jadwal.BankSoal?.Guru?.nama_guru
          ? ` oleh guru pengampu (${jadwal.BankSoal.Guru.nama_guru})`
          : ' oleh guru pengampu';
        const err: any = new Error(
          `Naskah butir soal untuk mata pelajaran "${mapelName}" belum diinput atau diterbitkan${guruLabel}. Silakan hubungi Panitia Ujian / Pengawas.`
        );
        err.statusCode = 400;
        err.code = 'EXAM_QUESTIONS_EMPTY';
        err.details = {
          token: cleanToken,
          mapel: mapelName,
          hint: 'Naskah bank soal masih berstatus 0 butir. Guru pengampu perlu menginput butir soal sebelum ujian dapat dikerjakan siswa.',
        };
        throw err;
      }
    }

    // ── DIAGNOSIS 5: VALIDASI KELAS TARGET (SALAH MASUK KELAS/RUANG) ──
    const targetKelas = (jadwal.target_kelas_ids as string[]) || [];
    if (siswa.kelas_id && targetKelas.length > 0 && !targetKelas.includes(siswa.kelas_id)) {
      const targetClasses = await prisma.kelas.findMany({
        where: { id: { in: targetKelas } },
        select: { nama_kelas: true },
      });
      const targetNames = targetClasses.map((k) => k.nama_kelas).join(', ') || 'kelas lain';
      const siswaKelas = siswa.Kelas?.nama_kelas || 'kelas Anda';
      const err: any = new Error(
        `Token ini milik sesi "${mapelName}" khusus untuk kelas [${targetNames}]. Anda terdaftar di kelas [${siswaKelas}]. Silakan gunakan token sesuai ruang kelas Anda.`
      );
      err.statusCode = 403;
      err.code = 'WRONG_CLASS';
      err.details = {
        token: cleanToken,
        mapel: mapelName,
        target_kelas: targetNames,
        siswa_kelas: siswaKelas,
        hint: `Anda salah memasukkan token dari ruang kelas ${targetNames}. Minta token untuk kelas ${siswaKelas} ke pengawas Anda.`,
      };
      throw err;
    }

    // ── DIAGNOSIS 6: VALIDASI SESI REMEDIAL / TARGET SISWA KHUSUS ──
    const targetSiswa = (jadwal.setting_keamanan as any)?.target_siswa_ids;
    if (Array.isArray(targetSiswa) && targetSiswa.length > 0 && !targetSiswa.includes(siswaId)) {
      const err: any = new Error(
        `Sesi ujian "${mapelName}" ini dikhususkan bagi siswa terdaftar remedial/perbaikan. Akun Anda (${siswa.nama_siswa}) tidak terdaftar dalam kuota remedial sesi ini.`
      );
      err.statusCode = 403;
      err.code = 'REMEDIAL_RESTRICTED';
      err.details = {
        token: cleanToken,
        mapel: mapelName,
        nama_siswa: siswa.nama_siswa,
        hint: 'Hubungi guru mata pelajaran jika nilai Anda sebelumnya di bawah KKTP namun belum terdata di sesi remedial ini.',
      };
      throw err;
    }

    // ── DIAGNOSIS 7: VALIDASI STATUS SISWA (FINISHED ATAU DISQUALIFIED) ──
    const existingPeserta = await prisma.cbtPesertaUjian.findFirst({
      where: {
        tenant_id: tenantId,
        jadwal_ujian_id: jadwal.id,
        siswa_id: siswaId,
      },
    });

    if (existingPeserta && existingPeserta.status === 'FINISHED') {
      const err: any = new Error(
        `Anda sudah menyelesaikan ujian "${mapelName}" ini dengan nilai akhir ${Number(existingPeserta.nilai_akhir).toFixed(1)}. Siswa tidak dapat mengulang ujian yang telah diserahkan.`
      );
      err.statusCode = 400;
      err.code = 'ALREADY_FINISHED';
      err.details = {
        mapel: mapelName,
        nilai_akhir: existingPeserta.nilai_akhir,
        waktu_selesai: existingPeserta.waktu_selesai,
        hint: 'Jika Anda memerlukan remedial atau ujian ulang, pengawas ruang dapat mengklik tombol "Ulang" (Retake) di Meja Pengawas.',
      };
      throw err;
    }

    if (existingPeserta && existingPeserta.status === 'DISQUALIFIED') {
      const isAbsentBlocked = Boolean((existingPeserta.metadata_perangkat as any)?.blocked_absent);
      const err: any = new Error(
        isAbsentBlocked
          ? `Akses ujian "${mapelName}" diblokir: Anda tercatat TIDAK HADIR fisik di ruang ujian oleh Pengawas.`
          : `Sesi ujian Anda untuk mata pelajaran "${mapelName}" telah didiskualifikasi oleh pengawas karena pelanggaran tata tertib.`
      );
      err.statusCode = 403;
      err.code = isAbsentBlocked ? 'ABSENT_BLOCKED' : 'DISQUALIFIED';
      err.details = {
        mapel: mapelName,
        hint: isAbsentBlocked
          ? 'Jika Anda sudah hadir secara fisik di ruang ujian, silakan melapor ke Pengawas Ruang agar blokir dibuka.'
          : 'Silakan melapor langsung ke panitia ujian CBT di ruang panitia.',
      };
      throw err;
    }

    // ── DIAGNOSIS 8: PENEGAKAN JENDELA WAKTU & KETERLAMBATAN FLEKSIBEL (HUMAN-CENTRIC CBT ENGINE) ──
    const now = new Date();
    const tenantTz = await getTenantTimezone(tenantId);
    const tzLabel = getTimezoneLabel(tenantTz);
    const tanggalMulai = new Date(jadwal.tanggal_mulai);
    const tanggalSelesai = new Date(jadwal.tanggal_selesai);
    const toleransiMenit = jadwal.toleransi_terlambat_menit ?? 15;

    // Buffer 15 menit sebelum bel resmi berbunyi agar siswa dapat verifikasi token & persiapan
    const EARLY_ACCESS_BUFFER_MS = 15 * 60 * 1000;
    const isEarlyAccessAllowed = Boolean((jadwal.setting_keamanan as any)?.allow_early_start);
    const allowFloating = (jadwal.setting_keamanan as any)?.floating_duration !== false;

    // 8A. Belum Jam Ujian
    // - Untuk Sesi Remedial / Susulan: WAJIB patuh ketat pada tanggal_mulai yang ditentukan guru
    //   meskipun status sesi sudah ACTIVE, agar siswa tidak bisa masuk sebelum hari/jam remedial.
    // - Untuk Sesi Reguler: jika sudah di-ACTIVE-kan oleh pengawas di ruang ujian, siswa boleh langsung masuk.
    if (isRemedial && !isEarlyAccessAllowed && now.getTime() < tanggalMulai.getTime()) {
      const jamMulaiStr = CbtTestEngineService.formatJamIndo(tanggalMulai, tenantTz);
      const tglMulaiStr = CbtTestEngineService.formatTanggalIndo(tanggalMulai, tenantTz);
      const err: any = new Error(
        `Sesi remedial/susulan "${mapelName}" belum dibuka. Dijadwalkan mulai pada ${tglMulaiStr}, pukul ${jamMulaiStr} ${tzLabel}.`
      );
      err.statusCode = 400;
      err.code = 'SCHEDULE_NOT_STARTED';
      err.details = {
        mapel: mapelName,
        tanggal_mulai: jadwal.tanggal_mulai,
        hint: `Mohon tunggu hingga tanggal ${tglMulaiStr} pukul ${jamMulaiStr} ${tzLabel}.`,
      };
      throw err;
    }

    if (!isRemedial && !isEarlyAccessAllowed && jadwal.status !== 'ACTIVE' && now.getTime() < (tanggalMulai.getTime() - EARLY_ACCESS_BUFFER_MS)) {
      const jamMulaiStr = CbtTestEngineService.formatJamIndo(tanggalMulai, tenantTz);
      const tglMulaiStr = CbtTestEngineService.formatTanggalIndo(tanggalMulai, tenantTz);
      const err: any = new Error(
        `Sesi ujian "${mapelName}" belum dibuka. Waktu pengerjaan dijadwalkan mulai pukul ${jamMulaiStr} ${tzLabel} (${tglMulaiStr}). Pintu masuk token dibuka 15 menit sebelum jam pelaksanaan.`
      );
      err.statusCode = 400;
      err.code = 'SCHEDULE_NOT_STARTED';
      err.details = {
        mapel: mapelName,
        tanggal_mulai: jadwal.tanggal_mulai,
        hint: `Mohon tunggu hingga pukul ${jamMulaiStr} ${tzLabel} atau menunggu instruksi dari pengawas ruang.`,
      };
      throw err;
    }

    // 8B. Waktu Pelaksanaan Sesi Ujian Telah Berakhir (Expired)
    // - Untuk Sesi Remedial / Susulan: WAJIB patuh ketat pada tanggal_selesai (kecuali siswa yang sudah
    //   telanjur IN_PROGRESS atau mendapat dispensasi eksplisit).
    // - Untuk Sesi Reguler: Mode Fleksibel ACTIVE pada hari yang sama / floating_duration tetap berlaku.
    const nowDateKey = CbtTestEngineService.formatLocalDateKey(now, tenantTz);
    const isSameDay =
      nowDateKey === CbtTestEngineService.formatLocalDateKey(tanggalMulai, tenantTz) ||
      nowDateKey === CbtTestEngineService.formatLocalDateKey(tanggalSelesai, tenantTz);
    const isResumingInProgress = Boolean(existingPeserta && existingPeserta.status === 'IN_PROGRESS');
    const allowFlexibleActive = isRemedial
      ? isResumingInProgress
      : jadwal.status === 'ACTIVE' && (isSameDay || allowFloating);

    if (!allowFlexibleActive && now.getTime() >= tanggalSelesai.getTime()) {
      const jamSelesaiStr = CbtTestEngineService.formatJamIndo(tanggalSelesai, tenantTz);
      const tglSelesaiStr = CbtTestEngineService.formatTanggalIndo(tanggalSelesai, tenantTz);
      const err: any = new Error(
        isRemedial
          ? `Waktu pelaksanaan sesi remedial/susulan "${mapelName}" telah berakhir (${tglSelesaiStr}, pukul ${jamSelesaiStr} ${tzLabel}). Silakan hubungi guru mata pelajaran.`
          : `Waktu pelaksanaan sesi ujian "${mapelName}" telah berakhir (${tglSelesaiStr}, pukul ${jamSelesaiStr} ${tzLabel}). Pintu masuk telah ditutup.`
      );
      err.statusCode = 400;
      err.code = 'SCHEDULE_EXPIRED';
      err.details = {
        mapel: mapelName,
        tanggal_selesai: jadwal.tanggal_selesai,
        hint: isRemedial
          ? 'Batas waktu sesi remedial/susulan telah berakhir. Hubungi guru mata pelajaran jika memerlukan perpanjangan jadwal.'
          : 'Sesi ujian telah melewati batas waktu pengerjaan. Silakan temui Panitia CBT untuk jadwal susulan.',
      };
      throw err;
    }

    // 8C. Validasi Toleransi Keterlambatan (Hanya untuk siswa yang baru akan mulai, bukan yang reconnect)
    // Mode Fleksibel: Keterlambatan HANYA menolak siswa jika panitia secara eksplisit
    // menyetel strict_late_entry: true pada setting keamanan ujian. Jika tidak disetel strict,
    // siswa yang kesiangan atau susulan tetap dapat memulai ujian dengan durasi penuh (floating duration).
    const isNewParticipant = !existingPeserta || !existingPeserta.waktu_mulai;
    const isStrictLate = Boolean((jadwal.setting_keamanan as any)?.strict_late_entry);

    if (!isRemedial && isNewParticipant && isStrictLate && toleransiMenit > 0) {
      // ── RESILIENT: Hitung toleransi dari waktu pengawas benar-benar membuka sesi ──
      // Jika pengawas terlambat mengaktifkan (misal jadwal 07:00 tapi diaktifkan 07:45),
      // maka siswa mendapat toleransi penuh dari 07:45, bukan dari 07:00.
      const waktuAktifMs = (jadwal as any).waktu_diaktifkan
        ? new Date((jadwal as any).waktu_diaktifkan).getTime()
        : tanggalMulai.getTime();
      // sesiBukaMs = MAX(tanggal_mulai, waktu_diaktifkan) → titik awal paling akhir
      const sesiBukaMs = Math.max(tanggalMulai.getTime(), waktuAktifMs);
      const batasTerlambatMs = sesiBukaMs + (toleransiMenit * 60 * 1000);
      const dispensasiList = (jadwal.setting_keamanan as any)?.dispensasi_terlambat_siswa_ids || [];
      const hasDispensation = Array.isArray(dispensasiList) && dispensasiList.includes(siswaId);

      if (!hasDispensation && now.getTime() > batasTerlambatMs) {
        const jamBatasStr = CbtTestEngineService.formatJamIndo(new Date(batasTerlambatMs), tenantTz);
        const jamSesiDibukaStr = CbtTestEngineService.formatJamIndo(new Date(sesiBukaMs), tenantTz);
        const menitTerlambat = Math.floor((now.getTime() - sesiBukaMs) / (60 * 1000));
        const err: any = new Error(
          `Batas toleransi keterlambatan (${toleransiMenit} menit) telah berakhir pada pukul ${jamBatasStr} ${tzLabel}. Anda datang terlambat ${menitTerlambat} menit sejak sesi dibuka pukul ${jamSesiDibukaStr} ${tzLabel}.`
        );
        err.statusCode = 403;
        err.code = 'LATE_ENTRY_REJECTED';
        err.details = {
          mapel: mapelName,
          tanggal_mulai: jadwal.tanggal_mulai,
          waktu_sesi_dibuka: new Date(sesiBukaMs).toISOString(),
          batas_masuk: new Date(batasTerlambatMs).toISOString(),
          toleransi_menit: toleransiMenit,
          menit_terlambat: menitTerlambat,
          hint: 'Beri tahu pengawas ruang ujian untuk memberikan izin dispensasi keterlambatan jika disetujui.',
        };
        throw err;
      }
    }

    // Resolusi Guru Pengampu Kelas Siswa untuk Bank Soal Bersama MGMP
    let resolvedGuru = jadwal.BankSoal?.Guru?.nama_guru || null;
    const targetMapelId = jadwal.BankSoal?.mapel_id || (jadwal.BankSoal?.Mapel as any)?.id;
    if (siswa.kelas_id && targetMapelId) {
      const classGm = await prisma.guruMapel.findFirst({
        where: {
          tenant_id: tenantId,
          kelas_id: siswa.kelas_id,
          mapel_id: targetMapelId,
        },
        include: {
          Guru: { select: { id: true, nama_guru: true } },
        },
      });
      if (classGm?.Guru?.nama_guru) {
        resolvedGuru = classGm.Guru.nama_guru;
      }
    }

    return {
      valid: true,
      jadwal_id: jadwal.id,
      nama_sesi: jadwal.nama_sesi,
      nama_event: linkedEvent?.nama_event || null,
      jenis_sesi: jenisSesi,
      mapel: mapelName,
      judul_bank: jadwal.BankSoal?.judul || mapelName,
      guru: resolvedGuru,
      durasi_menit: jadwal.durasi_menit,
      total_soal: jadwal.BankSoal?.jumlah_soal || 0,
      existing_status: existingPeserta ? existingPeserta.status : 'STANDBY',
    };
  }

  /**
   * Memulai atau Melanjutkan (Resume) Sesi Ujian Siswa
   * Menghasilkan bundle soal dan mengatur sisa waktu dengan isolasi multi-tenant.
   */
  /**
   * Derivasi kunci enkripsi AES-256 deterministik per jadwal+bank soal agar konsisten di seluruh node cluster
   */
  private static getBundleEncryptionKey(tenantId: string, jadwalId: string, bankSoalId: string): Buffer {
    const secret = process.env.JWT_SECRET || 'absenta-cbt-fallback-secret-key';
    return crypto
      .createHmac('sha256', secret)
      .update(`cbt-bundle:${tenantId}:${jadwalId}:${bankSoalId}`)
      .digest();
  }

  private static computeBundleHash(soalList: any[]): string {
    return crypto.createHash('sha256').update(JSON.stringify(soalList || [])).digest('hex').slice(0, 16);
  }

  private static async loadAndCacheBundle(tenantId: string, jadwal: any, redis: any) {
    let bundleData: any = null;
    const bundleKey = `cbt:${tenantId}:bundle:${jadwal.id}`;

    if (redis) {
      const cached = await redis.get(bundleKey).catch(() => null);
      if (cached) {
        try {
          bundleData = JSON.parse(cached);
        } catch {}
      }
    }

    if (!bundleData) {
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
        },
      });

      if (soalList.length === 0) {
        const mapelName = (jadwal.BankSoal as any)?.judul || jadwal.nama_sesi;
        const err: any = new Error(
          `Naskah butir soal untuk sesi ujian "${mapelName}" belum diinput oleh guru pengampu. Silakan laporkan kepada pengawas atau panitia CBT.`
        );
        err.statusCode = 400;
        err.code = 'EXAM_QUESTIONS_EMPTY';
        throw err;
      }

      const bundleHash = CbtTestEngineService.computeBundleHash(soalList);
      bundleData = {
        jadwal_id: jadwal.id,
        nama_sesi: jadwal.nama_sesi,
        durasi_menit: jadwal.durasi_menit,
        setting_keamanan: jadwal.setting_keamanan,
        total_soal: soalList.length,
        bundle_hash: bundleHash,
        soal: soalList,
      };

      if (redis) {
        await redis.set(bundleKey, JSON.stringify(bundleData), 'EX', 86400).catch(() => null);
      }
    } else if (!bundleData.bundle_hash) {
      bundleData.bundle_hash = CbtTestEngineService.computeBundleHash(bundleData.soal || []);
    }

    return bundleData;
  }

  /**
   * Encrypted Pre-Fetch Bundle (AES-256-GCM) untuk diunduh siswa sebelum ujian (tanpa kunci dekripsi)
   */
  static async getEncryptedExamBundle(tenantId: string, jadwalId: string, siswaId: string) {
    const jadwal = await prisma.cbtJadwalUjian.findFirst({
      where: { id: jadwalId, tenant_id: tenantId },
      include: { BankSoal: true },
    });

    if (!jadwal) {
      const err: any = new Error('Jadwal ujian tidak ditemukan.');
      err.statusCode = 404;
      err.code = 'SCHEDULE_NOT_FOUND';
      throw err;
    }

    const bankStatus = (jadwal.BankSoal as any)?.status;
    if (bankStatus !== 'PUBLISHED') {
      const err: any = new Error('Paket soal belum berstatus PUBLISHED untuk pra-unduh.');
      err.statusCode = 400;
      err.code = 'BANK_NOT_PUBLISHED';
      throw err;
    }

    if (jadwal.status !== 'ACTIVE' && jadwal.status !== 'DRAFT') {
      const err: any = new Error(`Jadwal ujian berstatus ${jadwal.status}, pra-unduh tidak tersedia.`);
      err.statusCode = 400;
      err.code = 'SCHEDULE_NOT_ACTIVE';
      throw err;
    }

    const targetSiswa = (jadwal.setting_keamanan as any)?.target_siswa_ids;
    if (Array.isArray(targetSiswa) && targetSiswa.length > 0 && !targetSiswa.includes(siswaId)) {
      const err: any = new Error('Anda tidak terdaftar pada jadwal ujian ini.');
      err.statusCode = 403;
      err.code = 'REMEDIAL_RESTRICTED';
      throw err;
    }

    const redis = getRedisConnection();
    const bundleData = await CbtTestEngineService.loadAndCacheBundle(tenantId, jadwal, redis);
    const key = CbtTestEngineService.getBundleEncryptionKey(tenantId, jadwal.id, jadwal.bank_soal_id);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(bundleData.soal || []), 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    // Web Crypto AES-GCM expects ciphertext || authTag concatenated
    const payloadB64 = Buffer.concat([encrypted, authTag]).toString('base64');

    if (redis) {
      const prefetchKey = `cbt:${tenantId}:prefetched:${jadwalId}`;
      await redis.sadd(prefetchKey, siswaId).catch(() => null);
      await redis.expire(prefetchKey, 604800).catch(() => null);
    }

    return {
      jadwal_id: jadwal.id,
      bank_soal_id: jadwal.bank_soal_id,
      nama_sesi: jadwal.nama_sesi,
      total_soal: bundleData.total_soal,
      bundle_hash: bundleData.bundle_hash,
      alg: 'AES-256-GCM',
      iv_b64: iv.toString('base64'),
      payload_b64: payloadB64,
    };
  }

  static async startOrResumeSession(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    tokenMasuk: string,
    metadataPerangkat?: any,
    cachedBundleHash?: string
  ) {
    const cleanToken = (tokenMasuk || '').trim().toUpperCase();
    const entryRedis = getRedisConnection();
    const entryCacheKey = `cbt:${tenantId}:jadwal-entry:${jadwalId}`;

    let jadwal: any = null;
    let linkedEventTokenless = false;
    if (entryRedis) {
      const cachedEntry = await entryRedis.get(entryCacheKey).catch(() => null);
      if (cachedEntry) {
        try {
          const parsedEntry = JSON.parse(cachedEntry);
          jadwal = parsedEntry.jadwal;
          linkedEventTokenless = Boolean(parsedEntry.linkedEventTokenless);
        } catch {}
      }
    }

    if (!jadwal) {
      jadwal = await prisma.cbtJadwalUjian.findFirst({
        where: { id: jadwalId, tenant_id: tenantId },
        include: {
          BankSoal: true,
        },
      });

      if (!jadwal) {
        const err: any = new Error('Jadwal ujian tidak ditemukan di sistem.');
        err.statusCode = 404;
        err.code = 'SCHEDULE_NOT_FOUND';
        throw err;
      }

      const linkedEventId = (jadwal.setting_keamanan as any)?.event_id;
      const linkedEvent = linkedEventId
        ? await prisma.cbtEvent.findFirst({
            where: { tenant_id: tenantId, id: String(linkedEventId) },
            select: { tokenless: true },
          })
        : null;
      linkedEventTokenless = Boolean(linkedEvent?.tokenless);

      if (entryRedis && jadwal.status === 'ACTIVE') {
        await entryRedis
          .set(entryCacheKey, JSON.stringify({ jadwal, linkedEventTokenless }), 'EX', 15)
          .catch(() => null);
      }
    }

    const mapelName = (jadwal.BankSoal as any)?.judul || jadwal.nama_sesi;
    const secStart = (jadwal.setting_keamanan as any) || {};
    const isRemedial = Boolean(secStart.is_remedial);
    const isSusulanStart =
      Boolean(secStart.is_susulan) ||
      String(jadwal.nama_sesi || '').toUpperCase().includes('SUSULAN');
    const isTokenless =
      jadwal.token_ujian === 'TOKENLESS' ||
      secStart.tokenless === true ||
      secStart.bypass_token === true ||
      linkedEventTokenless ||
      ((isRemedial || isSusulanStart) && secStart.tokenless !== false && secStart.bypass_token !== false);

    if (!isRemedial && jadwal.status === 'DRAFT') {
      const err: any = new Error(
        `Sesi ujian "${mapelName}" belum diaktifkan oleh pengawas (Status: DRAFT). Silakan minta pengawas menekan tombol "Aktifkan".`
      );
      err.statusCode = 400;
      err.code = 'SESSION_DRAFT';
      throw err;
    }

    if (jadwal.status === 'PAUSED') {
      const err: any = new Error(`Sesi ujian "${mapelName}" sedang dijeda sementara oleh pengawas.`);
      err.statusCode = 400;
      err.code = 'SESSION_PAUSED';
      throw err;
    }

    if (jadwal.status === 'COMPLETED') {
      const err: any = new Error(`Sesi ujian "${mapelName}" telah resmi selesai/ditutup.`);
      err.statusCode = 400;
      err.code = 'SESSION_COMPLETED';
      throw err;
    }

    if (!isTokenless && jadwal.token_ujian !== cleanToken) {
      const err: any = new Error(
        'Token ujian telah diperbarui/dirotasi oleh sistem. Masukkan token aktif terbaru dari pengawas.'
      );
      err.statusCode = 400;
      err.code = 'TOKEN_ROTATED';
      throw err;
    }

    const targetSiswa = (jadwal.setting_keamanan as any)?.target_siswa_ids;
    if (Array.isArray(targetSiswa) && targetSiswa.length > 0 && !targetSiswa.includes(siswaId)) {
      const err: any = new Error('Sesi ujian remedial ini khusus untuk siswa yang terdaftar perbaikan.');
      err.statusCode = 403;
      err.code = 'REMEDIAL_RESTRICTED';
      throw err;
    }

    const now = new Date();
    const durasiTotalDetik = jadwal.durasi_menit * 60;
    const tanggalMulai = new Date(jadwal.tanggal_mulai);
    const tanggalSelesai = new Date(jadwal.tanggal_selesai);

    // Cari peserta eksisting terlebih dahulu untuk cek apakah sedang melanjutkan (IN_PROGRESS)
    let peserta = await prisma.cbtPesertaUjian.findFirst({
      where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId, siswa_id: siswaId },
    });

    const isRemedialOrSusulan = isRemedial || isSusulanStart;
    const isEarlyAccessAllowed = Boolean(secStart.allow_early_start);
    const isResumingInProgress = Boolean(peserta && peserta.status === 'IN_PROGRESS');

    // Penegakan ketat jendela jadwal untuk Remedial / Susulan (meskipun status sesi ACTIVE)
    if (isRemedialOrSusulan && !isEarlyAccessAllowed && now.getTime() < tanggalMulai.getTime()) {
      const err: any = new Error(
        `Sesi remedial/susulan "${mapelName}" belum dibuka sesuai jadwal yang ditentukan guru.`
      );
      err.statusCode = 400;
      err.code = 'SCHEDULE_NOT_STARTED';
      throw err;
    }

    if (isRemedialOrSusulan && !isResumingInProgress && now.getTime() >= tanggalSelesai.getTime()) {
      const err: any = new Error(
        `Waktu pelaksanaan sesi remedial/susulan "${mapelName}" telah berakhir.`
      );
      err.statusCode = 400;
      err.code = 'SCHEDULE_EXPIRED';
      throw err;
    }

    // Hitung sisa detik menuju batas akhir jendela jadwal ujian
    const secondsUntilScheduleEnd = Math.max(0, Math.floor((tanggalSelesai.getTime() - now.getTime()) / 1000));

    // ── MANUSIAWI: Default floating_duration = TRUE ──
    // Siswa selalu mendapat durasi penuh kecuali panitia sengaja set strict (floating_duration: false).
    // Ini memastikan siswa yang terdampak keterlambatan pengawas tidak dirugikan.
    const allowFloating = (jadwal.setting_keamanan as any)?.floating_duration !== false;

    // Hanya tolak entry jika strict mode DAN jendela waktu benar-benar habis
    if (!allowFloating && secondsUntilScheduleEnd <= 0) {
      const err: any = new Error('Waktu pelaksanaan sesi ujian telah berakhir.');
      err.statusCode = 400;
      err.code = 'SCHEDULE_EXPIRED';
      throw err;
    }

    // Durasi awal: penuh jika floating, dibatasi sisa jendela jika strict
    const initialDuration = allowFloating ? durasiTotalDetik : Math.min(durasiTotalDetik, secondsUntilScheduleEnd);

    if (!peserta) {
      peserta = await prisma.cbtPesertaUjian.create({
        data: {
          tenant_id: tenantId,
          jadwal_ujian_id: jadwalId,
          siswa_id: siswaId,
          token_masuk: tokenMasuk,
          waktu_mulai: now,
          sisa_waktu_detik: initialDuration,
          status: 'IN_PROGRESS',
          status_sinkron: 'SYNCED',
          metadata_perangkat: metadataPerangkat || null,
        },
      });
    } else {
      if (peserta.status === 'FINISHED') {
        throw new Error('Ujian sudah selesai diserahkan.');
      }
      if (peserta.status === 'DISQUALIFIED') {
        const isAbsentBlocked = Boolean((peserta.metadata_perangkat as any)?.blocked_absent);
        throw new Error(
          isAbsentBlocked
            ? 'Akses ujian diblokir karena Anda tercatat TIDAK HADIR fisik di ruang ujian oleh Pengawas.'
            : 'Ujian didiskualifikasi.'
        );
      }

      // Hitung sisa waktu aktual jika sudah berjalan
      if (peserta.waktu_mulai) {
        const sisaWaktu = CbtTestEngineService.computeAuthoritativeRemainingSeconds(
          new Date(peserta.waktu_mulai),
          jadwal.durasi_menit,
          tanggalSelesai,
          allowFloating,
          now.getTime()
        );

        if (sisaWaktu <= 0) {
          // Waktu habis otomatis: tarik jawaban tersimpan (Redis + DB) lalu skor via submitFinal agar nilai tidak 0
          const bufferedAnswers = await CbtTestEngineService.getBufferedSessionAnswers(
            tenantId,
            jadwalId,
            siswaId,
            peserta.jawaban_json
          );
          await CbtTestEngineService.submitFinal(tenantId, jadwalId, siswaId, {
            jawaban_final: bufferedAnswers,
          });
          throw new Error('Waktu pengerjaan ujian Anda telah habis. Jawaban tersimpan Anda telah otomatis diserahkan.');
        }

        peserta = await prisma.cbtPesertaUjian.update({
          where: { id: peserta.id },
          data: {
            status: 'IN_PROGRESS',
            sisa_waktu_detik: sisaWaktu,
            ...(metadataPerangkat ? { metadata_perangkat: metadataPerangkat } : {}),
          },
        });
      } else {
        peserta = await prisma.cbtPesertaUjian.update({
          where: { id: peserta.id },
          data: {
            status: 'IN_PROGRESS',
            waktu_mulai: now,
            sisa_waktu_detik: initialDuration,
            ...(metadataPerangkat ? { metadata_perangkat: metadataPerangkat } : {}),
          },
        });
      }
    }

    // Ambil bundle soal (cek Redis terlebih dahulu)
    const redis = getRedisConnection();
    const effectiveWaktuMulai = peserta.waktu_mulai ? new Date(peserta.waktu_mulai) : now;
    const effectiveSisaDetik = peserta.sisa_waktu_detik ?? initialDuration;
    if (redis) {
      await redis.hset(
        `cbt:${tenantId}:session:${siswaId}`,
        'jadwal_id', jadwalId,
        'waktu_mulai_ms', String(effectiveWaktuMulai.getTime()),
        'durasi_menit', String(jadwal.durasi_menit),
        'tanggal_selesai_ms', String(tanggalSelesai.getTime()),
        'allow_floating', allowFloating ? '1' : '0',
        'sisa_waktu_detik', String(effectiveSisaDetik)
      ).catch(() => null);
      await redis.expire(`cbt:${tenantId}:session:${siswaId}`, 21600).catch(() => null);
    }
    const bundleData = await CbtTestEngineService.loadAndCacheBundle(tenantId, jadwal, redis);
    const bundleHash = bundleData.bundle_hash || CbtTestEngineService.computeBundleHash(bundleData.soal || []);

    // Ambil jawaban yang tersimpan (jika resume dari session buffer Redis atau DB)
    let jawabanSaved: any[] = [];
    if (redis) {
      const redisAnswers = await redis.hget(`cbt:${tenantId}:session:${siswaId}`, 'jawaban').catch(() => null);
      if (redisAnswers) {
        try {
          jawabanSaved = JSON.parse(redisAnswers);
        } catch {}
      }
    }

    if (jawabanSaved.length === 0 && peserta.jawaban_json) {
      jawabanSaved = peserta.jawaban_json as any[];
    }

    // ── SHUFFLE ENGINE BERSTANDAR ANBK / CAT BKN (DETERMINISTIK PER SISWA) ──
    // Pengacakan butir soal dan opsi jawaban bersifat deterministik berdasarkan kombinasi siswaId + jadwalId / soalId.
    // Keunggulan:
    // 1. Setiap siswa di lab komputer memiliki urutan soal & posisi opsi yang unik (anti-contek).
    // 2. Jika siswa reload (F5) / reconnect, urutan soal & opsi dijamin 100% konsisten sama persis.
    // 3. Scoring kunci jawaban tetap 100% valid karena kode opsi asli ('A','B',...) tetap terjaga.
    const sec = (jadwal.setting_keamanan as any) || {};
    const shouldShuffleQuestions = sec.shuffle_questions !== false;
    const shouldShuffleOptions = sec.shuffle_options !== false;

    const canUnlockCachedBundle = Boolean(cachedBundleHash && cachedBundleHash === bundleHash);
    if (canUnlockCachedBundle) {
      const bundleKey = CbtTestEngineService.getBundleEncryptionKey(tenantId, jadwal.id, jadwal.bank_soal_id);
      return {
        peserta_id: peserta.id,
        jadwal_id: jadwal.id,
        nama_sesi: jadwal.nama_sesi,
        durasi_menit: jadwal.durasi_menit,
        sisa_waktu_detik: effectiveSisaDetik,
        waktu_mulai: peserta.waktu_mulai,
        server_time: now.toISOString(),
        deadline_at: new Date(now.getTime() + effectiveSisaDetik * 1000).toISOString(),
        setting_keamanan: jadwal.setting_keamanan,
        soal: [],
        bundle_unlocked: true,
        bundle_hash: bundleHash,
        bundle_key_b64: bundleKey.toString('base64'),
        shuffle_siswa_id: siswaId,
        shuffle_questions: shouldShuffleQuestions,
        shuffle_options: shouldShuffleOptions,
        jawaban_tersimpan: jawabanSaved,
      };
    }

    let studentQuestions: any[] = bundleData.soal ? [...bundleData.soal] : [];

    if (shouldShuffleQuestions && studentQuestions.length > 1) {
      studentQuestions = CbtTestEngineService.seededShuffle(
        studentQuestions,
        `${siswaId}:${jadwalId}:questions`
      );
    }

    if (shouldShuffleOptions) {
      studentQuestions = studentQuestions.map((s: any) =>
        CbtScoringEngine.shuffleQuestionOptionsForStudent(
          s,
          siswaId,
          CbtTestEngineService.seededShuffle
        )
      );
    }

    return {
      peserta_id: peserta.id,
      jadwal_id: jadwal.id,
      nama_sesi: jadwal.nama_sesi,
      durasi_menit: jadwal.durasi_menit,
      sisa_waktu_detik: effectiveSisaDetik,
      waktu_mulai: peserta.waktu_mulai,
      server_time: now.toISOString(),
      deadline_at: new Date(now.getTime() + effectiveSisaDetik * 1000).toISOString(),
      setting_keamanan: jadwal.setting_keamanan,
      soal: studentQuestions,
      bundle_unlocked: false,
      bundle_hash: bundleHash,
      jawaban_tersimpan: jawabanSaved,
    };
  }

  /**
   * Autosave Batch Jawaban ke Redis In-Memory Buffer + Kalibrasi Waktu Server Otoritatif
   * Mengurangi beban PostgreSQL hingga 99% pada saat 3.000 siswa aktif secara bersamaan.
   */
  static async syncAnswersBatch(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    payload: { jawaban: any[]; sisa_waktu_detik: number }
  ) {
    const nowMs = Date.now();
    const redis = getRedisConnection();
    const sessionKey = `cbt:${tenantId}:session:${siswaId}`;

    let waktuMulaiMs = 0;
    let durasiMenit = 0;
    let tanggalSelesaiMs = 0;
    let allowFloating = true;
    let needsTimingHydrate = true;

    if (redis) {
      const metaVals = await redis
        .hmget(
          sessionKey,
          'jadwal_id',
          'waktu_mulai_ms',
          'durasi_menit',
          'tanggal_selesai_ms',
          'allow_floating'
        )
        .catch(() => null);
      if (metaVals && metaVals[0] === jadwalId) {
        const parsedMulai = Number(metaVals[1]);
        const parsedDurasi = Number(metaVals[2]);
        const parsedSelesai = Number(metaVals[3]);
        if (parsedMulai > 0 && parsedDurasi > 0 && parsedSelesai > 0) {
          waktuMulaiMs = parsedMulai;
          durasiMenit = parsedDurasi;
          tanggalSelesaiMs = parsedSelesai;
          allowFloating = metaVals[4] !== '0';
          needsTimingHydrate = false;
        }
      }
    }

    if (needsTimingHydrate) {
      const pesertaMeta = await prisma.cbtPesertaUjian.findFirst({
        where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId, siswa_id: siswaId },
        select: {
          waktu_mulai: true,
          JadwalUjian: {
            select: { durasi_menit: true, tanggal_selesai: true, setting_keamanan: true },
          },
        },
      });
      if (pesertaMeta?.waktu_mulai && pesertaMeta.JadwalUjian) {
        waktuMulaiMs = new Date(pesertaMeta.waktu_mulai).getTime();
        durasiMenit = Number(pesertaMeta.JadwalUjian.durasi_menit) || 60;
        tanggalSelesaiMs = new Date(pesertaMeta.JadwalUjian.tanggal_selesai).getTime();
        allowFloating = (pesertaMeta.JadwalUjian.setting_keamanan as any)?.floating_duration !== false;
      }
    }

    const serverSisaWaktuDetik =
      waktuMulaiMs > 0 && durasiMenit > 0 && tanggalSelesaiMs > 0
        ? CbtTestEngineService.computeAuthoritativeRemainingSeconds(
            new Date(waktuMulaiMs),
            durasiMenit,
            new Date(tanggalSelesaiMs),
            allowFloating,
            nowMs
          )
        : payload.sisa_waktu_detik;

    if (redis) {
      const hashFields: string[] = [
        'jadwal_id',
        jadwalId,
        'sisa_waktu_detik',
        String(serverSisaWaktuDetik),
        'last_sync',
        String(nowMs),
      ];
      if (waktuMulaiMs > 0 && durasiMenit > 0 && tanggalSelesaiMs > 0) {
        hashFields.push(
          'waktu_mulai_ms',
          String(waktuMulaiMs),
          'durasi_menit',
          String(durasiMenit),
          'tanggal_selesai_ms',
          String(tanggalSelesaiMs),
          'allow_floating',
          allowFloating ? '1' : '0'
        );
      }
      if (payload.jawaban.length > 0) {
        hashFields.push('jawaban', JSON.stringify(payload.jawaban));
      }

      // Simpan di Redis hash session siswa (sangat cepat, O(1), <2ms)
      await redis.hset(sessionKey, ...hashFields).catch((err: any) => {
        console.warn('[CBT Redis Autosave Warn]', err.message);
      });

      // Set TTL 6 jam agar memori tidak bocor
      await redis.expire(sessionKey, 21600).catch(() => null);
    }

    return {
      success: true,
      synced_items: payload.jawaban.length,
      server_time: new Date(nowMs).toISOString(),
      server_sisa_waktu_detik: serverSisaWaktuDetik,
      deadline_at: new Date(nowMs + serverSisaWaktuDetik * 1000).toISOString(),
      time_expired: serverSisaWaktuDetik <= 0,
    };
  }

  /**
   * Catat Pelanggaran (Switch Tab, Blur, Devtools)
   */
  static async recordViolation(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    violation: { tipe_pelanggaran: string; detail?: string; waktu?: string }
  ) {
    const peserta = await prisma.cbtPesertaUjian.findFirst({
      where: { tenant_id: tenantId, jadwal_ujian_id: jadwalId, siswa_id: siswaId },
    });

    if (!peserta) return { success: false };

    const existingLogs = (peserta.log_pelanggaran_json as any[]) || [];
    const newLogs = [
      ...existingLogs,
      {
        ...violation,
        waktu: violation.waktu || new Date().toISOString(),
      },
    ];

    // Ambil batas toleransi pelanggaran dari setting_keamanan
    const jadwal = await prisma.cbtJadwalUjian.findUnique({
      where: { id: jadwalId },
      select: { setting_keamanan: true },
    });

    const maxSwitches = (jadwal?.setting_keamanan as any)?.max_tab_switches || 3;
    const isDisqualified = newLogs.length >= maxSwitches;

    await prisma.cbtPesertaUjian.update({
      where: { id: peserta.id },
      data: {
        log_pelanggaran_json: newLogs,
        ...(isDisqualified ? { status: 'DISQUALIFIED' } : {}),
      },
    });

    return {
      success: true,
      violation_count: newLogs.length,
      is_disqualified: isDisqualified,
    };
  }

  /**
   * Ambil & gabungkan jawaban tersimpan siswa dari buffer Redis (autosave) + fallback PostgreSQL.
   * Menjamin auto-finalisasi saat waktu habis / sesi selesai tidak pernah kehilangan jawaban
   * yang baru tersimpan di Redis.
   */
  static async getBufferedSessionAnswers(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    dbFallback?: unknown
  ): Promise<any[]> {
    const dbAnswers = Array.isArray(dbFallback) ? (dbFallback as any[]) : [];
    const redis = getRedisConnection();
    let redisAnswers: any[] = [];

    if (redis) {
      try {
        const sessionKey = `cbt:${tenantId}:session:${siswaId}`;
        const vals = await redis.hmget(sessionKey, 'jadwal_id', 'jawaban');
        if (vals && vals[0] === jadwalId && vals[1]) {
          const parsed = JSON.parse(vals[1]);
          if (Array.isArray(parsed)) {
            redisAnswers = parsed;
          }
        }
      } catch {
        // Fallback aman ke dbAnswers jika Redis tidak tersedia / JSON rusak
      }
    }

    if (redisAnswers.length === 0) return dbAnswers;
    if (dbAnswers.length === 0) return redisAnswers;

    // Gabungkan berdasarkan soal_id: buffer Redis yang non-kosong memprioritaskan jawaban terbaru
    const mergedBySoal = new Map<string, any>();
    for (const item of dbAnswers) {
      if (item?.soal_id) mergedBySoal.set(String(item.soal_id), item);
    }
    for (const item of redisAnswers) {
      if (!item?.soal_id) continue;
      const key = String(item.soal_id);
      const existing = mergedBySoal.get(key);
      const incomingFilled = Boolean(String(item.jawaban_siswa || '').trim());
      if (!existing || incomingFilled) {
        mergedBySoal.set(key, item);
      }
    }
    return Array.from(mergedBySoal.values());
  }

  /**
   * SSOT Keputusan Nilai Akhir Berdasarkan Kebijakan Reguler / Susulan / Remedial
   * Dipakai bersama oleh submitFinal (otomatis) dan gradeEssayAnswers (koreksi manual esai guru).
   */
  static async decideFinalScoreByPolicy(
    tenantId: string,
    peserta: {
      jadwal_ujian_id: string;
      JadwalUjian: { bank_soal_id: string; setting_keamanan?: unknown };
    },
    siswaId: string,
    rawScore: number
  ): Promise<{
    nilaiAkhir: number;
    isSusulan: boolean;
    isRemedial: boolean;
    remedialAudit: Record<string, any> | null;
  }> {
    const sec = (peserta.JadwalUjian.setting_keamanan as any) || {};
    const isRemedialSchedule = Boolean(sec.is_remedial);
    const parentJadwalIdSet = new Set<string>();
    if (sec.parent_jadwal_id) parentJadwalIdSet.add(String(sec.parent_jadwal_id));
    if (sec.original_jadwal_id) parentJadwalIdSet.add(String(sec.original_jadwal_id));
    if (Array.isArray(sec.parent_jadwal_ids)) {
      for (const pid of sec.parent_jadwal_ids) {
        if (pid) parentJadwalIdSet.add(String(pid));
      }
    }
    const parentJadwalIds = Array.from(parentJadwalIdSet).filter((pid) => pid !== peserta.jadwal_ujian_id);

    let initialScore: number | null = null;
    let hasFinishedParent = false;

    if (isRemedialSchedule) {
      let originalPeserta: { nilai_akhir: any; status: string } | null = null;

      if (parentJadwalIds.length > 0) {
        originalPeserta = await prisma.cbtPesertaUjian.findFirst({
          where: {
            tenant_id: tenantId,
            jadwal_ujian_id: { in: parentJadwalIds },
            siswa_id: siswaId,
            status: 'FINISHED',
          },
          orderBy: { waktu_selesai: 'desc' },
          select: { nilai_akhir: true, status: true },
        });
      }

      if (!originalPeserta) {
        const refBankSoalId = sec.parent_bank_soal_id || peserta.JadwalUjian.bank_soal_id;
        if (refBankSoalId) {
          const siblingCandidates = await prisma.cbtPesertaUjian.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: siswaId,
              jadwal_ujian_id: { not: peserta.jadwal_ujian_id },
              status: 'FINISHED',
              JadwalUjian: {
                tenant_id: tenantId,
                bank_soal_id: refBankSoalId,
              },
            },
            orderBy: { waktu_selesai: 'desc' },
            select: {
              nilai_akhir: true,
              status: true,
              JadwalUjian: { select: { setting_keamanan: true, nama_sesi: true } },
            },
          });

          const matchedRegularParent = siblingCandidates.find((c) => {
            const cSec = (c.JadwalUjian?.setting_keamanan as any) || {};
            const cName = String(c.JadwalUjian?.nama_sesi || '').toUpperCase();
            return !cSec.is_remedial && !cName.includes('[REMEDIAL');
          });

          if (matchedRegularParent) {
            originalPeserta = {
              nilai_akhir: matchedRegularParent.nilai_akhir,
              status: matchedRegularParent.status,
            };
          }
        }
      }

      if (originalPeserta && originalPeserta.status === 'FINISHED' && originalPeserta.nilai_akhir !== null) {
        initialScore = Number(originalPeserta.nilai_akhir);
        hasFinishedParent = true;
      }
    }

    const isSusulan = isRemedialSchedule && !hasFinishedParent;
    const isRemedial = isRemedialSchedule && hasFinishedParent;

    let nilaiAkhir = rawScore;
    let remedialAudit: Record<string, any> | null = null;

    if (isSusulan) {
      nilaiAkhir = rawScore;
      remedialAudit = {
        tipe_peserta: 'SUSULAN',
        is_susulan: true,
        is_remedial: false,
        raw_score: rawScore,
        final_decided_score: nilaiAkhir,
        keterangan: 'Peserta Ujian Susulan (berhak atas nilai murni 100% tanpa batasan KKTP)',
      };
    } else if (isRemedial) {
      const policy: 'max_kktp' | 'highest' | 'murni' = sec.remedial_policy || 'max_kktp';
      const kktp = Number(sec.kktp_threshold) || 75;

      if (policy === 'max_kktp') {
        nilaiAkhir = kktp;
      } else if (policy === 'highest') {
        nilaiAkhir = initialScore !== null ? Math.max(initialScore, rawScore) : rawScore;
      } else if (policy === 'murni') {
        nilaiAkhir = rawScore;
      }

      remedialAudit = {
        tipe_peserta: 'REMEDIAL',
        is_susulan: false,
        is_remedial: true,
        policy,
        kktp_threshold: kktp,
        raw_remedial_score: rawScore,
        initial_score: initialScore,
        final_decided_score: nilaiAkhir,
      };
    }

    return { nilaiAkhir, isSusulan, isRemedial, remedialAudit };
  }

  /**
   * Submit Final Ujian & Perhitungan Nilai Otomatis Multi-Tipe Berstandar ANBK/AKM
   */
  static async submitFinal(
    tenantId: string,
    jadwalId: string,
    siswaId: string,
    payload: { jawaban_final: any[]; log_pelanggaran?: any[] }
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

    if (peserta.status === 'FINISHED') {
      return {
        success: true,
        status: 'FINISHED',
        message: 'Ujian sudah diserahkan sebelumnya.',
        nilai_akhir: Number(peserta.nilai_akhir),
        jumlah_benar: peserta.jumlah_benar,
        jumlah_salah: peserta.jumlah_salah,
        total_soal: 0,
        jumlah_terjawab: 0,
      };
    }

    // Ambil aturan penilaian seluruh butir soal di Bank Soal (dengan Redis caching & backward-compat fallback)
    const redis = getRedisConnection();
    let rulesMap: Map<string, CbtScoringRuleItem> | null = null;
    let totalSoal = 0;
    const cacheKeyScore = `cbt:${tenantId}:scoring_keys:${peserta.JadwalUjian.bank_soal_id}`;

    if (redis) {
      const cachedKeys = await redis.get(cacheKeyScore).catch(() => null);
      if (cachedKeys) {
        try {
          const parsed = JSON.parse(cachedKeys);
          if (Array.isArray(parsed.rules)) {
            rulesMap = new Map(
              parsed.rules.map((r: any) => [
                String(r.id),
                {
                  id: String(r.id),
                  nomor_urut: r.nomor_urut,
                  jenis_soal: normalizeJenisSoal(r.jenis_soal),
                  kunci_jawaban: String(r.kunci_jawaban ?? ''),
                  bobot: Number(r.bobot) || 1,
                  opsi_jawaban_json: r.opsi_jawaban_json,
                },
              ])
            );
            totalSoal = Number(parsed.total) || rulesMap.size;
          } else if (parsed.keys && typeof parsed.keys === 'object') {
            rulesMap = new Map(
              Object.entries(parsed.keys).map(([id, k]) => [
                id,
                {
                  id,
                  jenis_soal: 'PG' as const,
                  kunci_jawaban: String(k ?? ''),
                  bobot: 1,
                },
              ])
            );
            totalSoal = Number(parsed.total) || rulesMap.size;
          }
        } catch {}
      }
    }

    if (!rulesMap) {
      const soalList = await prisma.cbtSoal.findMany({
        where: { tenant_id: tenantId, bank_soal_id: peserta.JadwalUjian.bank_soal_id },
        select: {
          id: true,
          nomor_urut: true,
          jenis_soal: true,
          kunci_jawaban: true,
          bobot: true,
          opsi_jawaban_json: true,
        },
        orderBy: { nomor_urut: 'asc' },
      });
      rulesMap = new Map();
      const rulesArr: CbtScoringRuleItem[] = [];
      const objKeys: Record<string, string> = {};
      soalList.forEach((s) => {
        const ruleItem: CbtScoringRuleItem = {
          id: s.id,
          nomor_urut: s.nomor_urut,
          jenis_soal: normalizeJenisSoal(s.jenis_soal),
          kunci_jawaban: s.kunci_jawaban,
          bobot: Number(s.bobot) || 1,
          opsi_jawaban_json: s.opsi_jawaban_json,
        };
        rulesMap!.set(s.id, ruleItem);
        rulesArr.push(ruleItem);
        objKeys[s.id] = s.kunci_jawaban;
      });
      totalSoal = soalList.length;
      if (redis) {
        await redis
          .set(
            cacheKeyScore,
            JSON.stringify({ rules: rulesArr, keys: objKeys, total: totalSoal }),
            'EX',
            86400
          )
          .catch(() => null);
      }
    }

    const evaluation = CbtScoringEngine.evaluateSubmission(
      rulesMap,
      payload.jawaban_final,
      totalSoal || 1
    );

    const jumlahBenar = evaluation.jumlah_benar;
    const jumlahSalah = evaluation.jumlah_salah;
    const enrichedJawabanFinal = evaluation.enrichedAnswers;
    const rawScore = evaluation.raw_score;

    const sec = (peserta.JadwalUjian.setting_keamanan as any) || {};
    const { nilaiAkhir, isSusulan, isRemedial, remedialAudit } =
      await CbtTestEngineService.decideFinalScoreByPolicy(tenantId, peserta, siswaId, rawScore);

    // Pertahankan status DISQUALIFIED jika siswa didiskualifikasi oleh engine anti-curang
    const submitNow = new Date();
    const isDisqualified = peserta.status === 'DISQUALIFIED';
    const finalStatus = isDisqualified ? 'DISQUALIFIED' : 'FINISHED';

    const existingMeta = (peserta.metadata_perangkat as Record<string, any>) || {};
    let timingAudit: Record<string, any> | null = null;
    if (peserta.waktu_mulai) {
      const allowFloating = (peserta.JadwalUjian.setting_keamanan as any)?.floating_duration !== false;
      const durasiMs = (peserta.JadwalUjian.durasi_menit || 60) * 60 * 1000;
      const durationDeadlineMs = new Date(peserta.waktu_mulai).getTime() + durasiMs;
      const scheduleEndMs = new Date(peserta.JadwalUjian.tanggal_selesai).getTime();
      const serverDeadlineMs = allowFloating ? durationDeadlineMs : Math.min(durationDeadlineMs, scheduleEndMs);
      const overtimeSeconds = Math.max(0, Math.floor((submitNow.getTime() - serverDeadlineMs) / 1000));
      timingAudit = {
        waktu_mulai: new Date(peserta.waktu_mulai).toISOString(),
        server_deadline_at: new Date(serverDeadlineMs).toISOString(),
        submitted_at: submitNow.toISOString(),
        overtime_seconds: overtimeSeconds,
        flagged_overtime: overtimeSeconds > 180,
      };
    }

    const gradingSummary = {
      has_essay: evaluation.has_essay,
      essay_total: evaluation.essay_total,
      essay_graded: evaluation.essay_graded,
      pending_essay_count: evaluation.pending_essay_count,
      jumlah_parsial: evaluation.jumlah_parsial,
      bobot_diperoleh: evaluation.bobot_diperoleh,
      bobot_total: evaluation.bobot_total,
    };

    const updatedMeta = {
      ...existingMeta,
      grading_summary: gradingSummary,
      ...(remedialAudit ? { remedial_audit: remedialAudit } : {}),
      ...(timingAudit ? { timing_audit: timingAudit } : {}),
    };

    // Simpan hasil ke PostgreSQL (hanya 1 write query per siswa!)
    await prisma.cbtPesertaUjian.update({
      where: { id: peserta.id },
      data: {
        status: finalStatus,
        status_sinkron: 'SYNCED',
        waktu_selesai: submitNow,
        sisa_waktu_detik: 0,
        jawaban_json: enrichedJawabanFinal,
        jumlah_benar: jumlahBenar,
        jumlah_salah: jumlahSalah,
        nilai_akhir: isDisqualified ? new Prisma.Decimal(0) : new Prisma.Decimal(nilaiAkhir),
        metadata_perangkat: updatedMeta,
        ...(payload.log_pelanggaran ? { log_pelanggaran_json: payload.log_pelanggaran } : {}),
      },
    });

    // Bersihkan sesi Redis
    if (redis) {
      await redis.del(`cbt:${tenantId}:session:${siswaId}`).catch(() => null);
    }

    // Asynchronous Background Transfer ke e-Rapor (Non-blocking)
    // Hanya ditransfer otomatis jika tidak ada soal Uraian/Esai yang masih menunggu koreksi guru!
    if (evaluation.pending_essay_count === 0) {
      setImmediate(() => {
        CbtJadwalService.autoTransferSingleStudentIfEnabled(
          tenantId,
          jadwalId,
          siswaId,
          nilaiAkhir
        ).catch((err: any) => {
          console.warn('[CBT Asynchronous Rapor Transfer Warn]', err?.message);
        });
      });
    }

    const kktpThreshold = Number(sec.kktp_threshold) || 75;
    const showInstant = ((peserta.JadwalUjian.setting_keamanan as any)?.show_result_instant ?? false) || isRemedial || isSusulan;
    const receiptNumber = `ABST-REC-${(siswaId || 'SIS').slice(-4).toUpperCase()}-${submitNow.getTime().toString(36).toUpperCase()}`;
    const submittedAt = submitNow.toISOString();
    const isLulusKktp = (isRemedial || isSusulan) && evaluation.pending_essay_count === 0
      ? nilaiAkhir >= kktpThreshold
      : undefined;

    return {
      success: true,
      message: isSusulan ? 'Ujian susulan berhasil diserahkan.' : 'Ujian berhasil diserahkan.',
      status: 'FINISHED',
      receipt_number: receiptNumber,
      submitted_at: submittedAt,
      total_soal: totalSoal,
      jumlah_terjawab: payload.jawaban_final.filter((j) => Boolean(String(j.jawaban_siswa || '').trim())).length,
      has_essay: evaluation.has_essay,
      pending_essay_count: evaluation.pending_essay_count,
      is_remedial: isRemedial,
      is_susulan: isSusulan,
      tipe_peserta: isSusulan ? 'SUSULAN' : isRemedial ? 'REMEDIAL' : 'REGULER',
      kktp_threshold: (isRemedial || isSusulan) ? kktpThreshold : undefined,
      is_lulus_kktp: isLulusKktp,
      ...(showInstant
        ? {
            nilai_akhir: nilaiAkhir,
            nilai_murni: rawScore,
            remedial_audit: remedialAudit,
            jumlah_benar: jumlahBenar,
            jumlah_parsial: evaluation.jumlah_parsial,
            jumlah_salah: jumlahSalah,
          }
        : {}),
    };
  }
}
