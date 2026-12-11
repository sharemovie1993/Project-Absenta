import React, { useEffect, useState, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Link } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardContent, Button, Alert, AlertTitle, AlertDescription, Loader, Input, Label, Switch, Badge } from '@/components/ui';
import { AlertTriangle, Trash2, Clock, XCircle, ShieldAlert, Plus, Save, Edit2, X, Globe, Phone, Mail, MapPin, Eye, Upload, Loader2, Layers, School, Palette, Shuffle, Check } from 'lucide-react';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { requestDeletion, cancelDeletion, getTenantById, updateTenant, type Tenant } from '@/api/tenants.api';
import { getGuruList } from '@/api/academic/guru.api';
import { PrintHeader, type PrintHeaderLine } from '../ui/PrintHeader';
import useConfirm from '@/hooks/useConfirm';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchActiveSystemConfig, saveSystemConfig, applyBrandingFromConfig } from '@/services/systemConfig';
import { getKelasForDropdown } from '@/api/dropdown.api';
import { getMySubscription } from '@/api/mySubscription.api';
import axiosInstance from '@/lib/axiosInstance';

/**
 * TenantSettings - Halaman Pengaturan & Profil Sekolah (Khusus Tenant Admin)
 * Memungkinkan administrator sekolah mengonfigurasi identitas resmi dan
 * Kop Surat Dinamis terpusat untuk segala dokumen cetak Absenta.
 * Dilengkapi dengan Rich Text Line-by-Line Formatter dan Live Preview presisi real-time.
 */
export interface UniversalTenantSettingsViewProps {
  // 1. Context & Scope Injections
  tenantId?: string;

  // 2. Display Modifiers
  hideLayout?: boolean; // True jika dipanggil dalam Tab Dashboard (hilangkan topbar & breadcrumbs ganda)
  isModal?: boolean;    // True jika dirender dalam dialog pop-up/modal
  readOnly?: boolean;   // True jika user hanya memiliki hak pantau
  initialSection?: 'all' | 'profil' | 'shift' | 'bpbk' | 'tema' | 'langganan';

  // 3. Event Callbacks
  onClose?: () => void;
  onSaveSuccess?: () => void;
}

/**
 * TenantSettingsView - Universal Role-Ready View untuk Pengaturan & Profil Sekolah
 * Mematuhi Standar Industri Universal Role-Ready View (DRY).
 * Siap dikonsumsi di:
 * 1. Standalone Route (SettingsPage)
 * 2. Dashboard Role Tab (AdminDashboard / TU Dashboard) dengan `hideLayout={true}`
 * 3. Quick-Access Modal dengan `isModal={true}`
 */
