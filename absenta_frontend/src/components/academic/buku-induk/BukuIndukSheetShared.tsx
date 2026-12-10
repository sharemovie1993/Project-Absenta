import React from 'react';

export const SectionHeader: React.FC<{ title: string }> = ({ title }) => (
  <div
    style={{
      fontWeight: 'bold',
      textTransform: 'uppercase',
      borderBottom: '1px solid #000',
      marginBottom: '6px',
      marginTop: '16px',
      fontSize: '10.5pt',
      letterSpacing: '0.5px',
    }}
  >
    {title}
  </div>
);

export function formatTanggal(val: string | null | undefined): string {
  if (!val) return '-';
  try {
    return new Date(val).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return val;
  }
}

export const Row: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <tr>
    <td style={{ width: '40%', padding: '1.5px 4px', verticalAlign: 'top', fontWeight: 500 }}>{label}</td>
    <td style={{ width: '2%', padding: '1.5px 2px', verticalAlign: 'top' }}>:</td>
    <td style={{ padding: '1.5px 4px', verticalAlign: 'top' }}>{value || '-'}</td>
  </tr>
);

export const getSemesterRank = (nama?: string | null): number => {
  const s = (nama || '').toLowerCase();
  if (s.includes('ganjil') || /\b1\b/.test(s)) return 1;
  if (s.includes('genap') || /\b2\b/.test(s)) return 2;
  return 3;
};

export const sortAkademikChronological = (akademikList: any[]): any[] => {
  return [...akademikList].sort((a, b) => {
    const tpA = a?.TahunPelajaran?.tahun || a?.tahunPelajaran?.tahun || '';
    const tpB = b?.TahunPelajaran?.tahun || b?.tahunPelajaran?.tahun || '';
    const cmpTp = tpA.localeCompare(tpB);
    if (cmpTp !== 0) return cmpTp;
    const semA = a?.Semester?.nama_semester || a?.semester?.nama_semester;
    const semB = b?.Semester?.nama_semester || b?.semester?.nama_semester;
    return getSemesterRank(semA) - getSemesterRank(semB);
  });
};

export interface BukuIndukSemesterSlot {
  semesterNo: number;
  record: any | null;
  label: string;
}

/**
 * Memetakan riwayat SiswaAkademik secara dinamis berdasarkan `semester_no` kanonik
 * (menangani siswa pindahan maupun SMK 4 tahun hingga 8 semester tanpa bergantung pada indeks array statis).
 */
export const buildDynamicSemesterSlots = (
  akademikList: any[],
  startSem: number,
  minEndSem: number,
  includeOverflowAfter = false
): BukuIndukSemesterSlot[] => {
  const sorted = sortAkademikChronological(akademikList);
  const bySemNo = new Map<number, any>();

  sorted.forEach((ak, idx) => {
    const semNo =
      typeof ak?.semester_no === 'number' && ak.semester_no > 0 ? ak.semester_no : idx + 1;
    if (!bySemNo.has(semNo)) {
      bySemNo.set(semNo, ak);
    } else {
      let nextNo = semNo + 1;
      while (bySemNo.has(nextNo)) nextNo++;
      bySemNo.set(nextNo, ak);
    }
  });

  const maxSemFromData = includeOverflowAfter
    ? Math.max(minEndSem, ...Array.from(bySemNo.keys(), (k) => (k >= startSem ? k : minEndSem)))
    : minEndSem;

  const slots: BukuIndukSemesterSlot[] = [];
  for (let semNo = startSem; semNo <= maxSemFromData; semNo++) {
    const record = bySemNo.get(semNo) || null;
    if (semNo > minEndSem && !record) continue;
    const tp = record?.TahunPelajaran?.tahun || record?.tahunPelajaran?.tahun || '';
    const kls = record?.Kelas?.nama_kelas || record?.kelas?.nama_kelas || '';
    const label = record
      ? `Semester ${semNo} — ${tp}${kls ? ` (${kls})` : ''}`
      : `Semester ${semNo}`;
    slots.push({ semesterNo: semNo, record, label });
  }
  return slots;
};

export const NilaiTable: React.FC<{ nilaiList: any[]; semLabel: string; absensiRekap?: { sakit: number; izin: number; alpa: number } | null }> = ({
  nilaiList,
  semLabel,
  absensiRekap,
}) => (
  <div style={{ marginBottom: '12px' }}>
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        fontWeight: 600,
        fontSize: '10pt',
        marginBottom: '4px',
        color: '#333',
      }}
    >
      <span>{semLabel}</span>
      {absensiRekap && (
        <span style={{ fontSize: '8.5pt', fontWeight: 400, color: '#555' }}>
          Ketidakhadiran: S {absensiRekap.sakit} · I {absensiRekap.izin} · A {absensiRekap.alpa} hari
        </span>
      )}
    </div>
    {nilaiList.length === 0 ? (
      <p style={{ fontSize: '9.5pt', color: '#888', fontStyle: 'italic', paddingLeft: '4px' }}>
        Tidak ada data nilai.
      </p>
    ) : (
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
        <thead>
          <tr style={{ backgroundColor: '#f1f5f9' }}>
            <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>
              Mata Pelajaran
            </th>
            <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '12%' }}>
              Nilai
            </th>
            <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '12%' }}>
              Predikat
            </th>
          </tr>
        </thead>
        <tbody>
          {nilaiList.map((n: any, i: number) => (
            <tr key={i}>
              <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                {n?.Mapel?.nama_mapel || n?.nama_mapel || '-'}
              </td>
              <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                {n?.nilai_akhir ?? n?.nilai_rapor_final ?? n?.nilai ?? '-'}
              </td>
              <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                {n?.predikat || '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);
