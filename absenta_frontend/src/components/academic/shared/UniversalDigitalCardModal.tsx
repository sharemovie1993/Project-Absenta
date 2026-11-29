import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QrCode, X, RotateCw } from 'lucide-react';
import { studentCardConfigApi } from '@/api/academic/student-card-config.api';
import { DEFAULT_CONFIG } from '@/components/academic/student-card/constants';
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
  const systemConfig = useAuthStore((s) => s.systemConfig);
  const user = useAuthStore((s) => s.user);

  const { data: configRes } = useQuery({
    queryKey: ['student-card-config'],
    queryFn: () => studentCardConfigApi.getConfig().catch(() => null),
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const activeConfig: StudentCardConfig = useMemo(() => {
    const raw = (configRes as any)?.data || configRes;
    const base: StudentCardConfig = raw && typeof raw === 'object' ? { ...DEFAULT_CONFIG, ...raw } : { ...DEFAULT_CONFIG };
    if (roleType === 'GURU') {
      return {
        ...base,
        card_title:
          base.card_title && base.card_title !== 'KARTU PELAJAR'
            ? base.card_title
            : 'KARTU PEGAWAI',
      };
    }
    return base;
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
        foto: p.foto || p.foto_url || p.profile_photo_url || null,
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

  if (!isOpen) return null;

  const resolvedSekolahName =
    sekolahName ||
    (systemConfig as any)?.nama_sekolah ||
    (user as any)?.tenant?.nama_sekolah ||
    (systemConfig as any)?.app_name ||
    'Sekolah Absenta';

  const resolvedLogo =
    sekolahLogoUrl ||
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
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-4 sm:p-6 space-y-4 shadow-2xl my-auto"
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

        {/* Preview Kartu Resmi Sekolah (Responsive Scale di HP agar tidak terpotong) */}
        <div className="flex items-center justify-center py-2 overflow-hidden">
          <div className="pointer-events-none select-none transform scale-[0.72] xs:scale-[0.85] sm:scale-100 origin-center transition-transform">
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

        <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 font-medium">
          Tunjukkan QR Code pada kartu ini ke scanner gerbang, perpustakaan, atau pos ujian CBT.
        </p>
      </div>
    </div>
  );
};

export default UniversalDigitalCardModal;
