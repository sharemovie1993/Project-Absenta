import React from 'react';
import { UniversalDocumentSignatures } from '@/components/ui/PrintHeader';
import {
  SectionHeader,
  Row,
  NilaiTable,
  formatTanggal,
  buildDynamicSemesterSlots,
  sortAkademikChronological,
} from './BukuIndukSheetShared';

interface BukuIndukSheet4Props {
  siswa: any;
  tenantInfo?: any;
}

export const BukuIndukSheet4: React.FC<BukuIndukSheet4Props> = ({ siswa, tenantInfo }) => {
  const akademikList: any[] = siswa?.SiswaAkademik || [];
  const sortedAkademik = sortAkademikChronological(akademikList);
  const semesterSlots = buildDynamicSemesterSlots(sortedAkademik, 4, 6, true);
  const maxSemNo = semesterSlots.length > 0 ? semesterSlots[semesterSlots.length - 1].semesterNo : 6;

  // PKL
  const rootPkl = Array.isArray(siswa?.SiswaPkl)
    ? siswa.SiswaPkl
    : siswa?.SiswaPkl
    ? [siswa.SiswaPkl]
    : [];
  const pklList: any[] =
    rootPkl.length > 0
      ? rootPkl
      : sortedAkademik.flatMap((ak: any) =>
          Array.isArray(ak?.SiswaPkl) ? ak.SiswaPkl : ak?.SiswaPkl ? [ak.SiswaPkl] : []
        );

  // UKK
  const ukkList: any[] =
    siswa?.SertifikatUkk && siswa.SertifikatUkk.length > 0
      ? siswa.SertifikatUkk
      : sortedAkademik.flatMap((ak: any) => ak?.SertifikatUkk || []);

  // Kelulusan
  const kelulusan =
    (Array.isArray(siswa?.KelulusanSiswa) && siswa.KelulusanSiswa.length > 0
      ? siswa.KelulusanSiswa[0]
      : null) ||
    (!Array.isArray(siswa?.KelulusanSiswa) && siswa?.KelulusanSiswa) ||
    sortedAkademik.flatMap((ak: any) => ak?.KelulusanSiswa || [])[0] ||
    null;

  // Tracer
  const tracer = Array.isArray(siswa?.HubinTracerStudy)
    ? siswa.HubinTracerStudy[0]
    : siswa?.HubinTracerStudy || null;

  const today = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const cityName = (() => {
    const name = tenantInfo?.name || '';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return parts.slice(-2).join(' ');
    return name || 'Purwakarta';
  })();

  return (
    <div style={{ fontFamily: "'Times New Roman', serif", fontSize: '11pt', lineHeight: 1.4 }}>
      {/* Section 1: Nilai Akademik Sem 4–6+ */}
      <SectionHeader title={`Nilai Akademik Semester 4 – ${maxSemNo}`} />
      {semesterSlots.map((slot) => (
        <NilaiTable
          key={slot.semesterNo}
          nilaiList={slot.record?.NilaiSiswa || []}
          semLabel={slot.label}
          absensiRekap={slot.record?.absensi_rekap || null}
        />
      ))}

      {/* Section 2: PKL */}
      <SectionHeader title="Praktik Kerja Lapangan (PKL)" />
      {pklList.length === 0 ? (
        <p style={{ fontSize: '10pt', color: '#666', fontStyle: 'italic', paddingLeft: '4px' }}>
          Tidak ada data PKL.
        </p>
      ) : (
        pklList.map((pkl: any, idx: number) => (
          <div key={idx} style={{ marginBottom: '8px' }}>
            {pklList.length > 1 && (
              <div style={{ fontWeight: 600, fontSize: '10pt', color: '#444', paddingLeft: '4px', marginBottom: '2px' }}>
                PKL {idx + 1}
              </div>
            )}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5pt' }}>
              <tbody>
                <Row label="Nama DUDI / Mitra" value={pkl?.nama_mitra || pkl?.Mitra?.nama || pkl?.nama_dudi} />
                <Row label="Bidang Keahlian" value={pkl?.bidang_keahlian} />
                <Row label="Tanggal Mulai" value={formatTanggal(pkl?.tanggal_mulai)} />
                <Row label="Tanggal Selesai" value={formatTanggal(pkl?.tanggal_selesai)} />
                <Row label="Nilai PKL" value={pkl?.nilai_pkl ?? pkl?.nilai_akhir_pkl} />
                <Row label="Predikat PKL" value={pkl?.predikat_pkl} />
              </tbody>
            </table>
          </div>
        ))
      )}

      {/* Section 3: UKK */}
      <SectionHeader title="Uji Kompetensi Keahlian (UKK)" />
      {ukkList.length === 0 ? (
        <p style={{ fontSize: '10pt', color: '#666', fontStyle: 'italic', paddingLeft: '4px' }}>
          Tidak ada data UKK.
        </p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt', marginTop: '6px' }}>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9' }}>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center', width: '5%' }}>No.</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'left' }}>No. Sertifikat</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Tahun</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Nilai</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Predikat</th>
              <th style={{ border: '0.5px solid #000', padding: '3px 6px', textAlign: 'center' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {ukkList.map((ukk: any, i: number) => (
              <tr key={i}>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>{i + 1}</td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px' }}>{ukk?.no_sertifikat || ukk?.nomor_sertifikat || '-'}</td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {ukk?.tahun_ukk || (ukk?.tanggal_terbit ? new Date(ukk.tanggal_terbit).getFullYear() : '-')}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>
                  {ukk?.nilai_ukk ?? ukk?.nilai_praktik ?? '-'}
                </td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>{ukk?.predikat || '-'}</td>
                <td style={{ border: '0.5px solid #000', padding: '2px 6px', textAlign: 'center' }}>{ukk?.status_kelulusan_ukk || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Section 4: Kelulusan / SKL */}
      <SectionHeader title="Kelulusan / SKL" />
      {kelulusan ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5pt' }}>
          <tbody>
            <Row label="Nomor SKL" value={kelulusan?.nomor_skl} />
            <Row label="Tanggal Lulus" value={formatTanggal(kelulusan?.tanggal_lulus)} />
            <Row label="Status Kelulusan" value={kelulusan?.status_kelulusan} />
            <Row label="Rata-rata Nilai" value={kelulusan?.rata_rata_nilai} />
            <Row label="Keterangan" value={kelulusan?.keterangan_kelulusan || kelulusan?.catatan} />
          </tbody>
        </table>
      ) : (
        <p style={{ fontSize: '10pt', color: '#666', fontStyle: 'italic', paddingLeft: '4px' }}>
          Tidak ada data kelulusan.
        </p>
      )}

      {/* Section 5: Tracer Study / Alumni */}
      <SectionHeader title="Tracer Study / Alumni" />
      {tracer ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5pt' }}>
          <tbody>
            <Row label="Status Alumni" value={tracer?.status_alumni} />
            <Row label="Nama Instansi / Kampus" value={tracer?.nama_instansi || tracer?.perusahaan_nama || tracer?.universitas_nama || tracer?.usaha_nama} />
            <Row label="Jurusan / Posisi" value={tracer?.jurusan || tracer?.posisi || tracer?.program_studi || tracer?.usaha_bidang} />
            <Row label="Tahun Lulus / Masuk" value={tracer?.tahun_masuk || tracer?.tahun_lulus} />
            <Row label="Keterangan" value={tracer?.keterangan} />
          </tbody>
        </table>
      ) : (
        <p style={{ fontSize: '10pt', color: '#666', fontStyle: 'italic', paddingLeft: '4px' }}>
          Tidak ada data tracer study.
        </p>
      )}

      {/* Section 6: Tanda Tangan Menggunakan Universal Signature Engine */}
      <div className="mt-6 w-full page-break-inside-avoid">
        <UniversalDocumentSignatures
          layout="dual_walas_kepsek"
          titimangsaCity={cityName}
          titimangsaDate={today}
          spacingHeightMm={18}
        />
      </div>
    </div>
  );
};
