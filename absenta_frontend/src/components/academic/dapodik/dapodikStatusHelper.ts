export interface AbsentaStudentStatusMeta {
  code: string;
  label: string;
  isActive: boolean;
  badgeClass: string;
  detailText: string | null;
  printSummary: string;
}

const formatShortIndoDate = (raw: string | Date | null | undefined): string | null => {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

/**
 * SSOT Resolver Status Siswa di Absenta untuk tabel & lembar cetak integrasi Dapodik.
 * Menampilkan status (Aktif, Pindah, Keluar, Lulus, dll.) beserta alasan/tujuan & tanggal keluar.
 */
export function resolveAbsentaStudentStatus(
  absentaRaw: Record<string, any> | null | undefined,
  resolvedRombel?: string | null
): AbsentaStudentStatusMeta | null {
  if (!absentaRaw) return null;

  const rawCode = String(absentaRaw.status || 'AKTIF')
    .trim()
    .toUpperCase();

  const alasan = String(absentaRaw.alasan_keluar || '').trim();
  const catatan = String(absentaRaw.catatan || '').trim();
  const tglKeluar = formatShortIndoDate(absentaRaw.tanggal_keluar);
  const hasRombel = Boolean(
    resolvedRombel ||
      absentaRaw.SiswaAkademik?.[0]?.kelas?.nama_kelas ||
      absentaRaw.Kelas?.nama_kelas
  );

  let label = 'Aktif';
  let isActive = false;
  let badgeClass =
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  if (rawCode === 'AKTIF') {
    label = 'Aktif';
    isActive = true;
    badgeClass =
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70';
  } else if (rawCode === 'PINDAH' || rawCode === 'MUTASI' || rawCode === 'MUTASI_KELUAR') {
    label = 'Pindah';
    badgeClass =
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70';
  } else if (
    rawCode === 'KELUAR' ||
    rawCode === 'DROP_OUT' ||
    rawCode === 'DO' ||
    rawCode === 'MENGUNDURKAN_DIRI'
  ) {
    label = rawCode === 'DROP_OUT' || rawCode === 'DO' ? 'Drop Out' : 'Keluar';
    badgeClass =
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70';
  } else if (rawCode === 'LULUS' || rawCode === 'ALUMNI') {
    label = 'Lulus';
    badgeClass =
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70';
  } else if (rawCode === 'MENINGGAL') {
    label = 'Meninggal';
    badgeClass =
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  } else if (rawCode === 'NONAKTIF' || rawCode === 'TIDAK_AKTIF') {
    label = 'Nonaktif';
  } else {
    label = rawCode
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  let detailText: string | null = null;
  if (!isActive) {
    const reason = alasan || catatan;
    if (reason && tglKeluar) {
      detailText = `${reason} (${tglKeluar})`;
    } else if (reason) {
      detailText = reason;
    } else if (tglKeluar) {
      detailText = tglKeluar;
    }
  } else if (!hasRombel) {
    detailText = 'Belum masuk rombel';
  }

  const printSummary = detailText ? `${label} — ${detailText}` : label;

  return {
    code: rawCode,
    label,
    isActive,
    badgeClass,
    detailText,
    printSummary,
  };
}
