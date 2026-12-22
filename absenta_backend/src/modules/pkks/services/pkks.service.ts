import crypto from 'crypto';
import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';

const PKKS_CACHE_TTL = 120; // 2 menit

export async function invalidatePkksCache(tenantId: string): Promise<void> {
  try {
    await cacheService.deletePattern(`pkks:${tenantId}:*`);
  } catch {
    // Abaikan kegagalan invalidasi cache agar mutasi tetap berhasil
  }
}
import {
  DEFAULT_BERAKHLAK_ITEMS,
  PKKS_D3_MAP,
  PKKS_D3_SUB_INDIKATORS,
  PKKS_DOKUMEN_AKUNTABILITAS,
  type PkksBerakhlakItem,
  type PkksBuktiKategoriCode,
  type PkksSubIndikatorCode,
} from '../constants/pkks-d3-indicators';
import { instantiatePkksSaranPreset } from '@/modules/saran/services/saran.service';
import { getPerencanaanPkksSummary } from '@/modules/perencanaan/services/perencanaan.service';

export class PkksError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface PkksActor {
  userId?: string;
  roleName?: string;
  nama?: string;
}

const PKKS_MANAGE_ROLES = new Set([
  'ADMIN',
  'SUPERADMIN',
  'KEPALA_SEKOLAH',
  'KEPSEK',
  'KURIKULUM',
  'WAKA_KURIKULUM',
  'KESISWAAN',
  'WAKA_KESISWAAN',
  'SARPRAS',
  'WAKA_SARPRAS',
  'HUBIN',
  'WAKA_HUBIN',
  'HUMAS',
  'WAKA_HUMAS',
  'TU',
  'TATA_USAHA',
]);

const PKKS_MANAGE_POSITIONS = [
  'KEPALA_SEKOLAH',
  'KURIKULUM',
  'WAKA_KURIKULUM',
  'KESISWAAN',
  'WAKA_KESISWAAN',
  'SARPRAS',
  'WAKA_SARPRAS',
  'TU_KEPALA',
  'KEPALA_TU',
  'HUMAS',
  'WAKA_HUMAS',
  'HUBIN',
  'WAKA_HUBIN',
];

const VALID_SIKLUS_STATUS = new Set([
  'PERENCANAAN',
  'BASELINE',
  'MIDLINE',
  'ENDLINE',
  'PENILAIAN_SELESAI',
]);

const VALID_TAHAP_STATUS = new Set(['BELUM', 'PROSES', 'SELESAI']);

const VALID_BUKTI_KATEGORI = new Set<string>([
  'KOSP',
  'PERENCANAAN_SEKOLAH',
  'LAPORAN_SEKOLAH',
  'KEHADIRAN_GURU',
  'SUPERVISI_PEMBELAJARAN',
  'BASELINE',
  'MIDLINE',
  'ENDLINE',
  'PENGEMBANGAN_KOMPETENSI',
]);

const VALID_VERIFIKASI_STATUS = new Set([
  'DRAFT',
  'SIAP',
  'TERVERIFIKASI_PENGAWAS',
  'PERLU_REVISI',
]);

function normRole(role?: string): string {
  return String(role || '').toUpperCase().trim();
}

function sanitizeText(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, max);
}

function parseDateOrNull(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function canManagePkks(tenantId: string, actor: PkksActor): Promise<boolean> {
  if (PKKS_MANAGE_ROLES.has(normRole(actor.roleName))) return true;
  if (!actor.userId) return false;
  const found = await prisma.organizationalAssignment
    .findFirst({
      where: {
        tenant_id: tenantId,
        user_id: actor.userId,
        is_active: true,
        Position: { code: { in: PKKS_MANAGE_POSITIONS } },
      },
      select: { id: true },
    })
    .catch(() => null);
  return Boolean(found);
}

export async function canViewPkks(tenantId: string, actor: PkksActor): Promise<boolean> {
  if (await canManagePkks(tenantId, actor)) return true;
  const role = normRole(actor.roleName);
  return role.includes('GURU') || role === 'WALI_KELAS' || role === 'KAPROG' || role === 'KAPRODI';
}

async function resolvePeriod(tenantId: string, tpId?: string, semId?: string) {
  let tp = tpId
    ? await prisma.tahunPelajaran.findFirst({ where: { id: tpId, tenant_id: tenantId } })
    : null;
  if (!tp) {
    tp =
      (await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        orderBy: { created_at: 'desc' },
      })) ||
      (await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
      }));
  }
  if (!tp) throw new PkksError('Tahun Pelajaran belum tersedia pada sekolah ini.', 400);

  let sem = semId
    ? await prisma.semester.findFirst({ where: { id: semId, tenant_id: tenantId, tahun_pelajaran_id: tp.id } })
    : null;
  if (!sem) {
    sem =
      (await prisma.semester.findFirst({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id, is_active: true },
        orderBy: { created_at: 'desc' },
      })) ||
      (await prisma.semester.findFirst({
        where: { tenant_id: tenantId, tahun_pelajaran_id: tp.id },
        orderBy: { created_at: 'asc' },
      }));
  }
  if (!sem) throw new PkksError('Semester belum tersedia untuk Tahun Pelajaran terpilih.', 400);

  return { tp, sem };
}

async function resolveDefaultKepsek(tenantId: string): Promise<{ nama: string | null; nip: string | null }> {
  const [sekolah, assignment] = await Promise.all([
    prisma.sekolah.findFirst({
      where: { tenant_id: tenantId },
      select: { kepala_sekolah: true, nip_kepala: true },
    }),
    prisma.organizationalAssignment.findFirst({
      where: {
        tenant_id: tenantId,
        is_active: true,
        Position: { code: 'KEPALA_SEKOLAH' },
      },
      include: {
        User: { select: { full_name: true } },
      },
    }),
  ]);

  const guru = assignment?.user_id
    ? await prisma.guru.findFirst({
        where: { tenant_id: tenantId, user_id: assignment.user_id },
        select: { nip: true },
      })
    : null;

  const nama =
    assignment?.User?.full_name ||
    sekolah?.kepala_sekolah ||
    null;
  const nip = guru?.nip || sekolah?.nip_kepala || null;
  return { nama, nip };
}

