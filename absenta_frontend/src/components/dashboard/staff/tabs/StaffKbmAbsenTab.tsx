import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { 
  BookOpen, Clock, Camera, CheckCircle2, AlertCircle, X, 
  ChevronDown, ChevronUp, PlayCircle, FileText, Users, Sparkles, RefreshCw, LogIn, Volume2, Layers, Eye, Laptop
} from 'lucide-react';

import { 
  createSesiAbsensi, 
  updateSesiStatus, 
  getPresensiTerpaduSesi, 
  getTrackingHarianGuruMe 
} from '../../../../api/attendanceGerbang.api';
import { selfieGuruKegiatan } from '../../../../api/attendance/unifiedKegiatan.api';

import { toLocalDate, formatLocalDateTime, getVirtualDate } from '../../../../utils/attendance/time';
import { SesiAttendanceList, type SesiAttendanceRecord } from '../../../attendance/sesi/SesiAttendanceList';
import { JurnalKbmModal } from '../../../kurikulum/JurnalKbmModal';
import { BukaSesiFotoModal } from '../modals/BukaSesiFotoModal';
import { PhotoPreviewModal } from '../../../dashboard/shared/kbm/PhotoPreviewModal';
import { Button } from '../../../ui';
import { cn } from '../../../../lib/utils';
import { getTeacherStatusMeta, getSessionStatusMeta } from '../../../../utils/kbm-normalizer';
import { UniversalKbmCard } from '../../../dashboard/shared/kbm/UniversalKbmCard';
import {
  KbmOperationalNoticeBanner,
  type KbmOperationalPeriodSummary,
} from '../../../dashboard/shared/kbm/KbmOperationalNoticeBanner';
import { RekapJurnalPanel } from '../kbm/RekapJurnalPanel';
import { TeacherRefleksiKelasCard } from '../beranda/TeacherRefleksiKelasCard';
import { PerangkatAjarPanel } from '../kbm/PerangkatAjarPanel';
import { JadwalInvalPanel } from '../kbm/JadwalInvalPanel';
import { BahanAjarReaderModal } from '../../../kurikulum/bahan-ajar/BahanAjarReaderModal';
import { TeacherKbmLiveWorkspaceModal } from '../modals/TeacherKbmLiveWorkspaceModal';
import { SesiScanningModal } from '../../../attendance/sesi/SesiScanningModal';
import { useTeacherSesiScanner } from '../../../../hooks/attendance/useTeacherSesiScanner';
import { UniversalEcosystemTopbar } from '@/components/dashboard/roles/common';
import { useSessionWindowAlert, getSessionAlertDetails } from '../../../../hooks/attendance/useSessionWindowAlert';
import { 
  playSessionAlarmSound, 
  startFindDeviceAlarm, 
  stopFindDeviceAlarm, 
  triggerVibration, 
  requestNotificationPermission,
  notifySessionReady,
  notifySessionPhase
} from '../../../../utils/audioUtils';

export interface TimelineItem {
  id: string;
  jam_mulai: string;
  jam_selesai: string;
  slot_mulai?: number;
  slot_selesai?: number;
  jamLabel?: string;
  kelas_nama: string;
  kelas_id: string;
  mapel_id?: string;
  kegiatan: string;
  kegiatan_raw?: string;
  isLive: boolean;
  isFinished: boolean;
  session?: {
    id: string;
    status: 'AKTIF' | 'BERLANGSUNG' | 'SELESAI' | string;
    waktu_mulai?: string;
    waktu_selesai?: string;
    foto_bukti_url?: string;
    AbsenGuru?: Array<{
      status: string;
      waktu_tap?: string;
      is_terlambat?: boolean;
    }>;
    _summary?: {
      total: number;
      HADIR: number;
      TERLAMBAT: number;
      IZIN: number;
      SAKIT: number;
      ALPA: number;
    };
  } | null;
}

