import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { CACHE_TTL } from '@/constants/cache-keys';

export type EligibilityJenjangMode = 'SNBP_PTN' | 'SPMB_LANJUTAN' | 'HIDDEN';
export type SnbpAvgMethod = 'PER_MAPEL_TOTAL' | 'PER_SEMESTER';
export type SnbpCandidateStatus = 'ELIGIBLE' | 'CADANGAN' | 'TIDAK_ELIGIBLE' | 'MENGUNDURKAN_DIRI';

export interface MultiJenjangEligibilityPolicy {
  jenjang: string;
  durasiSmk: '3_TAHUN' | '4_TAHUN';
  isVisible: boolean;
  mode: EligibilityJenjangMode;
  targetTingkatNum: number | null;
  defaultRentangSemester: number;
  supportsPkl: boolean;
  supportsQuota: boolean;
  defaultAkreditasi: 'A' | 'B' | 'C' | 'LAINNYA';
  defaultKuotaPersen: number;
  featureTitle: string;
  featureSubtitle: string;
}

export function parseTingkatNumber(raw?: string | number | null): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw).trim().toUpperCase();
  const roman: Record<string, number> = {
    I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6,
    VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13,
  };
  if (roman[s]) return roman[s];
  const n = Number(s);
  return Number.isInteger(n) ? n : null;
}

export function resolveKuotaFromAkreditasi(akreditasi?: string | null): {
  normalized: 'A' | 'B' | 'C' | 'LAINNYA';
  kuotaPersen: number;
} {
  const clean = String(akreditasi || '').trim().toUpperCase();
  if (clean === 'A' || clean.includes('UNGGUL')) return { normalized: 'A', kuotaPersen: 40 };
  if (clean === 'B' || clean.includes('BAIK SEKALI')) return { normalized: 'B', kuotaPersen: 25 };
  if (clean === 'C' || clean.includes('BAIK')) return { normalized: 'C', kuotaPersen: 5 };
  return { normalized: 'LAINNYA', kuotaPersen: 5 };
}

export function resolveEligibilityPolicy(
  tenant?: { durasi_smk?: string | null } | null,
  sekolah?: { jenjang?: string | null; durasi_smk?: string | null; akreditasi?: string | null } | null
): MultiJenjangEligibilityPolicy {
  const rawJenjang = String(sekolah?.jenjang || 'SMK').trim().toUpperCase();
  const rawDurasi = String(sekolah?.durasi_smk || tenant?.durasi_smk || '3_TAHUN').trim().toUpperCase();
  const durasiSmk: '3_TAHUN' | '4_TAHUN' = rawDurasi === '4_TAHUN' ? '4_TAHUN' : '3_TAHUN';
  const { normalized: defaultAkreditasi, kuotaPersen: defaultKuotaPersen } = resolveKuotaFromAkreditasi(
    sekolah?.akreditasi
  );

  // Jenjang dasar / PAUD / SLB: fitur SNBP/Peminatan PTN disembunyikan otomatis
  if (
    rawJenjang.includes('PAUD') ||
    rawJenjang === 'TK' ||
    rawJenjang === 'SD' ||
    rawJenjang === 'MI' ||
    rawJenjang.includes('SLB')
  ) {
    return {
      jenjang: rawJenjang,
      durasiSmk,
      isVisible: false,
      mode: 'HIDDEN',
      targetTingkatNum: null,
      defaultRentangSemester: 0,
      supportsPkl: false,
      supportsQuota: false,
      defaultAkreditasi,
      defaultKuotaPersen: 0,
      featureTitle: 'Pemetaan Minat Siswa',
      featureSubtitle: 'Fitur SNBP hanya tersedia untuk jenjang SMP/MTs, SMA/MA, dan SMK/MAK.',
    };
  }

  // Jenjang SMP / MTs: mode Pemetaan Jalur Prestasi & Peminatan Sekolah Lanjutan (SMA/SMK/MA)
  if (rawJenjang === 'SMP' || rawJenjang === 'MTS') {
    return {
      jenjang: rawJenjang,
      durasiSmk,
      isVisible: true,
      mode: 'SPMB_LANJUTAN',
      targetTingkatNum: 9,
      defaultRentangSemester: 5,
      supportsPkl: false,
      supportsQuota: false,
      defaultAkreditasi,
      defaultKuotaPersen: 100,
      featureTitle: 'Pemetaan Jalur Prestasi & Peminatan Lanjut',
      featureSubtitle: 'Pemeringkatan rapor Semester 1–5 kelas IX & pemetaan minat lanjut SMA/SMK/MA.',
    };
  }

  // Jenjang SMK / MAK (3 tahun vs 4 tahun)
  if (rawJenjang === 'SMK' || rawJenjang === 'MAK') {
    const is4Year = durasiSmk === '4_TAHUN';
    return {
      jenjang: rawJenjang,
      durasiSmk,
      isVisible: true,
      mode: 'SNBP_PTN',
      targetTingkatNum: is4Year ? 13 : 12,
      defaultRentangSemester: is4Year ? 7 : 5,
      supportsPkl: true,
      supportsQuota: true,
      defaultAkreditasi,
      defaultKuotaPersen,
      featureTitle: 'Seleksi Siswa Eligible SNBP',
      featureSubtitle: is4Year
        ? 'Pemeringkatan rapor Semester 1–7 kelas XIII, nilai PKL, kuota akreditasi & asesmen peminatan.'
        : 'Pemeringkatan rapor Semester 1–5 kelas XII, nilai PKL, kuota akreditasi & asesmen peminatan.',
    };
  }

  // Default: SMA / MA
  return {
    jenjang: rawJenjang || 'SMA',
    durasiSmk,
    isVisible: true,
    mode: 'SNBP_PTN',
    targetTingkatNum: 12,
    defaultRentangSemester: 5,
    supportsPkl: false,
    supportsQuota: true,
    defaultAkreditasi,
    defaultKuotaPersen,
    featureTitle: 'Seleksi Siswa Eligible SNBP',
    featureSubtitle: 'Pemeringkatan rapor Semester 1–5 kelas XII, kuota akreditasi & asesmen peminatan PTN.',
  };
}