export async function summarizeKotakRefleksi(tenantId: string, kotakId?: string | null) {
  if (!kotakId) return null;
  const kotak = await prisma.saranKotak.findFirst({
    where: { id: kotakId, tenant_id: tenantId },
    select: { id: true, slug: true, nama: true, is_active: true, form_schema: true },
  });
  if (!kotak) return null;

  const entries = await prisma.saranMasuk.findMany({
    where: { tenant_id: tenantId, kotak_id: kotak.id },
    select: { jawaban: true, status: true },
    take: 2000,
  });

  const schema = Array.isArray(kotak.form_schema)
    ? (kotak.form_schema as Array<{ key?: string; label?: string; type?: string }>)
    : [];
  const ratingFields = schema.filter((f) => f?.key && f?.type === 'RATING');

  const fieldStats = ratingFields.map((f) => {
    let sum = 0;
    let count = 0;
    entries.forEach((e) => {
      if (!e.jawaban || typeof e.jawaban !== 'object' || Array.isArray(e.jawaban)) return;
      const val = Number((e.jawaban as Record<string, unknown>)[String(f.key)]);
      if (Number.isFinite(val) && val >= 1 && val <= 5) {
        sum += val;
        count += 1;
      }
    });
    return {
      key: String(f.key),
      label: String(f.label || f.key),
      rata_rata: count > 0 ? Math.round((sum / count) * 100) / 100 : null,
      jumlah_responden: count,
    };
  });

  const allScores = fieldStats.filter((x) => x.rata_rata !== null);
  const indeksRataRata =
    allScores.length > 0
      ? Math.round((allScores.reduce((acc, x) => acc + (x.rata_rata || 0), 0) / allScores.length) * 100) / 100
      : null;

  return {
    kotak_id: kotak.id,
    slug: kotak.slug,
    nama: kotak.nama,
    is_active: kotak.is_active,
    total_responden: entries.length,
    total_selesai: entries.filter((e) => e.status === 'SELESAI').length,
    indeks_rata_rata: indeksRataRata,
    per_aspek: fieldStats,
  };
}