interface StaffKbmAbsenTabProps {
  guruId?: string;
  guruNama?: string;
  timelineItems: TimelineItem[];
  operationalPeriods?: KbmOperationalPeriodSummary[];
  isLoadingTimeline?: boolean;
  onRefreshTimeline?: () => void;
}

export const StaffKbmAbsenTab: React.FC<StaffKbmAbsenTabProps> = ({
  guruId,
  guruNama,
  timelineItems = [],
  operationalPeriods = [],
  isLoadingTimeline = false,
  onRefreshTimeline,
}) => {
  const queryClient = useQueryClient();
  const today = toLocalDate();

  // Accordion State: Track which schedule item is expanded
  const [expandedScheduleId, setExpandedScheduleId] = useState<string | null>(null);
  const hasAutoExpandedRef = React.useRef<boolean>(false);

  // Photo Modal State
  const [photoModalOpen, setPhotoModalOpen] = useState<boolean>(false);
  const [targetJadwal, setTargetJadwal] = useState<TimelineItem | null>(null);

  // Jurnal Modal State
  const [journalModalOpen, setJournalModalOpen] = useState<boolean>(false);
  const [targetJournalSesi, setTargetJournalSesi] = useState<{ id: string; progres?: any; sesi?: any } | null>(null);

  // Photo Preview Lightbox State
  const [previewPhotoData, setPreviewPhotoData] = useState<{
    photoUrl: string;
    guruNama?: string;
    kelasNama?: string;
    mapelNama?: string;
    timestamp?: string;
  } | null>(null);

  // Bahan Ajar Digital Reader State
  const [readerModalOpen, setReaderModalOpen] = useState<boolean>(false);
  const [readerContext, setReaderContext] = useState<{
    perangkatId?: string;
    mapelId?: string;
    mapelNama?: string;
    kelasNama?: string;
    tingkat?: number;
    fase?: string;
  }>({});

  const handleOpenBahanAjar = useCallback((item: any) => {
    setReaderContext({
      perangkatId: item.perangkat_ajar_id || item.mapel_id || item.Mapel?.id,
      mapelId: item.mapel_id || item.Mapel?.id || item.session?.mapel_id,
      mapelNama: item.kegiatan || item.mapel_nama || item.Mapel?.nama_mapel,
      kelasNama: item.kelas_nama,
      tingkat: item.tingkat,
      fase: item.fase
    });
    setReaderModalOpen(true);
  }, []);

  // Satu Kabel: Data timelineItems sudah digabung & diagregasi oleh Server (SesiLifecycleService)
  const mergedTimelineItems = (timelineItems as unknown as TimelineItem[]) || [];

  // Auto-expand on initial load: prefer live session > active session > upcoming session.
  // If all sessions are finished or overdue, DO NOT auto-expand any item.
  useEffect(() => {
    if (mergedTimelineItems.length > 0 && !hasAutoExpandedRef.current) {
      hasAutoExpandedRef.current = true;

      // Priority 1: genuinely LIVE session (server flag, not overdue)
      const liveItem = mergedTimelineItems.find(item => item.isLive && !item.is_overdue);

      // Priority 2: session that is BERLANGSUNG in DB AND not overdue
      const activeItem = !liveItem && mergedTimelineItems.find(item => {
        if (item.is_overdue) return false;
        return item.session && item.session.status !== 'SELESAI';
      });

      // Priority 3: first item that is upcoming (not overdue and not finished)
      const upcomingItem = !liveItem && !activeItem && mergedTimelineItems.find(item =>
        !item.is_overdue && !item.isFinished
      );

      const target = liveItem || activeItem || upcomingItem;
      if (target) {
        setExpandedScheduleId(target.id);
      }
    }
  }, [mergedTimelineItems]);

  // Query: Tracking Kehadiran Tap Gerbang Guru Hari Ini
  const { data: trackingRes } = useQuery({
    queryKey: ['guru-tracking-harian-tab', today, guruId],
    queryFn: () => getTrackingHarianGuruMe({ tanggal: today }),
    enabled: !!guruId,
    staleTime: 60000,
  });
  const trackingData = trackingRes?.data;

  // Active Session Presensi Terpadu Query (Realtime Student List)
  const activeTimelineItem = timelineItems.find(item => item.id === expandedScheduleId);
  const activeSesiId = activeTimelineItem?.session?.id;

  const { data: presensiRes, isLoading: loadingPresensi } = useQuery({
    queryKey: ['sesi-detail-attendance', activeSesiId],
    queryFn: () => getPresensiTerpaduSesi(activeSesiId!),
    enabled: !!activeSesiId,
    refetchInterval: 15000, // 15 detik auto-refresh saat sesi aktif
  });

  const studentRecords: SesiAttendanceRecord[] = presensiRes?.data || [];
  const [workspaceItem, setWorkspaceItem] = useState<TimelineItem | null>(null);
  const sesiScanner = useTeacherSesiScanner({
    onSuccess: () => {
      if (onRefreshTimeline) onRefreshTimeline();
    },
  });

  // Mutation: Buka Sesi KBM baru atau Selfie Kegiatan Guru dengan foto
  const openSessionMutation = useMutation({
    mutationFn: async (payload: { jadwal: TimelineItem; fotoDataUrl: string }) => {
      const foto = payload.fotoDataUrl;
      const isKegiatanSelfie = Boolean(
        (payload.jadwal as any).is_guru_kegiatan_selfie_card ||
        (payload.jadwal as any).session?.is_guru_kegiatan_selfie_card
      );
      if (isKegiatanSelfie) {
        const rawSesiId = (payload.jadwal as any).session?.id || payload.jadwal.id;
        return selfieGuruKegiatan({
          sesi_id: rawSesiId && !String(rawSesiId).startsWith('keg_virtual_') ? String(rawSesiId) : undefined,
          jadwal_kegiatan_id: (payload.jadwal as any).jadwal_kegiatan_id || (payload.jadwal as any).session?.jadwal_kegiatan_id || undefined,
          jenis_kegiatan: (payload.jadwal as any).jenis_kegiatan || payload.jadwal.kegiatan || undefined,
          foto_bukti: foto,
        });
      }
      const nowISO = formatLocalDateTime(getVirtualDate());
      const rawJadwalId = (payload.jadwal as any).jadwal_kbm_id || payload.jadwal.id;
      const cleanJadwalId = rawJadwalId ? String(rawJadwalId).replace(/^sched_/, '') : undefined;
      const jamSelesai = (payload.jadwal as any).jam_selesai || null;
      const waktuSelesaiISO = jamSelesai ? `${today}T${jamSelesai}:00${formatLocalDateTime(getVirtualDate()).slice(19)}` : undefined;
      return createSesiAbsensi({
        jadwal_kbm_id: cleanJadwalId,
        kelas_id: payload.jadwal.kelas_id,
        mapel_id: payload.jadwal.mapel_id,
        guru_id: guruId,
        jenis_kegiatan: 'KBM',
        tanggal: today,
        waktu_mulai: nowISO,
        waktu_selesai: waktuSelesaiISO,  // ← wajib agar auto-close job bisa tutup sesi
        foto_kegiatan: foto,
      } as any);
    },
    onSuccess: (res: any, variables) => {
      const isKegiatanSelfie = Boolean(
        (variables.jadwal as any).is_guru_kegiatan_selfie_card ||
        (variables.jadwal as any).session?.is_guru_kegiatan_selfie_card
      );
      const namaKegiatan = (variables.jadwal as any).mapel_nama || (variables.jadwal as any).mapel || variables.jadwal.kegiatan || (variables.jadwal as any).Mapel?.nama_mapel || 'Mata Pelajaran';
      toast.success(isKegiatanSelfie ? (res?.message || `Selfie ${namaKegiatan} berhasil dicatat!`) : `Sesi KBM ${namaKegiatan} berhasil dibuka!`);
      setPhotoModalOpen(false);
      setTargetJadwal(null);
      queryClient.invalidateQueries({ queryKey: ['staff-timeline-unified'] });
      queryClient.invalidateQueries({ queryKey: ['sesi-absensi'] });
      queryClient.invalidateQueries({ queryKey: ['guru-monitoring-unified'] });
      queryClient.invalidateQueries({ queryKey: ['sesi-detail-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['unified-kegiatan-terminal-feed'] });
      queryClient.invalidateQueries({ queryKey: ['unified-kegiatan-pendamping'] });
      if (onRefreshTimeline) onRefreshTimeline();

      // 🎯 Auto-launch Meja Kerja Kelas saat sesi KBM berhasil dibuka (bukan kartu selfie kegiatan)
      if (!isKegiatanSelfie && res?.data) {
        setWorkspaceItem({
          ...variables.jadwal,
          session: res.data,
          isLive: true
        });
      }
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Terjadi kesalahan';
      toast.error('Gagal menyimpan presensi: ' + msg);
    },
  });

  const handleOpenPhotoModal = (jadwal: TimelineItem) => {
    setTargetJadwal(jadwal);
    setPhotoModalOpen(true);
  };

  const handleConfirmBukaSesi = useCallback((capturedPhotoUrl: string) => {
    if (!targetJadwal) return;
    openSessionMutation.mutate({ jadwal: targetJadwal, fotoDataUrl: capturedPhotoUrl });
  }, [targetJadwal, openSessionMutation]);

  const handleOpenJournalModal = (sesi: { id: string; progres?: any; sesi?: any }) => {
    setTargetJournalSesi(sesi);
    setJournalModalOpen(true);
  };

  // 🔔 Automatic Session Window Audio, Vibration & Push Alert (H-15 Menit)
  useSessionWindowAlert({
    schedules: mergedTimelineItems,
    enabled: true,
    roleLabel: 'guru',
    onOpenSession: handleOpenPhotoModal,
  });

  const handleTestAlertForSession = async (targetSession: TimelineItem) => {
    await requestNotificationPermission();

    const { title: rawTitle, body, phase, indicatorColor } = getSessionAlertDetails(targetSession as any);
    const title = `[TEST ALARM] ${rawTitle}`;
    const targetUrl = '/dashboard?tab=kbm';

    notifySessionPhase(phase, title, body, targetUrl);

    toast((t) => (
      React.createElement('div', { className: 'flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm p-1' },
        React.createElement('div', { className: 'space-y-1' },
          React.createElement('p', { className: 'font-black text-white flex items-center gap-2 text-sm' },
            React.createElement('span', { className: `w-2.5 h-2.5 rounded-full ${indicatorColor} animate-ping inline-block` }),
            title
          ),
          React.createElement('p', { className: 'text-xs text-slate-300' }, body)
        ),
        React.createElement('div', { className: 'flex items-center gap-2 self-end sm:self-center shrink-0' },
          React.createElement('button', {
            onClick: () => {
              stopFindDeviceAlarm();
              toast.dismiss(t.id);
            },
            className: 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 cursor-pointer transition-all'
          }, 'Tutup'),
          React.createElement('button', {
            onClick: () => {
              stopFindDeviceAlarm();
              toast.dismiss(t.id);
              handleOpenPhotoModal(targetSession);
            },
            className: 'px-3 py-1.5 rounded-xl text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer shadow-lg shadow-emerald-500/20 active:scale-95 transition-all'
          }, '📸 Buka Sesi KBM')
        )
      )
    ), {
      id: `session-test-alert-${targetSession.id}`,
      duration: 12000,
      position: 'top-right',
      style: {
        background: '#090d16',
        border: '1.5px solid rgba(99, 102, 241, 0.4)',
        color: '#f8fafc',
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.7)',
        borderRadius: '16px',
        padding: '12px 16px',
      }
    });
  };

  const handleTestAlertSound = () => {
    if (mergedTimelineItems.length > 0) {
      const candidate = mergedTimelineItems.find(it => !it.isFinished && !it.session?.foto_kegiatan) || mergedTimelineItems[0];
      handleTestAlertForSession(candidate);
    } else {
      const dummySession: TimelineItem = {
        id: 'test-session-1',
        jam_mulai: '08:45',
        jam_selesai: '10:15',
        kelas_nama: 'X AKL 1',
        kegiatan: 'Bahasa Indonesia (KBM)',
      };
      handleTestAlertForSession(dummySession);
    }
  };

  // Internal Sub-tab State (Hanya 3 Sub-tab: Agenda & Jurnal, Perangkat Ajar, Inval)
  const [activeKbmSubTab, setActiveKbmSubTab] = useState<'agenda' | 'perangkat-ajar' | 'inval'>('agenda');

  return (
    <motion.div
      key="tab-kbm-absen-rebuilt"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-5 sm:space-y-6"
    >
      {/* ── UNIVERSAL ECOSYSTEM TOPBAR (Mobile Guru) ── */}
      <UniversalEcosystemTopbar
        ecosystem="portal"
        title={activeKbmSubTab === 'agenda' ? 'Jadwal & KBM Mengajar' : activeKbmSubTab === 'perangkat-ajar' ? 'Perangkat Ajar KBM' : 'Jadwal Guru Inval'}
        icon={activeKbmSubTab === 'perangkat-ajar' ? Layers : activeKbmSubTab === 'inval' ? Users : Clock}
        onRefresh={onRefreshTimeline}
        isRefreshing={isLoadingTimeline}
        className="lg:hidden"
      />

      {/* 1. SUB-TAB INTERNAL PILL BAR - RESPONSIF & SIMPLE */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800/90 w-full sm:w-fit shadow-xs">
        <button
          type="button"
          onClick={() => setActiveKbmSubTab('agenda')}
          className={cn(
            "py-2 px-2.5 sm:px-4 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 text-center",
            activeKbmSubTab === 'agenda'
              ? "bg-blue-600 text-white shadow-md shadow-blue-500/30"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          )}
        >
          <BookOpen size={14} className="shrink-0" />
          <span className="hidden sm:inline">Jurnal &amp; Presensi</span>
          <span className="sm:hidden">Jurnal</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveKbmSubTab('perangkat-ajar')}
          className={cn(
            "py-2 px-2.5 sm:px-4 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 text-center",
            activeKbmSubTab === 'perangkat-ajar'
              ? "bg-blue-600 text-white shadow-md shadow-blue-500/30"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          )}
        >
          <Layers size={14} className="shrink-0" />
          <span className="hidden sm:inline">Perangkat Ajar</span>
          <span className="sm:hidden">Perangkat</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveKbmSubTab('inval')}
          className={cn(
            "py-2 px-2.5 sm:px-4 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 text-center",
            activeKbmSubTab === 'inval'
              ? "bg-purple-600 text-white shadow-md shadow-purple-500/30"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          )}
        >
          <Users size={14} className="shrink-0" />
          <span className="hidden sm:inline">Guru Inval</span>
          <span className="sm:hidden">Inval</span>
        </button>
      </div>

      {activeKbmSubTab === 'perangkat-ajar' ? (
        <PerangkatAjarPanel guruId={guruId} />
      ) : activeKbmSubTab === 'inval' ? (
        <JadwalInvalPanel />
      ) : (
        <>
      {/* 2. MAIN ACCORDION SECTION: DAFTAR JADWAL KBM HARI INI */}
      <div className="space-y-3">
        {mergedTimelineItems.some((it: any) => it.is_pjj_daring || it.session?.is_pjj_daring) && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-700 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <Laptop size={20} className="text-white animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-500 text-white">
                    ⚡ Instruksi PJJ / KBM Daring Aktif
                  </span>
                  <h4 className="text-xs sm:text-sm font-black text-white truncate">
                    Pelaksanaan KBM Hari Ini Dialihkan ke Mode Daring (PJJ)
                  </h4>
                </div>
                <p className="text-[11px] text-violet-100/90 font-medium mt-0.5">
                  Klik tombol <strong>&ldquo;Ruang &amp; Jurnal PJJ&rdquo;</strong> pada kartu jadwal Anda untuk menyematkan Modul, Uraian Tugas, Referensi, atau membuka <strong>Live Virtual Class</strong> agar tercatat hadir mengajar.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between px-1 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <BookOpen size={14} />
            </div>
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <span>Jadwal Mengajar Hari Ini</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                {timelineItems.length} Sesi
              </span>
            </h3>
          </div>
        </div>

        <KbmOperationalNoticeBanner periods={operationalPeriods} />

        {timelineItems.length === 0 ? (
          <div className="py-6 px-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80 text-center space-y-2">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
              <BookOpen size={18} />
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">Tidak Ada Jadwal Mengajar Hari Ini</h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {operationalPeriods.length > 0
                  ? 'Jadwal KBM hari ini ditangguhkan oleh periode operasional aktif di atas.'
                  : 'Anda tidak memiliki jam KBM terdaftar untuk hari ini.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {mergedTimelineItems.map((item) => {
              const isExpanded = expandedScheduleId === item.id;
              const hasSession = Boolean(item.session);
              const sesi = item.session;
              const isLive = item.isLive ?? item.status?.isLive ?? false;
              const isReadyToOpen = (item as any).isReadyToOpen ?? item.status?.isReadyToOpen ?? false;
              const isFinished = item.isFinished ?? item.status?.isFinished ?? (sesi?.status === 'SELESAI');
              const isOverdue = item.is_overdue ?? item.status?.isOverdue ?? false;
              const isStartedByTeacher = Boolean(sesi?.foto_kegiatan || (item.guru_status && item.guru_status !== 'BELUM_TAP' && item.guru_status !== 'BELUM_HADIR' && item.guru_status !== 'ALPA'));

              const canExpand = false;

              return (
                <UniversalKbmCard
                  key={item.id}
                  mode="GURU"
                  item={item}
                  isExpanded={false}
                  onToggleExpand={undefined}
                  onOpenWorkspace={(it) => setWorkspaceItem(it)}
                  onOpenScanModal={() => sesiScanner.openScanModal(item)}
                  onOpenPhotoModal={handleOpenPhotoModal}
                  onOpenBahanAjar={handleOpenBahanAjar}
                  onViewPhoto={(it) => {
                    const pUrl = it.session?.foto_kegiatan || it.foto_kegiatan || it.session?.foto_bukti_url || (it as any).AbsenGuru?.[0]?.foto_bukti || (it as any).AbsenGuru?.[0]?.foto_masuk || (it as any).session?.AbsenGuru?.[0]?.foto_bukti;
                    if (pUrl) {
                      setPreviewPhotoData({
                        photoUrl: pUrl,
                        guruNama: guruNama || it.guru_nama,
                        kelasNama: it.kelas_nama,
                        mapelNama: it.kegiatan || it.mapel_nama,
                        timestamp: `${it.jam_mulai} - ${it.jam_selesai} WIB`,
                      });
                    }
                  }}
                  onOpenJournalModal={() => handleOpenJournalModal({
                    id: sesi?.id || item.id,
                    progres: (item as any).ProgresMateri || (sesi as any)?.ProgresMateri || (item as any).progres,
                    sesi: item
                  })}
                  onTestAlert={handleTestAlertForSession}
                  expandedContent={canExpand ? (
                    <div className="space-y-4">
                      {/* CASE 0: JADWAL KBM TELAH TERLEWAT (OVERDUE LOCK) */}
                      {isOverdue && !isFinished && (
                        <div className="p-4 sm:p-5 rounded-2xl border border-dashed border-rose-300 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/25 text-center space-y-3">
                          <div className="w-10 h-10 rounded-xl flex items-center justify-center mx-auto bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400">
                            <AlertCircle size={20} />
                          </div>
                          <div className="space-y-1 max-w-sm mx-auto">
                            <h5 className="text-xs sm:text-sm font-black text-rose-950 dark:text-rose-100">
                              Sesi KBM Telah Terlewat &amp; Terkunci
                            </h5>
                            <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80 font-medium">
                              Sesi terjadwal pukul {item.jam_mulai} - {item.jam_selesai} WIB dan batas waktu telah berakhir. Hubungi Piket/Kurikulum jika memerlukan koreksi kehadiran.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* CASE 2: SESI TELAH DIMULAI GURU ATAU SELESAI (DAFTAR PRESENSI SISWA) */}
                      {(isStartedByTeacher || isFinished || (isOverdue && hasSession)) && (
                        <div className="space-y-3">
                          {/* Header Detail Sesi */}
                          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                            <div className="space-y-0.5">
                              <span className="text-[10px] font-mono font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                ID Sesi: {sesi?.id}
                              </span>
                              <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                Presensi Siswa ({studentRecords.length || sesi?._summary?.total || 0} Siswa)
                              </h5>
                            </div>
                          </div>

                          {/* Daftar Presensi Siswa Component */}
                          {loadingPresensi ? (
                            <div className="py-8 text-center space-y-2">
                              <RefreshCw className="animate-spin text-emerald-400 mx-auto" size={20} />
                              <p className="text-xs font-semibold text-slate-400">Memuat Presensi Siswa...</p>
                            </div>
                          ) : (
                            <SesiAttendanceList
                              records={studentRecords}
                              isReportMode={Boolean(isOverdue || isFinished)}
                              sesi={{
                                id: sesi!.id,
                                status: isFinished ? 'SELESAI' : isOverdue ? 'SELESAI' : 'BERLANGSUNG',
                                guru_id: guruId,
                                nama_guru: guruNama,
                                waktu_mulai: (sesi as any)?.waktu_mulai || (item as any)?.jam_mulai_iso || (item as any)?.waktu_mulai,
                                jam_mulai: item.jam_mulai,
                                jam_selesai: item.jam_selesai,
                                JamPelajaran: {
                                  jam_mulai: item.jam_mulai,
                                  nama_guru: guruNama,
                                  guru_id: guruId
                                }
                              }}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  ) : undefined}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* ── CERMIN REFLEKSI KELAS ANONIM (HASIL EXIT TICKET DARI MEJA KELAS) ── */}
      <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80">
        <TeacherRefleksiKelasCard
          guruId={guruId}
          classOptions={Array.from(
            new Map(
              timelineItems
                .filter((t) => t.kelas_id && t.mapel_id)
                .map((t) => [
                  `${t.kelas_id}::${t.mapel_id}`,
                  {
                    kelas_id: t.kelas_id,
                    nama_kelas: t.kelas_nama,
                    mapel_id: t.mapel_id!,
                    nama_mapel: t.kegiatan,
                  },
                ])
            ).values()
          )}
        />
      </div>

      {/* ── REKAP JURNAL MENGAJAR PANEL (DI BAWAH JADWAL) ── */}
      <div className="space-y-3 pt-3 border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-center justify-between px-1 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <FileText size={14} />
            </div>
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <span>Riwayat Jurnal Mengajar</span>
            </h3>
          </div>
        </div>

        <RekapJurnalPanel guruId={guruId} />
      </div>
    </>
  )}

      {/* MODAL 1: BUKA SESI FOTO MODAL */}
      {targetJadwal && (
        <BukaSesiFotoModal
          isOpen={photoModalOpen}
          onClose={() => { setPhotoModalOpen(false); setTargetJadwal(null); }}
          onConfirm={handleConfirmBukaSesi}
          kelasNama={targetJadwal.kelas_nama}
          mapelNama={targetJadwal.kegiatan}
          guruNama={guruNama}
          jenisKegiatan={(targetJadwal as any).jenis_kegiatan}
          activityName={targetJadwal.kegiatan}
          title={(targetJadwal as any).is_guru_kegiatan_selfie_card ? `Selfie Kehadiran ${targetJadwal.kegiatan}` : undefined}
          instructionText={(targetJadwal as any).is_guru_kegiatan_selfie_card ? 'Ambil foto selfie di lokasi kegiatan untuk mencatat kehadiran dan mengaktifkan pengampunan keterlambatan sesi KBM pertama Anda.' : undefined}
          isLoading={openSessionMutation.isPending}
        />
      )}

      {/* MODAL 2: JURNAL KBM MODAL (EXISTING IN PROJECT) */}
      {targetJournalSesi && (
        <JurnalKbmModal
          isOpen={journalModalOpen}
          onClose={() => { setJournalModalOpen(false); setTargetJournalSesi(null); }}
          sesiId={targetJournalSesi.id}
          sesi={targetJournalSesi.sesi}
          initialData={targetJournalSesi.progres}
          onSuccess={() => {
            if (onRefreshTimeline) onRefreshTimeline();
          }}
        />
      )}

      {/* MODAL 3: PHOTO PREVIEW MODAL (LIGHTBOX) */}
      {previewPhotoData && (
        <PhotoPreviewModal
          isOpen={Boolean(previewPhotoData)}
          onClose={() => setPreviewPhotoData(null)}
          photoUrl={previewPhotoData.photoUrl}
          guruNama={previewPhotoData.guruNama}
          kelasNama={previewPhotoData.kelasNama}
          mapelNama={previewPhotoData.mapelNama}
          timestamp={previewPhotoData.timestamp}
        />
      )}

      {/* MODAL 4: BAHAN AJAR DIGITAL READER */}
      {readerModalOpen && (
        <BahanAjarReaderModal
          isOpen={readerModalOpen}
          onClose={() => setReaderModalOpen(false)}
          perangkatId={readerContext.perangkatId}
          mapelId={readerContext.mapelId}
          mapelNama={readerContext.mapelNama}
          kelasNama={readerContext.kelasNama}
          tingkat={readerContext.tingkat}
          fase={readerContext.fase}
          onOpenJurnal={(jurnalData) => {
            const sourceItem = (readerContext as any).sourceItem;
            const resolvedSesiId = sourceItem?.session?.id || activeSesiId;
            if (!resolvedSesiId) {
              toast.error('Silakan buka sesi mengajar terlebih dahulu sebelum mengisi Jurnal KBM.');
              return;
            }
            setJournalModalOpen(true);
            setTargetJournalSesi({
              id: resolvedSesiId,
              progres: {
                judul_materi: jurnalData.judul_materi,
                materi: jurnalData.judul_materi,
                deskripsi: jurnalData.deskripsi,
              }
            });
          }}
        />
      )}
      {/* MODAL 5: MEJA KERJA KELAS (ZEN LIVE WORKSPACE) */}
      {workspaceItem && (
        <TeacherKbmLiveWorkspaceModal
          isOpen={Boolean(workspaceItem)}
          onClose={() => setWorkspaceItem(null)}
          timelineItem={workspaceItem}
          guruId={guruId}
          guruNama={guruNama}
          onOpenPhotoModal={handleOpenPhotoModal}
          onOpenJournalModal={(it) => {
            const sId = it.session?.id || it.id;
            handleOpenJournalModal({ id: sId });
          }}
          onOpenBahanAjar={(it) => {
            handleOpenBahanAjar(it);
          }}
          onSessionFinished={() => {
            setWorkspaceItem(null);
            if (onRefreshTimeline) onRefreshTimeline();
          }}
        />
      )}

      {/* MODAL 6: SCAN RFID / QR SISWA */}
      {sesiScanner.isOpen && (
        <SesiScanningModal
          isOpen={sesiScanner.isOpen}
          onClose={sesiScanner.closeScanModal}
          scannerInputRef={sesiScanner.scannerInputRef}
          scannerInput={sesiScanner.scannerInput}
          setScannerInput={sesiScanner.setScannerInput}
          scanLoading={sesiScanner.scanLoading}
          onSubmitScan={sesiScanner.submitScan}
          inputModalSesiId={sesiScanner.sesiId}
          sessionAttendanceRecords={studentRecords}
          currentSession={sesiScanner.currentSession}
          kelasLabel={sesiScanner.kelasLabel}
        />
      )}
    </motion.div>
  );
};
