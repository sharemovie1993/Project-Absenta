import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchActiveSystemConfig } from '@/services/systemConfig';
import { Button, Input, Checkbox, Modal, ModalFooter, Card, Badge } from '@/components/ui';
import toast from 'react-hot-toast';
import { registerTenant, inspectInitialBundle, restoreInitialBundle, getTurnstileConfig, type MigrationManifest } from '@/api/auth.api';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';
import { 
  Loader2, 
  CheckCircle2, 
  ArrowRight, 
  Check, 
  X, 
  Info, 
  School, 
  ShieldCheck, 
  Globe, 
  Lock, 
  PenLine,
  Scale,
  Eye,
  EyeOff,
  BookOpen,
  UserCheck as UserCheckIcon,
  CreditCard,
  LogIn,
  RefreshCw,
  ArrowLeft,
  UserPlus,
  Mail,
  Sparkles,
  Gavel,
  UploadCloud,
  FolderArchive,
  FileArchive,
  Database,
  AlertTriangle,
  Copy
} from 'lucide-react';

import { motion, AnimatePresence } from 'framer-motion';
import axiosInstance from '@/lib/axiosInstance';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useDebounce } from '@/hooks/useDebounce';

import { MAIN_DOMAIN } from '@/config/env-config';
import { SearchableSelect } from '@/components/ui/SearchableSelect';

type NpsnLookupResult = {
  source: 'cache' | 'kemendik' | 'registered';
  data: {
    npsn: string;
    nama: string;
    jenjang?: string | null;
    akreditasi?: string | null;
    alamat?: string | null;
    kota?: string | null;
    provinsi?: string | null;
    telepon?: string | null;
    email?: string | null;
    website?: string | null;
    kepala_sekolah?: string | null;
  };
  is_registered?: boolean;
  registered_info?: {
    tenant_name: string;
    admin_name: string;
    admin_contact: string;
  };
};