export async function buildLiveSsotRadar(
  tenantId: string,
  tpId: string,
  semId: string,
  siklus: { midline_kotak_saran_id?: string | null; endline_kotak_saran_id?: string | null }
) {
  const cacheKey = `pkks:${tenantId}:radar:${tpId}:${semId}:${siklus.midline_kotak_saran_id || 'NONE'}:${siklus.endline_kotak_saran_id || 'NONE'}`;
  try {
    const cached = await cacheService.get<any>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  const [
    kosp,
    totalGuru,
    totalSesiKbm,
    absenGuruGroups,
    supervisiList,
    totalPerangkatAjar,
    rapatList,
    ppidDocs,
    totalSuratKeluar,
    totalSaranAll,
    saranSelesaiAll,
    midlineRefleksi,
    endlineRefleksi,
  ] = await Promise.all([
    prisma.kospConfig.findUnique({
      where: { tenant_id_tahun_pelajaran_id: { tenant_id: tenantId, tahun_pelajaran_id: tpId } },
      select: { visi: true, misi: true, karakteristik: true, halaman_html: true, updated_at: true },
    }),
    prisma.guru.count({ where: { tenant_id: tenantId } }),
    prisma.sesiAbsensi.count({ where: { tenant_id: tenantId, tahun_pelajaran_id: tpId, semester_id: semId } }),
    prisma.absenGuru.groupBy({
      by: ['status'],
      where: { tenant_id: tenantId, tahun_pelajaran_id: tpId, semester_id: semId },
      _count: { _all: true },
    }),
    prisma.supervisiGuru.findMany({
      where: {
        tenant_id: tenantId,
        OR: [{ tahun_pelajaran_id: tpId, semester_id: semId }, { tahun_pelajaran_id: null }],
      },
      select: { status: true, nilai: true, is_self_evaluated: true },
      take: 1000,
    }),
    prisma.perangkatAjar.count({
      where: { tenant_id: tenantId, tahun_pelajaran_id: tpId, semester_id: semId },
    }),
    prisma.rapatMaster.findMany({
      where: {
        tenant_id: tenantId,
        OR: [{ tahun_pelajaran_id: tpId }, { tahun_pelajaran_id: null }],
      },
      select: { kategori_rapat: true, status: true, notulen_hasil: true },
      take: 500,
    }),
    prisma.ppidDocument.findMany({
      where: { tenant_id: tenantId, workflow_status: 'DISETUJUI', is_published: true },
      orderBy: { created_at: 'desc' },
      take: 50,
      select: {
        id: true,
        nomor_dokumen: true,
        judul: true,
        kategori_bidang: true,
        klasifikasi: true,
        tahun: true,
        file_url: true,
      },
    }),
    prisma.suratKeluar.count({ where: { tenant_id: tenantId } }),
    prisma.saranMasuk.count({ where: { tenant_id: tenantId } }),
    prisma.saranMasuk.count({ where: { tenant_id: tenantId, status: 'SELESAI' } }),
    summarizeKotakRefleksi(tenantId, siklus.midline_kotak_saran_id),
    summarizeKotakRefleksi(tenantId, siklus.endline_kotak_saran_id),
  ]);

  const absenMap = new Map(absenGuruGroups.map((g) => [g.status.toUpperCase(), g._count._all]));
  const hadir = absenMap.get('HADIR') ?? 0;
  const terlambat = absenMap.get('TERLAMBAT') ?? 0;
  const izinSakit = (absenMap.get('IZIN') ?? 0) + (absenMap.get('SAKIT') ?? 0);
  const alpa = absenMap.get('ALPA') ?? 0;
  const totalCatatanAbsen = absenGuruGroups.reduce((acc, g) => acc + g._count._all, 0);
  const persenKehadiran =
    totalCatatanAbsen > 0 ? Math.round(((hadir + terlambat) / totalCatatanAbsen) * 1000) / 10 : null;

  const supervisiSelesai = supervisiList.filter((s) => s.status === 'COMPLETED');
  const nilaiValid = supervisiSelesai.map((s) => s.nilai).filter((n): n is number => typeof n === 'number');
  const rataNilaiSupervisi =
    nilaiValid.length > 0 ? Math.round((nilaiValid.reduce((a, b) => a + b, 0) / nilaiValid.length) * 10) / 10 : null;

  const rapatSelesai = rapatList.filter((r) => r.status === 'SELESAI').length;
  const rapatKombelSosialisasi = rapatList.filter((r) =>
    ['SOSIALISASI', 'DEWAN_GURU', 'KURIKULUM'].includes(r.kategori_rapat)
  ).length;
  const rapatDenganNotulen = rapatList.filter((r) => Boolean(r.notulen_hasil && r.notulen_hasil.trim())).length;

  const perencanaanSummary = await getPerencanaanPkksSummary(tenantId, tpId);

  const radarResult = {
    kosp: {
      tersedia: Boolean(kosp && (kosp.visi || kosp.misi || kosp.halaman_html)),
      has_visi_misi: Boolean(kosp?.visi && kosp?.misi),
      has_karakteristik: Boolean(kosp?.karakteristik),
      has_dokumen_html: Boolean(kosp?.halaman_html),
      updated_at: kosp?.updated_at ?? null,
    },
    perencanaan_sekolah: perencanaanSummary,
    kehadiran_guru: {
      total_guru: totalGuru,
      total_sesi_kbm: totalSesiKbm,
      total_catatan: totalCatatanAbsen,
      hadir,
      terlambat,
      izin_sakit: izinSakit,
      alpa,
      persen_kehadiran: persenKehadiran,
    },
    supervisi: {
      total_jadwal: supervisiList.length,
      selesai: supervisiSelesai.length,
      refleksi_mandiri: supervisiList.filter((s) => s.is_self_evaluated).length,
      rata_nilai: rataNilaiSupervisi,
      total_perangkat_ajar: totalPerangkatAjar,
    },
    rapat_kombel: {
      total_rapat: rapatList.length,
      selesai: rapatSelesai,
      sosialisasi_kombel: rapatKombelSosialisasi,
      dengan_notulen: rapatDenganNotulen,
    },
    ppid_persuratan: {
      total_ppid_published: ppidDocs.length,
      total_surat_keluar: totalSuratKeluar,
      dokumen: ppidDocs,
    },
    refleksi_warga: {
      total_saran_masuk: totalSaranAll,
      selesai_ditindaklanjuti: saranSelesaiAll,
      midline: midlineRefleksi,
      endline: endlineRefleksi,
    },
  };

  try {
    await cacheService.set(cacheKey, radarResult, PKKS_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return radarResult;
}

export interface PkksStageRequirement {
  key: string;
  label: string;
  met: boolean;
  target_tab: 'perencanaan' | 'siklus' | 'penilaian';
}

export interface PkksStageProgress {
  id: 'PERENCANAAN' | 'BASELINE' | 'MIDLINE' | 'ENDLINE' | 'PENILAIAN_SELESAI';
  label: string;
  completed: boolean;
  is_current: boolean;
  target_tab: 'perencanaan' | 'siklus' | 'penilaian';
  requirements: PkksStageRequirement[];
}

export interface PkksSiklusProgression {
  computed_status: 'PERENCANAAN' | 'BASELINE' | 'MIDLINE' | 'ENDLINE' | 'PENILAIAN_SELESAI';
  stages: PkksStageProgress[];
  current_stage_requirements: PkksStageRequirement[];
  next_missing: PkksStageRequirement[];
}

function hasText(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * SSOT Auto-Progression Engine untuk Tahap Siklus PKKS.
 * Menentukan tahap aktif secara berjenjang (sequential) berdasarkan pemenuhan syarat tiap tahap.
 */
export function evaluateSiklusProgression(siklus: {
  sub_indikator_d3?: string | null;
  target_perilaku?: unknown;
  rencana_kompetensi?: unknown;
  perilaku_berakhlak?: unknown;
  baseline_tanggal?: Date | string | null;
  baseline_fokus_diskusi?: string | null;
  baseline_catatan_observasi?: string | null;
  baseline_status?: string | null;
  midline_tanggal?: Date | string | null;
  midline_rencana_tindak_lanjut?: string | null;
  midline_pelaksanaan_catatan?: string | null;
  midline_status?: string | null;
  endline_tanggal?: Date | string | null;
  endline_refleksi_capaian?: string | null;
  endline_status?: string | null;
  rating_praktik_kinerja?: string | null;
  rating_perilaku_kerja?: string | null;
  predikat_kinerja?: string | null;
}): PkksSiklusProgression {
  const targetArr = Array.isArray(siklus.target_perilaku) ? siklus.target_perilaku : [];
  const kompArr = Array.isArray(siklus.rencana_kompetensi) ? siklus.rencana_kompetensi : [];
  const berakhlakArr = Array.isArray(siklus.perilaku_berakhlak) ? siklus.perilaku_berakhlak : [];

  const reqPerencanaan: PkksStageRequirement[] = [
    {
      key: 'd3_target',
      label: 'Fokus Indikator D3 & minimal 1 Target Perilaku terisi',
      met:
        hasText(siklus.sub_indikator_d3) &&
        targetArr.some((it) => hasText((it as Record<string, unknown>)?.teks)),
      target_tab: 'perencanaan',
    },
    {
      key: 'rencana_kompetensi',
      label: 'Minimal 1 Rencana Pengembangan Kompetensi terisi',
      met: kompArr.some((it) => hasText((it as Record<string, unknown>)?.kegiatan)),
      target_tab: 'perencanaan',
    },
    {
      key: 'perilaku_berakhlak',
      label: 'Minimal 1 Perwujudan Perilaku BerAKHLAK terisi',
      met: berakhlakArr.some((it) => hasText((it as Record<string, unknown>)?.perwujudan)),
      target_tab: 'perencanaan',
    },
  ];
  const perencanaanDone = reqPerencanaan.every((r) => r.met);

  const reqBaseline: PkksStageRequirement[] = [
    {
      key: 'baseline_tanggal',
      label: 'Tanggal Persiapan terisi',
      met: Boolean(siklus.baseline_tanggal),
      target_tab: 'siklus',
    },
    {
      key: 'baseline_catatan',
      label: 'Fokus Diskusi & Catatan Observasi Persiapan terisi',
      met: hasText(siklus.baseline_fokus_diskusi) && hasText(siklus.baseline_catatan_observasi),
      target_tab: 'siklus',
    },
    {
      key: 'baseline_selesai',
      label: 'Status Tahap Persiapan ditandai SELESAI',
      met: String(siklus.baseline_status || '').toUpperCase() === 'SELESAI',
      target_tab: 'siklus',
    },
  ];
  const baselineDone = perencanaanDone && reqBaseline.every((r) => r.met);

  const reqMidline: PkksStageRequirement[] = [
    {
      key: 'midline_tanggal',
      label: 'Tanggal Pelaksanaan terisi',
      met: Boolean(siklus.midline_tanggal),
      target_tab: 'siklus',
    },
    {
      key: 'midline_catatan',
      label: 'Rencana Tindak Lanjut & Catatan Pelaksanaan terisi',
      met:
        hasText(siklus.midline_rencana_tindak_lanjut) &&
        hasText(siklus.midline_pelaksanaan_catatan),
      target_tab: 'siklus',
    },
    {
      key: 'midline_selesai',
      label: 'Status Tahap Pelaksanaan ditandai SELESAI',
      met: String(siklus.midline_status || '').toUpperCase() === 'SELESAI',
      target_tab: 'siklus',
    },
  ];
  const midlineDone = baselineDone && reqMidline.every((r) => r.met);

  const reqEndline: PkksStageRequirement[] = [
    {
      key: 'endline_tanggal_refleksi',
      label: 'Tanggal Refleksi & Capaian Tindak Lanjut terisi',
      met: Boolean(siklus.endline_tanggal) && hasText(siklus.endline_refleksi_capaian),
      target_tab: 'siklus',
    },
    {
      key: 'endline_selesai',
      label: 'Status Tahap Refleksi ditandai SELESAI',
      met: String(siklus.endline_status || '').toUpperCase() === 'SELESAI',
      target_tab: 'siklus',
    },
    {
      key: 'penilaian_akhir',
      label: 'Rating Praktik & Perilaku Kerja (atau Predikat Kinerja) ditetapkan',
      met:
        (hasText(siklus.rating_praktik_kinerja) && hasText(siklus.rating_perilaku_kerja)) ||
        hasText(siklus.predikat_kinerja),
      target_tab: 'penilaian',
    },
  ];
  const endlineDone = midlineDone && reqEndline.every((r) => r.met);

  const computed_status: PkksSiklusProgression['computed_status'] = !perencanaanDone
    ? 'PERENCANAAN'
    : !baselineDone
      ? 'BASELINE'
      : !midlineDone
        ? 'MIDLINE'
        : !endlineDone
          ? 'ENDLINE'
          : 'PENILAIAN_SELESAI';

  const stages: PkksStageProgress[] = [
    {
      id: 'PERENCANAAN',
      label: '1. Perencanaan',
      completed: perencanaanDone,
      is_current: computed_status === 'PERENCANAAN',
      target_tab: 'perencanaan',
      requirements: reqPerencanaan,
    },
    {
      id: 'BASELINE',
      label: '2. Persiapan',
      completed: baselineDone,
      is_current: computed_status === 'BASELINE',
      target_tab: 'siklus',
      requirements: reqBaseline,
    },
    {
      id: 'MIDLINE',
      label: '3. Pelaksanaan',
      completed: midlineDone,
      is_current: computed_status === 'MIDLINE',
      target_tab: 'siklus',
      requirements: reqMidline,
    },
    {
      id: 'ENDLINE',
      label: '4. Refleksi',
      completed: endlineDone,
      is_current: computed_status === 'ENDLINE',
      target_tab: 'siklus',
      requirements: reqEndline,
    },
    {
      id: 'PENILAIAN_SELESAI',
      label: '5. Penilaian',
      completed: endlineDone,
      is_current: computed_status === 'PENILAIAN_SELESAI',
      target_tab: 'penilaian',
      requirements: [],
    },
  ];

  const activeStage = stages.find((s) => s.is_current);
  const current_stage_requirements = activeStage?.requirements || [];
  const next_missing = current_stage_requirements.filter((r) => !r.met);

  return {
    computed_status,
    stages,
    current_stage_requirements,
    next_missing,
  };
}

export async function getActiveSiklusWorkspace(
  tenantId: string,
  query: { tahunPelajaranId?: string; semesterId?: string },
  actor: PkksActor
) {
  const cacheKey = `pkks:${tenantId}:ws:${query.tahunPelajaranId || 'ACTIVE'}:${query.semesterId || 'ACTIVE'}`;
  try {
    const cached = await cacheService.get<any>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  const { tp, sem } = await resolvePeriod(tenantId, query.tahunPelajaranId, query.semesterId);

  let siklus = await prisma.pkksSiklus.findUnique({
    where: {
      tenant_id_tahun_pelajaran_id_semester_id: {
        tenant_id: tenantId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
      },
    },
    include: {
      BuktiDukung: { orderBy: [{ kategori: 'asc' }, { created_at: 'desc' }] },
      CatatanVisitasi: { orderBy: { created_at: 'desc' } },
      TahunPelajaran: { select: { id: true, tahun: true } },
      Semester: { select: { id: true, nama_semester: true } },
    },
  });

  if (!siklus) {
    const defaultKepsek = await resolveDefaultKepsek(tenantId);
    const d3Default = PKKS_D3_MAP.get('D3_1')!;
    siklus = await prisma.pkksSiklus.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id: tp.id,
        semester_id: sem.id,
        judul_periode: `PKKS TP ${tp.tahun} • ${sem.nama_semester}`,
        status_siklus: 'PERENCANAAN',
        kepsek_nama: defaultKepsek.nama,
        kepsek_nip: defaultKepsek.nip,
        sub_indikator_d3: 'D3_1',
        target_perilaku: d3Default.fokus_perilaku.map((teks, idx) => ({
          id: `tp_${idx + 1}`,
          teks,
          target_terpenuhi: false,
        })),
        rencana_kompetensi: [],
        perilaku_berakhlak: DEFAULT_BERAKHLAK_ITEMS as unknown as object,
        created_by: actor.userId ?? null,
      },
      include: {
        BuktiDukung: { orderBy: [{ kategori: 'asc' }, { created_at: 'desc' }] },
        CatatanVisitasi: { orderBy: { created_at: 'desc' } },
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true } },
      },
    });
  }

  const progression = evaluateSiklusProgression(siklus);
  if (siklus.status_siklus !== progression.computed_status) {
    siklus = await prisma.pkksSiklus.update({
      where: { id: siklus.id },
      data: { status_siklus: progression.computed_status },
      include: {
        BuktiDukung: { orderBy: [{ kategori: 'asc' }, { created_at: 'desc' }] },
        CatatanVisitasi: { orderBy: { created_at: 'desc' } },
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true } },
      },
    });
  }

  const [liveRadar, kotakSaranList] = await Promise.all([
    buildLiveSsotRadar(tenantId, tp.id, sem.id, siklus),
    prisma.saranKotak.findMany({
      where: { tenant_id: tenantId },
      orderBy: [{ urutan: 'asc' }, { created_at: 'desc' }],
      select: { id: true, slug: true, nama: true, is_active: true, audiens: true },
    }),
  ]);

  const result = {
    siklus,
    siklus_progression: progression,
    live_radar: liveRadar,
    kotak_saran_options: kotakSaranList,
    referensi: {
      sub_indikator_d3: PKKS_D3_SUB_INDIKATORS,
      dokumen_akuntabilitas: PKKS_DOKUMEN_AKUNTABILITAS,
    },
  };

  try {
    await cacheService.set(cacheKey, result, PKKS_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return result;
}

export async function updateSiklus(tenantId: string, siklusId: string, payload: Record<string, unknown>) {
  const existing = await prisma.pkksSiklus.findFirst({
    where: { id: siklusId, tenant_id: tenantId },
  });
  if (!existing) throw new PkksError('Portofolio siklus PKKS tidak ditemukan.', 404);

  const data: Record<string, unknown> = {};

  if (payload.judul_periode !== undefined) {
    const j = sanitizeText(payload.judul_periode, 160);
    if (j) data.judul_periode = j;
  }
  if (payload.status_siklus !== undefined) {
    const s = String(payload.status_siklus).toUpperCase();
    if (!VALID_SIKLUS_STATUS.has(s)) throw new PkksError('Status siklus PKKS tidak valid.');
    data.status_siklus = s;
  }
  if (payload.kepsek_nama !== undefined) data.kepsek_nama = sanitizeText(payload.kepsek_nama, 150) || null;
  if (payload.kepsek_nip !== undefined) data.kepsek_nip = sanitizeText(payload.kepsek_nip, 60) || null;
  if (payload.pengawas_nama !== undefined) data.pengawas_nama = sanitizeText(payload.pengawas_nama, 150) || null;
  if (payload.pengawas_nip !== undefined) data.pengawas_nip = sanitizeText(payload.pengawas_nip, 60) || null;
  if (payload.pengawas_jabatan !== undefined) data.pengawas_jabatan = sanitizeText(payload.pengawas_jabatan, 120) || null;
  if (payload.pejabat_penilai_nama !== undefined) data.pejabat_penilai_nama = sanitizeText(payload.pejabat_penilai_nama, 150) || null;
  if (payload.pejabat_penilai_nip !== undefined) data.pejabat_penilai_nip = sanitizeText(payload.pejabat_penilai_nip, 60) || null;
  if (payload.pejabat_penilai_jabatan !== undefined) data.pejabat_penilai_jabatan = sanitizeText(payload.pejabat_penilai_jabatan, 120) || null;

  if (payload.sub_indikator_d3 !== undefined) {
    const code = String(payload.sub_indikator_d3).toUpperCase() as PkksSubIndikatorCode;
    const ind = PKKS_D3_MAP.get(code);
    if (!ind) throw new PkksError('Sub-indikator D3 tidak valid.');
    data.sub_indikator_d3 = code;
    if (payload.target_perilaku === undefined && existing.sub_indikator_d3 !== code) {
      data.target_perilaku = ind.fokus_perilaku.map((teks, idx) => ({
        id: `tp_${idx + 1}`,
        teks,
        target_terpenuhi: false,
      }));
    }
  }

  if (Array.isArray(payload.target_perilaku)) {
    data.target_perilaku = payload.target_perilaku.slice(0, 10).map((it: unknown, idx: number) => {
      const obj = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
      return {
        id: sanitizeText(obj.id || `tp_${idx + 1}`, 32),
        teks: sanitizeText(obj.teks, 300),
        target_terpenuhi: Boolean(obj.target_terpenuhi),
      };
    });
  }

  if (Array.isArray(payload.rencana_kompetensi)) {
    data.rencana_kompetensi = payload.rencana_kompetensi.slice(0, 20).map((it: unknown, idx: number) => {
      const obj = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
      return {
        id: sanitizeText(obj.id || `komp_${Date.now()}_${idx}`, 48),
        kegiatan: sanitizeText(obj.kegiatan, 220),
        poin_jam: Math.max(0, Number(obj.poin_jam) || 0),
        status: ['RENCANA', 'PROSES', 'SELESAI'].includes(String(obj.status)) ? String(obj.status) : 'RENCANA',
        bukti_url: sanitizeText(obj.bukti_url, 500) || null,
        refleksi: sanitizeText(obj.refleksi, 1000) || null,
      };
    });
  }

  if (Array.isArray(payload.perilaku_berakhlak)) {
    data.perilaku_berakhlak = payload.perilaku_berakhlak.slice(0, 10).map((it: unknown): PkksBerakhlakItem => {
      const obj = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
      return {
        kode: sanitizeText(obj.kode, 40),
        aspek: sanitizeText(obj.aspek, 100),
        perwujudan: sanitizeText(obj.perwujudan, 400),
        catatan: sanitizeText(obj.catatan, 600),
      };
    });
  }

  if (payload.baseline_tanggal !== undefined) data.baseline_tanggal = parseDateOrNull(payload.baseline_tanggal);
  if (payload.baseline_fokus_diskusi !== undefined) data.baseline_fokus_diskusi = sanitizeText(payload.baseline_fokus_diskusi, 4000) || null;
  if (payload.baseline_catatan_observasi !== undefined) data.baseline_catatan_observasi = sanitizeText(payload.baseline_catatan_observasi, 4000) || null;
  if (payload.baseline_status !== undefined && VALID_TAHAP_STATUS.has(String(payload.baseline_status))) {
    data.baseline_status = String(payload.baseline_status);
  }

  if (payload.midline_tanggal !== undefined) data.midline_tanggal = parseDateOrNull(payload.midline_tanggal);
  if (payload.midline_rencana_tindak_lanjut !== undefined) data.midline_rencana_tindak_lanjut = sanitizeText(payload.midline_rencana_tindak_lanjut, 4000) || null;
  if (payload.midline_pelaksanaan_catatan !== undefined) data.midline_pelaksanaan_catatan = sanitizeText(payload.midline_pelaksanaan_catatan, 4000) || null;
  if (payload.midline_kotak_saran_id !== undefined) data.midline_kotak_saran_id = sanitizeText(payload.midline_kotak_saran_id, 64) || null;
  if (payload.midline_status !== undefined && VALID_TAHAP_STATUS.has(String(payload.midline_status))) {
    data.midline_status = String(payload.midline_status);
  }

  if (payload.endline_tanggal !== undefined) data.endline_tanggal = parseDateOrNull(payload.endline_tanggal);
  if (payload.endline_refleksi_capaian !== undefined) data.endline_refleksi_capaian = sanitizeText(payload.endline_refleksi_capaian, 4000) || null;
  if (payload.endline_tantangan !== undefined) data.endline_tantangan = sanitizeText(payload.endline_tantangan, 4000) || null;
  if (payload.endline_rencana_berkelanjutan !== undefined) data.endline_rencana_berkelanjutan = sanitizeText(payload.endline_rencana_berkelanjutan, 4000) || null;
  if (payload.endline_kotak_saran_id !== undefined) data.endline_kotak_saran_id = sanitizeText(payload.endline_kotak_saran_id, 64) || null;
  if (payload.endline_status !== undefined && VALID_TAHAP_STATUS.has(String(payload.endline_status))) {
    data.endline_status = String(payload.endline_status);
  }

  if (payload.rating_praktik_kinerja !== undefined) data.rating_praktik_kinerja = sanitizeText(payload.rating_praktik_kinerja, 40) || null;
  if (payload.rating_perilaku_kerja !== undefined) data.rating_perilaku_kerja = sanitizeText(payload.rating_perilaku_kerja, 40) || null;
  if (payload.predikat_kinerja !== undefined) data.predikat_kinerja = sanitizeText(payload.predikat_kinerja, 40) || null;
  if (payload.catatan_tim_kinerja !== undefined) data.catatan_tim_kinerja = sanitizeText(payload.catatan_tim_kinerja, 4000) || null;

  // Evaluasi otomatis tahap siklus berdasarkan syarat SSOT (abaikan override manual yang belum memenuhi syarat)
  const mergedForEval = { ...existing, ...data };
  const progression = evaluateSiklusProgression(mergedForEval);
  data.status_siklus = progression.computed_status;

  const updated = await prisma.pkksSiklus.update({
    where: { id: siklusId },
    data,
    include: {
      BuktiDukung: { orderBy: [{ kategori: 'asc' }, { created_at: 'desc' }] },
      CatatanVisitasi: { orderBy: { created_at: 'desc' } },
      TahunPelajaran: { select: { id: true, tahun: true } },
      Semester: { select: { id: true, nama_semester: true } },
    },
  });
  await invalidatePkksCache(tenantId);
  return updated;
}

export async function spawnAndLinkSurvey(
  tenantId: string,
  siklusId: string,
  fase: 'MIDLINE' | 'ENDLINE',
  actor: PkksActor
) {
  const siklus = await prisma.pkksSiklus.findFirst({ where: { id: siklusId, tenant_id: tenantId } });
  if (!siklus) throw new PkksError('Siklus PKKS tidak ditemukan.', 404);

  const kotak = await instantiatePkksSaranPreset(tenantId, actor, siklus.sub_indikator_d3, { fase });
  const updated = await prisma.pkksSiklus.update({
    where: { id: siklus.id },
    data:
      fase === 'MIDLINE'
        ? { midline_kotak_saran_id: kotak.id }
        : { endline_kotak_saran_id: kotak.id },
  });

  await invalidatePkksCache(tenantId);
  return { kotak, siklus: updated };
}

export async function syncAutoBuktiDukung(tenantId: string, siklusId: string, actor: PkksActor) {
  const siklus = await prisma.pkksSiklus.findFirst({ where: { id: siklusId, tenant_id: tenantId } });
  if (!siklus) throw new PkksError('Siklus PKKS tidak ditemukan.', 404);

  const radar = await buildLiveSsotRadar(tenantId, siklus.tahun_pelajaran_id, siklus.semester_id, siklus);
  const perencanaanSummary = radar.perencanaan_sekolah;

  const autoSpecs: Array<{
    kategori: PkksBuktiKategoriCode;
    sumber_modul: string;
    judul: string;
    deskripsi: string;
    referensi_data: Record<string, unknown>;
    siap: boolean;
  }> = [
    {
      kategori: 'KOSP',
      sumber_modul: 'KOSP_BUILDER',
      judul: 'Dokumen Kurikulum Operasional Satuan Pendidikan (KOSP)',
      deskripsi: radar.kosp.tersedia
        ? `KOSP aktif tersimpan di sistem (Visi/Misi: ${radar.kosp.has_visi_misi ? 'Lengkap' : 'Belum lengkap'}, Karakteristik: ${radar.kosp.has_karakteristik ? 'Ada' : 'Belum'}).`
        : 'Data KOSP pada Tahun Pelajaran aktif belum diisi di modul KOSP Builder.',
      referensi_data: radar.kosp,
      siap: radar.kosp.tersedia,
    },
    {
      kategori: 'PERENCANAAN_SEKOLAH',
      sumber_modul: 'PERENCANAAN_SEKOLAH',
      judul: 'Dokumen Perencanaan Satuan Pendidikan (RKJM, RKT & RKAS)',
      deskripsi: perencanaanSummary.tersedia
        ? `Tercatat ${perencanaanSummary.total_rkjm} program RKJM, ${perencanaanSummary.total_rkt} kegiatan RKT (${perencanaanSummary.rkt_terlaksana} terlaksana), serta ${perencanaanSummary.total_rkas_items} rincian RKAS (Total Rp ${Math.round(perencanaanSummary.total_anggaran).toLocaleString('id-ID')}).`
        : 'Data RKJM, RKT, dan RKAS pada Tahun Pelajaran aktif belum diisi di modul Perencanaan Sekolah.',
      referensi_data: perencanaanSummary,
      siap: perencanaanSummary.tersedia,
    },
    {
      kategori: 'KEHADIRAN_GURU',
      sumber_modul: 'REKAP_KEHADIRAN',
      judul: 'Rekapitulasi Kehadiran Guru & Keterlaksanaan Sesi KBM',
      deskripsi: `Tercatat ${radar.kehadiran_guru.total_guru} pendidik dengan ${radar.kehadiran_guru.total_sesi_kbm} sesi KBM dan ${radar.kehadiran_guru.total_catatan} log kehadiran guru (${radar.kehadiran_guru.persen_kehadiran !== null ? `${radar.kehadiran_guru.persen_kehadiran}% hadir/tepat waktu` : 'belum ada log semester ini'}).`,
      referensi_data: radar.kehadiran_guru,
      siap: radar.kehadiran_guru.total_sesi_kbm > 0 || radar.kehadiran_guru.total_catatan > 0,
    },
    {
      kategori: 'SUPERVISI_PEMBELAJARAN',
      sumber_modul: 'SUPERVISI_GURU',
      judul: 'Rekam Supervisi Akademik & Perangkat Ajar Guru',
      deskripsi: `Tercatat ${radar.supervisi.total_jadwal} jadwal supervisi (${radar.supervisi.selesai} selesai${radar.supervisi.rata_nilai !== null ? `, rata-rata nilai ${radar.supervisi.rata_nilai}` : ''}) serta ${radar.supervisi.total_perangkat_ajar} perangkat ajar terunggah.`,
      referensi_data: radar.supervisi,
      siap: radar.supervisi.selesai > 0 || radar.supervisi.total_perangkat_ajar > 0,
    },
    {
      kategori: 'LAPORAN_SEKOLAH',
      sumber_modul: 'RAPAT_SOSIALISASI',
      judul: 'Dokumentasi Rapat Koordinasi, Sosialisasi & Komunitas Belajar',
      deskripsi: `Tercatat ${radar.rapat_kombel.total_rapat} agenda rapat/sosialisasi (${radar.rapat_kombel.selesai} selesai, ${radar.rapat_kombel.dengan_notulen} memiliki notulen resmi).`,
      referensi_data: radar.rapat_kombel,
      siap: radar.rapat_kombel.total_rapat > 0,
    },
    {
      kategori: 'LAPORAN_SEKOLAH',
      sumber_modul: 'KOTAK_SARAN',
      judul: 'Laporan Aspirasi & Survei Refleksi Warga Sekolah (Kotak Saran Digital)',
      deskripsi: `Total ${radar.refleksi_warga.total_saran_masuk} masukan/refleksi warga sekolah (${radar.refleksi_warga.selesai_ditindaklanjuti} selesai ditindaklanjuti).`,
      referensi_data: radar.refleksi_warga,
      siap: radar.refleksi_warga.total_saran_masuk > 0,
    },
  ];

  const results = [];
  for (const spec of autoSpecs) {
    const existing = await prisma.pkksBuktiDukung.findFirst({
      where: {
        tenant_id: tenantId,
        siklus_id: siklus.id,
        sumber_modul: spec.sumber_modul,
      },
    });
    if (existing) {
      const updated = await prisma.pkksBuktiDukung.update({
        where: { id: existing.id },
        data: {
          judul: spec.judul,
          deskripsi: spec.deskripsi,
          referensi_data: spec.referensi_data as object,
          status_verifikasi:
            existing.status_verifikasi === 'TERVERIFIKASI_PENGAWAS'
              ? 'TERVERIFIKASI_PENGAWAS'
              : spec.siap
                ? 'SIAP'
                : 'DRAFT',
        },
      });
      results.push(updated);
    } else {
      const created = await prisma.pkksBuktiDukung.create({
        data: {
          tenant_id: tenantId,
          siklus_id: siklus.id,
          kategori: spec.kategori,
          sumber_modul: spec.sumber_modul,
          judul: spec.judul,
          deskripsi: spec.deskripsi,
          referensi_data: spec.referensi_data as object,
          status_verifikasi: spec.siap ? 'SIAP' : 'DRAFT',
          uploaded_by: actor.userId ?? null,
        },
      });
      results.push(created);
    }
  }

  await invalidatePkksCache(tenantId);
  return results;
}

export async function createBuktiDukung(
  tenantId: string,
  siklusId: string,
  actor: PkksActor,
  payload: Record<string, unknown>
) {
  const siklus = await prisma.pkksSiklus.findFirst({ where: { id: siklusId, tenant_id: tenantId } });
  if (!siklus) throw new PkksError('Siklus PKKS tidak ditemukan.', 404);

  const kategori = String(payload.kategori || 'LAPORAN_SEKOLAH').toUpperCase();
  if (!VALID_BUKTI_KATEGORI.has(kategori)) throw new PkksError('Kategori bukti dukung tidak valid.');

  const judul = sanitizeText(payload.judul, 220);
  if (!judul) throw new PkksError('Judul bukti dukung wajib diisi.');

  const statusVerif = VALID_VERIFIKASI_STATUS.has(String(payload.status_verifikasi || ''))
    ? String(payload.status_verifikasi)
    : 'SIAP';

  const created = await prisma.pkksBuktiDukung.create({
    data: {
      tenant_id: tenantId,
      siklus_id: siklus.id,
      kategori,
      judul,
      deskripsi: sanitizeText(payload.deskripsi, 2000) || null,
      sumber_modul: sanitizeText(payload.sumber_modul || 'MANUAL', 40) || 'MANUAL',
      referensi_data:
        payload.referensi_data && typeof payload.referensi_data === 'object'
          ? (payload.referensi_data as object)
          : undefined,
      file_url: sanitizeText(payload.file_url, 500) || null,
      tautan_eksternal: sanitizeText(payload.tautan_eksternal, 500) || null,
      status_verifikasi: statusVerif,
      uploaded_by: actor.userId ?? null,
    },
  });
  await invalidatePkksCache(tenantId);
  return created;
}

export async function updateBuktiDukung(
  tenantId: string,
  buktiId: string,
  payload: Record<string, unknown>
) {
  const existing = await prisma.pkksBuktiDukung.findFirst({
    where: { id: buktiId, tenant_id: tenantId },
  });
  if (!existing) throw new PkksError('Bukti dukung tidak ditemukan.', 404);

  const data: Record<string, unknown> = {};
  if (payload.kategori !== undefined) {
    const k = String(payload.kategori).toUpperCase();
    if (!VALID_BUKTI_KATEGORI.has(k)) throw new PkksError('Kategori bukti dukung tidak valid.');
    data.kategori = k;
  }
  if (payload.judul !== undefined) {
    const j = sanitizeText(payload.judul, 220);
    if (!j) throw new PkksError('Judul bukti dukung wajib diisi.');
    data.judul = j;
  }
  if (payload.deskripsi !== undefined) data.deskripsi = sanitizeText(payload.deskripsi, 2000) || null;
  if (payload.file_url !== undefined) data.file_url = sanitizeText(payload.file_url, 500) || null;
  if (payload.tautan_eksternal !== undefined) data.tautan_eksternal = sanitizeText(payload.tautan_eksternal, 500) || null;
  if (payload.catatan_pengawas !== undefined) data.catatan_pengawas = sanitizeText(payload.catatan_pengawas, 1000) || null;
  if (payload.status_verifikasi !== undefined) {
    const st = String(payload.status_verifikasi).toUpperCase();
    if (!VALID_VERIFIKASI_STATUS.has(st)) throw new PkksError('Status verifikasi tidak valid.');
    data.status_verifikasi = st;
  }

  const updated = await prisma.pkksBuktiDukung.update({ where: { id: buktiId }, data });
  await invalidatePkksCache(tenantId);
  return updated;
}

export async function deleteBuktiDukung(tenantId: string, buktiId: string) {
  const existing = await prisma.pkksBuktiDukung.findFirst({
    where: { id: buktiId, tenant_id: tenantId },
  });
  if (!existing) throw new PkksError('Bukti dukung tidak ditemukan.', 404);
  await prisma.pkksBuktiDukung.delete({ where: { id: buktiId } });
  await invalidatePkksCache(tenantId);
  return { deleted: true };
}

export async function configureVisitasiToken(
  tenantId: string,
  siklusId: string,
  payload: { enabled?: boolean; regenerate?: boolean; kode_akses?: string | null; expires_in_days?: number | null }
) {
  const existing = await prisma.pkksSiklus.findFirst({
    where: { id: siklusId, tenant_id: tenantId },
  });
  if (!existing) throw new PkksError('Siklus PKKS tidak ditemukan.', 404);

  const enabled = payload.enabled !== undefined ? Boolean(payload.enabled) : existing.visitasi_enabled;
  let token = existing.visitasi_token;
  if ((enabled && !token) || payload.regenerate) {
    token = `pkks-${crypto.randomBytes(12).toString('hex')}`;
  }

  let expiresAt = existing.visitasi_expires_at;
  if (payload.expires_in_days !== undefined) {
    if (payload.expires_in_days === null || Number(payload.expires_in_days) <= 0) {
      expiresAt = null;
    } else {
      expiresAt = new Date(Date.now() + Number(payload.expires_in_days) * 86400_000);
    }
  }

  const kodeAkses =
    payload.kode_akses !== undefined
      ? sanitizeText(payload.kode_akses, 30) || null
      : existing.visitasi_kode_akses;

  const updated = await prisma.pkksSiklus.update({
    where: { id: siklusId },
    data: {
      visitasi_enabled: enabled,
      visitasi_token: token,
      visitasi_kode_akses: kodeAkses,
      visitasi_expires_at: expiresAt,
    },
    select: {
      id: true,
      visitasi_enabled: true,
      visitasi_token: true,
      visitasi_kode_akses: true,
      visitasi_expires_at: true,
    },
  });
  await invalidatePkksCache(tenantId);
  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC READ-ONLY VISITASI PENGAWAS
// ─────────────────────────────────────────────────────────────────────────────

async function findActiveVisitasiSiklus(token: string) {
  const cleanToken = sanitizeText(token, 80);
  if (!cleanToken) throw new PkksError('Token visitasi tidak valid.', 400);

  const siklus = await prisma.pkksSiklus.findUnique({
    where: { visitasi_token: cleanToken },
    include: {
      Tenant: {
        select: {
          id: true,
          name: true,
          subdomain: true,
          logo_url: true,
        },
      },
      TahunPelajaran: { select: { id: true, tahun: true } },
      Semester: { select: { id: true, nama_semester: true } },
      BuktiDukung: { orderBy: [{ kategori: 'asc' }, { created_at: 'desc' }] },
      CatatanVisitasi: { orderBy: { created_at: 'desc' } },
    },
  });

  if (!siklus || !siklus.visitasi_enabled) {
    throw new PkksError('Tautan visitasi PKKS tidak aktif atau tidak ditemukan.', 404);
  }
  if (siklus.visitasi_expires_at && new Date() > siklus.visitasi_expires_at) {
    throw new PkksError('Masa berlaku tautan visitasi PKKS telah berakhir.', 401);
  }
  return siklus;
}

export async function getPublicVisitasiByToken(token: string, pin?: string) {
  const siklus = await findActiveVisitasiSiklus(token);
  const sekolah = await prisma.sekolah.findFirst({
    where: { tenant_id: siklus.tenant_id },
    select: {
      nama: true,
      npsn: true,
      jenjang: true,
      alamat: true,
      kota: true,
      provinsi: true,
      telepon: true,
      email: true,
      website: true,
      kepala_sekolah: true,
      nip_kepala: true,
      logo_url: true,
    },
  });

  if (siklus.visitasi_kode_akses) {
    const providedPin = sanitizeText(pin, 30);
    if (!providedPin || providedPin !== siklus.visitasi_kode_akses) {
      return {
        requires_pin: true,
        pin_invalid: Boolean(providedPin),
        school_name: sekolah?.nama || siklus.Tenant.name,
        judul_periode: siklus.judul_periode,
      };
    }
  }

  const liveRadar = await buildLiveSsotRadar(
    siklus.tenant_id,
    siklus.tahun_pelajaran_id,
    siklus.semester_id,
    siklus
  );

  const safeSiklus = {
    id: siklus.id,
    judul_periode: siklus.judul_periode,
    status_siklus: siklus.status_siklus,
    kepsek_nama: siklus.kepsek_nama,
    kepsek_nip: siklus.kepsek_nip,
    pengawas_nama: siklus.pengawas_nama,
    pengawas_nip: siklus.pengawas_nip,
    pengawas_jabatan: siklus.pengawas_jabatan,
    pejabat_penilai_nama: siklus.pejabat_penilai_nama,
    pejabat_penilai_nip: siklus.pejabat_penilai_nip,
    pejabat_penilai_jabatan: siklus.pejabat_penilai_jabatan,
    sub_indikator_d3: siklus.sub_indikator_d3,
    target_perilaku: siklus.target_perilaku,
    rencana_kompetensi: siklus.rencana_kompetensi,
    perilaku_berakhlak: siklus.perilaku_berakhlak,
    baseline_tanggal: siklus.baseline_tanggal,
    baseline_fokus_diskusi: siklus.baseline_fokus_diskusi,
    baseline_catatan_observasi: siklus.baseline_catatan_observasi,
    baseline_status: siklus.baseline_status,
    midline_tanggal: siklus.midline_tanggal,
    midline_rencana_tindak_lanjut: siklus.midline_rencana_tindak_lanjut,
    midline_pelaksanaan_catatan: siklus.midline_pelaksanaan_catatan,
    midline_status: siklus.midline_status,
    endline_tanggal: siklus.endline_tanggal,
    endline_refleksi_capaian: siklus.endline_refleksi_capaian,
    endline_tantangan: siklus.endline_tantangan,
    endline_rencana_berkelanjutan: siklus.endline_rencana_berkelanjutan,
    endline_status: siklus.endline_status,
    rating_praktik_kinerja: siklus.rating_praktik_kinerja,
    rating_perilaku_kerja: siklus.rating_perilaku_kerja,
    predikat_kinerja: siklus.predikat_kinerja,
    catatan_tim_kinerja: siklus.catatan_tim_kinerja,
    TahunPelajaran: siklus.TahunPelajaran,
    Semester: siklus.Semester,
    BuktiDukung: siklus.BuktiDukung,
    CatatanVisitasi: siklus.CatatanVisitasi,
  };

  return {
    requires_pin: false,
    sekolah: sekolah || { nama: siklus.Tenant.name, logo_url: siklus.Tenant.logo_url },
    siklus: safeSiklus,
    live_radar: liveRadar,
    referensi: {
      sub_indikator_d3: PKKS_D3_SUB_INDIKATORS,
      dokumen_akuntabilitas: PKKS_DOKUMEN_AKUNTABILITAS,
    },
  };
}

export async function submitPublicVisitasiCatatan(
  token: string,
  pin: string | undefined,
  payload: Record<string, unknown>
) {
  const siklus = await findActiveVisitasiSiklus(token);
  if (siklus.visitasi_kode_akses && sanitizeText(pin, 30) !== siklus.visitasi_kode_akses) {
    throw new PkksError('Kode akses visitasi tidak valid.', 401);
  }

  const namaPengawas = sanitizeText(payload.nama_pengawas, 150);
  const isiCatatan = sanitizeText(payload.isi_catatan, 4000);
  if (!namaPengawas) throw new PkksError('Nama pengawas/penilai wajib diisi.');
  if (!isiCatatan) throw new PkksError('Isi catatan visitasi wajib diisi.');

  const tahapRaw = String(payload.tahap || 'UMUM').toUpperCase();
  const tahap = ['BASELINE', 'MIDLINE', 'ENDLINE', 'UMUM'].includes(tahapRaw) ? tahapRaw : 'UMUM';

  const created = await prisma.pkksVisitasiCatatan.create({
    data: {
      tenant_id: siklus.tenant_id,
      siklus_id: siklus.id,
      nama_pengawas: namaPengawas,
      jabatan_pengawas: sanitizeText(payload.jabatan_pengawas, 120) || null,
      tahap,
      isi_catatan: isiCatatan,
      rekomendasi: sanitizeText(payload.rekomendasi, 2000) || null,
    },
  });
  await invalidatePkksCache(siklus.tenant_id);
  return created;
}
