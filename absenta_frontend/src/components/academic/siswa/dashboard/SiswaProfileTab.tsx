import React, { useState, useRef, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  User, Camera, Upload, Loader2, Check, Edit3, Key, MapPin, Heart, Users, QrCode, Eye, EyeOff,
  Crown, FileText, ShieldCheck, Sparkles, Award, ShoppingCart, Compass, Briefcase, CheckCircle2
} from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { SelfMemberDocsSection } from '@/components/documents/SelfMemberDocsSection';
import { formatAlamatLengkap } from '@/lib/alamat.util';
import { uploadSiswaDocument, getMemberDocPreviewUrl } from '@/api/memberDocs.api';
import type { SectionEditType } from '../SiswaOnboardingModal';
import { TwoFactorSetupCard } from '@/components/account/TwoFactorSetupCard';

export interface SiswaProfileTabProps {
  siswaProfile: any;
  user: any;
  studentPhotoUrl: string | null;
  studentInitials: string;
  currentClassName: string;
  currentJurusan: string;
  currentNisn: string;
  currentNik: string;
  currentOrtu: string;
  qrCodeDataUrl: string;
  renderValueOrUnconnectedBadge: (val: any) => React.ReactNode;
  handleOpenEditSection: (section: SectionEditType) => void;
  setShowDigitalCardModal: (show: boolean) => void;
  handlePasswordSubmit: (e: React.FormEvent) => void;
  oldPassword: string;
  setOldPassword: (val: string) => void;
  newPassword: string;
  setNewPassword: (val: string) => void;
  confirmPassword?: string;
  setConfirmPassword?: (val: string) => void;
  passwordSubmitting: boolean;
}

