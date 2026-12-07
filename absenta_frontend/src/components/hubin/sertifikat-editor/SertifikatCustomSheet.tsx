import React, { useRef, useState } from 'react';
import {
  A4_LANDSCAPE_H_MM,
  A4_LANDSCAPE_W_MM,
  type SertifikatFrameStyle,
  type SertifikatLayoutElement,
  type SertifikatPageConfig,
  buildDefaultKopLinesFromTenant,
  computeCertSummary,
  resolveSertifikatText,
} from './sertifikatLayoutSchema';
import { PrintHeaderPure } from '../../ui/PrintHeader';
import {
  type SertifikatPklPrintData,
  formatTanggalIndonesia,
  getPredikatHuruf,
} from '../../../utils/print/modules/pdfSertifikatPkl';
import type { ModernSheetTenantInfo } from '../SertifikatPklModernSheets';
import type { SertifikatPklPrintSettings } from '../PengaturanCetakSertifikatModal';
import { resolveProfilePhotoUrl } from '../../../lib/utils';
import {
  PklSignaturesBlock,
  resolveActivePklSigners,
  type PklOrgSignersContext,
} from '../PklSignaturesBlock';

export interface SertifikatCustomSheetProps {
  page: SertifikatPageConfig;
  certData: SertifikatPklPrintData;
  tenantInfo: ModernSheetTenantInfo;
  settings: SertifikatPklPrintSettings;
  orgSigners?: PklOrgSignersContext;
  periodeMulai?: string | Date | null;
  periodeSelesai?: string | Date | null;
  /** Interactive editor mode */
  editable?: boolean;
  selectedId?: string | null;
  showGrid?: boolean;
  snapMm?: number;
  zoomScale?: number;
  onSelectElement?: (id: string | null) => void;
  onUpdateElement?: (id: string, patch: Partial<SertifikatLayoutElement>) => void;
}

const formatScoreClean = (val: number): string => {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
};

const fontFamilyCss = (ff?: 'sans' | 'serif' | 'mono') => {
  if (ff === 'serif') return '"Times New Roman", Georgia, serif';
  if (ff === 'mono') return '"Courier New", ui-monospace, monospace';
  return 'Arial, Helvetica, sans-serif';
};

const FrameOverlay: React.FC<{
  styleType: SertifikatFrameStyle;
  primary: string;
  gold: string;
  secondary: string;
}> = ({ styleType, primary, gold, secondary }) => {
  if (styleType === 'none') return null;

  if (styleType === 'minimal_line') {
    return (
      <div
        className="absolute pointer-events-none select-none"
        style={{
          inset: '8mm',
          border: `1.5px solid ${primary}`,
        }}
      />
    );
  }

  if (styleType === 'classic_double') {
    return (
      <>
        <div
          className="absolute pointer-events-none select-none"
          style={{ inset: '6mm', border: `2.5px solid ${primary}` }}
        />
        <div
          className="absolute pointer-events-none select-none"
          style={{ inset: '8.2mm', border: `1px solid ${primary}` }}
        />
      </>
    );
  }

  // modern_navy_gold
  return (
    <svg
      viewBox="0 0 1050 742"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      aria-hidden="true"
    >
      <path d="M 24 615 C 260 545, 480 680, 1026 555 L 1026 718 L 24 718 Z" fill={secondary} fillOpacity="0.045" />
      <path d="M 24 655 C 310 585, 620 710, 1026 605 L 1026 718 L 24 718 Z" fill={primary} fillOpacity="0.04" />
      <rect x="20" y="20" width="1010" height="702" fill="none" stroke={primary} strokeWidth="2.4" />
      <rect x="27" y="27" width="996" height="688" fill="none" stroke={gold} strokeWidth="1.2" />
      <rect x="33" y="33" width="984" height="676" fill="none" stroke={primary} strokeOpacity="0.35" strokeWidth="0.9" />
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
    </svg>
  );
};

