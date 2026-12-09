/**
 * Single Source of Truth (SSOT) untuk label tampilan Mapel + Unit Pengajaran (Team Teaching).
 * Format kanonik: "<Nama Mapel> — <Nama Unit>" (mis. "DDPK TM — PDTM").
 * Anti-duplikat bila unit kosong atau sudah termuat dalam nama mapel.
 */
export function formatMapelUnitLabel(
  mapelNama?: string | null,
  unitNama?: string | null,
  fallback = '-'
): string {
  const cleanMapel = String(mapelNama || '').trim();
  const cleanUnit = String(unitNama || '').trim();
  if (!cleanMapel && !cleanUnit) return fallback;
  if (!cleanMapel) return cleanUnit;
  if (!cleanUnit) return cleanMapel;
  if (cleanMapel.toLowerCase().includes(cleanUnit.toLowerCase())) {
    return cleanMapel;
  }
  return `${cleanMapel} — ${cleanUnit}`;
}

/**
 * Ekstrak label Mapel + Unit langsung dari record Prisma (JadwalKBM / SesiAbsensi / GuruMapel)
 * yang memiliki relasi Mapel & UnitPengajaran.
 */
export function formatRecordMapelUnitLabel(
  record?: {
    Mapel?: { nama_mapel?: string | null } | null;
    UnitPengajaran?: { nama_unit?: string | null } | null;
    jenis_kegiatan?: string | null;
  } | null,
  fallback = '-'
): string {
  const baseLabel = record?.Mapel?.nama_mapel || record?.jenis_kegiatan || '';
  return formatMapelUnitLabel(baseLabel, record?.UnitPengajaran?.nama_unit, fallback);
}