const RegisterTenant = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isSingleTenant, setIsSingleTenant] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  useEffect(() => {
    getTurnstileConfig()
      .then((res) => {
        if (res?.enabled && res?.siteKey) setTurnstileSiteKey(res.siteKey);
      })
      .catch(() => {});
  }, []);

  // UniFi/Omada Style Migration State
  const [registrationMode, setRegistrationMode] = useState<'fresh' | 'restore'>('fresh');
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreManifest, setRestoreManifest] = useState<MigrationManifest | null>(null);
  const [isInspectingBundle, setIsInspectingBundle] = useState(false);
  const [isRestoringBundle, setIsRestoringBundle] = useState(false);
  const [bundleRestoreProgress, setBundleRestoreProgress] = useState(0);
  const [bundleRestoreStep, setBundleRestoreStep] = useState<'upload' | 'preview' | 'restoring' | 'completed'>('upload');
  const [bundleDragActive, setBundleDragActive] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'original' | 'clone'>('original');
  const [cloneSubdomain, setCloneSubdomain] = useState('');
  const [cloneName, setCloneName] = useState('');
  const [restoreResult, setRestoreResult] = useState<{ targetSubdomain?: string; targetName?: string; isCloned?: boolean; redirect_url?: string } | null>(null);
  const bundleInputRef = useRef<HTMLInputElement>(null);

  const handleBundleFile = async (selectedFile: File) => {
    if (!selectedFile.name.endsWith('.absenta') && !selectedFile.name.endsWith('.zip')) {
      toast.error('Format berkas harus berekstensi .absenta atau .zip');
      return;
    }
    setRestoreFile(selectedFile);
    setIsInspectingBundle(true);
    try {
      const res = await inspectInitialBundle(selectedFile);
      if (res.success && res.data) {
        setRestoreManifest(res.data);
        const baseSub = (res.data.source_tenant?.subdomain || 'sekolah').toLowerCase().replace(/[^a-z0-9-]/g, '');
        setCloneSubdomain(`${baseSub || 'tenant'}-demo`);
        setCloneName(`${res.data.source_tenant?.name || 'Sekolah'} (Demo)`);
        setRestoreMode('original');
        setRestoreResult(null);
        setBundleRestoreStep('preview');
        toast.success('Berkas cadangan terverifikasi!');
      } else {
        toast.error(res.message || 'Berkas cadangan tidak valid');
        setRestoreFile(null);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err.message || 'Gagal membaca berkas cadangan');
      setRestoreFile(null);
    } finally {
      setIsInspectingBundle(false);
    }
  };

  const handleExecuteBundleRestore = async () => {
    if (!restoreFile || !restoreManifest) return;

    if (restoreMode === 'clone') {
      const cleanSub = cloneSubdomain.trim().toLowerCase();
      const cleanName = cloneName.trim();
      const sourceSub = (restoreManifest.source_tenant?.subdomain || '').trim().toLowerCase();

      if (!cleanSub || !/^[a-z0-9-]+$/.test(cleanSub)) {
        toast.error('Subdomain kloning hanya boleh berisi huruf kecil, angka, dan tanda hubung (-)');
        return;
      }
      if (sourceSub && cleanSub === sourceSub) {
        toast.error(`Subdomain kloning harus berbeda dari subdomain asal (${sourceSub})`);
        return;
      }
      if (!cleanName) {
        toast.error('Nama sekolah kloning/demo wajib diisi');
        return;
      }
    }

    setIsRestoringBundle(true);
    setBundleRestoreStep('restoring');
    setBundleRestoreProgress(15);

    const timer = setInterval(() => {
      setBundleRestoreProgress(prev => (prev < 85 ? prev + Math.floor(Math.random() * 8) + 2 : prev));
    }, 600);

    try {
      const res = await restoreInitialBundle(restoreFile, {
        cloneMode: restoreMode === 'clone',
        targetSubdomain: restoreMode === 'clone' ? cloneSubdomain.trim().toLowerCase() : undefined,
        targetName: restoreMode === 'clone' ? cloneName.trim() : undefined,
      });
      clearInterval(timer);
      setBundleRestoreProgress(100);
      if (res.success) {
        setRestoreResult(res.data);
        setBundleRestoreStep('completed');
        toast.success(restoreMode === 'clone' ? 'Kloning tenant berhasil!' : 'Pemulihan sistem berhasil!');
      } else {
        toast.error(res.message || 'Pemulihan gagal');
        setBundleRestoreStep('preview');
      }
    } catch (err: any) {
      clearInterval(timer);
      toast.error(err?.response?.data?.message || err.message || 'Gagal memulihkan sistem dari berkas cadangan');
      setBundleRestoreStep('preview');
    } finally {
      setIsRestoringBundle(false);
    }
  };


  useEffect(() => {
    const checkPreset = async () => {
      try {
        const res = await axiosInstance.get('/auth/registration-preset');
        if (res.data?.success) {
          const preset = res.data.data;
          if (preset.is_single_tenant) {
            if (preset.is_registered) {
              toast.error('Registrasi sekolah sudah selesai dilakukan untuk server ini.');
              navigate('/login');
              return;
            }
            setIsSingleTenant(true);
            setFormData(prev => ({
              ...prev,
              tenant_name: preset.school_name || '',
              tenant_domain: preset.subdomain || '',
              npsn: preset.npsn || prev.npsn,
              admin_phone: preset.operator_phone || prev.admin_phone
            }));
            setDomainStatus('available');
            setDomainEdited(true);
            if (preset.npsn) {
              setNpsnStatus('found');
              setNpsnMessage(preset.school_name);
            }
          }
        }
      } catch (err: any) {
        console.warn('[RegistrationPreset] Gagal memuat data awal:', err.message);
      }
    };
    checkPreset();
  }, []);


  // Extract plan_id from URL query params
  const { planIdFromQuery, cycleFromQuery } = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return {
      planIdFromQuery: params.get('planId') || params.get('plan_id'),
      cycleFromQuery: parseInt(params.get('cycle') || '1', 10)
    };
  }, [location.search]);


  const { data: systemConfig } = useQuery({
    queryKey: ['system-config', 'active', 'public'],
    queryFn: fetchActiveSystemConfig,
  });

  const appName = systemConfig?.app_name || 'Sistem Absensi';

  // Fetch Academic Tier plans dynamically from API (no auth required)
  const { data: academicTierPlans, isLoading: academicPlansLoading } = useQuery({
    queryKey: ['academic-tier-plans'],
    queryFn: async () => {
      const res = await axiosInstance.get('/billing/plans/academic-tiers');
      return (res.data?.data || []) as Array<{
        id: string;
        code: string;
        name: string;
        size_label: string | null;
        max_user: number | null;
        description: string | null;
      }>;
    },
    staleTime: 1000 * 60 * 10, // cache 10 menit
    retry: 1,
  });

  // Fallback static tiers jika API gagal
  const STATIC_TIERS = [
    { id: 'ACADEMIC_MICRO_TAHUNAN', size_label: 'Micro', max_user: 100 },
    { id: 'ACADEMIC_SMALL_TAHUNAN', size_label: 'Small', max_user: 300 },
    { id: 'ACADEMIC_MEDIUM_TAHUNAN', size_label: 'Medium', max_user: 600 },
    { id: 'ACADEMIC_LARGE_TAHUNAN', size_label: 'Large', max_user: 1200 },
    { id: 'ACADEMIC_ENTERPRISE_TAHUNAN', size_label: 'Enterprise', max_user: null },
  ];
  const tierOptions = (academicTierPlans && academicTierPlans.length > 0) ? academicTierPlans : STATIC_TIERS;
  
  const [formData, setFormData] = useState({
    tenant_name: '',
    tenant_domain: '',
    npsn: '',
    alamat: '',
    admin_full_name: '',
    admin_email: '',
    admin_password: '',
    confirm_password: '', // Added for consistency
    admin_phone: '',
    agreedToTerms: false,
    academic_tier: ''
  });

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [npsnLoading, setNpsnLoading] = useState(false);
  const [npsnStatus, setNpsnStatus] = useState<'idle' | 'checking' | 'found' | 'not_found' | 'error'>('idle');
  const [npsnMessage, setNpsnMessage] = useState('');
  const [domainEdited, setDomainEdited] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [existingRegistration, setExistingRegistration] = useState<NpsnLookupResult['registered_info'] | null>(null);
  const [showLegalModal, setShowLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const [showPasswordInSuccess, setShowPasswordInSuccess] = useState(false);

  const [emailStatus, setEmailStatus] = useState<'idle' | 'checking' | 'available' | 'unavailable' | 'error'>('idle');
  const [domainStatus, setDomainStatus] = useState<'idle' | 'checking' | 'available' | 'unavailable' | 'error'>('idle');
  
  const debouncedEmail = useDebounce(formData.admin_email, 800);
  const debouncedDomain = useDebounce(formData.tenant_domain, 800);

  useEffect(() => {
    if (isSingleTenant) return;
    if (!domainEdited && formData.tenant_name) {
      const slug = formData.tenant_name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
      setFormData(prev => ({ ...prev, tenant_domain: slug }));
    }
  }, [formData.tenant_name, domainEdited, isSingleTenant]);

  const validateField = (name: string, value: any) => {
    let error = '';
    switch (name) {
      case 'tenant_domain':
        if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value)) error = 'Format subdomain tidak valid.';
        break;
      case 'admin_email':
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) error = 'Format email tidak valid.';
        break;
      case 'admin_phone':
        if (!/^(\+62|62|0)8[1-9][0-9]{6,11}$/.test(String(value).replace(/[- ]/g, ''))) error = 'Nomor telepon tidak valid.';
        break;
      case 'admin_password':
        if (value.length < 8) error = 'Minimal 8 karakter.';
        break;
      case 'confirm_password':
        if (value !== formData.admin_password) error = 'Kata sandi tidak cocok.';
        break;
      case 'npsn':
        if (!/^\d{8}$/.test(value)) error = 'Harus 8 digit angka.';
        break;
    }
    setErrors(prev => ({ ...prev, [name]: error }));
    return error;
  };

  const checkEmailAvailable = async (email: string) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    setEmailStatus('checking');
    try {
      const res = await axiosInstance.get<{ success: boolean; available: boolean }>(`/auth/check-email`, { params: { email } });
      if (res.data.success) {
        if (res.data.available) setEmailStatus('available');
        else {
          setEmailStatus('unavailable');
          setErrors(prev => ({ ...prev, admin_email: 'Email sudah terdaftar.' }));
        }
      }
    } catch { setEmailStatus('error'); }
  };

  const checkDomainAvailable = async (domain: string) => {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain)) return;
    setDomainStatus('checking');
    try {
      const res = await axiosInstance.get<{ success: boolean; message: string; data: { available: boolean } }>(`/auth/check-domain`, { params: { domain } });
      if (res.data.success) {
        if (res.data.data.available) {
          setDomainStatus('available');
          setErrors(prev => {
            const next = { ...prev };
            delete next.tenant_domain;
            return next;
          });
        } else {
          setDomainStatus('unavailable');
          setErrors(prev => ({ ...prev, tenant_domain: res.data.message || 'Subdomain sudah digunakan.' }));
        }
      }
    } catch { 
      setDomainStatus('error'); 
    }
  };

  useEffect(() => {
    if (debouncedEmail && !errors.admin_email) checkEmailAvailable(debouncedEmail);
  }, [debouncedEmail]);

  useEffect(() => {
    if (isSingleTenant) return;
    if (debouncedDomain && !errors.tenant_domain) {
      checkDomainAvailable(debouncedDomain);
    }
  }, [debouncedDomain, isSingleTenant]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;
    setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    validateField(name, value);
    if (name === 'tenant_domain') {
      setDomainEdited(true);
      setDomainStatus('idle');
    }
    if (name === 'npsn') {
       if (value.length >= 8) checkNpsn(value);
       else { setNpsnStatus('idle'); setNpsnMessage(''); }
    }
    if (name === 'admin_email') { setEmailStatus('idle'); }
  };

  const checkNpsn = async (npsn: string) => {
    if (!npsn || npsn.length < 8 || npsnLoading) return;
    setNpsnLoading(true); setNpsnStatus('checking'); setNpsnMessage('');
    try {
      const res = await axiosInstance.get<{ success: boolean; data: NpsnLookupResult }>(`/sekolah/lookup-npsn/${npsn}`);
      if (res.data?.success && res.data?.data) {
        const result = res.data.data;
        if (result.is_registered && result.registered_info) {
           setNpsnStatus('error'); setExistingRegistration(result.registered_info);
           setNpsnMessage('Sekolah Sudah Terdaftar');
           return;
        }
        setExistingRegistration(null);
        setNpsnStatus('found');
        setNpsnMessage(result.data.nama);
        setFormData(prev => ({
          ...prev,
          tenant_name: result.data.nama,
          alamat: result.data.alamat || prev.alamat,
          tenant_domain: isSingleTenant 
            ? prev.tenant_domain 
            : (!domainEdited ? result.data.nama.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) : prev.tenant_domain)
        }));
        toast.success('Data sekolah ditemukan!');
      } else {
        setNpsnStatus('not_found');
        setNpsnMessage('Sekolah tidak ditemukan');
      }
    } catch { setNpsnStatus('not_found'); setNpsnMessage('Data tidak ditemukan'); }
    finally { setNpsnLoading(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.academic_tier) {
      toast.error('Silakan pilih kapasitas jumlah siswa aktif sekolah Anda terlebih dahulu.');
      return;
    }
    if (turnstileSiteKey && !turnstileToken) {
      toast.error('Harap selesaikan verifikasi keamanan (Cloudflare Turnstile) terlebih dahulu.');
      return;
    }
    if (Object.values(errors).some(err => err !== '')) { toast.error('Mohon perbaiki kesalahan pada form.'); return; }
    if (!formData.agreedToTerms) { toast.error('Anda harus menyetujui Syarat & Ketentuan.'); return; }
    
    // Open confirmation summary modal
    setShowConfirmModal(true);
  };

  const handleConfirmSubmit = async () => {
    setShowConfirmModal(false);
    setLoading(true);
    try {
      await registerTenant({
        ...formData,
        tenant_domain: formData.tenant_domain.toLowerCase().replace(/[^a-z0-9-]/g, ''),
        plan_id: planIdFromQuery || undefined,
        billing_cycle_months: cycleFromQuery || 1,
        absensi_mode: 'MULTI_SESI',
        turnstile_token: turnstileToken || undefined,
      });
      toast.success('Registrasi berhasil! Silakan cek email Anda.');
      setIsSuccess(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Gagal registrasi');
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
    } finally { setLoading(false); }
  };

  const containerVariants = {
    hidden: { opacity: 0, x: 20 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.6, ease: "easeOut" as any } }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 10 },
    visible: { opacity: 1, y: 0 }
  };

  return (
    <div className="flex flex-col min-h-screen bg-white dark:bg-slate-950 font-sans selection:bg-blue-100 overflow-x-hidden">
      <Navbar />
      
      <main className="flex-grow flex flex-col lg:flex-row pt-16 lg:pt-0">
        {/* Left Side: Immersive Hero */}
        <div className="w-full lg:w-[40%] xl:w-[35%] bg-slate-900 text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between relative overflow-hidden min-h-[35vh] lg:min-h-screen">
           <div className="absolute inset-0 bg-mesh opacity-20 pointer-events-none" />
           <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-br from-blue-600/20 to-transparent pointer-events-none" />
           
           <div className="relative z-10 pt-8 lg:pt-24">
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-md">
                 <div className="w-14 h-14 rounded-xl bg-white/10 backdrop-blur-xl flex items-center justify-center mb-6 border border-white/20 shadow-2xl">
                    <School className="w-8 h-8 text-blue-400" />
                 </div>
                 <h1 className="text-4xl lg:text-5xl font-black mb-6 leading-tight tracking-tight">
                    Transformasi <span className="text-blue-400">Digital</span> Institusi Anda.
                 </h1>
                 <p className="text-lg text-slate-400 leading-relaxed mb-10">
                    Bawa sekolah Anda ke ekosistem yang transparan, aman, dan memudahkan manajemen akademik harian.
                 </p>

                 <div className="space-y-6 hidden sm:block">
                    {[
                      { icon: <ShieldCheck className="w-5 h-5" />, title: "Infrastruktur Aman", desc: "Data terenkripsi tingkat militer." },
                      { icon: <Globe className="w-5 h-5" />, title: "Subdomain Eksklusif", desc: "Akses personal untuk institusi Anda." }
                    ].map((feat, i) => (
                      <div key={i} className="flex gap-4">
                         <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center shrink-0 border border-white/10">{feat.icon}</div>
                         <div>
                            <h4 className="font-bold text-sm text-white">{feat.title}</h4>
                            <p className="text-xs text-slate-500">{feat.desc}</p>
                         </div>
                      </div>
                    ))}
                 </div>
              </motion.div>
           </div>
        </div>

        {/* Right Side: Registration Form */}
        <div className="flex-grow bg-slate-50 dark:bg-slate-950 p-4 sm:p-8 lg:p-10 flex items-start justify-center overflow-y-auto pt-20 lg:pt-10">
           <motion.div 
             variants={containerVariants}
             initial="hidden"
             animate="visible"
             className="w-full max-w-4xl"
           >
              <Card className="rounded-3xl overflow-hidden border-0 shadow-2xl shadow-slate-200/50 dark:shadow-none bg-white dark:bg-slate-900">
                 <div className="p-6 sm:p-10">
                    <AnimatePresence mode="wait">
                       {!isSuccess ? (
                        <motion.div
                          key="form"
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                        >
                           {/* UniFi / Omada Style Dual Choice Header */}
                           <div className="flex p-1.5 mb-8 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
                             <button
                               type="button"
                               onClick={() => setRegistrationMode('fresh')}
                               className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                                 registrationMode === 'fresh'
                                   ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                                   : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                               }`}
                             >
                               <School className="w-4 h-4" />
                               Setup Sekolah Baru
                             </button>
                             <button
                               type="button"
                               onClick={() => setRegistrationMode('restore')}
                               className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                                 registrationMode === 'restore'
                                   ? 'bg-blue-600 text-white shadow-sm'
                                   : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                               }`}
                             >
                               <FolderArchive className="w-4 h-4" />
                               Pulihkan dari Backup (.absenta)
                             </button>
                           </div>

                           {registrationMode === 'restore' ? (
                             <div className="space-y-6">
                               <div className="mb-6">
                                 <h2 className="text-2xl font-black text-slate-900 dark:text-white mb-2 tracking-tight">
                                   Pulihkan Sistem dari Berkas Cadangan
                                 </h2>
                                 <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                                   Pindahkan seluruh data sekolah, akun pengguna, riwayat presensi, dan berkas foto dari server lama ke server ini dengan 1 klik.
                                 </p>
                               </div>

                               {bundleRestoreStep === 'upload' && (
                                 <div className="space-y-4">
                                   <div
                                     onDragOver={(e) => { e.preventDefault(); setBundleDragActive(true); }}
                                     onDragLeave={() => setBundleDragActive(false)}
                                     onDrop={(e) => {
                                       e.preventDefault();
                                       setBundleDragActive(false);
                                       if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                                         handleBundleFile(e.dataTransfer.files[0]);
                                       }
                                     }}
                                     onClick={() => !isInspectingBundle && bundleInputRef.current?.click()}
                                     className={`border-2 border-dashed rounded-3xl p-12 text-center cursor-pointer transition-all duration-200 flex flex-col items-center justify-center gap-4 ${
                                       bundleDragActive 
                                         ? 'border-blue-500 bg-blue-500/10 scale-[1.01]' 
                                         : 'border-slate-200 dark:border-slate-800 hover:border-blue-400 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                                     }`}
                                   >
                                     <input
                                       ref={bundleInputRef}
                                       type="file"
                                       accept=".absenta,.zip"
                                       className="hidden"
                                       onChange={(e) => e.target.files?.[0] && handleBundleFile(e.target.files[0])}
                                     />
                                     <div className="w-16 h-16 rounded-2xl bg-blue-500/10 text-blue-600 flex items-center justify-center shadow-inner">
                                       {isInspectingBundle ? (
                                         <Loader2 className="w-8 h-8 animate-spin" />
                                       ) : (
                                         <UploadCloud className="w-8 h-8" />
                                       )}
                                     </div>
                                     <div>
                                       <h4 className="font-bold text-base text-slate-900 dark:text-white">
                                         {isInspectingBundle ? 'Memverifikasi Berkas Cadangan...' : 'Klik atau Tarik Berkas .absenta ke Sini'}
                                       </h4>
                                       <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                                         Pilih file arsip migrasi .absenta yang telah diunduh dari server sebelumnya.
                                       </p>
                                     </div>
                                   </div>

                                   <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-start gap-3 text-xs">
                                     <Info className="w-5 h-5 mt-0.5 shrink-0" />
                                     <p>
                                       Format arsip <code>.absenta</code> mengemas basis data sekolah beserta seluruh file media MinIO. Setelah pemulihan tuntas, Anda dapat langsung login menggunakan akun administrator sekolah yang sama.
                                     </p>
                                   </div>
                                 </div>
                               )}

                               {bundleRestoreStep === 'preview' && restoreManifest && (
                                 <div className="space-y-6">
                                   <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                                     <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                                       <div className="flex items-center gap-3">
                                         <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                                           <School className="w-6 h-6" />
                                         </div>
                                         <div>
                                           <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Sekolah Asal Terverifikasi</span>
                                           <h4 className="text-base font-black text-slate-900 dark:text-white">{restoreManifest.source_tenant.name}</h4>
                                           {restoreManifest.source_tenant.npsn && (
                                             <span className="text-xs text-slate-500 font-mono">NPSN: {restoreManifest.source_tenant.npsn}</span>
                                           )}
                                         </div>
                                       </div>
                                       <Badge variant="success" className="font-mono text-xs px-3 py-1">
                                         {restoreManifest.source_tenant.subdomain || 'sekolah'}
                                       </Badge>
                                     </div>

                                     <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                                       <div className="p-4 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
                                         <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Siswa</span>
                                         <span className="text-lg font-black text-slate-900 dark:text-white font-mono">{restoreManifest.stats.total_students}</span>
                                       </div>
                                       <div className="p-4 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
                                         <span className="text-[10px] font-bold text-slate-400 uppercase block">Guru & Staf</span>
                                         <span className="text-lg font-black text-slate-900 dark:text-white font-mono">{restoreManifest.stats.total_teachers}</span>
                                       </div>
                                       <div className="p-4 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
                                         <span className="text-[10px] font-bold text-slate-400 uppercase block">Media & Foto</span>
                                         <span className="text-lg font-black text-slate-900 dark:text-white font-mono">{restoreManifest.stats.total_media_files} file</span>
                                       </div>
                                       <div className="p-4 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm">
                                         <span className="text-[10px] font-bold text-slate-400 uppercase block">Ukuran Arsip</span>
                                         <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                                           {((restoreFile?.size || 0) / 1024 / 1024).toFixed(1)} MB
                                         </span>
                                       </div>
                                     </div>
                                   </div>

                                   {/* Mode Pemulihan: Identitas Asli vs Kloning ke Subdomain Baru */}
                                   <div className="space-y-3">
                                     <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                                       Pilih Tujuan Pemulihan
                                     </label>
                                     <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                       <button
                                         type="button"
                                         onClick={() => setRestoreMode('original')}
                                         className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                                           restoreMode === 'original'
                                             ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30 text-blue-900 dark:text-blue-100 ring-2 ring-blue-500/20'
                                             : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                                         }`}
                                       >
                                         <div className="flex items-center gap-2 mb-1">
                                           <School className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                           <span className="text-xs font-bold">Gunakan Identitas Asli</span>
                                         </div>
                                         <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                           Memulihkan subdomain <strong className="font-mono text-blue-600 dark:text-blue-300">{restoreManifest.source_tenant.subdomain || 'sekolah'}.{MAIN_DOMAIN}</strong> (Fresh Server).
                                         </p>
                                       </button>

                                       <button
                                         type="button"
                                         onClick={() => setRestoreMode('clone')}
                                         className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                                           restoreMode === 'clone'
                                             ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-100 ring-2 ring-indigo-500/20'
                                             : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                                         }`}
                                       >
                                         <div className="flex items-center gap-2 mb-1">
                                           <Copy className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                                           <span className="text-xs font-bold">Kloning ke Subdomain Baru</span>
                                         </div>
                                         <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                           Buat sekolah replika / demo dengan subdomain baru & lisensi trial 14 hari.
                                         </p>
                                       </button>
                                     </div>
                                   </div>

                                   {/* Form Input Khusus Mode Kloning */}
                                   {restoreMode === 'clone' && (
                                     <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-800/60 space-y-4 animate-in fade-in">
                                       <div className="space-y-1.5">
                                         <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                                           <span>Subdomain Kloning Baru <span className="text-rose-500">*</span></span>
                                           <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-normal">Trial 14 Hari Otomatis</span>
                                         </label>
                                         <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500/30">
                                           <Globe className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
                                           <input
                                             type="text"
                                             value={cloneSubdomain}
                                             onChange={(e) => setCloneSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                                             placeholder="smkn1pld-demo"
                                             className="w-full px-3 py-2.5 text-xs font-mono bg-transparent outline-none text-slate-800 dark:text-slate-100"
                                           />
                                           <span className="px-3 text-xs font-mono font-semibold text-slate-500 bg-slate-100 dark:bg-slate-900 py-2.5 border-l border-slate-200 dark:border-slate-800 shrink-0">
                                             .{MAIN_DOMAIN}
                                           </span>
                                         </div>
                                         {restoreManifest.source_tenant.subdomain && cloneSubdomain.trim().toLowerCase() === restoreManifest.source_tenant.subdomain.toLowerCase() && (
                                           <p className="text-[11px] text-rose-500 font-semibold">
                                             Subdomain kloning tidak boleh sama dengan subdomain asal ({restoreManifest.source_tenant.subdomain}).
                                           </p>
                                         )}
                                       </div>

                                       <div className="space-y-1.5">
                                         <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                           Nama Sekolah / Label Baru <span className="text-rose-500">*</span>
                                         </label>
                                         <input
                                           type="text"
                                           value={cloneName}
                                           onChange={(e) => setCloneName(e.target.value)}
                                           placeholder="SMKN 1 Plered (Demo)"
                                           className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30"
                                         />
                                       </div>

                                       <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-indigo-100 dark:border-indigo-900/50 flex items-start gap-2.5 text-[11px] text-indigo-700 dark:text-indigo-300">
                                         <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                                         <p className="leading-relaxed">
                                           Sistem akan memvalidasi koneksi ke Server Lisensi (api.absenta.id), membuat tenant mandiri dengan UUID baru, dan menerbitkan lisensi 14 hari tanpa mengganggu sekolah produksi asal.
                                         </p>
                                       </div>
                                     </div>
                                   )}

                                   <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
                                     <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                     <p>
                                       Konfirmasi: Sistem akan {restoreMode === 'clone' ? 'mengkloning data ke tenant baru' : 'memulihkan data sekolah ini'} dan mengisi master data serta foto siswa ke database lokal dan MinIO Storage.
                                     </p>
                                   </div>

                                   <div className="flex items-center justify-end gap-3 pt-2">
                                     <Button 
                                       type="button" 
                                       variant="outline" 
                                       onClick={() => { setBundleRestoreStep('upload'); setRestoreFile(null); setRestoreManifest(null); }}
                                     >
                                       Pilih Berkas Lain
                                     </Button>
                                     <Button 
                                       type="button" 
                                       variant="default" 
                                       onClick={handleExecuteBundleRestore} 
                                       className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white h-12 px-6 rounded-xl font-bold cursor-pointer"
                                     >
                                       <ArrowRight className="w-4 h-4" />
                                       {restoreMode === 'clone' ? 'Mulai Kloning Sistem' : 'Mulai Pemulihan Sistem'}
                                     </Button>
                                   </div>
                                 </div>
                               )}

                               {bundleRestoreStep === 'restoring' && (
                                 <div className="space-y-6 py-12 text-center">
                                   <div className="w-20 h-20 mx-auto rounded-full bg-blue-500/10 text-blue-600 flex items-center justify-center animate-pulse">
                                     <RefreshCw className="w-10 h-10 animate-spin" />
                                   </div>
                                   <div className="space-y-2 max-w-md mx-auto">
                                     <h4 className="text-lg font-black text-slate-900 dark:text-white">Sedang Memulihkan Sistem...</h4>
                                     <p className="text-xs text-slate-500">
                                       Mengekstrak berkas, memulihkan tabel relasional database, dan menyalin media ke Object Storage MinIO.
                                     </p>
                                   </div>
                                   <div className="w-full max-w-md mx-auto bg-slate-100 dark:bg-slate-800 rounded-full h-3 overflow-hidden border border-slate-200 dark:border-slate-700">
                                     <div 
                                       className="bg-blue-600 h-full rounded-full transition-all duration-500 ease-out" 
                                       style={{ width: `${bundleRestoreProgress}%` }}
                                     />
                                   </div>
                                   <span className="text-xs font-mono font-bold text-slate-400">{bundleRestoreProgress}% Selesai</span>
                                 </div>
                               )}

                               {bundleRestoreStep === 'completed' && (
                                 <div className="space-y-6 py-10 text-center">
                                   <div className="w-20 h-20 mx-auto rounded-3xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                                     <CheckCircle2 className="w-12 h-12" />
                                   </div>
                                   <div className="space-y-2 max-w-md mx-auto">
                                     <h4 className="text-2xl font-black text-slate-900 dark:text-white">
                                       {restoreResult?.isCloned || restoreMode === 'clone' ? 'Kloning Tenant Berhasil!' : 'Sistem Berhasil Dipulihkan!'}
                                     </h4>
                                     <p className="text-xs text-slate-500 leading-relaxed">
                                       {restoreResult?.isCloned || restoreMode === 'clone'
                                         ? `Tenant kloning "${restoreResult?.targetName || cloneName}" telah aktif dengan paket Trial 14 Hari.`
                                         : 'Sekolah Anda beserta seluruh data dan media telah siap. Silakan login menggunakan akun administrator sekolah sebelumnya.'}
                                     </p>
                                   </div>

                                   {(restoreResult?.targetSubdomain || (restoreMode === 'clone' && cloneSubdomain)) && (
                                     <div className="max-w-md mx-auto p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800 text-xs text-left space-y-1.5">
                                       <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-500 block">Alamat Subdomain Baru</span>
                                       <div className="font-mono font-bold text-indigo-700 dark:text-indigo-300 text-sm break-all">
                                         https://{restoreResult?.targetSubdomain || cloneSubdomain}.{MAIN_DOMAIN}
                                       </div>
                                       <p className="text-[10px] text-slate-400">
                                         Gunakan akun admin yang sama dari berkas cadangan untuk masuk ke sistem.
                                       </p>
                                     </div>
                                   )}

                                   <Button 
                                     type="button" 
                                     variant="default" 
                                     onClick={() => {
                                       const sub = restoreResult?.targetSubdomain || (restoreMode === 'clone' ? cloneSubdomain : undefined);
                                       if (sub && !window.location.hostname.startsWith(sub)) {
                                         window.location.href = `https://${sub}.${MAIN_DOMAIN}/login`;
                                       } else {
                                         navigate('/login');
                                       }
                                     }} 
                                     className="w-full max-w-xs mx-auto bg-emerald-600 hover:bg-emerald-700 text-white h-12 rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer"
                                   >
                                     Lanjut ke Halaman Login <ArrowRight className="w-4 h-4" />
                                   </Button>
                                 </div>
                               )}
                             </div>
                           ) : (
                             <>
                           <div className="mb-8">
                              <h2 className="text-2xl font-black text-slate-900 dark:text-white mb-2 tracking-tight">Daftar Institusi Baru</h2>
                              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Lengkapi detail untuk membangun sistem absensi mandiri sekolah Anda.</p>
                           </div>

                           {isSingleTenant && (
                             <div className="mb-6 p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-start gap-3">
                               <Info className="w-5 h-5 mt-0.5 flex-shrink-0" />
                               <div>
                                 <h4 className="text-sm font-bold">Mode Single-Tenant (On-Premise / Hybrid)</h4>
                                 <p className="text-xs mt-0.5 opacity-90">
                                   Server ini berjalan khusus untuk satu sekolah. Subdomain telah dikunci secara otomatis sesuai dengan Kunci Lisensi yang terpasang, sedangkan NPSN dan Nama Sekolah dapat Anda sesuaikan.
                                 </p>
                               </div>
                             </div>
                           )}

                          <form onSubmit={handleSubmit} className="space-y-6">

                             {/* Section: Data Sekolah */}
                             <div className="space-y-6">
                                <div className="flex items-center gap-3 mb-2">
                                   <div className="w-8 h-1 bg-blue-600 rounded-full" />
                                   <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">1. Informasi Sekolah</h3>
                                </div>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                   <Input 
                                      label="NPSN (8 Digit)"
                                      name="npsn"
                                      value={formData.npsn}
                                      onChange={handleChange}
                                      placeholder="Contoh: 20212345"
                                      size="auth"
                                      errorText={errors.npsn}
                                      rightIcon={npsnLoading ? <Loader2 className="animate-spin" /> : npsnStatus === 'found' ? <CheckCircle2 className="text-emerald-500" /> : undefined}
                                      required
                                   />
                                   <Input 
                                      label="Nama Institusi"
                                      name="tenant_name"
                                      value={formData.tenant_name}
                                      onChange={handleChange}
                                      placeholder="SMKN 1 Contoh"
                                      size="auth"
                                      required
                                   />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                   <Input 
                                      label="Subdomain Aplikasi"
                                      name="tenant_domain"
                                      value={formData.tenant_domain}
                                      onChange={handleChange}
                                      placeholder="nama-sekolah"
                                      size="auth"
                                      className="pr-36"
                                      errorText={errors.tenant_domain}
                                      rightIcon={
                                        <div className="flex items-center gap-1.5 select-none pr-1 font-bold text-slate-400">
                                          {domainStatus === 'checking' && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
                                          {domainStatus === 'available' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                                          {domainStatus === 'unavailable' && <X className="w-4 h-4 text-red-500" />}
                                          <span>.{MAIN_DOMAIN}</span>
                                        </div>
                                      }
                                      required
                                      readOnly={isSingleTenant}
                                   />
                                   <Input 
                                      label="Lokasi Singkat"
                                      name="alamat"
                                      value={formData.alamat}
                                      onChange={handleChange}
                                      placeholder="Contoh: Jakarta Selatan"
                                      size="auth"
                                      required
                                   />
                                </div>

                                 {/* ── Kapasitas Sekolah: Visual Card Picker ── */}
                                 <div>
                                   <div className="flex items-start gap-2 mb-3">
                                     <div>
                                       <label className="text-xs font-black text-slate-400 uppercase tracking-widest block">
                                         Berapa jumlah siswa aktif di sekolah Anda?
                                       </label>
                                       <p className="text-[11px] text-slate-400 mt-0.5">
                                         Pilih kapasitas yang paling sesuai — ini menentukan paket dasar gratis (Academic Core) Anda.
                                       </p>
                                     </div>
                                   </div>

                                   {academicPlansLoading ? (
                                     <div className="flex items-center gap-2 text-slate-400 py-4">
                                       <Loader2 size={16} className="animate-spin" />
                                       <span className="text-xs font-medium">Memuat pilihan kapasitas...</span>
                                     </div>
                                   ) : (
                                     <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                                       {tierOptions.map((tier) => {
                                         const label = tier.size_label || tier.id.replace('ACADEMIC_', '').replace('_TAHUNAN', '');
                                         const tierKey = label.toUpperCase();
                                         const isSelected = formData.academic_tier === tierKey;
                                         const isPopular = tierKey === 'SMALL';

                                         const TIER_META: Record<string, { emoji: string; color: string; selectedColor: string }> = {
                                           MICRO:      { emoji: '🏫', color: 'border-slate-200 hover:border-blue-300 dark:border-slate-700',      selectedColor: 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 ring-2 ring-blue-500/30' },
                                           SMALL:      { emoji: '🏫', color: 'border-slate-200 hover:border-blue-300 dark:border-slate-700',      selectedColor: 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 ring-2 ring-blue-500/30' },
                                           MEDIUM:     { emoji: '🏫', color: 'border-slate-200 hover:border-indigo-300 dark:border-slate-700',    selectedColor: 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 ring-2 ring-indigo-500/30' },
                                           LARGE:      { emoji: '🏛️', color: 'border-slate-200 hover:border-violet-300 dark:border-slate-700',   selectedColor: 'border-violet-500 bg-violet-50 dark:bg-violet-950/40 ring-2 ring-violet-500/30' },
                                           ENTERPRISE: { emoji: '🏙️', color: 'border-slate-200 hover:border-amber-300 dark:border-slate-700',    selectedColor: 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 ring-2 ring-amber-500/30' },
                                         };
                                         const meta = TIER_META[tierKey] || TIER_META['MICRO'];
                                         // Kapasitas dari data API (dinamis)
                                         const capacityText = tier.max_user
                                           ? `S/d ${tier.max_user.toLocaleString('id-ID')} siswa`
                                           : 'Tanpa batas';

                                         return (
                                           <button
                                             key={tier.id}
                                             type="button"
                                             onClick={() => setFormData(prev => ({ ...prev, academic_tier: tierKey }))}
                                             className={`relative flex flex-col items-center text-center p-3 rounded-xl border-2 transition-all duration-200 cursor-pointer w-full ${
                                               isSelected ? meta.selectedColor : `bg-white dark:bg-slate-900 ${meta.color}`
                                             }`}
                                           >
                                             {isPopular && (
                                               <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-blue-600 text-white text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full whitespace-nowrap">
                                                 Paling Populer
                                               </span>
                                             )}
                                             <span className="text-xl mb-1">{meta.emoji}</span>
                                             <span className={`text-[11px] font-black ${ isSelected ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300' }`}>
                                               {label}
                                             </span>
                                             <span className={`text-[9px] font-semibold mt-0.5 leading-tight ${ isSelected ? 'text-slate-600 dark:text-slate-400' : 'text-slate-400' }`}>
                                               {capacityText}
                                             </span>
                                             {isSelected && (
                                               <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 bg-blue-600 rounded-full flex items-center justify-center">
                                                 <Check size={8} strokeWidth={3} className="text-white" />
                                               </span>
                                             )}
                                           </button>
                                         );
                                       })}
                                     </div>
                                   )}

                                   {/* Info box: apa itu Academic Core */}
                                   <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 rounded-xl flex gap-2.5 items-start">
                                     <Info size={13} className="text-blue-500 shrink-0 mt-0.5" />
                                     <p className="text-[10.5px] text-blue-700 dark:text-blue-300 font-medium leading-relaxed">
                                       <strong>Paket Academic Core gratis selamanya.</strong> Kapasitas ini menentukan batas jumlah siswa aktif. Jika ingin menambah fitur seperti Absensi Digital atau Koperasi, Anda bisa membeli modul tambahan dengan edisi yang sama atau lebih tinggi.
                                     </p>
                                   </div>
                                 </div>
                             </div>

                             {/* Section: Admin Info */}
                             <div className="space-y-6">
                                <div className="flex items-center gap-3 mb-2">
                                   <div className="w-8 h-1 bg-blue-600 rounded-full" />
                                   <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">2. Akun Administrator</h3>
                                </div>

                                <Input 
                                   label="Nama Lengkap"
                                   name="admin_full_name"
                                   value={formData.admin_full_name}
                                   onChange={handleChange}
                                   placeholder="Contoh: Budi Sudarsono"
                                   size="auth"
                                   required
                                />

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                   <Input 
                                      label="Email Resmi"
                                      type="email"
                                      name="admin_email"
                                      value={formData.admin_email}
                                      onChange={handleChange}
                                      placeholder="admin@sekolah.id"
                                      size="auth"
                                      errorText={errors.admin_email}
                                      rightIcon={emailStatus === 'checking' ? <Loader2 className="animate-spin" /> : emailStatus === 'available' ? <CheckCircle2 className="text-emerald-500" /> : undefined}
                                      required
                                   />
                                   <Input 
                                      label="WhatsApp / Telepon"
                                      name="admin_phone"
                                      value={formData.admin_phone}
                                      onChange={handleChange}
                                      placeholder="0812..."
                                      size="auth"
                                      errorText={errors.admin_phone}
                                      required
                                   />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                   <Input 
                                      label="Kata Sandi"
                                      type="password"
                                      name="admin_password"
                                      value={formData.admin_password}
                                      onChange={handleChange}
                                      placeholder="Minimal 8 karakter"
                                      size="auth"
                                      errorText={errors.admin_password}
                                      required
                                   />
                                   <Input 
                                      label="Konfirmasi Sandi"
                                      type="password"
                                      name="confirm_password"
                                      value={formData.confirm_password}
                                      onChange={handleChange}
                                      placeholder="Ulangi sandi"
                                      size="auth"
                                      errorText={errors.confirm_password}
                                      required
                                   />
                                </div>
                             </div>

                             <div className="pt-6 border-t border-slate-100 dark:border-slate-800 space-y-8">
                                <label className="flex items-start gap-4 p-5 rounded-xl bg-blue-50/30 dark:bg-blue-900/10 border border-blue-100/30 dark:border-blue-900/30 cursor-pointer transition-colors hover:bg-blue-50/50">
                                   <Checkbox id="terms" checked={formData.agreedToTerms} onCheckedChange={(c) => setFormData(p => ({...p, agreedToTerms: c as boolean}))} className="mt-1" />
                                   <span className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed font-medium">
                                      Saya menyatakan data di atas benar dan menyetujui <button type="button" onClick={() => setShowLegalModal('terms')} className="text-blue-600 font-bold hover:underline">Ketentuan Layanan</button> serta <button type="button" onClick={() => setShowLegalModal('privacy')} className="text-blue-600 font-bold hover:underline">Kebijakan Privasi</button>.
                                   </span>
                                </label>

                                {turnstileSiteKey && (
                                  <TurnstileWidget
                                    siteKey={turnstileSiteKey}
                                    resetKey={turnstileResetKey}
                                    onVerify={setTurnstileToken}
                                    onExpire={() => setTurnstileToken('')}
                                  />
                                )}

                                <div className="flex flex-col sm:flex-row gap-4">
                                   <Button type="submit" isLoading={loading} variant="auth" size="auth">
                                      Daftar Sekarang <ArrowRight className="w-5 h-5 ml-auto" />
                                   </Button>
                                   <Button type="button" variant="outline" onClick={() => navigate('/login')} className="h-14 rounded-xl px-8 border-2 font-bold text-slate-600">
                                      Batal
                                   </Button>
                                </div>
                             </div>
                          </form>
                         </>
                       )}
                        </motion.div>

                      ) : (
                        <motion.div 
                          key="success"
                          initial={{ opacity: 0, scale: 0.95 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="text-center py-8"
                        >
                           <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center mx-auto mb-6">
                              <Check className="w-10 h-10 text-emerald-600" />
                           </div>
                           <h2 className="text-3xl font-black text-slate-900 dark:text-white mb-4">Pendaftaran Sukses!</h2>
                           <p className="text-slate-500 dark:text-slate-400 text-base mb-10 leading-relaxed italic">
                              Kami telah mengirimkan email verifikasi ke <strong className="text-blue-600">{formData.admin_email}</strong> serta detail login ke WhatsApp Anda. Silakan cek inbox email dan WhatsApp Anda untuk segera mengaktifkan portal sekolah {formData.tenant_name}.
                           </p>
                           
                           <div className="bg-slate-50 dark:bg-slate-800/50 p-6 rounded-xl border border-slate-100 dark:border-slate-800 mb-10 text-left space-y-4">
                              <div className="flex justify-between items-center text-sm">
                                 <span className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Portal URL</span>
                                 <span className="text-slate-900 dark:text-white font-black">
                                    {isSingleTenant
                                       ? MAIN_DOMAIN
                                       : /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(MAIN_DOMAIN) 
                                          ? MAIN_DOMAIN 
                                          : `${formData.tenant_domain}.${MAIN_DOMAIN}`
                                    }
                                    {window.location.port && window.location.port !== '80' && window.location.port !== '443' ? `:${window.location.port}` : ''}
                                 </span>
                              </div>
                              <div className="flex justify-between items-center text-sm">
                                 <span className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Email Admin</span>
                                 <span className="text-slate-900 dark:text-white font-black">{formData.admin_email}</span>
                              </div>
                           </div>

                           <Button onClick={() => navigate('/login')} variant="auth" size="auth">
                              Masuk ke Dashboard <ArrowRight className="w-5 h-5 ml-auto" />
                           </Button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                 </div>
              </Card>
           </motion.div>
           
           <div className="mt-8 flex flex-col items-center gap-2">
             <button onClick={() => navigate('/')} className="text-xs font-bold text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-2 transition-colors">
                <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Beranda
             </button>
           </div>
        </div>

        {/* Legal Modals */}
        <Modal 
          isOpen={showLegalModal === 'terms'} 
          onClose={() => setShowLegalModal(null)}
          zIndex={1000}
          title={<div className="flex items-center gap-3"><Scale className="w-5 h-5 text-blue-600" /><span>Ketentuan Layanan</span></div>}
          size="3xl"
        >
          <div className="space-y-6">
             <p className="text-sm font-medium text-slate-600 dark:text-slate-400 leading-relaxed">
                Selamat datang di {appName}. Dengan mendaftarkan institusi Anda, Anda menyetujui kesepakatan penggunaan platform guna menjamin layanan yang aman dan berkualitas.
             </p>
             <div className="grid grid-cols-1 gap-4">
               {[
                 { t: "1. Akun & Keanggotaan", d: "Pihak sekolah bertanggung jawab penuh atas keamanan kredensial akun administrator." },
                 { t: "2. Integritas Data", d: "Sistem hanya digunakan untuk pengelolaan data akademik yang sah." },
                 { t: "3. Ketentuan Biaya", d: "Layanan bersifat berlangganan sesuai paket yang dipilih." }
               ].map((item, i) => (
                 <section key={i} className="p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-1">{item.t}</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">{item.d}</p>
                 </section>
               ))}
             </div>
          </div>
          <ModalFooter>
             <Button onClick={() => setShowLegalModal(null)} className="h-12 px-10 rounded-xl font-bold bg-blue-600 text-white">Saya Mengerti</Button>
          </ModalFooter>
        </Modal>

        <Modal 
          isOpen={showLegalModal === 'privacy'} 
          onClose={() => setShowLegalModal(null)}
          zIndex={1000}
          title={<div className="flex items-center gap-3"><Lock className="w-5 h-5 text-emerald-600" /><span>Kebijakan Privasi</span></div>}
          size="3xl"
        >
          <div className="space-y-6 text-sm text-slate-600 dark:text-slate-400">
             <p>Kami mengadopsi standar keamanan tingkat perbankan untuk melindungi setiap bit informasi institusi Anda. Kami tidak akan pernah menjual atau membagikan data institusi Anda kepada pihak ketiga.</p>
          </div>
          <ModalFooter>
             <Button onClick={() => setShowLegalModal(null)} className="h-12 px-10 rounded-xl font-bold bg-blue-600 text-white">Saya Mengerti</Button>
          </ModalFooter>
        </Modal>

        <Modal 
          isOpen={showConfirmModal} 
          onClose={() => setShowConfirmModal(false)}
          zIndex={1000}
          title={<div className="flex items-center gap-3"><School className="w-5 h-5 text-blue-600" /><span>Konfirmasi Pendaftaran Sekolah</span></div>}
          size="2xl"
        >
          <div className="space-y-5">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
              Mohon periksa kembali data pendaftaran sekolah Anda. Kapasitas siswa aktif tidak dapat diubah setelah terdaftar.
            </p>

            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 space-y-4">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 font-bold block uppercase tracking-wider mb-1">Nama Sekolah</span>
                  <span className="text-slate-800 dark:text-slate-200 font-black text-sm">{formData.tenant_name || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block uppercase tracking-wider mb-1">Kapasitas Siswa</span>
                  <span className="text-slate-800 dark:text-slate-200 font-black text-sm">
                    {(() => {
                      const opt = tierOptions.find(t => (t.size_label || '').toUpperCase() === (formData.academic_tier || '').toUpperCase());
                      const cap = opt ? (opt.max_user ? `S/d ${opt.max_user.toLocaleString('id-ID')} siswa` : 'Tanpa batas') : formData.academic_tier;
                      return `${formData.academic_tier} (${cap})`;
                    })()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block uppercase tracking-wider mb-1">{isSingleTenant ? 'Portal URL' : 'Subdomain Akses'}</span>
                  <span className="text-blue-600 dark:text-blue-400 font-black text-sm">
                    {isSingleTenant ? MAIN_DOMAIN : `${formData.tenant_domain}.${MAIN_DOMAIN}`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block uppercase tracking-wider mb-1">No. WhatsApp Admin</span>
                  <span className="text-slate-800 dark:text-slate-200 font-black text-sm">{formData.admin_phone || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block uppercase tracking-wider mb-1">Nama Administrator</span>
                  <span className="text-slate-800 dark:text-slate-200 font-black text-sm">{formData.admin_full_name || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block uppercase tracking-wider mb-1">Email Administrator</span>
                  <span className="text-slate-800 dark:text-slate-200 font-black text-sm">{formData.admin_email || '-'}</span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 flex gap-3 items-start">
              <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-800 dark:text-amber-300 font-bold leading-relaxed">
                PENTING: Batas kapasitas siswa aktif yang Anda pilih bersifat permanen untuk edisi sekolah saat ini. Jika jumlah siswa aktif melebihi batas ini, sistem akan membatasi pendaftaran siswa baru secara otomatis.
              </p>
            </div>
          </div>
          <ModalFooter>
            <div className="flex gap-3 w-full justify-end">
              <Button onClick={() => setShowConfirmModal(false)} className="h-12 px-6 rounded-xl font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300">
                Perbaiki Data
              </Button>
              <Button onClick={handleConfirmSubmit} className="h-12 px-8 rounded-xl font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2">
                Ya, Konfirmasi & Daftar <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </ModalFooter>
        </Modal>
      </main>

      <Footer />

    </div>
  );
};

export default RegisterTenant;