export const TenantSettingsView: React.FC<UniversalTenantSettingsViewProps> = ({
  tenantId: propTenantId,
  hideLayout = false,
  isModal = false,
  readOnly = false,
  initialSection = 'all',
  onClose,
  onSaveSuccess,
}) => {
  const { user } = useAuth();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [loading, setLoading] = useState(true);

  // Live Subscription Query
  const subQuery = useQuery({
    queryKey: ['my-subscription-details'],
    queryFn: async () => {
      const res = await getMySubscription();
      return res.data;
    },
    staleTime: 60 * 1000
  });

  const activePlanName = React.useMemo(() => {
    const data = subQuery.data;
    if (!data) return tenant?.subscription_plan || 'Core Platform';

    const allSubs = (data as any).all_subscriptions || (data as any).services || (data as any).subscriptions || [];
    
    // 1. Cek Paket Lengkap Aktif
    const completeBundle = allSubs.find((s: any) => 
      s.status === 'ACTIVE' && (
        s.service_code === 'PAKET_LENGKAP' || 
        String(s.plan_name || s.Plan?.name || '').toUpperCase().includes('PAKET LENGKAP')
      )
    );
    if (completeBundle) {
      return completeBundle.plan_name || completeBundle.Plan?.name || 'Paket Lengkap All-in-One';
    }

    // 2. Cek Modul Komersial Aktif (Absensi, Koperasi, Hubin, dll)
    const commercialSub = allSubs.find((s: any) => 
      !['CORE', 'ACADEMIC', 'KESISWAAN'].includes(String(s.service_code || '').toUpperCase()) &&
      s.status === 'ACTIVE'
    );
    if (commercialSub) {
      return commercialSub.plan_name || commercialSub.Plan?.name || commercialSub.service_code;
    }

    if (data.package_name && data.package_name !== 'CORE_PLATFORM') return data.package_name;
    if ((data as any).plan?.name && (data as any).plan.name !== 'CORE_PLATFORM') return (data as any).plan.name;
    if (data.active_academic_tier && data.active_academic_tier !== 'CORE_PLATFORM') {
      return `Edisi ${data.active_academic_tier}`;
    }

    return 'Academic Core Platform';
  }, [subQuery.data, tenant?.subscription_plan]);
  
  // Mode edit & status saving
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  // BPBK Settings state
  const [requireApproval, setRequireApproval] = useState(true);

  // Theme / Branding color state
  const [themeColors, setThemeColors] = useState({
    primary_color: '#2563EB',
    secondary_color: '#1d4ed8',
    accent_color: '#3b82f6',
  });
  const [hoveredPresetId, setHoveredPresetId] = useState<string | null>(null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [savingShiftMode, setSavingShiftMode] = useState(false);

  // Shift states
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [activeShiftTab, setActiveShiftTab] = useState<'SHIFTS' | 'CLASSES'>('SHIFTS');
  const [activeSelectedShiftId, setActiveSelectedShiftId] = useState<string>('pagi');
  const [shiftConfig, setShiftConfig] = useState<any>({
    shifts: [
      {
        id: 'pagi',
        name: 'Shift Pagi',
        slots: [
          { slot: 1, start: '07:00', end: '07:45' },
          { slot: 2, start: '07:45', end: '08:30' },
          { slot: 3, start: '08:30', end: '09:15' },
          { slot: 4, start: '09:35', end: '10:20' },
          { slot: 5, start: '10:20', end: '11:05' },
          { slot: 6, start: '11:05', end: '11:50' },
          { slot: 7, start: '12:30', end: '13:15' },
          { slot: 8, start: '13:15', end: '14:00' },
          { slot: 9, start: '14:00', end: '14:45' },
          { slot: 10, start: '14:45', end: '15:30' }
        ]
      }
    ],
    class_assignments: {}
  });

  // Form states untuk Profil & Kop Surat
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoDaerahUrl, setLogoDaerahUrl] = useState('');
  const [kepalaSekolah, setKepalaSekolah] = useState('');
  const [nipKepala, setNipKepala] = useState('');
  const [jenjang, setJenjang] = useState('');
  const [nssNds, setNssNds] = useState('');
  const [kelurahan, setKelurahan] = useState('');
  const [kecamatan, setKecamatan] = useState('');
  const [kabupaten, setKabupaten] = useState('');
  const [provinsi, setProvinsi] = useState('');
  const [kodePos, setKodePos] = useState('');
  const [kurikulum, setKurikulum] = useState('MERDEKA');
  const [durasiSmk, setDurasiSmk] = useState<'3_TAHUN' | '4_TAHUN'>('3_TAHUN');
  const [gurus, setGurus] = useState<any[]>([]);
  const [selectedGuruId, setSelectedGuruId] = useState<string>('');

  const logoInputRef = useRef<HTMLInputElement>(null);
  const logoDaerahInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingLogoDaerah, setIsUploadingLogoDaerah] = useState(false);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingLogo(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await axiosInstance.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const fileUrl = res.data?.data?.url || res.data?.url || res.data?.data || '';
      if (fileUrl) {
        setLogoUrl(fileUrl);
        toast.success('Logo sekolah berhasil diunggah!');
      }
    } catch (err) {
      console.error('Failed to upload logo:', err);
      toast.error('Gagal mengunggah logo sekolah.');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleUploadLogoDaerah = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingLogoDaerah(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await axiosInstance.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const fileUrl = res.data?.data?.url || res.data?.url || res.data?.data || '';
      if (fileUrl) {
        setLogoDaerahUrl(fileUrl);
        toast.success('Logo daerah berhasil diunggah!');
      }
    } catch (err) {
      console.error('Failed to upload logo daerah:', err);
      toast.error('Gagal mengunggah logo daerah.');
    } finally {
      setIsUploadingLogoDaerah(false);
    }
  };
  
  // Rich lines state
  const [headerLines, setHeaderLines] = useState<PrintHeaderLine[]>([]);
  
  // Active preview variant ('portrait' | 'landscape' | 'compact')
  const [previewVariant, setPreviewVariant] = useState<'portrait' | 'landscape' | 'compact'>('portrait');

  const targetTenantId = propTenantId || user?.tenant_id;

  const fetchTenant = async () => {
    if (!targetTenantId) return;
    try {
      setLoading(true);
      const response = await getTenantById(targetTenantId);
      
      // Fetch gurus list for dropdown
      try {
        const guruRes = await getGuruList(1, 1000);
        if (guruRes.success && guruRes.data) {
          setGurus(guruRes.data);
        }
      } catch (err) {
        console.error('Failed to load gurus:', err);
      }

      // Fetch kelas list for dropdown
      try {
        const kelasRes = await getKelasForDropdown();
        if (kelasRes) {
          setKelasList(kelasRes);
        }
      } catch (err) {
        console.error('Failed to load kelas:', err);
      }

      if (response.success) {
        const data = response.data;
        setTenant(data);
        setName(data.name || '');
        
        // Initialize shift config
        if (data.shift_jam_pelajaran) {
          setShiftConfig(data.shift_jam_pelajaran);
          if (data.shift_jam_pelajaran.shifts && data.shift_jam_pelajaran.shifts.length > 0) {
            setActiveSelectedShiftId(data.shift_jam_pelajaran.shifts[0].id);
          }
        } else {
          setShiftConfig({
            shifts: [
              {
                id: 'pagi',
                name: 'Shift Pagi',
                slots: [
                  { slot: 1, start: '07:00', end: '07:45' },
                  { slot: 2, start: '07:45', end: '08:30' },
                  { slot: 3, start: '08:30', end: '09:15' },
                  { slot: 4, start: '09:35', end: '10:20' },
                  { slot: 5, start: '10:20', end: '11:05' },
                  { slot: 6, start: '11:05', end: '11:50' },
                  { slot: 7, start: '12:30', end: '13:15' },
                  { slot: 8, start: '13:15', end: '14:00' },
                  { slot: 9, start: '14:00', end: '14:45' },
                  { slot: 10, start: '14:45', end: '15:30' }
                ]
              }
            ],
            class_assignments: {}
          });
          setActiveSelectedShiftId('pagi');
        }
        setAddress(data.address || (data as any).sekolah?.alamat || '');
        setPhone(data.phone || (data as any).sekolah?.telepon || '');
        setEmail(data.email || (data as any).sekolah?.email || '');
        setWebsite(data.website || (data as any).sekolah?.website || '');
        setLogoUrl(data.logo_url || '');
        setLogoDaerahUrl(data.logo_daerah_url || '');
        setKepalaSekolah(data.kepala_sekolah || '');
        setNipKepala(data.nip_kepala || '');
        setSelectedGuruId((data as any).kepala_sekolah_guru_id || '');
        setJenjang(data.jenjang || '');
        setNssNds(data.nss || data.kode_sekolah || '');
        setKelurahan(data.kelurahan || '');
        setKecamatan(data.kecamatan || '');
        setKabupaten(data.kota || '');
        setProvinsi(data.provinsi || '');
        setKodePos(data.kode_pos || '');
        setKurikulum((data as any).kurikulum || 'MERDEKA');
        setDurasiSmk((data as any).durasi_smk || '3_TAHUN');
        
        // Parse the dynamic lines from the database string array
        const rawLines = data.print_header_lines && data.print_header_lines.length > 0
          ? data.print_header_lines
          : [
              'PEMERINTAH DAERAH PROVINSI JAWA BARAT',
              'DINAS PENDIDIKAN',
              'CABANG DINAS PENDIDIKAN WILAYAH IV',
              data.name || 'SMK NEGERI 1 PLERED'
            ];

        const parsed: PrintHeaderLine[] = rawLines.map((line, idx) => {
          if (typeof line === 'object' && line !== null) {
            return line as PrintHeaderLine;
          }
          
          try {
            const parsedObj = JSON.parse(line);
            if (parsedObj && typeof parsedObj === 'object' && 'text' in parsedObj) {
              return parsedObj;
            }
          } catch (e) {
            // ignore and parse as plain text
          }

          // Fallback styling based on Pergub Jabar No. 30 Tahun 2018
          const textStr = typeof line === 'string' ? line : (line as any).text || '';
          let fontSize = 12;
          
          if (idx === 0) {
            fontSize = 14;
          } else if (idx === 1) {
            fontSize = 14;
          } else if (idx === 2) {
            fontSize = 12;
          } else if (idx === 3 || idx === rawLines.length - 1) {
            fontSize = 18;
          }

          return {
            text: textStr,
            fontSize,
            bold: true,
            italic: false,
            underline: false,
            fontFamily: 'Arial'
          };
        });

        setHeaderLines(parsed);

        // Fetch BPBK + Branding configuration
        const configData = await fetchActiveSystemConfig();
        if (configData) {
          setRequireApproval(configData.bpbk_summons_require_principal_approval ?? true);
          setThemeColors({
            primary_color: configData.primary_color || '#2563EB',
            secondary_color: configData.secondary_color || '#1d4ed8',
            accent_color: configData.accent_color || '#3b82f6',
          });
        }
      }
    } catch (error) {
      console.error('Error fetching tenant:', error);
      toast.error('Gagal memuat data sekolah');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTenant();
  }, [user?.tenant_id]);

  const handleCancelEdit = () => {
    setIsEditing(false);
    fetchTenant();
  };

  const handleSaveProfile = async () => {
    if (!tenant) return;

    const ok = await confirm({
      title: 'Simpan Konfigurasi Sekolah & Kop Surat',
      description: 'Apakah Anda yakin ingin menyimpan perubahan pada profil sekolah dan format Kop Surat? Format baru akan langsung diterapkan di seluruh dokumen cetak laporan Absenta.',
      confirmText: 'Ya, Simpan',
      cancelText: 'Batal',
      style: 'info',
    });
    if (!ok) return;

    setSaving(true);
    try {
      // Serialize rich formatted lines into strings for backward compatible db storage
      const serializedLines = headerLines
        .filter(line => line.text.trim() !== '')
        .map(line => JSON.stringify(line));
      const schoolIdentityNumber = nssNds.trim() || null;

      const payload = {
        name,
        address,
        phone,
        email,
        website,
        logo_url: logoUrl,
        logo_daerah_url: logoDaerahUrl,
        print_header_lines: serializedLines,
        kepala_sekolah: kepalaSekolah,
        nip_kepala: nipKepala,
        jenjang: jenjang || null,
        nss: schoolIdentityNumber,
        kode_sekolah: schoolIdentityNumber ? undefined : null,
        kelurahan: kelurahan.trim() || null,
        kecamatan: kecamatan.trim() || null,
        kota: kabupaten.trim() || null,
        provinsi: provinsi.trim() || null,
        kode_pos: kodePos.trim() || null,
        kurikulum: kurikulum || 'MERDEKA',
        durasi_smk: durasiSmk,
        kepala_sekolah_guru_id: selectedGuruId || null,
        shift_jam_pelajaran: shiftConfig,
      };

      const response = await updateTenant(tenant.id, payload);
      
      // Save BPBK configuration
      await saveSystemConfig({
        bpbk_summons_require_principal_approval: requireApproval
      });

      if (response.success) {
        toast.success('Profil sekolah & Kop Surat berhasil disimpan!');
        queryClient.invalidateQueries({ queryKey: ['tenant-profile-jenjang'] });
        queryClient.invalidateQueries({ queryKey: ['tenant-info-profile', tenant.id] });
        queryClient.invalidateQueries({ queryKey: ['sekolah-profile-data'] });
        setIsEditing(false);
        fetchTenant();
        onSaveSuccess?.();
      } else {
        toast.error(response.message || 'Gagal menyimpan konfigurasi');
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err?.response?.data?.message || err.message || 'Gagal menyimpan perubahan');
    } finally {
      setSaving(false);
    }
  };

  const handleShiftModeToggle = async (mode: 'SINGLE' | 'MULTI') => {
    if (readOnly || !tenant?.id) return;
    const currentMode = shiftConfig?.operational_mode || (shiftConfig?.shifts?.length > 1 ? 'MULTI' : 'SINGLE');
    if (currentMode === mode) return;

    setSavingShiftMode(true);
    const toastId = toast.loading(`Mengubah model shift ke ${mode === 'SINGLE' ? '1 Shift (Reguler)' : '2 Shift (Pagi & Siang)'}...`);
    try {
      // MURNI HANYA MENGUBAH FLAG operational_mode — TIDAK MENGOTAK-ATIK SHIFTS / SLOTS WAKTU SAMA SEKALI
      const nextConfig = {
        ...(shiftConfig || {}),
        operational_mode: mode,
      };

      setShiftConfig(nextConfig);

      const res = await updateTenant(tenant.id, {
        shift_jam_pelajaran: nextConfig,
      });

      if (res.success) {
        toast.success(`Model operasional sekolah berhasil diubah ke ${mode === 'SINGLE' ? '1 Shift (Reguler)' : '2 Shift (Pagi & Siang)'}!`, { id: toastId });
        queryClient.invalidateQueries({ queryKey: ['my-tenant-jam-kbm'] });
        queryClient.invalidateQueries({ queryKey: ['tenant'] });
        queryClient.invalidateQueries({ queryKey: ['tenant-info'] });
        queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
      } else {
        toast.error(res.message || 'Gagal mengubah model shift', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || 'Gagal mengubah model shift', { id: toastId });
    } finally {
      setSavingShiftMode(false);
    }
  };

  const calculateRetentionDays = (dateString?: string | null) => {
    if (!dateString) return 0;
    const requestDate = new Date(dateString);
    const deletionDate = new Date(requestDate.getTime() + 30 * 24 * 60 * 60 * 1000);
    const now = new Date();
    const diffTime = deletionDate.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays);
  };

  const handleRequestDeletion = async () => {
    if (!tenant) return;
    
    const ok = await confirm({
      title: 'Permintaan Penghapusan Akun',
      description: `Apakah Anda yakin ingin meminta penghapusan untuk akun sekolah "${tenant.name}"? Data akan dihapus secara permanen dalam 30 hari.`,
      confirmText: 'Ajukan Penghapusan',
      cancelText: 'Batal',
      style: 'danger',
    });
    if (!ok) return;

    try {
      const response = await requestDeletion(tenant.id);
      if (response.success) {
        toast.success('Permintaan penghapusan berhasil diajukan');
        fetchTenant();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err.message || 'Gagal mengajukan penghapusan');
    }
  };

  const handleCancelDeletion = async () => {
    if (!tenant) return;

    const ok = await confirm({
      title: 'Batalkan Penghapusan',
      description: `Apakah Anda yakin ingin membatalkan penghapusan untuk akun sekolah "${tenant.name}"? Status akun akan dikembalikan ke aktif.`,
      confirmText: 'Batalkan Penghapusan',
      cancelText: 'Tutup',
      style: 'info',
    });
    if (!ok) return;

    try {
      const response = await cancelDeletion(tenant.id);
      if (response.success) {
        toast.success('Penghapusan berhasil dibatalkan');
        fetchTenant();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err.message || 'Gagal membatalkan penghapusan');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-12">
        <Loader size="lg" />
      </div>
    );
  }

  if (!tenant) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>Data tenant tidak ditemukan.</AlertDescription>
      </Alert>
    );
  }

  const isPendingDeletion = tenant.status === 'PENDING_DELETION' || !!tenant.deletion_requested_at;
  const retentionDays = calculateRetentionDays(tenant.deletion_requested_at);

  // Dynamic construct for live preview
  const liveTenantInfo = {
    name,
    logo_url: logoUrl,
    logo_daerah_url: logoDaerahUrl,
    address,
    phone,
    email,
    website,
    print_header_lines: headerLines
  };

  return (
    <div
      className={cn(
        'space-y-6 animate-fadeIn',
        hideLayout
          ? (isModal ? 'p-4' : 'w-full pb-10')
          : 'max-w-5xl mx-auto pb-32 sm:pb-16 px-1 sm:px-4'
      )}
    >
      {/* Header View Controller (Sesuai Standar Universal Role-Ready View) */}
      {hideLayout ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl text-indigo-600 dark:text-indigo-400 shrink-0">
              <School className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                Pengaturan Profil &amp; Identitas Sekolah
              </h2>
              <p className="text-[11px] text-slate-500">
                Kop surat dinamis, kurikulum, data kelembagaan, pembagian shift, dan tema aplikasi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            {isModal && onClose && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="h-8 px-2 rounded-xl text-slate-500 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
            {!readOnly && (
              !isEditing ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  className="h-8 px-3 rounded-xl gap-1.5 text-xs font-bold transition-all cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5" /> Edit Profil &amp; Kop
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCancelEdit}
                    disabled={saving}
                    className="h-8 px-2.5 rounded-xl gap-1 text-xs cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" /> Batal
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveProfile}
                    disabled={saving}
                    className="h-8 px-3 rounded-xl gap-1 text-xs font-bold cursor-pointer"
                  >
                    {saving ? <Loader className="h-3.5 w-3.5 animate-spin mr-1" /> : <Save className="h-3.5 w-3.5 mr-1" />}
                    Simpan
                  </Button>
                </div>
              )
            )}
          </div>
        </div>
      ) : (
        /* Standalone Header (SettingsPage Standalone) */
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">Pengaturan Sekolah</h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Kelola identitas resmi, Kop Surat dinamis, dan alur kerja sistem.</p>
          </div>
          <div>
            {!readOnly && (
              !isEditing ? (
                <Button onClick={() => setIsEditing(true)} className="w-full sm:w-auto flex items-center justify-center gap-1.5 transition-all">
                  <Edit2 className="h-4 w-4" /> Edit Profil & Kop
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={handleCancelEdit} disabled={saving} className="flex-1 sm:flex-none flex items-center justify-center gap-1">
                    <X className="h-4 w-4" /> Batal
                  </Button>
                  <Button onClick={handleSaveProfile} disabled={saving} className="flex-1 sm:flex-none flex items-center justify-center gap-1">
                    {saving ? <Loader className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                    Simpan
                  </Button>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Profil Sekolah & Kop Surat Card */}
      <Card className="shadow-xl shadow-slate-100 dark:shadow-none border border-slate-200/60 dark:border-slate-800 rounded-2xl sm:rounded-3xl overflow-hidden bg-white dark:bg-slate-950">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 p-4 sm:p-6">
          <CardTitle className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl text-indigo-600 dark:text-indigo-400 shrink-0">
              <School className="h-4 w-4" />
            </div>
            Profil Sekolah & Format Dokumen Resmi
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 space-y-6">
          {isEditing ? (
            // ================= EDIT MODE =================
            <div className="space-y-6 animate-fadeIn">
              
              {/* ✨ LIVE PREVIEW KOP SURAT (Dinamis & Real-time) */}
              <div className="p-3.5 sm:p-6 border border-indigo-100 dark:border-indigo-950/60 bg-indigo-50/10 dark:bg-indigo-950/5 rounded-2xl space-y-3 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-[11px] font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-widest flex items-center gap-2">
                    <Eye className="h-4 w-4 text-indigo-500 animate-pulse shrink-0" />
                    Live Preview Kop Surat Dinamis
                  </span>
                  
                  {/* Preview Selector Tabs */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl text-[10px] font-bold self-start sm:self-auto overflow-x-auto max-w-full">
                    <button
                      type="button"
                      onClick={() => setPreviewVariant('portrait')}
                      className={`px-3 py-1.5 rounded-lg transition-all ${previewVariant === 'portrait' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm font-black' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'}`}
                    >
                      A4 Portrait
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewVariant('landscape')}
                      className={`px-3 py-1.5 rounded-lg transition-all ${previewVariant === 'landscape' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm font-black' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'}`}
                    >
                      A4 Landscape
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewVariant('compact')}
                      className={`px-3 py-1.5 rounded-lg transition-all ${previewVariant === 'compact' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm font-black' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'}`}
                    >
                      Thermal Receipt
                    </button>
                  </div>
                </div>

                {/* Paper sheet replica with horizontal scroll wrapper */}
                <div className="p-3 sm:p-6 bg-white dark:bg-slate-950 border border-slate-200/40 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-100 dark:shadow-none overflow-x-auto min-h-[140px] flex items-center justify-start sm:justify-center border-dashed">
                  <div className={`w-full ${previewVariant === 'compact' ? 'max-w-[280px]' : 'min-w-[500px] sm:min-w-[640px]'}`}>
                    <PrintHeader variant={previewVariant} tenantInfo={liveTenantInfo} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {/* School Name & Website */}
                <div className="space-y-4">
                  <div className="grid gap-2">
                    <Label htmlFor="school_name" className="text-xs font-bold text-slate-500 uppercase">Nama Resmi Sekolah</Label>
                    <Input
                      id="school_name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Contoh: SMK NEGERI 1 PLERED"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="website" className="text-xs font-bold text-slate-500 uppercase">Website Resmi</Label>
                    <Input
                      id="website"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="smkn1plered.mysch.id"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="jenjang" className="text-xs font-bold text-slate-500 uppercase">Jenjang Sekolah <span className="text-rose-500">*</span></Label>
                    <select
                      id="jenjang"
                      value={jenjang}
                      onChange={(e) => setJenjang(e.target.value)}
                      className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:placeholder:text-slate-400 dark:focus-visible:ring-slate-300 font-bold text-slate-700 dark:text-slate-300"
                    >
                      <option value="">Pilih Jenjang...</option>
                      <option value="SD">SD (Sekolah Dasar)</option>
                      <option value="MI">MI (Madrasah Ibtidaiyah)</option>
                      <option value="SMP">SMP (Sekolah Menengah Pertama)</option>
                      <option value="MTs">MTs (Madrasah Tsanawiyah)</option>
                      <option value="SMA">SMA (Sekolah Menengah Atas)</option>
                      <option value="MA">MA (Madrasah Aliyah)</option>
                      <option value="SMK">SMK (Sekolah Menengah Kejuruan)</option>
                      <option value="MAK">MAK (Madrasah Aliyah Kejuruan)</option>
                    </select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="kurikulum" className="text-xs font-bold text-slate-500 uppercase">Kurikulum Utama <span className="text-rose-500">*</span></Label>
                    <select
                      id="kurikulum"
                      value={kurikulum}
                      onChange={(e) => setKurikulum(e.target.value)}
                      className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:placeholder:text-slate-400 dark:focus-visible:ring-slate-300 font-bold text-slate-700 dark:text-slate-300"
                    >
                      <option value="MERDEKA">Kurikulum Merdeka</option>
                      <option value="K13" disabled>Kurikulum 2013 (K13) - Belum Didukung</option>
                    </select>
                  </div>
                  {(jenjang === 'SMK' || jenjang === 'MAK') && (
                    <div className="grid gap-2 animate-in fade-in slide-in-from-top-2 duration-300">
                      <Label htmlFor="durasi_smk" className="text-xs font-bold text-slate-500 uppercase flex items-center gap-2">
                        Lama Studi / Durasi SMK <span className="text-rose-500">*</span>
                      </Label>
                      <select
                        id="durasi_smk"
                        value={durasiSmk}
                        disabled={!isEditing}
                        onChange={(e) => setDurasiSmk(e.target.value as '3_TAHUN' | '4_TAHUN')}
                        className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:ring-offset-slate-950 dark:placeholder:text-slate-400 dark:focus-visible:ring-slate-300 font-bold text-slate-700 dark:text-slate-300"
                      >
                        <option value="3_TAHUN">3 Tahun (Tingkat X, XI, XII) — Default</option>
                        <option value="4_TAHUN">4 Tahun (Tingkat X, XI, XII, XIII) — Program 4 Tahun</option>
                      </select>
                      <p className="text-[10px] text-slate-400 leading-tight italic">
                        Pilih 3 Tahun untuk program reguler 3 tahun (kelas XII = Lulus). Pilih 4 Tahun jika menganut program 4 tahun hingga kelas XIII.
                      </p>
                    </div>
                  )}
                </div>

                {/* Domain & Email */}
                <div className="space-y-4">
                  <div className="grid gap-2">
                    <Label htmlFor="domain" className="text-xs font-bold text-slate-500 uppercase">Domain Absenta (Readonly)</Label>
                    <Input id="domain" value={tenant.domain || '-'} disabled className="bg-slate-50 dark:bg-slate-900 text-slate-500 cursor-not-allowed" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="email" className="text-xs font-bold text-slate-500 uppercase">Email Sekolah</Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="smk@sch.id"
                    />
                  </div>
                </div>
              </div>

              {/* Alamat & Kontak */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t pt-4 border-slate-100 dark:border-slate-800">
                <div className="grid gap-2">
                  <Label htmlFor="address" className="text-xs font-bold text-slate-500 uppercase">Alamat Lengkap Sekolah (Untuk Kop)</Label>
                  <Input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Jalan Rawa Sari, Kec. Plered, Kab. Purwakarta, 41162"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="phone" className="text-xs font-bold text-slate-500 uppercase">No. Telepon Resmi</Label>
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(0264) 8315211"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t pt-4 border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Identitas & Wilayah untuk Cetak Biodata
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Data ini digunakan pada halaman Profil Sekolah di cetak biodata rapor.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="grid gap-2">
                    <Label htmlFor="school_nss_nds" className="text-xs font-bold text-slate-500 uppercase">NSS / NDS</Label>
                    <Input
                      id="school_nss_nds"
                      value={nssNds}
                      onChange={(e) => setNssNds(e.target.value)}
                      placeholder="Nomor NSS / NDS"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="school_kelurahan" className="text-xs font-bold text-slate-500 uppercase">Desa / Kelurahan</Label>
                    <Input
                      id="school_kelurahan"
                      value={kelurahan}
                      onChange={(e) => setKelurahan(e.target.value)}
                      placeholder="Contoh: Rawasari"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="school_kecamatan" className="text-xs font-bold text-slate-500 uppercase">Kecamatan</Label>
                    <Input
                      id="school_kecamatan"
                      value={kecamatan}
                      onChange={(e) => setKecamatan(e.target.value)}
                      placeholder="Contoh: Plered"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="school_kabupaten" className="text-xs font-bold text-slate-500 uppercase">Kabupaten / Kota</Label>
                    <Input
                      id="school_kabupaten"
                      value={kabupaten}
                      onChange={(e) => setKabupaten(e.target.value)}
                      placeholder="Contoh: Purwakarta"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="school_provinsi" className="text-xs font-bold text-slate-500 uppercase">Provinsi</Label>
                    <Input
                      id="school_provinsi"
                      value={provinsi}
                      onChange={(e) => setProvinsi(e.target.value)}
                      placeholder="Contoh: Jawa Barat"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="school_kode_pos" className="text-xs font-bold text-slate-500 uppercase">Kode Pos</Label>
                    <Input
                      id="school_kode_pos"
                      value={kodePos}
                      onChange={(e) => setKodePos(e.target.value)}
                      placeholder="Contoh: 41162"
                    />
                  </div>
                </div>
              </div>

              {/* Kepala Sekolah & NIP (Managed dynamically with two-way sync to Struktur Organisasi) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t pt-4 border-slate-100 dark:border-slate-800">
                <div className="grid gap-2">
                  <Label htmlFor="kepala_sekolah" className="text-xs font-bold text-slate-500 uppercase">
                    Nama Kepala Sekolah {isEditing ? '(Pilih Guru)' : '(Readonly)'}
                  </Label>
                  {isEditing ? (
                    <select
                      id="kepala_sekolah"
                      value={selectedGuruId}
                      onChange={(e) => {
                        const guruId = e.target.value;
                        setSelectedGuruId(guruId);
                        const selected = gurus.find((g) => g.id === guruId);
                        if (selected) {
                          setKepalaSekolah(selected.nama_guru);
                          setNipKepala(selected.nip || '-');
                        } else {
                          setKepalaSekolah('');
                          setNipKepala('-');
                        }
                      }}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <option value="">-- Pilih Kepala Sekolah --</option>
                      {gurus.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.nama_guru} {g.nip ? `(NIP. ${g.nip})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      id="kepala_sekolah"
                      value={kepalaSekolah || 'Belum ditugaskan'}
                      disabled
                      className="bg-slate-50 dark:bg-slate-900 text-slate-500 cursor-not-allowed border-slate-200/60 dark:border-slate-800/80 font-bold"
                    />
                  )}
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    {isEditing ? (
                      <span>Pilih Guru dari dropdown untuk menugaskannya langsung sebagai <span className="font-bold text-indigo-600 dark:text-indigo-400">Kepala Sekolah</span>.</span>
                    ) : (
                      <span>
                        Data diambil otomatis berdasarkan penugasan posisi <span className="font-bold text-indigo-600 dark:text-indigo-400">Kepala Sekolah</span> di{' '}
                        <a href="/academic/struktur-organisasi" className="text-indigo-600 dark:text-indigo-400 underline hover:text-indigo-800">
                          Struktur Organisasi
                        </a>.
                      </span>
                    )}
                  </p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="nip_kepala" className="text-xs font-bold text-slate-500 uppercase">NIP Kepala Sekolah (Readonly)</Label>
                  <Input
                    id="nip_kepala"
                    value={nipKepala || '-'}
                    disabled
                    className="bg-slate-50 dark:bg-slate-900 text-slate-500 cursor-not-allowed border-slate-200/60 dark:border-slate-800/80 font-bold"
                  />
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    NIP terikat langsung dengan data Guru yang ditugaskan sebagai Kepala Sekolah di{' '}
                    <a href="/academic/struktur-organisasi" className="text-indigo-600 dark:text-indigo-400 underline hover:text-indigo-800">
                      Struktur Organisasi
                    </a>.
                  </p>
                </div>
              </div>

              {/* URL LOGO */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t pt-4 border-slate-100 dark:border-slate-800">
                <div className="grid gap-2">
                  <Label htmlFor="logo_daerah" className="text-xs font-bold text-slate-500 uppercase">URL Logo Kiri (Logo Pemerintah / Yayasan)</Label>
                  <div className="flex gap-2">
                    <Input
                      id="logo_daerah"
                      value={logoDaerahUrl}
                      onChange={(e) => setLogoDaerahUrl(e.target.value)}
                      placeholder="https://upload.wikimedia.org/wikipedia/.../Logo.svg"
                      disabled={!isEditing}
                      className="flex-1"
                    />
                    <input
                      type="file"
                      ref={logoDaerahInputRef}
                      onChange={handleUploadLogoDaerah}
                      accept="image/*"
                      className="hidden"
                      disabled={!isEditing}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => logoDaerahInputRef.current?.click()}
                      disabled={!isEditing || isUploadingLogoDaerah}
                      className="shrink-0 flex items-center gap-1.5 h-10 px-3 text-xs"
                    >
                      {isUploadingLogoDaerah ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      Unggah
                    </Button>
                  </div>
                  <p className="text-[10px] text-slate-400">Gunakan tautan logo daerah (PNG/SVG) untuk sisi kiri Kop.</p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="logo_sekolah" className="text-xs font-bold text-slate-500 uppercase">URL Logo Kanan (Logo Sekolah)</Label>
                  <div className="flex gap-2">
                    <Input
                      id="logo_sekolah"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="https://..."
                      disabled={!isEditing}
                      className="flex-1"
                    />
                    <input
                      type="file"
                      ref={logoInputRef}
                      onChange={handleUploadLogo}
                      accept="image/*"
                      className="hidden"
                      disabled={!isEditing}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => logoInputRef.current?.click()}
                      disabled={!isEditing || isUploadingLogo}
                      className="shrink-0 flex items-center gap-1.5 h-10 px-3 text-xs"
                    >
                      {isUploadingLogo ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      Unggah
                    </Button>
                  </div>
                  <p className="text-[10px] text-slate-400">Gunakan tautan logo resmi sekolah Anda untuk sisi kanan Kop.</p>
                </div>
              </div>

              {/* DYNAMIC HEADER LINES (KOP SURAT ENGINE - RICH FORMATTER) */}
              <div className="border-t pt-4 border-slate-100 dark:border-slate-800 space-y-4">
                <div>
                  <Label className="text-sm font-black text-slate-800 dark:text-slate-200">
                    Susunan Baris Kop Surat Dinamis & Formatter Teks
                  </Label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Konfigurasi teks secara terpisah per-baris. Setiap baris mendukung format kustom (Jenis Font, Ukuran, Tebal, Miring, dan Garis Bawah). Preview akan merender format Anda secara real-time.
                  </p>
                </div>

                <div className="space-y-4 max-w-3xl">
                  {headerLines.map((line, index) => (
                    <div key={index} className="flex flex-col gap-2.5 p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      
                      {/* Teks Baris Utama */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-400 w-16 shrink-0 text-right pr-2">Baris {index + 1} :</span>
                        <Input
                          value={line.text}
                          onChange={(e) => {
                            const next = [...headerLines];
                            next[index] = { ...line, text: e.target.value };
                            setHeaderLines(next);
                          }}
                          placeholder="Masukkan teks kop surat (misal: DINAS PENDIDIKAN)"
                          className="flex-grow"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          className="text-red-500 hover:text-red-700 hover:bg-red-50 p-2 shrink-0 rounded-xl"
                          onClick={() => {
                            setHeaderLines(headerLines.filter((_, i) => i !== index));
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      {/* Pemformatan Rich Text */}
                      <div className="flex flex-wrap items-center gap-4 pl-16 pt-2 border-t border-slate-200/40 dark:border-slate-800/40 mt-1">
                        
                        {/* Font Family */}
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Font:</span>
                          <select
                            value={line.fontFamily || 'Inter'}
                            onChange={(e) => {
                              const next = [...headerLines];
                              next[index] = { ...line, fontFamily: e.target.value };
                              setHeaderLines(next);
                            }}
                            className="text-[11px] font-semibold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1 text-slate-700 dark:text-slate-300 focus:outline-none"
                            style={{ fontFamily: line.fontFamily || 'Inter' }}
                          >
                            <optgroup label="Sistem (Standard Windows)">
                              <option value="Arial" style={{ fontFamily: 'Arial' }}>Arial</option>
                              <option value="Cambria" style={{ fontFamily: 'Cambria, Georgia, serif' }}>Cambria (Office Formal)</option>
                              <option value="Calibri" style={{ fontFamily: 'Calibri, Candara, Segoe UI, sans-serif' }}>Calibri (Office Modern)</option>
                              <option value="Times New Roman" style={{ fontFamily: 'Times New Roman' }}>Times New Roman</option>
                              <option value="Verdana" style={{ fontFamily: 'Verdana' }}>Verdana</option>
                              <option value="Tahoma" style={{ fontFamily: 'Tahoma' }}>Tahoma</option>
                              <option value="Trebuchet MS" style={{ fontFamily: 'Trebuchet MS' }}>Trebuchet MS</option>
                              <option value="Georgia" style={{ fontFamily: 'Georgia' }}>Georgia</option>
                              <option value="Garamond" style={{ fontFamily: 'Garamond' }}>Garamond</option>
                              <option value="Courier New" style={{ fontFamily: 'Courier New' }}>Courier New</option>
                              <option value="Brush Script MT" style={{ fontFamily: 'Brush Script MT' }}>Brush Script MT (Cursive)</option>
                            </optgroup>
                            <optgroup label="Modern (Google Fonts)">
                              <option value="Inter" style={{ fontFamily: 'Inter' }}>Inter</option>
                              <option value="Outfit" style={{ fontFamily: 'Outfit' }}>Outfit</option>
                              <option value="Montserrat" style={{ fontFamily: 'Montserrat' }}>Montserrat</option>
                              <option value="Roboto" style={{ fontFamily: 'Roboto' }}>Roboto</option>
                            </optgroup>
                          </select>
                        </div>

                        {/* Font Size */}
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Ukuran:</span>
                          <input
                            type="number"
                            min="6"
                            max="36"
                            value={line.fontSize || 12}
                            onChange={(e) => {
                              const next = [...headerLines];
                              next[index] = { ...line, fontSize: Number(e.target.value) };
                              setHeaderLines(next);
                            }}
                            className="w-12 text-[11px] font-semibold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-1.5 py-1 text-slate-700 dark:text-slate-300 text-center focus:outline-none"
                          />
                          <span className="text-[9px] text-slate-400 font-bold">pt</span>
                        </div>

                        {/* Style Buttons (B, I, U) */}
                        <div className="flex items-center gap-1 bg-slate-200/50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-0.5 rounded-lg">
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...headerLines];
                              next[index] = { ...line, bold: !line.bold };
                              setHeaderLines(next);
                            }}
                            className={`px-2.5 py-1 text-xs rounded-md transition-colors font-bold ${
                              line.bold ? 'bg-indigo-600 text-white shadow-sm font-black' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            B
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...headerLines];
                              next[index] = { ...line, italic: !line.italic };
                              setHeaderLines(next);
                            }}
                            className={`px-2.5 py-1 text-xs rounded-md transition-colors italic font-serif ${
                              line.italic ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            I
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...headerLines];
                              next[index] = { ...line, underline: !line.underline };
                              setHeaderLines(next);
                            }}
                            className={`px-2.5 py-1 text-xs rounded-md transition-colors underline ${
                              line.underline ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            U
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  
                  <div className="pt-2 flex justify-start gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setHeaderLines([...headerLines, { text: '', fontSize: 10, bold: true, fontFamily: 'Arial' }])}
                      className="border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
                    >
                      <Plus className="h-4 w-4 mr-1" /> Tambah Baris Kedinasan/Kop
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setHeaderLines([
                        { text: 'PEMERINTAH DAERAH PROVINSI JAWA BARAT', fontSize: 14, bold: true, fontFamily: 'Arial', italic: false, underline: false },
                        { text: 'DINAS PENDIDIKAN', fontSize: 14, bold: true, fontFamily: 'Arial', italic: false, underline: false },
                        { text: 'CABANG DINAS PENDIDIKAN WILAYAH IV', fontSize: 12, bold: true, fontFamily: 'Arial', italic: false, underline: false },
                        { text: name || 'SMK NEGERI 6 JAKARTA', fontSize: 18, bold: true, fontFamily: 'Arial', italic: false, underline: false }
                      ])}
                      className="border-indigo-200 text-indigo-600 hover:bg-indigo-50/50"
                    >
                      <Layers className="h-4 w-4 mr-1" /> Gunakan Preset Jabar Disdik
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            // ================= VIEW MODE =================
            <div className="space-y-6">
              
              {/* ✨ KOP PREVIEW (IN VIEW MODE) */}
              <div className="p-3.5 sm:p-6 border border-slate-100 dark:border-slate-900 bg-slate-50/40 dark:bg-slate-900/10 rounded-2xl shadow-inner space-y-3 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-2">
                    <Eye className="h-4 w-4 text-slate-400 shrink-0" />
                    Pratinjau Kop Surat Resmi
                  </span>
                  
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl text-[10px] font-bold self-start sm:self-auto overflow-x-auto max-w-full">
                    <button
                      type="button"
                      onClick={() => setPreviewVariant('portrait')}
                      className={`px-3 py-1.5 rounded-lg transition-all ${previewVariant === 'portrait' ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400 font-black' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      Portrait
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewVariant('landscape')}
                      className={`px-3 py-1.5 rounded-lg transition-all ${previewVariant === 'landscape' ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400 font-black' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      Landscape
                    </button>
                  </div>
                </div>
                
                {/* Paper sheet replica with horizontal scroll wrapper */}
                <div className="p-3 sm:p-6 bg-white dark:bg-slate-950 border border-slate-200/40 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-100 dark:shadow-none overflow-x-auto min-h-[140px] flex items-center justify-start sm:justify-center border-dashed">
                  <div className={`w-full ${previewVariant === 'compact' ? 'max-w-[280px]' : 'min-w-[500px] sm:min-w-[640px]'}`}>
                    <PrintHeader variant={previewVariant} tenantInfo={liveTenantInfo} />
                  </div>
                </div>
              </div>

              {/* Logo & Subscription Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                {/* Logo Daerah */}
                <div className="flex flex-col items-center justify-center p-4 sm:p-5 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl bg-white dark:bg-slate-950 shadow-xs relative overflow-hidden group">
                  <div className="absolute top-0 left-0 w-1 h-full bg-slate-300 dark:bg-slate-700"></div>
                  <span className="text-[10px] font-bold text-slate-400 mb-2 uppercase tracking-wider">Logo Pemda / Yayasan</span>
                  {logoDaerahUrl ? (
                    <img src={resolveProfilePhotoUrl(logoDaerahUrl)} alt="Logo Pemda" className="h-14 sm:h-16 w-auto object-contain transition-transform group-hover:scale-105" />
                  ) : (
                    <div className="h-14 w-14 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 flex items-center justify-center rounded-xl font-bold text-[10px] text-slate-400">Belum Unggah</div>
                  )}
                </div>

                {/* Logo Sekolah */}
                <div className="flex flex-col items-center justify-center p-4 sm:p-5 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl bg-white dark:bg-slate-950 shadow-xs relative overflow-hidden group">
                  <div className="absolute top-0 left-0 w-1 h-full bg-indigo-500"></div>
                  <span className="text-[10px] font-bold text-slate-400 mb-2 uppercase tracking-wider">Logo Resmi Sekolah</span>
                  {logoUrl ? (
                    <img src={resolveProfilePhotoUrl(logoUrl)} alt="Logo Sekolah" className="h-14 sm:h-16 w-auto object-contain transition-transform group-hover:scale-105" />
                  ) : (
                    <div className="h-14 w-14 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 flex items-center justify-center rounded-xl font-bold text-[10px] text-slate-400">Belum Unggah</div>
                  )}
                </div>

                {/* Status Langganan info (Dinamis dari Database Subscription) */}
                <div className="flex flex-col justify-between p-4 sm:p-5 border border-slate-200/60 dark:border-slate-800/80 rounded-2xl bg-white dark:bg-slate-950 shadow-xs relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500"></div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Paket &amp; Kapasitas</span>
                      <Link to="/service-center" className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
                        Detail →
                      </Link>
                    </div>
                    <p className="text-sm sm:text-base font-black text-slate-800 dark:text-slate-200 truncate">
                      {activePlanName}
                    </p>
                    {subQuery.data?.active_academic_tier && subQuery.data?.active_academic_tier !== 'CORE_PLATFORM' && (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 block mt-0.5">
                        Kapasitas {subQuery.data.active_academic_tier}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Status Lisensi</span>
                    <div>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                        (subQuery.data?.status || tenant.status) === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-900/30' :
                        (subQuery.data?.status || tenant.status) === 'SUSPENDED' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400' :
                        isPendingDeletion ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400' :
                        'bg-slate-50 text-slate-700'
                      }`}>
                        <span className="h-1.5 w-1.5 rounded-full bg-current mr-1.5 animate-pulse"></span>
                        {isPendingDeletion ? 'Dalam Penghapusan' : (subQuery.data?.status || tenant.status)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Detail Sekolah View (Premium Info Cards) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 border-t border-slate-100 dark:border-slate-800 pt-6">
                {/* Alamat */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Alamat Resmi</span>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300 leading-relaxed">{address || '-'}</p>
                  </div>
                </div>

                {/* Email */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-xl shrink-0">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Email Resmi</span>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">{email || '-'}</p>
                  </div>
                </div>

                {/* Telepon */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 rounded-xl shrink-0">
                    <Phone className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">No. Telepon</span>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">{phone || '-'}</p>
                  </div>
                </div>

                {/* Website */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 rounded-xl shrink-0">
                    <Globe className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Website Resmi</span>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">{website || '-'}</p>
                  </div>
                </div>

                {/* Jenjang */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400 rounded-xl shrink-0">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Jenjang Sekolah</span>
                    <p className="text-xs font-black text-indigo-600 dark:text-indigo-400">
                      {tenant.jenjang ? `${tenant.jenjang} (Sekolah Terkonfigurasi)` : (
                        <span className="text-rose-500 italic text-[11px] font-black flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 inline" /> Harap tentukan jenjang!
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Kurikulum */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 rounded-xl shrink-0">
                    <School className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Kurikulum Utama</span>
                    <p className="text-xs font-black text-indigo-600 dark:text-indigo-400">
                      {tenant.kurikulum === 'K13' ? 'Kurikulum 2013 (K13)' : 'Kurikulum Merdeka'}
                    </p>
                  </div>
                </div>

                {/* Kepala Sekolah */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
                    <ShieldAlert className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Kepala Sekolah</span>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {tenant.kepala_sekolah || <span className="text-slate-400 italic">Otomatis dari Struktur</span>}
                    </p>
                  </div>
                </div>

                {/* NIP Kepala Sekolah */}
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                  <div className="p-3 bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 rounded-xl shrink-0">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">NIP Kepala Sekolah</span>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {tenant.nip_kepala || <span className="text-slate-400 italic">Otomatis dari Struktur</span>}
                    </p>
                  </div>
                </div>

                <div className="sm:col-span-2 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-950 p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-indigo-500" />
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      Detail untuk Cetak Biodata Rapor
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-3">
                    {[
                      { label: 'NSS / NDS', value: nssNds },
                      { label: 'Desa / Kelurahan', value: kelurahan },
                      { label: 'Kecamatan', value: kecamatan },
                      { label: 'Kabupaten / Kota', value: kabupaten },
                      { label: 'Provinsi', value: provinsi },
                      { label: 'Kode Pos', value: kodePos },
                    ].map((item) => (
                      <div key={item.label} className="min-w-0">
                        <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          {item.label}
                        </span>
                        <p className="break-words text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {item.value || '-'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 🎨 TEMA WARNA SEKOLAH CARD */}
      <TenantThemeCard
        themeColors={themeColors}
        setThemeColors={setThemeColors}
        hoveredPresetId={hoveredPresetId}
        setHoveredPresetId={setHoveredPresetId}
        savingTheme={savingTheme}
        setSavingTheme={setSavingTheme}
      />

      {/* ⏰ SHIFT & JAM PELAJARAN KBM CARD */}
      <Card className="shadow-xl shadow-slate-100 dark:shadow-none border border-slate-200/60 dark:border-slate-800 rounded-2xl sm:rounded-3xl overflow-hidden bg-white dark:bg-slate-950">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 p-4 sm:p-6">
          <CardTitle className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl text-indigo-600 dark:text-indigo-400 shrink-0">
              <Clock className="h-4 w-4" />
            </div>
            Sistem Operasional Shift &amp; Jam Belajar Mengajar (KBM)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 sm:p-5 border border-slate-100 dark:border-slate-800 rounded-2xl bg-slate-50/30 dark:bg-slate-900/10 gap-4 sm:gap-6">
            <div className="space-y-1 max-w-lg">
              <Label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                Model Operasional Shift Sekolah
              </Label>
              <p className="text-xs text-slate-500 leading-relaxed">
                Tentukan apakah sekolah ini menjalankan <strong>1 Shift (Pagi Saja)</strong> atau <strong>2 Shift (Pagi &amp; Siang)</strong>. Jika 1 shift dipilih, tim Kurikulum akan disajikan antarmuka sederhana dan fokus tanpa kerumitan multi-shift.
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0">
              <button
                type="button"
                disabled={readOnly || savingShiftMode}
                onClick={() => handleShiftModeToggle('SINGLE')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
                  (shiftConfig?.operational_mode || (shiftConfig?.shifts?.length > 1 ? 'MULTI' : 'SINGLE')) === 'SINGLE'
                    ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200",
                  (readOnly || savingShiftMode) && "opacity-70 cursor-not-allowed"
                )}
              >
                {savingShiftMode && (shiftConfig?.operational_mode || (shiftConfig?.shifts?.length > 1 ? 'MULTI' : 'SINGLE')) === 'SINGLE' && (
                  <Loader2 className="w-3 h-3 animate-spin" />
                )}
                1 Shift (Reguler)
              </button>
              <button
                type="button"
                disabled={readOnly || savingShiftMode}
                onClick={() => handleShiftModeToggle('MULTI')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
                  (shiftConfig?.operational_mode || (shiftConfig?.shifts?.length > 1 ? 'MULTI' : 'SINGLE')) === 'MULTI'
                    ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200",
                  (readOnly || savingShiftMode) && "opacity-70 cursor-not-allowed"
                )}
              >
                {savingShiftMode && (shiftConfig?.operational_mode || (shiftConfig?.shifts?.length > 1 ? 'MULTI' : 'SINGLE')) === 'MULTI' && (
                  <Loader2 className="w-3 h-3 animate-spin" />
                )}
                2 Shift (Pagi/Siang)
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ⚖️ PENGATURAN BIMBINGAN KONSELING (BK) CARD */}
      <Card className="shadow-xl shadow-slate-100 dark:shadow-none border border-slate-200/60 dark:border-slate-800 rounded-2xl sm:rounded-3xl overflow-hidden bg-white dark:bg-slate-950">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 p-4 sm:p-6">
          <CardTitle className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2.5">
            <div className="p-2 bg-violet-50 dark:bg-violet-950/40 rounded-xl text-violet-600 dark:text-violet-400 shrink-0">
              <Clock className="h-4 w-4" />
            </div>
            Konfigurasi Modul Bimbingan Konseling (BK)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-6">
          <div className="flex items-start justify-between p-4 sm:p-5 border border-slate-100 dark:border-slate-800 rounded-2xl bg-slate-50/30 dark:bg-slate-900/10 gap-4">
            <div className="space-y-1.5 max-w-lg pr-2">
              <div className="flex flex-wrap items-center gap-2">
                <Label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                  Persetujuan Kepala Sekolah untuk Surat Panggilan
                </Label>
                <Badge variant={requireApproval ? 'warning' : 'success'} className="font-bold text-[9px] uppercase px-2 py-0.5">
                  {requireApproval ? 'Wajib Persetujuan' : 'Bypass'}
                </Badge>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Jika diaktifkan, draf surat panggilan dari Guru BK wajib disetujui Kepala Sekolah melalui modul Surat Keluar sebelum aktif.
              </p>
            </div>
            <Switch
              checked={requireApproval}
              onCheckedChange={async (checked) => {
                setRequireApproval(checked);
                const toastId = toast.loading('Menyimpan pengaturan BK...');
                try {
                  await saveSystemConfig({
                    bpbk_summons_require_principal_approval: checked
                  });
                  toast.success('Pengaturan alur BK berhasil diperbarui!', { id: toastId });
                } catch (err: any) {
                  toast.error(err.message || 'Gagal menyimpan pengaturan', { id: toastId });
                  setRequireApproval(!checked);
                }
              }}
            />
          </div>
        </CardContent>
      </Card>

      {/* Danger Zone Card */}
      <Card className="border-red-200 dark:border-red-950 bg-red-50/10 dark:bg-red-950/5 shadow-lg rounded-2xl sm:rounded-3xl overflow-hidden">
        <CardHeader className="p-4 sm:p-6 border-b border-red-100/50 dark:border-red-900/20 bg-red-50/30 dark:bg-red-950/10">
          <CardTitle className="flex items-center text-sm sm:text-base font-bold text-red-700 dark:text-red-400 gap-2.5">
            <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-xl text-red-600 dark:text-red-400 shrink-0">
              <ShieldAlert className="h-4 w-4" />
            </div>
            Danger Zone
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-6">
          {isPendingDeletion ? (
             <div className="space-y-4">
                <Alert className="bg-white dark:bg-gray-800 border-red-200">
                    <Clock className="h-4 w-4 text-red-600 animate-spin" />
                    <AlertTitle className="text-red-600 font-bold">Penghapusan Dijadwalkan</AlertTitle>
                    <AlertDescription className="text-red-600 text-xs">
                        Akun ini dijadwalkan untuk dihapus permanen dalam <strong>{retentionDays} hari</strong>. 
                        Semua data akan hilang dan tidak dapat dipulihkan setelah periode ini berakhir.
                    </AlertDescription>
                </Alert>
                <div className="flex justify-end">
                    <Button 
                        variant="outline" 
                        className="w-full sm:w-auto border-green-600 text-green-600 hover:bg-green-50 hover:text-green-700"
                        onClick={handleCancelDeletion}
                    >
                        <XCircle className="h-4 w-4 mr-2" />
                        Batalkan Penghapusan
                    </Button>
                </div>
             </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed">
                Jika Anda ingin berhenti menggunakan layanan ini, Anda dapat mengajukan permohonan penghapusan akun.
                Data Anda akan disimpan selama 30 hari sebelum dihapus secara permanen (Retention Period).
              </p>
              <div className="flex justify-end">
                <Button 
                    variant="danger" 
                    onClick={handleRequestDeletion}
                    disabled={isEditing}
                    className="w-full sm:w-auto"
                >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Ajukan Penghapusan Akun
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export const TenantSettings = TenantSettingsView;
export default TenantSettingsView;

/* ─────────────────────────────────────────────────────────
   TenantThemeCard — Komponen Preset Warna untuk Tenant Admin
───────────────────────────────────────────────────────── */

interface ThemeColors {
  primary_color: string;
  secondary_color: string;
  accent_color: string;
}

interface TenantThemeCardProps {
  themeColors: ThemeColors;
  setThemeColors: React.Dispatch<React.SetStateAction<ThemeColors>>;
  hoveredPresetId: string | null;
  setHoveredPresetId: React.Dispatch<React.SetStateAction<string | null>>;
  savingTheme: boolean;
  setSavingTheme: React.Dispatch<React.SetStateAction<boolean>>;
}

interface ColorPreset {
  id: string;
  name: string;
  emoji: string;
  primary: string;
  secondary: string;
  accent: string;
}

const THEME_PRESETS: ColorPreset[] = [
  { id: 'royal-blue',   name: 'Royal Blue',    emoji: '🔵', primary: '#2563EB', secondary: '#1d4ed8', accent: '#3b82f6' },
  { id: 'deep-purple',  name: 'Deep Purple',   emoji: '🟣', primary: '#7c3aed', secondary: '#6d28d9', accent: '#a855f7' },
  { id: 'rose-red',     name: 'Rose Red',      emoji: '🩷', primary: '#e11d48', secondary: '#be123c', accent: '#f43f5e' },
  { id: 'emerald',      name: 'Emerald Green', emoji: '🟢', primary: '#059669', secondary: '#047857', accent: '#10b981' },
  { id: 'teal-ocean',   name: 'Teal Ocean',    emoji: '🩵', primary: '#0891b2', secondary: '#0e7490', accent: '#22d3ee' },
  { id: 'amber-gold',   name: 'Amber Gold',    emoji: '🟠', primary: '#d97706', secondary: '#b45309', accent: '#f59e0b' },
  { id: 'pink-coral',   name: 'Pink Coral',    emoji: '🌸', primary: '#db2777', secondary: '#be185d', accent: '#ec4899' },
  { id: 'forest-green', name: 'Forest Green',  emoji: '🌿', primary: '#16a34a', secondary: '#15803d', accent: '#22c55e' },
  { id: 'navy-slate',   name: 'Navy Slate',    emoji: '🌊', primary: '#334155', secondary: '#1e293b', accent: '#64748b' },
  { id: 'crimson',      name: 'Crimson',       emoji: '🔴', primary: '#dc2626', secondary: '#b91c1c', accent: '#ef4444' },
  { id: 'sunshine',     name: 'Sunshine',      emoji: '🟡', primary: '#ca8a04', secondary: '#a16207', accent: '#eab308' },
  { id: 'ice-cyan',     name: 'Ice Cyan',      emoji: '🧊', primary: '#0284c7', secondary: '#0369a1', accent: '#38bdf8' },
];

function getActivePreset(colors: ThemeColors): string | null {
  return THEME_PRESETS.find(
    (p) =>
      p.primary.toLowerCase() === (colors.primary_color || '').toLowerCase() &&
      p.secondary.toLowerCase() === (colors.secondary_color || '').toLowerCase() &&
      p.accent.toLowerCase() === (colors.accent_color || '').toLowerCase()
  )?.id ?? null;
}

const TenantThemeCard: React.FC<TenantThemeCardProps> = ({
  themeColors,
  setThemeColors,
  hoveredPresetId,
  setHoveredPresetId,
  savingTheme,
  setSavingTheme,
}) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const activePresetId = getActivePreset(themeColors);

  const applyPreset = (preset: ColorPreset) => {
    setThemeColors({
      primary_color: preset.primary,
      secondary_color: preset.secondary,
      accent_color: preset.accent,
    });
  };

  const applyRandom = () => {
    const pool = THEME_PRESETS.filter((p) => p.id !== activePresetId);
    applyPreset(pool[Math.floor(Math.random() * pool.length)]);
  };

  const handleSaveTheme = async () => {
    setSavingTheme(true);
    try {
      await saveSystemConfig({
        tenant_id: user?.tenant_id,
        primary_color: themeColors.primary_color,
        secondary_color: themeColors.secondary_color,
        accent_color: themeColors.accent_color,
      });

      // 1. Update localStorage cache agar ThemeProvider tidak reset ke warna lama
      try {
        const raw = localStorage.getItem('active_system_config');
        const existing = raw ? JSON.parse(raw) : {};
        const updated = {
          ...existing,
          primary_color: themeColors.primary_color,
          secondary_color: themeColors.secondary_color,
          accent_color: themeColors.accent_color,
        };
        localStorage.setItem('active_system_config', JSON.stringify(updated));
      } catch { /* ignore */ }

      // 2. Apply ke DOM via applyBrandingFromConfig (bukan langsung setProperty)
      //    agar semua logika dark-mode-awareness dihormati
      applyBrandingFromConfig({
        primary_color: themeColors.primary_color,
        secondary_color: themeColors.secondary_color,
        accent_color: themeColors.accent_color,
      });

      // 3. Invalidate React Query cache agar semua hook useSystemConfig re-fetch
      queryClient.invalidateQueries({ queryKey: ['system-config'] });

      toast.success('Tema warna sekolah berhasil disimpan! 🎨');
    } catch (err) {
      toast.error('Gagal menyimpan tema warna.');
    } finally {
      setSavingTheme(false);
    }
  };

  // Preview: hovered preset takes priority over saved colors
  const previewPrimary   = hoveredPresetId
    ? (THEME_PRESETS.find(p => p.id === hoveredPresetId)?.primary   ?? themeColors.primary_color)
    : themeColors.primary_color;
  const previewSecondary = hoveredPresetId
    ? (THEME_PRESETS.find(p => p.id === hoveredPresetId)?.secondary ?? themeColors.secondary_color)
    : themeColors.secondary_color;
  const previewAccent    = hoveredPresetId
    ? (THEME_PRESETS.find(p => p.id === hoveredPresetId)?.accent    ?? themeColors.accent_color)
    : themeColors.accent_color;

  return (
    <Card className="shadow-xl shadow-slate-100 dark:shadow-none border border-slate-200/60 dark:border-slate-800 rounded-2xl sm:rounded-3xl overflow-hidden bg-white dark:bg-slate-950">
      <CardHeader className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 p-4 sm:p-6">
        <CardTitle className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2.5">
          <div className="p-2 bg-primary/10 rounded-xl text-primary shrink-0">
            <Palette className="h-4 w-4" />
          </div>
          Tema Warna Aplikasi Sekolah
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 sm:p-6 space-y-5 sm:space-y-6">

        {/* Header row */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">Pilih Preset Warna</p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              Warna ini akan diterapkan di seluruh tampilan aplikasi untuk sekolah Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={applyRandom}
            className="h-8 px-3 text-xs font-bold flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 hover:border-solid hover:border-primary hover:text-primary transition-all text-slate-500 cursor-pointer"
          >
            <Shuffle size={13} />
            Acak Tema
          </button>
        </div>

        {/* Preset Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 sm:gap-2.5">
          {THEME_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                onMouseEnter={() => setHoveredPresetId(preset.id)}
                onMouseLeave={() => setHoveredPresetId(null)}
                title={preset.name}
                className={cn(
                  'relative flex flex-col items-center gap-1.5 p-2 sm:p-2.5 rounded-xl border-2 text-[10px] font-bold transition-all duration-150 cursor-pointer select-none',
                  isActive
                    ? 'border-slate-800 dark:border-white shadow-md scale-105'
                    : 'border-transparent hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-sm'
                )}
                style={{ background: isActive ? preset.primary + '15' : undefined }}
              >
                <div className="flex gap-0.5">
                  <span className="w-4 sm:w-5 h-4 sm:h-5 rounded-l-full border border-white/30 shadow-sm" style={{ backgroundColor: preset.primary }} />
                  <span className="w-4 sm:w-5 h-4 sm:h-5 border-y border-white/30 shadow-sm"              style={{ backgroundColor: preset.secondary }} />
                  <span className="w-4 sm:w-5 h-4 sm:h-5 rounded-r-full border border-white/30 shadow-sm" style={{ backgroundColor: preset.accent }} />
                </div>
                <span className="text-slate-600 dark:text-slate-400 leading-tight text-center truncate w-full">
                  {preset.emoji} {preset.name}
                </span>
                {isActive && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-slate-800 dark:bg-white flex items-center justify-center shadow">
                    <Check size={9} className="text-white dark:text-slate-900" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Live Preview Banner */}
        <div
          className="rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 sm:gap-4 shadow-sm transition-all duration-300 overflow-hidden relative"
          style={{ background: `linear-gradient(135deg, ${previewPrimary}, ${previewSecondary})` }}
        >
          <div className="absolute -top-8 -right-8 w-32 h-32 rounded-full opacity-20 blur-2xl" style={{ backgroundColor: previewAccent }} />
          <div className="relative z-10 space-y-0.5">
            <p className="text-xs font-black text-white/90 uppercase tracking-wider">Pratinjau Tema Sekolah</p>
            <p className="text-[10px] text-white/70 font-medium">Warna ini akan tampil di seluruh dashboard &amp; modul aplikasi</p>
          </div>
          <div className="relative z-10 flex items-center gap-2 shrink-0">
            <span
              className="px-2.5 py-1 rounded-full text-[10px] font-black border border-white/30"
              style={{ backgroundColor: previewAccent + '33', color: '#fff' }}
            >
              Aktif
            </span>
            <span
              className="w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black"
              style={{ backgroundColor: previewAccent, color: '#fff' }}
            >
              AB
            </span>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end pt-1">
          <Button
            type="button"
            onClick={handleSaveTheme}
            disabled={savingTheme}
            className="w-full sm:w-auto flex items-center justify-center gap-2 font-bold cursor-pointer"
          >
            {savingTheme ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Save size={15} />
            )}
            {savingTheme ? 'Menyimpan...' : 'Simpan Tema Warna'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
