import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QrCode, X, RotateCw, Download, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { studentCardConfigApi } from '@/api/academic/student-card-config.api';
import { sekolahApi } from '@/api/academic/sekolah.api';
import { DEFAULT_CONFIG, DEFAULT_GURU_CONFIG, EDITOR_SCALE, MM_TO_PX } from '@/components/academic/student-card/constants';
import { PreviewCard } from '@/components/academic/student-card/PreviewCard';
import { CardBackPreview } from '@/components/academic/student-card/CardBackPreview';
import type { StudentCardConfig } from '@/components/academic/student-card/types';
import { useAuthStore } from '@/store/authStore';

export interface UniversalDigitalCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  roleType: 'SISWA' | 'GURU';
  profile: any;
  sekolahName?: string;
  sekolahLogoUrl?: string | null;
}

/**
 * Universal Role-Ready View: Kartu Pelajar & Kartu Pegawai Digital (QR Card)
 * Dapat dipanggil langsung oleh Siswa, Guru, Staf TU, maupun Admin dari biodata/profil mana saja.
 */
export const UniversalDigitalCardModal: React.FC<UniversalDigitalCardModalProps> = ({
  isOpen,
  onClose,
  roleType,
  profile,
  sekolahName,
  sekolahLogoUrl,
}) => {
  const [cardSide, setCardSide] = useState<'front' | 'back'>('front');
  const [fitScale, setFitScale] = useState(1);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const cardStageRef = useRef<HTMLDivElement>(null);
  const cardCaptureRef = useRef<HTMLDivElement>(null);
  const systemConfig = useAuthStore((s) => s.systemConfig);
  const user = useAuthStore((s) => s.user);

  const { data: configRes } = useQuery({
    queryKey: ['student-card-config'],
    queryFn: () => studentCardConfigApi.getConfig().catch(() => null),
    enabled: isOpen,
    staleTime: 0,
    retry: false,
  });

  const { data: sekolahRes } = useQuery({
    queryKey: ['sekolah-profile'],
    queryFn: () => sekolahApi.getProfile().catch(() => null),
    enabled: isOpen && (!sekolahName || !sekolahLogoUrl),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const activeConfig: StudentCardConfig = useMemo(() => {
    const raw = (configRes as any)?.data || configRes;
    if (!raw || typeof raw !== 'object') {
      return roleType === 'GURU' ? { ...DEFAULT_GURU_CONFIG } : { ...DEFAULT_CONFIG };
    }

    let parsedPresets: Record<string, any> = {};
    if (raw.layout_presets) {
      try {
        parsedPresets = typeof raw.layout_presets === 'string'
          ? JSON.parse(raw.layout_presets)
          : raw.layout_presets;
      } catch (e) {
        console.error('Error parsing layout_presets:', e);
      }
    }

    if (roleType === 'GURU') {
      const savedGuruConfig = parsedPresets?.guru_active_config;
      const merged: StudentCardConfig = savedGuruConfig
        ? { ...DEFAULT_GURU_CONFIG, ...raw, ...savedGuruConfig }
        : {
            ...DEFAULT_GURU_CONFIG,
            school_name: raw.school_name || DEFAULT_GURU_CONFIG.school_name || '',
            school_address: raw.school_address || DEFAULT_GURU_CONFIG.school_address || '',
            logo_url: raw.logo_url || DEFAULT_GURU_CONFIG.logo_url || '',
            header_text: raw.header_text || DEFAULT_GURU_CONFIG.header_text || '',
            subheader_text: raw.subheader_text || DEFAULT_GURU_CONFIG.subheader_text || '',
            layout_presets: raw.layout_presets,
          };
      return {
        ...merged,
        card_title:
          merged.card_title && merged.card_title !== 'KARTU PELAJAR'
            ? merged.card_title
            : 'KARTU PEGAWAI',
      };
    }

    const savedSiswaConfig = parsedPresets?.siswa_active_config;
    return savedSiswaConfig
      ? { ...DEFAULT_CONFIG, ...raw, ...savedSiswaConfig }
      : { ...DEFAULT_CONFIG, ...raw };
  }, [configRes, roleType]);

  const normalizedPerson = useMemo(() => {
    const p = profile || {};
    if (roleType === 'GURU') {
      const nama = p.nama_guru || p.nama || p.full_name || p.name || 'Pendidik / Staf';
      const nip = p.nip || p.nuptk || p.nik || p.username || '-';
      const jabatan = p.jabatan || (p.jenis_ptk === 'TENAGA_KEPENDIDIKAN' ? 'Tenaga Kependidikan' : 'Guru / Pendidik');
      return {
        ...p,
        id: p.id || user?.id,
        nama,
        nama_siswa: nama,
        nip,
        nisn: nip,
        nis: nip,
        foto: p.foto || p.foto_url || p.profile_photo_url || p.photo_url || p.avatar_url || p.avatar || p.user?.profile_photo_url || p.user?.foto || null,
        kelas: { nama_kelas: jabatan, nama: jabatan },
        isGuruCard: true,
      };
    }

    const nama = p.nama_siswa || p.nama || p.full_name || p.name || 'Peserta Didik';
    const kelasNama =
      p.Kelas?.nama_kelas ||
      p.kelas?.nama_kelas ||
      p.kelas?.nama ||
      (typeof p.kelas === 'string' ? p.kelas : '') ||
      '-';
    return {
      ...p,
      id: p.id || user?.id,
      nama,
      nama_siswa: nama,
      nisn: p.nisn || p.nis || '-',
      nis: p.nis || p.nisn || '-',
      foto: p.foto || p.foto_url || p.profile_photo_url || null,
      kelas: { nama_kelas: kelasNama, nama: kelasNama },
      isGuruCard: false,
    };
  }, [profile, roleType, user?.id]);

  const isVertical = activeConfig.template === 'vertical';
  const cWidthMm = activeConfig.card_width || 85.6;
  const cHeightMm = activeConfig.card_height || 54;
  const cardWidthPx = Math.round((isVertical ? cHeightMm : cWidthMm) * MM_TO_PX * EDITOR_SCALE);
  const cardHeightPx = Math.round((isVertical ? cWidthMm : cHeightMm) * MM_TO_PX * EDITOR_SCALE);

  useEffect(() => {
    if (!isOpen) return;
    const el = cardStageRef.current;
    if (!el) return;

    const recalc = () => {
      const avail = el.clientWidth;
      if (avail > 0 && cardWidthPx > 0) {
        setFitScale(Math.min(1, Math.max(0.45, (avail - 4) / cardWidthPx)));
      }
    };

    recalc();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(recalc) : null;
    ro?.observe(el);
    window.addEventListener('resize', recalc);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', recalc);
    };
  }, [isOpen, cardWidthPx]);

  const handleDownloadPdf = useCallback(async () => {
    const captureEl = cardCaptureRef.current;
    if (!captureEl || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    const toastId = toast.loading('Menyiapkan PDF kartu...');
    try {
      const html2canvas = (await import('html2canvas-pro')).default;
      const { jsPDF } = await import('jspdf');

      const canvas = await html2canvas(captureEl, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        onclone: (clonedDoc) => {
          const clonedCapture = clonedDoc.getElementById('universal-digital-card-capture');
          if (clonedCapture) {
            clonedCapture.style.transform = 'none';
          }
        },
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      const cardW = isVertical ? cHeightMm : cWidthMm;
      const cardH = isVertical ? cWidthMm : cHeightMm;
      const pdf = new jsPDF({
        orientation: cardW >= cardH ? 'landscape' : 'portrait',
        unit: 'mm',
        format: [cardW, cardH],
        compress: true,
      });

      pdf.addImage(imgData, 'JPEG', 0, 0, cardW, cardH, undefined, 'FAST');

      const safeName = String(normalizedPerson.nama || 'kartu')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 40);
      const sideLabel = cardSide === 'front' ? 'Depan' : 'Belakang';
      const prefix = roleType === 'GURU' ? 'Kartu_Pegawai' : 'Kartu_Pelajar';
      pdf.save(`${prefix}_${safeName}_${sideLabel}.pdf`);
      toast.success('Kartu PDF berhasil diunduh', { id: toastId });
    } catch (err) {
      console.error('Gagal mengekspor PDF kartu:', err);
      toast.error('Gagal mengekspor PDF kartu', { id: toastId });
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [isDownloadingPdf, isVertical, cHeightMm, cWidthMm, normalizedPerson.nama, cardSide, roleType]);

  if (!isOpen) return null;

  const sekolahData = (sekolahRes as any)?.data || sekolahRes || {};

  const resolvedSekolahName =
    sekolahName ||
    sekolahData?.nama ||
    (systemConfig as any)?.nama_sekolah ||
    (user as any)?.tenant?.nama_sekolah ||
    (systemConfig as any)?.app_name ||
    'Sekolah Absenta';

  const resolvedLogo =
    sekolahLogoUrl ||
    sekolahData?.logo_url ||
    (systemConfig as any)?.logo_url ||
    (user as any)?.tenant?.logo_url ||
    undefined;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
      style={{
        paddingTop: 'max(var(--mobile-top-gap, 0px), env(safe-area-inset-top, 0px), 12px)',
        paddingBottom: 'max(var(--mobile-bottom-gap, 0px), env(safe-area-inset-bottom, 0px), 12px)',
      }}
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-2xl w-full p-4 sm:p-6 space-y-4 shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200/70 dark:border-emerald-800">
              <QrCode size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                {roleType === 'GURU' ? 'Kartu Pegawai & QR Digital' : 'Kartu Pelajar & QR Digital'}
              </h3>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {resolvedSekolahName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
            >
              {isDownloadingPdf ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              <span className="hidden sm:inline">Unduh PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setCardSide((prev) => (prev === 'front' ? 'back' : 'front'))}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCw size={13} />
              <span>{cardSide === 'front' ? 'Sisi Belakang' : 'Sisi Depan'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Tutup Kartu"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Preview Kartu Resmi Sekolah (Dynamic Fit-to-Width agar utuh 100% di HP maupun Desktop) */}
        <div ref={cardStageRef} className="w-full flex items-center justify-center py-2 overflow-hidden">
          <div
            style={{
              width: `${Math.round(cardWidthPx * fitScale)}px`,
              height: `${Math.round(cardHeightPx * fitScale)}px`,
            }}
            className="relative flex items-start justify-center overflow-hidden rounded-xl"
          >
            <div
              id="universal-digital-card-capture"
              ref={cardCaptureRef}
              style={{
                width: `${cardWidthPx}px`,
                height: `${cardHeightPx}px`,
                transform: `scale(${fitScale})`,
                transformOrigin: 'top left',
              }}
              className="pointer-events-none select-none shrink-0"
            >
              {cardSide === 'front' ? (
                <PreviewCard
                  student={normalizedPerson}
                  config={activeConfig}
                  sekolah={{ logo_url: resolvedLogo }}
                  onDragEnd={() => {}}
                />
              ) : (
                <CardBackPreview config={activeConfig} />
              )}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 font-medium">
          Tunjukkan QR Code pada kartu ini ke scanner gerbang, perpustakaan, atau pos ujian CBT.
        </p>
      </div>
    </div>
  );
};

export default UniversalDigitalCardModal;