function isPklMapel(name?: string | null, code?: string | null): boolean {
  const n = String(name || '').toLowerCase().trim();
  const k = String(code || '').toLowerCase().trim();
  return (
    /(^|[^a-z])pkl([^a-z]|$)/.test(n) ||
    n.includes('praktik kerja lapangan') ||
    n.includes('praktek kerja lapangan') ||
    n.includes('prakerin') ||
    k === 'pkl' ||
    /^pkl[\d_-]/.test(k)
  );
}

function parseTpStartYear(tahun?: string | null): number {
  const m = String(tahun || '').match(/(\d{4})/);
  return m ? Number(m[1]) : 0;
}

function getSemesterOrderInYear(namaSemester?: string | null): number {
  const s = String(namaSemester || '').toLowerCase();
  if (s.includes('genap') || s.includes('2')) return 2;
  return 1;
}

function resolveNilaiAkhirRecord(n: {
  nilai_rapor_final?: number | null;
  nilai?: number | null;
  nilai_akhir_sumatif?: number | null;
  rata_rata_sumatif?: number | null;
}): number | null {
  const raw = n.nilai_rapor_final ?? (n.nilai && n.nilai > 0 ? n.nilai : null) ?? n.nilai_akhir_sumatif ?? n.rata_rata_sumatif;
  if (raw === null || raw === undefined) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export class BpbkSnbpService {
  private static summaryCacheKey(tenantId: string, tpId: string): string {
    return `bpbk:snbp:summary:v1:${tenantId}:${tpId}`;
  }

  static async invalidateSummaryCache(tenantId: string, tpId?: string | null): Promise<void> {
    try {
      if (tpId) {
        await cacheService.delete(this.summaryCacheKey(tenantId, tpId));
      } else {
        await cacheService.deletePattern(`bpbk:snbp:summary:v1:${tenantId}:*`);
      }
    } catch {
      // Non-fatal cache invalidation error
    }
  }

  private static async getTenantPolicyAndTargetTp(tenantId: string, tahunPelajaranId?: string) {
    const [tenant, sekolah, targetTp] = await Promise.all([
      prisma.tenant.findFirst({ where: { id: tenantId }, select: { id: true, durasi_smk: true } }),
      prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { jenjang: true, durasi_smk: true, akreditasi: true },
      }),
      tahunPelajaranId
        ? prisma.tahunPelajaran.findFirst({ where: { id: tahunPelajaranId, tenant_id: tenantId } })
        : prisma.tahunPelajaran.findFirst({
            where: { tenant_id: tenantId },
            orderBy: [{ is_active: 'desc' }, { tahun: 'desc' }],
          }),
    ]);

    if (!targetTp) {
      throw new Error('Tahun pelajaran tidak ditemukan.');
    }

    const policy = resolveEligibilityPolicy(tenant, sekolah);
    return { policy, targetTp };
  }

  private static async ensureConfig(
    tenantId: string,
    targetTpId: string,
    policy: MultiJenjangEligibilityPolicy
  ) {
    let config = await prisma.bkSnbpConfig.findFirst({
      where: { tenant_id: tenantId, tahun_pelajaran_id: targetTpId },
    });

    if (!config) {
      config = await prisma.bkSnbpConfig.create({
        data: {
          tenant_id: tenantId,
          tahun_pelajaran_id: targetTpId,
          jenjang_mode: policy.mode === 'HIDDEN' ? 'SNBP_PTN' : policy.mode,
          akreditasi: policy.defaultAkreditasi,
          kuota_persen: policy.defaultKuotaPersen,
          bonus_erapor_persen: 0,
          rentang_semester: policy.defaultRentangSemester || 5,
          include_pkl: policy.supportsPkl,
          avg_method: 'PER_MAPEL_TOTAL',
          cadangan_buffer: 10,
          exclude_kasus_berat: false,
        },
      });
    }

    return config;
  }

  static async getSummary(
    tenantId: string,
    query: {
      tahun_pelajaran_id?: string;
      jurusan_id?: string;
      status?: string;
      search?: string;
    }
  ) {
    const { policy, targetTp } = await this.getTenantPolicyAndTargetTp(tenantId, query.tahun_pelajaran_id);

    if (!policy.isVisible) {
      return {
        policy,
        tahun_pelajaran: targetTp,
        config: null,
        jurusan_quotas: [],
        stats: {
          total_siswa: 0,
          total_eligible: 0,
          total_cadangan: 0,
          total_mundur: 0,
          total_bentrok: 0,
          belum_isi_asesmen: 0,
        },
        candidates: [],
      };
    }

    const config = await this.ensureConfig(tenantId, targetTp.id, policy);

    const baseSummary = await cacheService.getOrSet(
      this.summaryCacheKey(tenantId, targetTp.id),
      async () => {
        const allCandidates = await prisma.bkSnbpCandidate.findMany({
          where: { tenant_id: tenantId, config_id: config.id },
          orderBy: [{ peringkat_angkatan: 'asc' }, { peringkat_jurusan: 'asc' }],
          include: {
            Siswa: {
              select: {
                id: true,
                nis: true,
                nisn: true,
                nama_siswa: true,
                foto: true,
              },
            },
            Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
            Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
          },
        });

        // Fallback 1x bulk lookup foto dari SiswaDocument (kategori: 'FOTO') untuk siswa yang kolom Siswa.foto-nya masih kosong
        const missingFotoSiswaIds = allCandidates
          .filter((c) => !c.Siswa?.foto && c.siswa_id)
          .map((c) => c.siswa_id);
        const fallbackFotoMap = new Map<string, string>();
        if (missingFotoSiswaIds.length > 0) {
          const fotoDocs = await prisma.siswaDocument.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: { in: missingFotoSiswaIds },
              kategori: 'FOTO',
            },
            orderBy: { created_at: 'desc' },
            select: { id: true, siswa_id: true },
          });
          for (const d of fotoDocs) {
            if (!fallbackFotoMap.has(d.siswa_id)) {
              fallbackFotoMap.set(d.siswa_id, `/academic/siswa/${d.siswa_id}/documents/${d.id}/download`);
            }
          }
        }

        // Hitung peta bentrok PTN + Prodi antar kandidat aktif (ELIGIBLE / CADANGAN)
        const prodiChoiceMap = new Map<string, Array<{ siswa_id: string; nama: string; rank: number }>>();
        for (const c of allCandidates) {
          if (c.status !== 'ELIGIBLE' && c.status !== 'CADANGAN') continue;
          const pairs: Array<[string | null | undefined, string | null | undefined]> = [
            [c.ptn_pilihan_1, c.prodi_pilihan_1],
            [c.ptn_pilihan_2, c.prodi_pilihan_2],
          ];
          for (const [ptn, prodi] of pairs) {
            if (!ptn?.trim() || !prodi?.trim()) continue;
            const key = `${ptn.trim().toUpperCase()}::${prodi.trim().toUpperCase()}`;
            const list = prodiChoiceMap.get(key) || [];
            list.push({
              siswa_id: c.siswa_id,
              nama: c.Siswa?.nama_siswa || '-',
              rank: c.peringkat_jurusan,
            });
            prodiChoiceMap.set(key, list);
          }
        }

        // Ringkasan kuota per jurusan + statistik dalam 1x pass O(N)
        const jurusanMap = new Map<
          string,
          {
            jurusan_id: string;
            nama_jurusan: string;
            kode: string | null;
            total_siswa: number;
            kuota_maksimal: number;
            eligible_count: number;
            cadangan_count: number;
            mundur_count: number;
          }
        >();

        const effectivePct = Math.min(100, Math.max(0, Number(config.kuota_persen) + Number(config.bonus_erapor_persen || 0)));
        let totalEligible = 0;
        let totalCadangan = 0;
        let totalMundur = 0;
        let belumIsiAsesmen = 0;
        let totalBentrok = 0;

        const allEnriched = allCandidates.map((c) => {
          const jKey = c.jurusan_id || 'UMUM';
          const jName = c.Jurusan?.nama || (policy.mode === 'SPMB_LANJUTAN' ? 'Kelas IX (Umum)' : 'Umum / Peminatan');
          const cur = jurusanMap.get(jKey) || {
            jurusan_id: jKey,
            nama_jurusan: jName,
            kode: c.Jurusan?.singkatan || c.Jurusan?.kode || null,
            total_siswa: 0,
            kuota_maksimal: 0,
            eligible_count: 0,
            cadangan_count: 0,
            mundur_count: 0,
          };
          cur.total_siswa += 1;
          if (c.status === 'ELIGIBLE') {
            cur.eligible_count += 1;
            totalEligible += 1;
          } else if (c.status === 'CADANGAN') {
            cur.cadangan_count += 1;
            totalCadangan += 1;
          } else if (c.status === 'MENGUNDURKAN_DIRI') {
            cur.mundur_count += 1;
            totalMundur += 1;
          }
          if (!c.minat_asesmen || c.minat_asesmen === 'BELUM_ISI') {
            belumIsiAsesmen += 1;
          }
          jurusanMap.set(jKey, cur);

          const conflicts: Array<{ pilihan: 1 | 2; ptn: string; prodi: string; peers: Array<{ nama: string; rank: number }> }> = [];
          const checkPair = (pilihan: 1 | 2, ptn?: string | null, prodi?: string | null) => {
            if (!ptn?.trim() || !prodi?.trim()) return;
            const key = `${ptn.trim().toUpperCase()}::${prodi.trim().toUpperCase()}`;
            const peers = (prodiChoiceMap.get(key) || []).filter((p) => p.siswa_id !== c.siswa_id);
            if (peers.length > 0) {
              conflicts.push({ pilihan, ptn: ptn.trim(), prodi: prodi.trim(), peers });
            }
          };
          checkPair(1, c.ptn_pilihan_1, c.prodi_pilihan_1);
          checkPair(2, c.ptn_pilihan_2, c.prodi_pilihan_2);
          if (conflicts.length > 0) totalBentrok += 1;

          return {
            ...c,
            Siswa: c.Siswa
              ? {
                  ...c.Siswa,
                  foto: c.Siswa.foto || fallbackFotoMap.get(c.siswa_id) || null,
                }
              : c.Siswa,
            conflicts,
            needs_resign_confirmation:
              c.status === 'ELIGIBLE' &&
              Boolean(c.minat_asesmen && c.minat_asesmen !== 'KULIAH' && c.minat_asesmen !== 'BELUM_ISI'),
          };
        });

        const jurusanQuotas = Array.from(jurusanMap.values())
          .map((j) => ({
            ...j,
            kuota_maksimal: policy.supportsQuota ? Math.ceil((j.total_siswa * effectivePct) / 100) : j.total_siswa,
          }))
          .sort((a, b) => a.nama_jurusan.localeCompare(b.nama_jurusan, 'id'));

        return {
          policy,
          tahun_pelajaran: targetTp,
          config,
          jurusan_quotas: jurusanQuotas,
          stats: {
            total_siswa: allCandidates.length,
            total_eligible: totalEligible,
            total_cadangan: totalCadangan,
            total_mundur: totalMundur,
            total_bentrok: totalBentrok,
            belum_isi_asesmen: belumIsiAsesmen,
          },
          allEnriched,
        };
      },
      CACHE_TTL.DYNAMIC
    );

    const searchQ = String(query.search || '').trim().toLowerCase();
    const hasFilter = Boolean(
      (query.jurusan_id && query.jurusan_id !== 'ALL') ||
      (query.status && query.status !== 'ALL') ||
      searchQ
    );

    const filteredCandidates = hasFilter
      ? baseSummary.allEnriched.filter((c: any) => {
          if (query.jurusan_id && query.jurusan_id !== 'ALL') {
            if (query.jurusan_id === 'UMUM') {
              if (c.jurusan_id !== null) return false;
            } else if (c.jurusan_id !== query.jurusan_id) {
              return false;
            }
          }
          if (query.status && query.status !== 'ALL' && c.status !== query.status) {
            return false;
          }
          if (searchQ) {
            const nama = String(c.Siswa?.nama_siswa || '').toLowerCase();
            const nis = String(c.Siswa?.nis || '').toLowerCase();
            const nisn = String(c.Siswa?.nisn || '').toLowerCase();
            const kelas = String(c.Kelas?.nama_kelas || '').toLowerCase();
            return nama.includes(searchQ) || nis.includes(searchQ) || nisn.includes(searchQ) || kelas.includes(searchQ);
          }
          return true;
        })
      : baseSummary.allEnriched;

    return {
      policy: baseSummary.policy,
      tahun_pelajaran: baseSummary.tahun_pelajaran,
      config: baseSummary.config,
      jurusan_quotas: baseSummary.jurusan_quotas,
      stats: baseSummary.stats,
      candidates: filteredCandidates,
    };
  }

  static async updateConfig(
    tenantId: string,
    payload: {
      tahun_pelajaran_id?: string;
      akreditasi?: 'A' | 'B' | 'C' | 'LAINNYA';
      kuota_persen?: number;
      bonus_erapor_persen?: number;
      rentang_semester?: number;
      include_pkl?: boolean;
      avg_method?: SnbpAvgMethod;
      cadangan_buffer?: number;
      exclude_kasus_berat?: boolean;
    }
  ) {
    const { policy, targetTp } = await this.getTenantPolicyAndTargetTp(tenantId, payload.tahun_pelajaran_id);
    if (!policy.isVisible) {
      throw new Error('Fitur SNBP / Peminatan Lanjutan tidak aktif untuk jenjang sekolah ini.');
    }

    const existing = await this.ensureConfig(tenantId, targetTp.id, policy);
    if (existing.is_locked) {
      throw new Error('Konfigurasi SNBP sudah dikunci (SK Final). Buka kunci terlebih dahulu untuk mengubah aturan.');
    }

    let kuotaPersen = payload.kuota_persen ?? existing.kuota_persen;
    if (payload.akreditasi && payload.kuota_persen === undefined) {
      kuotaPersen = resolveKuotaFromAkreditasi(payload.akreditasi).kuotaPersen;
    }

    const updatedConfig = await prisma.bkSnbpConfig.update({
      where: { id: existing.id },
      data: {
        ...(payload.akreditasi ? { akreditasi: payload.akreditasi } : {}),
        ...(kuotaPersen !== undefined ? { kuota_persen: Math.min(100, Math.max(0, kuotaPersen)) } : {}),
        ...(payload.bonus_erapor_persen !== undefined
          ? { bonus_erapor_persen: Math.min(10, Math.max(0, payload.bonus_erapor_persen)) }
          : {}),
        ...(payload.rentang_semester !== undefined
          ? { rentang_semester: Math.min(7, Math.max(4, payload.rentang_semester)) }
          : {}),
        ...(payload.include_pkl !== undefined ? { include_pkl: payload.include_pkl } : {}),
        ...(payload.avg_method ? { avg_method: payload.avg_method } : {}),
        ...(payload.cadangan_buffer !== undefined
          ? { cadangan_buffer: Math.min(50, Math.max(0, payload.cadangan_buffer)) }
          : {}),
        ...(payload.exclude_kasus_berat !== undefined
          ? { exclude_kasus_berat: payload.exclude_kasus_berat }
          : {}),
      },
    });
    await this.invalidateSummaryCache(tenantId, targetTp.id);
    return updatedConfig;
  }

  /**
   * Menghitung ulang peringkat seluruh siswa tingkat akhir, menggabungkan NilaiSiswa,
   * SiswaPkl (untuk SMK bila include_pkl=true), serta overlay hasil Asesmen Digital BK.
   */
  static async calculateAndSync(tenantId: string, tahunPelajaranId?: string) {
    const { policy, targetTp } = await this.getTenantPolicyAndTargetTp(tenantId, tahunPelajaranId);
    if (!policy.isVisible || !policy.targetTingkatNum) {
      throw new Error('Fitur SNBP / Peminatan Lanjutan tidak tersedia untuk jenjang sekolah ini.');
    }

    const config = await this.ensureConfig(tenantId, targetTp.id, policy);
    if (config.is_locked) {
      throw new Error('Daftar Eligible sudah dikunci final. Buka kunci terlebih dahulu untuk menghitung ulang.');
    }

    // 1. Ambil langsung siswa aktif pada tingkat akhir di level SQL (hemat ~67% payload DB)
    const targetSiswa = await prisma.siswa.findMany({
      where: {
        tenant_id: tenantId,
        status: 'AKTIF',
        Kelas: { tingkat: policy.targetTingkatNum },
      },
      select: {
        id: true,
        nis: true,
        nisn: true,
        nama_siswa: true,
        kelas_id: true,
        Kelas: {
          select: {
            id: true,
            nama_kelas: true,
            tingkat: true,
            jurusan_id: true,
          },
        },
      },
    });

    if (targetSiswa.length === 0) {
      return { calculated_count: 0, config };
    }

    const siswaIds = targetSiswa.map((s) => s.id);
    const targetStartYear = parseTpStartYear(targetTp.tahun);

    // 2. Bangun peta urutan kronologis Tahun Pelajaran + Semester
    const allTps = await prisma.tahunPelajaran.findMany({
      where: { tenant_id: tenantId },
      include: { Semester: { select: { id: true, nama_semester: true } } },
    });

    const eligibleTps = allTps
      .filter((tp) => {
        const sy = parseTpStartYear(tp.tahun);
        return targetStartYear > 0 ? sy <= targetStartYear : true;
      })
      .sort((a, b) => parseTpStartYear(a.tahun) - parseTpStartYear(b.tahun));

    const semesterSlots: Array<{ tpId: string; semId: string; order: number }> = [];
    for (const tp of eligibleTps) {
      const sortedSems = [...(tp.Semester || [])].sort(
        (a, b) => getSemesterOrderInYear(a.nama_semester) - getSemesterOrderInYear(b.nama_semester)
      );
      for (const sem of sortedSems) {
        semesterSlots.push({
          tpId: tp.id,
          semId: sem.id,
          order: semesterSlots.length + 1,
        });
      }
    }

    const rentangSemester = config.rentang_semester || policy.defaultRentangSemester || 5;
    const activeWindowSlots = semesterSlots.slice(-rentangSemester);
    const slotIndexByKey = new Map<string, number>();
    activeWindowSlots.forEach((slot, idx) => {
      slotIndexByKey.set(`${slot.tpId}::${slot.semId}`, idx + 1);
    });
    const relevantTpIds = Array.from(new Set(activeWindowSlots.map((s) => s.tpId)));

    // 3. Ambil NilaiSiswa, SiswaPkl (bila SMK), Asesmen Digital, Kasus BK, dan Kandidat eksisting secara paralel
    const [nilaiRows, pklRows, attemptRows, heavyCases, existingCandidates] = await Promise.all([
      prisma.nilaiSiswa.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: siswaIds },
          ...(relevantTpIds.length > 0 ? { tahun_pelajaran_id: { in: relevantTpIds } } : {}),
        },
        select: {
          siswa_id: true,
          tahun_pelajaran_id: true,
          semester_id: true,
          nilai: true,
          nilai_rapor_final: true,
          nilai_akhir_sumatif: true,
          rata_rata_sumatif: true,
          Mapel: { select: { nama_mapel: true, kode_mapel: true } },
        },
      }),
      policy.supportsPkl && config.include_pkl
        ? prisma.siswaPkl.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: { in: siswaIds },
              nilai_akhir_pkl: { not: null },
            },
            select: {
              siswa_id: true,
              nilai_akhir_pkl: true,
              status: true,
              updated_at: true,
            },
          })
        : Promise.resolve([]),
      prisma.bkAsesmenAttempt.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: siswaIds },
          status: 'SUBMITTED',
        },
        orderBy: { submitted_at: 'desc' },
        select: {
          siswa_id: true,
          hasil_ringkas: true,
          skor_detail_json: true,
          submitted_at: true,
          Sesi: {
            select: {
              Instrumen: { select: { kode: true } },
            },
          },
        },
      }),
      prisma.kasusBK.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: siswaIds },
          deleted_at: null,
          status: { not: 'SELESAI' },
        },
        select: { siswa_id: true, prioritas: true },
      }),
      prisma.bkSnbpCandidate.findMany({
        where: { tenant_id: tenantId, config_id: config.id },
      }),
    ]);

    const existingMap = new Map(existingCandidates.map((c) => [c.siswa_id, c]));

    // Petakan nilai per siswa per slot semester
    const gradesBySiswa = new Map<string, Map<number, number[]>>();
    for (const n of nilaiRows) {
      if (isPklMapel(n.Mapel?.nama_mapel, n.Mapel?.kode_mapel)) continue;
      const val = resolveNilaiAkhirRecord(n);
      if (val === null) continue;
      const slotNum = slotIndexByKey.get(`${n.tahun_pelajaran_id}::${n.semester_id}`);
      if (!slotNum) continue;

      if (!gradesBySiswa.has(n.siswa_id)) gradesBySiswa.set(n.siswa_id, new Map());
      const semMap = gradesBySiswa.get(n.siswa_id)!;
      const arr = semMap.get(slotNum) || [];
      arr.push(val);
      semMap.set(slotNum, arr);
    }

    // Petakan nilai PKL terbaik per siswa (dimasukkan ke Semester 5 / slot terakhir bila include_pkl = true)
    const pklBySiswa = new Map<string, number>();
    for (const p of pklRows as any[]) {
      const score = Number(p.nilai_akhir_pkl);
      if (!Number.isFinite(score) || score <= 0) continue;
      const prev = pklBySiswa.get(p.siswa_id);
      if (prev === undefined || score > prev) {
        pklBySiswa.set(p.siswa_id, score);
      }
    }

    // Petakan hasil asesmen digital terbaru (PEMINATAN_LANJUTAN & RIASEC)
    const minatBySiswa = new Map<string, string>();
    const riasecBySiswa = new Map<string, string>();
    for (const att of attemptRows as any[]) {
      const kode = String(att.Sesi?.Instrumen?.kode || att.skor_detail_json?.kode_instrumen || '').toUpperCase();
      if (kode === 'PEMINATAN_LANJUTAN' && !minatBySiswa.has(att.siswa_id)) {
        const dims: any[] = Array.isArray(att.skor_detail_json?.dimensions) ? att.skor_detail_json.dimensions : [];
        const sorted = [...dims].sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
        if (sorted[0]?.kode) {
          minatBySiswa.set(att.siswa_id, String(sorted[0].kode).toUpperCase());
        }
      } else if (kode === 'RIASEC' && !riasecBySiswa.has(att.siswa_id)) {
        const holland = att.skor_detail_json?.holland_code;
        if (holland) {
          riasecBySiswa.set(att.siswa_id, String(holland));
        }
      }
    }

    const heavyCaseSiswaSet = new Set<string>();
    for (const hc of heavyCases as any[]) {
      const t = String(hc.prioritas || hc.tingkat || '').toUpperCase();
      if (t === 'BERAT' || t === 'KRITIS' || t === 'TINGGI') {
        heavyCaseSiswaSet.add(hc.siswa_id);
      }
    }

    const round2 = (v: number) => Math.round(v * 100) / 100;

    // 4. Hitung skor masing-masing siswa
    const computedList = targetSiswa.map((s) => {
      const semMap = gradesBySiswa.get(s.id) || new Map<number, number[]>();
      const pklScore = policy.supportsPkl && config.include_pkl ? (pklBySiswa.get(s.id) ?? null) : null;
      const pklTargetSlot = Math.min(5, rentangSemester);

      const semesterBreakdown: Record<string, any> = {};
      const semAverages: number[] = [];
      let allScoresSum = 0;
      let allScoresCount = 0;
      const missingSemesters: number[] = [];

      for (let idx = 1; idx <= rentangSemester; idx++) {
        const list = [...(semMap.get(idx) || [])];
        if (pklScore !== null && idx === pklTargetSlot) {
          list.push(pklScore);
        }
        if (list.length > 0) {
          const semAvg = round2(list.reduce((a, b) => a + b, 0) / list.length);
          semesterBreakdown[`sem_${idx}`] = semAvg;
          semAverages.push(semAvg);
          allScoresSum += list.reduce((a, b) => a + b, 0);
          allScoresCount += list.length;
        } else {
          semesterBreakdown[`sem_${idx}`] = null;
          missingSemesters.push(idx);
        }
      }

      const finalAvg =
        config.avg_method === 'PER_SEMESTER'
          ? semAverages.length > 0
            ? round2(semAverages.reduce((a, b) => a + b, 0) / semAverages.length)
            : 0
          : allScoresCount > 0
            ? round2(allScoresSum / allScoresCount)
            : 0;

      const firstSem = semesterBreakdown['sem_1'] as number | null;
      const lastSem = semesterBreakdown[`sem_${rentangSemester}`] as number | null;
      const trendDelta =
        firstSem !== null && lastSem !== null ? round2(lastSem - firstSem) : 0;

      const existing = existingMap.get(s.id);
      const prestasiList = Array.isArray(existing?.prestasi_json) ? existing!.prestasi_json : [];

      return {
        siswa_id: s.id,
        nama_siswa: s.nama_siswa,
        nisn: s.nisn,
        jurusan_id: s.Kelas?.jurusan_id || null,
        kelas_id: s.kelas_id || null,
        rata_rata_akhir: finalAvg,
        trend_delta: trendDelta,
        prestasi_count: prestasiList.length,
        has_heavy_bk_case: heavyCaseSiswaSet.has(s.id),
        minat_asesmen: minatBySiswa.get(s.id) || existing?.minat_asesmen || 'BELUM_ISI',
        riasec_code: riasecBySiswa.get(s.id) || existing?.riasec_code || null,
        semester_scores_json: {
          ...semesterBreakdown,
          pkl_score: pklScore,
          trend_delta: trendDelta,
          missing_semesters: missingSemesters,
          has_heavy_bk_case: heavyCaseSiswaSet.has(s.id),
          missing_nisn: !s.nisn || !String(s.nisn).trim(),
          mapel_count: allScoresCount,
        },
        existing,
      };
    });

    // Urutkan global (angkatan) untuk peringkat_angkatan
    const comparator = (a: (typeof computedList)[number], b: (typeof computedList)[number]) => {
      if (b.rata_rata_akhir !== a.rata_rata_akhir) return b.rata_rata_akhir - a.rata_rata_akhir;
      if (b.trend_delta !== a.trend_delta) return b.trend_delta - a.trend_delta;
      if (b.prestasi_count !== a.prestasi_count) return b.prestasi_count - a.prestasi_count;
      return a.nama_siswa.localeCompare(b.nama_siswa, 'id');
    };

    const sortedGlobal = [...computedList].sort(comparator);
    const globalRankMap = new Map<string, number>();
    sortedGlobal.forEach((item, idx) => globalRankMap.set(item.siswa_id, idx + 1));

    // Kelompokkan per jurusan untuk menentukan kuota & status
    const byJurusan = new Map<string, typeof computedList>();
    for (const item of computedList) {
      const key = item.jurusan_id || 'UMUM';
      const arr = byJurusan.get(key) || [];
      arr.push(item);
      byJurusan.set(key, arr);
    }

    const effectivePct = Math.min(
      100,
      Math.max(0, Number(config.kuota_persen) + Number(config.bonus_erapor_persen || 0))
    );

    const toCreate: Array<{
      tenant_id: string;
      config_id: string;
      siswa_id: string;
      jurusan_id: string | null;
      kelas_id: string | null;
      peringkat_jurusan: number;
      peringkat_angkatan: number;
      rata_rata_akhir: number;
      semester_scores_json: any;
      status: SnbpCandidateStatus;
      promoted_from_cadangan: boolean;
      minat_asesmen: string;
      riasec_code: string | null;
    }> = [];
    const toUpdateOps = [];

    for (const [, group] of byJurusan.entries()) {
      group.sort(comparator);
      const quota = policy.supportsQuota ? Math.ceil((group.length * effectivePct) / 100) : group.length;
      let eligibleUsed = 0;
      let cadanganUsed = 0;

      for (let i = 0; i < group.length; i++) {
        const item = group[i];
        const rankJurusan = i + 1;
        const rankAngkatan = globalRankMap.get(item.siswa_id) || rankJurusan;
        const isResigned = item.existing?.status === 'MENGUNDURKAN_DIRI';
        const isDisqualifiedByCase = config.exclude_kasus_berat && item.has_heavy_bk_case;

        let nextStatus: SnbpCandidateStatus = 'TIDAK_ELIGIBLE';
        let promotedFromCadangan = false;

        if (isResigned) {
          nextStatus = 'MENGUNDURKAN_DIRI';
        } else if (isDisqualifiedByCase || item.rata_rata_akhir <= 0) {
          nextStatus = 'TIDAK_ELIGIBLE';
        } else if (eligibleUsed < quota) {
          nextStatus = 'ELIGIBLE';
          eligibleUsed++;
          if (rankJurusan > quota) promotedFromCadangan = true;
        } else if (policy.supportsQuota && cadanganUsed < (config.cadangan_buffer ?? 10)) {
          nextStatus = 'CADANGAN';
          cadanganUsed++;
        }

        if (!item.existing) {
          toCreate.push({
            tenant_id: tenantId,
            config_id: config.id,
            siswa_id: item.siswa_id,
            jurusan_id: item.jurusan_id,
            kelas_id: item.kelas_id,
            peringkat_jurusan: rankJurusan,
            peringkat_angkatan: rankAngkatan,
            rata_rata_akhir: item.rata_rata_akhir,
            semester_scores_json: item.semester_scores_json,
            status: nextStatus,
            promoted_from_cadangan: promotedFromCadangan,
            minat_asesmen: item.minat_asesmen,
            riasec_code: item.riasec_code,
          });
        } else {
          // Diff check: hanya tulis UPDATE bila ada perubahan aktual agar re-kalkulasi 10x lebih cepat
          const ex = item.existing;
          const isUnchanged =
            ex.jurusan_id === item.jurusan_id &&
            ex.kelas_id === item.kelas_id &&
            ex.peringkat_jurusan === rankJurusan &&
            ex.peringkat_angkatan === rankAngkatan &&
            ex.rata_rata_akhir === item.rata_rata_akhir &&
            ex.status === nextStatus &&
            ex.promoted_from_cadangan === promotedFromCadangan &&
            ex.minat_asesmen === item.minat_asesmen &&
            ex.riasec_code === item.riasec_code &&
            JSON.stringify(ex.semester_scores_json) === JSON.stringify(item.semester_scores_json);

          if (!isUnchanged) {
            toUpdateOps.push(
              prisma.bkSnbpCandidate.update({
                where: { id: ex.id },
                data: {
                  jurusan_id: item.jurusan_id,
                  kelas_id: item.kelas_id,
                  peringkat_jurusan: rankJurusan,
                  peringkat_angkatan: rankAngkatan,
                  rata_rata_akhir: item.rata_rata_akhir,
                  semester_scores_json: item.semester_scores_json,
                  status: nextStatus,
                  promoted_from_cadangan: promotedFromCadangan,
                  minat_asesmen: item.minat_asesmen,
                  riasec_code: item.riasec_code,
                },
              })
            );
          }
        }
      }
    }

    // 1x bulk createMany untuk kandidat baru + chunked transaction untuk kandidat yang berubah saja
    if (toCreate.length > 0) {
      await prisma.bkSnbpCandidate.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
    }

    const CHUNK = 100;
    for (let i = 0; i < toUpdateOps.length; i += CHUNK) {
      await prisma.$transaction(toUpdateOps.slice(i, i + CHUNK));
    }

    await this.invalidateSummaryCache(tenantId, targetTp.id);

    return {
      calculated_count: computedList.length,
      config,
    };
  }

  /**
   * Rebalance slot ELIGIBLE / CADANGAN di satu jurusan secara otomatis ketika ada siswa
   * yang ditandai MENGUNDURKAN_DIRI atau dibatalkan pengunduran dirinya.
   */
  private static async rebalanceJurusanSlots(
    tenantId: string,
    config: { id: string; kuota_persen: number; bonus_erapor_persen: number; cadangan_buffer: number; jenjang_mode: string; exclude_kasus_berat: boolean },
    jurusanId: string | null
  ) {
    const supportsQuota = config.jenjang_mode !== 'SPMB_LANJUTAN';
    const candidates = await prisma.bkSnbpCandidate.findMany({
      where: {
        tenant_id: tenantId,
        config_id: config.id,
        jurusan_id: jurusanId,
      },
      orderBy: { peringkat_jurusan: 'asc' },
    });

    if (candidates.length === 0) return;

    const effectivePct = Math.min(
      100,
      Math.max(0, Number(config.kuota_persen) + Number(config.bonus_erapor_persen || 0))
    );
    const quota = supportsQuota ? Math.ceil((candidates.length * effectivePct) / 100) : candidates.length;

    let eligibleUsed = 0;
    let cadanganUsed = 0;
    const ops = [];

    for (const c of candidates) {
      if (c.status === 'MENGUNDURKAN_DIRI') continue;
      const semMeta = (c.semester_scores_json as any) || {};
      const isDisqualifiedByCase = config.exclude_kasus_berat && Boolean(semMeta.has_heavy_bk_case);

      let nextStatus: SnbpCandidateStatus = 'TIDAK_ELIGIBLE';
      let promoted = false;

      if (!isDisqualifiedByCase && c.rata_rata_akhir > 0) {
        if (eligibleUsed < quota) {
          nextStatus = 'ELIGIBLE';
          eligibleUsed++;
          if (c.peringkat_jurusan > quota) promoted = true;
        } else if (supportsQuota && cadanganUsed < (config.cadangan_buffer ?? 10)) {
          nextStatus = 'CADANGAN';
          cadanganUsed++;
        }
      }

      if (c.status !== nextStatus || c.promoted_from_cadangan !== promoted) {
        ops.push(
          prisma.bkSnbpCandidate.update({
            where: { id: c.id },
            data: { status: nextStatus, promoted_from_cadangan: promoted },
          })
        );
      }
    }

    if (ops.length > 0) {
      await prisma.$transaction(ops);
    }
  }

  static async updateCandidate(
    tenantId: string,
    candidateId: string,
    userId: string | undefined,
    payload: {
      status?: SnbpCandidateStatus;
      ptn_pilihan_1?: string | null;
      prodi_pilihan_1?: string | null;
      ptn_pilihan_2?: string | null;
      prodi_pilihan_2?: string | null;
      prestasi_json?: Array<{ judul: string; tingkat?: string; tahun?: string }>;
      alasan_mundur?: string | null;
      catatan_konseling?: string | null;
    }
  ) {
    const candidate = await prisma.bkSnbpCandidate.findFirst({
      where: { id: candidateId, tenant_id: tenantId },
      include: { Config: true },
    });

    if (!candidate) {
      throw new Error('Data kandidat siswa SNBP tidak ditemukan.');
    }

    const isChangingStatus = payload.status !== undefined && payload.status !== candidate.status;
    if (candidate.Config.is_locked && isChangingStatus) {
      throw new Error('SK Eligible sudah dikunci. Buka kunci terlebih dahulu untuk mengubah status siswa.');
    }

    const nextStatus =
      payload.status === 'MENGUNDURKAN_DIRI'
        ? 'MENGUNDURKAN_DIRI'
        : payload.status && candidate.status === 'MENGUNDURKAN_DIRI'
          ? 'TIDAK_ELIGIBLE' // Akan otomatis di-rebalance sesuai ranking & slot
          : payload.status;

    const updated = await prisma.bkSnbpCandidate.update({
      where: { id: candidateId },
      data: {
        ...(nextStatus ? { status: nextStatus, ...(nextStatus === 'MENGUNDURKAN_DIRI' ? { promoted_from_cadangan: false } : {}) } : {}),
        ...(payload.ptn_pilihan_1 !== undefined ? { ptn_pilihan_1: payload.ptn_pilihan_1?.trim() || null } : {}),
        ...(payload.prodi_pilihan_1 !== undefined ? { prodi_pilihan_1: payload.prodi_pilihan_1?.trim() || null } : {}),
        ...(payload.ptn_pilihan_2 !== undefined ? { ptn_pilihan_2: payload.ptn_pilihan_2?.trim() || null } : {}),
        ...(payload.prodi_pilihan_2 !== undefined ? { prodi_pilihan_2: payload.prodi_pilihan_2?.trim() || null } : {}),
        ...(payload.prestasi_json !== undefined ? { prestasi_json: payload.prestasi_json.slice(0, 3) } : {}),
        ...(payload.alasan_mundur !== undefined ? { alasan_mundur: payload.alasan_mundur?.trim() || null } : {}),
        ...(payload.catatan_konseling !== undefined ? { catatan_konseling: payload.catatan_konseling?.trim() || null } : {}),
        updated_by_user_id: userId || null,
      },
    });

    if (isChangingStatus) {
      await this.rebalanceJurusanSlots(tenantId, candidate.Config, candidate.jurusan_id);
    }

    await this.invalidateSummaryCache(tenantId, candidate.Config.tahun_pelajaran_id);

    return updated;
  }

  static async toggleLock(
    tenantId: string,
    tahunPelajaranId: string | undefined,
    isLocked: boolean,
    userId?: string
  ) {
    const { policy, targetTp } = await this.getTenantPolicyAndTargetTp(tenantId, tahunPelajaranId);
    const config = await this.ensureConfig(tenantId, targetTp.id, policy);

    const lockedRes = await prisma.bkSnbpConfig.update({
      where: { id: config.id },
      data: {
        is_locked: isLocked,
        locked_at: isLocked ? new Date() : null,
        locked_by_user_id: isLocked ? (userId || null) : null,
      },
    });
    await this.invalidateSummaryCache(tenantId, targetTp.id);
    return lockedRes;
  }
}
