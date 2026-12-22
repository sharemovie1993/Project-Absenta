import React from 'react';
import type { jsPDF as JsPDFInstance } from 'jspdf';
import {
  SertifikatPklPrintData,
  buildSidangAspectRows,
  formatTanggalIndonesia,
  getPredikatHuruf,
  getPredikatLabel,
} from '../../utils/print/modules/pdfSertifikatPkl';
import { SertifikatPklPrintSettings } from './PengaturanCetakSertifikatModal';
import {
  PklSignaturesBlock,
  resolveActivePklSigners,
  resolveActiveBackPklSigners,
  type PklOrgSignersContext,
} from './PklSignaturesBlock';
import type { PrintHeaderLine } from '../ui/PrintHeader';

export interface ModernSheetTenantInfo {
  name?: string;
  logo_url?: string;
  logo_daerah_url?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  nama_dinas_atas?: string;
  nama_dinas_bawah?: string;
  nama_cabang_dinas?: string;
  kode_pos?: string;
  kota?: string;
  print_header_lines?: string[] | PrintHeaderLine[];
}

export interface SertifikatModernRenderProps {
  certData: SertifikatPklPrintData;
  settings: SertifikatPklPrintSettings;
  tenantInfo: ModernSheetTenantInfo;
  orgSigners?: PklOrgSignersContext;
  periodeMulai?: string | Date | null;
  periodeSelesai?: string | Date | null;
}

const formatPredikatModern = (score: number | null | undefined, customLabel?: string | null): string => {
  if (customLabel) return customLabel.toUpperCase();
  if (score === null || score === undefined || isNaN(score)) return 'BAIK';
  if (score >= 90) return 'SANGAT BAIK';
  if (score >= 80) return 'BAIK';
  if (score >= 70) return 'CUKUP';
  return 'KURANG';
};

const formatScoreClean = (val: number): string => {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
};

/**
 * Decorative Navy-Gold double-line frame + corner circles + center diamonds + subtle wave
 */
const ModernFrameDecoration: React.FC<{
  primary: string;
  gold: string;
  secondary: string;
}> = ({ primary, gold, secondary }) => (
  <svg
    viewBox="0 0 1050 742"
    preserveAspectRatio="none"
    className="absolute inset-0 w-full h-full pointer-events-none select-none"
    aria-hidden="true"
  >
    {/* Subtle bottom decorative waves */}
    <path
      d="M 24 610 C 260 540, 480 680, 1026 550 L 1026 718 L 24 718 Z"
      fill={secondary}
      fillOpacity="0.045"
    />
    <path
      d="M 24 650 C 310 580, 620 710, 1026 600 L 1026 718 L 24 718 Z"
      fill={primary}
      fillOpacity="0.04"
    />
    <path
      d="M 24 585 Q 320 670 680 590 T 1026 575"
      fill="none"
      stroke={primary}
      strokeOpacity="0.08"
      strokeWidth="2"
    />

    {/* Outer navy frame */}
    <rect x="20" y="20" width="1010" height="702" fill="none" stroke={primary} strokeWidth="2.4" />
    {/* Middle gold hairline */}
    <rect x="27" y="27" width="996" height="688" fill="none" stroke={gold} strokeWidth="1.2" />
    {/* Inner faint navy frame */}
    <rect x="33" y="33" width="984" height="676" fill="none" stroke={primary} strokeOpacity="0.35" strokeWidth="0.9" />

    {/* Corner ornaments (circles) */}
    {[
      [27, 27],
      [1023, 27],
      [27, 715],
      [1023, 715],
    ].map(([cx, cy], idx) => (
      <g key={idx}>
        <circle cx={cx} cy={cy} r="9" fill="#ffffff" stroke={primary} strokeWidth="1.6" />
        <circle cx={cx} cy={cy} r="4.5" fill={gold} fillOpacity="0.85" />
      </g>
    ))}

    {/* Top & Bottom center diamonds */}
    <g>
      <polygon points="525,18 538,27 525,36 512,27" fill="#ffffff" stroke={primary} strokeWidth="1.3" />
      <polygon points="525,21 533,27 525,33 517,27" fill={gold} />
    </g>
    <g>
      <polygon points="525,706 538,715 525,724 512,715" fill="#ffffff" stroke={primary} strokeWidth="1.3" />
      <polygon points="525,709 533,715 525,721 517,715" fill={gold} />
    </g>
  </svg>
);

