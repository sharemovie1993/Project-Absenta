import React from 'react';
import { PrintHeader } from '@/components/ui/PrintHeader';
import { formatNip } from '@/utils/academic/academicIdentityNormalizer';
import { resolveProfilePhotoUrl } from '@/lib/utils';
import { buildClassicExtendedModel } from '@/utils/print/modules/pdfSertifikatPkl';
import type { SertifikatModernRenderProps } from './SertifikatPklModernSheets';
import {
  PklSignaturesBlock,
  resolveActivePklSigners,
  resolveActiveBackPklSigners,
} from './PklSignaturesBlock';

export const SertifikatPklClassicExtendedFrontSheet: React.FC<SertifikatModernRenderProps> = React.memo(
  ({ certData, settings, tenantInfo, orgSigners, periodeMulai, periodeSelesai }) => {
    const model = buildClassicExtendedModel(certData, periodeMulai, periodeSelesai);
    const { student, schoolTitleName, waktuPelaksanaan, predikatTitle } = model;

    const showDefaultKop = settings.showDefaultKop !== false;
    const durasiJp = settings.overrideDurasiJp || String(certData.durasi_jp || '792');
    const kepsekNama = settings.overrideKepalaSekolah || certData.sekolah?.kepala_sekolah || '';
    const kepsekNipFormatted = formatNip(settings.overrideNipKepala ?? certData.sekolah?.nip_kepala);
    const introLine =
      settings.customIntroText?.trim() || `Kepala ${schoolTitleName} menerangkan bahwa:`;
    const footerNote =
      settings.customFooterNote?.trim() ||
      'Sertifikat ini merupakan bagian yang tidak terpisahkan dari IJAZAH siswa yang bersangkutan.';

    const useMultiFrontSig = Boolean(
      settings.sigPreset && settings.sigPreset !== '1_PIHAK_KEPSEK'
    );

    const kopTenantInfo = {
      name: tenantInfo.name || certData.sekolah?.nama,
      logo_url: settings.showLogoKanan ? (tenantInfo.logo_url || certData.sekolah?.logo_url) : undefined,
      logo_daerah_url: settings.showLogoKiri !== false ? (tenantInfo.logo_daerah_url || certData.sekolah?.logo_daerah) : undefined,
      address: tenantInfo.address || certData.sekolah?.alamat,
      phone: tenantInfo.phone || certData.sekolah?.telepon,
      email: tenantInfo.email || certData.sekolah?.email,
      website: tenantInfo.website || certData.sekolah?.website,
      nama_dinas_atas: tenantInfo.nama_dinas_atas,
      nama_dinas_bawah: tenantInfo.nama_dinas_bawah,
      nama_cabang_dinas: tenantInfo.nama_cabang_dinas,
      kode_pos: tenantInfo.kode_pos || certData.sekolah?.kode_pos,
      print_header_lines: tenantInfo.print_header_lines,
    };

    const fotoUrl = certData.siswa.foto ? resolveProfilePhotoUrl(certData.siswa.foto) : '';

    return (
      <div
        className="cert-modern-page w-[1050px] h-[742px] bg-white text-black relative overflow-hidden box-border select-text p-[18px]"
        style={{ letterSpacing: 'normal' }}
      >
        {/* Bingkai Formal Tipis */}
        <div className="w-full h-full border border-[#5a7aa8] px-10 py-6 flex flex-col justify-between box-border">
          <div>
            {/* Kop Surat Resmi */}
            {showDefaultKop && (
              <div className="w-full mb-2">
                <PrintHeader
                  variant="landscape"
                  tenantInfo={kopTenantInfo}
                  showLogoDaerah={settings.showLogoKiri !== false}
                  showLogoSekolah={settings.showLogoKanan}
                  className="!mb-1.5 !pb-1"
                />
              </div>
            )}

            {/* Judul 2 Baris + Garis Bawah + Nomor */}
            <div className="text-center mt-2 mb-3">
              <div className="text-[20px] font-black uppercase leading-tight text-black font-sans">
                SERTIFIKAT
              </div>
              <div className="inline-block border-b-[1.5px] border-black pb-0.5 px-4 mt-0.5">
                <span className="text-[16px] font-normal uppercase text-black font-sans">
                  PRAKTIK KERJA LAPANGAN (PKL)
                </span>
              </div>
              <div className="text-[11.5px] font-sans text-black mt-1">
                Nomor : {certData.nomor_sertifikat || '-'}
              </div>
            </div>

            {/* Kalimat Pembuka */}
            <div className="text-[12px] font-sans text-black mb-1.5 pl-14">
              {introLine}
            </div>

            {/* 5 Baris Biodata Siswa */}
            <div className="grid grid-cols-[245px_14px_1fr] gap-y-[3px] text-[12px] font-sans pl-24 mb-2">
              <div>Nama</div>
              <div>:</div>
              <div className="font-bold uppercase">{student.nama}</div>

              <div>Tempat Tanggal Lahir</div>
              <div>:</div>
              <div>{student.ttlFormatted}</div>

              <div>Nomor Induk Siswa (NIS)</div>
              <div>:</div>
              <div>{student.nis || '-'}</div>

              <div>Nomor Induk Siswa Nasional (NISN)</div>
              <div>:</div>
              <div>{student.nisn || '-'}</div>

              <div>Kompetensi Keahlian</div>
              <div>:</div>
              <div>{student.jurusanNama || student.programKeahlian || '-'}</div>
            </div>

            {/* 3 Baris Pelaksanaan PKL */}
            <div className="text-[12px] font-sans text-black mb-1 pl-14">
              Telah melaksanakan Praktik Kerja Lapangan (PKL) di:
            </div>
            <div className="grid grid-cols-[245px_14px_1fr] gap-y-[3px] text-[12px] font-sans pl-24 mb-2.5">
              <div>Nama Perusahaan /Instansi/Dunia Usaha</div>
              <div>:</div>
              <div className="font-bold uppercase">{certData.mitra.nama}</div>

              <div>Alamat</div>
              <div>:</div>
              <div>{certData.mitra.alamat || '-'}</div>

              <div>Waktu Pelaksanaan</div>
              <div>:</div>
              <div>{waktuPelaksanaan}</div>
            </div>

            {/* Klausul Penutup */}
            <div className="text-[12px] font-sans text-black leading-snug pl-14 space-y-1">
              <div>
                dan telah memenuhi waktu : <strong>{durasiJp} jam pelajaran (JP)</strong> dengan hasil :{' '}
                <strong>{predikatTitle}</strong>
              </div>
              <div>{footerNote}</div>
            </div>
          </div>

          {/* Bagian Bawah: Pas Foto 3x4 cm + Tanda Tangan */}
          {useMultiFrontSig ? (
            <div className="flex items-end gap-6 pl-24 pr-10 pt-2">
              <div className="w-[82px] h-[108px] border border-[#5a7aa8] flex flex-col items-center justify-center text-[11px] font-sans text-black shrink-0 overflow-hidden bg-white">
                {fotoUrl ? (
                  <img src={fotoUrl} alt="Pasfoto Siswa" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <span>Pas foto</span>
                    <span>3 x 4 cm</span>
                  </>
                )}
              </div>
              <div className="flex-1">
                <PklSignaturesBlock
                  signers={resolveActivePklSigners(
                    settings.sigPreset,
                    settings.customSigners,
                    certData,
                    {
                      showDudiName: settings.showDudiName,
                      showPicName: settings.showPicName,
                      overrideJabatan: settings.overrideJabatan,
                      kaprogName: orgSigners?.kaprogName,
                      kaprogNip: orgSigners?.kaprogNip,
                      wakaHubinName: orgSigners?.wakaHubinName,
                      wakaHubinNip: orgSigners?.wakaHubinNip,
                    }
                  )}
                  tanggalTerbit={certData.tanggal_terbit || ''}
                  variant="classic"
                />
              </div>
            </div>
          ) : (
            <div className="flex items-end justify-between pl-24 pr-20 pt-2">
              <div className="w-[82px] h-[108px] border border-[#5a7aa8] flex flex-col items-center justify-center text-[11px] font-sans text-black shrink-0 overflow-hidden bg-white">
                {fotoUrl ? (
                  <img src={fotoUrl} alt="Pasfoto Siswa" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <span>Pas foto</span>
                    <span>3 x 4 cm</span>
                  </>
                )}
              </div>

              <div className="text-left font-sans text-[12px] leading-snug min-w-[230px]">
                <div>{certData.tanggal_terbit}</div>
                <div>Kepala Sekolah,</div>
                <div className="h-[58px]" />
                <div className="font-bold text-black">{kepsekNama}</div>
                {kepsekNipFormatted && (
                  <div className="text-[11.5px] text-black">{kepsekNipFormatted}</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);

SertifikatPklClassicExtendedFrontSheet.displayName = 'SertifikatPklClassicExtendedFrontSheet';

export const SertifikatPklClassicExtendedBackSheet: React.FC<SertifikatModernRenderProps> = React.memo(
  ({ certData, settings, orgSigners, periodeMulai, periodeSelesai }) => {
    const model = buildClassicExtendedModel(certData, periodeMulai, periodeSelesai);
    const {
      student,
      softWeight,
      hardWeight,
      schoolWeight,
      hasSectionC,
      softRows,
      hardRows,
      sectionCRows,
      jumlahNilai,
      avgScore,
      avgScoreFormatted,
      predikatHuruf,
    } = model;

    const backSigners = resolveActiveBackPklSigners(
      settings.backSigPreset,
      settings.backCustomSigners,
      certData,
      {
        showDudiName: settings.showDudiName,
        showPicName: settings.showPicName,
        overrideJabatan: settings.overrideJabatan,
        kaprogName: orgSigners?.kaprogName,
        kaprogNip: orgSigners?.kaprogNip,
        wakaHubinName: orgSigners?.wakaHubinName,
        wakaHubinNip: orgSigners?.wakaHubinNip,
      }
    );

    const picNama =
      certData.mitra.instruktur_nama || certData.mitra.penanggung_jawab_nama || '';
    const cellPad = hasSectionC ? 'py-[2px] px-2 text-[11px]' : 'py-[3.5px] px-2 text-[11.5px]';

    return (
      <div
        className="cert-modern-page w-[1050px] h-[742px] bg-white text-black relative overflow-hidden box-border select-text p-[18px]"
        style={{ letterSpacing: 'normal' }}
      >
        <div className="w-full h-full border border-[#5a7aa8] px-16 py-5 flex flex-col justify-between box-border">
          <div>
            {/* Judul 2 Baris Serif */}
            <div className="text-center font-serif leading-tight mb-2">
              <div className={hasSectionC ? 'text-[15px]' : 'text-[16px]'}>Daftar Nilai</div>
              <div className={hasSectionC ? 'text-[16px] uppercase' : 'text-[17px] uppercase'}>
                PRAKTIK KERJA LAPANGAN (PKL)
              </div>
            </div>

            {/* 5 Baris Identitas di Atas Tabel */}
            <div
              className={`grid grid-cols-[240px_12px_1fr] font-sans ${
                hasSectionC ? 'text-[10.5px] gap-y-[1px] mb-2' : 'text-[11.5px] gap-y-[2px] mb-3'
              } pl-20`}
            >
              <div>Nama</div>
              <div>:</div>
              <div className="font-bold uppercase">{student.nama}</div>

              <div>Nomor Induk Siswa (NIS)</div>
              <div>:</div>
              <div>{student.nis || '-'}</div>

              <div>Nomor Induk Siswa Nasional (NISN)</div>
              <div>:</div>
              <div>{student.nisn || '-'}</div>

              <div>Kompetensi Keahlian</div>
              <div>:</div>
              <div>{student.jurusanNama || student.programKeahlian || '-'}</div>

              <div>Nama Perusahaan /Instansi/Dunia Usaha</div>
              <div>:</div>
              <div className="font-bold uppercase">{certData.mitra.nama}</div>
            </div>

            {/* Tabel Aspek Penilaian */}
            <div className="mx-12">
              <table className="w-full border-collapse border border-black font-serif text-black">
                <thead>
                  <tr className="border-b border-black text-center font-normal">
                    <th rowSpan={2} className={`w-12 border-r border-black ${hasSectionC ? 'py-1 text-[11.5px]' : 'py-1.5 text-[12px]'}`}>
                      No.
                    </th>
                    <th rowSpan={2} className={`border-r border-black ${hasSectionC ? 'py-1 text-[11.5px]' : 'py-1.5 text-[12px]'}`}>
                      Aspek Penilaian
                    </th>
                    <th colSpan={2} className={`border-b border-black ${hasSectionC ? 'py-0.5 text-[11.5px]' : 'py-1 text-[12px]'}`}>
                      Nilai
                    </th>
                  </tr>
                  <tr className="border-b border-black text-center font-normal">
                    <th className={`w-32 border-r border-black ${hasSectionC ? 'py-0.5 text-[11px]' : 'py-1 text-[11.5px]'}`}>
                      Angka
                    </th>
                    <th className={`w-32 ${hasSectionC ? 'py-0.5 text-[11px]' : 'py-1 text-[11.5px]'}`}>
                      Huruf
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black">
                  {/* A. SOFT SKILL */}
                  <tr>
                    <td className={`${cellPad} text-center border-r border-black font-bold`}>A.</td>
                    <td colSpan={3} className={`${cellPad} font-bold`}>
                      {hasSectionC ? `SOFT SKILL (Bobot ${softWeight}%)` : 'SOFT SKILL'}
                    </td>
                  </tr>
                  {softRows?.map((r) => (
                    <tr key={`soft-${r.no}`}>
                      <td className={`${cellPad} text-center border-r border-black`} />
                      <td className={`${cellPad} border-r border-black pl-5`}>
                        <span className="inline-block w-6">{r.no}</span>
                        {r.label}
                      </td>
                      <td className={`${cellPad} text-center border-r border-black`}>
                        {r.value !== null ? r.value : ''}
                      </td>
                      <td className={`${cellPad} text-center`}>
                        {r.huruf !== '-' ? r.huruf : ''}
                      </td>
                    </tr>
                  ))}

                  {/* B. HARD SKILL */}
                  <tr>
                    <td className={`${cellPad} text-center border-r border-black font-bold`}>B.</td>
                    <td colSpan={3} className={`${cellPad} font-bold`}>
                      {hasSectionC ? `HARD SKILL (Bobot ${hardWeight}%)` : 'HARD SKILL'}
                    </td>
                  </tr>
                  {hardRows?.map((r) => (
                    <tr key={`hard-${r.no}`}>
                      <td className={`${cellPad} text-center border-r border-black`} />
                      <td className={`${cellPad} border-r border-black pl-5`}>
                        <span className="inline-block w-6">{r.no}</span>
                        {r.label}
                      </td>
                      <td className={`${cellPad} text-center border-r border-black`}>
                        {r.value !== null ? r.value : ''}
                      </td>
                      <td className={`${cellPad} text-center`}>
                        {r.huruf !== '-' ? r.huruf : ''}
                      </td>
                    </tr>
                  ))}

                  {/* C. UJIAN/PRESENTASI JURNAL PKL */}
                  {hasSectionC && (
                    <>
                      <tr>
                        <td className={`${cellPad} text-center border-r border-black font-bold`}>C.</td>
                        <td colSpan={3} className={`${cellPad} font-bold`}>
                          UJIAN/PRESENTASI JURNAL PKL (Bobot {schoolWeight}%)
                        </td>
                      </tr>
                      {sectionCRows?.map((r) => (
                        <tr key={`sidang-${r.no}`}>
                          <td className={`${cellPad} text-center border-r border-black`} />
                          <td className={`${cellPad} border-r border-black pl-5`}>
                            <span className="inline-block w-6">{r.no}</span>
                            {r.label}
                          </td>
                          <td className={`${cellPad} text-center border-r border-black`}>
                            {r.value !== null ? r.value : ''}
                          </td>
                          <td className={`${cellPad} text-center`}>
                            {r.huruf !== '-' ? r.huruf : ''}
                          </td>
                        </tr>
                      ))}
                    </>
                  )}

                  {/* Ringkasan Bawah */}
                  <tr>
                    <td className={`${cellPad} text-center border-r border-black`} />
                    <td className={`${cellPad} text-center border-r border-black font-semibold`}>
                      Jumlah Nilai
                    </td>
                    <td className={`${cellPad} text-center border-r border-black font-semibold`}>
                      {jumlahNilai > 0 ? jumlahNilai : ''}
                    </td>
                    <td className={`${cellPad} text-center`} />
                  </tr>
                  <tr>
                    <td className={`${cellPad} text-center border-r border-black`} />
                    <td className={`${cellPad} text-center border-r border-black font-semibold`}>
                      Nilai Akhir Rata-Rata
                    </td>
                    <td className={`${cellPad} text-center border-r border-black font-semibold`}>
                      {avgScore > 0 ? avgScoreFormatted : ''}
                    </td>
                    <td className={`${cellPad} text-center font-semibold`}>
                      {avgScore > 0 ? predikatHuruf : ''}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Bagian Bawah: Keterangan Nilai + Tanda Tangan */}
          {backSigners.length >= 2 ? (
            <div className="mx-12 space-y-1.5 pt-1 font-sans">
              <div className="border border-black px-2.5 py-0.5 flex flex-wrap items-center gap-x-4 text-[9px]">
                <span className="italic font-semibold">Keterangan nilai:</span>
                <span><strong>90 - 100</strong> A (Sangat Baik)</span>
                <span><strong>80 - 89</strong> B (Baik)</span>
                <span><strong>70 - 79</strong> C (Cukup)</span>
                <span><strong>&lt; 70</strong> D (Kurang)</span>
              </div>
              <PklSignaturesBlock
                signers={backSigners}
                tanggalTerbit={certData.tanggal_terbit}
                variant="classic"
                dense={hasSectionC}
              />
            </div>
          ) : (
            <div className="mx-12 flex items-start justify-between pt-2 font-sans">
              <div className="pl-6">
                <div className="italic text-[10px] mb-0.5">Keterangan nilai:</div>
                <table className="border-collapse border border-black text-[9.5px] text-black">
                  <thead>
                    <tr className="border-b border-black text-center font-semibold">
                      <th className="border-r border-black px-1.5 py-0.5">No.</th>
                      <th className="border-r border-black px-2 py-0.5 leading-tight">
                        Rentang<br />Nilai Angka
                      </th>
                      <th className="border-r border-black px-1.5 py-0.5">Huruf</th>
                      <th className="px-2.5 py-0.5">Predikat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black">
                    <tr>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">1.</td>
                      <td className="border-r border-black px-2 py-[1px] text-center">90 - 100</td>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">A</td>
                      <td className="px-2.5 py-[1px]">Sangat Baik</td>
                    </tr>
                    <tr>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">2.</td>
                      <td className="border-r border-black px-2 py-[1px] text-center">80 - 89</td>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">B</td>
                      <td className="px-2.5 py-[1px]">Baik</td>
                    </tr>
                    <tr>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">3.</td>
                      <td className="border-r border-black px-2 py-[1px] text-center">70 - 79</td>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">C</td>
                      <td className="px-2.5 py-[1px]">Cukup</td>
                    </tr>
                    <tr>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">4.</td>
                      <td className="border-r border-black px-2 py-[1px] text-center">&lt; 70</td>
                      <td className="border-r border-black px-1.5 py-[1px] text-center">D</td>
                      <td className="px-2.5 py-[1px]">Kurang</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="text-center text-[11px] pr-6 min-w-[280px]">
                <div>
                  {settings.overrideJabatan?.trim() || 'Penanggung jawab perusahaan/Instansi/Dunia Usaha,'}
                </div>
                {settings.showDudiName && certData.mitra.nama && (
                  <div className="font-bold text-[10.5px] mt-0.5 uppercase">
                    {certData.mitra.nama}
                  </div>
                )}
                <div className={hasSectionC ? 'h-[34px]' : 'h-[46px]'} />
                {settings.showPicName && picNama ? (
                  <div className="font-bold underline decoration-black underline-offset-2">
                    {picNama}
                  </div>
                ) : (
                  <div className="tracking-widest text-[10.5px]">
                    ............................................................
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);

SertifikatPklClassicExtendedBackSheet.displayName = 'SertifikatPklClassicExtendedBackSheet';
