import React from 'react';
import { SectionHeader, Row, formatTanggal, sortAkademikChronological } from './BukuIndukSheetShared';

interface BukuIndukSheet2Props {
  siswa: any;
}

export const BukuIndukSheet2: React.FC<BukuIndukSheet2Props> = ({ siswa }) => {
  const akademikList: any[] = siswa?.SiswaAkademik || [];
  const sortedAkademik = sortAkademikChronological(akademikList);

  const kelasAwal = sortedAkademik[0]?.Kelas?.nama_kelas || sortedAkademik[0]?.kelas?.nama_kelas || '-';

  const rootPrestasi: any[] = siswa?.PrestasiSiswa || [];
  const nestedPrestasi: any[] = akademikList.flatMap((ak: any) => ak?.PrestasiSiswa || []);
  const prestasiList: any[] = rootPrestasi.length > 0 ? rootPrestasi : nestedPrestasi;

  return (
    <div style={{ fontFamily: "'Times New Roman', serif", fontSize: '11pt', lineHeight: 1.4 }}>
      {/* Section 1: Data Masuk / Keluar Sekolah */}
      <SectionHeader title="Data Masuk / Keluar Sekolah" />
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5pt' }}>
        <tbody>
          <Row label="Tanggal Masuk" value={formatTanggal(siswa?.tanggal_masuk)} />
          <Row label="Kelas Awal Masuk" value={kelasAwal} />
          <Row label="Tanggal Keluar" value={formatTanggal(siswa?.tanggal_keluar)} />
          <Row label="Alasan Keluar" value={siswa?.alasan_keluar} />
        </tbody>
      </table>

      {/* Section 2: Riwayat Kelas */}
      <SectionHeader title="Riwayat Kelas (Rekap Tahunan)" />
      {sortedAkademik.length === 0 ? (
        <p style={{ fontSize: '10pt', color: '#666', fontStyle: 'italic', paddingLeft: '4px' }}>
          Tidak ada data riwayat kelas.
        </p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt', marginTop: '6px' }}>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9' }}>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '5%' }}>No.</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>Tahun Pelajaran</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>Semester</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>Kelas</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {sortedAkademik.map((ak: any, i: number) => (
              <tr key={i}>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>{i + 1}</td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                  {ak?.TahunPelajaran?.tahun || ak?.tahunPelajaran?.tahun || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                  {ak?.Semester?.nama_semester || ak?.semester?.nama_semester || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                  {ak?.Kelas?.nama_kelas || ak?.kelas?.nama_kelas || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {ak?.status || '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Section 3: Prestasi Siswa */}
      <SectionHeader title="Prestasi Siswa" />
      {prestasiList.length === 0 ? (
        <p style={{ fontSize: '10pt', color: '#666', fontStyle: 'italic', paddingLeft: '4px' }}>
          Tidak ada data prestasi.
        </p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt', marginTop: '6px' }}>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9' }}>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '5%' }}>No.</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>Nama Kegiatan</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Tingkat</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Juara/Peringkat</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Tahun</th>
            </tr>
          </thead>
          <tbody>
            {prestasiList.map((p: any, i: number) => (
              <tr key={i}>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>{i + 1}</td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>
                  {p?.nama_kegiatan || p?.nama_prestasi || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {p?.tingkat || p?.Jenis?.nama || '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {p?.peringkat || (p?.poin ? `${p.poin} Poin` : p?.keterangan || '-')}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {p?.tahun || (p?.tanggal ? new Date(p.tanggal).getFullYear() : '-')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
