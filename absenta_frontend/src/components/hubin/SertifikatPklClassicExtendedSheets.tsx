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
    const durasiJp = settings.overrideDurasiJp || (certData.durasi_jp ? String(certData.durasi_jp) : '-');
    const kepsekNama = settings.overrideKepalaSekolah?.trim() || certData.sekolah?.kepala_sekolah || '';
    const kepsekNipFormatted = formatNip(settings.overrideNipKepala?.trim() || certData.sekolah?.nip_kepala);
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
        {/* Bingkai Formal Tipis — proporsi vertikal diselaraskan 1:1 dengan pdfSertifikatPkl.ts (297x210mm) */}
        <div
          className={`w-full h-full border border-[#5a7aa8] px-10 pb-5 flex flex-col justify-between box-border ${
            showDefaultKop ? 'pt-6' : 'pt-[78px]'
          }`}
        >
          <div>
            {/* Kop Surat Resmi */}
            {showDefaultKop && (
              <div className="w-full mb-1">
                <PrintHeader
                  variant="landscape"
                  tenantInfo={kopTenantInfo}
                  showLogoDaerah={settings.showLogoKiri !== false}
                  showLogoSekolah={settings.showLogoKanan}
                  className="!mb-1 !pb-1"
                />
              </div>
            )}

            {/* Judul 2 Baris + Garis Bawah + Nomor */}
            <div className="text-center mt-1.5 mb-2">
              <div className="text-[19px] font-black uppercase leading-tight text-black font-sans">
                SERTIFIKAT
              </div>
              <div className="inline-block border-b-[1.5px] border-black pb-0.5 px-4 mt-0.5">
                <span className="text-[15px] font-normal uppercase text-black font-sans">
                  PRAKTIK KERJA LAPANGAN (PKL)
                </span>
              </div>
              <div className="text-[11px] font-sans text-black mt-0.5">
                Nomor : {certData.nomor_sertifikat || '-'}
              </div>
            </div>

            {/* Kalimat Pembuka */}
            <div className="text-[11.5px] leading-[1.35] font-sans text-black mb-1 pl-36">
              {introLine}
            </div>

            {/* 5 Baris Biodata Siswa (Titik dua tepat di tengah dokumen) */}
            <div className="grid grid-cols-[268px_14px_1fr] gap-y-[1.5px] text-[11.5px] leading-[1.35] font-sans pl-48 mb-1.5">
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
            <div className="text-[11.5px] leading-[1.35] font-sans text-black mb-0.5 pl-36">
              Telah melaksanakan Praktik Kerja Lapangan (PKL) di:
            </div>
            <div className="grid grid-cols-[268px_14px_1fr] gap-y-[1.5px] text-[11.5px] leading-[1.35] font-sans pl-48 mb-1.5">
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
            <div className="text-[11.5px] leading-[1.35] font-sans text-black pl-36 space-y-0.5">
              <div>
                dan telah memenuhi waktu : <strong>{durasiJp} jam pelajaran (JP)</strong> dengan hasil :{' '}
                <strong>{predikatTitle}</strong>
              </div>
              <div>{footerNote}</div>
            </div>
          </div>

          {/* Bagian Bawah: Pas Foto 3x4 cm + Tanda Tangan */}
          {useMultiFrontSig ? (
            <div className="flex items-end gap-6 pl-36 pr-10 pt-1">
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
            <div className="flex items-end justify-between pl-36 pr-[152px] pt-1">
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

              <div className="text-left font-sans text-[11.5px] leading-[1.3] min-w-[230px] mb-[14px]">
                <div>{certData.tanggal_terbit}</div>
                <div>Kepala Sekolah,</div>
                <div className="h-[52px]" />
                <div className="font-bold text-black underline decoration-black underline-offset-2">{kepsekNama}</div>
                {kepsekNipFormatted && (
                  <div className="text-[11px] text-black mt-0.5">{kepsekNipFormatted}</div>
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
      hasSectionC,
      softSkillTitle,
      hardSkillTitle,
      sectionCTitle,
      softRows,
      hardRows,
      sectionCRows,
      summaryRows,
      legendRows,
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
      certData.mitra.penanggung_jawab_nama || certData.mitra.instruktur_nama || '';
    const totalTableRows =
      2 +
      1 +
      softRows.length +
      1 +
      hardRows.length +
      (hasSectionC ? 1 + sectionCRows.length : 0) +
      summaryRows.length;
    const isDenseBack = totalTableRows >= 18;
    const cellPad = isDenseBack
      ? 'py-[1px] px-2 text-[10px] leading-[1.2]'
      : hasSectionC
      ? 'py-[1.5px] px-2 text-[10.5px] leading-[1.25]'
      : 'py-[3px] px-2 text-[11.5px] leading-[1.3]';

    return (
      <div
        className="cert-modern-page w-[1050px] h-[742px] bg-white text-black relative overflow-hidden box-border select-text p-[18px]"
        style={{ letterSpacing: 'normal' }}
      >
        <div
          className={`w-full h-full border border-[#5a7aa8] ${
            hasSectionC ? 'px-14 pt-14 pb-3' : 'px-16 pt-[76px] pb-5'
          } flex flex-col justify-between box-border`}
        >
          <div>
            {/* Judul 2 Baris Serif */}
            <div className={`text-center font-serif leading-tight ${hasSectionC ? 'mb-1' : 'mb-2'}`}>
              <div className={hasSectionC ? 'text-[14px]' : 'text-[16px]'}>Daftar Nilai</div>
              <div className={hasSectionC ? 'text-[15px] uppercase' : 'text-[17px] uppercase'}>
                PRAKTIK KERJA LAPANGAN (PKL)
              </div>
            </div>

            {/* 5 Baris Identitas di Atas Tabel (Titik dua tepat di tengah dokumen) */}
            <div
              className={`grid grid-cols-[260px_14px_1fr] font-sans ${
                hasSectionC
                  ? 'text-[10px] leading-[1.25] gap-y-0 mb-1.5'
                  : 'text-[11.5px] gap-y-[2px] mb-2.5'
              } pl-44`}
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
            <div className="mx-10">
              <table className="w-full border-collapse border border-black font-serif text-black">
                <thead>
                  <tr className="text-center font-normal">
                    <th
                      rowSpan={2}
                      className={`w-12 border border-black ${
                        isDenseBack ? 'py-0.5 text-[11px]' : hasSectionC ? 'py-0.5 text-[11.5px]' : 'py-1.5 text-[12px]'
                      }`}
                    >
                      No.
                    </th>
                    <th
                      rowSpan={2}
                      className={`border border-black ${
                        isDenseBack ? 'py-0.5 text-[11px]' : hasSectionC ? 'py-0.5 text-[11.5px]' : 'py-1.5 text-[12px]'
                      }`}
                    >
                      Aspek Penilaian
                    </th>
                    <th
                      colSpan={2}
                      className={`border border-black ${
                        isDenseBack ? 'py-0.5 text-[11px]' : hasSectionC ? 'py-0.5 text-[11.5px]' : 'py-1 text-[12px]'
                      }`}
                    >
                      Nilai
                    </th>
                  </tr>
                  <tr className="text-center font-normal">
                    <th
                      className={`w-32 border border-black ${
                        isDenseBack ? 'py-0.5 text-[10.5px]' : hasSectionC ? 'py-0.5 text-[11px]' : 'py-1 text-[11.5px]'
                      }`}
                    >
                      Angka
                    </th>
                    <th
                      className={`w-32 border border-black ${
                        isDenseBack ? 'py-0.5 text-[10.5px]' : hasSectionC ? 'py-0.5 text-[11px]' : 'py-1 text-[11.5px]'
                      }`}
                    >
                      Huruf
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* A. SOFT SKILL */}
                  <tr>
                    <td className={`${cellPad} text-center border border-black font-bold`}>A.</td>
                    <td colSpan={3} className={`${cellPad} border border-black font-bold`}>
                      {softSkillTitle}
                    </td>
                  </tr>
                  {softRows?.map((r) => (
                    <tr key={`soft-${r.no}`}>
                      <td className={`${cellPad} text-center border border-black`} />
                      <td className={`${cellPad} border border-black pl-5`}>
                        <span className="inline-block w-6">{r.no}</span>
                        {r.label}
                      </td>
                      <td className={`${cellPad} text-center border border-black`}>
                        {r.value !== null ? r.value : ''}
                      </td>
                      <td className={`${cellPad} text-center border border-black`}>
                        {r.huruf !== '-' ? r.huruf : ''}
                      </td>
                    </tr>
                  ))}

                  {/* B. HARD SKILL */}
                  <tr>
                    <td className={`${cellPad} text-center border border-black font-bold`}>B.</td>
                    <td colSpan={3} className={`${cellPad} border border-black font-bold`}>
                      {hardSkillTitle}
                    </td>
                  </tr>
                  {hardRows?.map((r) => (
                    <tr key={`hard-${r.no}`}>
                      <td className={`${cellPad} text-center border border-black`} />
                      <td className={`${cellPad} border border-black pl-5`}>
                        <span className="inline-block w-6">{r.no}</span>
                        {r.label}
                      </td>
                      <td className={`${cellPad} text-center border border-black`}>
                        {r.value !== null ? r.value : ''}
                      </td>
                      <td className={`${cellPad} text-center border border-black`}>
                        {r.huruf !== '-' ? r.huruf : ''}
                      </td>
                    </tr>
                  ))}

                  {/* C. UJIAN / SIDANG / EVALUASI SEKOLAH (100% Dinamis dari DB) */}
                  {hasSectionC && (
                    <>
                      <tr>
                        <td className={`${cellPad} text-center border border-black font-bold`}>C.</td>
                        <td colSpan={3} className={`${cellPad} border border-black font-bold`}>
                          {sectionCTitle}
                        </td>
                      </tr>
                      {sectionCRows?.map((r) => (
                        <tr key={`sidang-${r.no}`}>
                          <td className={`${cellPad} text-center border border-black`} />
                          <td className={`${cellPad} border border-black pl-5`}>
                            <span className="inline-block w-6">{r.no}</span>
                            {r.label}
                          </td>
                          <td className={`${cellPad} text-center border border-black`}>
                            {r.value !== null ? r.value : ''}
                          </td>
                          <td className={`${cellPad} text-center border border-black`}>
                            {r.huruf !== '-' ? r.huruf : ''}
                          </td>
                        </tr>
                      ))}
                    </>
                  )}

                  {/* Ringkasan Bawah */}
                  {summaryRows?.map((sr) => (
                    <tr key={`summary-${sr.label}`}>
                      <td className={`${cellPad} text-center border border-black`} />
                      <td className={`${cellPad} text-center border border-black font-semibold`}>
                        {sr.label}
                      </td>
                      <td className={`${cellPad} text-center border border-black font-semibold`}>
                        {sr.angka}
                      </td>
                      <td className={`${cellPad} text-center border border-black font-semibold`}>
                        {sr.huruf}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bagian Bawah: Keterangan Nilai + Tanda Tangan */}
          {backSigners.length >= 2 ? (
            <div className="mx-10 space-y-3 pt-5 font-sans">
              <div className="border border-black px-2.5 py-0.5 flex flex-wrap items-center justify-center gap-x-4 text-[9px]">
                <span className="italic font-semibold">Keterangan nilai:</span>
                {legendRows?.map((lr) => (
                  <span key={`leg-strip-${lr.no}`}>
                    <strong>{lr.range}</strong> {lr.huruf} ({lr.predikat})
                  </span>
                ))}
              </div>
              <PklSignaturesBlock
                signers={backSigners}
                tanggalTerbit={certData.tanggal_terbit}
                variant="classic"
                dense={hasSectionC}
              />
            </div>
          ) : (
            <div className="mx-10 flex items-start justify-between pt-6 font-sans">
              <div className="pl-4">
                <div className="italic text-[9.5px] mb-0.5">Keterangan nilai:</div>
                <table className="border-collapse border border-black text-[9px] text-black">
                  <thead>
                    <tr className="text-center font-semibold">
                      <th className="border border-black px-1.5 py-0.5">No.</th>
                      <th className="border border-black px-2 py-0.5 leading-tight">
                        Rentang<br />Nilai Angka
                      </th>
                      <th className="border border-black px-1.5 py-0.5">Huruf</th>
                      <th className="border border-black px-2.5 py-0.5">Predikat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {legendRows?.map((lr) => (
                      <tr key={`leg-${lr.no}`}>
                        <td className="border border-black px-1.5 py-[0.5px] text-center">{lr.no}</td>
                        <td className="border border-black px-2 py-[0.5px] text-center">{lr.range}</td>
                        <td className="border border-black px-1.5 py-[0.5px] text-center">{lr.huruf}</td>
                        <td className="border border-black px-2.5 py-[0.5px]">{lr.predikat}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="text-center text-[10.5px] pr-6 min-w-[280px]">
                <div>
                  {settings.overrideJabatan?.trim() || 'Penanggung jawab perusahaan/Instansi/Dunia Usaha,'}
                </div>
                {certData.mitra?.nama && (
                  <div className="font-bold text-[10px] mt-0.5 uppercase">
                    {certData.mitra.nama}
                  </div>
                )}
                <div className={isDenseBack ? 'h-[72px]' : hasSectionC ? 'h-[76px]' : 'h-[84px]'} />
                {settings.showPicName && picNama ? (
                  <div className="font-bold underline decoration-black underline-offset-2">
                    {picNama}
                  </div>
                ) : (
                  <div className="tracking-widest text-[10px]">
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
