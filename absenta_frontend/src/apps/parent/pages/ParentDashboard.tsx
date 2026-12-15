import React, { useEffect, useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParentAuthStore } from '../../../store/parentAuthStore';
import {
  getStudentNotifications,
  getParentDashboard,
  reportStudentAbsence,
  getStudentDailyTracking,
  getStudentSchoolPhase,
  type NotificationRecord,
  type TrackingHarianResponse,
} from '../../../api/parent.api';
import { ParentDynamicPhaseBanner } from '../components/ParentDynamicPhaseBanner';
import { ParentPoinCatatanTab } from '../components/ParentPoinCatatanTab';
import { ParentHolisticSummaryCard } from '../components/ParentHolisticSummaryCard';
import { toLocalDate } from '../../../utils/attendance/time';
import { getTimezone } from '../../../utils/attendance/time';
import { useParentSocket } from '../hooks/useParentSocket';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, ChevronRight, LogOut, Activity, UserCheck, Award, FileText, MessageCircle, CheckCircle2, Calendar, User, LayoutList, AlertTriangle, Trophy, RefreshCw, QrCode, MapPin, Heart, Phone, ArrowRight, ArrowLeft, ShieldCheck, Clock, Send, X } from 'lucide-react';
import { HubCard, HubActionGrid, type HubActionItem } from '@/components/ui/hub';
import ReportAbsenceModal from '../components/ReportAbsenceModal';
import { ParentKehadiranTab } from '../components/ParentKehadiranTab';
import ParentRapor from './ParentRapor';
import ParentChat from './ParentChat';
import { ParentDenahRaporTab } from '../components/ParentDenahRaporTab';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { Button } from '@/components/ui/Button';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { toast } from 'react-hot-toast';
export default function ParentDashboard() {
  const {
    data,
    setData,
    selectedStudentId,
    setSelectedStudentId,
    getSelectedStudent,
    logout
  } = useParentAuthStore();
  const {
    socket
  } = useParentSocket();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // Tab State (?tab=ringkasan)
  const activeTab = searchParams.get('tab') || 'ringkasan';
  const handleTabChange = (newTab: string) => {
    setSearchParams({
      tab: newTab
    });
  };
  const student = getSelectedStudent();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [dailyTracking, setDailyTracking] = useState<TrackingHarianResponse | null>(null);
  const [loadingTracking, setLoadingTracking] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Form Perizinan 1-Tap State
  const [jenisIzin, setJenisIzin] = useState<'sakit' | 'izin'>('sakit');
  const [alasanIzin, setAlasanIzin] = useState('');
  const [isSubmittingIzin, setIsSubmittingIzin] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [leaveHistory, setLeaveHistory] = useState<any[]>([{
    id: 'rz1',
    jenis: 'Sakit',
    badgeColor: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
    timestamp: '2026-08-10 06:15 WIB',
    alasan: 'Demam tinggi dan flu berat, saran dokter istirahat total 2 hari.',
    statusText: 'Disetujui / Terdaftar',
    statusColor: 'text-emerald-600 dark:text-emerald-400'
  }]);
  const handleSendLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student?.siswa_id) {
      toast.error('Data anak belum teridentifikasi.');
      return;
    }
    if (!alasanIzin.trim()) {
      toast.error('Mohon isi alasan / keterangan perizinan.');
      return;
    }
    setIsSubmittingIzin(true);
    try {
      const statusPayload = jenisIzin === 'sakit' ? 'SAKIT' : 'IZIN';
      await reportStudentAbsence(student.siswa_id, {
        status: statusPayload,
        keterangan: alasanIzin,
        attachment: attachmentFile || undefined
      });
      toast.success('Surat perizinan berhasil terkirim ke sistem & Wali Kelas!');
      const newRecord = {
        id: 'l-' + Date.now(),
        jenis: jenisIzin === 'sakit' ? 'Sakit' : 'Izin',
        badgeColor: jenisIzin === 'sakit' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30' : 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit'
        }) + ' WIB (Hari ini)',
        alasan: alasanIzin,
        statusText: 'Disetujui / Terdaftar',
        statusColor: 'text-emerald-600 dark:text-emerald-400'
      };
      setLeaveHistory(prev => [newRecord, ...prev]);
      setAlasanIzin('');
      setAttachmentFile(null);

      // Refresh dashboard info
      getParentDashboard().then(setData).catch(console.error);
    } catch (err: any) {
      console.error('Lapor absen error:', err);
      toast.error(err?.response?.data?.message || 'Gagal mengirim perizinan.');
    } finally {
      setIsSubmittingIzin(false);
    }
  };

  // 1. Refresh Dashboard Data (Background)
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const newData = await getParentDashboard();
      setData(newData);
      if (student?.siswa_id) {
        void queryClient.invalidateQueries({ queryKey: ['parent-school-phase', student.siswa_id] });
        void queryClient.invalidateQueries({ queryKey: ['parent-poin-catatan', student.siswa_id] });
        void queryClient.invalidateQueries({ queryKey: ['parent-holistic-summary', student.siswa_id] });
        const [notifRes, trackRes] = await Promise.all([
          getStudentNotifications(student.siswa_id, 1, 5),
          getStudentDailyTracking(student.siswa_id, toLocalDate()).catch(() => null),
        ]);
        setNotifications(notifRes.data);
        if (trackRes) setDailyTracking(trackRes);
      }
      toast.success('Data kehadiran anak berhasil diperbarui!');
    } catch (err) {
      toast.error('Gagal memperbarui data.');
    } finally {
      setIsRefreshing(false);
    }
  };
  useEffect(() => {
    getParentDashboard().then(newData => setData(newData)).catch(console.error);
  }, [setData]);

  // 2. Real-time Socket Updates
  useEffect(() => {
    if (!socket || !student) return;
    const handleUpdate = (payload: any) => {
      if (payload?.data?.siswa_id === student.siswa_id) {
        getParentDashboard().then(setData).catch(console.error);
        getStudentNotifications(student.siswa_id, 1, 5).then(res => setNotifications(res.data)).catch(console.error);
      }
    };
    const handleNotification = (payload: any) => {
      getStudentNotifications(student.siswa_id, 1, 5).then(res => setNotifications(res.data)).catch(console.error);
    };
    socket.on('attendance_update', handleUpdate);
    socket.on('notification', handleNotification);
    return () => {
      socket.off('attendance_update', handleUpdate);
      socket.off('notification', handleNotification);
    };
  }, [socket, student?.siswa_id, setData]);

  // 3. Fetch Notifications & Daily Tracking
  useEffect(() => {
    if (!student) return;
    setLoadingNotifs(true);
    setLoadingTracking(true);
    getStudentNotifications(student.siswa_id, 1, 5).then(res => setNotifications(res.data)).catch(console.error).finally(() => setLoadingNotifs(false));
    getStudentDailyTracking(student.siswa_id, toLocalDate()).then(res => setDailyTracking(res)).catch(console.error).finally(() => setLoadingTracking(false));
  }, [student?.siswa_id]);

  // 4. Fetch Fase Operasional Sekolah + Konteks PKL & Rapor Anak
  const { data: schoolPhase, isLoading: loadingSchoolPhase } = useQuery({
    queryKey: ['parent-school-phase', student?.siswa_id],
    queryFn: () => getStudentSchoolPhase(student!.siswa_id).catch(() => null),
    enabled: Boolean(student?.siswa_id),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: (prev) => prev,
  });
  const childInitials = useMemo(() => {
    const name = student.nama_siswa || 'Anak';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }, [student.nama_siswa]);

  const bkSummonsNotifs = useMemo(() => {
    return notifications.filter(
      (n) => n.type === 'BK_SUMMONS_ISSUED' || n.title?.toLowerCase().includes('pemanggilan')
    );
  }, [notifications]);
  if (!data || !student) {
    return <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-500 space-y-3">
        <RefreshCw size={28} className="animate-spin text-emerald-600" />
        <p className="text-xs font-extrabold uppercase tracking-wider">Sedang Menyiapkan Portal Orang Tua...</p>
      </div>;
  }
  const {
    status_kehadiran_hari_ini: today,
    ringkasan_kehadiran: summary
  } = student;
  const getFriendlyStatus = (status: string) => {
    switch (status) {
      case 'ALPA':
        return 'Tidak Hadir';
      case 'PULANG_CEPAT':
        return 'Pulang Lebih Awal';
      case 'HADIR':
        return 'Hadir';
      case 'SAKIT':
        return 'Sakit';
      case 'IZIN':
        return 'Izin';
      default:
        return today.label || status;
    }
  };
  const statusLabel = getFriendlyStatus(today.status);
  const isTerlambat = today.status === 'HADIR' && today.is_terlambat;
  const tabs: Array<{ id: string; label: string; fullLabel: string; icon: any; badge?: string }> = [{
    id: 'ringkasan',
    label: 'Beranda',
    fullLabel: 'Ringkasan Hari Ini',
    icon: Activity
  }, {
    id: 'kehadiran',
    label: 'Kehadiran',
    fullLabel: 'Riwayat Kehadiran',
    icon: Calendar
  }, {
    id: 'rapor',
    label: 'Rapor',
    fullLabel: 'Rapor & Nilai',
    icon: Award
  }, {
    id: 'denah',
    label: 'Denah',
    fullLabel: 'Denah Rapor',
    icon: MapPin
  }, {
    id: 'perizinan',
    label: 'Izin',
    fullLabel: 'Kirim Surat Izin',
    icon: FileText
  }, {
    id: 'chat',
    label: 'Chat',
    fullLabel: 'Chat Wali Kelas',
    icon: MessageCircle
  }, {
    id: 'catatan',
    label: 'Catatan',
    fullLabel: 'Poin & Catatan',
    icon: ShieldCheck
  }, {
    id: 'profil',
    label: 'Profil',
    fullLabel: 'Profil & Notifikasi',
    icon: User
  }];
  return <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 pb-24 lg:pb-8">
      {/* ────────────────────────────────────────────────────────────────── */}
      {/* TOP BAR / STUDENT SWITCHER                                         */}
      {/* ────────────────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-8 py-3.5 sticky top-0 z-30 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black">
            <Heart size={20} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              PORTAL ORANG TUA
            </p>
            {data.siswa.length > 1 ? <div className="w-[180px] sm:w-[220px] mt-0.5">
                <SearchableSelect value={selectedStudentId || ''} onValueChange={val => setSelectedStudentId(val)} options={data.siswa.map((s: any) => ({
              label: s.nama_siswa,
              value: s.siswa_id
            }))} placeholder="Pilih Anak" searchPlaceholder="Cari nama anak..." triggerClassName="w-full font-bold text-xs h-8" />
              </div> : <h1 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white leading-tight">
                {student.nama_siswa}
              </h1>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleRefresh} disabled={isRefreshing} className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 transition-colors" title="Perbarui Data">
            <RefreshCw size={16} className={cn(isRefreshing && "animate-spin")} />
          </button>
          <button onClick={() => {
          logout();
          localStorage.removeItem('parent_access_token');
          sessionStorage.removeItem('is_demo_session');
          sessionStorage.removeItem('demo_active_role');
          sessionStorage.removeItem('demo_active_name');
          window.location.href = '/login';
        }} className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer" title="Keluar / Logout">
            <LogOut size={16} />
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-4 sm:space-y-5">
        
        {/* ────────────────────────────────────────────────────────────────── */}
        {/* ────────────────────────────────────────────────────────────────── */}
        {/* MOBILE COMPACT GREETING STRIP (< lg) — Ramping, bebas duplikasi */}
        <div className="lg:hidden rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white px-4 py-3 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-extrabold text-white truncate">
                Selamat Datang, {(data as any)?.nama_orang_tua || (data as any)?.orang_tua?.nama || 'Orang Tua'}
              </h2>
            </div>
            <p className="text-[11px] font-medium text-emerald-50/90 truncate mt-0.5">
              {student.kelas?.startsWith('Kelas') ? student.kelas : `Kelas ${student.kelas || '-'}`}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold text-white flex items-center gap-1 shrink-0">
            <Bell size={11} className="text-emerald-200" />
            <span>WA Aktif</span>
          </span>
        </div>

        {/* DESKTOP INTEGRATED HERO BANNER CARD & TAB NAV (>= lg) */}
        <div className="hidden lg:block p-6 rounded-3xl bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 text-white shadow-lg space-y-5 relative overflow-hidden">
          
          {/* Header Row: Badges, Title & Linked Student Pill */}
          <div className="flex flex-row items-center justify-between gap-5 relative z-10">
            <div className="space-y-1.5">
              {/* Top Badges */}
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-wider border border-white/20">
                  PORTAL PEMANTAUAN ORANG TUA
                </span>
                <span className="px-3 py-1 rounded-full bg-emerald-400/20 backdrop-blur-md text-emerald-50 text-[10px] font-extrabold flex items-center gap-1.5 border border-emerald-300/30">
                  <Bell size={12} className="text-emerald-200" />
                  Notifikasi WhatsApp Aktif
                </span>
              </div>

              {/* Parent Name Greeting */}
              <h1 className="text-2xl font-black text-white tracking-tight">
                Selamat Datang, {(data as any)?.nama_orang_tua || (data as any)?.orang_tua?.nama || 'Orang Tua'}
              </h1>

              {/* Subtitle */}
              <p className="text-xs sm:text-sm font-medium text-emerald-50/90">
                Memantau Kehadiran &amp; Kedisiplinan Anak:{' '}
                <span className="font-bold text-white underline decoration-white/60 decoration-2 underline-offset-2">
                  {student.nama_siswa} ({student.kelas?.startsWith('Kelas') ? student.kelas : `Kelas ${student.kelas || '-'}`})
                </span>
              </p>
            </div>

            {/* Right Badge: Connected Student Profile Card */}
            <div className="p-2.5 px-3.5 rounded-2xl bg-black/15 backdrop-blur-md border border-white/20 flex items-center gap-3 shrink-0 shadow-inner">
              <div className="w-10 h-10 rounded-xl bg-white/20 text-white font-black text-sm flex items-center justify-center border border-white/30 overflow-hidden">
                {student.foto ? <img src={resolveProfilePhotoUrl(student.foto)} alt={student.nama_siswa} className="w-full h-full object-cover" /> : <span className="font-black text-xs">{childInitials}</span>}
              </div>
              <div>
                <span className="text-[9px] font-bold text-emerald-200 uppercase tracking-wider block">
                  Anak yang Dipantau
                </span>
                <span className="text-sm font-black text-white tracking-tight">
                  {student.nama_siswa}
                </span>
              </div>
            </div>
          </div>

          {/* Tab Navigation Row Inset (Desktop >= lg, di HP digantikan App Launcher) */}
          <div className="hidden lg:flex p-1.5 rounded-2xl bg-slate-950/80 backdrop-blur-md border border-white/10 flex-wrap items-center gap-1.5 relative z-10 shadow-lg">
            {tabs.map(tab => {
            const TabIcon = tab.icon;
            const isTabActive = activeTab === tab.id;
            return <button key={tab.id} type="button" onClick={() => handleTabChange(tab.id)} className={cn("px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap select-none", isTabActive ? "bg-slate-900 text-emerald-400 border border-emerald-500/40 shadow-md shadow-emerald-950/50" : "text-slate-300 hover:text-white hover:bg-white/10")}>
                  <TabIcon size={15} className={cn("shrink-0", isTabActive ? "text-emerald-400" : "text-slate-400")} />
                  <span>{tab.fullLabel}</span>
                  {tab.badge && <span className="w-4 h-4 rounded-full bg-purple-500 text-white text-[9px] font-black flex items-center justify-center shadow-xs shrink-0">
                      {tab.badge}
                    </span>}
                </button>;
          })}
          </div>
        </div>

        {/* Bar Kembali ke Menu Utama (Khusus HP/Tablet saat membuka sub-modul) */}
        {activeTab !== 'ringkasan' && (
          <div className="lg:hidden flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <button
              type="button"
              onClick={() => handleTabChange('ringkasan')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-emerald-600 cursor-pointer"
            >
              <ArrowLeft size={15} />
              <span>Menu Utama</span>
            </button>
            <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 truncate">
              {tabs.find((t) => t.id === activeTab)?.fullLabel || 'Portal Orang Tua'}
            </span>
          </div>
        )}

        {/* ────────────────────────────────────────────────────────────────── */}
        {/* TAB CONTENT AREA                                                   */}
        {/* ────────────────────────────────────────────────────────────────── */}
        <AnimatePresence mode="wait">
          
          {/* ⚡ TAB 1: RINGKASAN FEED */}
          {activeTab === 'ringkasan' && <motion.div key="tab-ringkasan" initial={{
          opacity: 0,
          y: 8
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: -8
        }} transition={{
          duration: 0.2
        }} className="space-y-5 sm:space-y-6">
              {/* App Launcher Grid (Khusus Mode HP & Tablet < lg) */}
              <div className="lg:hidden">
                <HubCard title="Menu Utama" subtitle="Layanan Ananda">
                  <HubActionGrid
                    columns={4}
                    items={tabs.map((tab): HubActionItem => {
                      const colorMap: Record<string, string> = {
                        ringkasan: 'text-emerald-600 dark:text-emerald-400',
                        kehadiran: 'text-sky-600 dark:text-sky-400',
                        rapor: 'text-amber-600 dark:text-amber-400',
                        denah: 'text-indigo-600 dark:text-indigo-400',
                        perizinan: 'text-blue-600 dark:text-blue-400',
                        chat: 'text-violet-600 dark:text-violet-400',
                        catatan: 'text-rose-600 dark:text-rose-400',
                        profil: 'text-slate-600 dark:text-slate-300',
                      };
                      return {
                        id: tab.id,
                        label: tab.label,
                        icon: tab.icon,
                        iconColorClass: colorMap[tab.id] || 'text-slate-600',
                        badge: tab.badge || null,
                        onClick: () => handleTabChange(tab.id),
                      };
                    })}
                  />
                </HubCard>
              </div>
              {/* Banner Panggilan Resmi Orang Tua (BP/BK) */}
              {bkSummonsNotifs.length > 0 && (
                <div className="p-4 sm:p-5 rounded-3xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-800/70 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <AlertTriangle size={18} />
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 block">
                          Pemberitahuan Resmi Sekolah (BP/BK)
                        </span>
                        <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                          Surat Pemanggilan Orang Tua / Wali ({bkSummonsNotifs.length})
                        </h3>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleTabChange('chat')}
                      className="h-8 px-3 text-xs font-bold border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                    >
                      <MessageCircle size={13} className="mr-1.5" />
                      Hubungi Sekolah
                    </Button>
                  </div>

                  <div className="space-y-2.5">
                    {bkSummonsNotifs.map((notif) => {
                      const summonsStatus = String(notif.data?.status || 'DIKIRIM').toUpperCase();
                      const statusBadge =
                        summonsStatus === 'HADIR'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : summonsStatus === 'TIDAK_HADIR'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                          : 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/40';
                      return (
                        <div
                          key={notif.id}
                          className="p-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/80 border border-amber-200/80 dark:border-amber-800/50 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className={cn('px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold uppercase border', statusBadge)}>
                                {summonsStatus === 'BARU' ? 'DIJADWALKAN' : summonsStatus}
                              </span>
                              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                {notif.title}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                              {new Date(notif.created_at).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {notif.message}
                          </p>
                          {notif.data?.keterangan_pertemuan && (
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 pt-0.5">
                              Catatan Pertemuan: {notif.data.keterangan_pertemuan}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Banner Dinamis Fase Operasional Sekolah & Status Anak */}
              <ParentDynamicPhaseBanner
                phase={schoolPhase}
                isLoading={loadingSchoolPhase}
                studentName={student.nama_siswa}
                onNavigateTab={(tab) => handleTabChange(tab)}
              />

              {/* Quick Access Card: Denah Lokasi Pembagian Rapor */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
                    <MapPin size={18} />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                      Denah Lokasi Pembagian Rapor
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Lihat posisi ruang kelas <span className="font-bold">{student.kelas || '-'}</span> &amp; Wali Kelas pada peta sekolah.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleTabChange('denah')}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shrink-0"
                >
                  <MapPin size={13} className="mr-1.5" />
                  Buka Denah Lokasi
                </Button>
              </div>

              {/* 3 Metric Cards Grid (Adopsi Layout Gambar 1) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
                {/* Card 1: Kehadiran di Sekolah Hari Ini (Dilengkapi Anti False-Alarm Fase) */}
                {(() => {
                  const isBelumHadir = today.status === 'BELUM_HADIR';
                  const isPklActive = Boolean(schoolPhase?.student_pkl?.is_active);
                  const isOffSchool = Boolean(schoolPhase?.is_holiday || schoolPhase?.is_weekend);
                  const isSuspendedNonKbm = Boolean(schoolPhase?.is_kbm_suspended);

                  let cardStatusText = statusLabel;
                  let cardStatusColor =
                    today.status === 'HADIR' && !isTerlambat
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isTerlambat
                      ? 'text-amber-600 dark:text-amber-400'
                      : today.status === 'ALPA'
                      ? 'text-rose-600 dark:text-rose-400'
                      : today.status === 'SAKIT' || today.status === 'IZIN'
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-700 dark:text-slate-300';
                  let cardSubText =
                    today.status === 'HADIR'
                      ? `Pintu Masuk Utama • ${isTerlambat ? 'Terlambat' : 'Tepat Waktu'}${
                          today.waktu_pulang
                            ? ` • Pulang ${new Date(today.waktu_pulang).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })} WIB`
                            : ''
                        }`
                      : isBelumHadir
                      ? 'Belum ada catatan masuk sekolah hari ini'
                      : 'Status tercatat untuk hari ini';

                  if (isBelumHadir) {
                    if (isPklActive) {
                      cardStatusText = 'SEDANG PKL';
                      cardStatusColor = 'text-indigo-600 dark:text-indigo-400';
                      cardSubText = `Praktik kerja di ${schoolPhase?.student_pkl?.mitra_nama || 'Mitra Industri'}`;
                    } else if (isOffSchool) {
                      cardStatusText = 'LIBUR SEKOLAH';
                      cardStatusColor = 'text-sky-600 dark:text-sky-400';
                      cardSubText = 'Tidak ada jadwal masuk sekolah hari ini';
                    } else if (isSuspendedNonKbm) {
                      cardStatusText = 'NON-KBM';
                      cardStatusColor = 'text-indigo-600 dark:text-indigo-400';
                      cardSubText = schoolPhase?.title || 'Kegiatan non-KBM / pengolahan rapor';
                    }
                  }

                  return (
                    <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                          Kehadiran di Sekolah Hari Ini
                        </span>
                        <div className={cn('text-lg sm:text-xl font-black uppercase', cardStatusColor)}>
                          {cardStatusText}{' '}
                          {today.waktu_masuk
                            ? `(${new Date(today.waktu_masuk).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })} WIB)`
                            : ''}
                        </div>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {cardSubText}
                        </p>
                      </div>
                      <div
                        className={cn(
                          'w-10 h-10 rounded-2xl flex items-center justify-center shrink-0',
                          today.status === 'HADIR'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : today.status === 'ALPA'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : isBelumHadir && (isPklActive || isOffSchool || isSuspendedNonKbm)
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        )}
                      >
                        <CheckCircle2 size={20} />
                      </div>
                    </div>
                  );
                })()}

                {/* Card 2: Poin Kedisiplinan Anak */}
                <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                      Total Poin Kehadiran
                    </span>
                    <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-white font-mono">
                      {summary.total_poin ?? 0} Poin
                    </div>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Hadir: <span className="text-emerald-600 font-bold">{summary.hadir}</span> • Izin: <span className="text-blue-600 font-bold">{summary.izin}</span> • Sakit: <span className="text-purple-600 font-bold">{summary.sakit}</span> • Alpa: <span className="text-rose-600 font-bold">{summary.alpa}</span>
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                    <ShieldCheck size={20} />
                  </div>
                </div>

                {/* Card 3: Pesan WhatsApp Orang Tua */}
                <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                      Pesan WhatsApp Orang Tua
                    </span>
                    <div className="text-base sm:text-lg font-black text-blue-600 dark:text-blue-400 truncate">
                      {data?.orang_tua?.no_hp ? `Aktif (${data.orang_tua.no_hp})` : 'Belum Terdaftar'}
                    </div>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Kabar otomatis saat anak tiba atau pulang
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-2xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
                    <Phone size={20} />
                  </div>
                </div>
              </div>

              {/* 🌟 Ringkasan Perkembangan Holistik Anak (Personal 360° Ramah Orang Tua) */}
              <ParentHolisticSummaryCard
                siswaId={student.siswa_id}
                studentName={student.nama_siswa}
                onNavigateTab={handleTabChange}
              />

              {/* Kabar Aktivitas Anak di Sekolah Container (Data Asli Anak) */}
              <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <Activity size={18} className="text-emerald-600 dark:text-emerald-400" />
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                      Kabar Aktivitas {student.nama_siswa} Hari Ini
                    </h3>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                    Data Langsung
                  </span>
                </div>

                {/* Feed Items List (Real Data: Tracking Harian + Notifikasi Anak) */}
                {(loadingTracking || loadingNotifs) && (dailyTracking?.kegiatan?.length || 0) === 0 && notifications.length === 0 ? (
                  <div className="py-8 text-center text-xs font-semibold text-slate-400">
                    Memuat kabar aktivitas {student.nama_siswa}...
                  </div>
                ) : (dailyTracking?.kegiatan?.length || 0) === 0 && notifications.length === 0 ? (
                  <div className="py-8 text-center space-y-1.5">
                    <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                      {schoolPhase?.is_holiday || schoolPhase?.is_weekend
                        ? `Hari ini libur sekolah untuk ${student.nama_siswa}`
                        : schoolPhase?.student_pkl?.is_active
                        ? `${student.nama_siswa} sedang dalam jadwal PKL di ${
                            schoolPhase.student_pkl.mitra_nama || 'Mitra Industri'
                          }`
                        : schoolPhase?.is_kbm_suspended
                        ? `Tidak ada jadwal KBM reguler untuk ${student.nama_siswa} hari ini`
                        : `Belum ada aktivitas sekolah untuk ${student.nama_siswa} hari ini`}
                    </p>
                    <p className="text-xs text-slate-400">
                      {schoolPhase?.is_holiday || schoolPhase?.is_weekend
                        ? 'Tidak ada jadwal pembelajaran maupun kewajiban absensi di sekolah hari ini.'
                        : schoolPhase?.student_pkl?.is_active
                        ? 'Pemantauan berlangsung di tempat PKL bersama guru pembimbing dan instruktur industri.'
                        : schoolPhase?.is_kbm_suspended
                        ? 'Pembelajaran reguler sedang dijeda sesuai agenda sekolah; Anda dapat memantau e-Rapor atau rekap semester.'
                        : 'Kabar akan muncul otomatis saat anak tiba di sekolah, mengikuti pelajaran, atau pulang.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(dailyTracking?.kegiatan || []).map((keg, idx) => {
                      const st = String(keg.status || '').toUpperCase();
                      const badgeColor =
                        st === 'HADIR' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' :
                        st === 'TERLAMBAT' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30' :
                        st === 'ALPA' ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30' :
                        'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30';
                      const iconColor =
                        st === 'HADIR' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' :
                        st === 'TERLAMBAT' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' :
                        st === 'ALPA' ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400' :
                        'bg-blue-500/15 text-blue-600 dark:text-blue-400';

                      return (
                        <div key={`keg-${idx}`} className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-all">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5", iconColor)}>
                              <Clock size={20} />
                            </div>
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap text-[10px] font-bold">
                                <span className={cn("px-2 py-0.5 rounded-md font-mono uppercase tracking-wider border", badgeColor)}>
                                  {getFriendlyStatus(st)}
                                </span>
                              </div>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                                {keg.jenis_kegiatan}
                              </h4>
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Tercatat untuk {student.nama_siswa} hari ini
                              </p>
                            </div>
                          </div>

                          <span className="text-xs font-mono font-extrabold text-slate-500 dark:text-slate-400 shrink-0 self-end sm:self-auto">
                            {keg.waktu !== '-' ? `${keg.waktu} WIB` : '-'}
                          </span>
                        </div>
                      );
                    })}

                    {notifications.map((notif) => {
                      const isBkSummons = notif.type === 'BK_SUMMONS_ISSUED';
                      return (
                        <div key={notif.id} className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-all">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <div className={cn(
                              "w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5",
                              isBkSummons
                                ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400"
                            )}>
                              {isBkSummons ? <AlertTriangle size={20} /> : <Bell size={20} />}
                            </div>
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap text-[10px] font-bold">
                                <span className={cn(
                                  "px-2 py-0.5 rounded-md font-mono uppercase tracking-wider border",
                                  isBkSummons
                                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                    : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30"
                                )}>
                                  {isBkSummons ? 'PANGGILAN BP/BK' : 'PEMBERITAHUAN'}
                                </span>
                              </div>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                                {notif.title}
                              </h4>
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {notif.message}
                              </p>
                            </div>
                          </div>

                          <span className="text-xs font-mono font-extrabold text-slate-500 dark:text-slate-400 shrink-0 self-end sm:self-auto">
                            {new Date(notif.created_at).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            WIB
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>}

          {/* 🗓️ TAB 2: RIWAYAT KEHADIRAN ANAK (TABEL REKAP SEPERTI SISWA) */}
          {activeTab === 'kehadiran' && <motion.div key="tab-kehadiran" initial={{
          opacity: 0,
          y: 8
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: -8
        }} transition={{
          duration: 0.2
        }}>
              <ParentKehadiranTab siswaId={student.siswa_id} studentName={student.nama_siswa} />
            </motion.div>}

          {/* 📝 TAB 3: PERIZINAN (1-TAP) */}
          {activeTab === 'perizinan' && <motion.div key="tab-perizinan" initial={{
          opacity: 0,
          y: 8
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: -8
        }} transition={{
          duration: 0.2
        }} className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
              {/* Left Column: Form 1-Tap Pengajuan Izin Anak */}
              <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                <div className="space-y-1 pb-2 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <FileText size={20} className="text-amber-500" />
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                      Kirim Surat Izin Anak
                    </h3>
                  </div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Sampaikan kabar jika anak berhalangan hadir langsung ke Wali Kelas
                  </p>
                </div>

                <form onSubmit={handleSendLeaveRequest} className="space-y-4">
                  {/* Jenis Perizinan (Segmented Buttons) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Jenis Perizinan
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <button type="button" onClick={() => setJenisIzin('sakit')} className={cn("py-2.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer", jenisIzin === 'sakit' ? "bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-600/20" : "bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:bg-slate-100")}>
                        🩺 Sakit
                      </button>
                      <button type="button" onClick={() => setJenisIzin('izin')} className={cn("py-2.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer", jenisIzin === 'izin' ? "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20" : "bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:bg-slate-100")}>
                        🏠 Izin
                      </button>
                    </div>
                  </div>

                  {/* Alasan / Keterangan Lengkap */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Alasan / Keterangan Lengkap
                    </label>
                    <textarea rows={3} value={alasanIzin} onChange={e => setAlasanIzin(e.target.value)} placeholder="Contoh: Ananda sakit demam tinggi sejak semalam, saran dokter istirahat total 2 hari." className="w-full p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 text-xs font-medium focus:outline-none focus:border-amber-500 transition-all placeholder:text-slate-400" />
                  </div>

                  {/* Lampiran Foto Surat Dokter / Catatan */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                      Lampiran Foto Surat Dokter / Bukti (Opsional)
                    </label>
                    <label className="p-4 sm:p-5 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 text-center hover:border-amber-500/50 transition-all cursor-pointer block group">
                      <input type="file" accept="image/*,application/pdf" onChange={e => setAttachmentFile(e.target.files?.[0] || null)} className="hidden" />
                      <div className="w-9 h-9 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-1.5 group-hover:scale-110 transition-transform">
                        <FileText size={18} />
                      </div>
                      <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                        {attachmentFile ? attachmentFile.name : 'Klik untuk Pilih Foto Surat Dokter / Bukti'}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-400 mt-0.5">
                        {attachmentFile ? `${(attachmentFile.size / 1024).toFixed(1)} KB` : 'Format foto (JPG/PNG) atau PDF, maksimal 5 MB'}
                      </p>
                    </label>
                  </div>

                  {/* Submit Button */}
                  <Button type="submit" disabled={isSubmittingIzin} className="w-full h-11 rounded-2xl text-xs font-extrabold bg-amber-600 hover:bg-amber-700 text-white border-none flex items-center justify-center gap-2 shadow-lg shadow-amber-600/20 cursor-pointer disabled:opacity-50">
                    {isSubmittingIzin ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
                    <span>{isSubmittingIzin ? 'Mengirim Surat Izin...' : 'Kirim Surat Izin ke Wali Kelas'}</span>
                  </Button>
                </form>
              </div>

              {/* Right Column: Riwayat Surat Izin Diajukan */}
              <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
                <div className="pb-2 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                    Riwayat Surat Izin Diajukan
                  </h3>
                  <span className="text-xs font-bold text-slate-400 font-mono">
                    {leaveHistory.length} Surat
                  </span>
                </div>

                <div className="space-y-3">
                  {leaveHistory.map(item => <div key={item.id} className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800/80 space-y-3 hover:border-slate-300 dark:hover:border-slate-700 transition-all">
                      <div className="flex items-center justify-between">
                        <span className={cn("px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border", item.badgeColor)}>
                          {item.jenis}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 font-bold">
                          {item.timestamp}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-relaxed">
                        "{item.alasan}"
                      </p>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800/60 text-xs font-medium">
                        <span className="text-slate-400 text-[11px]">Status Penerimaan Wali Kelas:</span>
                        <span className={cn("font-bold flex items-center gap-1.5", item.statusColor)}>
                          <CheckCircle2 size={14} />
                          {item.statusText}
                        </span>
                      </div>
                    </div>)}
                </div>
              </div>
            </motion.div>}

          {/* 🛡️ TAB 4: POIN & CATATAN (PRESTASI, PELANGGARAN & CATATAN BK ASLI) */}
          {activeTab === 'catatan' && (
            <motion.div
              key="tab-catatan"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <ParentPoinCatatanTab siswaId={student.siswa_id} studentName={student.nama_siswa} />
            </motion.div>
          )}

          {/* 🎓 TAB: RAPOR & NILAI ANAK */}
          {activeTab === 'rapor' && <motion.div key="tab-rapor" initial={{
          opacity: 0,
          y: 8
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: -8
        }} transition={{
          duration: 0.2
        }}>
              <ParentRapor embedded />
            </motion.div>}

          {/* 🗺️ TAB: DENAH LOKASI PEMBAGIAN RAPOR */}
          {activeTab === 'denah' && <motion.div key="tab-denah" initial={{
          opacity: 0,
          y: 8
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: -8
        }} transition={{
          duration: 0.2
        }}>
              <ParentDenahRaporTab siswaId={student.siswa_id} studentName={student.nama_siswa} />
            </motion.div>}

          {/* 💬 TAB: CHAT WALI KELAS */}
          {activeTab === 'chat' && <motion.div key="tab-chat" initial={{
          opacity: 0,
          y: 8
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: -8
        }} transition={{
          duration: 0.2
        }}>
              <ParentChat embedded />
            </motion.div>}

          {/* 👤 TAB 5: PROFIL ORTU & PENGATURAN NOTIFIKASI WA */}
          {activeTab === 'profil' && <motion.div key="tab-profil" initial={{
          opacity: 0,
          y: 8
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: -8
        }} transition={{
          duration: 0.2
        }} className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
              {/* Header Title */}
              <div className="pb-2 border-b border-slate-100 dark:border-slate-800/80">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  Profil &amp; Pengaturan Pesan WhatsApp
                </h3>
              </div>

              {/* Notification Setting Card (Adopsi Layout Mockup Profil Ortu) */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-950/70 border border-amber-500/30 dark:border-amber-500/20 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Phone size={20} />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      Kabar Otomatis via WhatsApp
                    </h4>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Kirimkan pesan WhatsApp ke nomor Anda setiap kali anak tiba di sekolah, pulang, atau tidak masuk kelas
                    </p>
                  </div>
                </div>

                <span className="px-3.5 py-1 rounded-full text-xs font-extrabold bg-emerald-500 text-white shadow-sm shrink-0">
                  Aktif
                </span>
              </div>
            </motion.div>}
        </AnimatePresence>

        {/* ────────────────────────────────────────────────────────────────── */}
        {/* MOBILE FIXED BOTTOM NAVIGATION BAR (lg:hidden)                     */}
        {/* ────────────────────────────────────────────────────────────────── */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200/80 dark:border-slate-800 px-1 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex justify-around items-center shadow-xl">
          {tabs.filter((t) => ['ringkasan', 'kehadiran', 'rapor', 'denah', 'chat'].includes(t.id)).map(tab => {
          const TabIcon = tab.icon;
          const isTabActive = activeTab === tab.id;
          return <button key={tab.id} type="button" onClick={() => handleTabChange(tab.id)} className={cn("flex flex-col items-center justify-center gap-0.5 p-1 rounded-xl text-[10px] font-bold transition-all duration-200 select-none flex-1 relative cursor-pointer", isTabActive ? "text-emerald-600 dark:text-emerald-400 font-black" : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200")}>
                <div className={cn("p-1.5 rounded-xl transition-all relative", isTabActive ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-transparent")}>
                  <TabIcon size={18} />
                  {tab.badge && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-purple-500 text-white text-[8px] font-black flex items-center justify-center border border-white dark:border-slate-900">
                      {tab.badge}
                    </span>}
                </div>
                <span className="truncate max-w-[64px]">{tab.label}</span>
              </button>;
        })}
        </div>

        {/* Modal Lapor Sakit/Izin */}
        <ReportAbsenceModal isOpen={isReportModalOpen} onClose={() => setIsReportModalOpen(false)} studentId={student.siswa_id} onSuccess={() => {
        getParentDashboard().then(setData).catch(console.error);
      }} />
      </div>
    </div>;
}