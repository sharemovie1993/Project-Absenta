import React, { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../../store/authStore';
import { useCapabilities } from '../../../hooks/useCapabilities';
import { getTenantById, updateTenant, type UpdateTenantRequest } from '../../../api/tenants.api';
import { attendanceStagingApi } from '../../../api/attendance-staging.api';
import { Button, Input, Label, Loader, Alert, Switch } from '../../ui';
import { toast } from 'react-hot-toast';
import { Settings2, Save, RefreshCw, CalendarDays, GraduationCap, Briefcase, Clock, ShieldCheck, Lock, ShieldAlert } from 'lucide-react';

import { HARI_LIST } from '../../../constants/day.constants';
import { KegiatanWajibPolicyPanel } from '../kegiatan/KegiatanWajibPolicyPanel';

export interface UniversalAttendanceSettingsViewProps {
  hideLayout?: boolean;
  readOnly?: boolean;
  isModal?: boolean;
  onClose?: () => void;
  onSaveSuccess?: () => void;
}

const TenantAttendanceFormComponent: React.FC<UniversalAttendanceSettingsViewProps> = ({
  hideLayout = false,
  readOnly = false,
  isModal = false,
  onClose,
  onSaveSuccess,
}) => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { isAdmin } = useCapabilities();
  const [loading, setLoading] = useState(false);
  const [togglingGuard, setTogglingGuard] = useState(false);
  const [togglingGerbang, setTogglingGerbang] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    // Siswa (Gerbang & KBM)
    jam_masuk_default: '07:00',
    jam_pulang_default: '14:00',
    toleransi_keterlambatan_menit: 15,
    toleransi_kbm_siswa_menit: 10,

    // Guru & Tendik (Gerbang & Inval KBM)
    jam_masuk_guru_default: '06:45',
    jam_pulang_guru_default: '15:30',
    toleransi_keterlambatan_guru_menit: 5,
    toleransi_kbm_guru_inval_menit: 10,

    // Operasional
    gerbang_enabled: true,
    hari_sekolah: ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'],
    allow_manual_hadir_gate: false,
    allow_attendance_staging_backfill: false
  });

  const DAYS_OPTIONS = HARI_LIST;

  const loadTenantData = useCallback(async () => {
    if (!user?.tenant_id) return;
    try {
      setLoadingData(true);
      setError(null);
      const response = await getTenantById(user.tenant_id);
      const tenant = response.data as any;
      setFormData({
        jam_masuk_default: tenant.jam_masuk_default || '07:00',
        jam_pulang_default: tenant.jam_pulang_default || '14:00',
        toleransi_keterlambatan_menit: tenant.toleransi_keterlambatan_menit ?? 15,
        toleransi_kbm_siswa_menit: tenant.toleransi_kbm_siswa_menit ?? 10,

        jam_masuk_guru_default: tenant.jam_masuk_guru_default || '06:45',
        jam_pulang_guru_default: tenant.jam_pulang_guru_default || '15:30',
        toleransi_keterlambatan_guru_menit: tenant.toleransi_keterlambatan_guru_menit ?? 5,
        toleransi_kbm_guru_inval_menit: tenant.toleransi_kbm_guru_inval_menit ?? 10,

        gerbang_enabled: tenant.gerbang_enabled !== false,
        hari_sekolah: tenant.hari_sekolah || ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'],
        allow_manual_hadir_gate: !!tenant.allow_manual_hadir_gate,
        allow_attendance_staging_backfill: !!tenant.allow_attendance_staging_backfill
      });
    } catch (err) {
      console.error('Failed to load tenant data', err);
      setError('Gagal memuat pengaturan sekolah');
    } finally {
      setLoadingData(false);
    }
  }, [user?.tenant_id]);

  useEffect(() => {
    if (user?.tenant_id) {
      loadTenantData();
    }
  }, [user?.tenant_id, loadTenantData]);

  const handleInstantGerbangToggle = useCallback(async (checked: boolean) => {
    if (readOnly || !user?.tenant_id || togglingGerbang) return;
    const prevValue = formData.gerbang_enabled;
    setFormData((prev) => ({ ...prev, gerbang_enabled: checked }));
    setTogglingGerbang(true);
    try {
      const res = await updateTenant(user.tenant_id, { gerbang_enabled: checked });
      if (res.success) {
        // 1. Sinkronkan Zustand authStore (user.tenant) agar komponen yang membaca embedded tenant ikut terupdate
        const currentStore = useAuthStore.getState();
        if (currentStore.user) {
          currentStore.setUser({
            ...currentStore.user,
            tenant: {
              ...((currentStore.user as any).tenant || {}),
              gerbang_enabled: checked,
            } as any,
          });
        }
        // 2. Perbarui cache ['my-tenant'] secara langsung agar zero-delay
        queryClient.setQueryData(['my-tenant'], (old: any) =>
          old ? { ...old, gerbang_enabled: checked } : old
        );
        // 3. Invalidate seluruh query terkait gerbang, tracking, sesi, & print header
        const keysToInvalidate = [
          ['my-tenant'],
          ['tenant'],
          ['tenant-info'],
          ['attendance-config'],
          ['gerbang-not-present'],
          ['gerbang-mini-stats'],
          ['print-header-data'],
          ['tracking-siswa'],
          ['monitoring-sesi-absensi'],
          ['academic-stats'],
          ['holistic-teacher-analytics'],
          ['holistic-student-analytics'],
        ];
        await Promise.all(keysToInvalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('absenta-tenant-settings-updated', { detail: { gerbang_enabled: checked } }));
        }
        toast.success(
          checked
            ? 'Engine Absensi Gerbang diaktifkan & seluruh tampilan disinkronkan'
            : 'Engine Absensi Gerbang dinonaktifkan & seluruh tampilan disinkronkan'
        );
      } else {
        setFormData((prev) => ({ ...prev, gerbang_enabled: prevValue }));
        toast.error(res.message || 'Gagal memperbarui status Engine Gerbang');
      }
    } catch (err: any) {
      setFormData((prev) => ({ ...prev, gerbang_enabled: prevValue }));
      toast.error(err?.response?.data?.message || 'Gagal memperbarui status Engine Gerbang');
    } finally {
      setTogglingGerbang(false);
    }
  }, [readOnly, user?.tenant_id, togglingGerbang, formData.gerbang_enabled, queryClient]);

  const handleInstantGuardToggle = useCallback(async (checked: boolean) => {
    if (readOnly || !isAdmin || togglingGuard) return;
    const prevValue = formData.allow_attendance_staging_backfill;
    setFormData((prev) => ({ ...prev, allow_attendance_staging_backfill: checked }));
    setTogglingGuard(true);
    try {
      const res = await attendanceStagingApi.updateGuardStatus({ enabled: checked });
      if (res.success) {
        toast.success(res.message || (checked ? 'Mode Event Resmi diaktifkan' : 'Guard dikunci kembali'));
        queryClient.invalidateQueries({ queryKey: ['attendance-staging-guard'] });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
        queryClient.invalidateQueries({ queryKey: ['kbm-backfill-progress'] });
        queryClient.invalidateQueries({ queryKey: ['tenant-info'] });
        queryClient.invalidateQueries({ queryKey: ['tenant'] });
        queryClient.invalidateQueries({ queryKey: ['my-tenant'] });
      } else {
        setFormData((prev) => ({ ...prev, allow_attendance_staging_backfill: prevValue }));
        toast.error(res.message || 'Gagal memperbarui status Guard');
      }
    } catch (err: any) {
      setFormData((prev) => ({ ...prev, allow_attendance_staging_backfill: prevValue }));
      toast.error(err?.response?.data?.message || 'Gagal memperbarui status Guard');
    } finally {
      setTogglingGuard(false);
    }
  }, [readOnly, isAdmin, togglingGuard, formData.allow_attendance_staging_backfill, queryClient]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !user?.tenant_id) return;
    try {
      setLoading(true);
      const updateData: UpdateTenantRequest = {
        jam_masuk_default: formData.jam_masuk_default,
        jam_pulang_default: formData.jam_pulang_default,
        toleransi_keterlambatan_menit: Number(formData.toleransi_keterlambatan_menit),
        toleransi_kbm_siswa_menit: Number(formData.toleransi_kbm_siswa_menit),

        jam_masuk_guru_default: formData.jam_masuk_guru_default,
        jam_pulang_guru_default: formData.jam_pulang_guru_default,
        toleransi_keterlambatan_guru_menit: Number(formData.toleransi_keterlambatan_guru_menit),
        toleransi_kbm_guru_inval_menit: Number(formData.toleransi_kbm_guru_inval_menit),

        gerbang_enabled: formData.gerbang_enabled,
        hari_sekolah: formData.hari_sekolah,
        allow_manual_hadir_gate: formData.allow_manual_hadir_gate,
        allow_attendance_staging_backfill: formData.allow_attendance_staging_backfill
      };
      
      const response = await updateTenant(user.tenant_id, updateData);
      if (response.success) {
        toast.success('Pengaturan aturan absensi berhasil disimpan');
        queryClient.invalidateQueries({ queryKey: ['attendance-config'] });
        queryClient.invalidateQueries({ queryKey: ['attendance-staging-guard'] });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
        queryClient.invalidateQueries({ queryKey: ['kbm-backfill-progress'] });
        queryClient.invalidateQueries({ queryKey: ['tenant-info'] });
        queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
        queryClient.invalidateQueries({ queryKey: ['monitoring-sesi-absensi'] });
        queryClient.invalidateQueries({ queryKey: ['my-tenant'] });
        queryClient.invalidateQueries({ queryKey: ['tenant'] });
        queryClient.invalidateQueries({ queryKey: ['jadwal-kbm'] });
        queryClient.invalidateQueries({ queryKey: ['jadwal-pelajaran-grid'] });
        queryClient.invalidateQueries({ queryKey: ['jadwal-kbm-all-builder'] });
        queryClient.invalidateQueries({ queryKey: ['staff-timeline-unified'] });
        queryClient.invalidateQueries({ queryKey: ['unified-kegiatan-pendamping'] });
        queryClient.invalidateQueries({ queryKey: ['unified-kbm-sessions'] });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('absenta-tenant-settings-updated', { detail: updateData }));
        }
        onSaveSuccess?.();
      } else {
        toast.error(response.message || 'Gagal menyimpan pengaturan');
      }
    } catch (err: unknown) {
      console.error('Failed to update settings', err);
      const errObj = err as { response?: { data?: { message?: string } } };
      toast.error(errObj.response?.data?.message || 'Gagal menyimpan pengaturan');
    } finally {
      setLoading(false);
    }
  }, [user?.tenant_id, formData, queryClient, readOnly, onSaveSuccess]);

  if (loadingData) {
    return (
      <div className="flex justify-center items-center py-16">
        <Loader size="lg" />
      </div>
    );
  }

  return (
    <div className={hideLayout ? "w-full space-y-6 pb-6" : "pb-32 sm:pb-12 max-w-4xl mx-auto space-y-6"}>
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && <Alert variant="destructive">{error}</Alert>}

        {/* ── BANNER MODE READ-ONLY (HASIL RAPAT AWAL TAHUN) ── */}
        {readOnly && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 flex items-center justify-between gap-3 flex-wrap animate-fadeIn">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
                <Lock size={18} />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">
                  Mode Hanya Lihat &bull; Hasil Rapat Pleno Awal Tahun
                </h4>
                <p className="text-[11px] text-amber-700/90 dark:text-amber-400">
                  Aturan absensi ini berlaku untuk seluruh civitas sekolah. Perubahan hanya dapat diputuskan oleh Kepala Sekolah, Tim Kurikulum, Kesiswaan, &amp; Kepala TU.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 shrink-0">
              Read-Only
            </span>
          </div>
        )}

        {/* ── MASTER TOGGLE ENGINE ABSENSI GERBANG ── */}
        <div
          className={`flex items-start justify-between gap-4 p-4 sm:p-5 rounded-2xl border shadow-xs transition-colors ${
            formData.gerbang_enabled
              ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/90 dark:border-emerald-900/60'
              : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-start gap-3 pr-2">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                formData.gerbang_enabled
                  ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <ShieldCheck size={20} />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Label htmlFor="gerbang-enabled-field" className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 cursor-pointer">
                  Aktifkan Engine Absensi Gerbang (RFID / QR / Face Scan Gerbang)
                </Label>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    formData.gerbang_enabled
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {formData.gerbang_enabled ? 'GERBANG AKTIF' : 'GERBANG NONAKTIF (KHUSUS KBM/KELAS)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Nonaktifkan jika sekolah belum memasang alat scan di gerbang. Saat nonaktif, tombol <strong>Belum Hadir Gerbang</strong> di Petugas Kelas, baris <strong>Gerbang</strong> di Rekap Kehadiran, status gerbang di <strong>Dashboard Siswa/Orang Tua/Guru/CBT</strong>, serta metrik gerbang di <strong>Laporan Eksekutif WA</strong> otomatis disembunyikan.
              </p>
            </div>
          </div>
          <Switch
            id="gerbang-enabled-field"
            disabled={readOnly || togglingGerbang}
            checked={formData.gerbang_enabled}
            onCheckedChange={handleInstantGerbangToggle}
          />
        </div>

        {/* ── QUICK TOGGLE GUARD EVENT RESMI (ATAS HALAMAN, AUTO-SAVE) ── */}
        <div className="flex items-start justify-between gap-4 p-4 sm:p-5 bg-amber-50/70 dark:bg-amber-950/25 rounded-2xl border border-amber-200/90 dark:border-amber-900/60 shadow-xs">
          <div className="flex items-start gap-3 pr-2">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <ShieldAlert size={20} />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Label htmlFor="allow-staging-backfill-field" className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 cursor-pointer">
                  Mode Event Resmi Staging &amp; Backfill Presensi (Guard Anti-Manipulasi)
                </Label>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${formData.allow_attendance_staging_backfill ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'}`}>
                  {formData.allow_attendance_staging_backfill ? 'EVENT RESMI AKTIF (TERBUKA)' : 'GUARD TERKUNCI (AMAN)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Untuk mencegah manipulasi presensi ke belakang, eksekusi <strong>Staging Spreadsheet</strong>, <strong>Backfill KBM (Siswa/Guru)</strong>, dan <strong>Backfill Ketarunaan</strong> dikunci default. Geser sakelar ini untuk membuka/mengunci secara langsung (tersimpan otomatis, khusus Admin).
              </p>
            </div>
          </div>
          <Switch
            id="allow-staging-backfill-field"
            disabled={readOnly || !isAdmin || togglingGuard}
            checked={formData.allow_attendance_staging_backfill}
            onCheckedChange={handleInstantGuardToggle}
          />
        </div>

        {/* ── CARD 1: ATURAN PRESENSI SISWA ── */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden transition-all">
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800/60 bg-gradient-to-r from-indigo-50/50 via-white to-white dark:from-indigo-950/20 dark:via-slate-900 dark:to-slate-900 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 shadow-xs">
              <GraduationCap size={20} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Aturan Presensi Siswa
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jam operasional gerbang dan batas toleransi KBM kelas siswa
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-4">
            {/* Row 1: Jam Masuk & Jam Pulang Siswa */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="jam-masuk-default-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jam Masuk <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="jam-masuk-default-field"
                  type="time"
                  disabled={readOnly}
                  value={formData.jam_masuk_default}
                  onChange={(e) => setFormData(prev => ({ ...prev, jam_masuk_default: e.target.value }))}
                  required
                  className="h-10 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                />
                <p className="text-[11px] text-slate-400">Bel masuk gerbang</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="jam-pulang-default-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jam Pulang <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="jam-pulang-default-field"
                  type="time"
                  disabled={readOnly}
                  value={formData.jam_pulang_default}
                  onChange={(e) => setFormData(prev => ({ ...prev, jam_pulang_default: e.target.value }))}
                  required
                  className="h-10 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                />
                <p className="text-[11px] text-slate-400">Tap kepulangan siswa</p>
              </div>
            </div>

            {/* Row 2: Toleransi Gerbang & Toleransi KBM Siswa */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-1">
              <div className="space-y-1.5">
                <Label htmlFor="toleransi-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Toleransi Gerbang <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="toleransi-field"
                    type="number"
                    min="0"
                    disabled={readOnly}
                    value={formData.toleransi_keterlambatan_menit}
                    onChange={(e) => setFormData(prev => ({ ...prev, toleransi_keterlambatan_menit: Number(e.target.value) }))}
                    required
                    className="h-10 pr-14 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                    Menit
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Toleransi tap di gerbang</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="toleransi-kbm-siswa-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Toleransi KBM <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="toleransi-kbm-siswa-field"
                    type="number"
                    min="0"
                    disabled={readOnly}
                    value={formData.toleransi_kbm_siswa_menit}
                    onChange={(e) => setFormData(prev => ({ ...prev, toleransi_kbm_siswa_menit: Number(e.target.value) }))}
                    required
                    className="h-10 pr-14 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                    Menit
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Batas masuk kelas</p>
              </div>
            </div>
          </div>
        </div>

        {/* ── CARD 2: ATURAN PRESENSI GURU & PEGAWAI ── */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden transition-all">
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800/60 bg-gradient-to-r from-emerald-50/50 via-white to-white dark:from-emerald-950/20 dark:via-slate-900 dark:to-slate-900 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 shadow-xs">
              <Briefcase size={20} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Aturan Presensi Guru & Pegawai
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jam kedatangan dinas guru dan batas pemicu radar guru inval KBM
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-4">
            {/* Row 1: Jam Datang Guru & Jam Pulang Guru */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="jam-masuk-guru-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jam Datang Guru <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="jam-masuk-guru-field"
                  type="time"
                  disabled={readOnly}
                  value={formData.jam_masuk_guru_default}
                  onChange={(e) => setFormData(prev => ({ ...prev, jam_masuk_guru_default: e.target.value }))}
                  required
                  className="h-10 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                />
                <p className="text-[11px] text-slate-400">Batas kehadiran dinas</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="jam-pulang-guru-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jam Pulang Dinas <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="jam-pulang-guru-field"
                  type="time"
                  disabled={readOnly}
                  value={formData.jam_pulang_guru_default}
                  onChange={(e) => setFormData(prev => ({ ...prev, jam_pulang_guru_default: e.target.value }))}
                  required
                  className="h-10 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                />
                <p className="text-[11px] text-slate-400">Akhir jam kerja dinas</p>
              </div>
            </div>

            {/* Row 2: Toleransi Gerbang Guru & Pemicu Radar Inval */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-1">
              <div className="space-y-1.5">
                <Label htmlFor="toleransi-guru-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Toleransi Gerbang <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="toleransi-guru-field"
                    type="number"
                    min="0"
                    disabled={readOnly}
                    value={formData.toleransi_keterlambatan_guru_menit}
                    onChange={(e) => setFormData(prev => ({ ...prev, toleransi_keterlambatan_guru_menit: Number(e.target.value) }))}
                    required
                    className="h-10 pr-14 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                    Menit
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Toleransi tap fingerprint</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="toleransi-guru-inval-field" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Pemicu Inval KBM <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="toleransi-guru-inval-field"
                    type="number"
                    min="0"
                    disabled={readOnly}
                    value={formData.toleransi_kbm_guru_inval_menit}
                    onChange={(e) => setFormData(prev => ({ ...prev, toleransi_kbm_guru_inval_menit: Number(e.target.value) }))}
                    required
                    className="h-10 pr-14 text-sm font-medium bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl focus:bg-white dark:focus:bg-slate-900 transition-all disabled:opacity-80 disabled:cursor-not-allowed"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                    Menit
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Batas sebelum guru pengganti</p>
              </div>
            </div>
          </div>
        </div>

        {/* ── CARD 3: HARI SEKOLAH AKTIF ── */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden transition-all">
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800/60 bg-gradient-to-r from-blue-50/50 via-white to-white dark:from-blue-950/20 dark:via-slate-900 dark:to-slate-900 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 shadow-xs">
              <CalendarDays size={20} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Hari Sekolah Aktif
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pilih hari aktif kegiatan belajar mengajar (5 atau 6 hari kerja)
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-3">
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-2 sm:gap-2.5">
              {DAYS_OPTIONS.map((day) => {
                const isActive = formData.hari_sekolah.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    disabled={readOnly}
                    onClick={() => {
                      if (readOnly) return;
                      setFormData(prev => {
                        const current = [...prev.hari_sekolah];
                        if (current.includes(day.value)) {
                          return { ...prev, hari_sekolah: current.filter(d => d !== day.value) };
                        } else {
                          return { ...prev, hari_sekolah: [...current, day.value] };
                        }
                      });
                    }}
                    className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition-all border text-center ${readOnly ? 'cursor-default' : 'cursor-pointer'} ${
                      isActive 
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' 
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              * Sesi presensi KBM harian hanya akan dijadwalkan otomatis pada hari-hari aktif di atas.
            </p>
          </div>
        </div>

        {/* ── CARD 4: VALIDASI KEHADIRAN ── */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden transition-all">
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800/60 bg-gradient-to-r from-violet-50/50 via-white to-white dark:from-violet-950/20 dark:via-slate-900 dark:to-slate-900 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Validasi Kehadiran
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aturan scan fisik gerbang vs presensi manual
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-3">
            <div className="flex items-start justify-between gap-4 p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800/60">
              <div className="space-y-1 pr-2">
                <Label htmlFor="allow-manual-hadir-field" className="text-xs font-semibold text-slate-900 dark:text-slate-200 cursor-pointer">
                  Izinkan Absensi Manual "Hadir"
                </Label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Bila diaktifkan, guru/petugas dapat menandai siswa sebagai "Hadir" secara manual di dashboard tanpa scan fisik RFID/Barcode gerbang.
                </p>
              </div>
              <Switch
                id="allow-manual-hadir-field"
                disabled={readOnly}
                checked={formData.allow_manual_hadir_gate}
                onCheckedChange={(checked) => {
                  if (readOnly) return;
                  setFormData(prev => ({ ...prev, allow_manual_hadir_gate: checked }));
                }}
              />
            </div>

            <div className="pt-1">
              <KegiatanWajibPolicyPanel readOnly={readOnly} compact />
            </div>
          </div>
        </div>

        {/* ── SUBMIT ACTION (CLEAN & VISIBLE) ── */}
        {!readOnly ? (
          <div className="pt-2">
            <Button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto px-8 py-2.5 h-11 text-sm font-bold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-md shadow-indigo-600/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer border-none"
            >
              {loading ? (
                <RefreshCw size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              <span>Simpan Pengaturan Absensi</span>
            </Button>
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-500" />
              Tersinkronisasi otomatis dengan gerbang RFID, mesin barcode, dan jurnal KBM kelas.
            </span>
            <span className="text-[11px] font-semibold text-slate-400">Standar Absenta SSOT</span>
          </div>
        )}
      </form>
    </div>
  );
};

TenantAttendanceFormComponent.displayName = 'TenantAttendanceForm';
export const TenantAttendanceForm = React.memo(TenantAttendanceFormComponent);
export default TenantAttendanceForm;
