/**
 * SSOT (Single Source of Truth) Narasi Default Ketarunaan.
 *
 * Dipakai bersama oleh:
 *  - Editor nilai live  : KetarunaanPenilaianTab.tsx (calculateLiveFinal)
 *  - Modal sertifikat   : SertifikatKetarunaanModal.tsx (fallback HTML)
 *  - Engine PDF cetak   : utils/print/modules/pdfSertifikatKetarunaan.ts (fallback vektor)
 *
 * JANGAN menyalin ulang teks narasi ini di tempat lain. Cukup import dari sini.
 *
 * CATATAN LINTAS-STACK: Backend menyimpan narasi ini ke kolom deskripsi_rapor
 * (lihat ketarunaan-penilaian.service.ts). Karena backend & frontend terpisah,
 * definisinya tidak bisa berbagi satu file — bila redaksi diubah, ubah di KEDUA
 * sisi (backend + util ini) agar data tersimpan & tampilan tetap konsisten.
 */

export type KetarunaanMode = 'FULL_TARUNA' | 'SEMI_TARUNA';
export type KetarunaanGrade = 'A' | 'B' | 'C' | 'D';

/** Kata predikat untuk template FULL_TARUNA (di belakang frasa "... dengan <kata>."). */
export function getKetarunaanPredikatAdjective(grade: string | null | undefined): string {
  const g = String(grade || '').trim().toUpperCase();
  if (g === 'A') return 'sangat baik';
  if (g === 'B') return 'baik';
  if (g === 'C') return 'cukup';
  return 'perlu bimbingan';
}

/**
 * Menghasilkan narasi default Ketarunaan sesuai mode pelatihan & predikat.
 * FULL_TARUNA : redaksi baru dengan kata predikat mengikuti A/B/C/D.
 * SEMI_TARUNA : redaksi pembiasaan (tidak diubah).
 */
export function buildKetarunaanNarasi(
  mode: KetarunaanMode | string | null | undefined,
  grade: string | null | undefined
): string {
  const g = String(grade || '').trim().toUpperCase();

  if (String(mode || '').toUpperCase() === 'FULL_TARUNA') {
    return (
      'Ananda telah mengikuti kegiatan ketarunaan, melaksanakan PBB, menunjukkan sikap disiplin, ' +
      'serta memiliki mental yang kuat, percaya diri dan bertanggung jawab dengan ' +
      getKetarunaanPredikatAdjective(g) +
      '.'
    );
  }

  // SEMI_TARUNA
  if (g === 'A') {
    return 'Menunjukkan komitmen kedisiplinan dan kepatuhan tata tertib yang sangat tinggi. Kebugaran jasmani terpelihara dengan prima serta menerapkan budaya kerja 5R dan etos tanggung jawab secara konsisten.';
  }
  if (g === 'B') {
    return 'Memiliki kedisiplinan dan kebugaran jasmani yang baik. Mampu mengikuti apel dan kegiatan pembiasaan sekolah dengan tertib serta berakhlak mulia.';
  }
  if (g === 'C') {
    return 'Cukup tertib dalam mengikuti pembiasaan sekolah dan kebugaran dasar. Perlu meningkatkan ketepatan waktu dan kerapian atribut seragam.';
  }
  return 'Perlu pembinaan khusus dalam hal kedisiplinan, kehadiran pembiasaan pagi, dan pembentukan karakter etos kerja.';
}