export const SertifikatPklModernFrontSheet: React.FC<SertifikatModernRenderProps> = ({
  certData,
  settings,
  tenantInfo,
  orgSigners,
  periodeMulai,
  periodeSelesai,
}) => {
  const primary = settings.accentPrimary || '#16325C';
  const secondary = settings.accentSecondary || '#0284C7';
  const gold = settings.accentGold || '#A6863B';
  const isCustomBlanko = settings.templateVariant === 'CUSTOM_BLANKO';
  const customBg = isCustomBlanko ? settings.customFrontBg : '';

  const hardScores = [
    certData.penilaian.hard_kompetensi_teknis ?? 88,
    certData.penilaian.hard_sop_k3lh ?? 89,
    certData.penilaian.hard_alur_bisnis ?? 87,
  ];
  const softScores = [
    certData.penilaian.soft_kedisiplinan ?? 83,
    certData.penilaian.soft_kerajinan_inisiatif ?? 84,
    certData.penilaian.soft_kerjasama ?? 86,
    certData.penilaian.soft_kejujuran ?? 88,
    certData.penilaian.soft_tanggung_jawab ?? 85,
  ];
  const allScores = [...hardScores, ...softScores];
  const avg = certData.penilaian.nilai_akhir_pkl ?? allScores.reduce((a, b) => a + b, 0) / allScores.length;
  const predikatText = formatPredikatModern(avg, certData.penilaian.predikat_pkl);

  const tglMulaiText = periodeMulai ? formatTanggalIndonesia(periodeMulai) : null;
  const tglSelesaiText = periodeSelesai ? formatTanggalIndonesia(periodeSelesai) : null;
  const hasPeriode = Boolean(tglMulaiText && tglMulaiText !== '-' && tglSelesaiText && tglSelesaiText !== '-');

  const paddingTopMm = isCustomBlanko ? (settings.customPaddingTop ?? 12) : 12;
  const paddingXMm = isCustomBlanko ? (settings.customPaddingX ?? 14) : 15;

  const schoolDisplayName = tenantInfo.name || certData.sekolah?.nama || 'SEKOLAH MENENGAH KEJURUAN';
  const schoolShortTitle = schoolDisplayName
    .replace(/^SEKOLAH MENENGAH KEJURUAN/i, 'SMK')
    .replace(/\b\w+/g, (w) => (w.toUpperCase() === 'SMK' ? 'SMK' : w[0].toUpperCase() + w.slice(1).toLowerCase()));

  return (
    <div
      className="cert-modern-page w-[1050px] h-[742px] bg-white text-slate-900 shadow-2xl relative overflow-hidden box-border flex flex-col justify-between"
      style={{
        paddingTop: `${paddingTopMm}mm`,
        paddingBottom: `${Math.max(10, paddingTopMm)}mm`,
        paddingLeft: `${paddingXMm}mm`,
        paddingRight: `${paddingXMm}mm`,
      }}
    >
      {/* Background: Custom Blanko OR Modern Frame */}
      {customBg ? (
        <img
          src={customBg}
          alt=""
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
        />
      ) : (
        <ModernFrameDecoration primary={primary} gold={gold} secondary={secondary} />
      )}

      {/* Center Watermark Logo */}
      {settings.showWatermark && tenantInfo.logo_url && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none">
          <img
            src={tenantInfo.logo_url}
            alt=""
            className="w-[330px] h-[330px] object-contain opacity-[0.075]"
          />
        </div>
      )}

      {/* Content Layer */}
      <div className="relative z-10 flex flex-col justify-between h-full">
        {/* Kop Surat Resmi */}
        {settings.showDefaultKop !== false ? (
          <div>
            <div className="flex items-center justify-between gap-4 px-2">
              <div className="w-[82px] h-[82px] flex items-center justify-center shrink-0">
                {settings.showLogoKiri !== false && tenantInfo.logo_daerah_url && (
                  <img
                    src={tenantInfo.logo_daerah_url}
                    alt="Logo Daerah"
                    className="max-w-full max-h-full object-contain"
                  />
                )}
              </div>

              <div className="flex-1 text-center leading-tight">
                {tenantInfo.nama_dinas_atas && (
                  <div className="text-[12.5px] font-bold tracking-wide uppercase font-serif" style={{ color: primary }}>
                    {tenantInfo.nama_dinas_atas}
                  </div>
                )}
                {tenantInfo.nama_dinas_bawah && (
                  <div className="text-[12.5px] font-bold tracking-wide uppercase font-serif" style={{ color: primary }}>
                    {tenantInfo.nama_dinas_bawah}
                  </div>
                )}
                {tenantInfo.nama_cabang_dinas && (
                  <div className="text-[12px] font-bold tracking-wide uppercase font-serif" style={{ color: primary }}>
                    {tenantInfo.nama_cabang_dinas}
                  </div>
                )}
                <div
                  className="text-[17.5px] font-extrabold tracking-wide uppercase font-serif mt-0.5"
                  style={{ color: secondary }}
                >
                  {schoolDisplayName}
                </div>
                <div className="text-[10.5px] text-slate-600 font-sans mt-0.5 leading-snug">
                  {tenantInfo.address || certData.sekolah?.alamat}
                  {(tenantInfo.website || tenantInfo.email) && (
                    <div>
                      {tenantInfo.website ? `Website : ${tenantInfo.website}` : ''}
                      {tenantInfo.website && tenantInfo.email ? ', ' : ''}
                      {tenantInfo.email ? `email: ${tenantInfo.email}` : ''}
                    </div>
                  )}
                  {(certData.sekolah?.kota || tenantInfo.kode_pos) && (
                    <div>
                      {[certData.sekolah?.kota, tenantInfo.kode_pos].filter(Boolean).join(' - ')}
                    </div>
                  )}
                </div>
              </div>

              <div className="w-[82px] h-[82px] flex items-center justify-center shrink-0">
                {settings.showLogoKanan && tenantInfo.logo_url && (
                  <img
                    src={tenantInfo.logo_url}
                    alt="Logo Sekolah"
                    className="max-w-full max-h-full object-contain"
                  />
                )}
              </div>
            </div>

            {/* Navy + Gold Double Divider */}
            <div className="mt-2.5 space-y-[3px]">
              <div className="h-[3px] w-full" style={{ backgroundColor: primary }} />
              <div className="h-[1px] w-full" style={{ backgroundColor: gold }} />
            </div>
          </div>
        ) : (
          <div className="h-8" />
        )}

        {/* Title Block */}
        <div className="text-center mt-2">
          <h1
            className="text-[38px] font-bold font-serif tracking-[0.22em] leading-none"
            style={{ color: primary }}
          >
            SERTIFIKAT
          </h1>
          <div
            className="text-[15px] font-bold font-serif tracking-[0.16em] uppercase mt-1.5"
            style={{ color: gold }}
          >
            PRAKTIK KERJA LAPANGAN (PKL)
          </div>
          <div className="text-[12px] font-sans text-slate-700 mt-1">
            Nomor: {certData.nomor_sertifikat}
          </div>
        </div>

        {/* Recipient & Narrative */}
        <div className="text-center px-6">
          <div className="text-[13px] italic font-sans text-slate-700">
            {settings.customIntroText || 'Diberikan dengan bangga kepada:'}
          </div>
          <div
            className="text-[30px] font-extrabold font-serif uppercase tracking-wide mt-1 leading-tight"
            style={{ color: secondary }}
          >
            {certData.siswa.nama_siswa}
          </div>
          <div className="w-[82%] mx-auto h-[1px] bg-slate-400/70 my-1.5" />

          <div className="text-[12.5px] font-sans text-slate-800 flex items-center justify-center gap-3 flex-wrap">
            <span>NISN: <strong>{certData.siswa.nisn || certData.siswa.nis || '-'}</strong></span>
            <span className="text-slate-400">|</span>
            <span>Kelas: <strong>{certData.siswa.nama_kelas || '-'}</strong></span>
            <span className="text-slate-400">|</span>
            <span>
              Kompetensi Keahlian:{' '}
              <strong className="uppercase">
                {certData.siswa.konsentrasi_keahlian || certData.siswa.program_keahlian || '-'}
              </strong>
            </span>
          </div>

          <p className="text-[13.5px] font-sans text-slate-800 leading-relaxed mt-3.5 max-w-[840px] mx-auto">
            telah melaksanakan Praktik Kerja Lapangan (PKL) di{' '}
            <strong className="uppercase">{certData.mitra.nama}</strong>
            {certData.mitra.alamat ? (
              <>
                <br />
                beralamat di <strong>{certData.mitra.alamat}</strong>,
              </>
            ) : (
              ', '
            )}
            <br />
            {hasPeriode ? (
              <>
                pada tanggal <strong>{tglMulaiText} sampai dengan {tglSelesaiText}</strong> dan telah memenuhi{' '}
              </>
            ) : (
              <>dan telah memenuhi </>
            )}
            <strong>{certData.durasi_jp} Jam Pelajaran (JP)</strong> dengan hasil{' '}
            <strong>{predikatText}</strong>.
          </p>

          <div className="text-[12px] italic font-sans text-slate-600 mt-3">
            {settings.customFooterNote ||
              'Sertifikat ini merupakan bagian yang tidak terpisahkan dari Ijazah siswa yang bersangkutan.'}
          </div>
        </div>

        {/* Bottom Signature(s) — mendukung Preset 1/2/3 Pihak (termasuk Kaprog/Hubin) & Kustom Manual (maks. 4) */}
        <PklSignaturesBlock
          signers={resolveActivePklSigners(settings.sigPreset, settings.customSigners, certData, {
            showDudiName: settings.showDudiName,
            showPicName: settings.showPicName,
            overrideJabatan: settings.overrideJabatan,
            schoolShortTitle,
            kaprogName: orgSigners?.kaprogName,
            kaprogNip: orgSigners?.kaprogNip,
            wakaHubinName: orgSigners?.wakaHubinName,
            wakaHubinNip: orgSigners?.wakaHubinNip,
          })}
          tanggalTerbit={certData.tanggal_terbit}
          variant="modern"
        />
      </div>
    </div>
  );
};

