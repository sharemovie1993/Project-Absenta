export type HubinAssessmentMode = 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE';

export interface PklSertifikatReadiness {
  eligible: boolean;
  reason: string;
  assessment_mode: HubinAssessmentMode;
  has_placement: boolean;
  status_pkl: string | null;
  mitra_nama: string | null;
  dudi_filled: number;
  dudi_total: 8;
  dudi_complete: boolean;
  has_pimpinan: boolean;
  has_instruktur: boolean;
  sidang_required: boolean;
  sidang_filled: number;
  sidang_total: 4;
  sidang_complete: boolean;
  laporan_required: boolean;
  has_laporan: boolean;
  nilai_akhir_pkl: number | null;
  predikat_pkl: string | null;
  is_nilai_tuntas: boolean;
  missing_items: string[];
}

export interface EvaluateSertifikatPklOptions {
  isSmk?: boolean;
  assessmentMode?: HubinAssessmentMode;
  hasActiveReplacement?: boolean;
  minPassingScore?: number;
}

/**
 * Memeriksa apakah nilai komponen penilaian PKL valid dan terisi (> 0).
 */
export function isPositiveScore(v: unknown): boolean {
  return v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v)) && Number(v) > 0;
}

/**
 * Memilih record SiswaPkl terbaik per siswa sambil mencegah record lama berlabel Mutasi
 * menimpa penempatan aktif baru yang sedang berjalan.
 */
export function selectBestPklRecord<T extends Record<string, any>>(records: T[]): {
  primary: T | null;
  hasActiveReplacement: boolean;
} {
  const valid = (records || []).filter((r) => String(r?.status || '').toUpperCase() !== 'BATAL');
  if (valid.length === 0) {
    return { primary: null, hasActiveReplacement: false };
  }

  const hasActiveNonMutasi = valid.some(
    (r) =>
      String(r?.status || '').toUpperCase() === 'AKTIF' &&
      !String(r?.catatan_pkl || '').includes('Mutasi:')
  );

  const hasMutasiSelesai = valid.some(
    (r) =>
      String(r?.status || '').toUpperCase() === 'SELESAI' &&
      String(r?.catatan_pkl || '').includes('Mutasi:')
  );

  const candidates = hasActiveNonMutasi
    ? valid.filter(
        (r) =>
          !(
            String(r?.status || '').toUpperCase() === 'SELESAI' &&
            String(r?.catatan_pkl || '').includes('Mutasi:')
          )
      )
    : valid;

  const pool = candidates.length > 0 ? candidates : valid;

  const sorted = [...pool].sort((a, b) => {
    const aDone = String(a?.status || '').toUpperCase() === 'SELESAI' ? 1 : 0;
    const bDone = String(b?.status || '').toUpperCase() === 'SELESAI' ? 1 : 0;
    if (bDone !== aDone) return bDone - aDone;

    const aScore = a?.nilai_akhir_pkl != null ? 1 : 0;
    const bScore = b?.nilai_akhir_pkl != null ? 1 : 0;
    if (bScore !== aScore) return bScore - aScore;

    return new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime();
  });

  return {
    primary: sorted[0] || null,
    hasActiveReplacement: hasActiveNonMutasi && hasMutasiSelesai,
  };
}

/**
 * Mengevaluasi kelayakan dan rangkuman kesiapan cetak Sertifikat PKL secara ketat (SSoT).
 */
