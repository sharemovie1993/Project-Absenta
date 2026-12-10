import { prisma } from '../../../utils/prisma';
import { cacheService } from '../../../utils/cache.service';
import { cacheInvalidationService } from '../../../utils/cache-invalidation.service';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import { CACHE_KEYS, CACHE_TTL } from '../../../constants/cache-keys';
import { nilaiMatrixService } from './sub/nilai-matrix.service';
import {
  evaluateSertifikatPklEligibility,
  selectBestPklRecord,
  type HubinAssessmentMode,
} from '../../hubin/utils/sertifikat-pkl-eligibility';

export interface ParentRaporPublishConfig {
  is_published: boolean;
  published_at: string | null;
  published_by_id: string | null;
  published_by_name: string | null;
  held_student_ids: string[];
  hold_reasons: Record<string, string>;
  allow_pdf_download: boolean;
}

const DEFAULT_PARENT_RAPOR_PUBLISH_CONFIG: ParentRaporPublishConfig = {
  is_published: false,
  published_at: null,
  published_by_id: null,
  published_by_name: null,
  held_student_ids: [],
  hold_reasons: {},
  allow_pdf_download: true,
};

export class RaporService {
  private static normalizeNip(nip?: string | null): string {
    if (!nip) return '';
    const stripped = String(nip)
      .trim()
      .replace(/^(?:(?:nip|nuptk)\.?\s*:?\s*)+/i, '')
      .trim();
    if (!stripped || stripped === '-' || stripped.toLowerCase() === 'null' || stripped.toLowerCase() === 'undefined') {
      return '';
    }
    const digits = stripped.replace(/\D/g, '');
    return digits || '';
  }

  static async upsertRapor(
    tenantId: string,
    data: {
      siswa_id: string;
      kelas_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      sakit?: number;
      izin?: number;
      alpa?: number;
      catatan_wali?: string | null;
      keputusan_transisi?: string | null;
      catatan_kokurikuler?: string | null;
    },
    userId?: string
  ) {
    const result = await prisma.raporSiswa.upsert({
      where: {
        siswa_id_tahun_pelajaran_id_semester_id: {
          siswa_id: data.siswa_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
        },
      },
      update: {
        sakit: data.sakit,
        izin: data.izin,
        alpa: data.alpa,
        catatan_wali: data.catatan_wali,
        keputusan_transisi: data.keputusan_transisi,
      },
      create: {
        tenant_id: tenantId,
        siswa_id: data.siswa_id,
        kelas_id: data.kelas_id,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
        sakit: data.sakit || 0,
        izin: data.izin || 0,
        alpa: data.alpa || 0,
        catatan_wali: data.catatan_wali,
        keputusan_transisi: data.keputusan_transisi,
      },
    });

    if (data.catatan_kokurikuler !== undefined) {
      await this.updateConfig(
        tenantId,
        `RAPOR_KOKURIKULER_${data.tahun_pelajaran_id}_${data.semester_id}_${data.siswa_id}`,
        data.catatan_kokurikuler || ''
      );
    }

    // Invalidate leger cache for this class before refetch
    await cacheInvalidationService.invalidateRaporCache(tenantId);

    try {
      const siswa = await prisma.siswa.findUnique({ where: { id: data.siswa_id }, select: { nama_siswa: true, nis: true } });
      activityLogService.logEvent({
        event_type: 'ACADEMIC_RAPOR_CATATAN_SAVED',
        tenant_id: tenantId,
        user_id: userId ?? null,
        entity: 'RaporSiswa',
        entity_id: result.id,
        metadata: {
          siswa_id: data.siswa_id,
          nama_siswa: siswa?.nama_siswa,
          nis: siswa?.nis,
          kelas_id: data.kelas_id,
          sakit: data.sakit ?? 0,
          izin: data.izin ?? 0,
          alpa: data.alpa ?? 0,
          keputusan: data.keputusan_transisi ?? null,
        },
      });
    } catch (logErr) {
      console.error('[upsertRapor] Failed to log activity:', logErr);
    }

    return result;
  }

