import React from 'react';
import {
  SectionHeader,
  NilaiTable,
  buildDynamicSemesterSlots,
  sortAkademikChronological,
} from './BukuIndukSheetShared';

interface BukuIndukSheet3Props {
  siswa: any;
}

interface P5TableProps {
  p5List: any[];
  semLabel: string;
}

const P5Table: React.FC<P5TableProps> = ({ p5List, semLabel }) => (
  <div style={{ marginBottom: '10px' }}>
    <div style={{ fontWeight: 600, fontSize: '10pt', marginBottom: '4px', color: '#333' }}>
      {semLabel}
    </div>
    {p5List.length === 0 ? (
      <p style={{ fontSize: '9.5pt', color: '#888', fontStyle: 'italic', paddingLeft: '4px' }}>
        Tidak ada data P5.
      </p>
    ) : (
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
        <thead>
          <tr style={{ backgroundColor: '#f1f5f9' }}>
            <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>Tema / Projek P5</th>
            <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '18%' }}>
              Predikat
            </th>
          </tr>
        </thead>
        <tbody>
          {p5List.map((p: any, i: number) => (
            <tr key={i}>
              <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                {p?.tema_p5 || p?.tema || p?.Projek?.judul || p?.dimensi || '-'}
              </td>
              <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                {p?.predikat || p?.kualifikasi || p?.nilai || '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);

export const BukuIndukSheet3: React.FC<BukuIndukSheet3Props> = ({ siswa }) => {
  const akademikList: any[] = siswa?.SiswaAkademik || [];
  const sortedAkademik = sortAkademikChronological(akademikList);
  const semesterSlots = buildDynamicSemesterSlots(sortedAkademik, 1, 3, false);

  const eskulList: any[] = sortedAkademik.flatMap((ak: any) => {
    const nilaiEskul: any[] = ak?.NilaiEskul || [];
    return nilaiEskul.map((e: any) => ({
      ...e,
      tahunPelajaran: ak?.TahunPelajaran?.tahun || ak?.tahunPelajaran?.tahun || '-',
    }));
  });

  return (
    <div style={{ fontFamily: "'Times New Roman', serif", fontSize: '11pt', lineHeight: 1.4 }}>
      {/* Section 1: Nilai Akademik Sem 1–3 */}
      <SectionHeader title="Nilai Akademik Semester 1 – 3" />
      {semesterSlots.map((slot) => (
        <NilaiTable
          key={slot.semesterNo}
          nilaiList={slot.record?.NilaiSiswa || []}
          semLabel={slot.label}
          absensiRekap={slot.record?.absensi_rekap || null}
        />
      ))}

      {/* Section 2: P5 */}
      <SectionHeader title="Projek Penguatan Profil Pelajar Pancasila (P5)" />
      {semesterSlots.map((slot) => (
        <P5Table
          key={`p5-${slot.semesterNo}`}
          p5List={slot.record?.P5NilaiSiswa || []}
          semLabel={slot.label}
        />
      ))}

      {/* Section 3: Ekstrakurikuler */}
      <SectionHeader title="Ekstrakurikuler" />
      {eskulList.length === 0 ? (
        <p style={{ fontSize: '10pt', color: '#666', fontStyle: 'italic', paddingLeft: '4px' }}>
          Tidak ada data ekstrakurikuler.
        </p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt', marginTop: '6px' }}>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9' }}>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '5%' }}>No.</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>Nama Eskul</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '14%' }}>Predikat</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>Keterangan</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '18%' }}>Tahun Pelajaran</th>
            </tr>
          </thead>
          <tbody>
            {eskulList.map((e: any, i: number) => (
              <tr key={i}>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>{i + 1}</td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                  {e?.JenisKegiatanMaster?.nama || e?.nama_eskul || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {e?.predikat || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                  {e?.keterangan || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {e?.tahunPelajaran || '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
