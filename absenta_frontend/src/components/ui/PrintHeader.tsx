import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Printer,
  Download,
  RefreshCw,
  FileText,
  SlidersHorizontal,
  Smartphone,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  Users,
  RotateCw,
  Loader2,
  LayoutTemplate,
  ChevronDown,
  MessageCircle,
  ZoomIn,
  ZoomOut,
  Hand,
} from 'lucide-react';
import { getMyTenant, type Tenant } from '@/api/tenants.api';
import { sekolahApi, type Sekolah } from '@/api/academic/sekolah.api';
import { useAuthStore } from '@/store/authStore';
import { DEFAULT_JABAR_LOGO_SVG, resolveCoverImageBase64 } from '@/utils/print/rapor/raporShared';
import { Modal } from './Modal';
import { Button } from './Button';
import { SendDocumentWaModal, type WaCustomPdfGenerator } from './SendDocumentWaModal';
import { sanitizePdfFileName } from '@/utils/print/capturePrintSheetsToPdf';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';

// ============================================================================
// 1. TYPES & INTERFACES
// ============================================================================

export interface PrintHeaderLine {
  text: string;
  fontSize?: number; // Size in pt/px
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontFamily?: string;
}

export interface PrintHeaderTenantInfo {
  name?: string;
  logo_url?: string | null;
  logo_daerah_url?: string | null;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  nama_dinas_atas?: string;
  nama_dinas_bawah?: string;
  nama_cabang_dinas?: string;
  kode_pos?: string;
  print_header_lines?: string[] | PrintHeaderLine[];
}

export interface PrintHeaderProps {
  variant?: 'portrait' | 'landscape' | 'compact';
  tenantInfo?: PrintHeaderTenantInfo;
  roleTitle?: string;
  departmentTitle?: string;
  documentTitle?: string;
  documentNumber?: string;
  academicYear?: string;
  showDivider?: boolean;
  showLogoDaerah?: boolean;
  showLogoSekolah?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export interface UsePrintHeaderDataResult {
  tenantInfo: PrintHeaderTenantInfo;
  logoDaerahBase64: string | null;
  logoSekolahBase64: string | null;
  isLoading: boolean;
  isError: boolean;
  rawTenant: Tenant | null;
  rawSekolah: Sekolah | null;
  refetch: () => Promise<any>;
}

// ============================================================================
// 2. UNIVERSAL HOOK: usePrintHeaderData (DRY Resolution for any Role)
// ============================================================================

export function usePrintHeaderData(
  override?: Partial<PrintHeaderTenantInfo>,
  options?: { skipFetch?: boolean }
): UsePrintHeaderDataResult {
  const skipFetch = Boolean(options?.skipFetch);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authTenant = useAuthStore((s) => s.user?.tenant);
  const authTenantId = useAuthStore((s) => s.user?.tenant_id);
  const canFetchAuthHeader = !skipFetch && isAuthenticated;

  // 1. Fetch Tenant data from /tenants/me
  const {
    data: tenantRes,
    isLoading: isLoadingTenant,
    isError: isErrorTenant,
    refetch: refetchTenant,
  } = useQuery({
    queryKey: ['tenant-my-header', authTenantId],
    queryFn: async () => {
      try {
        const res = await getMyTenant();
        return (res as any)?.data || res || null;
      } catch {
        return null;
      }
    },
    enabled: canFetchAuthHeader,
    staleTime: 10 * 60 * 1000,
  });

  // 2. Fetch Sekolah Profile data from /sekolah/me
  const {
    data: sekolahRes,
    isLoading: isLoadingSekolah,
    isError: isErrorSekolah,
    refetch: refetchSekolah,
  } = useQuery({
    queryKey: ['sekolah-profile-header'],
    queryFn: async () => {
      try {
        const res = await sekolahApi.getProfile();
        return (res as any)?.data || res || null;
      } catch {
        return null;
      }
    },
    enabled: canFetchAuthHeader,
    staleTime: 10 * 60 * 1000,
  });

  const tenant = (tenantRes as Tenant) || null;
  const sekolah = (sekolahRes as Sekolah) || null;

  // 3. Resolve Merged Tenant Info
  const resolvedTenantInfo: PrintHeaderTenantInfo = useMemo(() => {
    const rawLines =
      override?.print_header_lines ||
      tenant?.print_header_lines ||
      (sekolah as any)?.print_header_lines ||
      null;

    const dinasAtas =
      override?.nama_dinas_atas ||
      tenant?.nama_dinas_atas ||
      'PEMERINTAH DAERAH PROVINSI JAWA BARAT';

    const dinasBawah =
      override?.nama_dinas_bawah ||
      tenant?.nama_dinas_bawah ||
      'DINAS PENDIDIKAN';

    const cabangDinas =
      override?.nama_cabang_dinas ||
      tenant?.nama_cabang_dinas ||
      'CABANG DINAS PENDIDIKAN WILAYAH IV';

    const schoolName =
      override?.name ||
      tenant?.name ||
      sekolah?.nama ||
      (authTenant as any)?.name ||
      'SMK NEGERI 1 PLERED';

    const address =
      override?.address ||
      tenant?.address ||
      sekolah?.alamat ||
      '';

    const phone =
      override?.phone ||
      tenant?.phone ||
      sekolah?.telepon ||
      '';

    const email =
      override?.email ||
      tenant?.email ||
      sekolah?.email ||
      '';

    const website =
      override?.website ||
      tenant?.website ||
      sekolah?.website ||
      '';

    // Regional Logo (Daerah)
    const isJabar =
      /jawa barat|jabar/i.test(dinasAtas) ||
      /jawa barat|purwakarta|bandung|bogor|bekasi|cirebon|subang/i.test(address);

    const logoDaerah =
      override?.logo_daerah_url ??
      tenant?.logo_daerah_url ??
      (sekolah as any)?.logo_daerah_url ??
      (sekolah as any)?.logo_daerah ??
      (isJabar ? DEFAULT_JABAR_LOGO_SVG : null);

    // School Logo (Sekolah)
    const logoSekolah =
      override?.logo_url ??
      tenant?.logo_url ??
      sekolah?.logo_url ??
      (sekolah as any)?.logo ??
      (authTenant as any)?.logo_url ??
      '/logo.png';

    return {
      name: schoolName,
      logo_url: logoSekolah,
      logo_daerah_url: logoDaerah,
      address,
      phone,
      email,
      website,
      nama_dinas_atas: dinasAtas,
      nama_dinas_bawah: dinasBawah,
      nama_cabang_dinas: cabangDinas,
      print_header_lines: rawLines || [dinasAtas, dinasBawah, cabangDinas, schoolName],
    };
  }, [override, tenant, sekolah, authTenant]);

  // 4. Asynchronously Pre-convert Logos to Base64 for instant jsPDF compatibility
  const [logoDaerahBase64, setLogoDaerahBase64] = useState<string | null>(null);
  const [logoSekolahBase64, setLogoSekolahBase64] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (resolvedTenantInfo.logo_daerah_url) {
      resolveCoverImageBase64(resolveProfilePhotoUrl(resolvedTenantInfo.logo_daerah_url))
        .then((b64) => {
          if (active) setLogoDaerahBase64(b64);
        })
        .catch(() => {
          if (active) setLogoDaerahBase64(null);
        });
    } else {
      setLogoDaerahBase64(null);
    }

    if (resolvedTenantInfo.logo_url) {
      resolveCoverImageBase64(resolveProfilePhotoUrl(resolvedTenantInfo.logo_url))
        .then((b64) => {
          if (active) setLogoSekolahBase64(b64);
        })
        .catch(() => {
          if (active) setLogoSekolahBase64(null);
        });
    } else {
      setLogoSekolahBase64(null);
    }

    return () => {
      active = false;
    };
  }, [resolvedTenantInfo.logo_daerah_url, resolvedTenantInfo.logo_url]);

  const refetch = async () => {
    await Promise.allSettled([refetchTenant(), refetchSekolah()]);
  };

  return {
    tenantInfo: resolvedTenantInfo,
    logoDaerahBase64,
    logoSekolahBase64,
    isLoading: isLoadingTenant || isLoadingSekolah,
    isError: isErrorTenant && isErrorSekolah,
    rawTenant: tenant,
    rawSekolah: sekolah,
    refetch,
  };
}

// ============================================================================
// 3. PURE PRESENTATIONAL PRINT HEADER (SSR & renderToString Safe)
// ============================================================================