export const SertifikatCustomSheet: React.FC<SertifikatCustomSheetProps> = ({
  page,
  certData,
  tenantInfo,
  settings,
  orgSigners,
  periodeMulai,
  periodeSelesai,
  editable = false,
  selectedId = null,
  showGrid = false,
  snapMm = 2,
  zoomScale = 1,
  onSelectElement,
  onUpdateElement,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<{
    mode: 'move' | 'resize';
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    pxPerMmX: number;
    pxPerMmY: number;
  } | null>(null);

  const primary = settings.accentPrimary || '#16325C';
  const secondary = settings.accentSecondary || '#0284C7';
  const gold = settings.accentGold || '#A6863B';

  const snap = (val: number) => {
    if (!snapMm || snapMm <= 0) return Math.round(val * 10) / 10;
    return Math.round(val / snapMm) * snapMm;
  };

  const beginDrag = (
    e: React.PointerEvent,
    el: SertifikatLayoutElement,
    mode: 'move' | 'resize'
  ) => {
    if (!editable || el.locked) return;
    e.stopPropagation();
    onSelectElement?.(el.id);

    const rect = sheetRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    // rect.width already reflects visual CSS transform scale (zoomScale)
    const pxPerMmX = rect.width / A4_LANDSCAPE_W_MM;
    const pxPerMmY = rect.height / A4_LANDSCAPE_H_MM;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      mode,
      id: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.w,
      origH: el.h,
      pxPerMmX,
      pxPerMmY,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState || !onUpdateElement) return;
    const dxMm = (e.clientX - dragState.startClientX) / dragState.pxPerMmX;
    const dyMm = (e.clientY - dragState.startClientY) / dragState.pxPerMmY;

    if (dragState.mode === 'move') {
      const nextX = Math.max(0, Math.min(A4_LANDSCAPE_W_MM - dragState.origW, snap(dragState.origX + dxMm)));
      const nextY = Math.max(0, Math.min(A4_LANDSCAPE_H_MM - dragState.origH, snap(dragState.origY + dyMm)));
      onUpdateElement(dragState.id, { x: nextX, y: nextY });
    } else {
      const nextW = Math.max(8, Math.min(A4_LANDSCAPE_W_MM - dragState.origX, snap(dragState.origW + dxMm)));
      const nextH = Math.max(2, Math.min(A4_LANDSCAPE_H_MM - dragState.origY, snap(dragState.origH + dyMm)));
      onUpdateElement(dragState.id, { w: nextW, h: nextH });
    }
  };

  const handlePointerUp = () => {
    if (dragState) setDragState(null);
  };

  const renderElementBody = (el: SertifikatLayoutElement) => {
    const color = el.color || '#0f172a';
    const fontFamily = fontFamilyCss(el.fontFamily);
    const fontSizePt = el.fontSize ?? 10;

    if (el.type === 'text') {
      const resolved = resolveSertifikatText(el.content, certData, periodeMulai, periodeSelesai);
      return (
        <div
          className="w-full h-full overflow-hidden whitespace-pre-wrap break-words"
          style={{
            fontFamily,
            fontSize: `${fontSizePt}pt`,
            fontWeight: el.fontWeight === 'bold' ? 700 : el.fontWeight === 'semibold' ? 600 : 400,
            fontStyle: el.fontStyle || 'normal',
            textAlign: el.textAlign || 'left',
            color,
            letterSpacing: el.letterSpacing ? `${el.letterSpacing}px` : undefined,
            lineHeight: el.lineHeight ?? 1.35,
            textTransform: el.textTransform || 'none',
            textDecoration: el.underline ? 'underline' : 'none',
            textUnderlineOffset: el.underline ? '4px' : undefined,
          }}
        >
          {resolved}
        </div>
      );
    }

    if (el.type === 'divider') {
      return (
        <div className="w-full h-full flex items-center">
          <div
            className="w-full"
            style={{
              height: `${Math.max(1, el.borderWidth ?? 2)}px`,
              backgroundColor: el.borderColor || primary,
              opacity: el.opacity ?? 1,
            }}
          />
        </div>
      );
    }

    if (el.type === 'box') {
      return (
        <div
          className="w-full h-full"
          style={{
            backgroundColor: el.backgroundColor || 'transparent',
            border: `${el.borderWidth ?? 1}px solid ${el.borderColor || primary}`,
            borderRadius: `${el.borderRadius ?? 4}px`,
            opacity: el.opacity ?? 1,
          }}
        />
      );
    }

    if (el.type === 'kop_surat') {
      const kopMode = el.kopMode || 'school_header';
      const showLeft = el.kopShowLogoLeft ?? (settings.showLogoKiri !== false);
      const showRight = el.kopShowLogoRight ?? (settings.showLogoKanan !== false);
      const showDivider = el.kopShowDivider ?? true;

      if (kopMode === 'school_header') {
        return (
          <div className="w-full h-full flex flex-col justify-center overflow-hidden" style={{ fontFamily }}>
            <PrintHeaderPure
              variant="landscape"
              tenantInfo={{
                ...tenantInfo,
                name: tenantInfo.name || certData.sekolah.nama,
                address: tenantInfo.address || certData.sekolah.alamat,
              }}
              showDivider={showDivider}
              showLogoDaerah={showLeft}
              showLogoSekolah={showRight}
              className="w-full"
            />
          </div>
        );
      }

      const lines =
        el.kopLines && el.kopLines.length > 0
          ? el.kopLines
          : buildDefaultKopLinesFromTenant(tenantInfo, certData);
      const logoDaerahSrc = showLeft ? resolveProfilePhotoUrl(tenantInfo.logo_daerah_url) : '';
      const logoSekolahSrc = showRight ? resolveProfilePhotoUrl(tenantInfo.logo_url) : '';

      return (
        <div className="w-full h-full flex flex-col justify-center overflow-hidden">
          <div
            className={`flex items-center justify-between gap-3 ${
              showDivider ? 'pb-1.5 border-b-[2.5px] border-double border-slate-900' : ''
            }`}
          >
            <div className="w-[20mm] h-[20mm] flex items-center justify-center shrink-0">
              {logoDaerahSrc && (
                <img
                  src={logoDaerahSrc}
                  alt="Logo Daerah"
                  className="max-w-full max-h-full object-contain"
                />
              )}
            </div>
            <div className="flex-1 text-center leading-tight space-y-0.5" style={{ fontFamily }}>
              {lines.map((line) => {
                const resolvedLine = resolveSertifikatText(
                  line.text,
                  certData,
                  periodeMulai,
                  periodeSelesai
                );
                return (
                  <div
                    key={line.id}
                    style={{
                      fontSize: `${line.fontSize ?? 10}pt`,
                      fontWeight: line.bold ? 700 : 400,
                      fontStyle: line.italic ? 'italic' : 'normal',
                      textDecoration: line.underline ? 'underline' : 'none',
                      textTransform: line.uppercase ? 'uppercase' : 'none',
                      color: line.color || '#0f172a',
                    }}
                  >
                    {resolvedLine || '\u00A0'}
                  </div>
                );
              })}
            </div>
            <div className="w-[20mm] h-[20mm] flex items-center justify-center shrink-0">
              {logoSekolahSrc && (
                <img
                  src={logoSekolahSrc}
                  alt="Logo Sekolah"
                  className="max-w-full max-h-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      );
    }

    if (el.type === 'biodata_table') {
      const tglLahirStr = certData.siswa.tanggal_lahir ? formatTanggalIndonesia(certData.siswa.tanggal_lahir) : '';
      const ttl = certData.siswa.tempat_lahir && tglLahirStr
        ? `${certData.siswa.tempat_lahir}, ${tglLahirStr}`
        : certData.siswa.tempat_lahir || tglLahirStr || '-';
      const rows = [
        ['Nama', certData.siswa.nama_siswa, true],
        ['Tempat, Tanggal Lahir', ttl, false],
        ['Nomor Induk Siswa / NISN', `${certData.siswa.nis || '-'} / ${certData.siswa.nisn || '-'}`, false],
        ['Program Keahlian', certData.siswa.program_keahlian || '-', false],
        ['Konsentrasi Keahlian', certData.siswa.konsentrasi_keahlian || '-', false],
        ['Sekolah Asal', certData.sekolah.nama || '-', true],
      ] as const;
      return (
        <table
          className="w-full border-collapse"
          style={{ fontFamily, fontSize: `${fontSizePt}pt`, color, lineHeight: 1.45 }}
        >
          <tbody>
            {rows.map(([label, value, bold]) => (
              <tr key={label}>
                <td className="align-top py-[0.6mm] pr-2" style={{ width: '36%' }}>
                  {label}
                </td>
                <td className="align-top py-[0.6mm] px-1" style={{ width: '3%' }}>
                  :
                </td>
                <td className={`align-top py-[0.6mm] ${bold ? 'font-bold uppercase' : ''}`}>
                  {value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    if (el.type === 'nilai_table') {
      const p = certData.penilaian;
      const { finalScore } = computeCertSummary(certData);
      const borderCol = el.borderColor || '#334155';
      const hardRows = [
        ['1', 'Penguasaan Kompetensi Teknis Kejuruan', p.hard_kompetensi_teknis ?? 88],
        ['2', 'Penerapan Standar Operasional Prosedur (SOP) & K3LH', p.hard_sop_k3lh ?? 89],
        ['3', 'Pemahaman Alur Proses Kerja / Bisnis Industri', p.hard_alur_bisnis ?? 87],
      ] as const;
      const softRows = [
        ['1', 'Kedisiplinan & Ketepatan Waktu', p.soft_kedisiplinan ?? 83],
        ['2', 'Kerajinan, Inisiatif & Kreativitas', p.soft_kerajinan_inisiatif ?? 84],
        ['3', 'Kerjasama Tim & Komunikasi', p.soft_kerjasama ?? 86],
        ['4', 'Kejujuran & Etika Kerja', p.soft_kejujuran ?? 88],
        ['5', 'Tanggung Jawab Pekerjaan', p.soft_tanggung_jawab ?? 85],
      ] as const;

      return (
        <table
          className="w-full border-collapse"
          style={{ fontFamily, fontSize: `${fontSizePt}pt`, color, borderColor: borderCol }}
        >
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9' }}>
              <th className="py-1 px-2 border text-center font-bold" style={{ borderColor: borderCol, width: '7%' }}>No</th>
              <th className="py-1 px-2 border text-left font-bold" style={{ borderColor: borderCol }}>Aspek Penilaian</th>
              <th className="py-1 px-2 border text-center font-bold" style={{ borderColor: borderCol, width: '13%' }}>Angka</th>
              <th className="py-1 px-2 border text-center font-bold" style={{ borderColor: borderCol, width: '13%' }}>Huruf</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ backgroundColor: '#f8fafc' }}>
              <td colSpan={4} className="py-1 px-2 border font-bold" style={{ borderColor: borderCol }}>
                A. Aspek Teknis (Hard Skills)
              </td>
            </tr>
            {hardRows.map(([no, label, score]) => (
              <tr key={`h-${no}`}>
                <td className="py-0.5 px-2 border text-center" style={{ borderColor: borderCol }}>{no}</td>
                <td className="py-0.5 px-2 border" style={{ borderColor: borderCol }}>{label}</td>
                <td className="py-0.5 px-2 border text-center font-semibold" style={{ borderColor: borderCol }}>{formatScoreClean(score)}</td>
                <td className="py-0.5 px-2 border text-center font-semibold" style={{ borderColor: borderCol }}>{getPredikatHuruf(score)}</td>
              </tr>
            ))}
            <tr style={{ backgroundColor: '#f8fafc' }}>
              <td colSpan={4} className="py-1 px-2 border font-bold" style={{ borderColor: borderCol }}>
                B. Aspek Non-Teknis (Soft Skills)
              </td>
            </tr>
            {softRows.map(([no, label, score]) => (
              <tr key={`s-${no}`}>
                <td className="py-0.5 px-2 border text-center" style={{ borderColor: borderCol }}>{no}</td>
                <td className="py-0.5 px-2 border" style={{ borderColor: borderCol }}>{label}</td>
                <td className="py-0.5 px-2 border text-center font-semibold" style={{ borderColor: borderCol }}>{formatScoreClean(score)}</td>
                <td className="py-0.5 px-2 border text-center font-semibold" style={{ borderColor: borderCol }}>{getPredikatHuruf(score)}</td>
              </tr>
            ))}
            <tr style={{ backgroundColor: '#f1f5f9' }}>
              <td colSpan={2} className="py-1 px-2 border text-right font-bold uppercase" style={{ borderColor: borderCol }}>
                Nilai Akhir PKL
              </td>
              <td className="py-1 px-2 border text-center font-extrabold" style={{ borderColor: borderCol }}>
                {formatScoreClean(finalScore)}
              </td>
              <td className="py-1 px-2 border text-center font-extrabold" style={{ borderColor: borderCol }}>
                {getPredikatHuruf(finalScore)}
              </td>
            </tr>
          </tbody>
        </table>
      );
    }

    if (el.type === 'foto_siswa') {
      const photoUrl = certData.siswa.foto ? resolveProfilePhotoUrl(certData.siswa.foto) : null;
      return (
        <div
          className="w-full h-full flex items-center justify-center overflow-hidden bg-slate-50 text-slate-400"
          style={{
            border: `${el.borderWidth ?? 1}px solid ${el.borderColor || '#94a3b8'}`,
            borderRadius: `${el.borderRadius ?? 2}px`,
          }}
        >
          {photoUrl ? (
            <img src={photoUrl} alt="Foto Siswa" className="w-full h-full object-cover" />
          ) : (
            <span className="text-[7.5pt] font-semibold uppercase tracking-wide text-center px-1">
              Pas Foto 3×4
            </span>
          )}
        </div>
      );
    }

    if (el.type === 'signature_kepsek') {
      if (settings.sigPreset && settings.sigPreset !== '1_PIHAK_KEPSEK') {
        const activeSigners = resolveActivePklSigners(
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
        );
        return (
          <div className="w-full h-full flex items-end justify-center">
            <PklSignaturesBlock
              signers={activeSigners}
              tanggalTerbit={certData.tanggal_terbit}
              variant="classic"
              className="!px-1"
            />
          </div>
        );
      }
      return (
        <div
          className="w-full h-full flex flex-col justify-between text-center leading-snug"
          style={{ fontFamily, fontSize: `${fontSizePt}pt`, color }}
        >
          <div>
            <div>{certData.tanggal_terbit}</div>
            <div>Kepala Sekolah,</div>
          </div>
          <div>
            <div className="font-bold underline underline-offset-2">
              {certData.sekolah.kepala_sekolah || '................................'}
            </div>
            <div className="text-[8.5pt]">
              NIP. {certData.sekolah.nip_kepala || '........................'}
            </div>
          </div>
        </div>
      );
    }

    if (el.type === 'signature_dudi') {
      return (
        <div
          className="w-full h-full flex flex-col justify-between text-center leading-snug"
          style={{ fontFamily, fontSize: `${fontSizePt}pt`, color }}
        >
          <div>
            <div>{certData.tanggal_terbit}</div>
            <div>Pimpinan Perusahaan / Instansi,</div>
            {settings.showDudiName && (
              <div className="text-[8.5pt] font-semibold uppercase mt-0.5">
                {certData.mitra.nama}
              </div>
            )}
          </div>
          <div>
            <div className="font-bold underline underline-offset-2">
              {settings.showPicName
                ? certData.mitra.penanggung_jawab_nama || certData.mitra.instruktur_nama || '................................'
                : '( ................................ )'}
            </div>
            <div className="text-[8.5pt]">
              {settings.overrideJabatan || certData.mitra.penanggung_jawab_jabatan || 'Pimpinan / Pembimbing Lapangan'}
            </div>
          </div>
        </div>
      );
    }

    return null;
  };

  const sortedElements = [...page.elements]
    .filter((el) => el.visible !== false)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

  return (
    <div
      ref={sheetRef}
      className="cert-modern-page relative overflow-hidden select-none"
      style={{
        width: `${A4_LANDSCAPE_W_MM}mm`,
        height: `${A4_LANDSCAPE_H_MM}mm`,
        backgroundColor: page.backgroundColor || '#ffffff',
        transform: editable && zoomScale !== 1 ? `scale(${zoomScale})` : undefined,
        transformOrigin: editable ? 'top left' : undefined,
      }}
      onClick={() => editable && onSelectElement?.(null)}
      onPointerMove={editable ? handlePointerMove : undefined}
      onPointerUp={editable ? handlePointerUp : undefined}
      onPointerCancel={editable ? handlePointerUp : undefined}
    >
      {/* Background image (uploaded blanko / custom artwork) */}
      {page.backgroundImage && (
        <img
          src={page.backgroundImage}
          alt="Background Blangko"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />
      )}

      {/* Frame decoration */}
      <FrameOverlay styleType={page.frameStyle} primary={primary} gold={gold} secondary={secondary} />

      {/* Editor snap grid overlay */}
      {editable && showGrid && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(99,102,241,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.12) 1px, transparent 1px)',
            backgroundSize: '10mm 10mm',
          }}
        />
      )}

      {/* Positioned Elements */}
      {sortedElements.map((el) => {
        const isSelected = editable && selectedId === el.id;
        return (
          <div
            key={el.id}
            style={{
              position: 'absolute',
              left: `${el.x}mm`,
              top: `${el.y}mm`,
              width: `${el.w}mm`,
              height: `${el.h}mm`,
              zIndex: (el.zIndex ?? 1) + (isSelected ? 100 : 10),
              cursor: editable ? (el.locked ? 'not-allowed' : 'move') : 'default',
            }}
            className={
              editable
                ? `group transition-shadow ${
                    isSelected
                      ? 'ring-2 ring-indigo-600 bg-indigo-500/[0.04]'
                      : 'hover:ring-1 hover:ring-indigo-400/70'
                  }`
                : ''
            }
            onClick={(e) => {
              if (!editable) return;
              e.stopPropagation();
              onSelectElement?.(el.id);
            }}
            onPointerDown={(e) => beginDrag(e, el, 'move')}
          >
            {renderElementBody(el)}

            {/* Selection badge + Resize handle in editor mode */}
            {isSelected && (
              <>
                <div
                  className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-semibold whitespace-nowrap pointer-events-none shadow-sm"
                >
                  {el.label} ({Math.round(el.x)}, {Math.round(el.y)} • {Math.round(el.w)}×{Math.round(el.h)} mm)
                </div>
                {!el.locked && (
                  <div
                    onPointerDown={(e) => beginDrag(e, el, 'resize')}
                    title="Tarik untuk ubah ukuran"
                    className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border-2 border-indigo-600 cursor-nwse-resize shadow-sm"
                  />
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