export const SertifikatPklModernBackSheet: React.FC<SertifikatModernRenderProps> = ({
  certData,
  settings,
  tenantInfo,
  orgSigners,
  periodeMulai,
  periodeSelesai,
}) => {
  const primary = settings.accentPrimary || '#16325C';
  const secondary = settings.accentSecondary || '#0284C7';
  const gold = settings.accentGold || '#A6863B';
  const isCustomBlanko = settings.templateVariant === 'CUSTOM_BLANKO';
  const customBg = isCustomBlanko ? (settings.customBackBg || settings.customFrontBg || '') : '';

  const hardScores = [
    certData.penilaian.hard_kompetensi_teknis ?? 0,
    certData.penilaian.hard_sop_k3lh ?? 0,
    certData.penilaian.hard_alur_bisnis ?? 0,
  ];
  const softScores = [
    certData.penilaian.soft_kedisiplinan ?? 0,
    certData.penilaian.soft_kerajinan_inisiatif ?? 0,
    certData.penilaian.soft_kerjasama ?? 0,
    certData.penilaian.soft_kejujuran ?? 0,
    certData.penilaian.soft_tanggung_jawab ?? 0,
  ];

  const validHard = hardScores.filter((v) => v > 0);
  const validSoft = softScores.filter((v) => v > 0);
  const validAll = [...validHard, ...validSoft];
  const hardAvg = validHard.length > 0 ? validHard.reduce((a, b) => a + b, 0) / validHard.length : 0;
  const softAvg = validSoft.length > 0 ? validSoft.reduce((a, b) => a + b, 0) / validSoft.length : 0;
  const dudiAvg = validAll.length > 0 ? validAll.reduce((a, b) => a + b, 0) / validAll.length : 0;

  const isComposite = certData.assessment_mode === 'COMPOSITE';
  const isDudiSidang = certData.assessment_mode === 'DUDI_SIDANG';
  const hasSchoolEval = isComposite || isDudiSidang;
  const wLaporan = certData.weight_laporan ?? 15;
  const wSidang = certData.weight_sidang ?? (isDudiSidang ? 30 : 15);
  const finalScore = certData.penilaian.nilai_akhir_pkl ?? dudiAvg;
  const sidangAspectRows = buildSidangAspectRows(certData.penilaian);
  const hasDetailedSectionC = hasSchoolEval && sidangAspectRows.length > 0;

  const tglMulaiText = periodeMulai ? formatTanggalIndonesia(periodeMulai) : null;
  const tglSelesaiText = periodeSelesai ? formatTanggalIndonesia(periodeSelesai) : null;
  const periodeDisplay =
    tglMulaiText && tglMulaiText !== '-' && tglSelesaiText && tglSelesaiText !== '-'
      ? `${tglMulaiText} – ${tglSelesaiText}`
      : `${certData.durasi_jp || '792'} JP`;

  const defaultTopMm = isComposite ? 6.5 : hasDetailedSectionC ? 7 : isDudiSidang ? 9.5 : 12;
  const paddingTopMm = isCustomBlanko
    ? Math.min(settings.customPaddingTop ?? 12, isComposite ? 7.5 : hasDetailedSectionC ? 8 : isDudiSidang ? 10 : 12)
    : defaultTopMm;
  const paddingBottomMm = hasSchoolEval ? Math.max(6, paddingTopMm - 1) : Math.max(10, paddingTopMm);
  const paddingXMm = isCustomBlanko ? (settings.customPaddingX ?? 14) : 16;

  const tableTextClass =
    isComposite || hasDetailedSectionC
      ? 'text-[9.5px] leading-tight'
      : isDudiSidang
      ? 'text-[10.5px] leading-tight'
      : 'text-[11.5px]';
  const thPy = isComposite || hasDetailedSectionC ? 'py-[3px]' : isDudiSidang ? 'py-1' : 'py-1.5';
  const tdPy = isComposite || hasDetailedSectionC ? 'py-[2px]' : isDudiSidang ? 'py-[3px]' : 'py-1';

  return (
    <div
      className="cert-modern-page w-[1050px] h-[742px] bg-white text-slate-900 shadow-2xl relative overflow-hidden box-border flex flex-col justify-between"
      style={{
        paddingTop: `${paddingTopMm}mm`,
        paddingBottom: `${paddingBottomMm}mm`,
        paddingLeft: `${paddingXMm}mm`,
        paddingRight: `${paddingXMm}mm`,
      }}
    >
      {/* Background: Custom Blanko OR Modern Frame */}
      {customBg ? (
        <img
          src={customBg}
          alt=""
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
        />
      ) : (
        <ModernFrameDecoration primary={primary} gold={gold} secondary={secondary} />
      )}

      {/* Center Watermark Logo */}
      {settings.showWatermark && tenantInfo.logo_url && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none">
          <img
            src={tenantInfo.logo_url}
            alt=""
            className="w-[330px] h-[330px] object-contain opacity-[0.075]"
          />
        </div>
      )}

      {/* Content Layer */}
      <div className="relative z-10 flex flex-col justify-between h-full">
        <div>
          {/* Header Title */}
          <div className="text-center">
            <h1
              className={`${
                isComposite || hasDetailedSectionC ? 'text-[18.5px]' : isDudiSidang ? 'text-[21px]' : 'text-[24px]'
              } font-bold font-serif tracking-[0.18em] leading-none`}
              style={{ color: primary }}
            >
              DAFTAR NILAI
            </h1>
            <div
              className={`${
                isComposite || hasDetailedSectionC ? 'text-[10.5px]' : isDudiSidang ? 'text-[12px]' : 'text-[13px]'
              } font-bold font-serif tracking-[0.16em] uppercase mt-1`}
              style={{ color: gold }}
            >
              PRAKTIK KERJA LAPANGAN (PKL)
            </div>
            <div
              className={`h-[1px] w-full ${hasSchoolEval ? 'mt-1.5' : 'mt-2.5'}`}
              style={{ backgroundColor: gold, opacity: 0.7 }}
            />
          </div>

          {/* 2-Column Identity Grid */}
          <div
            className={`grid grid-cols-2 gap-x-8 font-sans px-1 ${
              isComposite || hasDetailedSectionC
                ? 'text-[9.5px] mt-1.5 mb-1.5'
                : isDudiSidang
                ? 'text-[10.5px] mt-2 mb-2'
                : 'text-[11.5px] mt-3 mb-3'
            }`}
          >
            <div className={`grid grid-cols-[155px_12px_1fr] ${hasSchoolEval ? 'gap-y-0.5' : 'gap-y-1'}`}>
              <div className="text-slate-700">Nama Siswa</div>
              <div>:</div>
              <div className="font-bold uppercase text-slate-950">{certData.siswa.nama_siswa}</div>

              <div className="text-slate-700">NISN</div>
              <div>:</div>
              <div className="font-bold text-slate-900">{certData.siswa.nisn || certData.siswa.nis || '-'}</div>

              <div className="text-slate-700">Kelas / Kompetensi Keahlian</div>
              <div>:</div>
              <div className="font-bold uppercase text-slate-900">
                {[certData.siswa.nama_kelas, certData.siswa.konsentrasi_keahlian || certData.siswa.program_keahlian]
                  .filter(Boolean)
                  .join(' / ')}
              </div>
            </div>

            <div className={`grid grid-cols-[110px_12px_1fr] ${hasSchoolEval ? 'gap-y-0.5' : 'gap-y-1'}`}>
              <div className="text-slate-700">Tempat PKL</div>
              <div>:</div>
              <div className="font-bold uppercase text-slate-950">{certData.mitra.nama}</div>

              <div className="text-slate-700">Periode PKL</div>
              <div>:</div>
              <div className="font-bold text-slate-900">{periodeDisplay}</div>

              <div className="text-slate-700">Nomor Sertifikat</div>
              <div>:</div>
              <div className="font-bold text-slate-900">{certData.nomor_sertifikat}</div>
            </div>
          </div>

          {/* Styled Score Table */}
          <table className={`w-full border-collapse font-sans ${tableTextClass}`} style={{ borderColor: '#94A3B8' }}>
            <thead>
              <tr style={{ backgroundColor: primary, color: '#ffffff' }}>
                <th className={`w-12 ${thPy} px-2 text-center font-bold border border-slate-400/60`}>No</th>
                <th className={`${thPy} px-3 text-center font-bold border border-slate-400/60`}>Komponen yang Dinilai</th>
                <th className={`w-36 ${thPy} px-2 text-center font-bold border border-slate-400/60`}>Nilai (Angka)</th>
                <th className={`w-36 ${thPy} px-2 text-center font-bold border border-slate-400/60`}>Predikat</th>
              </tr>
            </thead>
            <tbody>
              {/* A. HARD SKILLS */}
              <tr style={{ backgroundColor: `${secondary}16` }}>
                <td colSpan={4} className={`${tdPy} px-3 font-bold uppercase border border-slate-300`} style={{ color: primary }}>
                  A. HARD SKILLS
                </td>
              </tr>
              {[
                ['1', 'Kompetensi teknis', hardScores[0]],
                ['2', 'Penerapan SOP dan K3LH', hardScores[1]],
                ['3', 'Memahami alur pekerjaan', hardScores[2]],
              ].map(([no, label, val]) => (
                <tr key={String(no)}>
                  <td className={`${tdPy} px-2 text-center border border-slate-300`}>{no}</td>
                  <td className={`${tdPy} px-3 border border-slate-300`}>{label}</td>
                  <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>{val}</td>
                  <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                    {getPredikatHuruf(Number(val))}
                  </td>
                </tr>
              ))}
              <tr className="font-bold bg-slate-50/80">
                <td colSpan={2} className={`${tdPy} px-3 text-right border border-slate-300`}>
                  Rata-rata Hard skills
                </td>
                <td className={`${tdPy} px-2 text-center border border-slate-300`}>{formatScoreClean(hardAvg)}</td>
                <td className={`${tdPy} px-2 text-center border border-slate-300`}>{getPredikatHuruf(hardAvg)}</td>
              </tr>

              {/* B. SOFT SKILLS */}
              <tr style={{ backgroundColor: `${secondary}16` }}>
                <td colSpan={4} className={`${tdPy} px-3 font-bold uppercase border border-slate-300`} style={{ color: primary }}>
                  B. SOFT SKILLS
                </td>
              </tr>
              {[
                ['1', 'Kedisiplinan', softScores[0]],
                ['2', 'Kerajinan, Inisiatif, dan Kreatifitas', softScores[1]],
                ['3', 'Kerjasama (Team Work)', softScores[2]],
                ['4', 'Kejujuran', softScores[3]],
                ['5', 'Tanggungjawab', softScores[4]],
              ].map(([no, label, val]) => (
                <tr key={String(no)}>
                  <td className={`${tdPy} px-2 text-center border border-slate-300`}>{no}</td>
                  <td className={`${tdPy} px-3 border border-slate-300`}>{label}</td>
                  <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>{val}</td>
                  <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                    {getPredikatHuruf(Number(val))}
                  </td>
                </tr>
              ))}
              <tr className="font-bold bg-slate-50/80">
                <td colSpan={2} className={`${tdPy} px-3 text-right border border-slate-300`}>
                  Rata-rata Soft skills
                </td>
                <td className={`${tdPy} px-2 text-center border border-slate-300`}>{formatScoreClean(softAvg)}</td>
                <td className={`${tdPy} px-2 text-center border border-slate-300`}>{getPredikatHuruf(softAvg)}</td>
              </tr>

              {/* C. UJIAN / SIDANG PRESENTASI PKL (Mengikuti pola desain A & B) */}
              {hasSchoolEval && (
                <>
                  <tr style={{ backgroundColor: `${secondary}16` }}>
                    <td colSpan={4} className={`${tdPy} px-3 font-bold uppercase border border-slate-300`} style={{ color: primary }}>
                      {isComposite
                        ? `C. EVALUASI SEKOLAH (LAPORAN ${wLaporan}% & SIDANG ${wSidang}%)`
                        : `C. UJIAN / SIDANG PRESENTASI PKL (BOBOT ${wSidang}%)`}
                    </td>
                  </tr>

                  {isComposite && (
                    <tr>
                      <td className={`${tdPy} px-2 text-center border border-slate-300`}>1</td>
                      <td className={`${tdPy} px-3 border border-slate-300`}>
                        Laporan Praktik Kerja Lapangan (Bobot {wLaporan}%)
                      </td>
                      <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                        {certData.penilaian.nilai_laporan != null ? formatScoreClean(Number(certData.penilaian.nilai_laporan)) : '-'}
                      </td>
                      <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                        {getPredikatHuruf(certData.penilaian.nilai_laporan ?? null)}
                      </td>
                    </tr>
                  )}

                  {sidangAspectRows.length > 0 ? (
                    sidangAspectRows.map((row, idx) => (
                      <tr key={`sidang-${row.no}`}>
                        <td className={`${tdPy} px-2 text-center border border-slate-300`}>
                          {isComposite ? idx + 2 : row.no}
                        </td>
                        <td className={`${tdPy} px-3 border border-slate-300`}>{row.label}</td>
                        <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                          {formatScoreClean(row.value)}
                        </td>
                        <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                          {getPredikatHuruf(row.value)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className={`${tdPy} px-2 text-center border border-slate-300`}>
                        {isComposite ? '2' : '1'}
                      </td>
                      <td className={`${tdPy} px-3 border border-slate-300`}>
                        Ujian / Sidang Presentasi PKL
                      </td>
                      <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                        {certData.penilaian.nilai_sidang != null ? formatScoreClean(Number(certData.penilaian.nilai_sidang)) : '-'}
                      </td>
                      <td className={`${tdPy} px-2 text-center border border-slate-300 font-medium`}>
                        {getPredikatHuruf(certData.penilaian.nilai_sidang ?? null)}
                      </td>
                    </tr>
                  )}

                  <tr className="font-bold bg-slate-50/80">
                    <td colSpan={2} className={`${tdPy} px-3 text-right border border-slate-300`}>
                      Rata-rata Ujian / Sidang Presentasi PKL
                    </td>
                    <td className={`${tdPy} px-2 text-center border border-slate-300`}>
                      {certData.penilaian.nilai_sidang != null ? formatScoreClean(Number(certData.penilaian.nilai_sidang)) : '-'}
                    </td>
                    <td className={`${tdPy} px-2 text-center border border-slate-300`}>
                      {getPredikatHuruf(certData.penilaian.nilai_sidang ?? null)}
                    </td>
                  </tr>
                </>
              )}

              {/* NILAI AKHIR */}
              <tr className="font-bold" style={{ backgroundColor: `${secondary}1F` }}>
                <td colSpan={2} className={`${tdPy} px-3 text-right uppercase border border-slate-300`} style={{ color: primary }}>
                  NILAI AKHIR (
                  {isComposite
                    ? 'Gabungan DUDI, Laporan & Sidang'
                    : hasSchoolEval
                    ? 'Gabungan DUDI & Sidang'
                    : 'Rata-rata Hard skills dan Soft skills'}
                  )
                </td>
                <td className={`${tdPy} px-2 text-center border border-slate-300 font-extrabold`}>
                  {formatScoreClean(finalScore)}
                </td>
                <td className={`${tdPy} px-2 text-center border border-slate-300 font-extrabold`}>
                  {getPredikatHuruf(finalScore)}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Predikat Legend */}
          <div
            className={`text-center font-sans text-slate-700 ${
              isComposite ? 'mt-1.5 text-[9.5px]' : isDudiSidang ? 'mt-2 text-[10px]' : 'mt-2.5 text-[11px]'
            }`}
          >
            <strong style={{ color: primary }}>Keterangan Predikat:</strong>{' '}
            90 – 100 = Sangat Baik &nbsp;|&nbsp; 80 – 89 = Baik &nbsp;|&nbsp; 70 – 79 = Cukup &nbsp;|&nbsp; &lt; 70 = Kurang
          </div>
        </div>

        {/* Bottom Back Signatures (Mengikuti Pengaturan Preset & Manual Halaman Belakang) */}
        <div className={`w-full ${hasSchoolEval ? 'pt-1' : 'pt-2'}`}>
          <PklSignaturesBlock
            signers={resolveActiveBackPklSigners(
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
            )}
            tanggalTerbit={certData.tanggal_terbit}
            variant="modern"
            dense={hasSchoolEval}
          />
        </div>
      </div>
    </div>
  );
};

/**
 * True WYSIWYG 300-DPI PDF Exporter for Modern & Custom Blanko certificate sheets.
 * Captures every `.cert-modern-page` inside `containerEl` into an A4 Landscape PDF.
 */
export async function exportSertifikatDomToPdf(containerEl: HTMLElement): Promise<JsPDFInstance> {
  const pages = Array.from(containerEl.querySelectorAll<HTMLElement>('.cert-modern-page'));
  if (pages.length === 0) {
    throw new Error('Elemen halaman sertifikat tidak ditemukan untuk ekspor PDF.');
  }

  // Temporarily reset CSS zoom on UniversalDocumentModal canvas wrapper to prevent html2canvas kerning overlap
  const zoomHost =
    (containerEl.closest('#print-desk-canvas-area') as HTMLElement | null) ||
    (document.getElementById('print-desk-canvas-area') as HTMLElement | null);
  const prevZoom = zoomHost ? zoomHost.style.zoom : '';
  const prevTransform = zoomHost ? zoomHost.style.transform : '';
  if (zoomHost) {
    zoomHost.style.zoom = '1';
    zoomHost.style.transform = 'none';
    void zoomHost.offsetHeight;
  }

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 120));

  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas-pro'),
  ]);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  try {
    for (let i = 0; i < pages.length; i++) {
      if (i > 0) doc.addPage('a4', 'landscape');
      const canvas = await html2canvas(pages[i], {
        scale: 2.5,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        onclone: (clonedDoc) => {
          const clonedHost = clonedDoc.getElementById('print-desk-canvas-area');
          if (clonedHost) {
            clonedHost.style.zoom = '1';
            clonedHost.style.transform = 'none';
          }
        },
      });
      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      doc.addImage(imgData, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
    }
  } finally {
    if (zoomHost) {
      zoomHost.style.zoom = prevZoom;
      zoomHost.style.transform = prevTransform;
    }
  }

  return doc;
}

export { getPredikatLabel };