  /**
   * Resolusi 2-pass Struktur Kurikulum untuk satu rombel (jurusan spesifik menang atas global,
   * dan status is_active=false tidak pernah bocor dari baris duplikat atau baris global).
   */
  private static resolveStrukturForRombel(strukturList: any[], kelasJurusanId?: string | null) {
    const byMapelId = new Map<string, any[]>();
    strukturList.forEach((sk) => {
      if (!sk?.mapel_id || !sk?.Mapel) return;
      const arr = byMapelId.get(sk.mapel_id) || [];
      arr.push(sk);
      byMapelId.set(sk.mapel_id, arr);
    });

    const deactivatedMapelIds = new Set<string>();
    const deactivatedNormNames = new Set<string>();
    const activeJurusanNormNames = new Set<string>();
    const candidateRows: Array<{ sk: any; normKey: string; isJurusanSpecific: boolean }> = [];

    // Pass 1: Tentukan baris otoritatif per mapel_id dan kumpulkan mapel yang dinonaktifkan
    byMapelId.forEach((rows, mapelId) => {
      const jurusanRows = kelasJurusanId
        ? rows.filter((r) => r.jurusan_id === kelasJurusanId)
        : [];
      const chosen = jurusanRows.length > 0 ? jurusanRows : rows.filter((r) => !r.jurusan_id);
      if (chosen.length === 0) return;

      const normKey = (chosen[0].Mapel?.nama_mapel || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
      const isDeactivated = chosen.some((r) => r.is_active === false);

      if (isDeactivated) {
        deactivatedMapelIds.add(mapelId);
        if (normKey) deactivatedNormNames.add(normKey);
        return;
      }

      if (normKey && jurusanRows.length > 0) {
        activeJurusanNormNames.add(normKey);
      }
      const sortedChosen = [...chosen].sort((a, b) => (a.urutan ?? 999) - (b.urutan ?? 999));
      candidateRows.push({
        sk: sortedChosen[0],
        normKey,
        isJurusanSpecific: jurusanRows.length > 0,
      });
    });

    // Baris spesifik jurusan yang eksplisit aktif tidak diblokir oleh normKey global nonaktif
    activeJurusanNormNames.forEach((nk) => deactivatedNormNames.delete(nk));

    // Pass 2: Susun activeRows terurut sesuai urutan rapor
    const activeRows = candidateRows
      .filter(({ sk, normKey, isJurusanSpecific }) => {
        if (deactivatedMapelIds.has(sk.mapel_id)) return false;
        if (!isJurusanSpecific && normKey && deactivatedNormNames.has(normKey)) return false;
        return true;
      })
      .map((item) => item.sk)
      .sort((a, b) => (a.urutan ?? 999) - (b.urutan ?? 999));

    return { activeRows, deactivatedMapelIds, deactivatedNormNames };
  }

  static async getRaporDetail(
    tenantId: string,
    filter: {
      siswa_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
    }
  ) {
    // 1. Ambil data siswa & kelas aktif saat ini
    const siswa = await prisma.siswa.findFirst({
      where: { id: filter.siswa_id, tenant_id: tenantId },
      include: {
        Kelas: { include: { Jurusan: { include: { ProgramKeahlian: true } } } },
      },
    });

    if (!siswa) {
      throw new Error('Siswa tidak ditemukan');
    }

    // 2. Ambil snapshot SiswaAkademik (SSOT), catatan rapor, kehadiran & kokurikuler rapor, pengaturan rapor, serta data semester & TP
    const [saSnapshot, saAwal, raporSummary, kokurikulerCfg, raporSettings, semRecord, tpRecord] = await Promise.all([
      prisma.siswaAkademik.findFirst({
        where: {
          siswa_id: filter.siswa_id,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
          semester_id: filter.semester_id,
        },
        include: {
          kelas: { include: { Jurusan: { include: { ProgramKeahlian: true } } } },
        },
      }),
      prisma.siswaAkademik.findFirst({
        where: {
          siswa_id: filter.siswa_id,
        },
        include: {
          kelas: { select: { nama_kelas: true } },
        },
        orderBy: {
          created_at: 'asc',
        },
      }),
      prisma.raporSiswa.findFirst({
        where: {
          tenant_id: tenantId,
          siswa_id: filter.siswa_id,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
          semester_id: filter.semester_id,
        },
      }),
      prisma.config.findFirst({
        where: {
          tenant_id: tenantId,
          key: `RAPOR_KOKURIKULER_${filter.tahun_pelajaran_id}_${filter.semester_id}_${filter.siswa_id}`,
        },
      }),
      this.getSettings(tenantId, {
        tahun_pelajaran_id: filter.tahun_pelajaran_id,
        semester_id: filter.semester_id,
      }),
      prisma.semester.findFirst({
        where: { id: filter.semester_id, tenant_id: tenantId },
      }),
      prisma.tahunPelajaran.findFirst({
        where: { id: filter.tahun_pelajaran_id, tenant_id: tenantId },
      }),
    ]);

    // Resolusi Kelas Historis: Prioritaskan snapshot SiswaAkademik periode ini (SSOT)
    let effectiveKelas: any = (saSnapshot as any)?.kelas || null;
    if (!effectiveKelas && raporSummary?.kelas_id) {
      const histKelas = await prisma.kelas.findFirst({
        where: { id: raporSummary.kelas_id, tenant_id: tenantId },
        include: { Jurusan: { include: { ProgramKeahlian: true } } },
      });
      if (histKelas) effectiveKelas = histKelas;
    }
    if (!effectiveKelas) {
      effectiveKelas = siswa.Kelas;
    }
    if (!effectiveKelas) {
      throw new Error('Data rombongan belajar siswa tidak ditemukan untuk semester ini');
    }

    // 3. Ambil Struktur Kurikulum untuk tingkat & jurusan siswa
    const kelasJurusanId = effectiveKelas.jurusan_id;
    const kelasTingkat = effectiveKelas.tingkat;

    let strukturList = await prisma.strukturKurikulum.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: filter.tahun_pelajaran_id,
        tingkat: kelasTingkat,
        ...(kelasJurusanId
          ? {
              OR: [
                { jurusan_id: null },
                { jurusan_id: kelasJurusanId },
              ],
            }
          : {
              jurusan_id: null,
            }),
      },
      include: {
        Mapel: true,
      },
      orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
    });

    // Fallback Struktur Kurikulum: jika di TP ini belum di-generate, periksa apakah ada di TP lain untuk tingkat & jurusan ini
    if (strukturList.length === 0 && kelasTingkat) {
      strukturList = await prisma.strukturKurikulum.findMany({
        where: {
          tenant_id: tenantId,
          tingkat: kelasTingkat,
          ...(kelasJurusanId
            ? {
                OR: [
                  { jurusan_id: null },
                  { jurusan_id: kelasJurusanId },
                ],
              }
            : {
                jurusan_id: null,
              }),
        },
        include: {
          Mapel: true,
        },
        orderBy: [{ TahunPelajaran: { tahun: 'desc' } }, { urutan: 'asc' }],
        distinct: ['mapel_id'],
      });
    }

    // 4. Ambil seluruh nilai siswa semester ini
    const listNilai = await prisma.nilaiSiswa.findMany({
      where: {
        tenant_id: tenantId,
        siswa_id: filter.siswa_id,
        tahun_pelajaran_id: filter.tahun_pelajaran_id,
        semester_id: filter.semester_id,
      },
      include: {
        Mapel: true,
        JenisNilai: true,
      },
    });

    // 5. Ambil KKM/KKTP mapel untuk tingkat ini
    const listKkm = await prisma.kkmp.findMany({
      where: {
        tenant_id: tenantId,
        tingkat: effectiveKelas.tingkat,
      },
    });

    const kkmMap = new Map<string, number>();
    listKkm.forEach((k) => kkmMap.set(k.mapel_id, k.kkm_nilai));

    // 6. Inisialisasi daftar mapel: STRUKTUR KURIKULUM SEBAGAI SINGLE SOURCE OF TRUTH
    const mapelGrades: Record<string, {
      mapel_id: string;
      mapel_name: string;
      mapel_code: string;
      kelompok_mapel: string;
      kkm: number;
      nilai_components: Array<{ jenis: string; nilai: number; bobot: number }>;
      nilai_akhir: number;
      predikat: string;
      catatan_kompetensi?: string;
      capaian_kompetensi?: string;
      urutan?: number;
      sumatif_1?: number | null;
      sumatif_2?: number | null;
      sumatif_3?: number | null;
      sumatif_4?: number | null;
      rata_rata_sumatif?: number | null;
      nilai_akhir_sumatif?: number | null;
    }> = {};

    // Map nama mapel ternormalisasi -> primary mapel_id untuk mencegah duplikasi jika ada duplikat di DB
    const normNameToPrimaryId = new Map<string, string>();
    const altIdToPrimaryId = new Map<string, string>();

    const registerOrGetMapel = (mId: string, mName: string, mCode: string, grp: string, kkm: number, urutan = 999): string => {
      const normKey = (mName || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
      if (!normKey) return mId;

      if (normNameToPrimaryId.has(normKey)) {
        const primaryId = normNameToPrimaryId.get(normKey)!;
        altIdToPrimaryId.set(mId, primaryId);
        if (mapelGrades[primaryId]) {
          if (grp && grp.toLowerCase() !== 'mata pelajaran umum' && grp.toLowerCase() !== 'umum' && mapelGrades[primaryId].kelompok_mapel.toLowerCase().includes('umum')) {
            mapelGrades[primaryId].kelompok_mapel = grp;
          }
          if (urutan < (mapelGrades[primaryId].urutan ?? 999)) {
            mapelGrades[primaryId].urutan = urutan;
          }
        }
        return primaryId;
      }

      normNameToPrimaryId.set(normKey, mId);
      altIdToPrimaryId.set(mId, mId);
      mapelGrades[mId] = {
        mapel_id: mId,
        mapel_name: mName,
        mapel_code: mCode,
        kelompok_mapel: grp,
        kkm: kkm || 75,
        nilai_components: [],
        nilai_akhir: 0,
        predikat: '-',
        catatan_kompetensi: '',
        capaian_kompetensi: '',
        urutan,
        sumatif_1: null,
        sumatif_2: null,
        sumatif_3: null,
        sumatif_4: null,
        rata_rata_sumatif: null,
        nilai_akhir_sumatif: null,
      };
      return mId;
    };

    // Helper: Praktik Kerja Lapangan (PKL) memiliki lembar Rapor PKL terpisah,
    // sehingga tidak disajikan di lembar nilai Rapor Semester (CK1/Sumatif).
    const isPklMapel = (name?: string | null, code?: string | null): boolean => {
      const n = (name || '').toLowerCase().trim();
      const k = (code || '').toLowerCase().trim();
      return (
        /(^|[^a-z])pkl([^a-z]|$)/.test(n) ||
        n.includes('praktik kerja lapangan') ||
        n.includes('praktek kerja lapangan') ||
        n.includes('praktik kerja industri') ||
        n.includes('prakerin') ||
        k === 'pkl' ||
        /^pkl[\d_-]/.test(k)
      );
    };

    // 6a. Muat SELURUH mapel MURNI dari Struktur Kurikulum resmi rombel ini (2-pass: is_active=false tidak pernah bocor)
    const {
      activeRows: activeStrukturRows,
      deactivatedMapelIds,
      deactivatedNormNames,
    } = this.resolveStrukturForRombel(strukturList, kelasJurusanId);

    activeStrukturRows.forEach((sk) => {
      if (sk.Mapel && isPklMapel(sk.Mapel.nama_mapel, sk.Mapel.kode_mapel)) {
        return;
      }
      if (sk.Mapel) {
        const grp = sk.kelompok || sk.Mapel.kelompok_mapel || 'Mata Pelajaran Umum';
        registerOrGetMapel(
          sk.mapel_id,
          sk.Mapel.nama_mapel,
          sk.Mapel.kode_mapel || 'N/A',
          grp,
          kkmMap.get(sk.mapel_id) || 75,
          (sk as any).urutan ?? (sk.Mapel as any)?.urutan ?? 999
        );
      }
    });

    // 6a-2. Rescue mapel yang SUDAH memiliki nilai riil di NilaiSiswa tetapi tidak ada di StrukturKurikulum jurusan ini
    // (contoh: PKK yang terikat ke jurusan lain akibat bug distinct, namun tidak dinonaktifkan eksplisit)
    const missingGradedMapelIds = Array.from(
      new Set(
        listNilai
          .filter((n) => {
            if (!n.Mapel) return false;
            if (isPklMapel(n.Mapel.nama_mapel, n.Mapel.kode_mapel)) return false;
            const normKey = (n.Mapel.nama_mapel || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
            if (deactivatedMapelIds.has(n.mapel_id) || (normKey && deactivatedNormNames.has(normKey))) {
              return false;
            }
            const existingPrimaryId = altIdToPrimaryId.get(n.mapel_id) || normNameToPrimaryId.get(normKey);
            return !existingPrimaryId;
          })
          .map((n) => n.mapel_id)
      )
    );

    const siblingMetaMap = new Map<string, { kelompok?: string | null; urutan?: number | null }>();
    if (missingGradedMapelIds.length > 0 && kelasTingkat) {
      const siblingStrukturs = await prisma.strukturKurikulum.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
          tingkat: kelasTingkat,
          mapel_id: { in: missingGradedMapelIds },
          is_active: true,
        },
        orderBy: { urutan: 'asc' },
      });
      siblingStrukturs.forEach((s) => {
        if (!siblingMetaMap.has(s.mapel_id)) {
          siblingMetaMap.set(s.mapel_id, { kelompok: s.kelompok, urutan: s.urutan });
        }
      });
    }

    // 6b. Tautkan nilai siswa (listNilai) ke mapel resmi di Struktur Kurikulum (atau rescue mapel bernilai yang valid)
    listNilai.forEach((n) => {
      if (n.Mapel && isPklMapel(n.Mapel.nama_mapel, n.Mapel.kode_mapel)) {
        return;
      }
      const normKey = (n.Mapel?.nama_mapel || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
      if (deactivatedMapelIds.has(n.mapel_id) || (normKey && deactivatedNormNames.has(normKey))) {
        return;
      }

      let primaryId = altIdToPrimaryId.get(n.mapel_id) || normNameToPrimaryId.get(normKey);

      if ((!primaryId || !mapelGrades[primaryId]) && n.Mapel) {
        const siblingMeta = siblingMetaMap.get(n.mapel_id);
        const masterGrp = (n.Mapel.kelompok_mapel || '').trim();
        // Jika master Mapel masih bertanda generik 'UMUM' dan belum ada baris StrukturKurikulum,
        // biarkan kelompok kosong ('') agar SSOT resolveRaporKelompok dapat mengklasifikasikan PKK/PKL/KK/MPP secara akurat.
        const isGenericMasterUmum = !masterGrp || masterGrp.toUpperCase() === 'UMUM';
        const resolvedGrp = siblingMeta?.kelompok || (isGenericMasterUmum ? '' : masterGrp);
        primaryId = registerOrGetMapel(
          n.mapel_id,
          n.Mapel.nama_mapel,
          n.Mapel.kode_mapel || 'N/A',
          resolvedGrp,
          kkmMap.get(n.mapel_id) || 75,
          siblingMeta?.urutan ?? 999
        );
      }

      if (primaryId && mapelGrades[primaryId]) {
        mapelGrades[primaryId].nilai_components.push({
          jenis: n.JenisNilai?.nama || 'Sumatif',
          nilai: n.nilai_rapor_final ?? n.nilai,
          bobot: n.JenisNilai?.bobot || 1,
        });
        const note = n.capaian_kompetensi || n.catatan_deskripsi;
        if (note) {
          mapelGrades[primaryId].catatan_kompetensi = note;
          (mapelGrades[primaryId] as any).capaian_kompetensi = note;
        }
        if (n.sumatif_1 !== null && n.sumatif_1 !== undefined) mapelGrades[primaryId].sumatif_1 = n.sumatif_1;
        if (n.sumatif_2 !== null && n.sumatif_2 !== undefined) mapelGrades[primaryId].sumatif_2 = n.sumatif_2;
        if (n.sumatif_3 !== null && n.sumatif_3 !== undefined) mapelGrades[primaryId].sumatif_3 = n.sumatif_3;
        if (n.sumatif_4 !== null && n.sumatif_4 !== undefined) mapelGrades[primaryId].sumatif_4 = n.sumatif_4;
        if (n.rata_rata_sumatif !== null && n.rata_rata_sumatif !== undefined) mapelGrades[primaryId].rata_rata_sumatif = n.rata_rata_sumatif;
        if (n.nilai_akhir_sumatif !== null && n.nilai_akhir_sumatif !== undefined) mapelGrades[primaryId].nilai_akhir_sumatif = n.nilai_akhir_sumatif;
      }
    });

    // Hitung Nilai Akhir & Predikat
    Object.keys(mapelGrades).forEach((mapelId) => {
      const g = mapelGrades[mapelId];
      if (g.nilai_components.length > 0) {
        let totalWeightedScore = 0;
        let totalBobot = 0;

        g.nilai_components.forEach((c) => {
          totalWeightedScore += c.nilai * c.bobot;
          totalBobot += c.bobot;
        });

        g.nilai_akhir = totalBobot > 0 ? Math.round(totalWeightedScore / totalBobot) : 0;

        const kkm = g.kkm;
        const interval = (100 - kkm) / 3;

        if (g.nilai_akhir >= 100 - interval) {
          g.predikat = 'A';
        } else if (g.nilai_akhir >= 100 - 2 * interval) {
          g.predikat = 'B';
        } else if (g.nilai_akhir >= kkm) {
          g.predikat = 'C';
        } else {
          g.predikat = 'D';
        }
      } else {
        g.nilai_akhir = 0;
        g.predikat = '-';
      }
    });

    // Calculate 1-semester daily attendance reference from SesiAbsensi
    let referensiAbsensiHarian = { sakit: 0, izin: 0, alpa: 0 };
    const dailyLogs = await prisma.absenSiswa.groupBy({
      by: ['status'],
      where: {
        tenant_id: tenantId,
        siswa_id: filter.siswa_id,
        SesiAbsensi: {
          semester_id: filter.semester_id,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
        },
      },
      _count: { id: true },
    });
    dailyLogs.forEach((item) => {
      const count = typeof item._count === 'number' ? item._count : (item._count?.id || 0);
      const st = (item.status || '').toUpperCase();
      if (st === 'SAKIT' || st === 'S') referensiAbsensiHarian.sakit += count;
      else if (st === 'IZIN' || st === 'I') referensiAbsensiHarian.izin += count;
      else if (st === 'ALPA' || st === 'A') referensiAbsensiHarian.alpa += count;
    });

    // 7. Resolusi Nama & NIP Wali Kelas Murni dari OrganizationalAssignment (Terisolasi ketat per Tahun Pelajaran & Kelas, mendukung lintas TP aktif/arsip)
    let walasNama = '';
    let walasNip = '';

    if (effectiveKelas?.id && filter.tahun_pelajaran_id) {
      const waliAssignment = await prisma.organizationalAssignment.findFirst({
        where: {
          tenant_id: tenantId,
          kelas_id: effectiveKelas.id,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
          Position: { OR: [{ code: 'WALIKELAS' }, { name: { contains: 'Wali', mode: 'insensitive' } }] },
        },
        orderBy: [{ is_active: 'desc' }, { updated_at: 'desc' }],
        include: {
          User: {
            include: {
              Guru: true,
            },
          },
        },
      });

      if (waliAssignment?.User?.Guru) {
        walasNama = waliAssignment.User.Guru.nama_guru || '';
        walasNip = RaporService.normalizeNip(waliAssignment.User.Guru.nip);
      } else if (waliAssignment?.User?.full_name) {
        walasNama = waliAssignment.User.full_name;
        walasNip = '';
      }
    }

    // 8. Resolusi Nilai Ekstrakurikuler Siswa
    const listNilaiEskul = await prisma.nilaiEskul.findMany({
      where: {
        tenant_id: tenantId,
        siswa_id: filter.siswa_id,
        tahun_pelajaran_id: filter.tahun_pelajaran_id,
        semester_id: filter.semester_id,
      },
      include: {
        JenisKegiatanMaster: {
          select: { nama: true },
        },
      },
      orderBy: {
        JenisKegiatanMaster: { nama: 'asc' },
      },
    });

    let studentEkskuls: Array<{ nama_ekskul: string; predikat: string; keterangan: string }> = [];

    const formatEkskulKeterangan = (nama: string, predikat?: string | null, rawDesc?: string | null): string => {
      const cleanPred = String(predikat || '').trim();
      const desc = String(rawDesc || '').trim();
      if (desc && desc !== '-') {
        if (cleanPred && cleanPred !== '-' && !/\bpredikat\b/i.test(desc)) {
          const base = desc.replace(/\.+$/, '').trim();
          return `${base}, dan memperoleh prestasi dengan predikat ${cleanPred}.`;
        }
        return desc;
      }
      if (cleanPred && cleanPred !== '-') {
        return `Melaksanakan kegiatan ekstrakurikuler ${nama} dengan baik, dan memperoleh prestasi dengan predikat ${cleanPred}.`;
      }
      return nama ? `Melaksanakan kegiatan ekstrakurikuler ${nama} dengan baik.` : '-';
    };

    if (listNilaiEskul.length > 0) {
      studentEkskuls = listNilaiEskul.map((e) => {
        const nama = e.JenisKegiatanMaster?.nama || 'Ekstrakurikuler';
        return {
          nama_ekskul: nama,
          predikat: e.predikat,
          keterangan: formatEkskulKeterangan(nama, e.predikat, e.keterangan),
        };
      });
    } else {
      // Fallback ke keanggotaan eskul siswa jika belum diisi nilai
      const eskulMembership = await prisma.anggotaKegiatanEskul.findMany({
        where: {
          tenant_id: tenantId,
          SiswaAkademik: {
            siswa_id: filter.siswa_id,
          },
        },
        include: {
          JenisKegiatanMaster: { select: { nama: true } },
        },
      }).catch(() => []);

      const names: string[] = [];
      eskulMembership.forEach((m) => {
        if (m.JenisKegiatanMaster?.nama && !names.includes(m.JenisKegiatanMaster.nama)) {
          names.push(m.JenisKegiatanMaster.nama);
        }
      });
      if ((siswa as any).ekskul_1 && !names.includes((siswa as any).ekskul_1)) names.push((siswa as any).ekskul_1);
      if ((siswa as any).ekskul_2 && !names.includes((siswa as any).ekskul_2)) names.push((siswa as any).ekskul_2);

      studentEkskuls = names.map((n) => ({
        nama_ekskul: n,
        predikat: 'A',
        keterangan: formatEkskulKeterangan(n, 'A', null),
      }));
    }

    const finalAkademikList = Object.values(mapelGrades)
      .filter((m: any) => m.is_active !== false)
      .sort((a, b) => (a.urutan ?? 999) - (b.urutan ?? 999));

    const { resolveSiswaKelasAwal } = await import(
      '@/modules/academic/siswa/services/helpers/kelas-awal.helper'
    );
    const resolvedKelasAwal = await resolveSiswaKelasAwal({
      tenantId,
      kelasAwalId: (siswa as any).kelas_awal_id || null,
      earliestKelas: (saAwal as any)?.kelas || null,
      currentKelas: effectiveKelas || null,
    });

    // Resolusi Sumber Kokurikuler Dinamis per Tingkat (Multi-Jenjang: SD 1-6, SMP 7-9, SMA/SMK 10-13)
    const romanToDigit: Record<string, string> = {
      I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6',
      VII: '7', VIII: '8', IX: '9', X: '10', XI: '11', XII: '12', XIII: '13',
    };
    const rawTingkat = String((effectiveKelas as any)?.tingkat ?? '').trim().toUpperCase();
    const normalizedTingkat = romanToDigit[rawTingkat] || rawTingkat;
    const perTingkatConfig = ((raporSettings as any)?.kokurikuler_per_tingkat || null) as Record<string, string> | null;
    const kokurikulerSource = (
      (normalizedTingkat && perTingkatConfig?.[normalizedTingkat]) ||
      'MANUAL'
    ) as 'KETARUNAAN' | 'KAIH' | 'EKOLOGI' | 'MANUAL' | 'P5' | 'NONAKTIF';

    const effectiveTampilkanKokurikuler =
      (raporSettings?.tampilkan_kokurikuler ?? true) && kokurikulerSource !== 'NONAKTIF';

    let effectiveCatatanKokurikuler = kokurikulerCfg?.value || '';

    const appendKokurikulerPredikat = (rawDesc: string, predikatLabel: string): string => {
      const stripped = rawDesc
        .replace(/^predikat\s*:\s*[^—–\n-]+?\s*(?:—|–|-)\s*/i, '')
        .replace(/\.+$/, '')
        .trim();
      if (!predikatLabel) return rawDesc.trim();
      if (!stripped) return `Peserta didik memperoleh predikat ${predikatLabel}.`;
      if (/\bpredikat\b/i.test(stripped)) return `${stripped}.`;
      return `${stripped}, dan memperoleh predikat ${predikatLabel}.`;
    };

    if (!effectiveTampilkanKokurikuler) {
      effectiveCatatanKokurikuler = '';
    } else if (kokurikulerSource === 'KETARUNAAN') {
      // Realtime langsung menarik predikat & narasi Ketarunaan siswa pada periode akademik ini
      const ketarunaanRow = await prisma.ketarunaanNilaiSiswa.findFirst({
        where: {
          tenant_id: tenantId,
          siswa_id: filter.siswa_id,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
          semester_id: filter.semester_id,
        },
        select: { deskripsi_rapor: true, predikat: true },
      });
      if (ketarunaanRow) {
        const predikatCode = String(ketarunaanRow.predikat || '').trim().toUpperCase();
        const predikatLabelMap: Record<string, string> = {
          A: 'Sangat Baik (A)',
          B: 'Baik (B)',
          C: 'Cukup (C)',
          D: 'Kurang (D)',
        };
        const predikatLabel = predikatLabelMap[predikatCode] || predikatCode;
        const rawDesc = (ketarunaanRow.deskripsi_rapor || '').trim();
        if (rawDesc || predikatLabel) {
          effectiveCatatanKokurikuler = appendKokurikulerPredikat(rawDesc, predikatLabel);
        }
      }
    } else if (kokurikulerSource === 'KAIH') {
      // Realtime menarik predikat & narasi 7 Kebiasaan Anak Indonesia Hebat (7 KAIH) pada periode akademik ini
      const kaihRekap = await prisma.kaihRekapSemester.findFirst({
        where: {
          tenant_id: tenantId,
          siswa_id: filter.siswa_id,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
          semester_id: filter.semester_id,
        },
        select: { deskripsi_rapor: true, predikat: true, total_hari_isi: true },
      });
      if (kaihRekap && (kaihRekap.deskripsi_rapor?.trim() || kaihRekap.total_hari_isi > 0)) {
        const predikatCode = String(kaihRekap.predikat || '').trim().toUpperCase();
        const predikatLabelMap: Record<string, string> = {
          A: 'Sangat Baik (A)',
          B: 'Baik (B)',
          C: 'Cukup (C)',
          D: 'Perlu Bimbingan (D)',
        };
        const predikatLabel = predikatLabelMap[predikatCode] || predikatCode;
        const rawDesc = (kaihRekap.deskripsi_rapor || '').trim() ||
          `Aktif mengisi Jurnal 7 Kebiasaan Anak Indonesia Hebat sebanyak ${kaihRekap.total_hari_isi} hari pada semester ini`;
        effectiveCatatanKokurikuler = appendKokurikulerPredikat(rawDesc, predikatLabel);
      }
    } else if (kokurikulerSource === 'EKOLOGI') {
      // Realtime menarik predikat & narasi Ekologi & Adiwiyata siswa pada periode akademik ini
      const ekologiRekap = await prisma.ekologiRekapSemester.findFirst({
        where: {
          tenant_id: tenantId,
          siswa_id: filter.siswa_id,
          tahun_pelajaran_id: filter.tahun_pelajaran_id,
          semester_id: filter.semester_id,
        },
        select: { deskripsi_rapor: true, predikat: true, total_aksi_verified: true, skor_akhir: true },
      });
      if (ekologiRekap && (ekologiRekap.deskripsi_rapor?.trim() || ekologiRekap.total_aksi_verified > 0)) {
        const predikatCode = String(ekologiRekap.predikat || '').trim().toUpperCase();
        const predikatLabelMap: Record<string, string> = {
          A: 'Sangat Baik (A)',
          B: 'Baik (B)',
          C: 'Cukup (C)',
          D: 'Perlu Bimbingan (D)',
        };
        const predikatLabel = predikatLabelMap[predikatCode] || predikatCode;
        const rawDesc = (ekologiRekap.deskripsi_rapor || '').trim() ||
          `Menunjukkan kepedulian ekologis dan penerapan Perilaku Ramah Lingkungan Hidup (PRLH) dengan ${ekologiRekap.total_aksi_verified} aksi terverifikasi`;
        effectiveCatatanKokurikuler = appendKokurikulerPredikat(rawDesc, predikatLabel);
      }
    } else if (kokurikulerSource === 'P5') {
      // Realtime merangkum capaian Projek P5 siswa pada periode akademik ini
      const p5Rows = await prisma.p5NilaiSiswa.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: filter.siswa_id,
          Projek: {
            tahun_pelajaran_id: filter.tahun_pelajaran_id,
            semester_id: filter.semester_id,
          },
        },
        include: {
          Projek: { select: { judul: true } },
        },
        take: 5,
      });
      if (p5Rows.length > 0) {
        const summaries = Array.from(
          new Set(
            p5Rows
              .map((r) =>
                r.catatan_proses?.trim() ||
                (r.Projek?.judul
                  ? `Menunjukkan capaian ${r.kualifikasi || 'Berkembang Sesuai Harapan'} pada projek "${r.Projek.judul}".`
                  : '')
              )
              .filter(Boolean)
          )
        );
        if (summaries.length > 0) {
          effectiveCatatanKokurikuler = summaries.join(' ');
        }
      }
    }

    return {
      ekskul: studentEkskuls,
      siswa: {
        id: siswa.id,
        nis: siswa.nis,
        nisn: siswa.nisn,
        nama_siswa: siswa.nama_siswa,
        kelas: effectiveKelas.nama_kelas,
        kelas_id: effectiveKelas.id,
        tingkat: effectiveKelas.tingkat,
        tempat_lahir: (siswa as any).tempat_lahir || null,
        tanggal_lahir: (siswa as any).tanggal_lahir || null,
        jenis_kelamin: (siswa as any).jenis_kelamin || null,
        agama: (siswa as any).agama || null,
        status_dalam_keluarga: (siswa as any).status_dalam_keluarga || 'Anak Kandung',
        anak_ke: (siswa as any).anak_ke || null,
        alamat: (siswa as any).alamat || null,
        dusun: (siswa as any).dusun || null,
        rt: (siswa as any).rt || null,
        rw: (siswa as any).rw || null,
        kelurahan: (siswa as any).kelurahan || null,
        kecamatan: (siswa as any).kecamatan || null,
        kabupaten: (siswa as any).kabupaten || null,
        no_telepon: (siswa as any).no_telepon || (siswa as any).no_hp || null,
        sekolah_asal: (siswa as any).sekolah_asal || null,
        tanggal_masuk: (siswa as any).tanggal_masuk || null,
        nama_ayah: (siswa as any).nama_ayah || null,
        nama_ibu: (siswa as any).nama_ibu || null,
        pekerjaan_ayah: (siswa as any).pekerjaan_ayah || null,
        pekerjaan_ibu: (siswa as any).pekerjaan_ibu || null,
        alamat_ortu: (siswa as any).alamat_ortu || null,
        nama_wali: (siswa as any).nama_wali || null,
        pekerjaan_wali: (siswa as any).pekerjaan_wali || null,
        alamat_wali: (siswa as any).alamat_wali || null,
        bidang_keahlian:
          (effectiveKelas as any)?.Jurusan?.ProgramKeahlian?.bidang_keahlian ||
          (effectiveKelas as any)?.Jurusan?.bidang_keahlian ||
          (siswa as any).bidang_keahlian ||
          null,
        program_keahlian:
          (effectiveKelas as any)?.Jurusan?.ProgramKeahlian?.nama ||
          (effectiveKelas as any)?.Jurusan?.program_keahlian ||
          (siswa as any).program_keahlian ||
          null,
        konsentrasi_keahlian:
          (effectiveKelas as any)?.Jurusan?.nama ||
          (effectiveKelas as any)?.Jurusan?.nama_jurusan ||
          (siswa as any).konsentrasi_keahlian ||
          null,
        kelas_awal: resolvedKelasAwal.kelas_awal,
        kelas_awal_id: resolvedKelasAwal.kelas_awal_id,
        kelas_awal_source: resolvedKelasAwal.source,
        kelas_awal_needs_selection: resolvedKelasAwal.needs_selection,
      },
      absensi: {
        sakit: raporSummary?.sakit || 0,
        izin: raporSummary?.izin || 0,
        alpa: raporSummary?.alpa || 0,
      },
      referensi_absensi_harian: referensiAbsensiHarian,
      catatan_wali: raporSummary?.catatan_wali || '',
      keputusan_transisi: raporSummary?.keputusan_transisi || '',
      catatan_kokurikuler: effectiveCatatanKokurikuler,
      tampilkan_kokurikuler: effectiveTampilkanKokurikuler,
      sumber_kokurikuler_aktif: kokurikulerSource,
      rapor_settings: raporSettings,
      wali_kelas_nama: walasNama,
      wali_kelas_nip: walasNip,
      wali_kelas: {
        nama: walasNama,
        nip: walasNip,
      },
      semester: semRecord
        ? {
            id: semRecord.id,
            nama_semester: semRecord.nama_semester,
            is_active: semRecord.is_active,
            is_genap: Boolean(
              (semRecord.nama_semester || '').toLowerCase().includes('genap') ||
              (semRecord.nama_semester || '').includes('2') ||
              (raporSettings?.genap_semester_id && raporSettings.genap_semester_id === semRecord.id)
            ),
          }
        : null,
      tahun_pelajaran: tpRecord
        ? {
            id: tpRecord.id,
            tahun: tpRecord.tahun,
          }
        : null,
      is_genap: Boolean(
        (semRecord?.nama_semester || '').toLowerCase().includes('genap') ||
        (semRecord?.nama_semester || '').includes('2') ||
        (raporSettings?.genap_semester_id && raporSettings.genap_semester_id === filter.semester_id)
      ),
      nilai_akademik: finalAkademikList,
    };
  }

  static async getLegerData(
    tenantId: string,
    params: {
      kelas_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
    }
  ) {
    const cacheKey = CACHE_KEYS.ACADEMIC.LEGER(tenantId, params.kelas_id, params.tahun_pelajaran_id, params.semester_id);

    return await cacheService.getOrSet(
      cacheKey,
      async () => {
    let kelas = await prisma.kelas.findFirst({ where: { id: params.kelas_id, tenant_id: tenantId } });
    if (!kelas) {
      kelas = await prisma.kelas.findUnique({ where: { id: params.kelas_id } });
    }
    let tp = await prisma.tahunPelajaran.findFirst({ where: { id: params.tahun_pelajaran_id, tenant_id: tenantId } });
    if (!tp) {
      tp = await prisma.tahunPelajaran.findUnique({ where: { id: params.tahun_pelajaran_id } });
    }
    let sem = await prisma.semester.findFirst({ where: { id: params.semester_id, tenant_id: tenantId } });
    if (!sem) {
      sem = await prisma.semester.findUnique({ where: { id: params.semester_id } });
    }

    if (!kelas || !tp || !sem) {
      throw new Error('Data parameter kelas, tahun pelajaran, atau semester tidak ditemukan');
    }

    // Resolusi siswa: Gabungkan siswa dari SiswaAkademik & RaporSiswa (plus Siswa aktif bila TP aktif / belum ada riwayat)
    // agar menyimpan catatan 1 siswa di RaporSiswa tidak menyembunyikan siswa lain di kelas tersebut.
    // Tetap saring siswa berstatus keluar/pindah/DO/non-aktif, sambil menjaga arsip historis NAIK & LULUS.
    const EXIT_STATUSES = ['PINDAH', 'KELUAR', 'DO', 'DROPOUT', 'MENGUNDURKAN_DIRI', 'NONAKTIF'];
    const [historicalRapor, historicalAkademikAll] = await Promise.all([
      prisma.raporSiswa.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: params.kelas_id,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          semester_id: params.semester_id,
          Siswa: { status: { notIn: EXIT_STATUSES } },
          OR: [
            { siswa_akademik_id: null },
            { SiswaAkademik: { status: { not: 'PINDAH' } } },
          ],
        },
        include: {
          Siswa: true,
        },
      }),
      prisma.siswaAkademik.findMany({
        where: {
          kelas_id: params.kelas_id,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          semester_id: params.semester_id,
          siswa: { tenant_id: tenantId, status: { notIn: EXIT_STATUSES } },
        },
        include: {
          siswa: true,
        },
      }),
    ]);

    const pindahOutIds = new Set<string>(
      historicalAkademikAll
        .filter((a) => (a.status || '').toUpperCase() === 'PINDAH')
        .map((a) => a.siswa_id)
    );

    const siswaMap = new Map<string, any>();
    for (const a of historicalAkademikAll) {
      if ((a.status || '').toUpperCase() !== 'PINDAH' && a.siswa?.id && !siswaMap.has(a.siswa.id)) {
        siswaMap.set(a.siswa.id, a.siswa);
      }
    }
    for (const r of historicalRapor) {
      if (r.Siswa?.id && !pindahOutIds.has(r.Siswa.id) && !siswaMap.has(r.Siswa.id)) {
        siswaMap.set(r.Siswa.id, r.Siswa);
      }
    }

    if (tp.is_active || siswaMap.size === 0) {
      const activeSiswa = await prisma.siswa.findMany({
        where: { tenant_id: tenantId, kelas_id: params.kelas_id, status: 'AKTIF' },
        orderBy: { nama_siswa: 'asc' },
      });
      for (const s of activeSiswa) {
        if (!pindahOutIds.has(s.id) && !siswaMap.has(s.id)) {
          siswaMap.set(s.id, s);
        }
      }
    }

    const listSiswa: any[] = Array.from(siswaMap.values()).sort((a, b) =>
      (a.nama_siswa || '').localeCompare(b.nama_siswa || '')
    );

    const listNilai = await prisma.nilaiSiswa.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        siswa_id: { in: listSiswa.map((s) => s.id) },
      },
      include: {
        Mapel: true,
        JenisNilai: true,
      },
    });

    const listRaporSummary = await prisma.raporSiswa.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id: params.kelas_id,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
      },
    });
    const raporSummaryMap = new Map<string, any>();
    listRaporSummary.forEach((r) => raporSummaryMap.set(r.siswa_id, r));

    // Load kokurikuler configs for students in this semester & TP
    const kokurikulerConfigs = await prisma.config.findMany({
      where: {
        tenant_id: tenantId,
        key: {
          startsWith: `RAPOR_KOKURIKULER_${params.tahun_pelajaran_id}_${params.semester_id}_`,
        },
      },
    });
    const kokurikulerMap = new Map<string, string>();
    kokurikulerConfigs.forEach((c) => {
      const prefix = `RAPOR_KOKURIKULER_${params.tahun_pelajaran_id}_${params.semester_id}_`;
      const sId = c.key.replace(prefix, '');
      kokurikulerMap.set(sId, c.value);
    });

    // Daily attendance reference map (1 semester)
    const referensiMap = new Map<string, { sakit: number; izin: number; alpa: number }>();
    const safeStudentIds = listSiswa.map((s) => s.id).filter((id): id is string => !!id);

    if (safeStudentIds.length > 0) {
      const dailyAttendance = await prisma.absenSiswa.groupBy({
        by: ['siswa_id', 'status'],
        where: {
          tenant_id: tenantId,
          siswa_id: { in: safeStudentIds },
          SesiAbsensi: {
            semester_id: params.semester_id,
            tahun_pelajaran_id: params.tahun_pelajaran_id,
          },
        },
        _count: { id: true },
      });

      dailyAttendance.forEach((item) => {
        if (item.siswa_id) {
          if (!referensiMap.has(item.siswa_id)) {
            referensiMap.set(item.siswa_id, { sakit: 0, izin: 0, alpa: 0 });
          }
          const ref = referensiMap.get(item.siswa_id)!;
          const count = typeof item._count === 'number' ? item._count : (item._count?.id || 0);
          const st = (item.status || '').toUpperCase();
          if (st === 'SAKIT' || st === 'S') ref.sakit += count;
          else if (st === 'IZIN' || st === 'I') ref.izin += count;
          else if (st === 'ALPA' || st === 'A') ref.alpa += count;
        }
      });
    }

    // Resolusi Ekstrakurikuler Siswa (dari AnggotaKegiatanEskul)
    const eskulAssignments = await prisma.anggotaKegiatanEskul.findMany({
      where: {
        tenant_id: tenantId,
        SiswaAkademik: {
          siswa_id: { in: safeStudentIds },
        },
      },
      include: {
        JenisKegiatanMaster: true,
        SiswaAkademik: true,
      },
    }).catch(() => []);

    const eskulMap = new Map<string, string[]>();
    eskulAssignments.forEach((a) => {
      const sId = a.SiswaAkademik?.siswa_id;
      if (sId && a.JenisKegiatanMaster?.nama) {
        const arr = eskulMap.get(sId) || [];
        if (!arr.includes(a.JenisKegiatanMaster.nama)) {
          arr.push(a.JenisKegiatanMaster.nama);
        }
        eskulMap.set(sId, arr);
      }
    });

    // Resolusi Nilai Ekstrakurikuler Resmi untuk Leger
    const listLegerNilaiEskul = await prisma.nilaiEskul.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        semester_id: params.semester_id,
        siswa_id: { in: safeStudentIds },
      },
      include: {
        JenisKegiatanMaster: { select: { nama: true } },
      },
      orderBy: {
        JenisKegiatanMaster: { nama: 'asc' },
      },
    }).catch(() => []);

    const nilaiEskulMap = new Map<string, Array<{ nama: string; predikat: string }>>();
    listLegerNilaiEskul.forEach((ne) => {
      const arr = nilaiEskulMap.get(ne.siswa_id) || [];
      arr.push({
        nama: ne.JenisKegiatanMaster?.nama || 'Eskul',
        predikat: ne.predikat,
      });
      nilaiEskulMap.set(ne.siswa_id, arr);
    });

    // Resolusi Validasi Kelayakan Dokumen Resmi (Eligibility Guard)
    const [pklList, ukkList, sklList, hubinSettingRow, tpModeCfg, globalModeCfg] = await Promise.all([
      prisma.siswaPkl.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: safeStudentIds },
          status: { not: 'BATAL' },
        },
        include: {
          Mitra: {
            select: {
              nama: true,
              pic_nama: true,
            },
          },
        },
      }).catch(() => []),
      prisma.sertifikatUkk.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: safeStudentIds },
        },
      }).catch(() => []),
      prisma.kelulusanSiswa.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: safeStudentIds },
        },
      }).catch(() => []),
      prisma.hubinSetting.findUnique({
        where: {
          tenant_id_tahun_pelajaran_id: {
            tenant_id: tenantId,
            tahun_pelajaran_id: params.tahun_pelajaran_id,
          },
        },
        select: { assessment_mode: true },
      }).catch(() => null),
      prisma.config.findFirst({
        where: {
          tenant_id: tenantId,
          key: `HUBIN_PKL_ASSESSMENT_MODE_${params.tahun_pelajaran_id}`,
        },
        select: { value: true },
      }).catch(() => null),
      prisma.config.findFirst({
        where: {
          tenant_id: tenantId,
          key: 'HUBIN_PKL_ASSESSMENT_MODE',
        },
        select: { value: true },
      }).catch(() => null),
    ]);

    const rawPklMode = String(
      hubinSettingRow?.assessment_mode || tpModeCfg?.value || globalModeCfg?.value || 'DUDI_ONLY'
    ).toUpperCase();
    const pklAssessmentMode: HubinAssessmentMode =
      rawPklMode === 'COMPOSITE'
        ? 'COMPOSITE'
        : rawPklMode === 'DUDI_SIDANG'
        ? 'DUDI_SIDANG'
        : 'DUDI_ONLY';

    // Kelompokkan record PKL per siswa dan pilih record terbaik (anti-overwrite record Mutasi lama)
    const pklRecordsByStudent = new Map<string, any[]>();
    pklList.forEach((p) => {
      const existing = pklRecordsByStudent.get(p.siswa_id) || [];
      existing.push(p);
      pklRecordsByStudent.set(p.siswa_id, existing);
    });

    const pklSelectionMap = new Map<string, { primary: any | null; hasActiveReplacement: boolean }>();
    pklRecordsByStudent.forEach((records, sId) => {
      pklSelectionMap.set(sId, selectBestPklRecord(records));
    });

    const ukkMap = new Map<string, any>();
    ukkList.forEach((u) => ukkMap.set(u.siswa_id, u));

    const sklMap = new Map<string, any>();
    sklList.forEach((sk) => sklMap.set(sk.siswa_id, sk));

    const tingkatNum = Number(kelas.tingkat);
    const isTingkatAkhir = tingkatNum === 12 || tingkatNum === 13 || tingkatNum === 9 || tingkatNum === 6;
    const isSmk = Boolean(kelas.jurusan_id);

    // Resolusi Multi-Jenjang & Riwayat Semester Kronologis (Multi-Tenant & Multi-Jenjang Engine)
    const [
      sekolahRes,
      allTenantTp,
      allTenantSem,
      allHistoricalNilaiCounts,
      allHistoricalSumatifCounts,
      cohortAkademikGroups,
      cohortRaporGroups,
      classArchiveRaporGroups,
      classArchiveAkademikGroups,
    ] = await Promise.all([
      prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { jenjang: true, durasi_smk: true },
      }).catch(() => null),
      prisma.tahunPelajaran.findMany({
        where: { tenant_id: tenantId },
        orderBy: { tahun: 'asc' },
      }).catch(() => []),
      prisma.semester.findMany({
        where: { tenant_id: tenantId },
        orderBy: { nama_semester: 'asc' },
      }).catch(() => []),
      prisma.nilaiSiswa.groupBy({
        by: ['siswa_id', 'tahun_pelajaran_id', 'semester_id'],
        where: {
          tenant_id: tenantId,
          siswa_id: { in: safeStudentIds },
        },
        _count: { id: true },
      }).catch(() => []),
      prisma.nilaiSiswa.groupBy({
        by: ['siswa_id', 'tahun_pelajaran_id', 'semester_id'],
        where: {
          tenant_id: tenantId,
          siswa_id: { in: safeStudentIds },
          OR: [
            { nilai_akhir_sumatif: { not: null } },
            { sumatif_1: { not: null } },
            { sumatif_2: { not: null } },
          ],
        },
        _count: { id: true },
      }).catch(() => []),
      safeStudentIds.length > 0
        ? prisma.siswaAkademik.groupBy({
            by: ['tahun_pelajaran_id', 'semester_id', 'kelas_id'],
            where: {
              siswa_id: { in: safeStudentIds },
            },
            _count: { id: true },
          }).catch(() => [])
        : Promise.resolve([]),
      safeStudentIds.length > 0
        ? prisma.raporSiswa.groupBy({
            by: ['tahun_pelajaran_id', 'semester_id', 'kelas_id'],
            where: {
              tenant_id: tenantId,
              siswa_id: { in: safeStudentIds },
            },
            _count: { id: true },
          }).catch(() => [])
        : Promise.resolve([]),
      prisma.raporSiswa.groupBy({
        by: ['tahun_pelajaran_id', 'semester_id'],
        where: {
          tenant_id: tenantId,
          kelas_id: params.kelas_id,
        },
        _count: { id: true },
      }).catch(() => []),
      prisma.siswaAkademik.groupBy({
        by: ['tahun_pelajaran_id', 'semester_id'],
        where: {
          kelas_id: params.kelas_id,
        },
        _count: { id: true },
      }).catch(() => []),
    ]);

    // Kumpulkan resolusi kelas historis dominan per (TP, Semester) & fallback per TP untuk Riwayat Leger
    const histKelasIds = Array.from(
      new Set([
        ...cohortAkademikGroups.map((g) => g.kelas_id),
        ...cohortRaporGroups.map((g) => g.kelas_id),
      ].filter((id): id is string => Boolean(id)))
    );
    const histKelasRows =
      histKelasIds.length > 0
        ? await prisma.kelas
            .findMany({
              where: { id: { in: histKelasIds } },
              select: { id: true, nama_kelas: true, tingkat: true },
            })
            .catch(() => [])
        : [];
    const histKelasInfoMap = new Map(histKelasRows.map((k) => [k.id, k]));

    const periodKelasCounts = new Map<string, Map<string, number>>();
    const tpKelasCounts = new Map<string, Map<string, number>>();
    const recordHistKelasCount = (tpIdVal: string, semIdVal: string, kelasIdVal: string, cnt: number) => {
      if (!tpIdVal || !semIdVal || !kelasIdVal) return;
      const pKey = `${tpIdVal}_${semIdVal}`;
      if (!periodKelasCounts.has(pKey)) periodKelasCounts.set(pKey, new Map());
      const pMap = periodKelasCounts.get(pKey)!;
      pMap.set(kelasIdVal, (pMap.get(kelasIdVal) || 0) + cnt);

      if (!tpKelasCounts.has(tpIdVal)) tpKelasCounts.set(tpIdVal, new Map());
      const tMap = tpKelasCounts.get(tpIdVal)!;
      tMap.set(kelasIdVal, (tMap.get(kelasIdVal) || 0) + cnt);
    };

    cohortAkademikGroups.forEach((g) => {
      const cnt = typeof g._count === 'number' ? g._count : (g._count?.id || 0);
      recordHistKelasCount(g.tahun_pelajaran_id, g.semester_id, g.kelas_id, cnt);
    });
    cohortRaporGroups.forEach((g) => {
      const cnt = typeof g._count === 'number' ? g._count : (g._count?.id || 0);
      recordHistKelasCount(g.tahun_pelajaran_id, g.semester_id, g.kelas_id, cnt);
    });

    const pickDominantKelas = (countsMap?: Map<string, number>) => {
      if (!countsMap || countsMap.size === 0) return null;
      let bestId = '';
      let bestCnt = -1;
      countsMap.forEach((cnt, kId) => {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestId = kId;
        }
      });
      const info = histKelasInfoMap.get(bestId);
      return info ? { kelasId: info.id, kelasNama: info.nama_kelas } : null;
    };

    const periodStudentNilaiCountMap = new Map<string, number>();
    allHistoricalNilaiCounts.forEach((item) => {
      const pKey = `${item.tahun_pelajaran_id}_${item.semester_id}`;
      periodStudentNilaiCountMap.set(pKey, (periodStudentNilaiCountMap.get(pKey) || 0) + 1);
    });

    const classArchiveCountMap = new Map<string, number>();
    classArchiveRaporGroups.forEach((g) => {
      const pKey = `${g.tahun_pelajaran_id}_${g.semester_id}`;
      const cnt = typeof g._count === 'number' ? g._count : (g._count?.id || 0);
      classArchiveCountMap.set(pKey, Math.max(classArchiveCountMap.get(pKey) || 0, cnt));
    });
    classArchiveAkademikGroups.forEach((g) => {
      const pKey = `${g.tahun_pelajaran_id}_${g.semester_id}`;
      const cnt = typeof g._count === 'number' ? g._count : (g._count?.id || 0);
      classArchiveCountMap.set(pKey, Math.max(classArchiveCountMap.get(pKey) || 0, cnt));
    });

    const rawJenjang = (sekolahRes?.jenjang || (kelas.jurusan_id ? 'SMK' : 'SMA')).toUpperCase();
    const isJenjangSmk = rawJenjang === 'SMK' || rawJenjang === 'MAK';
    const isDurasi4Tahun = sekolahRes?.durasi_smk === '4_TAHUN';

    let tingkatMin = 10;
    let tingkatMax = isDurasi4Tahun ? 13 : 12;
    if (rawJenjang === 'SD' || rawJenjang === 'MI') {
      tingkatMin = 1;
      tingkatMax = 6;
    } else if (rawJenjang === 'SMP' || rawJenjang === 'MTS') {
      tingkatMin = 7;
      tingkatMax = 9;
    }

    const nilaiCountMap = new Map<string, number>();
    allHistoricalNilaiCounts.forEach((item) => {
      const key = `${item.siswa_id}_${item.tahun_pelajaran_id}_${item.semester_id}`;
      const count = typeof item._count === 'number' ? item._count : (item._count?.id || 0);
      nilaiCountMap.set(key, count);
    });

    const sumatifCountMap = new Map<string, number>();
    allHistoricalSumatifCounts.forEach((item) => {
      const key = `${item.siswa_id}_${item.tahun_pelajaran_id}_${item.semester_id}`;
      const count = typeof item._count === 'number' ? item._count : (item._count?.id || 0);
      sumatifCountMap.set(key, count);
    });

    const currentTpIndex = Math.max(0, allTenantTp.findIndex((t) => t.id === params.tahun_pelajaran_id));
    const fallbackSemGanjil = allTenantSem.find((s) => (s.nama_semester || '').toLowerCase().includes('ganjil') || (s.nama_semester || '').includes('1')) || allTenantSem[0];
    const fallbackSemGenap = allTenantSem.find((s) => (s.nama_semester || '').toLowerCase().includes('genap') || (s.nama_semester || '').includes('2')) || allTenantSem[1] || allTenantSem[0];

    // Resolusi Nama & NIP Wali Kelas Murni dari OrganizationalAssignment (Terisolasi ketat per Tahun Pelajaran & Kelas, mendukung lintas TP aktif/arsip)
    let walasNama = '';
    let walasNip = '';

    if (params.kelas_id && params.tahun_pelajaran_id) {
      const waliAssignment = await prisma.organizationalAssignment.findFirst({
        where: {
          tenant_id: tenantId,
          kelas_id: params.kelas_id,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          Position: { OR: [{ code: 'WALIKELAS' }, { name: { contains: 'Wali', mode: 'insensitive' } }] },
        },
        orderBy: [{ is_active: 'desc' }, { updated_at: 'desc' }],
        include: {
          User: {
            include: {
              Guru: true,
            },
          },
        },
      });

      if (waliAssignment?.User?.Guru) {
        walasNama = waliAssignment.User.Guru.nama_guru || '';
        walasNip = RaporService.normalizeNip(waliAssignment.User.Guru.nip);
      } else if (waliAssignment?.User?.full_name) {
        walasNama = waliAssignment.User.full_name;
        walasNip = '';
      }
    }

    // Ambil Struktur Kurikulum resmi untuk tingkat & jurusan kelas ini sebagai Single Source of Truth
    let strukturList = await prisma.strukturKurikulum.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: params.tahun_pelajaran_id,
        tingkat: kelas.tingkat,
        ...(kelas.jurusan_id
          ? {
              OR: [
                { jurusan_id: null },
                { jurusan_id: kelas.jurusan_id },
              ],
            }
          : {
              jurusan_id: null,
            }),
      },
      include: {
        Mapel: true,
      },
      orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
    });

    if (strukturList.length === 0 && kelas.tingkat) {
      strukturList = await prisma.strukturKurikulum.findMany({
        where: {
          tenant_id: tenantId,
          tingkat: kelas.tingkat,
          ...(kelas.jurusan_id
            ? {
                OR: [
                  { jurusan_id: null },
                  { jurusan_id: kelas.jurusan_id },
                ],
              }
            : {
                jurusan_id: null,
              }),
        },
        include: {
          Mapel: true,
        },
        orderBy: [{ TahunPelajaran: { tahun: 'desc' } }, { urutan: 'asc' }],
        distinct: ['mapel_id'],
      });
    }

    const listKkm = await prisma.kkmp.findMany({
      where: { tenant_id: tenantId, tingkat: kelas.tingkat },
    });
    const kkmMap = new Map<string, number>();
    listKkm.forEach((k) => kkmMap.set(k.mapel_id, k.kkm_nilai));

    // Register mapel dari StrukturKurikulum (Deduplikasi cerdas by normalized name)
    const mapelMap = new Map<string, { id: string; nama_mapel: string; kode_mapel: string; kelompok_mapel: string; kkm: number; urutan?: number }>();
    const normNameToPrimaryId = new Map<string, string>();
    const altIdToPrimaryId = new Map<string, string>();

    const registerMapel = (mId: string, mName: string, mCode: string, grp: string, kkm: number, urutan = 999): string => {
      const normKey = (mName || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
      if (!normKey) return mId;

      if (normNameToPrimaryId.has(normKey)) {
        const primaryId = normNameToPrimaryId.get(normKey)!;
        altIdToPrimaryId.set(mId, primaryId);
        return primaryId;
      }

      normNameToPrimaryId.set(normKey, mId);
      altIdToPrimaryId.set(mId, mId);
      mapelMap.set(mId, {
        id: mId,
        nama_mapel: mName,
        kode_mapel: mCode,
        kelompok_mapel: grp,
        kkm: kkm || 75,
        urutan,
      });
      return mId;
    };

    const {
      activeRows: activeStrukturRows,
      deactivatedMapelIds,
      deactivatedNormNames,
    } = this.resolveStrukturForRombel(strukturList, kelas.jurusan_id);

    activeStrukturRows.forEach((sk) => {
      if (sk.Mapel) {
        const grp = sk.kelompok || sk.Mapel.kelompok_mapel || 'Mata Pelajaran Umum';
        registerMapel(
          sk.mapel_id,
          sk.Mapel.nama_mapel,
          sk.Mapel.kode_mapel || 'N/A',
          grp,
          kkmMap.get(sk.mapel_id) || 75,
          (sk as any).urutan ?? (sk.Mapel as any)?.urutan ?? 999
        );
      }
    });

    // Rescue mapel yang SUDAH memiliki nilai di listNilai namun belum ada di StrukturKurikulum jurusan ini
    const missingGradedMapelIds = Array.from(
      new Set(
        listNilai
          .filter((n) => {
            if (!n.Mapel) return false;
            const normKey = (n.Mapel.nama_mapel || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
            if (deactivatedMapelIds.has(n.mapel_id) || (normKey && deactivatedNormNames.has(normKey))) {
              return false;
            }
            const existingPrimaryId = altIdToPrimaryId.get(n.mapel_id) || normNameToPrimaryId.get(normKey);
            return !existingPrimaryId;
          })
          .map((n) => n.mapel_id)
      )
    );

    const siblingLegerMetaMap = new Map<string, { kelompok?: string | null; urutan?: number | null }>();
    if (missingGradedMapelIds.length > 0 && kelas.tingkat) {
      const siblingStrukturs = await prisma.strukturKurikulum.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          tingkat: kelas.tingkat,
          mapel_id: { in: missingGradedMapelIds },
          is_active: true,
        },
        orderBy: { urutan: 'asc' },
      });
      siblingStrukturs.forEach((s) => {
        if (!siblingLegerMetaMap.has(s.mapel_id)) {
          siblingLegerMetaMap.set(s.mapel_id, { kelompok: s.kelompok, urutan: s.urutan });
        }
      });
    }

    listNilai.forEach((n) => {
      if (!n.Mapel) return;
      const normKey = (n.Mapel.nama_mapel || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
      if (deactivatedMapelIds.has(n.mapel_id) || (normKey && deactivatedNormNames.has(normKey))) {
        return;
      }
      const existingPrimaryId = altIdToPrimaryId.get(n.mapel_id) || normNameToPrimaryId.get(normKey);
      if (!existingPrimaryId) {
        const siblingMeta = siblingLegerMetaMap.get(n.mapel_id);
        const masterGrp = (n.Mapel.kelompok_mapel || '').trim();
        const isGenericMasterUmum = !masterGrp || masterGrp.toUpperCase() === 'UMUM';
        const resolvedGrp = siblingMeta?.kelompok || (isGenericMasterUmum ? 'Mata Pelajaran Kejuruan' : masterGrp);
        registerMapel(
          n.mapel_id,
          n.Mapel.nama_mapel,
          n.Mapel.kode_mapel || 'N/A',
          resolvedGrp,
          kkmMap.get(n.mapel_id) || 75,
          siblingMeta?.urutan ?? 999
        );
      }
    });

    // Urutan baku e-Rapor Kemendikbud multi-jenjang
    const hasWord = (text: string, word: string) => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text);
    const getMapelPriority = (name: string, grp: string, urutan?: number): number => {
      if (typeof urutan === 'number' && urutan > 0 && urutan < 900) return urutan;
      const n = (name || '').toLowerCase();
      const g = (grp || '').toLowerCase();
      if (g.includes('umum')) {
        if (n.includes('agama') || n.includes('budi pekerti') || n.includes('pai')) return 10;
        if (n.includes('pancasila') || n.includes('ppkn')) return 20;
        if (n.includes('bahasa indonesia') || n === 'indonesia') return 30;
        if (n.includes('jasmani') || n.includes('olahraga') || n.includes('pjok')) return 40;
        if (n.includes('sejarah')) return 50;
        if (n.includes('seni') || n.includes('budaya')) return 60;
        if (n.includes('matematika')) return 70;
        if (n.includes('inggris')) return 80;
        return 90;
      }
      if (g.includes('kejuruan')) {
        if (n.includes('matematika')) return 110;
        if (n.includes('inggris')) return 120;
        if (n.includes('informatika')) return 130;
        if (n.includes('ipas')) return 140;
        if (n.includes('dasar') || hasWord(n, 'ddpk')) return 150;
        if (n.includes('kreatif') || n.includes('kewirausahaan') || hasWord(n, 'pkk')) return 170;
        if (n.includes('konsentrasi') || hasWord(n, 'kk')) return 160;
        if (hasWord(n, 'pkl') || n.includes('praktik kerja')) return 180;
        return 190;
      }
      if (g.includes('pilihan') || hasWord(n, 'mpp')) return 200;
      if (g.includes('muatan') || g.includes('lokal')) return 300;
      return 400;
    };

    const mapelList = Array.from(mapelMap.values()).sort((a, b) => {
      const pA = getMapelPriority(a.nama_mapel, a.kelompok_mapel, a.urutan);
      const pB = getMapelPriority(b.nama_mapel, b.kelompok_mapel, b.urutan);
      if (pA !== pB) return pA - pB;
      return a.nama_mapel.localeCompare(b.nama_mapel);
    });

    const studentGradesRaw: Record<
      string,
      Record<string, { finalScore: number; sumatif1?: number; sumatif2?: number; sumatif3?: number; sumatif4?: number; rataSumatif?: number; nilaiAkhir?: number; CP?: string }>
    > = {};

    listSiswa.forEach((s) => {
      studentGradesRaw[s.id] = {};
      mapelList.forEach((m) => {
        studentGradesRaw[s.id][m.id] = { finalScore: 0 };
      });
    });

    listNilai.forEach((n) => {
      const normKey = (n.Mapel?.nama_mapel || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
      const primaryId = altIdToPrimaryId.get(n.mapel_id) || normNameToPrimaryId.get(normKey);

      if (primaryId && studentGradesRaw[n.siswa_id] && studentGradesRaw[n.siswa_id][primaryId]) {
        const finalVal = n.nilai_rapor_final ?? n.nilai ?? 0;
        studentGradesRaw[n.siswa_id][primaryId] = {
          finalScore: finalVal,
          sumatif1: n.sumatif_1 ?? undefined,
          sumatif2: n.sumatif_2 ?? undefined,
          sumatif3: n.sumatif_3 ?? undefined,
          sumatif4: n.sumatif_4 ?? undefined,
          rataSumatif: n.rata_rata_sumatif ?? undefined,
          nilaiAkhir: n.nilai_akhir_sumatif ?? undefined,
          CP: n.capaian_kompetensi ?? undefined,
        };
      }
    });

    const studentsData = listSiswa.map((siswa) => {
      const grades: Record<string, number> = {};
      const gradeDetails: Record<string, any> = {};
      let totalScore = 0;
      let mapelCount = 0;

      mapelList.forEach((m) => {
        const details = studentGradesRaw[siswa.id][m.id];
        const score = details ? details.finalScore : 0;
        grades[m.id] = score;
        gradeDetails[m.id] = details;

        if (score > 0) {
          totalScore += score;
          mapelCount++;
        }
      });

      const averageScore = mapelCount > 0 ? Number((totalScore / mapelCount).toFixed(2)) : 0;
      const raporRec = raporSummaryMap.get(siswa.id);
      const refPresensi = referensiMap.get(siswa.id) || { sakit: 0, izin: 0, alpa: 0 };
      const studentNilaiEskul = nilaiEskulMap.get(siswa.id) || [];
      const studentEskuls = eskulMap.get(siswa.id) || [];

      let ekskul1 = '';
      let ekskul2 = '';

      if (studentNilaiEskul.length > 0) {
        ekskul1 = `${studentNilaiEskul[0].nama} (${studentNilaiEskul[0].predikat})`;
        if (studentNilaiEskul.length > 1) {
          ekskul2 = `${studentNilaiEskul[1].nama} (${studentNilaiEskul[1].predikat})`;
        }
      } else {
        ekskul1 = (siswa as any).ekskul_1 || studentEskuls[0] || '';
        ekskul2 = (siswa as any).ekskul_2 || studentEskuls[1] || '';
      }

      // Evaluasi Kelayakan Dokumen Resmi per Siswa (Industrial Eligibility Guard)
      const pklSelection = pklSelectionMap.get(siswa.id) || {
        primary: null,
        hasActiveReplacement: false,
      };
      const pklRecord = pklSelection.primary;
      const ukkRecord = ukkMap.get(siswa.id);
      const sklRecord = sklMap.get(siswa.id);

      // 1. Rapor PKL
      let pklRaporEligible = false;
      let pklRaporReason = '';
      if (!isSmk && !pklRecord) {
        pklRaporReason = 'Hanya untuk jenjang SMK';
      } else if (!pklRecord) {
        pklRaporReason = 'Belum memiliki data penempatan PKL di Hubin';
      } else {
        const hasNilaiPkl =
          (pklRecord.nilai_akhir_pkl != null && pklRecord.nilai_akhir_pkl > 0) ||
          pklRecord.hard_kompetensi_teknis != null ||
          pklRecord.hard_sop_k3lh != null ||
          pklRecord.soft_kedisiplinan != null;
        if (!hasNilaiPkl) {
          pklRaporReason = 'Nilai PKL belum diinput oleh DUDI / Pembimbing';
        } else {
          pklRaporEligible = true;
        }
      }

      // 2. Sertifikat PKL (SSoT Strict Guard)
      const pklReadiness = evaluateSertifikatPklEligibility(pklRecord, {
        isSmk: isJenjangSmk || isSmk,
        assessmentMode: pklAssessmentMode,
        hasActiveReplacement: pklSelection.hasActiveReplacement,
      });
      const pklSertifikatEligible = pklReadiness.eligible;
      const pklSertifikatReason = pklReadiness.reason;

      // 3. Sertifikat UKK
      let ukkEligible = false;
      let ukkReason = '';
      if (!isTingkatAkhir) {
        ukkReason = 'Hanya untuk siswa tingkat akhir (Kelas XII)';
      } else if (!ukkRecord) {
        ukkReason = 'Hasil uji kompetensi UKK belum diinput Kaprog';
      } else if (!ukkRecord.nomor_sertifikat) {
        ukkReason = 'Nomor sertifikat UKK resmi belum diterbitkan';
      } else {
        ukkEligible = true;
      }

      // 4. SKL
      let sklEligible = false;
      let sklReason = '';
      if (!isTingkatAkhir) {
        sklReason = 'Hanya untuk siswa tingkat akhir (Kelas XII)';
      } else if (!sklRecord || sklRecord.status_kelulusan !== 'LULUS') {
        sklReason = 'Hasil rapat pleno belum menetapkan status Lulus';
      } else if (!sklRecord.nomor_skl) {
        sklReason = 'Nomor SKL resmi belum diterbitkan';
      } else {
        sklEligible = true;
      }

      // 5. Transkrip Nilai
      let transkripEligible = false;
      let transkripReason = '';
      if (!isTingkatAkhir) {
        transkripReason = 'Hanya untuk siswa tingkat akhir (Kelas XII)';
      } else {
        transkripEligible = true;
      }

      const dokumenEligibility = {
        rapor_pkl: { eligible: pklRaporEligible, reason: pklRaporReason },
        sertifikat_pkl: { eligible: pklSertifikatEligible, reason: pklSertifikatReason },
        sertifikat_ukk: { eligible: ukkEligible, reason: ukkReason },
        skl: { eligible: sklEligible, reason: sklReason },
        transkrip: { eligible: transkripEligible, reason: transkripReason },
      };

      // Bangun Riwayat Semester Kronologis (Multi-Jenjang & Siswa Pindahan Aware)
      const riwayatSemester: Array<{
        semesterNumber: number;
        semesterNama: string;
        tingkatLabel: string;
        tahunPelajaranTahun: string;
        tahunPelajaranId: string;
        semesterId: string;
        hasNilaiRapor: boolean;
        hasNilaiSumatif: boolean;
        totalMapelDinilai: number;
        statusLabel: string;
      }> = [];

      const currentTingkatVal = tingkatNum || tingkatMin;
      const isSiswaPindahan = Boolean(
        siswa.sekolah_asal ||
        (siswa.tanggal_masuk && new Date(siswa.tanggal_masuk).getFullYear() > 2020)
      );

      for (let t = tingkatMin; t <= currentTingkatVal; t++) {
        const diffYears = currentTingkatVal - t;
        const tpIdx = currentTpIndex >= 0 ? currentTpIndex - diffYears : -1;
        const targetTp = tpIdx >= 0 && tpIdx < allTenantTp.length ? allTenantTp[tpIdx] : tp;

        const semIndexBase = (t - tingkatMin) * 2;
        const semNumGanjil = semIndexBase + 1;
        const semNumGenap = semIndexBase + 2;

        // Resolusi Semester Ganjil & Genap per Target TP secara kontekstual
        const semGanjil = allTenantSem.find(
          (s) => s.tahun_pelajaran_id === targetTp.id &&
            ((s.nama_semester || '').toLowerCase().includes('ganjil') || (s.nama_semester || '').includes('1'))
        ) || allTenantSem.find(
          (s) => s.tahun_pelajaran_id === targetTp.id
        ) || fallbackSemGanjil;

        const semGenap = allTenantSem.find(
          (s) => s.tahun_pelajaran_id === targetTp.id &&
            ((s.nama_semester || '').toLowerCase().includes('genap') || (s.nama_semester || '').includes('2'))
        ) || allTenantSem.find(
          (s) => s.tahun_pelajaran_id === targetTp.id && s.id !== semGanjil?.id
        ) || fallbackSemGenap;

        // 1. Semester Ganjil
        if (semGanjil) {
          const keyGanjil = `${siswa.id}_${targetTp.id}_${semGanjil.id}`;
          let countNilai = nilaiCountMap.get(keyGanjil) || 0;
          let countSumatif = sumatifCountMap.get(keyGanjil) || 0;

          // Fail-safe: jika ada semester ganjil lain di targetTp yang memuat nilai siswa ini
          if (countNilai === 0) {
            const altGanjilList = allTenantSem.filter(
              (s) => s.tahun_pelajaran_id === targetTp.id &&
                ((s.nama_semester || '').toLowerCase().includes('ganjil') || (s.nama_semester || '').includes('1'))
            );
            for (const altSem of altGanjilList) {
              const altKey = `${siswa.id}_${targetTp.id}_${altSem.id}`;
              const altC = nilaiCountMap.get(altKey) || 0;
              if (altC > countNilai) {
                countNilai = altC;
                countSumatif = sumatifCountMap.get(altKey) || 0;
              }
            }
          }

          // Sinkronisasi dengan mapelCount aktif jika semester ini adalah semester yang sedang dibuka di Leger
          if (targetTp.id === params.tahun_pelajaran_id && (semGanjil.id === params.semester_id || semGenap?.id !== params.semester_id)) {
            if (mapelCount > countNilai) {
              countNilai = mapelCount;
            }
          }

          const hasNilai = countNilai > 0;
          let label = hasNilai ? `Tersedia (${countNilai} Mapel)` : 'Belum ada nilai';
          if (!hasNilai && isSiswaPindahan && t < currentTingkatVal) {
            label = 'Siswa Pindahan (Nilai asal belum diinput)';
          }

          riwayatSemester.push({
            semesterNumber: semNumGanjil,
            semesterNama: `Semester ${semNumGanjil} (Ganjil)`,
            tingkatLabel: `Kelas ${t}`,
            tahunPelajaranTahun: targetTp.tahun,
            tahunPelajaranId: targetTp.id,
            semesterId: semGanjil.id,
            hasNilaiRapor: hasNilai,
            hasNilaiSumatif: countSumatif > 0,
            totalMapelDinilai: countNilai,
            statusLabel: label,
          });
        }

        // 2. Semester Genap
        if (semGenap) {
          const keyGenap = `${siswa.id}_${targetTp.id}_${semGenap.id}`;
          let countNilai = nilaiCountMap.get(keyGenap) || 0;
          let countSumatif = sumatifCountMap.get(keyGenap) || 0;

          // Fail-safe: jika ada semester genap lain di targetTp yang memuat nilai siswa ini
          if (countNilai === 0) {
            const altGenapList = allTenantSem.filter(
              (s) => s.tahun_pelajaran_id === targetTp.id &&
                ((s.nama_semester || '').toLowerCase().includes('genap') || (s.nama_semester || '').includes('2'))
            );
            for (const altSem of altGenapList) {
              const altKey = `${siswa.id}_${targetTp.id}_${altSem.id}`;
              const altC = nilaiCountMap.get(altKey) || 0;
              if (altC > countNilai) {
                countNilai = altC;
                countSumatif = sumatifCountMap.get(altKey) || 0;
              }
            }
          }

          // Sinkronisasi dengan mapelCount aktif jika semester Genap sedang dibuka di Leger
          if (targetTp.id === params.tahun_pelajaran_id && semGenap.id === params.semester_id) {
            if (mapelCount > countNilai) {
              countNilai = mapelCount;
            }
          }

          const hasNilai = countNilai > 0;
          let label = hasNilai ? `Tersedia (${countNilai} Mapel)` : 'Belum ada nilai';
          if (!hasNilai && isSiswaPindahan && t < currentTingkatVal) {
            label = 'Siswa Pindahan (Nilai asal belum diinput)';
          }

          riwayatSemester.push({
            semesterNumber: semNumGenap,
            semesterNama: `Semester ${semNumGenap} (Genap)`,
            tingkatLabel: `Kelas ${t}`,
            tahunPelajaranTahun: targetTp.tahun,
            tahunPelajaranId: targetTp.id,
            semesterId: semGenap.id,
            hasNilaiRapor: hasNilai,
            hasNilaiSumatif: countSumatif > 0,
            totalMapelDinilai: countNilai,
            statusLabel: label,
          });
        }
      }

      return {
        id: siswa.id,
        nama_siswa: siswa.nama_siswa,
        nis: siswa.nis,
        nisn: siswa.nisn || '',
        sekolah_asal: siswa.sekolah_asal || null,
        is_pindahan: isSiswaPindahan,
        grades,
        gradeDetails,
        ekskul_1: ekskul1,
        ekskul_2: ekskul2,
        total: totalScore,
        rata_rata: averageScore,
        sakit: raporRec?.sakit || 0,
        izin: raporRec?.izin || 0,
        alpa: raporRec?.alpa || 0,
        catatan_wali: raporRec?.catatan_wali || '',
        keputusan_transisi: raporRec?.keputusan_transisi || '',
        catatan_kokurikuler: kokurikulerMap.get(siswa.id) || '',
        referensi_absensi_harian: refPresensi,
        dokumen_eligibility: dokumenEligibility,
        pkl_readiness: pklReadiness,
        riwayat_semester: riwayatSemester,
        rank: 0,
      };
    });

    studentsData.sort((a, b) => b.total - a.total);
    studentsData.forEach((student, index) => {
      student.rank = index + 1;
    });

    const studentsSortedByName = [...studentsData].sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

    // Bangun daftar Periode Leger Lintas Tahun Pelajaran (Riwayat Angkatan Cohort + Arsip Kelas pada TP lampau)
    const riwayatLeger: Array<{
      key: string;
      source: 'COHORT' | 'CLASS_ARCHIVE';
      semesterNumber?: number;
      semesterNama: string;
      semesterLabel: string;
      tingkatLabel?: string;
      tahunPelajaranId: string;
      tahunPelajaranTahun: string;
      semesterId: string;
      kelasId: string;
      kelasNama: string;
      siswaDinilaiCount: number;
      hasData: boolean;
      isCurrent: boolean;
    }> = [];
    const seenLegerKeys = new Set<string>();
    const currentCohortTingkatVal = tingkatNum || tingkatMin;
    const studentsWithActiveScoreCount = studentsData.filter((s) => s.total > 0).length;

    for (let t = tingkatMin; t <= currentCohortTingkatVal; t++) {
      const diffYears = currentCohortTingkatVal - t;
      const tpIdx = currentTpIndex - diffYears;
      if (tpIdx < 0 || tpIdx >= allTenantTp.length) continue;

      const targetTp = allTenantTp[tpIdx];
      const semIndexBase = (t - tingkatMin) * 2;
      const semNumGanjil = semIndexBase + 1;
      const semNumGenap = semIndexBase + 2;

      const semGanjil =
        allTenantSem.find(
          (s) =>
            s.tahun_pelajaran_id === targetTp.id &&
            ((s.nama_semester || '').toLowerCase().includes('ganjil') || (s.nama_semester || '').includes('1'))
        ) ||
        allTenantSem.find((s) => s.tahun_pelajaran_id === targetTp.id) ||
        fallbackSemGanjil;

      const semGenap =
        allTenantSem.find(
          (s) =>
            s.tahun_pelajaran_id === targetTp.id &&
            ((s.nama_semester || '').toLowerCase().includes('genap') || (s.nama_semester || '').includes('2'))
        ) ||
        allTenantSem.find((s) => s.tahun_pelajaran_id === targetTp.id && s.id !== semGanjil?.id) ||
        fallbackSemGenap;

      const pushCohortPeriod = (semObj: typeof semGanjil | undefined, semNum: number, semTypeLabel: 'Ganjil' | 'Genap') => {
        if (!semObj) return;
        const isCurrentPeriod = targetTp.id === params.tahun_pelajaran_id && semObj.id === params.semester_id;
        const periodHistKelas = isCurrentPeriod
          ? { kelasId: kelas.id, kelasNama: kelas.nama_kelas }
          : pickDominantKelas(periodKelasCounts.get(`${targetTp.id}_${semObj.id}`)) ||
            pickDominantKelas(tpKelasCounts.get(targetTp.id)) || {
              kelasId: kelas.id,
              kelasNama: kelas.nama_kelas,
            };

        const pKey = `${targetTp.id}_${semObj.id}`;
        let siswaCount = periodStudentNilaiCountMap.get(pKey) || 0;
        if (isCurrentPeriod && studentsWithActiveScoreCount > siswaCount) {
          siswaCount = studentsWithActiveScoreCount;
        }

        const uniqueKey = `${periodHistKelas.kelasId}::${targetTp.id}::${semObj.id}`;
        if (seenLegerKeys.has(uniqueKey)) return;
        seenLegerKeys.add(uniqueKey);

        riwayatLeger.push({
          key: uniqueKey,
          source: 'COHORT',
          semesterNumber: semNum,
          semesterNama: `Semester ${semNum} (${semTypeLabel})`,
          semesterLabel: semObj.nama_semester || semTypeLabel,
          tingkatLabel: `Kelas ${t}`,
          tahunPelajaranId: targetTp.id,
          tahunPelajaranTahun: targetTp.tahun,
          semesterId: semObj.id,
          kelasId: periodHistKelas.kelasId,
          kelasNama: periodHistKelas.kelasNama,
          siswaDinilaiCount: siswaCount,
          hasData: siswaCount > 0 || isCurrentPeriod,
          isCurrent: isCurrentPeriod,
        });
      };

      pushCohortPeriod(semGanjil, semNumGanjil, 'Ganjil');
      pushCohortPeriod(semGenap, semNumGenap, 'Genap');
    }

    // Bagian B: Arsip rombel yang sama di TP sebelumnya (mis. XI AK 1 tahun ajaran lalu)
    for (let idx = 0; idx < currentTpIndex; idx++) {
      const pastTp = allTenantTp[idx];
      if (!pastTp) continue;
      const semsInTp = allTenantSem.filter((s) => s.tahun_pelajaran_id === pastTp.id);
      for (const sItem of semsInTp) {
        const archiveCnt = classArchiveCountMap.get(`${pastTp.id}_${sItem.id}`) || 0;
        if (archiveCnt <= 0) continue;
        const uniqueKey = `${kelas.id}::${pastTp.id}::${sItem.id}`;
        if (seenLegerKeys.has(uniqueKey)) continue;
        seenLegerKeys.add(uniqueKey);

        riwayatLeger.push({
          key: uniqueKey,
          source: 'CLASS_ARCHIVE',
          semesterNama: sItem.nama_semester || 'Semester',
          semesterLabel: sItem.nama_semester || 'Semester',
          tahunPelajaranId: pastTp.id,
          tahunPelajaranTahun: pastTp.tahun,
          semesterId: sItem.id,
          kelasId: kelas.id,
          kelasNama: kelas.nama_kelas,
          siswaDinilaiCount: archiveCnt,
          hasData: true,
          isCurrent: false,
        });
      }
    }

    return {
      kelas: { id: kelas.id, nama_kelas: kelas.nama_kelas, tingkat: kelas.tingkat },
      tahun_pelajaran: { id: tp.id, tahun: tp.tahun },
      semester: { id: sem.id, nama_semester: sem.nama_semester },
      jenjang_info: {
        jenjang: rawJenjang,
        is_smk: isJenjangSmk,
        durasi_smk: sekolahRes?.durasi_smk || '3_TAHUN',
        tingkat_min: tingkatMin,
        tingkat_max: tingkatMax,
      },
      mapel_list: mapelList,
      students: studentsSortedByName,
      riwayat_leger: riwayatLeger,
      walas: {
        nama: walasNama,
        nip: walasNip,
      },
    };
      },
      CACHE_TTL.DASHBOARD
    );
  }

  static async exportLegerExcel(
    tenantId: string,
    params: {
      kelas_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
    }
  ) {
    const XLSX = require('xlsx');
    const data = await this.getLegerData(tenantId, params);

    const headers = ['No', 'NIS', 'NISN', 'Nama Siswa'];
    data.mapel_list.forEach((m) => {
      headers.push(`${m.nama_mapel} (KKM: ${m.kkm})`);
    });
    headers.push('Total', 'Rata-rata', 'Ranking');

    const rows = data.students.map((student, index) => {
      const rowData: Record<string, any> = {
        'No': index + 1,
        'NIS': student.nis,
        'NISN': student.nisn,
        'Nama Siswa': student.nama_siswa,
      };

      data.mapel_list.forEach((m) => {
        const score = student.grades[m.id] || 0;
        rowData[`${m.nama_mapel} (KKM: ${m.kkm})`] = score > 0 ? score : '-';
      });

      rowData['Total'] = student.total;
      rowData['Rata-rata'] = student.rata_rata;
      rowData['Ranking'] = student.rank;

      return rowData;
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows, { header: headers });

    XLSX.utils.book_append_sheet(wb, ws, 'Leger Nilai');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const filename = `leger_${data.kelas.nama_kelas}_${data.tahun_pelajaran.tahun.replace('/', '-')}_semester_${data.semester.nama_semester}.xlsx`.replace(/\s+/g, '_');

    return {
      filename,
      buffer,
    };
  }

  static async getTranskripNilaiSiswa(tenantId: string, siswaId: string) {
    const cacheKey = CACHE_KEYS.ACADEMIC.TRANSKRIP(tenantId, siswaId);

    return await cacheService.getOrSet(
      cacheKey,
      async () => {
        // 1. Dapatkan Matriks Nilai Lintas Semester (SSOT Multi-Tenant & Multi-Jenjang)
        const matrixResult = await nilaiMatrixService.getStudentMultiSemesterMatrix(tenantId, {
          siswa_id: siswaId,
        });

        // 2. Fetch Siswa Lengkap dengan Jurusan & Kelas
        const siswa = await prisma.siswa.findFirst({
          where: { id: siswaId, tenant_id: tenantId },
          include: {
            Kelas: {
              include: {
                Jurusan: true,
              },
            },
          },
        });

        if (!siswa) {
          throw new Error('Siswa tidak ditemukan atau akses lintas tenant ditolak');
        }

        // 3. Fetch SKL, UKK, & PKL
        const [skl, ukk, pkl] = await Promise.all([
          prisma.kelulusanSiswa.findFirst({ where: { tenant_id: tenantId, siswa_id: siswaId } }),
          prisma.sertifikatUkk.findFirst({ where: { tenant_id: tenantId, siswa_id: siswaId } }),
          prisma.siswaPkl.findFirst({
            where: { tenant_id: tenantId, siswa_id: siswaId },
            orderBy: { created_at: 'desc' },
          }),
        ]);

        // 4. Hitung Rata-Rata Kumulatif Ijazah (GPA) dari Seluruh Mapel yang Memiliki Nilai
        let grandTotal = 0;
        let totalMapelWithScores = 0;

        const transkripList = matrixResult.matrix.map((row: any) => {
          if (row.rata_rata !== null && row.rata_rata > 0) {
            grandTotal += row.rata_rata;
            totalMapelWithScores++;
          }

          const semesterScores: Record<string, number | null> = {};
          matrixResult.headers.forEach((h: any) => {
            semesterScores[h.label] = row.scores[h.index]?.nilai ?? null;
          });

          const lowerName = (row.nama_mapel || '').toLowerCase();
          const lowerKode = (row.kode_mapel || '').toLowerCase();
          const isKejuruan =
            lowerName.includes('kejuruan') ||
            lowerName.includes('konsentrasi') ||
            lowerName.includes('kreatif') ||
            lowerName.includes('kewirausahaan') ||
            lowerName.includes('praktik kerja') ||
            lowerName.includes('dasar') ||
            lowerName.includes('matematika') ||
            lowerName.includes('inggris') ||
            lowerName.includes('informatika') ||
            lowerName.includes('ipas') ||
            lowerName.includes('pilihan') ||
            /(^|[^a-z])(pkk|pkl|ddpk|kk|mpp)([^a-z]|$)/.test(lowerName) ||
            /^(pkk|pkl|ddpk|kk|mpp)/i.test(lowerKode) ||
            lowerName.includes('cnc') ||
            lowerName.includes('gerinda') ||
            lowerName.includes('gtmf') ||
            lowerName.includes('tjkt') ||
            lowerName.includes('mesin');

          return {
            mapel_id: row.mapel_id,
            mapel_name: row.nama_mapel,
            kode_mapel: row.kode_mapel || 'N/A',
            kelompok_mapel: isKejuruan ? 'B (KEJURUAN)' : 'A (UMUM)',
            nilai_per_semester: semesterScores,
            scores: row.scores,
            rata_rata_mapel: row.rata_rata ?? 0,
            has_red: row.has_red,
            red_semesters: row.red_semesters,
          };
        });

        const gpaKumulatif = totalMapelWithScores > 0 ? Number((grandTotal / totalMapelWithScores).toFixed(2)) : 0;
        const isClean = matrixResult.diagnostics.total_mapel_merah === 0;

        return {
          siswa: {
            id: siswa.id,
            nama_siswa: siswa.nama_siswa,
            nis: siswa.nis,
            nisn: siswa.nisn || '',
            tempat_lahir: (siswa as any).tempat_lahir || '-',
            tanggal_lahir: (siswa as any).tanggal_lahir || null,
            kelas: siswa.Kelas?.nama_kelas || '—',
            jurusan: (siswa.Kelas as any)?.Jurusan?.nama_jurusan || 'Teknik Pemesinan',
            program_keahlian: (siswa.Kelas as any)?.Jurusan?.nama_jurusan || 'Teknik Mesin',
          },
          headers: matrixResult.headers,
          matrix: matrixResult.matrix,
          mata_pelajaran: transkripList,
          transkrip: transkripList, // Kompatibel dengan TranskripModal lama
          ringkasan: {
            rata_rata_ijazah: gpaKumulatif,
            total_mapel: transkripList.length,
            total_mapel_merah: matrixResult.diagnostics.total_mapel_merah,
            is_eligible_kelulusan: isClean && totalMapelWithScores > 0,
            status_kelulusan: skl?.status_kelulusan || (isClean && totalMapelWithScores > 0 ? 'MEMENUHI KRITERIA' : 'PERLU PERBAIKAN'),
            nomor_ijazah: (skl as any)?.nomor_ijazah || '-',
            nilai_ukk: ukk ? {
              nomor_sertifikat: ukk.nomor_sertifikat,
              nilai_praktik: ukk.nilai_praktik,
              nilai_teori: ukk.nilai_teori,
              predikat: ukk.predikat,
              asesor_eksternal: ukk.asesor_eksternal,
            } : null,
            nilai_pkl: pkl ? {
              nomor_sertifikat: pkl.nomor_sertifikat,
              nilai_akhir: pkl.nilai_akhir_pkl,
              predikat: pkl.predikat_pkl,
              instruktur: pkl.instruktur_nama,
            } : null,
          },
          rata_rata_ijazah_kumulatif: gpaKumulatif,
          skl_summary: skl ? { nomor_skl: skl.nomor_skl, status: skl.status_kelulusan, rata_rata: skl.rata_rata_nilai } : null,
          ukk_summary: ukk ? { nomor_sertifikat: ukk.nomor_sertifikat, predikat: ukk.predikat, nilai_praktik: ukk.nilai_praktik } : null,
          pkl_summary: pkl ? { nomor_sertifikat: pkl.nomor_sertifikat, predikat: pkl.predikat_pkl, nilai_akhir: pkl.nilai_akhir_pkl } : null,
        };
      },
      CACHE_TTL.DASHBOARD
    );
  }

  // === RAPOR SETTINGS & REFERENSI PERSURATAN (SCOPED TO ACADEMIC CONTEXT) ===
  static async getSettings(
    tenantId: string,
    params?: { tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    let tpId = params?.tahun_pelajaran_id;
    let semId = params?.semester_id;

    let tp = null;
    if (tpId) {
      tp = await prisma.tahunPelajaran.findFirst({
        where: { id: tpId, tenant_id: tenantId },
      });
    } else {
      tp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
      });
      tpId = tp?.id;
    }

    const tpYearStr = tp?.tahun || '2025/2026';
    const matchYear = tpYearStr.match(/^(\d{4})/);
    const startYear = matchYear ? parseInt(matchYear[1], 10) : 2025;

    // Detect Ganjil & Genap semesters for this TP
    let ganjilSem: any = null;
    let genapSem: any = null;
    if (tpId) {
      const semesters = await prisma.semester.findMany({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tpId },
        orderBy: { created_at: 'asc' },
      });
      ganjilSem = semesters.find(s => 
        (s.nama_semester || '').toLowerCase().includes('ganjil') || 
        (s.nama_semester || '').includes('1')
      ) || semesters[0] || null;

      genapSem = semesters.find(s => 
        (s.nama_semester || '').toLowerCase().includes('genap') || 
        (s.nama_semester || '').includes('2')
      ) || (semesters.length > 1 ? semesters[1] : null);
    }

    const ganjilId = ganjilSem?.id;
    const genapId = genapSem?.id;

    const cacheKey = `rapor:${tenantId}:settings:${tpId || 'all'}:${semId || 'all'}`;

    return await cacheService.getOrSet(
      cacheKey,
      async () => {
        // High-performance query: Batch load relational RaporSetting + legacy Config in parallel
        const [sekolah, allConfigs, raporSettingRows] = await Promise.all([
          prisma.sekolah.findFirst({ where: { tenant_id: tenantId } }),
          prisma.config.findMany({ where: { tenant_id: tenantId } }),
          prisma.raporSetting.findMany({
            where: { tenant_id: tenantId, ...(tpId ? { tahun_pelajaran_id: tpId } : {}) },
          }),
        ]);

        const settingBySem = new Map<string, (typeof raporSettingRows)[number]>();
        raporSettingRows.forEach((r) => {
          settingBySem.set(r.semester_id, r);
        });
        const activeRow = (semId ? settingBySem.get(semId) : undefined) || raporSettingRows[0];
        const ganjilRow = ganjilId ? settingBySem.get(ganjilId) : undefined;
        const genapRow = genapId ? settingBySem.get(genapId) : undefined;

        const cfgMap = new Map<string, string>();
        allConfigs.forEach((c) => {
          if (c.key && c.value !== null && c.value !== undefined) {
            cfgMap.set(c.key, c.value);
          }
        });

        const getCfg = (k?: string | null) => (k ? cfgMap.get(k) : undefined);

        const tempatTerbitCfgVal =
          activeRow?.tempat_terbit ||
          (tpId ? getCfg(`RAPOR_TEMPAT_TERBIT_${tpId}`) : undefined) ||
          (!tpId ? getCfg('RAPOR_TEMPAT_TERBIT') : undefined);
        let tanggalRaporCfgVal = activeRow?.tanggal_rapor || ((tpId && semId) ? getCfg(`RAPOR_TANGGAL_RAPOR_${tpId}_${semId}`) : undefined);
        let tanggalP5CfgVal = activeRow?.tanggal_rapor_p5 || ((tpId && semId) ? getCfg(`RAPOR_TANGGAL_P5_${tpId}_${semId}`) : undefined);
        let tanggalPtsCfgVal = activeRow?.tanggal_rapor_pts || ((tpId && semId) ? getCfg(`RAPOR_TANGGAL_PTS_${tpId}_${semId}`) : undefined);
        let tanggalPlenoCfgVal = activeRow?.tanggal_pleno || ((tpId && semId) ? getCfg(`RAPOR_TANGGAL_PLENO_${tpId}_${semId}`) : undefined);

        // Ganjil
        let raporGanjilCfgVal =
          ganjilRow?.tanggal_rapor ||
          ((tpId && ganjilId) ? getCfg(`RAPOR_TANGGAL_RAPOR_${tpId}_${ganjilId}`) : undefined) ||
          (tpId ? getCfg(`RAPOR_TANGGAL_RAPOR_${tpId}_ganjil`) : undefined);
        let p5GanjilCfgVal =
          ganjilRow?.tanggal_rapor_p5 ||
          ((tpId && ganjilId) ? getCfg(`RAPOR_TANGGAL_P5_${tpId}_${ganjilId}`) : undefined) ||
          (tpId ? getCfg(`RAPOR_TANGGAL_P5_${tpId}_ganjil`) : undefined);
        let ptsGanjilCfgVal =
          ganjilRow?.tanggal_rapor_pts ||
          ((tpId && ganjilId) ? getCfg(`RAPOR_TANGGAL_PTS_${tpId}_${ganjilId}`) : undefined) ||
          (tpId ? getCfg(`RAPOR_TANGGAL_PTS_${tpId}_ganjil`) : undefined);

        // Genap
        let raporGenapCfgVal =
          genapRow?.tanggal_rapor ||
          ((tpId && genapId) ? getCfg(`RAPOR_TANGGAL_RAPOR_${tpId}_${genapId}`) : undefined) ||
          (tpId ? getCfg(`RAPOR_TANGGAL_RAPOR_${tpId}_genap`) : undefined);
        let p5GenapCfgVal =
          genapRow?.tanggal_rapor_p5 ||
          ((tpId && genapId) ? getCfg(`RAPOR_TANGGAL_P5_${tpId}_${genapId}`) : undefined) ||
          (tpId ? getCfg(`RAPOR_TANGGAL_P5_${tpId}_genap`) : undefined);
        let ptsGenapCfgVal =
          genapRow?.tanggal_rapor_pts ||
          ((tpId && genapId) ? getCfg(`RAPOR_TANGGAL_PTS_${tpId}_${genapId}`) : undefined) ||
          (tpId ? getCfg(`RAPOR_TANGGAL_PTS_${tpId}_genap`) : undefined);
        let plenoGenapCfgVal =
          genapRow?.tanggal_pleno ||
          ((tpId && genapId) ? getCfg(`RAPOR_TANGGAL_PLENO_${tpId}_${genapId}`) : undefined) ||
          (tpId ? getCfg(`RAPOR_TANGGAL_PLENO_${tpId}_genap`) : undefined);
        let kelulusanCfgVal = activeRow?.tanggal_kelulusan || (tpId ? getCfg(`RAPOR_TANGGAL_KELULUSAN_${tpId}`) : undefined);

        // Global fallback HANYA diizinkan bila dipanggil tanpa konteks tahun_pelajaran_id (!tpId)
        if (!tpId) {
          if (!raporGanjilCfgVal) raporGanjilCfgVal = getCfg('RAPOR_TANGGAL_RAPOR_GANJIL');
          if (!raporGenapCfgVal) raporGenapCfgVal = getCfg('RAPOR_TANGGAL_RAPOR_GENAP');
          if (!kelulusanCfgVal) kelulusanCfgVal = getCfg('RAPOR_TANGGAL_KELULUSAN');
        }

        // Smart Academic Fallback if still empty: authentic end-of-semester calendar per tahun pelajaran
        if (!raporGanjilCfgVal) raporGanjilCfgVal = `${startYear}-12-22`;
        if (!raporGenapCfgVal) raporGenapCfgVal = `${startYear + 1}-06-24`;

        if (!tanggalRaporCfgVal) {
          tanggalRaporCfgVal = (semId === genapId) ? raporGenapCfgVal : raporGanjilCfgVal;
        }

        // Pejabat
        const kepsekStatusCfgVal = activeRow?.kepsek_status || (tpId ? getCfg(`RAPOR_KEPSEK_STATUS_${tpId}`) : undefined);
        const kepsekNamaCfgVal = activeRow?.kepsek_nama || (tpId ? getCfg(`RAPOR_KEPSEK_NAMA_${tpId}`) : undefined);
        const kepsekNipCfgVal = activeRow?.kepsek_nip || (tpId ? getCfg(`RAPOR_KEPSEK_NIP_${tpId}`) : undefined);

        // Format (TP-scoped; zero global/cross-TP bleed when tpId is present)
        const kertasTpCfgVal = activeRow?.ukuran_kertas || (tpId ? getCfg(`RAPOR_UKURAN_KERTAS_${tpId}`) : undefined);
        const kopTpCfgVal = activeRow ? String(activeRow.tampilkan_kop) : (tpId ? getCfg(`RAPOR_TAMPILKAN_KOP_${tpId}`) : undefined);
        const qrTpCfgVal = activeRow ? String(activeRow.tampilkan_qr) : (tpId ? getCfg(`RAPOR_TAMPILKAN_QR_${tpId}`) : undefined);
        const kokurikulerTpCfgVal = activeRow ? String(activeRow.tampilkan_kokurikuler) : (tpId ? getCfg(`RAPOR_SHOW_KOKURIKULER_${tpId}`) : undefined);
        const modeCetakTpCfgVal = activeRow?.mode_cetak_rapor || (tpId ? getCfg(`RAPOR_MODE_CETAK_${tpId}`) : undefined);
        const sumberNilaiTpCfgVal = activeRow?.sumber_nilai_rapor || (tpId ? getCfg(`RAPOR_SUMBER_NILAI_${tpId}`) : undefined);

        // Format (Global Fallback HANYA bila !tpId)
        const kertasGlobalCfgVal = !tpId ? getCfg('RAPOR_UKURAN_KERTAS') : undefined;
        const kopGlobalCfgVal = !tpId ? getCfg('RAPOR_TAMPILKAN_KOP') : undefined;
        const qrGlobalCfgVal = !tpId ? getCfg('RAPOR_TAMPILKAN_QR') : undefined;
        const kokurikulerGlobalCfgVal = !tpId ? getCfg('RAPOR_SHOW_KOKURIKULER') : undefined;
        const modeCetakGlobalCfgVal = !tpId ? getCfg('RAPOR_MODE_CETAK') : undefined;
        const sumberNilaiGlobalCfgVal = !tpId ? getCfg('RAPOR_SUMBER_NILAI') : undefined;

        const resolvedUkuranKertas = (kertasTpCfgVal || kertasGlobalCfgVal || 'A4') as 'A4' | 'F4';
        const resolvedTampilkanKop = kopTpCfgVal ? kopTpCfgVal === 'true' : (kopGlobalCfgVal ? kopGlobalCfgVal === 'true' : true);
        const resolvedTampilkanQr = qrTpCfgVal ? qrTpCfgVal === 'true' : (qrGlobalCfgVal ? qrGlobalCfgVal === 'true' : true);

        let resolvedTampilkanKokurikuler: boolean;
        if (kokurikulerTpCfgVal !== undefined) {
          resolvedTampilkanKokurikuler = kokurikulerTpCfgVal === 'true';
        } else if (kokurikulerGlobalCfgVal !== undefined) {
          resolvedTampilkanKokurikuler = kokurikulerGlobalCfgVal === 'true';
        } else {
          // Smart Academic Default: <= 2024/2025 is false (tanpa kokurikuler), >= 2025/2026 is true
          resolvedTampilkanKokurikuler = startYear >= 2025;
        }

        let resolvedModeCetakRapor: 'CP_ONLY' | 'SUMATIF_AND_CP' | 'SUMATIF_ONLY';
        if (modeCetakTpCfgVal) {
          resolvedModeCetakRapor = modeCetakTpCfgVal as any;
        } else if (modeCetakGlobalCfgVal) {
          resolvedModeCetakRapor = modeCetakGlobalCfgVal as any;
        } else {
          // Smart Academic Default: 2023 & 2024 = SUMATIF_AND_CP. Tahun lainnya = CP_ONLY
          resolvedModeCetakRapor = (startYear === 2023 || startYear === 2024) ? 'SUMATIF_AND_CP' : 'CP_ONLY';
        }

        // Turunan otomatis dari mode cetak: aktifkan sumatif jika bukan CP_ONLY
        const resolvedAktifkanSumatifArsip = resolvedModeCetakRapor !== 'CP_ONLY';

        let resolvedSumberNilaiRapor: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
        if (sumberNilaiTpCfgVal) {
          resolvedSumberNilaiRapor = sumberNilaiTpCfgVal as any;
        } else if (sumberNilaiGlobalCfgVal) {
          resolvedSumberNilaiRapor = sumberNilaiGlobalCfgVal as any;
        } else {
          // Smart Academic Default: <= 2023 adalah rapor legacy manual -> MURNI_CP_MANUAL
          resolvedSumberNilaiRapor = startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF';
        }

        return {
          tahun_pelajaran_id: tpId || null,
          semester_id: semId || null,
          tempat_terbit: tempatTerbitCfgVal || sekolah?.kota || 'Purwakarta',
          tanggal_rapor: tanggalRaporCfgVal || '',
          tanggal_rapor_p5: tanggalP5CfgVal || '',
          tanggal_rapor_pts: tanggalPtsCfgVal || '',
          tanggal_pleno: tanggalPlenoCfgVal || '',

          // Explicit Ganjil & Genap
          ganjil_semester_id: ganjilId || null,
          genap_semester_id: genapId || null,
          tanggal_rapor_ganjil: raporGanjilCfgVal || '',
          tanggal_p5_ganjil: p5GanjilCfgVal || '',
          tanggal_pts_ganjil: ptsGanjilCfgVal || '',
          tanggal_rapor_genap: raporGenapCfgVal || '',
          tanggal_p5_genap: p5GenapCfgVal || '',
          tanggal_pts_genap: ptsGenapCfgVal || '',
          tanggal_pleno_genap: plenoGenapCfgVal || '',
          tanggal_kelulusan: kelulusanCfgVal || '',

          kepsek_status: (kepsekStatusCfgVal || 'DEFINITIF') as 'DEFINITIF' | 'PLT',
          kepsek_nama: kepsekNamaCfgVal || sekolah?.kepala_sekolah || '',
          kepsek_nip: kepsekNipCfgVal || sekolah?.nip_kepala || '',
          ukuran_kertas: resolvedUkuranKertas,
          tampilkan_kop: resolvedTampilkanKop,
          tampilkan_qr: resolvedTampilkanQr,
          tampilkan_kokurikuler: resolvedTampilkanKokurikuler,
          kokurikuler_per_tingkat: (() => {
            if (activeRow?.kokurikuler_per_tingkat && typeof activeRow.kokurikuler_per_tingkat === 'object') {
              return activeRow.kokurikuler_per_tingkat as Record<string, string>;
            }
            const rawJson = tpId ? getCfg(`RAPOR_KOKURIKULER_PER_TINGKAT_${tpId}`) : undefined;
            if (rawJson) {
              try {
                return JSON.parse(rawJson);
              } catch {
                return null;
              }
            }
            return null;
          })(),
          aktifkan_sumatif_arsip: resolvedAktifkanSumatifArsip,
          mode_cetak_rapor: resolvedModeCetakRapor,
          sumber_nilai_rapor: resolvedSumberNilaiRapor,
        };
      },
      CACHE_TTL.SEMI_STATIC
    );
  }

  /**
   * Mengambil ringkasan pengaturan rapor untuk SELURUH tahun pelajaran (Tabel Slot Rekapitulasi)
   */
  static async getAllSettingsSummary(tenantId: string) {
    const [tpList, allConfigs, sekolah, allRaporSettings, allSemesters] = await Promise.all([
      prisma.tahunPelajaran.findMany({
        where: { tenant_id: tenantId },
        orderBy: { tahun: 'desc' },
      }),
      prisma.config.findMany({
        where: {
          tenant_id: tenantId,
          key: { startsWith: 'RAPOR_' },
        },
      }),
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId } }),
      prisma.raporSetting.findMany({
        where: { tenant_id: tenantId },
      }),
      prisma.semester.findMany({
        where: { tenant_id: tenantId },
        orderBy: { created_at: 'asc' },
      }),
    ]);

    const configMap = new Map<string, string>();
    allConfigs.forEach((c) => {
      if (c.key && c.value !== null && c.value !== undefined) {
        configMap.set(c.key, c.value);
      }
    });

    const semestersByTp = new Map<string, (typeof allSemesters)>();
    allSemesters.forEach((s) => {
      const list = semestersByTp.get(s.tahun_pelajaran_id) || [];
      list.push(s);
      semestersByTp.set(s.tahun_pelajaran_id, list);
    });

    const settingsByTp = new Map<string, (typeof allRaporSettings)>();
    const settingByTpSem = new Map<string, (typeof allRaporSettings)[number]>();
    allRaporSettings.forEach((r) => {
      const list = settingsByTp.get(r.tahun_pelajaran_id) || [];
      list.push(r);
      settingsByTp.set(r.tahun_pelajaran_id, list);
      settingByTpSem.set(`${r.tahun_pelajaran_id}:${r.semester_id}`, r);
    });

    return tpList.map((tp) => {
      const tpId = tp.id;
      const matchYear = (tp.tahun || '').match(/^(\d{4})/);
      const startYear = matchYear ? parseInt(matchYear[1], 10) : 2025;

      const tpSemesters = semestersByTp.get(tpId) || [];
      const ganjilSem =
        tpSemesters.find(
          (s) => (s.nama_semester || '').toLowerCase().includes('ganjil') || (s.nama_semester || '').includes('1')
        ) ||
        tpSemesters[0] ||
        null;
      const genapSem =
        tpSemesters.find(
          (s) => (s.nama_semester || '').toLowerCase().includes('genap') || (s.nama_semester || '').includes('2')
        ) ||
        (tpSemesters.length > 1 ? tpSemesters[1] : null);

      const ganjilRow = ganjilSem ? settingByTpSem.get(`${tpId}:${ganjilSem.id}`) : undefined;
      const genapRow = genapSem ? settingByTpSem.get(`${tpId}:${genapSem.id}`) : undefined;
      const tpRows = settingsByTp.get(tpId) || [];
      const tpRow = ganjilRow || genapRow || tpRows[0];

      const tpTempat = configMap.get(`RAPOR_TEMPAT_TERBIT_${tpId}`);
      const tpGanjil =
        (ganjilSem ? configMap.get(`RAPOR_TANGGAL_RAPOR_${tpId}_${ganjilSem.id}`) : undefined) ||
        configMap.get(`RAPOR_TANGGAL_RAPOR_${tpId}_ganjil`);
      const tpGenap =
        (genapSem ? configMap.get(`RAPOR_TANGGAL_RAPOR_${tpId}_${genapSem.id}`) : undefined) ||
        configMap.get(`RAPOR_TANGGAL_RAPOR_${tpId}_genap`);
      const tpP5Ganjil =
        (ganjilSem ? configMap.get(`RAPOR_TANGGAL_P5_${tpId}_${ganjilSem.id}`) : undefined) ||
        configMap.get(`RAPOR_TANGGAL_P5_${tpId}_ganjil`);
      const tpP5Genap =
        (genapSem ? configMap.get(`RAPOR_TANGGAL_P5_${tpId}_${genapSem.id}`) : undefined) ||
        configMap.get(`RAPOR_TANGGAL_P5_${tpId}_genap`);
      const tpPtsGanjil =
        (ganjilSem ? configMap.get(`RAPOR_TANGGAL_PTS_${tpId}_${ganjilSem.id}`) : undefined) ||
        configMap.get(`RAPOR_TANGGAL_PTS_${tpId}_ganjil`);
      const tpPtsGenap =
        (genapSem ? configMap.get(`RAPOR_TANGGAL_PTS_${tpId}_${genapSem.id}`) : undefined) ||
        configMap.get(`RAPOR_TANGGAL_PTS_${tpId}_genap`);
      const tpPlenoGenap =
        (genapSem ? configMap.get(`RAPOR_TANGGAL_PLENO_${tpId}_${genapSem.id}`) : undefined) ||
        configMap.get(`RAPOR_TANGGAL_PLENO_${tpId}_genap`);
      const tpKelulusan = configMap.get(`RAPOR_TANGGAL_KELULUSAN_${tpId}`);
      const tpKepsekStatus = configMap.get(`RAPOR_KEPSEK_STATUS_${tpId}`);
      const tpKepsekNama = configMap.get(`RAPOR_KEPSEK_NAMA_${tpId}`);
      const tpKepsekNip = configMap.get(`RAPOR_KEPSEK_NIP_${tpId}`);
      const tpKertas = configMap.get(`RAPOR_UKURAN_KERTAS_${tpId}`);
      const tpKop = configMap.get(`RAPOR_TAMPILKAN_KOP_${tpId}`);
      const tpQr = configMap.get(`RAPOR_TAMPILKAN_QR_${tpId}`);
      const tpKokurikuler = configMap.get(`RAPOR_SHOW_KOKURIKULER_${tpId}`);
      const tpMode = configMap.get(`RAPOR_MODE_CETAK_${tpId}`);
      const tpSumber = configMap.get(`RAPOR_SUMBER_NILAI_${tpId}`);

      let foundTpGanjil = ganjilRow?.tanggal_rapor || tpGanjil;
      let foundTpGenap = genapRow?.tanggal_rapor || tpGenap;
      let foundTpP5Ganjil = ganjilRow?.tanggal_rapor_p5 || tpP5Ganjil;
      let foundTpP5Genap = genapRow?.tanggal_rapor_p5 || tpP5Genap;
      let foundTpPtsGanjil = ganjilRow?.tanggal_rapor_pts || tpPtsGanjil;
      let foundTpPtsGenap = genapRow?.tanggal_rapor_pts || tpPtsGenap;
      let foundTpPleno = genapRow?.tanggal_pleno || tpPlenoGenap;

      for (const [k, v] of configMap.entries()) {
        if (k.startsWith(`RAPOR_TANGGAL_RAPOR_${tpId}_`) && v) {
          if (!foundTpGanjil) foundTpGanjil = v;
          else if (!foundTpGenap && v !== foundTpGanjil) foundTpGenap = v;
        }
        if (k.startsWith(`RAPOR_TANGGAL_P5_${tpId}_`) && v) {
          if (!foundTpP5Ganjil) foundTpP5Ganjil = v;
          else if (!foundTpP5Genap && v !== foundTpP5Ganjil) foundTpP5Genap = v;
        }
        if (k.startsWith(`RAPOR_TANGGAL_PTS_${tpId}_`) && v) {
          if (!foundTpPtsGanjil) foundTpPtsGanjil = v;
          else if (!foundTpPtsGenap && v !== foundTpPtsGanjil) foundTpPtsGenap = v;
        }
        if (k.startsWith(`RAPOR_TANGGAL_PLENO_${tpId}_`) && v) {
          if (!foundTpPleno) foundTpPleno = v;
        }
      }

      const isConfigured = Boolean(
        tpRow ||
        tpTempat ||
        foundTpGanjil ||
        foundTpGenap ||
        tpKepsekNama ||
        tpKertas ||
        tpMode ||
        tpKop !== undefined ||
        tpQr !== undefined ||
        tpKokurikuler !== undefined ||
        tpSumber
      );

      const resolvedKokurikuler = tpRow
        ? Boolean(tpRow.tampilkan_kokurikuler)
        : tpKokurikuler !== undefined
        ? tpKokurikuler === 'true'
        : startYear >= 2025;

      const resolvedMode = (tpRow?.mode_cetak_rapor ||
        tpMode ||
        (startYear === 2023 || startYear === 2024 ? 'SUMATIF_AND_CP' : 'CP_ONLY')) as
        | 'CP_ONLY'
        | 'SUMATIF_AND_CP'
        | 'SUMATIF_ONLY';

      const resolvedSumber = (tpRow?.sumber_nilai_rapor ||
        tpSumber ||
        (startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF')) as
        | 'FORMULA_SUMATIF'
        | 'MURNI_CP_MANUAL';

      return {
        tahun_pelajaran_id: tpId,
        tahun_ajaran: tp.tahun,
        is_active: tp.is_active,
        is_configured: isConfigured,
        tempat_terbit: tpRow?.tempat_terbit || tpTempat || sekolah?.kota || 'Purwakarta',
        tanggal_rapor_ganjil: foundTpGanjil || '',
        tanggal_rapor_genap: foundTpGenap || '',
        tanggal_p5_ganjil: foundTpP5Ganjil || '',
        tanggal_p5_genap: foundTpP5Genap || '',
        tanggal_pts_ganjil: foundTpPtsGanjil || '',
        tanggal_pts_genap: foundTpPtsGenap || '',
        tanggal_pleno_genap: foundTpPleno || '',
        tanggal_kelulusan: tpRow?.tanggal_kelulusan || tpKelulusan || '',
        kepsek_status: (tpRow?.kepsek_status || tpKepsekStatus || 'DEFINITIF') as 'DEFINITIF' | 'PLT',
        kepsek_nama: tpRow?.kepsek_nama || tpKepsekNama || (tp.is_active ? sekolah?.kepala_sekolah || '' : ''),
        kepsek_nip: tpRow?.kepsek_nip || tpKepsekNip || (tp.is_active ? sekolah?.nip_kepala || '' : ''),
        ukuran_kertas: (tpRow?.ukuran_kertas || tpKertas || 'A4') as 'A4' | 'F4',
        tampilkan_kop: tpRow ? Boolean(tpRow.tampilkan_kop) : tpKop !== undefined ? tpKop === 'true' : true,
        tampilkan_qr: tpRow ? Boolean(tpRow.tampilkan_qr) : tpQr !== undefined ? tpQr === 'true' : true,
        tampilkan_kokurikuler: resolvedKokurikuler,
        kokurikuler_per_tingkat: (() => {
          if (tpRow?.kokurikuler_per_tingkat && typeof tpRow.kokurikuler_per_tingkat === 'object') {
            return tpRow.kokurikuler_per_tingkat as Record<string, string>;
          }
          const rawJson = configMap.get(`RAPOR_KOKURIKULER_PER_TINGKAT_${tpId}`);
          if (rawJson) {
            try {
              return JSON.parse(rawJson);
            } catch {
              return null;
            }
          }
          return null;
        })(),
        mode_cetak_rapor: resolvedMode,
        sumber_nilai_rapor: resolvedSumber,
      };
    });
  }

  static async updateSettings(
    tenantId: string,
    payload: {
      tahun_pelajaran_id?: string;
      semester_id?: string;
      tempat_terbit?: string;
      tanggal_rapor?: string;
      tanggal_rapor_p5?: string;
      tanggal_rapor_pts?: string;
      tanggal_pleno?: string;
      // Ganjil & Genap explicit
      ganjil_semester_id?: string;
      genap_semester_id?: string;
      tanggal_rapor_ganjil?: string;
      tanggal_p5_ganjil?: string;
      tanggal_pts_ganjil?: string;
      tanggal_rapor_genap?: string;
      tanggal_p5_genap?: string;
      tanggal_pts_genap?: string;
      tanggal_pleno_genap?: string;
      tanggal_kelulusan?: string;

      kepsek_status?: 'DEFINITIF' | 'PLT';
      kepsek_nama?: string;
      kepsek_nip?: string;
      ukuran_kertas?: 'A4' | 'F4';
      tampilkan_kop?: boolean;
      tampilkan_qr?: boolean;
      tampilkan_kokurikuler?: boolean;
      kokurikuler_per_tingkat?: Record<string, 'KETARUNAAN' | 'KAIH' | 'EKOLOGI' | 'MANUAL' | 'P5' | 'NONAKTIF'> | null;
      mode_cetak_rapor?: 'CP_ONLY' | 'SUMATIF_AND_CP' | 'SUMATIF_ONLY';
      sumber_nilai_rapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
    }
  ) {
    const tpId = payload.tahun_pelajaran_id;
    const semId = payload.semester_id;

    if (tpId) {
      if (payload.tempat_terbit !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_TEMPAT_TERBIT_${tpId}`, payload.tempat_terbit);
      }
      if (payload.kepsek_status !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_KEPSEK_STATUS_${tpId}`, payload.kepsek_status);
      }
      if (payload.kepsek_nama !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_KEPSEK_NAMA_${tpId}`, payload.kepsek_nama);
      }
      if (payload.kepsek_nip !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_KEPSEK_NIP_${tpId}`, payload.kepsek_nip);
      }
      if (payload.tanggal_kelulusan !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_KELULUSAN_${tpId}`, payload.tanggal_kelulusan);
      }

      // 1. Resolve Ganjil & Genap semester IDs if not provided
      let ganjilId = payload.ganjil_semester_id;
      let genapId = payload.genap_semester_id;
      if (!ganjilId || !genapId) {
        const semesters = await prisma.semester.findMany({
          where: { tenant_id: tenantId, tahun_pelajaran_id: tpId },
          orderBy: { created_at: 'asc' },
        });
        if (!ganjilId) {
          const ganjil = semesters.find(s => 
            (s.nama_semester || '').toLowerCase().includes('ganjil') || 
            (s.nama_semester || '').includes('1')
          ) || semesters[0];
          ganjilId = ganjil?.id;
        }
        if (!genapId) {
          const genap = semesters.find(s => 
            (s.nama_semester || '').toLowerCase().includes('genap') || 
            (s.nama_semester || '').includes('2')
          ) || (semesters.length > 1 ? semesters[1] : undefined);
          genapId = genap?.id;
        }
      }

      // Save Ganjil Specifics (hanya scoped per TP, jangan mencemari key global)
      if (payload.tanggal_rapor_ganjil !== undefined) {
        if (ganjilId) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_RAPOR_${tpId}_${ganjilId}`, payload.tanggal_rapor_ganjil);
        }
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_RAPOR_${tpId}_ganjil`, payload.tanggal_rapor_ganjil);
      }
      if (payload.tanggal_p5_ganjil !== undefined) {
        if (ganjilId) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_P5_${tpId}_${ganjilId}`, payload.tanggal_p5_ganjil);
        }
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_P5_${tpId}_ganjil`, payload.tanggal_p5_ganjil);
      }
      if (payload.tanggal_pts_ganjil !== undefined) {
        if (ganjilId) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_PTS_${tpId}_${ganjilId}`, payload.tanggal_pts_ganjil);
        }
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_PTS_${tpId}_ganjil`, payload.tanggal_pts_ganjil);
      }

      // Save Genap Specifics (hanya scoped per TP, jangan mencemari key global)
      if (payload.tanggal_rapor_genap !== undefined) {
        if (genapId) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_RAPOR_${tpId}_${genapId}`, payload.tanggal_rapor_genap);
        }
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_RAPOR_${tpId}_genap`, payload.tanggal_rapor_genap);
      }
      if (payload.tanggal_p5_genap !== undefined) {
        if (genapId) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_P5_${tpId}_${genapId}`, payload.tanggal_p5_genap);
        }
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_P5_${tpId}_genap`, payload.tanggal_p5_genap);
      }
      if (payload.tanggal_pts_genap !== undefined) {
        if (genapId) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_PTS_${tpId}_${genapId}`, payload.tanggal_pts_genap);
        }
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_PTS_${tpId}_genap`, payload.tanggal_pts_genap);
      }
      if (payload.tanggal_pleno_genap !== undefined) {
        if (genapId) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_PLENO_${tpId}_${genapId}`, payload.tanggal_pleno_genap);
        }
        await this.updateConfig(tenantId, `RAPOR_TANGGAL_PLENO_${tpId}_genap`, payload.tanggal_pleno_genap);
      }

      // Legacy fallback per semester_id
      if (semId) {
        if (payload.tanggal_rapor !== undefined) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_RAPOR_${tpId}_${semId}`, payload.tanggal_rapor);
        }
        if (payload.tanggal_rapor_p5 !== undefined) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_P5_${tpId}_${semId}`, payload.tanggal_rapor_p5);
        }
        if (payload.tanggal_rapor_pts !== undefined) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_PTS_${tpId}_${semId}`, payload.tanggal_rapor_pts);
        }
        if (payload.tanggal_pleno !== undefined) {
          await this.updateConfig(tenantId, `RAPOR_TANGGAL_PLENO_${tpId}_${semId}`, payload.tanggal_pleno);
        }
      }

      // Persist ke tabel relasional RaporSetting (SSOT dengan FK tahun_pelajaran_id & semester_id agar aman saat clone/restore)
      const sharedFields: Record<string, any> = {
        ...(payload.tempat_terbit !== undefined ? { tempat_terbit: payload.tempat_terbit } : {}),
        ...(payload.kepsek_status !== undefined ? { kepsek_status: payload.kepsek_status } : {}),
        ...(payload.kepsek_nama !== undefined ? { kepsek_nama: payload.kepsek_nama } : {}),
        ...(payload.kepsek_nip !== undefined ? { kepsek_nip: payload.kepsek_nip } : {}),
        ...(payload.tanggal_kelulusan !== undefined ? { tanggal_kelulusan: payload.tanggal_kelulusan } : {}),
        ...(payload.ukuran_kertas !== undefined ? { ukuran_kertas: payload.ukuran_kertas } : {}),
        ...(payload.tampilkan_kop !== undefined ? { tampilkan_kop: Boolean(payload.tampilkan_kop) } : {}),
        ...(payload.tampilkan_qr !== undefined ? { tampilkan_qr: Boolean(payload.tampilkan_qr) } : {}),
        ...(payload.tampilkan_kokurikuler !== undefined ? { tampilkan_kokurikuler: Boolean(payload.tampilkan_kokurikuler) } : {}),
        ...(payload.kokurikuler_per_tingkat !== undefined ? { kokurikuler_per_tingkat: payload.kokurikuler_per_tingkat as any } : {}),
        ...(payload.mode_cetak_rapor !== undefined ? { mode_cetak_rapor: payload.mode_cetak_rapor } : {}),
        ...(payload.sumber_nilai_rapor !== undefined ? { sumber_nilai_rapor: payload.sumber_nilai_rapor } : {}),
      };

      const upsertRaporRow = async (targetSemId: string, semFields: Record<string, any>) => {
        const data = { ...sharedFields, ...semFields };
        if (Object.keys(data).length === 0) return;
        await prisma.raporSetting.upsert({
          where: {
            tenant_id_tahun_pelajaran_id_semester_id: {
              tenant_id: tenantId,
              tahun_pelajaran_id: tpId,
              semester_id: targetSemId,
            },
          },
          update: data,
          create: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tpId,
            semester_id: targetSemId,
            ...data,
          },
        });
      };

      if (ganjilId) {
        await upsertRaporRow(ganjilId, {
          ...(payload.tanggal_rapor_ganjil !== undefined ? { tanggal_rapor: payload.tanggal_rapor_ganjil } : {}),
          ...(payload.tanggal_p5_ganjil !== undefined ? { tanggal_rapor_p5: payload.tanggal_p5_ganjil } : {}),
          ...(payload.tanggal_pts_ganjil !== undefined ? { tanggal_rapor_pts: payload.tanggal_pts_ganjil } : {}),
        });
      }
      if (genapId) {
        await upsertRaporRow(genapId, {
          ...(payload.tanggal_rapor_genap !== undefined ? { tanggal_rapor: payload.tanggal_rapor_genap } : {}),
          ...(payload.tanggal_p5_genap !== undefined ? { tanggal_rapor_p5: payload.tanggal_p5_genap } : {}),
          ...(payload.tanggal_pts_genap !== undefined ? { tanggal_rapor_pts: payload.tanggal_pts_genap } : {}),
          ...(payload.tanggal_pleno_genap !== undefined ? { tanggal_pleno: payload.tanggal_pleno_genap } : {}),
        });
      }
      if (semId && semId !== ganjilId && semId !== genapId) {
        await upsertRaporRow(semId, {
          ...(payload.tanggal_rapor !== undefined ? { tanggal_rapor: payload.tanggal_rapor } : {}),
          ...(payload.tanggal_rapor_p5 !== undefined ? { tanggal_rapor_p5: payload.tanggal_rapor_p5 } : {}),
          ...(payload.tanggal_rapor_pts !== undefined ? { tanggal_rapor_pts: payload.tanggal_rapor_pts } : {}),
          ...(payload.tanggal_pleno !== undefined ? { tanggal_pleno: payload.tanggal_pleno } : {}),
        });
      } else if (semId && (payload.tanggal_rapor !== undefined || payload.tanggal_rapor_p5 !== undefined || payload.tanggal_rapor_pts !== undefined || payload.tanggal_pleno !== undefined)) {
        await upsertRaporRow(semId, {
          ...(payload.tanggal_rapor !== undefined ? { tanggal_rapor: payload.tanggal_rapor } : {}),
          ...(payload.tanggal_rapor_p5 !== undefined ? { tanggal_rapor_p5: payload.tanggal_rapor_p5 } : {}),
          ...(payload.tanggal_rapor_pts !== undefined ? { tanggal_rapor_pts: payload.tanggal_rapor_pts } : {}),
          ...(payload.tanggal_pleno !== undefined ? { tanggal_pleno: payload.tanggal_pleno } : {}),
        });
      }

      // Format configs scoped to Academic Year (TP)
      if (payload.ukuran_kertas !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_UKURAN_KERTAS_${tpId}`, payload.ukuran_kertas);
      }
      if (payload.tampilkan_kop !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_TAMPILKAN_KOP_${tpId}`, String(payload.tampilkan_kop));
      }
      if (payload.tampilkan_qr !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_TAMPILKAN_QR_${tpId}`, String(payload.tampilkan_qr));
      }
      if (payload.tampilkan_kokurikuler !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_SHOW_KOKURIKULER_${tpId}`, String(payload.tampilkan_kokurikuler));
      }
      if (payload.kokurikuler_per_tingkat !== undefined) {
        await this.updateConfig(
          tenantId,
          `RAPOR_KOKURIKULER_PER_TINGKAT_${tpId}`,
          JSON.stringify(payload.kokurikuler_per_tingkat || {})
        );
      }
      if (payload.mode_cetak_rapor !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_MODE_CETAK_${tpId}`, payload.mode_cetak_rapor);
      }
      if (payload.sumber_nilai_rapor !== undefined) {
        await this.updateConfig(tenantId, `RAPOR_SUMBER_NILAI_${tpId}`, payload.sumber_nilai_rapor);
      }
    }

    // Global config HANYA diperbarui bila dipanggil tanpa tahun_pelajaran_id (isolasi ketat antar TP)
    if (!tpId) {
      if (payload.ukuran_kertas !== undefined) {
        await this.updateConfig(tenantId, 'RAPOR_UKURAN_KERTAS', payload.ukuran_kertas);
      }
      if (payload.tampilkan_kop !== undefined) {
        await this.updateConfig(tenantId, 'RAPOR_TAMPILKAN_KOP', String(payload.tampilkan_kop));
      }
      if (payload.tampilkan_qr !== undefined) {
        await this.updateConfig(tenantId, 'RAPOR_TAMPILKAN_QR', String(payload.tampilkan_qr));
      }
      if (payload.tampilkan_kokurikuler !== undefined) {
        await this.updateConfig(tenantId, 'RAPOR_SHOW_KOKURIKULER', String(payload.tampilkan_kokurikuler));
      }
      if (payload.mode_cetak_rapor !== undefined) {
        await this.updateConfig(tenantId, 'RAPOR_MODE_CETAK', payload.mode_cetak_rapor);
      }
      if (payload.sumber_nilai_rapor !== undefined) {
        await this.updateConfig(tenantId, 'RAPOR_SUMBER_NILAI', payload.sumber_nilai_rapor);
      }
    }

    await cacheInvalidationService.invalidateRaporCache(tenantId);
    await cacheService.deletePattern(`rapor:${tenantId}:settings:*`);
    return { success: true };
  }

  private static async updateConfig(tenantId: string, key: string, value: string) {
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key },
    });
    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key,
          value,
        },
      });
    }
  }

  static getParentPublishKey(kelasId: string, tahunPelajaranId: string, semesterId: string): string {
    return `RAPOR_PARENT_PUBLISH_${kelasId}_${tahunPelajaranId}_${semesterId}`;
  }

  static parseParentPublishConfig(rawValue?: string | null): ParentRaporPublishConfig {
    if (!rawValue) return { ...DEFAULT_PARENT_RAPOR_PUBLISH_CONFIG, held_student_ids: [], hold_reasons: {} };
    try {
      const parsed = JSON.parse(rawValue);
      return {
        is_published: Boolean(parsed?.is_published),
        published_at: typeof parsed?.published_at === 'string' ? parsed.published_at : null,
        published_by_id: typeof parsed?.published_by_id === 'string' ? parsed.published_by_id : null,
        published_by_name: typeof parsed?.published_by_name === 'string' ? parsed.published_by_name : null,
        held_student_ids: Array.isArray(parsed?.held_student_ids)
          ? Array.from(new Set(parsed.held_student_ids.map((id: any) => String(id))))
          : [],
        hold_reasons:
          parsed?.hold_reasons && typeof parsed.hold_reasons === 'object' && !Array.isArray(parsed.hold_reasons)
            ? Object.fromEntries(
                Object.entries(parsed.hold_reasons).map(([k, v]) => [String(k), String(v ?? '')])
              )
            : {},
        allow_pdf_download: parsed?.allow_pdf_download !== false,
      };
    } catch {
      return { ...DEFAULT_PARENT_RAPOR_PUBLISH_CONFIG, held_student_ids: [], hold_reasons: {} };
    }
  }

  static async getParentPublishConfig(
    tenantId: string,
    params: { kelas_id: string; tahun_pelajaran_id: string; semester_id: string }
  ): Promise<ParentRaporPublishConfig> {
    const key = this.getParentPublishKey(params.kelas_id, params.tahun_pelajaran_id, params.semester_id);
    const cfg = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key },
      select: { value: true },
    });
    return this.parseParentPublishConfig(cfg?.value);
  }

  static async updateParentPublishConfig(
    tenantId: string,
    params: {
      kelas_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
      is_published?: boolean;
      toggle_hold_siswa_id?: string;
      hold?: boolean;
      hold_reason?: string | null;
      allow_pdf_download?: boolean;
    },
    actor: { userId?: string | null; userName?: string | null }
  ): Promise<ParentRaporPublishConfig> {
    const key = this.getParentPublishKey(params.kelas_id, params.tahun_pelajaran_id, params.semester_id);
    const current = await this.getParentPublishConfig(tenantId, params);

    const nextConfig: ParentRaporPublishConfig = {
      ...current,
      held_student_ids: [...current.held_student_ids],
      hold_reasons: { ...current.hold_reasons },
    };

    if (typeof params.is_published === 'boolean') {
      nextConfig.is_published = params.is_published;
      nextConfig.published_at = params.is_published ? new Date().toISOString() : null;
      nextConfig.published_by_id = params.is_published ? (actor.userId ?? null) : null;
      nextConfig.published_by_name = params.is_published ? (actor.userName ?? null) : null;
    }

    if (params.toggle_hold_siswa_id) {
      const targetSiswaId = String(params.toggle_hold_siswa_id);
      const isCurrentlyHeld = nextConfig.held_student_ids.includes(targetSiswaId);
      const shouldHold = typeof params.hold === 'boolean' ? params.hold : !isCurrentlyHeld;

      if (shouldHold) {
        if (!isCurrentlyHeld) {
          nextConfig.held_student_ids.push(targetSiswaId);
        }
        if (params.hold_reason && params.hold_reason.trim()) {
          nextConfig.hold_reasons[targetSiswaId] = params.hold_reason.trim();
        }
      } else {
        nextConfig.held_student_ids = nextConfig.held_student_ids.filter((id) => id !== targetSiswaId);
        delete nextConfig.hold_reasons[targetSiswaId];
      }
    }

    if (typeof params.allow_pdf_download === 'boolean') {
      nextConfig.allow_pdf_download = params.allow_pdf_download;
    }

    await this.updateConfig(tenantId, key, JSON.stringify(nextConfig));
    void cacheService.deletePattern(`parent:${tenantId}:school-phase:*`).catch(() => {});

    try {
      activityLogService.logEvent({
        event_type: 'ACADEMIC_RAPOR_PARENT_PUBLISH_UPDATED',
        tenant_id: tenantId,
        user_id: actor.userId ?? null,
        entity: 'RaporParentPublish',
        entity_id: key,
        metadata: {
          kelas_id: params.kelas_id,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          semester_id: params.semester_id,
          is_published: nextConfig.is_published,
          allow_pdf_download: nextConfig.allow_pdf_download,
          held_count: nextConfig.held_student_ids.length,
          toggled_siswa_id: params.toggle_hold_siswa_id ?? null,
        },
      });
    } catch (logErr) {
      console.error('[updateParentPublishConfig] Failed to log activity:', logErr);
    }

    return nextConfig;
  }

  static async resolveStudentParentPublishStatus(
    tenantId: string,
    params: { siswa_id: string; tahun_pelajaran_id: string; semester_id: string }
  ): Promise<{
    status: 'PUBLISHED' | 'HELD' | 'UNPUBLISHED';
    kelas_id: string | null;
    config: ParentRaporPublishConfig;
    hold_reason: string | null;
  }> {
    const [saSnapshot, raporSummary, siswa] = await Promise.all([
      prisma.siswaAkademik.findFirst({
        where: {
          siswa_id: params.siswa_id,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          semester_id: params.semester_id,
          siswa: { tenant_id: tenantId },
        },
        select: { kelas_id: true },
      }),
      prisma.raporSiswa.findFirst({
        where: {
          tenant_id: tenantId,
          siswa_id: params.siswa_id,
          tahun_pelajaran_id: params.tahun_pelajaran_id,
          semester_id: params.semester_id,
        },
        select: { kelas_id: true },
      }),
      prisma.siswa.findFirst({
        where: { id: params.siswa_id, tenant_id: tenantId },
        select: { kelas_id: true },
      }),
    ]);

    const kelasId = saSnapshot?.kelas_id || raporSummary?.kelas_id || siswa?.kelas_id || null;
    if (!kelasId) {
      return {
        status: 'UNPUBLISHED',
        kelas_id: null,
        config: { ...DEFAULT_PARENT_RAPOR_PUBLISH_CONFIG, held_student_ids: [], hold_reasons: {} },
        hold_reason: null,
      };
    }

    const config = await this.getParentPublishConfig(tenantId, {
      kelas_id: kelasId,
      tahun_pelajaran_id: params.tahun_pelajaran_id,
      semester_id: params.semester_id,
    });

    if (!config.is_published) {
      return { status: 'UNPUBLISHED', kelas_id: kelasId, config, hold_reason: null };
    }

    if (config.held_student_ids.includes(params.siswa_id)) {
      return {
        status: 'HELD',
        kelas_id: kelasId,
        config,
        hold_reason: config.hold_reasons[params.siswa_id] || null,
      };
    }

    return { status: 'PUBLISHED', kelas_id: kelasId, config, hold_reason: null };
  }
}