export function evaluateSertifikatPklEligibility(
  pklRecord: Record<string, any> | null | undefined,
  options?: EvaluateSertifikatPklOptions
): PklSertifikatReadiness {
  const assessmentMode: HubinAssessmentMode = options?.assessmentMode || 'DUDI_ONLY';
  const minPassingScore = options?.minPassingScore ?? 70;
  const sidangRequired = assessmentMode === 'DUDI_SIDANG' || assessmentMode === 'COMPOSITE';
  const laporanRequired = assessmentMode === 'COMPOSITE';

  const statusPkl = pklRecord?.status ? String(pklRecord.status).toUpperCase() : null;
  const mitraNama = pklRecord?.Mitra?.nama || pklRecord?.mitra_nama || null;

  const dudiFields: Array<{ label: string; value: unknown }> = [
    { label: 'Teknis', value: pklRecord?.hard_kompetensi_teknis },
    { label: 'K3LH', value: pklRecord?.hard_sop_k3lh },
    { label: 'Alur Bisnis', value: pklRecord?.hard_alur_bisnis },
    { label: 'Disiplin', value: pklRecord?.soft_kedisiplinan },
    { label: 'Inisiatif', value: pklRecord?.soft_kerajinan_inisiatif },
    { label: 'Kerjasama', value: pklRecord?.soft_kerjasama },
    { label: 'Kejujuran', value: pklRecord?.soft_kejujuran },
    { label: 'T.Jawab', value: pklRecord?.soft_tanggung_jawab },
  ];

  const missingDudiLabels: string[] = [];
  let dudiFilled = 0;
  for (const field of dudiFields) {
    if (isPositiveScore(field.value)) {
      dudiFilled += 1;
    } else {
      missingDudiLabels.push(field.label);
    }
  }

  const hasPimpinan =
    typeof pklRecord?.penanggung_jawab_nama === 'string' &&
    pklRecord.penanggung_jawab_nama.trim().length > 0;
  const hasInstruktur =
    typeof pklRecord?.instruktur_nama === 'string' &&
    pklRecord.instruktur_nama.trim().length > 0;

  const dudiComplete = dudiFilled === 8 && hasPimpinan && hasInstruktur;

  const nilaiJson = (pklRecord?.nilai_json as Record<string, any>) || {};
  const sidangValues = [
    nilaiJson.sidang_portofolio,
    nilaiJson.sidang_materi,
    nilaiJson.sidang_komunikasi,
    nilaiJson.sidang_sikap,
  ];
  const sidangFilled = sidangValues.filter(isPositiveScore).length;
  const sidangComplete = !sidangRequired || sidangFilled === 4;

  const hasLaporan = isPositiveScore(nilaiJson.nilai_laporan);

  const nilaiAkhir = isPositiveScore(pklRecord?.nilai_akhir_pkl)
    ? Number(pklRecord?.nilai_akhir_pkl)
    : null;

  const rawPredikat =
    typeof pklRecord?.predikat_pkl === 'string' ? pklRecord.predikat_pkl.trim() : '';
  const predikat = rawPredikat !== '' && rawPredikat !== '-' ? rawPredikat : null;

  const isNilaiTuntas =
    nilaiAkhir !== null &&
    nilaiAkhir >= minPassingScore &&
    predikat !== null &&
    predikat.toLowerCase() !== 'kurang';

  const missingItems: string[] = [];

  if (options?.isSmk === false) {
    missingItems.push('Hanya untuk jenjang SMK');
  } else if (!pklRecord) {
    missingItems.push('Belum ada penempatan PKL di Hubin');
  } else if (statusPkl === 'BATAL') {
    missingItems.push('Penempatan PKL berstatus BATAL');
  } else {
    if (
      options?.hasActiveReplacement &&
      String(pklRecord.catatan_pkl || '').includes('Mutasi:')
    ) {
      missingItems.push('Penempatan PKL lanjutan (Mutasi) masih AKTIF');
    }

    if (statusPkl !== 'SELESAI') {
      missingItems.push('Status PKL masih AKTIF (belum SELESAI)');
    }

    if (dudiFilled < 8) {
      missingItems.push(
        dudiFilled === 0
          ? 'Nilai DUDI belum diisi (0/8)'
          : `Nilai DUDI belum lengkap (${dudiFilled}/8: kurang ${missingDudiLabels.join(', ')})`
      );
    }

    if (!hasPimpinan) {
      missingItems.push('Nama Pimpinan DUDI kosong');
    }

    if (!hasInstruktur) {
      missingItems.push('Nama Instruktur DUDI kosong');
    }

    if (sidangRequired && sidangFilled < 4) {
      missingItems.push(
        sidangFilled === 0
          ? 'Nilai Sidang belum diisi (0/4)'
          : `Nilai Sidang belum lengkap (${sidangFilled}/4)`
      );
    }

    if (laporanRequired && !hasLaporan) {
      missingItems.push('Nilai Laporan PKL belum diisi');
    }

    if (nilaiAkhir === null || !predikat) {
      missingItems.push('Nilai akhir & predikat belum tervalidasi');
    } else if (!isNilaiTuntas) {
      missingItems.push(`Nilai akhir (${nilaiAkhir}) < KKM ${minPassingScore}`);
    }
  }

  const eligible = missingItems.length === 0;
  const reason = eligible ? '' : missingItems.join(' • ');

  return {
    eligible,
    reason,
    assessment_mode: assessmentMode,
    has_placement: Boolean(pklRecord),
    status_pkl: statusPkl,
    mitra_nama: mitraNama,
    dudi_filled: dudiFilled,
    dudi_total: 8,
    dudi_complete: dudiComplete,
    has_pimpinan: hasPimpinan,
    has_instruktur: hasInstruktur,
    sidang_required: sidangRequired,
    sidang_filled: sidangFilled,
    sidang_total: 4,
    sidang_complete: sidangComplete,
    laporan_required: laporanRequired,
    has_laporan: hasLaporan,
    nilai_akhir_pkl: nilaiAkhir,
    predikat_pkl: predikat,
    is_nilai_tuntas: isNilaiTuntas,
    missing_items: missingItems,
  };
}