export const SiswaProfileTab: React.FC<SiswaProfileTabProps> = ({
  siswaProfile,
  user,
  studentPhotoUrl,
  studentInitials,
  currentClassName,
  currentJurusan,
  currentNisn,
  currentNik,
  currentOrtu,
  qrCodeDataUrl,
  renderValueOrUnconnectedBadge,
  handleOpenEditSection,
  setShowDigitalCardModal,
  handlePasswordSubmit,
  oldPassword,
  setOldPassword,
  newPassword,
  setNewPassword,
  confirmPassword = '',
  setConfirmPassword = () => {},
  passwordSubmitting,
}) => {
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [localPhotoPreview, setLocalPhotoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const effectivePhotoUrl = localPhotoPreview || studentPhotoUrl;

  const handleGalleryUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const siswaId = siswaProfile?.id;
    if (!siswaId) {
      toast.error('Data profil siswa belum termuat. Silakan muat ulang halaman.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar (JPG, PNG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ukuran file maksimum adalah 5 MB.');
      return;
    }

    const blobUrl = URL.createObjectURL(file);
    setLocalPhotoPreview(blobUrl);
    setIsUploadingPhoto(true);
    const tid = toast.loading('Mengunggah foto profil siswa...');
    try {
      const res = await uploadSiswaDocument({
        siswaId,
        file,
        judul: `Foto Profil - ${siswaProfile?.nama_siswa || siswaProfile?.nama || 'Siswa'}`,
        kategori: 'FOTO',
      });
      if (res.success && res.data?.id) {
        const servedUrl = getMemberDocPreviewUrl('SISWA', siswaId, res.data.id);
        setLocalPhotoPreview(servedUrl);
        toast.success('Foto profil berhasil diperbarui!', { id: tid });
        queryClient.invalidateQueries({ queryKey: ['siswa-me'] });
        queryClient.invalidateQueries({ queryKey: ['siswa-profile-me'] });
        queryClient.invalidateQueries({ queryKey: ['siswa-docs', siswaId] });
        queryClient.invalidateQueries({ queryKey: ['siswa'] });
      } else {
        setLocalPhotoPreview(null);
        toast.error(res.message || 'Gagal mengunggah foto profil.', { id: tid });
      }
    } catch (err: any) {
      setLocalPhotoPreview(null);
      const msg = err?.response?.data?.message || err?.message || 'Koneksi terputus.';
      toast.error(`Gagal mengunggah foto: ${msg}`, { id: tid });
    } finally {
      setIsUploadingPhoto(false);
      URL.revokeObjectURL(blobUrl);
    }
  }, [siswaProfile?.id, siswaProfile?.nama_siswa, siswaProfile?.nama, queryClient]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Hidden Gallery Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleGalleryUpload}
      />

      {/* Top Row: Student Identity Summary Box & Account Settings Form Box */}
      <div className="grid grid-cols-12 gap-5 sm:gap-6">
        
        {/* Left Box: Student Identity Summary (col-span-12 lg:col-span-4) */}
        <div className="col-span-12 lg:col-span-4 p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm text-center flex flex-col items-center justify-between space-y-4">
          <div className="space-y-3 w-full flex flex-col items-center">
            {/* Photo Avatar */}
            <div
              className="relative group cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
              title="Klik untuk pilih foto dari galeri"
            >
              {isUploadingPhoto ? (
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500/40 flex items-center justify-center shadow-md">
                  <Loader2 size={24} className="text-emerald-600 animate-spin" />
                </div>
              ) : effectivePhotoUrl ? (
                <img
                  src={effectivePhotoUrl}
                  alt={siswaProfile?.nama || 'Foto Siswa'}
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                    const el = document.getElementById('student-avatar-initial-box-tab');
                    if (el) el.style.display = 'flex';
                  }}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-emerald-500/40 shadow-md group-hover:scale-105 transition-transform"
                />
              ) : null}
              <div
                id="student-avatar-initial-box-tab"
                style={{ display: (!isUploadingPhoto && !effectivePhotoUrl) ? 'flex' : 'none' }}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-2 border-emerald-500/40 items-center justify-center font-black text-2xl shadow-md group-hover:scale-105 transition-transform"
              >
                {studentInitials}
              </div>
              <span className="absolute -bottom-1 -right-1 w-7 h-7 bg-emerald-600 hover:bg-emerald-700 border-2 border-white dark:border-slate-900 rounded-full flex items-center justify-center text-white shadow-md transition-all group-hover:scale-110 cursor-pointer">
                <Camera size={13} />
              </span>
            </div>

            {/* Tombol Eksplisit Kamera & Galeri */}
            <div className="flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => handleOpenEditSection('pribadi')}
                disabled={isUploadingPhoto}
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-emerald-200/70 dark:border-emerald-800/50 disabled:opacity-50"
                title="Ambil foto menggunakan kamera"
              >
                <Camera size={12} />
                <span>Kamera</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingPhoto}
                className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-blue-200/70 dark:border-blue-800/50 disabled:opacity-50"
                title="Unggah foto langsung dari galeri perangkat"
              >
                <Upload size={12} />
                <span>Galeri</span>
              </button>
            </div>

            {/* Name & Active Status Badge */}
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                {siswaProfile?.nama || (user as any)?.nama_siswa || user?.full_name || user?.name || '-'}
              </h3>
              <span className="px-3 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 inline-block mt-1">
                Siswa Aktif — Kelas {currentClassName}
              </span>
            </div>

            {/* Summary Details Table */}
            <div className="w-full space-y-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800/80 text-left">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">NIS</span>
                <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.nis)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">NISN</span>
                <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(currentNisn)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">NIK</span>
                <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(currentNik)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">No. KK</span>
                <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.no_kk)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">Jurusan</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[160px] text-right">{renderValueOrUnconnectedBadge(currentJurusan)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">Orang Tua / Wali</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[160px] text-right">{renderValueOrUnconnectedBadge(currentOrtu)}</span>
              </div>
            </div>
          </div>

          {/* Bottom Action Button */}
          <Button
            type="button"
            onClick={() => setShowDigitalCardModal(true)}
            className="w-full h-10 rounded-2xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white border-none flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 cursor-pointer"
          >
            <QrCode size={16} />
            <span>Lihat QR Card Digital</span>
          </Button>
        </div>

        {/* Right Box: Account Settings & Change Password Form (col-span-12 lg:col-span-8) */}
        <div className="col-span-12 lg:col-span-8 p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="pb-2 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-2">
                <Edit3 size={18} className="text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  Pengaturan Akun &amp; Ganti Password
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Perbarui data diri siswa atau ganti kata sandi portal
              </p>
            </div>

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <Label htmlFor="noHpSiswa">
                    Nomor Telepon WhatsApp Siswa
                  </Label>
                  <Input
                    id="noHpSiswa"
                    type="text"
                    readOnly
                    value={siswaProfile?.no_hp || user?.phone || '-'}
                    className="font-mono text-xs font-bold"
                  />
                </div>
                <div>
                  <Label htmlFor="emailSiswa">
                    Email Pembelajaran
                  </Label>
                  <Input
                    id="emailSiswa"
                    type="email"
                    readOnly
                    value={user?.email || siswaProfile?.email || '-'}
                    className="font-mono text-xs font-bold"
                  />
                </div>
              </div>

              <div className="pt-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-2">
                  <Key size={14} className="text-amber-500" />
                  <span>Ganti Kata Sandi</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <Label htmlFor="oldPassword">
                      Password Lama
                    </Label>
                    <div className="relative">
                      <Input
                        id="oldPassword"
                        type={showOldPassword ? "text" : "password"}
                        value={oldPassword}
                        onChange={(e) => setOldPassword(e.target.value)}
                        placeholder="••••••••"
                        className="pr-10 font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOldPassword(!showOldPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={showOldPassword ? "Sembunyikan password" : "Tampilkan password"}
                      >
                        {showOldPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="newPassword">
                      Password Baru
                    </Label>
                    <div className="relative">
                      <Input
                        id="newPassword"
                        type={showNewPassword ? "text" : "password"}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="pr-10 font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={showNewPassword ? "Sembunyikan password" : "Tampilkan password"}
                      >
                        {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="confirmPassword">
                      Konfirmasi Password Baru
                    </Label>
                    <div className="relative">
                      <Input
                        id="confirmPassword"
                        type={showConfirmPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="pr-10 font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={showConfirmPassword ? "Sembunyikan password" : "Tampilkan password"}
                      >
                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={passwordSubmitting}
                  className="h-10 px-6 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white border-none shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  {passwordSubmitting ? 'Simpan...' : 'Simpan Perubahan'}
                </Button>
              </div>
            </form>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <TwoFactorSetupCard />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Section 1: Data Pribadi */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <User size={18} />
              </div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                DATA PRIBADI
              </h3>
            </div>
            <button onClick={() => handleOpenEditSection('pribadi')} className="p-1.5 rounded-xl text-slate-400 hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer" title="Edit Data Pribadi">
              <Edit3 size={16} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 text-xs">
            <div>
              <span className="text-slate-400 block font-medium">Jenis Kelamin</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {renderValueOrUnconnectedBadge(siswaProfile?.jenis_kelamin ? (siswaProfile.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan') : null)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Agama</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.agama)}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Tempat Lahir</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.tempat_lahir)}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Tanggal Lahir</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {renderValueOrUnconnectedBadge(
                  siswaProfile?.tanggal_lahir
                    ? new Date(siswaProfile.tanggal_lahir).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
                    : null
                )}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Tinggi Badan</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                {renderValueOrUnconnectedBadge(siswaProfile?.tinggi_badan ? `${siswaProfile.tinggi_badan} cm` : null)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Berat Badan</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                {renderValueOrUnconnectedBadge(siswaProfile?.berat_badan ? `${siswaProfile.berat_badan} kg` : null)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Email</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">{renderValueOrUnconnectedBadge(siswaProfile?.email || user?.email)}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Hobi</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.hobi)}</span>
            </div>
            <div className="col-span-2">
              <span className="text-slate-400 block font-medium">Cita-cita</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.cita_cita)}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">No. Kartu Keluarga (KK)</span>
              <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.no_kk)}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Anak Ke-</span>
              <span className="font-bold font-mono text-slate-800 dark:text-slate-200">
                {renderValueOrUnconnectedBadge(siswaProfile?.anak_ke ? `Ke-${siswaProfile.anak_ke}` : null)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Sekolah Asal (SMP/MTs)</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.sekolah_asal)}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">No. Ijazah SMP/MTs</span>
              <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.no_ijazah_smp)}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Kebutuhan Khusus</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{siswaProfile?.kebutuhan_khusus || 'Tidak Ada'}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Kesejahteraan (KPS / KIP)</span>
              <div className="flex flex-wrap gap-1 mt-0.5">
                {siswaProfile?.penerima_kps ? (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
                    KPS/PKH
                  </span>
                ) : null}
                {siswaProfile?.penerima_kip ? (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 font-mono">
                    KIP{siswaProfile?.no_kip ? `: ${siswaProfile.no_kip}` : ''}
                  </span>
                ) : null}
                {!siswaProfile?.penerima_kps && !siswaProfile?.penerima_kip && (
                  <span className="text-slate-500 font-medium">-</span>
                )}
              </div>
            </div>
            {siswaProfile?.catatan && (
              <div className="col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <span className="text-slate-400 block font-medium">Catatan Khusus</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">{siswaProfile.catatan}</span>
              </div>
            )}
          </div>
        </div>

        {/* Section 2: Tugas Tambahan & Organisasi Sekolah (Standar Seperti Profil Guru) */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <Crown size={18} />
              </div>
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  TUGAS TAMBAHAN &amp; JABATAN SEKOLAH
                </h3>
                <p className="text-[10px] text-slate-400">
                  Amanah kepengurusan kelas &amp; peranan resmi di ekosistem sekolah
                </p>
              </div>
            </div>
            <button onClick={() => handleOpenEditSection('ekskul')} className="p-1.5 rounded-xl text-slate-400 hover:text-indigo-500 hover:bg-indigo-500/10 transition-colors cursor-pointer" title="Edit Organisasi &amp; Ekskul">
              <Edit3 size={16} />
            </button>
          </div>

          {/* Kartu Tugas Tambahan Struktural (KM / Sekretaris / Petugas Kelas) */}
          <div className="space-y-2.5">
            <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              Jabatan Fungsional Kelas Aktif
            </span>
            {(() => {
              const assignments: any[] = (siswaProfile as any)?.assignments || (user as any)?.assignments || [];
              if (assignments.length > 0) {
                return (
                  <div className="space-y-2">
                    {assignments.map((assign: any) => {
                      const isKm = assign.is_leader || (assign.custom_title || '').toLowerCase().includes('km');
                      return (
                        <div
                          key={assign.id}
                          className="p-3 rounded-xl bg-gradient-to-r from-violet-500/10 via-indigo-500/5 to-transparent border border-violet-200/80 dark:border-violet-800/60 flex items-start justify-between gap-3 shadow-2xs"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs font-black">
                              {isKm ? <Crown size={14} /> : <FileText size={14} />}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">
                                  {assign.custom_title || assign.position_name || 'Petugas Kelas'}
                                </h4>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                                  <ShieldCheck size={10} className="text-emerald-500" />
                                  <span>Penetapan Wali Kelas</span>
                                </span>
                              </div>
                              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                Rombel: <span className="font-bold text-slate-800 dark:text-slate-200">{assign.kelas_nama || currentClassName}</span> â€¢ TP: <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{assign.tahun_pelajaran || '2025/2026'}</span>
                              </p>
                              <p className="text-[10px] text-violet-700 dark:text-violet-300 font-medium">
                                Wewenang: Akses resmi pengisian presensi harian &amp; jurnal KBM rombel.
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              if ((siswaProfile as any)?.is_km || (siswaProfile as any)?.is_sekretaris || (siswaProfile as any)?.is_petugas_kelas) {
                const title = (siswaProfile as any)?.petugas_title || ((siswaProfile as any)?.is_km ? 'Ketua Murid (KM)' : 'Sekretaris Kelas');
                return (
                  <div className="p-3 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800/60 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                      <Crown size={14} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">{title}</h4>
                      <p className="text-[10px] text-slate-500">Kelas {currentClassName} â€¢ Petugas Absensi Resmi</p>
                    </div>
                  </div>
                );
              }

              return (
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                  Belum ada jabatan struktural kelas yang ditetapkan oleh Wali Kelas untuk Tahun Pelajaran aktif.
                </div>
              );
            })()}
          </div>

          {/* Rincian Organisasi & Ekstrakurikuler */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              Keanggotaan Organisasi &amp; Ekskul
            </span>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60">
                <span className="text-slate-400 block font-medium text-[10.5px]">Pengurus OSIS</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {renderValueOrUnconnectedBadge(siswaProfile?.is_osis ? 'Pengurus Aktif' : 'Bukan Pengurus')}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60">
                <span className="text-slate-400 block font-medium text-[10.5px]">Anggota MPK</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {renderValueOrUnconnectedBadge(siswaProfile?.is_mpk ? 'Anggota Aktif' : 'Bukan Anggota')}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60">
                <span className="text-slate-400 block font-medium text-[10.5px]">Koperasi Siswa</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {renderValueOrUnconnectedBadge((siswaProfile as any)?.is_anggota_koperasi ? 'Anggota Terdaftar' : 'Belum Terdaftar')}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60">
                <span className="text-slate-400 block font-medium text-[10.5px]">Ekstrakurikuler</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                  {renderValueOrUnconnectedBadge(
                    Array.isArray((siswaProfile as any)?.ekskuls) && (siswaProfile as any).ekskuls.length > 0
                      ? (siswaProfile as any).ekskuls.join(', ')
                      : siswaProfile?.ekskul_1 || siswaProfile?.ekskul_2 || '-'
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 3: Kontak & Alamat */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <MapPin size={18} />
              </div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                KONTAK & ALAMAT
              </h3>
            </div>
            <button onClick={() => handleOpenEditSection('alamat')} className="p-1.5 rounded-xl text-slate-400 hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer" title="Edit Kontak & Alamat">
              <Edit3 size={16} />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400 block font-medium">Nomor Telepon</span>
                <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.no_hp || user?.phone)}</span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">Moda Transportasi</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{renderValueOrUnconnectedBadge(siswaProfile?.transportasi)}</span>
              </div>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Alamat</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {renderValueOrUnconnectedBadge(
                  siswaProfile ? formatAlamatLengkap(siswaProfile) : null
                )}
              </span>
            </div>
            {(siswaProfile?.koordinat || (siswaProfile?.lintang && siswaProfile?.bujur)) && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <span className="text-slate-400 block font-medium">Koordinat Lokasi Rumah (GPS)</span>
                <div className="flex items-center justify-between gap-2 flex-wrap mt-0.5">
                  <span className="font-bold font-mono text-slate-800 dark:text-slate-200">
                    {siswaProfile.koordinat || `${siswaProfile.lintang}, ${siswaProfile.bujur}`}
                  </span>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(siswaProfile.koordinat || `${siswaProfile.lintang},${siswaProfile.bujur}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Buka di Google Maps ↗
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Section 4: Orang Tua / Wali Murid */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                <Heart size={18} />
              </div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                ORANG TUA / WALI MURID
              </h3>
            </div>
            <button onClick={() => handleOpenEditSection('orangtua')} className="p-1.5 rounded-xl text-slate-400 hover:text-amber-500 hover:bg-amber-500/10 transition-colors cursor-pointer" title="Edit Orang Tua / Wali">
              <Edit3 size={16} />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <span className="text-slate-400 block font-medium">Ayah Kandung</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 block">{renderValueOrUnconnectedBadge(siswaProfile?.nama_ayah)}</span>
              <span className="text-slate-400 font-mono block mt-0.5">
                {siswaProfile?.no_hp_ayah ? `📞 ${siswaProfile.no_hp_ayah}` : ''}{siswaProfile?.no_hp_ayah && siswaProfile?.nik_ayah ? ' • ' : ''}{siswaProfile?.nik_ayah ? `NIK: ${siswaProfile.nik_ayah}` : (!siswaProfile?.no_hp_ayah ? '-' : '')}
              </span>
              {(siswaProfile?.pekerjaan_ayah || siswaProfile?.pendidikan_ayah || siswaProfile?.penghasilan_ayah) && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                  {[siswaProfile?.pekerjaan_ayah, siswaProfile?.pendidikan_ayah, siswaProfile?.penghasilan_ayah].filter(Boolean).join(' • ')}
                </span>
              )}
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-slate-400 block font-medium">Ibu Kandung</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 block">{renderValueOrUnconnectedBadge(siswaProfile?.nama_ibu)}</span>
              <span className="text-slate-400 font-mono block mt-0.5">
                {siswaProfile?.no_hp_ibu ? `📞 ${siswaProfile.no_hp_ibu}` : ''}{siswaProfile?.no_hp_ibu && siswaProfile?.nik_ibu ? ' • ' : ''}{siswaProfile?.nik_ibu ? `NIK: ${siswaProfile.nik_ibu}` : (!siswaProfile?.no_hp_ibu ? '-' : '')}
              </span>
              {(siswaProfile?.pekerjaan_ibu || siswaProfile?.pendidikan_ibu || siswaProfile?.penghasilan_ibu) && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                  {[siswaProfile?.pekerjaan_ibu, siswaProfile?.pendidikan_ibu, siswaProfile?.penghasilan_ibu].filter(Boolean).join(' • ')}
                </span>
              )}
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-slate-400 block font-medium">Wali Murid (Opsional)</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 block">
                {siswaProfile?.nama_wali && String(siswaProfile.nama_wali).trim() ? (
                  <>
                    {siswaProfile.nama_wali}
                    {siswaProfile?.hubungan_wali ? <span className="text-slate-400 font-normal"> ({siswaProfile.hubungan_wali})</span> : null}
                  </>
                ) : (
                  <span className="text-slate-400 font-normal italic">Tidak Menggunakan Wali</span>
                )}
              </span>
              {siswaProfile?.nama_wali && String(siswaProfile.nama_wali).trim() ? (
                <>
                  <span className="text-slate-400 font-mono block mt-0.5">
                    {[siswaProfile?.no_hp_wali ? `📞 ${siswaProfile.no_hp_wali}` : '', siswaProfile?.nik_wali ? `NIK: ${siswaProfile.nik_wali}` : ''].filter(Boolean).join(' • ') || '-'}
                  </span>
                  {(siswaProfile?.pekerjaan_wali || siswaProfile?.penghasilan_wali) && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                      {[siswaProfile?.pekerjaan_wali, siswaProfile?.penghasilan_wali].filter(Boolean).join(' • ')}
                    </span>
                  )}
                </>
              ) : null}
            </div>
            {(siswaProfile?.no_hp_ortu || siswaProfile?.alamat_ortu) && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
                {siswaProfile?.no_hp_ortu && (
                  <div>
                    <span className="text-slate-400 block font-medium">No. HP Orang Tua (Utama)</span>
                    <span className="font-bold font-mono text-slate-800 dark:text-slate-200">{siswaProfile.no_hp_ortu}</span>
                  </div>
                )}
                {siswaProfile?.alamat_ortu && (
                  <div>
                    <span className="text-slate-400 block font-medium">Alamat Orang Tua</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{siswaProfile.alamat_ortu}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Section 5: Berkas & Dokumen Digital */}
        {siswaProfile?.id && (
          <div className="col-span-1 md:col-span-2">
            <SelfMemberDocsSection
              entityType="SISWA"
              entityId={siswaProfile.id}
              entityName={siswaProfile.nama_siswa || user?.name || ''}
            />
          </div>
        )}
      </div>

      {/* Kartu Digital Siswa QR Code */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm text-center space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
          KARTU PELAJAR DIGITAL
        </h3>
        <div className="flex flex-col items-center justify-center space-y-3">
          <div className="p-3.5 bg-white rounded-2xl shadow-md border border-slate-200 inline-block">
            {qrCodeDataUrl ? (
              <img src={qrCodeDataUrl} alt={`QR Code ${currentNisn}`} className="w-36 h-36 object-contain" />
            ) : (
              <div className="w-36 h-36 flex items-center justify-center bg-slate-50 text-slate-400">
                <QrCode size={90} />
              </div>
            )}
            <span className="block mt-1.5 text-[11px] font-extrabold font-mono text-slate-800">
              NISN: {currentNisn}
            </span>
          </div>
          <p className="text-xs text-slate-500 font-semibold max-w-sm mx-auto">
            Scan QR Code ini pada scanner sekolah untuk presensi kehadiran otomatis
          </p>
          <Button
            type="button"
            onClick={() => setShowDigitalCardModal(true)}
            className="h-10 px-5 rounded-2xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white border-none flex items-center gap-2 shadow-md shadow-emerald-600/20 cursor-pointer"
          >
            <QrCode size={16} />
            <span>Lihat Kartu Pelajar Lengkap</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
