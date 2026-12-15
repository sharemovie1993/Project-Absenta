/**
 * biodataEntryTpResolver.ts
 * SSOT helper untuk meresolusi Tahun Pelajaran Awal (Angkatan Masuk) siswa
 * saat mengambil Setting Rapor (Kepala Sekolah & Titimangsa) pada cetak Biodata Rapor.
 */

export interface EntryTpCandidate {
  id: string;
  tahun: string;
  is_active?: boolean;
}

export function parseTpStartYear(tahun?: string | null): number | null {
  if (!tahun) return null;
  const match = String(tahun).match(/\b(20\d{2}|19\d{2})\b/);
  return match ? Number(match[1]) : null;
}

export function inferEntryStartYearFromDate(tanggalMasuk?: string | Date | null): number | null {
  if (!tanggalMasuk) return null;
  const d = new Date(tanggalMasuk);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1..12
  // Tahun ajaran baru Indonesia dimulai Juli (bulan >= 7)
  return month >= 7 ? year : year - 1;
}

export function inferEntryStartYearFromTingkat(
  tingkat?: number | null,
  currentTpStartYear?: number | null
): number | null {
  if (!tingkat || !currentTpStartYear) return null;
  const t = Number(tingkat);
  if (!Number.isFinite(t) || t <= 0) return null;
  const tingkatMin = t >= 10 ? 10 : t >= 7 ? 7 : 1;
  const diff = Math.max(0, t - tingkatMin);
  return currentTpStartYear - diff;
}

export function resolveBiodataEntryTahunPelajaran(params: {
  siswa?: any;
  tpList: EntryTpCandidate[];
  fallbackTpId?: string;
  explicitSettingsTpId?: string;
}): {
  tpId: string;
  matchedTp: EntryTpCandidate | null;
  source: 'explicit' | 'tanggal_masuk' | 'tingkat' | 'fallback';
} {
  const { siswa, tpList, fallbackTpId, explicitSettingsTpId } = params;

  if (explicitSettingsTpId) {
    const explicitTp = tpList.find((tp) => tp.id === explicitSettingsTpId) || null;
    return {
      tpId: explicitSettingsTpId,
      matchedTp: explicitTp,
      source: 'explicit',
    };
  }

  const currentTp =
    tpList.find((tp) => tp.id === fallbackTpId) ||
    tpList.find((tp) => tp.is_active) ||
    tpList[0] ||
    null;

  const fromDate = inferEntryStartYearFromDate(siswa?.tanggal_masuk);
  if (fromDate) {
    const matched = tpList.find((tp) => parseTpStartYear(tp.tahun) === fromDate) || null;
    if (matched) {
      return { tpId: matched.id, matchedTp: matched, source: 'tanggal_masuk' };
    }
  }

  const currentStartYear = parseTpStartYear(currentTp?.tahun);
  const tingkat = siswa?.Kelas?.tingkat ?? siswa?.tingkat ?? null;
  const fromTingkat = inferEntryStartYearFromTingkat(tingkat, currentStartYear);
  if (fromTingkat) {
    const matched = tpList.find((tp) => parseTpStartYear(tp.tahun) === fromTingkat) || null;
    if (matched) {
      return { tpId: matched.id, matchedTp: matched, source: 'tingkat' };
    }
  }

  return {
    tpId: fallbackTpId || currentTp?.id || '',
    matchedTp: currentTp,
    source: 'fallback',
  };
}