export const PrintHeaderPure: React.FC<PrintHeaderProps> = ({
  variant = 'portrait',
  tenantInfo,
  roleTitle,
  departmentTitle,
  documentTitle,
  documentNumber,
  academicYear,
  showDivider = true,
  showLogoDaerah = true,
  showLogoSekolah = true,
  className,
  style,
}) => {
  const logoSekolah = showLogoSekolah ? (resolveProfilePhotoUrl(tenantInfo?.logo_url) || null) : null;
  const logoDaerah = showLogoDaerah ? (resolveProfilePhotoUrl(tenantInfo?.logo_daerah_url) || DEFAULT_JABAR_LOGO_SVG) : null;

  const alamatLengkap = tenantInfo?.address || '';
  const telepon = tenantInfo?.phone || '';
  const email = tenantInfo?.email || '';
  const website = tenantInfo?.website || '';

  // 1. Resolve Raw Lines
  const rawLines =
    tenantInfo?.print_header_lines && tenantInfo.print_header_lines.length > 0
      ? tenantInfo.print_header_lines
      : [
          tenantInfo?.nama_dinas_atas || 'PEMERINTAH DAERAH PROVINSI JAWA BARAT',
          tenantInfo?.nama_dinas_bawah || 'DINAS PENDIDIKAN',
          tenantInfo?.nama_cabang_dinas || 'CABANG DINAS PENDIDIKAN WILAYAH IV',
          tenantInfo?.name || 'SMK NEGERI 1 PLERED',
        ];

  // 2. Parse Lines into formatted PrintHeaderLine objects
  const parsedLines: PrintHeaderLine[] = rawLines?.map((line, idx) => {
    if (typeof line === 'object' && line !== null) {
      return line as PrintHeaderLine;
    }

    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object' && 'text' in parsed) {
        return parsed as PrintHeaderLine;
      }
    } catch {}

    const textStr = typeof line === 'string' ? line : (line as any).text || '';
    let fontSize = 11.5;

    if (idx === 0 || idx === 1 || idx === 2) {
      fontSize = 11;
    } else if (idx === 3 || idx === rawLines.length - 1) {
      fontSize = textStr.length > 32 ? 12.5 : 13.5;
    }

    return {
      text: textStr,
      fontSize,
      bold: true,
      italic: false,
      underline: false,
      fontFamily: "'Book Antiqua', 'Bookman Old Style', serif",
    };
  });

  // 3. COMPACT THERMAL LAYOUT (Receipt rolls)
  if (variant === 'compact') {
    const mainSchoolLine = parsedLines[parsedLines.length - 1];
    const schoolDisplayName = mainSchoolLine?.text || tenantInfo?.name || 'ABSENTA';

    return (
      <div
        className={cn('w-full text-center mb-3 pb-2 border-b border-dashed border-black', className)}
        style={{ ...style }}
      >
        {logoSekolah ? (
          <img
            src={logoSekolah}
            alt="Logo Sekolah"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
            style={{ height: '32px', width: 'auto', margin: '0 auto 4px auto', display: 'block', objectFit: 'contain' }}
          />
        ) : logoDaerah ? (
          <img
            src={logoDaerah}
            alt="Logo Daerah"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
            style={{ height: '32px', width: 'auto', margin: '0 auto 4px auto', display: 'block', objectFit: 'contain' }}
          />
        ) : null}
        <h1 style={{ fontSize: '12px', fontWeight: 'bold', textTransform: 'uppercase', margin: '2px 0 0 0' }}>
          {schoolDisplayName}
        </h1>
        <p style={{ fontSize: '8px', color: '#475569', margin: 0 }}>{alamatLengkap.substring(0, 48)}...</p>
      </div>
    );
  }

  // 4. PORTRAIT & LANDSCAPE LAYOUTS (SAFETY WRAPPING + PERFECT SYMMETRY)
  const isLandscape = variant === 'landscape';

  const textLineCount = parsedLines.length;
  const hasAddress = Boolean(alamatLengkap);
  const hasContact = Boolean(website || email);
  const totalLines = textLineCount + (hasAddress ? 1 : 0) + (hasContact ? 1 : 0);

  const calculatedHeightNum = isLandscape
    ? Math.min(115, Math.max(75, 85 + (totalLines - 4) * 12))
    : Math.min(95, Math.max(60, 70 + (totalLines - 4) * 9));

  const imgHeight = `${calculatedHeightNum}px`;
  const colWidthNum = Math.max(70, Math.round(calculatedHeightNum * 0.95));
  const colWidth = `${colWidthNum}px`;
  const maxLogoWidth = `${Math.round(calculatedHeightNum * 0.88)}px`;

  return (
    <div className={cn('w-full select-text', className)} style={style}>
      <table
        style={{
          width: '100%',
          tableLayout: 'fixed',
          borderCollapse: 'collapse',
          borderBottom: showDivider ? '3.5px double #000000' : 'none',
          marginBottom: showDivider ? '14px' : '6px',
          paddingBottom: '6px',
          boxSizing: 'border-box',
        }}
      >
        <tbody>
          <tr>
            {/* Logo Kiri (Daerah / Pemda) */}
            <td
              style={{
                width: colWidth,
                minWidth: colWidth,
                maxWidth: colWidth,
                verticalAlign: 'middle',
                textAlign: 'center',
                padding: '0 2px 4px 0',
              }}
            >
              {logoDaerah ? (
                <img
                  src={logoDaerah}
                  alt="Logo Kiri Daerah"
                  referrerPolicy="no-referrer"
                  crossOrigin="anonymous"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                  style={{
                    height: imgHeight,
                    width: 'auto',
                    maxHeight: imgHeight,
                    maxWidth: maxLogoWidth,
                    objectFit: 'contain',
                    margin: '0 auto',
                    display: 'block',
                  }}
                />
              ) : (
                <div style={{ width: maxLogoWidth, height: '1px' }} />
              )}
            </td>

            {/* Teks Resmi Kop Surat (Tengah Sempurna dengan Auto-Wrapping) */}
            <td
              style={{
                textAlign: 'center',
                verticalAlign: 'middle',
                padding: '0 6px 4px 6px',
                overflowWrap: 'break-word',
                wordBreak: 'normal',
                hyphens: 'none',
              }}
            >
              {parsedLines?.map((line, index) => {
                const isLast = index === parsedLines.length - 1;

                const lineStyle: React.CSSProperties = {
                  whiteSpace: 'normal',
                  wordBreak: 'normal',
                  overflowWrap: 'break-word',
                  hyphens: 'none',
                  textAlign: 'center',
                  display: 'block',
                  width: '100%',
                  margin: '1px 0',
                  lineHeight: '1.2',
                  fontFamily: line.fontFamily || "'Book Antiqua', 'Bookman Old Style', serif",
                  fontSize: line.fontSize
                    ? `${line.fontSize}pt`
                    : isLast
                    ? isLandscape ? '12pt' : '13pt'
                    : isLandscape ? '10pt' : '11pt',
                  fontWeight: line.bold !== false ? 'bold' : 'normal',
                  fontStyle: line.italic ? 'italic' : 'normal',
                  textDecoration: line.underline ? 'underline' : 'none',
                  textTransform: 'uppercase',
                  color: '#000000',
                  letterSpacing: '0.2px',
                };

                return (
                  <div key={index} style={lineStyle}>
                    {line.text}
                  </div>
                );
              })}

              {/* Alamat & Informasi Kontak */}
              {alamatLengkap && (
                <div
                  style={{
                    fontSize: '8.5pt',
                    fontWeight: 500,
                    color: '#334155',
                    marginTop: '3px',
                    textAlign: 'center',
                    lineHeight: '1.25',
                    fontFamily: "'Book Antiqua', 'Bookman Old Style', serif",
                    whiteSpace: 'normal',
                    wordBreak: 'normal',
                    hyphens: 'none',
                  }}
                >
                  {alamatLengkap} {telepon ? ` | Telp: ${telepon}` : ''}
                </div>
              )}
              {(website || email) && (
                <div
                  style={{
                    fontSize: '8pt',
                    fontWeight: 600,
                    color: '#475569',
                    marginTop: '1px',
                    textAlign: 'center',
                    fontFamily: 'monospace',
                    whiteSpace: 'normal',
                    wordBreak: 'normal',
                    hyphens: 'none',
                  }}
                >
                  {website ? `Website: ${website}` : ''} {email ? ` | Email: ${email}` : ''}
                </div>
              )}
            </td>

            {/* Logo Kanan (Sekolah) */}
            <td
              style={{
                width: colWidth,
                minWidth: colWidth,
                maxWidth: colWidth,
                verticalAlign: 'middle',
                textAlign: 'center',
                padding: '0 0 4px 2px',
              }}
            >
              {logoSekolah ? (
                <img
                  src={logoSekolah}
                  alt="Logo Kanan Sekolah"
                  referrerPolicy="no-referrer"
                  crossOrigin="anonymous"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                  style={{
                    height: imgHeight,
                    width: 'auto',
                    maxHeight: imgHeight,
                    maxWidth: maxLogoWidth,
                    objectFit: 'contain',
                    margin: '0 auto',
                    display: 'block',
                  }}
                />
              ) : (
                <div style={{ width: maxLogoWidth, height: '1px' }} />
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Universal Document Sub-Header (When metadata props are passed) */}
      {(documentTitle || departmentTitle || documentNumber || academicYear || roleTitle) && (
        <div className="text-center my-4 space-y-1">
          {documentTitle && (
            <h3 className="text-sm sm:text-base font-bold uppercase tracking-wider text-black">
              {documentTitle}
            </h3>
          )}
          {departmentTitle && (
            <p className="text-xs sm:text-sm font-semibold uppercase text-slate-800">
              {departmentTitle}
            </p>
          )}
          {documentNumber && (
            <p className="text-[11px] font-mono text-slate-600 tracking-wide">
              {documentNumber}
            </p>
          )}
          {academicYear && (
            <p className="text-[11px] font-normal italic text-slate-600">
              {academicYear}
            </p>
          )}
          {roleTitle && (
            <div className="pt-1">
              <span className="inline-block text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                Unit / Role: {roleTitle}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. CONNECTED PRINT HEADER (Auto-resolves Tenant & School Data via Hooks)
// ============================================================================

const PrintHeaderConnected: React.FC<PrintHeaderProps> = (props) => {
  const { tenantInfo: resolvedInfo, logoDaerahBase64, logoSekolahBase64 } = usePrintHeaderData(props.tenantInfo);
  const enrichedInfo = React.useMemo(
    () => ({
      ...resolvedInfo,
      logo_daerah_url: logoDaerahBase64 || resolvedInfo.logo_daerah_url,
      logo_url: logoSekolahBase64 || resolvedInfo.logo_url,
    }),
    [resolvedInfo, logoDaerahBase64, logoSekolahBase64]
  );
  return <PrintHeaderPure {...props} tenantInfo={enrichedInfo} />;
};

/**
 * Universal PrintHeader Component
 * Can be called with 0 props `<PrintHeader />` to automatically fetch active tenant/sekolah data,
 * or with explicit `tenantInfo` for custom/SSR rendering.
 */
export const PrintHeader: React.FC<PrintHeaderProps> = (props) => {
  // If complete tenantInfo is provided by caller, render directly (SSR & renderToString friendly)
  if (props.tenantInfo && props.tenantInfo.name && (props.tenantInfo.logo_url || props.tenantInfo.address)) {
    return <PrintHeaderPure {...props} />;
  }
  return <PrintHeaderConnected {...props} />;
};

// ============================================================================
// 5. UNIVERSAL PAPER SHEET: PrintDocumentSheet (A4 / F4 Physical Sheet)
// ============================================================================

export interface PrintDocumentSheetProps {
  orientation?: 'portrait' | 'landscape';
  pageNumber?: number;
  totalPages?: number;
  pageLabel?: string;
  footerText?: string;
  compactFooter?: boolean;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  id?: string;
}

export const PrintDocumentSheet: React.FC<PrintDocumentSheetProps> = ({
  orientation = 'portrait',
  pageNumber,
  totalPages,
  pageLabel,
  footerText,
  compactFooter = false,
  children,
  className,
  style,
  id,
}) => {
  const isLandscape = orientation === 'landscape';

  // Physical Dimensions:
  // Portrait: 794px × 1123px (210mm × 297mm at 96 DPI)
  // Landscape: 1123px × 794px (297mm × 210mm at 96 DPI)
  const widthPx = isLandscape ? 1123 : 794;
  const minHeightPx = isLandscape ? 794 : 1123;

  return (
    <div
      id={id}
      style={{
        width: `${widthPx}px`,
        minWidth: `${widthPx}px`,
        maxWidth: `${widthPx}px`,
        minHeight: `${minHeightPx}px`,
        letterSpacing: 'normal',
        ...style,
      }}
      className={cn(
        'print-sheet bg-white text-slate-900 shadow-2xl rounded-sm font-serif text-[12px] leading-relaxed select-text border border-slate-300 dark:border-slate-800 print:border-none print:shadow-none flex flex-col justify-between transition-shadow',
        isLandscape ? 'p-8 sm:p-12' : 'p-8 sm:p-12',
        className
      )}
    >
      <div className="flex-1">{children}</div>

      {/* Standard Document Sheet Footer */}
      {(footerText || pageNumber) && (
        <div
          className={cn(
            'border-t border-slate-200 text-[10px] text-slate-400 flex justify-between font-sans shrink-0',
            compactFooter ? 'pt-1.5 mt-2' : 'pt-4 mt-6'
          )}
        >
          <span>{footerText || ''}</span>
          <span>
            {pageLabel || (pageNumber ? `Halaman ${pageNumber}${totalPages ? ` dari ${totalPages}` : ''}` : '')}
          </span>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 6. UNIVERSAL DESK CANVAS: PrintDeskCanvas (Adaptive Mobile Zoom & Desk)
// ============================================================================

export const DOCUMENT_ZOOM_STEPS = [0.25, 0.35, 0.5, 0.65, 0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0, 2.5];

export interface PrintDeskCanvasProps {
  orientation?: 'portrait' | 'landscape';
  zoomMode?: 'fit' | 'original' | 'custom';
  zoomScale?: number;
  onZoomModeChange?: (mode: 'fit' | 'original' | 'custom') => void;
  onZoomScaleChange?: (scale: number) => void;
  showFloatingControls?: boolean;
  children: React.ReactNode;
  className?: string;
  deskRef?: React.RefObject<HTMLDivElement | null>;
  canvasRef?: React.RefObject<HTMLDivElement | null>;
}

export const PrintDeskCanvas: React.FC<PrintDeskCanvasProps> = ({
  orientation = 'portrait',
  zoomMode = 'fit',
  zoomScale: externalZoomScale,
  onZoomModeChange,
  onZoomScaleChange,
  showFloatingControls = true,
  children,
  className,
  deskRef: externalDeskRef,
  canvasRef: externalCanvasRef,
}) => {
  const internalDeskRef = useRef<HTMLDivElement | null>(null);
  const internalCanvasRef = useRef<HTMLDivElement | null>(null);
  const deskRef = externalDeskRef || internalDeskRef;
  const canvasRef = externalCanvasRef || internalCanvasRef;

  const isLandscape = orientation === 'landscape';
  const baseWidth = isLandscape ? 1123 : 794;

  const [calculatedFitScale, setCalculatedFitScale] = useState<number>(1);
  const [internalCustomScale, setInternalCustomScale] = useState<number>(1);

  // Recalculate fit scale on resize
  useEffect(() => {
    const calcScale = () => {
      if (!deskRef.current) return;
      const containerWidth = deskRef.current.clientWidth;
      if (containerWidth > 0) {
        // Leave 24px margin
        const calculated = Math.max(0.25, Math.min(1.2, (containerWidth - 24) / baseWidth));
        setCalculatedFitScale(calculated);
      }
    };

    calcScale();
    const timer = setTimeout(calcScale, 150);
    window.addEventListener('resize', calcScale);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', calcScale);
    };
  }, [orientation, baseWidth, deskRef]);

  // Determine effective scale
  const effectiveScale = useMemo(() => {
    if (zoomMode === 'original') return 1;
    if (zoomMode === 'fit') return calculatedFitScale;
    return externalZoomScale ?? internalCustomScale;
  }, [zoomMode, calculatedFitScale, externalZoomScale, internalCustomScale]);

  // Sync effective scale up to parent
  useEffect(() => {
    onZoomScaleChange?.(effectiveScale);
  }, [effectiveScale, onZoomScaleChange]);

  const handleZoomIn = () => {
    const next =
      DOCUMENT_ZOOM_STEPS.find((s) => s > effectiveScale + 0.04) ??
      Math.min(2.5, +(effectiveScale + 0.25).toFixed(2));
    setInternalCustomScale(next);
    onZoomModeChange?.('custom');
    onZoomScaleChange?.(next);
  };

  const handleZoomOut = () => {
    const reversed = [...DOCUMENT_ZOOM_STEPS].reverse();
    const prev =
      reversed.find((s) => s < effectiveScale - 0.04) ??
      Math.max(0.25, +(effectiveScale - 0.25).toFixed(2));
    setInternalCustomScale(prev);
    onZoomModeChange?.('custom');
    onZoomScaleChange?.(prev);
  };

  const handleSetFit = () => {
    onZoomModeChange?.('fit');
    onZoomScaleChange?.(calculatedFitScale);
  };

  const handleSet100 = () => {
    onZoomModeChange?.('original');
    onZoomScaleChange?.(1);
  };

  const handleToggleFitOr100 = () => {
    if (zoomMode === 'fit') {
      handleSet100();
    } else {
      handleSetFit();
    }
  };

  // =========================================================================
  // FREE-HAND PAN ENGINE (Mouse Drag & Single-Finger Touch Pan)
  // =========================================================================
  const [isHandToolActive, setIsHandToolActive] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const dragStartRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  // Mouse Drag-to-Pan (Desktop / Laptop)
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isHandToolActive) return;
    if (e.button !== 0 && e.button !== 1) return; // Left or middle click
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a, [role="button"]')) return;
    if (!deskRef.current) return;

    e.preventDefault();
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: deskRef.current.scrollLeft,
      scrollTop: deskRef.current.scrollTop,
    };
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!dragStartRef.current || !deskRef.current) return;
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      deskRef.current.scrollLeft = dragStartRef.current.scrollLeft - dx;
      deskRef.current.scrollTop = dragStartRef.current.scrollTop - dy;
    };

    const handleGlobalMouseUp = () => {
      dragStartRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleGlobalMouseMove, { passive: true });
    window.addEventListener('mouseup', handleGlobalMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [isDragging, deskRef]);

  // Touch Drag-to-Pan (Single Finger) & Pinch-to-Zoom (Two Fingers)
  const touchStartRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const touchDistanceRef = useRef<number | null>(null);
  const touchStartScaleRef = useRef<number>(1);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && deskRef.current) {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, textarea, a, [role="button"]')) return;
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        scrollLeft: deskRef.current.scrollLeft,
        scrollTop: deskRef.current.scrollTop,
      };
      setIsDragging(true);
    } else if (e.touches.length === 2) {
      touchStartRef.current = null;
      setIsDragging(false);
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchDistanceRef.current = dist;
      touchStartScaleRef.current = effectiveScale;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && touchStartRef.current && deskRef.current && isHandToolActive) {
      const dx = e.touches[0].clientX - touchStartRef.current.x;
      const dy = e.touches[0].clientY - touchStartRef.current.y;
      deskRef.current.scrollLeft = touchStartRef.current.scrollLeft - dx;
      deskRef.current.scrollTop = touchStartRef.current.scrollTop - dy;
    } else if (e.touches.length === 2 && touchDistanceRef.current !== null) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = dist / touchDistanceRef.current;
      const nextScale = Math.max(0.25, Math.min(2.5, +(touchStartScaleRef.current * ratio).toFixed(2)));
      setInternalCustomScale(nextScale);
      onZoomModeChange?.('custom');
      onZoomScaleChange?.(nextScale);
    }
  };

  const handleTouchEnd = () => {
    touchStartRef.current = null;
    touchDistanceRef.current = null;
    setIsDragging(false);
  };

  // Double tap to toggle fit/100% on touch
  const lastTapRef = useRef<number>(0);
  const handleDoubleTap = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 300) {
        handleToggleFitOr100();
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    }
  };

  // Ctrl + Wheel to zoom on desktop
  useEffect(() => {
    const el = deskRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.15 : -0.15;
        const next = Math.max(0.25, Math.min(2.5, +(effectiveScale + delta).toFixed(2)));
        setInternalCustomScale(next);
        onZoomModeChange?.('custom');
        onZoomScaleChange?.(next);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [deskRef, effectiveScale, onZoomModeChange, onZoomScaleChange]);

  return (
    <div className="relative w-full">
      <div
        ref={deskRef}
        onMouseDown={handleMouseDown}
        onTouchStart={(e) => {
          handleTouchStart(e);
          handleDoubleTap(e);
        }}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={cn(
          'print-desk-canvas-outer overflow-y-auto overflow-x-auto max-h-[76vh] bg-slate-200/70 dark:bg-slate-950/80 rounded-xl border border-slate-300 dark:border-slate-800 overscroll-contain touch-none print:overflow-visible print:max-h-none print:h-auto print:w-full print:max-w-none print:p-0 print:m-0 print:border-none print:bg-transparent print:block print:shadow-none print:static',
          isHandToolActive ? (isDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none') : 'cursor-default select-text',
          className
        )}
      >
        <div className="min-w-full w-max flex justify-center p-2 sm:p-8">
          <div
            ref={canvasRef}
            id="print-desk-canvas-area"
            style={{
              zoom: effectiveScale,
              width: `${baseWidth}px`,
            }}
            className="print-desk-canvas flex flex-col items-center gap-8 origin-top print:overflow-visible print:max-h-none print:h-auto print:w-full print:max-w-none print:p-0 print:m-0 print:border-none print:bg-transparent print:block print:gap-0 print:static"
          >
            {children}
          </div>
        </div>
      </div>

      {/* Floating Canvas Quick Zoom Pill */}
      {showFloatingControls && (
        <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-20 print:hidden flex items-center gap-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-2.5 py-1 rounded-full border border-slate-300 dark:border-slate-700 shadow-lg text-xs pointer-events-auto select-none">
          {/* Hand Tool Toggle Button */}
          <button
            type="button"
            onClick={() => setIsHandToolActive((prev) => !prev)}
            className={cn(
              'px-2 py-0.5 rounded-full text-[10.5px] font-semibold transition-colors cursor-pointer flex items-center gap-1',
              isHandToolActive
                ? 'bg-indigo-600 text-white font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
            title={isHandToolActive ? 'Mode Geser Bebas Aktif (Klik/Sentuh & Geser Dokumen)' : 'Aktifkan Mode Geser Bebas'}
          >
            <Hand className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Geser</span>
          </button>
          <div className="h-3 w-px bg-slate-300 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={effectiveScale <= 0.26}
            className="p-1 rounded-full text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer transition-colors"
            title="Perkecil (-)"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleFitOr100}
            className="px-1.5 py-0.5 font-bold text-[10.5px] min-w-[38px] text-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-slate-800 dark:text-slate-200 transition-colors"
            title="Klik untuk beralih mode zoom"
          >
            {Math.round(effectiveScale * 100)}%
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={effectiveScale >= 2.49}
            className="p-1 rounded-full text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer transition-colors"
            title="Perbesar (+)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <div className="h-3 w-px bg-slate-300 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={handleSetFit}
            className={cn(
              'px-2 py-0.5 rounded-full text-[10.5px] font-semibold transition-colors cursor-pointer',
              zoomMode === 'fit'
                ? 'bg-blue-600 text-white font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
            title="Pas Layar"
          >
            Pas
          </button>
          <button
            type="button"
            onClick={handleSet100}
            className={cn(
              'px-2 py-0.5 rounded-full text-[10.5px] font-semibold transition-colors cursor-pointer',
              zoomMode === 'original'
                ? 'bg-blue-600 text-white font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
            title="100% Ukuran Asli"
          >
            100%
          </button>
        </div>
      )}
    </div>
  );
};

function syncPrintPageOrientationStyle(orientation: 'portrait' | 'landscape' | null) {
  const id = 'universal-print-page-orientation';
  let styleEl = document.getElementById(id) as HTMLStyleElement | null;
  if (!orientation) {
    styleEl?.remove();
    return;
  }
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = id;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: A4 ${orientation}; margin: 0mm; } }`;
}

// ============================================================================
// 7. UNIVERSAL DOCUMENT MODAL: UniversalDocumentModal (PIONEER MODEL)
//    - Support Ceklis Logo Kanan & Kiri
//    - Support Orientasi (Portrait / Landscape)
//    - Support Cetak Massal (Batch Navigation & Batch Download)
//    - Support Pilihan Template Dokumen (Template Selection)
// ============================================================================

export interface DocumentTemplateOption {
  id: string;
  label: string;
  description?: string;
  badge?: string;
}

export interface UniversalDocumentWaProps {
  /** Mengaktifkan tombol "Kirim WA" otomatis pada Universal Document Printing Engine (default: true). */
  allowSendWa?: boolean;
  /** Opsional: generator PDF khusus jika modal tidak memakai `.print-sheet` standar atau ingin custom PDF. */
  onGenerateWaPdf?: WaCustomPdfGenerator;
  /** Opsional: nama file default PDF saat dikirim lewat WhatsApp. */
  defaultWaFilename?: string;
  /** Opsional: caption pengantar default saat dikirim lewat WhatsApp. */
  defaultWaCaption?: string;
  /** Opsional: nomor HP atau JID penerima default. */
  defaultWaRecipient?: string;
}

function resolveDefaultWaFilename(defaultWaFilename?: string, title?: React.ReactNode): string {
  if (defaultWaFilename && defaultWaFilename.trim()) {
    return sanitizePdfFileName(defaultWaFilename);
  }
  if (typeof title === 'string' && title.trim()) {
    return sanitizePdfFileName(title);
  }
  return 'Dokumen_Resmi.pdf';
}

export interface UniversalDocumentModalProps extends UniversalDocumentWaProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;

  // 1. Orientasi Support
  orientation?: 'portrait' | 'landscape';
  allowOrientationToggle?: boolean;
  onOrientationChange?: (orient: 'portrait' | 'landscape') => void;

  // 2. Logo Toggles Support
  showLogoDaerah?: boolean;
  showLogoSekolah?: boolean;
  onToggleLogoDaerah?: (show: boolean) => void;
  onToggleLogoSekolah?: (show: boolean) => void;
  allowLogoToggles?: boolean; // default: true

  // 3. Batch Printing Support (Cetak Massal)
  batchTotal?: number;
  batchCurrentIndex?: number;
  onPrevBatch?: () => void;
  onNextBatch?: () => void;
  batchSelector?: React.ReactNode;
  onDownloadBatchPdf?: () => void;
  isBatchDownloading?: boolean;
  batchDownloadButtonText?: string;

  // 4. Template Selection Support
  templateOptions?: DocumentTemplateOption[];
  selectedTemplate?: string;
  onTemplateChange?: (templateId: string) => void;
  templateLabel?: string;

  // Actions
  onPrint?: () => void;
  onDownloadPdf?: () => void;
  downloadPdfText?: string;
  printButtonText?: string;
  extraActions?: React.ReactNode;
  subHeader?: React.ReactNode;

  // Content
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | '6xl' | '7xl' | 'full';
  documentId?: string;
}

export const UniversalDocumentModal: React.FC<UniversalDocumentModalProps> = ({
  isOpen,
  onClose,
  title = 'Pratinjau Dokumen Resmi',
  subtitle,
  orientation: initialOrientation = 'portrait',
  allowOrientationToggle = false,
  onOrientationChange,
  showLogoDaerah: externalShowLogoDaerah,
  showLogoSekolah: externalShowLogoSekolah,
  onToggleLogoDaerah,
  onToggleLogoSekolah,
  allowLogoToggles = true,
  batchTotal = 0,
  batchCurrentIndex = 0,
  onPrevBatch,
  onNextBatch,
  batchSelector,
  onDownloadBatchPdf,
  isBatchDownloading = false,
  batchDownloadButtonText,
  templateOptions,
  selectedTemplate,
  onTemplateChange,
  templateLabel = 'Template:',
  onPrint,
  onDownloadPdf,
  downloadPdfText = 'Unduh PDF',
  printButtonText = 'Cetak',
  extraActions,
  subHeader,
  allowSendWa = true,
  onGenerateWaPdf,
  defaultWaFilename,
  defaultWaCaption,
  defaultWaRecipient,
  children,
  size = '5xl',
}) => {
  const [internalOrientation, setInternalOrientation] = useState<'portrait' | 'landscape'>(initialOrientation);
  const activeOrientation = onOrientationChange ? initialOrientation : internalOrientation;

  const [internalLogoDaerah, setInternalLogoDaerah] = useState<boolean>(true);
  const [internalLogoSekolah, setInternalLogoSekolah] = useState<boolean>(true);

  const activeLogoDaerah = externalShowLogoDaerah !== undefined ? externalShowLogoDaerah : internalLogoDaerah;
  const activeLogoSekolah = externalShowLogoSekolah !== undefined ? externalShowLogoSekolah : internalLogoSekolah;

  const [zoomMode, setZoomMode] = useState<'fit' | 'original' | 'custom'>('fit');
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [showMobileOptions, setShowMobileOptions] = useState<boolean>(false);
  const [isSendWaOpen, setIsSendWaOpen] = useState<boolean>(false);
  const deskRef = useRef<HTMLDivElement | null>(null);
  const resolvedWaFilename = resolveDefaultWaFilename(defaultWaFilename, title);

  const handleZoomIn = () => {
    const next =
      DOCUMENT_ZOOM_STEPS.find((s) => s > zoomScale + 0.04) ??
      Math.min(2.5, +(zoomScale + 0.25).toFixed(2));
    setZoomScale(next);
    setZoomMode('custom');
  };

  const handleZoomOut = () => {
    const reversed = [...DOCUMENT_ZOOM_STEPS].reverse();
    const prev =
      reversed.find((s) => s < zoomScale - 0.04) ??
      Math.max(0.25, +(zoomScale - 0.25).toFixed(2));
    setZoomScale(prev);
    setZoomMode('custom');
  };

  const handleSetFit = () => {
    setZoomMode('fit');
  };

  const handleSet100 = () => {
    setZoomMode('original');
    setZoomScale(1);
  };

  const handleToggleFitOr100 = () => {
    if (zoomMode === 'fit') {
      handleSet100();
    } else {
      handleSetFit();
    }
  };

  const handleToggleOrientation = () => {
    const next = activeOrientation === 'portrait' ? 'landscape' : 'portrait';
    if (onOrientationChange) {
      onOrientationChange(next);
    } else {
      setInternalOrientation(next);
    }
  };

  const handleToggleDaerah = (checked: boolean) => {
    if (onToggleLogoDaerah) onToggleLogoDaerah(checked);
    else setInternalLogoDaerah(checked);
  };

  const handleToggleSekolah = (checked: boolean) => {
    if (onToggleLogoSekolah) onToggleLogoSekolah(checked);
    else setInternalLogoSekolah(checked);
  };

  useEffect(() => {
    syncPrintPageOrientationStyle(isOpen ? activeOrientation : null);
    return () => {
      syncPrintPageOrientationStyle(null);
    };
  }, [isOpen, activeOrientation]);

  useEffect(() => {
    const handleBeforePrint = () => {
      syncPrintPageOrientationStyle(activeOrientation);
      document.body.classList.add('universal-document-printing');
      const deskCanvas = document.getElementById('print-desk-canvas-area');
      if (deskCanvas) {
        deskCanvas.style.zoom = '1';
        deskCanvas.style.transform = 'none';
        void deskCanvas.offsetHeight;
      }
    };

    const handleAfterPrint = () => {
      document.body.classList.remove('universal-document-printing');
      window.dispatchEvent(new Event('resize'));
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);

    return () => {
      document.body.classList.remove('universal-document-printing');
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [activeOrientation]);

  const handlePrint = () => {
    syncPrintPageOrientationStyle(activeOrientation);
    const deskCanvas = document.getElementById('print-desk-canvas-area');
    const prevZoom = deskCanvas ? deskCanvas.style.zoom : '';
    if (deskCanvas) {
      deskCanvas.style.zoom = '1';
      deskCanvas.style.transform = 'none';
      void deskCanvas.offsetHeight;
    }

    document.body.classList.add('universal-document-printing');

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      document.body.classList.remove('universal-document-printing');
      if (deskCanvas) {
        deskCanvas.style.zoom = prevZoom;
      }
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup, { once: true });
    fallbackTimer = setTimeout(cleanup, 60000);

    try {
      if (onPrint) onPrint();
      else window.print();
    } catch (err) {
      cleanup();
      throw err;
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size={size}>
      <div className="space-y-2 sm:space-y-3">
        {/* ========================================================================= */}
        {/* MOBILE TOOLBAR (MD:HIDDEN) - HIGH DENSITY, COMPACT & INTUITIVE            */}
        {/* ========================================================================= */}
        <div className="md:hidden space-y-1.5 pb-2 border-b border-slate-200 dark:border-slate-800 print:hidden">
          {/* Subtitle if available (Single-line truncated for mobile) */}
          {subtitle && (
            <div className="text-[10.5px] text-muted-foreground font-medium truncate px-0.5">
              {subtitle}
            </div>
          )}

          {/* Tier 1: Action Strip (Print, Download PDF, WA, Opsi) */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap sm:flex-nowrap">
            {/* Left: Quick Actions (Cetak & Unduh & WA) */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                type="button"
                size="sm"
                onClick={handlePrint}
                className="text-xs gap-1 bg-blue-600 hover:bg-blue-700 text-white h-7.5 px-2.5 font-semibold shadow-xs shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{printButtonText}</span>
              </Button>

              {onDownloadPdf && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onDownloadPdf}
                  className="text-xs gap-1 h-7.5 px-2 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadPdfText}</span>
                </Button>
              )}

              {allowSendWa && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsSendWaOpen(true)}
                  className="text-xs gap-1 h-7.5 px-2 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 shrink-0"
                  title="Kirim PDF dokumen ini melalui WhatsApp"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WA</span>
                </Button>
              )}
            </div>

            {/* Right: Opsi Collapse Button */}
            {(allowLogoToggles || allowOrientationToggle || (templateOptions && templateOptions.length > 0) || (onDownloadBatchPdf && batchTotal > 1)) && (
              <button
                type="button"
                onClick={() => setShowMobileOptions((prev) => !prev)}
                className={cn(
                  'h-7.5 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer shrink-0 ml-auto',
                  showMobileOptions
                    ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                )}
                title="Pengaturan Kop, Orientasi & Template"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Opsi</span>
                <ChevronDown className={cn('w-3 h-3 transition-transform duration-200', showMobileOptions && 'rotate-180')} />
              </button>
            )}
          </div>

          {/* Tier 2: Dedicated Zoom & Auxiliary Actions Strip */}
          <div className="flex items-center justify-between gap-1.5 pt-0.5 flex-wrap">
            {/* Zoom Controls */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs shrink-0">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomScale <= 0.26}
                className="p-1 rounded text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                title="Perkecil (-)"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={handleToggleFitOr100}
                className="px-1.5 py-0.5 font-bold text-[10.5px] min-w-[38px] text-center rounded hover:bg-white dark:hover:bg-slate-700 cursor-pointer text-slate-800 dark:text-slate-200"
                title="Klik untuk beralih mode zoom"
              >
                {Math.round(zoomScale * 100)}%
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomScale >= 2.49}
                className="p-1 rounded text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                title="Perbesar (+)"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
              <div className="h-3 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
              <button
                type="button"
                onClick={handleSetFit}
                className={cn(
                  'px-2 py-0.5 rounded text-[10.5px] font-medium transition-all flex items-center gap-0.5 cursor-pointer',
                  zoomMode === 'fit'
                    ? 'bg-white dark:bg-slate-900 text-primary shadow-xs font-bold'
                    : 'text-muted-foreground'
                )}
                title="Pas Layar"
              >
                <Smartphone className="w-3 h-3" />
                <span>Pas</span>
              </button>
              <button
                type="button"
                onClick={handleSet100}
                className={cn(
                  'px-2 py-0.5 rounded text-[10.5px] font-medium transition-all flex items-center gap-0.5 cursor-pointer',
                  zoomMode === 'original'
                    ? 'bg-white dark:bg-slate-900 text-primary shadow-xs font-bold'
                    : 'text-muted-foreground'
                )}
                title="100% Ukuran Asli"
              >
                <Maximize2 className="w-3 h-3" />
                <span>100%</span>
              </button>
            </div>

            {/* Extra Actions Container & Batch Navigation */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {batchTotal > 1 && (
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onPrevBatch}
                    disabled={batchCurrentIndex === 0}
                    className="h-6 w-6 p-0 rounded cursor-pointer disabled:opacity-30"
                    title="Data Sebelumnya"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <span className="text-[10.5px] font-bold text-slate-700 dark:text-slate-300 px-1.5 min-w-[45px] text-center">
                    {batchCurrentIndex + 1}/{batchTotal}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onNextBatch}
                    disabled={batchCurrentIndex === batchTotal - 1}
                    className="h-6 w-6 p-0 rounded cursor-pointer disabled:opacity-30"
                    title="Data Berikutnya"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
              {batchSelector && <div className="shrink-0">{batchSelector}</div>}
              {extraActions}
            </div>
          </div>

          {/* Collapsible Mobile Options Drawer */}
          {showMobileOptions && (
            <div className="p-2.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2 animate-in fade-in slide-in-from-top-1 duration-150">
              {/* Row A: Orientation & Template */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80 dark:border-slate-700/80">
                {/* Orientation Toggle */}
                {allowOrientationToggle && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500">Orientasi:</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleToggleOrientation}
                      className="text-xs gap-1 h-6.5 px-2 capitalize font-semibold"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{activeOrientation}</span>
                    </Button>
                  </div>
                )}

                {/* Template Selector */}
                {templateOptions && templateOptions.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500">{templateLabel}</span>
                    <select
                      value={selectedTemplate}
                      onChange={(e) => onTemplateChange?.(e.target.value)}
                      className="text-xs font-semibold py-0.5 px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 cursor-pointer"
                    >
                      {templateOptions?.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Row B: Opsi Kop Checkboxes */}
              {allowLogoToggles && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 text-[11px]">
                    <SlidersHorizontal className="w-3 h-3 text-primary" />
                    Opsi Kop Surat:
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={activeLogoDaerah}
                        onChange={(e) => handleToggleDaerah(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 cursor-pointer"
                      />
                      <span className="text-slate-700 dark:text-slate-300 font-medium text-[11px]">
                        Logo Pemda
                      </span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={activeLogoSekolah}
                        onChange={(e) => handleToggleSekolah(e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 cursor-pointer"
                      />
                      <span className="text-slate-700 dark:text-slate-300 font-medium text-[11px]">
                        Logo Sekolah
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* Row C: Batch PDF Download (if present) */}
              {onDownloadBatchPdf && batchTotal > 1 && (
                <div className="pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={onDownloadBatchPdf}
                    disabled={isBatchDownloading}
                    className="w-full text-xs gap-1.5 h-7.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer justify-center"
                  >
                    {isBatchDownloading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Mengunduh Massal...</span>
                      </>
                    ) : (
                      <>
                        <Users className="w-3.5 h-3.5" />
                        <span>{batchDownloadButtonText || `Unduh Seluruh Dokumen (${batchTotal} Berkas)`}</span>
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* ROW 1: PRIMARY ACTION TOOLBAR & BATCH NAVIGATOR (DESKTOP)                 */}
        {/* ========================================================================= */}
        <div className="hidden md:flex flex-row items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800 print:hidden">
          {/* Left: Subtitle & Batch Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            {batchTotal > 1 && (
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onPrevBatch}
                  disabled={batchCurrentIndex === 0}
                  className="h-7 w-7 p-0 rounded cursor-pointer disabled:opacity-30"
                  title="Data Sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 px-2 min-w-[55px] text-center">
                  {batchCurrentIndex + 1} / {batchTotal}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onNextBatch}
                  disabled={batchCurrentIndex === batchTotal - 1}
                  className="h-7 w-7 p-0 rounded cursor-pointer disabled:opacity-30"
                  title="Data Berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            )}

            {batchSelector}

            {subtitle && (
              <div className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
                {subtitle}
              </div>
            )}

            <span className="text-[11px] text-muted-foreground hidden lg:inline">
              • A4 {activeOrientation === 'landscape' ? 'Landscape (297 × 210 mm)' : 'Portrait (210 × 297 mm)'}
            </span>
          </div>

          {/* Right: Zoom Controller, Batch Download & Single Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Desktop Zoom Controller */}
            <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomScale <= 0.26}
                className="p-1 rounded text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer transition-colors"
                title="Perkecil (-)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleToggleFitOr100}
                className="px-1.5 py-0.5 font-bold text-[11px] min-w-[42px] text-center hover:bg-white dark:hover:bg-slate-700 rounded transition-colors cursor-pointer text-slate-800 dark:text-slate-200"
                title="Klik untuk beralih mode zoom"
              >
                {Math.round(zoomScale * 100)}%
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomScale >= 2.49}
                className="p-1 rounded text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer transition-colors"
                title="Perbesar (+)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <div className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
              <button
                type="button"
                onClick={handleSetFit}
                className={cn(
                  'px-2 py-1 rounded text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer',
                  zoomMode === 'fit'
                    ? 'bg-white dark:bg-slate-900 text-primary shadow-sm font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="Sesuaikan dokumen dengan lebar layar"
              >
                <Smartphone className="w-3 h-3" />
                <span>Pas Layar</span>
              </button>
              <button
                type="button"
                onClick={handleSet100}
                className={cn(
                  'px-2 py-1 rounded text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer',
                  zoomMode === 'original'
                    ? 'bg-white dark:bg-slate-900 text-primary shadow-sm font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="Lihat ukuran 100% standar A4"
              >
                <Maximize2 className="w-3 h-3" />
                <span>100% Asli</span>
              </button>
            </div>

            {/* Orientation Toggle Button */}
            {allowOrientationToggle && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleOrientation}
                className="text-xs gap-1.5 h-8 px-2.5"
                title={`Ubah orientasi ke ${activeOrientation === 'portrait' ? 'Landscape' : 'Portrait'}`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span className="capitalize">{activeOrientation}</span>
              </Button>
            )}

            {extraActions}

            {/* Batch PDF Download Button (Cetak Massal) */}
            {onDownloadBatchPdf && batchTotal > 1 && (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={onDownloadBatchPdf}
                disabled={isBatchDownloading}
                className="text-xs gap-1.5 h-8 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                title="Unduh seluruh data dalam 1 berkas PDF gabungan"
              >
                {isBatchDownloading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{batchDownloadButtonText || 'Menyusun...'}</span>
                  </>
                ) : (
                  <>
                    <Users className="w-3.5 h-3.5" />
                    <span>{batchDownloadButtonText || `Cetak Sekaligus (${batchTotal})`}</span>
                  </>
                )}
              </Button>
            )}

            {/* Single Download PDF Button */}
            {onDownloadPdf && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDownloadPdf}
                className="text-xs gap-1.5 h-8 px-2.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloadPdfText}</span>
              </Button>
            )}

            {/* Kirim ke WhatsApp Button (Universal) */}
            {allowSendWa && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsSendWaOpen(true)}
                className="text-xs gap-1.5 h-8 px-2.5 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold"
                title="Kirim file PDF dokumen ini langsung ke WhatsApp"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Kirim WA</span>
              </Button>
            )}

            {/* Direct Print Button */}
            <Button
              type="button"
              size="sm"
              onClick={handlePrint}
              className="text-xs gap-1.5 bg-blue-600 hover:bg-blue-700 text-white h-8 px-2.5 font-semibold"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printButtonText}</span>
            </Button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* ROW 2: OPSI KOP & PILIHAN TEMPLATE DOKUMEN (DESKTOP)                      */}
        {/* ========================================================================= */}
        {(allowLogoToggles || (templateOptions && templateOptions.length > 0)) && (
          <div className="hidden md:flex flex-row items-center justify-between gap-2.5 px-3 py-1.5 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs shrink-0 print:hidden">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {/* Template Selector Dropdown */}
              {templateOptions && templateOptions.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-[11.5px]">
                    <LayoutTemplate className="w-3.5 h-3.5 text-primary" />
                    {templateLabel}
                  </span>
                  <select
                    value={selectedTemplate}
                    onChange={(e) => onTemplateChange?.(e.target.value)}
                    className="text-xs font-semibold py-1 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 cursor-pointer focus:ring-2 focus:ring-primary shadow-xs"
                  >
                    {templateOptions?.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Logo Toggles */}
              {allowLogoToggles && (
                <div className={cn(
                  "flex flex-wrap items-center gap-3 sm:gap-4",
                  templateOptions && templateOptions.length > 0 && "pl-0 sm:pl-3 sm:border-l sm:border-slate-300 dark:sm:border-slate-700"
                )}>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-[11.5px]">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
                    Opsi Kop:
                  </span>

                  {/* Checkbox Logo Kiri Pemda */}
                  <label className="flex items-center gap-1.5 cursor-pointer select-none group">
                    <input
                      type="checkbox"
                      checked={activeLogoDaerah}
                      onChange={(e) => handleToggleDaerah(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                    <span className="text-slate-700 dark:text-slate-300 group-hover:text-foreground font-medium text-[11.5px]">
                      Logo Kiri (Pemda)
                    </span>
                  </label>

                  {/* Checkbox Logo Kanan Sekolah */}
                  <label className="flex items-center gap-1.5 cursor-pointer select-none group">
                    <input
                      type="checkbox"
                      checked={activeLogoSekolah}
                      onChange={(e) => handleToggleSekolah(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                    <span className="text-slate-700 dark:text-slate-300 group-hover:text-foreground font-medium text-[11.5px]">
                      Logo Kanan (Sekolah)
                    </span>
                  </label>
                </div>
              )}
            </div>

            <div className="text-[11px] text-muted-foreground flex items-center gap-2">
              {allowLogoToggles && (
                <>
                  <span className={`inline-block w-2 h-2 rounded-full ${activeLogoSekolah ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  <span>
                    Logo Kanan: <strong className={activeLogoSekolah ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}>{activeLogoSekolah ? 'Aktif' : 'Nonaktif'}</strong>
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ROW 2.5: SUBHEADER / CUSTOM CONTROLS (FIXED IN MODAL AREA)               */}
        {/* ========================================================================= */}
        {subHeader && (
          <div className="w-full shrink-0 print:hidden">
            {subHeader}
          </div>
        )}

        {/* ========================================================================= */}
        {/* ROW 3: DESK CANVAS AREA                                                  */}
        {/* ========================================================================= */}
        <PrintDeskCanvas
          deskRef={deskRef}
          orientation={activeOrientation}
          zoomMode={zoomMode}
          zoomScale={zoomScale}
          onZoomModeChange={setZoomMode}
          onZoomScaleChange={setZoomScale}
          className={subHeader ? 'max-h-[70vh]' : undefined}
        >
          {children}
        </PrintDeskCanvas>
      </div>

      {allowSendWa && (
        <SendDocumentWaModal
          isOpen={isSendWaOpen}
          onClose={() => setIsSendWaOpen(false)}
          deskRef={deskRef}
          orientation={activeOrientation}
          defaultFileName={resolvedWaFilename}
          defaultCaption={defaultWaCaption}
          defaultRecipient={defaultWaRecipient}
          onGenerateWaPdf={onGenerateWaPdf}
        />
      )}
    </Modal>
  );
};

// ============================================================================
// 8. UNIVERSAL DOCUMENT TAB: UniversalDocumentTab (PIONEER MODEL)
// ============================================================================

export interface UniversalDocumentTabProps extends UniversalDocumentWaProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  orientation?: 'portrait' | 'landscape';
  allowOrientationToggle?: boolean;
  onOrientationChange?: (orient: 'portrait' | 'landscape') => void;

  showLogoDaerah?: boolean;
  showLogoSekolah?: boolean;
  onToggleLogoDaerah?: (show: boolean) => void;
  onToggleLogoSekolah?: (show: boolean) => void;
  allowLogoToggles?: boolean;

  batchTotal?: number;
  batchCurrentIndex?: number;
  onPrevBatch?: () => void;
  onNextBatch?: () => void;
  batchSelector?: React.ReactNode;
  onDownloadBatchPdf?: () => void;
  isBatchDownloading?: boolean;
  batchDownloadButtonText?: string;

  // 4. Template Selection Support
  templateOptions?: DocumentTemplateOption[];
  selectedTemplate?: string;
  onTemplateChange?: (templateId: string) => void;
  templateLabel?: string;

  onPrint?: () => void;
  onDownloadPdf?: () => void;
  onRefresh?: () => void;
  downloadPdfText?: string;
  printButtonText?: string;
  extraActions?: React.ReactNode;
  subHeader?: React.ReactNode;

  children: React.ReactNode;
}

export const UniversalDocumentTab: React.FC<UniversalDocumentTabProps> = ({
  title = 'Pratinjau & Cetak Dokumen Resmi',
  subtitle = 'Format dokumen standar dinas terpusat, siap cetak atau ekspor ke PDF.',
  orientation: initialOrientation = 'portrait',
  allowOrientationToggle = false,
  onOrientationChange,
  showLogoDaerah: externalShowLogoDaerah,
  showLogoSekolah: externalShowLogoSekolah,
  onToggleLogoDaerah,
  onToggleLogoSekolah,
  allowLogoToggles = true,
  batchTotal = 0,
  batchCurrentIndex = 0,
  onPrevBatch,
  onNextBatch,
  batchSelector,
  onDownloadBatchPdf,
  isBatchDownloading = false,
  batchDownloadButtonText,
  templateOptions,
  selectedTemplate,
  onTemplateChange,
  templateLabel = 'Template:',
  onPrint,
  onDownloadPdf,
  onRefresh,
  downloadPdfText = 'Unduh PDF',
  printButtonText = 'Cetak Dokumen',
  extraActions,
  subHeader,
  allowSendWa = true,
  onGenerateWaPdf,
  defaultWaFilename,
  defaultWaCaption,
  defaultWaRecipient,
  children,
}) => {
  const [internalOrientation, setInternalOrientation] = useState<'portrait' | 'landscape'>(initialOrientation);
  const activeOrientation = onOrientationChange ? initialOrientation : internalOrientation;

  const [internalLogoDaerah, setInternalLogoDaerah] = useState<boolean>(true);
  const [internalLogoSekolah, setInternalLogoSekolah] = useState<boolean>(true);

  const activeLogoDaerah = externalShowLogoDaerah !== undefined ? externalShowLogoDaerah : internalLogoDaerah;
  const activeLogoSekolah = externalShowLogoSekolah !== undefined ? externalShowLogoSekolah : internalLogoSekolah;

  const [zoomMode, setZoomMode] = useState<'fit' | 'original' | 'custom'>('fit');
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [isSendWaOpen, setIsSendWaOpen] = useState<boolean>(false);
  const deskRef = useRef<HTMLDivElement | null>(null);
  const resolvedWaFilename = resolveDefaultWaFilename(defaultWaFilename, title);

  const handleZoomIn = () => {
    const next =
      DOCUMENT_ZOOM_STEPS.find((s) => s > zoomScale + 0.04) ??
      Math.min(2.5, +(zoomScale + 0.25).toFixed(2));
    setZoomScale(next);
    setZoomMode('custom');
  };

  const handleZoomOut = () => {
    const reversed = [...DOCUMENT_ZOOM_STEPS].reverse();
    const prev =
      reversed.find((s) => s < zoomScale - 0.04) ??
      Math.max(0.25, +(zoomScale - 0.25).toFixed(2));
    setZoomScale(prev);
    setZoomMode('custom');
  };

  const handleSetFit = () => {
    setZoomMode('fit');
  };

  const handleSet100 = () => {
    setZoomMode('original');
    setZoomScale(1);
  };

  const handleToggleFitOr100 = () => {
    if (zoomMode === 'fit') {
      handleSet100();
    } else {
      handleSetFit();
    }
  };

  const handleToggleOrientation = () => {
    const next = activeOrientation === 'portrait' ? 'landscape' : 'portrait';
    if (onOrientationChange) onOrientationChange(next);
    else setInternalOrientation(next);
  };

  const handleToggleDaerah = (checked: boolean) => {
    if (onToggleLogoDaerah) onToggleLogoDaerah(checked);
    else setInternalLogoDaerah(checked);
  };

  const handleToggleSekolah = (checked: boolean) => {
    if (onToggleLogoSekolah) onToggleLogoSekolah(checked);
    else setInternalLogoSekolah(checked);
  };

  useEffect(() => {
    syncPrintPageOrientationStyle(activeOrientation);
    return () => {
      syncPrintPageOrientationStyle(null);
    };
  }, [activeOrientation]);

  useEffect(() => {
    const handleBeforePrint = () => {
      syncPrintPageOrientationStyle(activeOrientation);
      document.body.classList.add('universal-document-printing');
      const deskCanvas = document.getElementById('print-desk-canvas-area');
      if (deskCanvas) {
        deskCanvas.style.zoom = '1';
        deskCanvas.style.transform = 'none';
        void deskCanvas.offsetHeight;
      }
    };

    const handleAfterPrint = () => {
      document.body.classList.remove('universal-document-printing');
      window.dispatchEvent(new Event('resize'));
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);

    return () => {
      document.body.classList.remove('universal-document-printing');
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [activeOrientation]);

  const handlePrint = () => {
    syncPrintPageOrientationStyle(activeOrientation);
    const deskCanvas = document.getElementById('print-desk-canvas-area');
    const prevZoom = deskCanvas ? deskCanvas.style.zoom : '';
    if (deskCanvas) {
      deskCanvas.style.zoom = '1';
      deskCanvas.style.transform = 'none';
      void deskCanvas.offsetHeight;
    }

    document.body.classList.add('universal-document-printing');

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      document.body.classList.remove('universal-document-printing');
      if (deskCanvas) {
        deskCanvas.style.zoom = prevZoom;
      }
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup, { once: true });
    fallbackTimer = setTimeout(cleanup, 60000);

    try {
      if (onPrint) onPrint();
      else window.print();
    } catch (err) {
      cleanup();
      throw err;
    }
  };

  return (
    <div className="space-y-3">
      {/* Top Header Card */}
      <div className="bg-card border rounded-xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary" />
            {title}
          </h3>
          {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              className="text-xs gap-1.5 h-8 px-2.5"
              title="Perbarui Data Dokumen"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Button>
          )}

          {/* Batch Selector */}
          {batchSelector}

          {/* Batch Paginator */}
          {batchTotal > 1 && (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={onPrevBatch}
                disabled={batchCurrentIndex === 0}
                className="h-7 w-7 p-0 rounded cursor-pointer disabled:opacity-30"
                title="Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 px-2 min-w-[50px] text-center">
                {batchCurrentIndex + 1} / {batchTotal}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={onNextBatch}
                disabled={batchCurrentIndex === batchTotal - 1}
                className="h-7 w-7 p-0 rounded cursor-pointer disabled:opacity-30"
                title="Berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}

          {/* Zoom Controller */}
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoomScale <= 0.26}
              className="p-1 rounded text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer transition-colors"
              title="Perkecil (-)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleFitOr100}
              className="px-1.5 py-0.5 font-bold text-[11px] min-w-[42px] text-center hover:bg-white dark:hover:bg-slate-700 rounded transition-colors cursor-pointer text-slate-800 dark:text-slate-200"
              title="Klik untuk beralih mode zoom"
            >
              {Math.round(zoomScale * 100)}%
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoomScale >= 2.49}
              className="p-1 rounded text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer transition-colors"
              title="Perbesar (+)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <div className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
            <button
              type="button"
              onClick={handleSetFit}
              className={cn(
                'px-2 py-1 rounded text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer',
                zoomMode === 'fit'
                  ? 'bg-white dark:bg-slate-900 text-primary shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Smartphone className="w-3 h-3" />
              <span>Pas Layar</span>
            </button>
            <button
              type="button"
              onClick={handleSet100}
              className={cn(
                'px-2 py-1 rounded text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer',
                zoomMode === 'original'
                  ? 'bg-white dark:bg-slate-900 text-primary shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Maximize2 className="w-3 h-3" />
              <span>100% Asli</span>
            </button>
          </div>

          {allowOrientationToggle && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleToggleOrientation}
              className="text-xs gap-1.5 h-8 px-2.5"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="capitalize">{activeOrientation}</span>
            </Button>
          )}

          {extraActions}

          {onDownloadBatchPdf && batchTotal > 1 && (
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={onDownloadBatchPdf}
              disabled={isBatchDownloading}
              className="text-xs gap-1.5 h-8 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
            >
              {isBatchDownloading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Mengunduh...</span>
                </>
              ) : (
                <>
                  <Users className="w-3.5 h-3.5" />
                  <span>{batchDownloadButtonText || `Unduh Sekelas (${batchTotal})`}</span>
                </>
              )}
            </Button>
          )}

          {onDownloadPdf && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onDownloadPdf}
              className="text-xs gap-1.5 h-8 px-2.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadPdfText}</span>
            </Button>
          )}

          {allowSendWa && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsSendWaOpen(true)}
              className="text-xs gap-1.5 h-8 px-2.5 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold"
              title="Kirim file PDF dokumen ini langsung ke WhatsApp"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Kirim WA</span>
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            onClick={handlePrint}
            className="text-xs gap-1.5 bg-blue-600 hover:bg-blue-700 text-white h-8 px-2.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{printButtonText}</span>
          </Button>
        </div>
      </div>

      {/* Row 2: Opsi Kop & Pilihan Template Dokumen */}
      {(allowLogoToggles || (templateOptions && templateOptions.length > 0)) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {/* Template Selector Dropdown */}
            {templateOptions && templateOptions.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-[11.5px]">
                  <LayoutTemplate className="w-3.5 h-3.5 text-primary" />
                  {templateLabel}
                </span>
                <select
                  value={selectedTemplate}
                  onChange={(e) => onTemplateChange?.(e.target.value)}
                  className="text-xs font-semibold py-1 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 cursor-pointer focus:ring-2 focus:ring-primary shadow-xs"
                >
                  {templateOptions?.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Logo Toggles */}
            {allowLogoToggles && (
              <div className={cn(
                "flex flex-wrap items-center gap-3 sm:gap-4",
                templateOptions && templateOptions.length > 0 && "pl-0 sm:pl-3 sm:border-l sm:border-slate-300 dark:sm:border-slate-700"
              )}>
                <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-[11.5px]">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
                  Opsi Kop:
                </span>

                <label className="flex items-center gap-1.5 cursor-pointer select-none group">
                  <input
                    type="checkbox"
                    checked={activeLogoDaerah}
                    onChange={(e) => handleToggleDaerah(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                  <span className="text-slate-700 dark:text-slate-300 group-hover:text-foreground font-medium text-[11.5px]">
                    Logo Kiri (Pemda)
                  </span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none group">
                  <input
                    type="checkbox"
                    checked={activeLogoSekolah}
                    onChange={(e) => handleToggleSekolah(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                  <span className="text-slate-700 dark:text-slate-300 group-hover:text-foreground font-medium text-[11.5px]">
                    Logo Kanan (Sekolah)
                  </span>
                </label>
              </div>
            )}
          </div>

          <div className="text-[11px] text-muted-foreground flex items-center gap-2">
            {allowLogoToggles && (
              <>
                <span className={`inline-block w-2 h-2 rounded-full ${activeLogoSekolah ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                <span>
                  Logo Kanan: <strong className={activeLogoSekolah ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}>{activeLogoSekolah ? 'Aktif' : 'Nonaktif'}</strong>
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Sub Header */}
      {subHeader && (
        <div className="w-full shrink-0 print:hidden">
          {subHeader}
        </div>
      )}

      {/* Desk Canvas Area */}
      <PrintDeskCanvas
        deskRef={deskRef}
        orientation={activeOrientation}
        zoomMode={zoomMode}
        zoomScale={zoomScale}
        onZoomModeChange={setZoomMode}
        onZoomScaleChange={setZoomScale}
        className={subHeader ? 'max-h-[70vh]' : undefined}
      >
        {children}
      </PrintDeskCanvas>

      {allowSendWa && (
        <SendDocumentWaModal
          isOpen={isSendWaOpen}
          onClose={() => setIsSendWaOpen(false)}
          deskRef={deskRef}
          orientation={activeOrientation}
          defaultFileName={resolvedWaFilename}
          defaultCaption={defaultWaCaption}
          defaultRecipient={defaultWaRecipient}
          onGenerateWaPdf={onGenerateWaPdf}
        />
      )}
    </div>
  );
};

// Backward-compatible alias
export const PrintDocumentCanvas = PrintDocumentSheet;
export const UniversalPrintModal = UniversalDocumentModal;
export const UniversalPrintTab = UniversalDocumentTab;

export {
  SendDocumentWaModal,
  SendDocumentWaButton,
  type SendDocumentWaModalProps,
  type SendDocumentWaButtonProps,
  type WaCustomPdfGenerator,
} from './SendDocumentWaModal';

export {
  UniversalDocumentSignatures,
  type UniversalDocumentSignaturesProps,
  type DocumentSignatureLayout,
} from './UniversalDocumentSignatures';

export {
  UniversalStudentIdentity,
  type UniversalStudentIdentityProps,
  type StudentIdentityVariant,
} from '@/components/common/UniversalStudentIdentity';

export {
  UniversalTeacherIdentity,
  type UniversalTeacherIdentityProps,
  type TeacherIdentityVariant,
} from '@/components/common/UniversalTeacherIdentity';

export {
  useStudentIdentity,
  useTeacherIdentity,
} from '@/hooks/useAcademicIdentity';

export {
  normalizeStudentIdentity,
  normalizeTeacherIdentity,
  formatTtl,
  formatTanggalIndonesia,
  cleanNip,
  formatNip,
  formatInitials,
  type StudentIdentity,
  type TeacherIdentity,
} from '@/utils/academic/academicIdentityNormalizer';

export default PrintHeader;
