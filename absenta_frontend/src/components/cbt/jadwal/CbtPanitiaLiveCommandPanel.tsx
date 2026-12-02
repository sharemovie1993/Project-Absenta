import React, { useState, useMemo, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '@/components/ui';
import { UniversalSendWaModal } from '@/components/ui/UniversalSendWaModal';
import {
  Activity,
  Play,
  Pause,
  Copy,
  Check,
  Search,
  Clock,
  Users,
  DoorOpen,
  ArrowLeft,
  RotateCw,
  RotateCcw,
  CheckCircle2,
  Unlock,
  Sparkles,
  Layers,
  ChevronRight,
  ChevronDown,
  Filter,
  Calendar,
  BookOpen,
  ShieldCheck,
  TableProperties,
  SlidersHorizontal,
  ExternalLink,
  Trash2,
  MessageCircle,
  Loader2,
  Pencil,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { cbtApi, cbtQueryKeys } from '@/api/cbt.api';
import type { CbtJadwalUjian, CbtEventItem } from '@/types/cbt.types';
import { CbtDenahModal } from './CbtDenahModal';
import { CbtJadwalFormModal } from './CbtJadwalFormModal';
import { CbtProctorMonitoringView } from '../sesi/CbtProctorMonitoringView';
import { detectNodeTingkat, TINGKAT_STYLES } from '@/components/spasial/denahTingkatHelper';
import useConfirm from '@/hooks/useConfirm';
import { cn } from '@/lib/utils';
import { formatLocalTimeFromISO, formatLocalDateIndo, getTimezone, getTimezoneLabel, toLocalDate } from '@/utils/attendance/time';

interface CbtPanitiaLiveCommandPanelProps {
  topFlightDeck?: React.ReactNode;
  jadwalList: CbtJadwalUjian[];
  isLoadingJadwal: boolean;
  refetchJadwal: () => void;
  guruList?: any[];
  kelasList?: any[];
  onBackToPengawas?: () => void;
  activeEvent?: CbtEventItem | null;
  targetTingkat?: number[];
}

export type CbtMonitoringLensMode = 'ruangan' | 'hari_sesi' | 'mapel';

export const CbtPanitiaLiveCommandPanel: React.FC<CbtPanitiaLiveCommandPanelProps> = ({
  topFlightDeck,
  jadwalList = [],
  isLoadingJadwal,
  refetchJadwal,
  guruList = [],
  kelasList = [],
  activeEvent,
  targetTingkat,
}) => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  // ── 1. STATE LENSA MONITORING (DRIVEN-CENTRIC) ──
  const [lensMode, setLensMode] = useState<CbtMonitoringLensMode>('ruangan');
  const [editingJadwal, setEditingJadwal] = useState<CbtJadwalUjian | null>(null);

  // State Inspeksi Ruang Individual (Drill-Down Meja Pengawas)
  const [selectedInspectJadwalId, setSelectedInspectJadwalId] = useState<string | null>(null);

  // State Filter & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DRAFT' | 'PAUSED' | 'COMPLETED'>('ALL');
  const [tingkatFilter, setTingkatFilter] = useState<'ALL' | 10 | 11 | 12 | 13>('ALL');

  // State Denah Modal Spasial
  const [isDenahModalOpen, setIsDenahModalOpen] = useState(false);
  const [highlightRoomCode, setHighlightRoomCode] = useState<string | null>(null);
  const [highlightRoomLabel, setHighlightRoomLabel] = useState<string>('Pusat Komando CBT');

  // State Salin Token
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);

  // State Expansion untuk Lensa Mapel & Hari
  const [expandedMapelId, setExpandedMapelId] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  // Countdown Timer untuk Rotasi Token Otomatis
  const tokenIntervalMinutes = activeEvent?.token_refresh_interval ?? 0;
  const isAutoRotate = tokenIntervalMinutes > 0;
  const [secondsLeft, setSecondsLeft] = useState<number>(() => tokenIntervalMinutes * 60);

  useEffect(() => {
    if (!isAutoRotate) return;
    setSecondsLeft(tokenIntervalMinutes * 60);
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          return tokenIntervalMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [tokenIntervalMinutes, isAutoRotate]);

  const countdownText = useMemo(() => {
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [secondsLeft]);

  // Peta Nama Kelas dari Master Rombel
  const kelasMap = useMemo(() => {
    return new Map((kelasList || []).map((k: any) => [k.id, k.nama_kelas || k.nama]));
  }, [kelasList]);

  // Mutasi Aktivasi Tunggal
  const activateMutation = useMutation({
    mutationFn: (id: string) => cbtApi.activateJadwal(id),
    onSuccess: async () => {
      toast.success('Sesi ruang ujian aktif! Siswa dapat masuk.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' }),
      ]);
      refetchJadwal();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gagal mengaktifkan sesi'),
  });

  // Mutasi Jeda Tunggal
  const pauseMutation = useMutation({
    mutationFn: (id: string) => cbtApi.pauseJadwal(id),
    onSuccess: async () => {
      toast.success('Sesi ruang ujian dijeda.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' }),
      ]);
      refetchJadwal();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gagal menjeda sesi'),
  });

  // Mutasi Buat Ulang Token
  const regenerateTokenMutation = useMutation({
    mutationFn: (id: string) => cbtApi.regenerateToken(id),
    onSuccess: async (res) => {
      toast.success(`Token baru dibuat: ${res.token_ujian}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' }),
      ]);
      refetchJadwal();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gagal mengacak ulang token'),
  });

  // Mutasi Hapus Sesi Tunggal
  const deleteJadwalMutation = useMutation({
    mutationFn: (id: string) => cbtApi.deleteJadwal(id),
    onSuccess: async () => {
      toast.success('Sesi ujian berhasil dihapus.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' }),
      ]);
      refetchJadwal();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gagal menghapus sesi ujian'),
  });

  const handleDeleteSesi = async (j: CbtJadwalUjian) => {
    const pesertaCount = j._count?.Peserta || 0;
    const isConfirmed = await confirm({
      title: 'Hapus Sesi Ujian?',
      description: `Sesi "${j.nama_sesi || 'Sesi Ujian'}"${pesertaCount > 0 ? ` (${pesertaCount} data peserta terkait akan ikut terhapus)` : ''} akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`,
      confirmText: 'Ya, Hapus Sesi',
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (isConfirmed) {
      deleteJadwalMutation.mutate(j.id);
    }
  };

  // Mutasi Hapus Sesi Massal Sesuai Filter
  const bulkDeleteFilteredMutation = useMutation({
    mutationFn: (ids: string[]) =>
      cbtApi.bulkDeleteJadwal({
        ids,
        event_id: activeEvent?.id,
        force: true,
      }),
    onSuccess: async (res) => {
      toast.success(res.message || 'Sesi ujian berhasil dihapus secara massal.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' }),
      ]);
      refetchJadwal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghapus sesi massal'),
  });

  const handleBulkDeleteFiltered = async () => {
    const targetIds = effectiveJadwalList.map((j) => j.id);
    if (targetIds.length === 0) {
      toast.error('Tidak ada sesi ujian yang cocok dengan filter saat ini.');
      return;
    }
    const isConfirmed = await confirm({
      title: `Hapus ${targetIds.length} Sesi Terfilter?`,
      description: `PERINGATAN KRUSIAL: ${targetIds.length} sesi ujian yang sedang tampil sesuai filter saat ini pada event "${activeEvent?.nama_event || 'Terpilih'}" (termasuk yang aktif/selesai) akan dihapus secara PERMANEN beserta seluruh data peserta ujiannya. Tindakan ini tidak dapat dibatalkan!`,
      confirmText: `Ya, Hapus ${targetIds.length} Sesi Terfilter`,
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (isConfirmed) {
      bulkDeleteFilteredMutation.mutate(targetIds);
    }
  };

  // Aksi Monitoring Massal (Ulang Massal, Selesaikan Massal, Buka Blokir Massal)
  const bulkMonitoringMutation = useMutation({
    mutationFn: (payload: {
      jadwal_ids: string[];
      action: 'RETAKE_ALL' | 'COMPLETE_ALL' | 'UNBLOCK_ALL';
      event_id?: string;
    }) => cbtApi.bulkMonitoringAction(payload),
    onSuccess: async (res) => {
      toast.success(res.message || 'Aksi massal berhasil dijalankan.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.eventsSummary(), exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' }),
      ]);
      refetchJadwal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menjalankan aksi massal'),
  });

  const handleBulkMonitoringAction = async (
    action: 'RETAKE_ALL' | 'COMPLETE_ALL' | 'UNBLOCK_ALL'
  ) => {
    const targetIds = effectiveJadwalList.map((j) => j.id);
    if (targetIds.length === 0) return;

    const configMap = {
      RETAKE_ALL: {
        title: 'Ulang Ujian Massal?',
        description: `Seluruh peserta pada ${targetIds.length} sesi di event ini akan di-reset ke STANDBY (jawaban & nilai dikosongkan agar dapat mengulang simulasi dari awal).`,
        confirmText: 'Ya, Ulang Massal',
        variant: 'danger' as const,
      },
      COMPLETE_ALL: {
        title: 'Selesaikan Semua Sesi Massal?',
        description: `Seluruh sesi aktif/jeda pada ${targetIds.length} ruang akan ditutup (COMPLETED) dan peserta yang masih IN_PROGRESS akan difinalisasi ke FINISHED.`,
        confirmText: 'Ya, Selesaikan Semua',
        variant: 'warning' as const,
      },
      UNBLOCK_ALL: {
        title: 'Buka Blokir Peserta Massal?',
        description: `Seluruh peserta yang terblokir (DISQUALIFIED) pada ${targetIds.length} sesi akan dibuka kembali ke STANDBY agar dapat melanjutkan ujian.`,
        confirmText: 'Ya, Buka Blokir Semua',
        variant: 'info' as const,
      },
    }[action];

    const isConfirmed = await confirm({
      title: configMap.title,
      description: configMap.description,
      confirmText: configMap.confirmText,
      cancelText: 'Batal',
      variant: configMap.variant,
    });

    if (isConfirmed) {
      bulkMonitoringMutation.mutate({
        jadwal_ids: targetIds,
        action,
        event_id: activeEvent?.id,
      });
    }
  };

  // Salin Token
  const handleCopyToken = (token: string, id: string) => {
    if (!token) return;
    navigator.clipboard.writeText(token);
    setCopiedTokenId(id);
    toast.success(`Token "${token}" disalin!`);
    setTimeout(() => setCopiedTokenId(null), 2000);
  };

  // Helper Ekstraksi Ruang, Rombel, & Tingkat Kelas
  const parseRoomAndClass = (j: CbtJadwalUjian) => {
    const rawRoom = (j.setting_keamanan?.ruang_ujian || '').trim();
    const namaSesi = j.nama_sesi || '';

    let rombel = '-';
    let roomCode = rawRoom;

    // Pola nama sesi: "Event (ASAS) - Mapel (X PHT 2 - R.06)" atau "(X PHT 2)"
    // Ambil kurung TERAKHIR agar tidak salah membaca singkatan event seperti (ASAS)/(PSAS)
    const allMatches = Array.from(namaSesi.matchAll(/\(([^()]+)\)/g));
    if (allMatches.length > 0) {
      const inner = allMatches[allMatches.length - 1][1];
      const parts = inner.split(' - ');
      if (parts.length >= 2) {
        rombel = parts[0].trim();
        if (!roomCode) roomCode = parts[1].trim();
      } else {
        const cleaned = inner.trim();
        if (!['ASAS', 'PSAS', 'PSTS', 'SAS', 'SAT', 'STS'].includes(cleaned.toUpperCase())) {
          rombel = cleaned;
        }
      }
    }

    if (!roomCode) {
      roomCode = j.setting_keamanan?.ruang_ujian_nama || j.nama_sesi || 'R.XX';
    }

    // Fallback presisi dari relasi target_kelas_ids jika rombel belum terdeteksi dari nama_sesi
    if (rombel === '-' && j.target_kelas_ids && j.target_kelas_ids.length > 0) {
      const matched = kelasMap.get(j.target_kelas_ids[0]);
      if (matched) rombel = matched;
    }

    // Ekstraksi Tingkat (jangan sertakan roomCode seperti R.12/R.13 agar tidak terbaca sebagai Kelas 12/13)
    const detectedTingkat =
      (j.BankSoal?.tingkat && !Number.isNaN(Number(j.BankSoal.tingkat)) ? Number(j.BankSoal.tingkat) : null) ||
      detectNodeTingkat({
        label_sub: rombel,
        catatan: j.BankSoal?.tingkat,
      }) ||
      10;

    return {
      roomCode,
      rombel,
      tingkat: detectedTingkat,
    };
  };

  // Natural Sorting Helper untuk Kode Ruang (R.01 s/d R.36)
  const getRoomNumber = (code: string) => {
    const match = code.match(/\d+/);
    return match ? parseInt(match[0], 10) : 9999;
  };

  const compareRoomCodes = (codeA: string, codeB: string) => {
    const numA = getRoomNumber(codeA);
    const numB = getRoomNumber(codeB);
    if (numA !== numB) return numA - numB;
    return codeA.localeCompare(codeB);
  };

  // ── KEPATUHAN EVENT PANITIA & SASARAN TINGKAT ──
  const effectiveJadwalList = useMemo(() => {
    return (jadwalList || []).filter((j) => {
      // 0. Sesi remedial dikelola mandiri oleh Guru Mapel, bukan ruang bilik reguler panitia
      if ((j.setting_keamanan as any)?.is_remedial) return false;
      // 1. Jika event_id tertera di setting_keamanan, harus cocok dengan activeEvent
      if (activeEvent?.id && j.setting_keamanan?.event_id) {
        if (j.setting_keamanan.event_id !== activeEvent.id) return false;
      }
      // 2. Kepatuhan Target Tingkat Event
      if (targetTingkat && targetTingkat.length > 0) {
        const info = parseRoomAndClass(j);
        if (!targetTingkat.includes(info.tingkat)) return false;
      }
      return true;
    });
  }, [jadwalList, activeEvent?.id, targetTingkat]);

  // Tab Filter Tingkat Dinamis Sesuai Target Event (Menghilangkan Kelas di Luar Sasaran)
  const tingkatFilterOptions = useMemo(() => {
    const options: Array<{ val: 'ALL' | 10 | 11 | 12 | 13; label: string }> = [
      { val: 'ALL', label: 'Semua' },
    ];
    const romanMap: Record<number, string> = { 10: 'X', 11: 'XI', 12: 'XII', 13: 'XIII' };
    const effectiveTingkats = (targetTingkat && targetTingkat.length > 0)
      ? [...targetTingkat].sort((a, b) => a - b)
      : [10, 11, 12];

    effectiveTingkats.forEach((tk) => {
      options.push({ val: tk as any, label: romanMap[tk] || String(tk) });
    });
    return options;
  }, [targetTingkat]);

  // ── STATISTIK KESELURUHAN SEKOLAH (COMMAND CENTER RADAR) ──
  const summary = useMemo(() => {
    const totalRuang = effectiveJadwalList.length;
    const active = effectiveJadwalList.filter((j) => j.status === 'ACTIVE').length;
    const draft = effectiveJadwalList.filter((j) => j.status === 'DRAFT').length;
    const paused = effectiveJadwalList.filter((j) => j.status === 'PAUSED').length;
    const completed = effectiveJadwalList.filter(
      (j) => j.status === 'COMPLETED' || (j.status as string) === 'FINISHED'
    ).length;

    const totalPeserta = effectiveJadwalList.reduce((acc, curr) => acc + (curr._count?.Peserta || 0), 0);
    const totalPrefetched = effectiveJadwalList.reduce((acc, curr) => acc + (curr.prefetched_count || 0), 0);

    return {
      totalRuang,
      active,
      draft,
      paused,
      completed,
      totalPeserta,
      totalPrefetched,
    };
  }, [effectiveJadwalList]);

  const [isWaTokenModalOpen, setIsWaTokenModalOpen] = useState(false);
  const [waTargetDayKey, setWaTargetDayKey] = useState<string>('');
  const [isUniversalWaGroupOpen, setIsUniversalWaGroupOpen] = useState(false);
  const [waCustomNote, setWaCustomNote] = useState('');
  const [waSendResult, setWaSendResult] = useState<{
    total_proctors: number;
    sent_count: number;
    skipped_no_phone: string[];
    failed_recipients: string[];
  } | null>(null);

  const sendWaTokensMutation = useMutation({
    mutationFn: (payload: { jadwal_ids: string[]; custom_note?: string }) =>
      cbtApi.sendTokensToProctorsWa(payload),
    onSuccess: (res) => {
      setWaSendResult(res);
      toast.success(`Token berhasil dikirim ke ${res.sent_count} pengawas via WA`);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengirim token ke pengawas via WA');
    },
  });

  // Filter Jadwal Berdasarkan Status & Pencarian & Tingkat
  const filteredJadwal = useMemo(() => {
    return effectiveJadwalList.filter((j) => {
      const info = parseRoomAndClass(j);

      // Filter Tingkat
      if (tingkatFilter !== 'ALL' && info.tingkat !== tingkatFilter) {
        return false;
      }

      // Filter Status
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'COMPLETED') {
          if (j.status !== 'COMPLETED' && (j.status as string) !== 'FINISHED') return false;
        } else if (j.status !== statusFilter) {
          return false;
        }
      }

      // Filter Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const roomName = (info.roomCode || '').toLowerCase();
        const rombel = (info.rombel || '').toLowerCase();
        const sessionName = (j.nama_sesi || '').toLowerCase();
        const mapel = (j.BankSoal?.Mapel?.nama_mapel || j.BankSoal?.judul || '').toLowerCase();
        const pengawas1 = (j.setting_keamanan?.pengawas_1_nama || '').toLowerCase();
        const proktor = (j.setting_keamanan?.proktor_nama || '').toLowerCase();
        const token = (j.token_ujian || '').toLowerCase();

        return (
          roomName.includes(q) ||
          rombel.includes(q) ||
          sessionName.includes(q) ||
          mapel.includes(q) ||
          pengawas1.includes(q) ||
          proktor.includes(q) ||
          token.includes(q)
        );
      }

      return true;
    });
  }, [effectiveJadwalList, statusFilter, tingkatFilter, searchQuery]);

  // ── LENSA 1: TABEL BERBASIS RUANGAN (URUT R.01 S/D R.36) ──
  const sortedJadwalByRoom = useMemo(() => {
    return [...filteredJadwal].sort((a, b) => {
      const infoA = parseRoomAndClass(a);
      const infoB = parseRoomAndClass(b);
      return compareRoomCodes(infoA.roomCode, infoB.roomCode);
    });
  }, [filteredJadwal]);

  // ── LENSA 2: TABEL BERBASIS HARI & SESI (TIMELINE-CENTRIC) ──
  const daySessionGroups = useMemo(() => {
    const dayMap = new Map<
      string,
      {
        dateKey: string;
        dateLabel: string;
        sessionsMap: Map<
          string,
          {
            sessionKey: string;
            sessionName: string;
            jamMulai: string;
            jamSelesai: string;
            items: CbtJadwalUjian[];
          }
        >;
      }
    >();

    filteredJadwal.forEach((j) => {
      // KRITIS: Gunakan toLocalDate() agar tanggal tidak bergeser untuk WITA (UTC+8) / WIT (UTC+9)
      const rawDate = j.tanggal_mulai ? toLocalDate(new Date(j.tanggal_mulai)) : 'default-date';
      const dateLabel = formatLocalDateIndo(j.tanggal_mulai);

      if (!dayMap.has(rawDate)) {
        dayMap.set(rawDate, {
          dateKey: rawDate,
          dateLabel,
          sessionsMap: new Map(),
        });
      }

      const dayEntry = dayMap.get(rawDate)!;
      const jamMulai = formatLocalTimeFromISO(j.tanggal_mulai);
      const jamSelesai = formatLocalTimeFromISO(j.tanggal_selesai);
      const sessionName = j.setting_keamanan?.nama_sesi_waktu || `Sesi ${jamMulai}–${jamSelesai}`;
      const sessionKey = `${jamMulai}-${jamSelesai}-${sessionName}`;

      if (!dayEntry.sessionsMap.has(sessionKey)) {
        dayEntry.sessionsMap.set(sessionKey, {
          sessionKey,
          sessionName,
          jamMulai,
          jamSelesai,
          items: [],
        });
      }

      dayEntry.sessionsMap.get(sessionKey)!.items.push(j);
    });

    const groups = Array.from(dayMap.values()).map((d) => {
      const sessions = Array.from(d.sessionsMap.values()).map((s) => {
        // Sort items inside session by room code
        s.items.sort((a, b) => {
          const infoA = parseRoomAndClass(a);
          const infoB = parseRoomAndClass(b);
          return compareRoomCodes(infoA.roomCode, infoB.roomCode);
        });

        const totalRuang = s.items.length;
        const active = s.items.filter((item) => item.status === 'ACTIVE').length;
        const draft = s.items.filter((item) => item.status === 'DRAFT').length;
        const completed = s.items.filter(
          (item) => item.status === 'COMPLETED' || (item.status as string) === 'FINISHED'
        ).length;
        const totalPeserta = s.items.reduce((acc, curr) => acc + (curr._count?.Peserta || 0), 0);
        const totalPrefetched = s.items.reduce((acc, curr) => acc + (curr.prefetched_count || 0), 0);

        return {
          ...s,
          stats: {
            totalRuang,
            active,
            draft,
            completed,
            totalPeserta,
            totalPrefetched,
          },
        };
      });

      return {
        dateKey: d.dateKey,
        dateLabel: d.dateLabel,
        sessions,
      };
    });

    // Urutkan tanggal ASC
    groups.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    return groups;
  }, [filteredJadwal]);

  // Set default selected day key
  const activeDayKey = useMemo(() => {
    if (selectedDayKey && daySessionGroups.some((g) => g.dateKey === selectedDayKey)) {
      return selectedDayKey;
    }
    return daySessionGroups[0]?.dateKey || null;
  }, [selectedDayKey, daySessionGroups]);

  // ── LENSA 3: TABEL BERBASIS MATA PELAJARAN (SUBJECT-CENTRIC) ──
  const mapelGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        bankSoalId: string;
        mapelName: string;
        kodeBank: string;
        bankJudul: string;
        guruNama: string;
        tingkatSet: Set<number>;
        alokasiMenit: number;
        jumlahSoal: number;
        rooms: CbtJadwalUjian[];
      }
    >();

    filteredJadwal.forEach((j) => {
      const bankId = j.bank_soal_id || 'unknown-bank';
      const mapelName = j.BankSoal?.Mapel?.nama_mapel || j.BankSoal?.judul || 'Mata Pelajaran';
      const kodeBank = j.BankSoal?.kode_bank || '-';
      const bankJudul = j.BankSoal?.judul || mapelName;
      const guruNama = j.BankSoal?.Guru?.nama_guru || 'Tim Guru MGMP';
      const alokasiMenit = j.durasi_menit || j.BankSoal?.alokasi_menit || 60;
      const jumlahSoal = j.BankSoal?.jumlah_soal || 0;

      const info = parseRoomAndClass(j);

      if (!map.has(bankId)) {
        map.set(bankId, {
          bankSoalId: bankId,
          mapelName,
          kodeBank,
          bankJudul,
          guruNama,
          tingkatSet: new Set(),
          alokasiMenit,
          jumlahSoal,
          rooms: [],
        });
      }

      const entry = map.get(bankId)!;
      entry.tingkatSet.add(info.tingkat);
      entry.rooms.push(j);
    });

    return Array.from(map.values()).map((mg) => {
      mg.rooms.sort((a, b) => {
        const infoA = parseRoomAndClass(a);
        const infoB = parseRoomAndClass(b);
        return compareRoomCodes(infoA.roomCode, infoB.roomCode);
      });

      const totalRuang = mg.rooms.length;
      const activeCount = mg.rooms.filter((r) => r.status === 'ACTIVE').length;
      const draftCount = mg.rooms.filter((r) => r.status === 'DRAFT').length;
      const completedCount = mg.rooms.filter(
        (r) => r.status === 'COMPLETED' || (r.status as string) === 'FINISHED'
      ).length;
      const totalPeserta = mg.rooms.reduce((acc, curr) => acc + (curr._count?.Peserta || 0), 0);

      return {
        ...mg,
        tingkatList: Array.from(mg.tingkatSet).sort((a, b) => a - b),
        totalRuang,
        activeCount,
        draftCount,
        completedCount,
        totalPeserta,
      };
    });
  }, [filteredJadwal]);

  // ── AKSI OPERASIONAL MASSAL: AKTIFKAN SEMUA SESI DRAFT SERENTAK ──
  const [isBatchActivating, setIsBatchActivating] = useState(false);

  const handleBatchActivate = async (targetSessions?: CbtJadwalUjian[], customTitle?: string) => {
    const listToActivate = targetSessions
      ? targetSessions.filter((j) => j.status === 'DRAFT')
      : effectiveJadwalList.filter((j) => j.status === 'DRAFT');

    if (listToActivate.length === 0) {
      toast('Semua ruangan ujian pada target ini sudah dalam keadaan aktif atau selesai.', { icon: 'ℹ️' });
      return;
    }

    const title = customTitle || `Aktifkan ${listToActivate.length} Ruang Ujian Serentak?`;
    const isConfirmed = await confirm({
      title,
      message: `Tindakan ini akan mengaktifkan seluruh ${listToActivate.length} sesi ruang ujian yang masih berstatus DRAFT. Token ujian akan dibuka dan seluruh siswa di kelas tersebut dapat mulai login secara serentak.`,
      confirmText: `Aktifkan ${listToActivate.length} Ruangan Sekarang`,
      cancelText: 'Batal',
      style: 'primary',
    });

    if (!isConfirmed) return;

    try {
      setIsBatchActivating(true);
      toast.loading(`Mengaktifkan ${listToActivate.length} ruang ujian serentak...`, { id: 'batch-act' });

      const results = await Promise.allSettled(listToActivate.map((s) => cbtApi.activateJadwal(s.id)));
      const succeeded = results.filter((r) => r.status === 'fulfilled').length;

      toast.dismiss('batch-act');
      toast.success(`Sukses mengaktifkan ${succeeded} dari ${listToActivate.length} ruang ujian!`);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cbtQueryKeys.all, exact: false, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['my-pengawas-cbt-schedules'], exact: false, refetchType: 'all' }),
      ]);
      refetchJadwal();
    } catch {
      toast.dismiss('batch-act');
      toast.error('Terjadi kesalahan saat aktivasi serentak');
    } finally {
      setIsBatchActivating(false);
    }
  };

  // Buka Denah Ruang Tertentu
  const handleOpenRoomDenah = (roomCode: string, label?: string) => {
    setHighlightRoomCode(roomCode);
    setHighlightRoomLabel(label || `Ruang: ${roomCode}`);
    setIsDenahModalOpen(true);
  };

  // ── JIKA SEDANG MEMBUKA INSPEKSI RUANG TERTENTU (DRILL-DOWN) ──
  if (selectedInspectJadwalId) {
    return (
      <CbtProctorMonitoringView
        initialJadwalId={selectedInspectJadwalId}
        onBack={() => setSelectedInspectJadwalId(null)}
        schedulesList={effectiveJadwalList}
        isPanitiaView={true}
        kelasList={kelasList}
      />
    );
  }

  return (
    <div className="space-y-3 w-full max-w-full min-w-0">
      {/* ── 1 RUANG SEAMLESS FLIGHT DECK + TOOLBAR ── */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
        {topFlightDeck}

        {/* ── Unified Master Filter & Action Toolbar (Zero Waste Vertical) ── */}
        <div className="p-2 sm:p-2.5 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col xl:flex-row xl:items-center justify-between gap-2">
          {/* Left: Lens tabs, Status tabs, Dynamic Tingkat tabs, Search */}
          <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
            {/* Lensa Tabs (Ruang, Sesi, Mapel) - 1 Kata */}
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setLensMode('ruangan')}
                className={cn(
                  'px-2 py-0.5 rounded-md text-xs font-bold transition-all flex items-center gap-1 cursor-pointer',
                  lensMode === 'ruangan'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs font-black'
                    : 'text-slate-500 hover:text-slate-900'
                )}
                title="Lensa Berbasis Ruangan"
              >
                <DoorOpen size={12} />
                <span>Ruang</span>
                <span className={cn('text-[10px] px-1 py-0.2 rounded font-bold', lensMode === 'ruangan' ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300')}>
                  {sortedJadwalByRoom.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLensMode('hari_sesi')}
                className={cn(
                  'px-2 py-0.5 rounded-md text-xs font-bold transition-all flex items-center gap-1 cursor-pointer',
                  lensMode === 'hari_sesi'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs font-black'
                    : 'text-slate-500 hover:text-slate-900'
                )}
                title="Lensa Berbasis Sesi Jadwal"
              >
                <Calendar size={12} />
                <span>Sesi</span>
                <span className={cn('text-[10px] px-1 py-0.2 rounded font-bold', lensMode === 'hari_sesi' ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300')}>
                  {daySessionGroups.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLensMode('mapel')}
                className={cn(
                  'px-2 py-0.5 rounded-md text-xs font-bold transition-all flex items-center gap-1 cursor-pointer',
                  lensMode === 'mapel'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs font-black'
                    : 'text-slate-500 hover:text-slate-900'
                )}
                title="Lensa Berbasis Mata Pelajaran"
              >
                <BookOpen size={12} />
                <span>Mapel</span>
                <span className={cn('text-[10px] px-1 py-0.2 rounded font-bold', lensMode === 'mapel' ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300')}>
                  {mapelGroups.length}
                </span>
              </button>
            </div>

            {/* Status Filter Tabs (Semua, Aktif, Menunggu, Dijeda, Selesai) - 1 Kata */}
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={cn(
                  'px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                  statusFilter === 'ALL'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs font-black'
                    : 'text-slate-500 hover:text-slate-900'
                )}
              >
                Semua ({summary.totalRuang})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('ACTIVE')}
                className={cn(
                  'px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                  statusFilter === 'ACTIVE'
                    ? 'bg-white dark:bg-slate-900 text-emerald-600 shadow-2xs font-black'
                    : 'text-slate-500 hover:text-slate-900'
                )}
              >
                Aktif ({summary.active})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('DRAFT')}
                className={cn(
                  'px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                  statusFilter === 'DRAFT'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 shadow-2xs font-black'
                    : 'text-slate-500 hover:text-slate-900'
                )}
              >
                Menunggu ({summary.draft})
              </button>
              {summary.paused > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('PAUSED')}
                  className={cn(
                    'px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                    statusFilter === 'PAUSED'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 shadow-2xs font-black'
                      : 'text-slate-500 hover:text-slate-900'
                  )}
                >
                  Dijeda ({summary.paused})
                </button>
              )}
              {summary.completed > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('COMPLETED')}
                  className={cn(
                    'px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                    statusFilter === 'COMPLETED'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-2xs font-black'
                      : 'text-slate-500 hover:text-slate-900'
                  )}
                >
                  Selesai ({summary.completed})
                </button>
              )}
            </div>

            {/* Tingkat Filter Dinamis Sesuai Target Event */}
            {lensMode !== 'hari_sesi' && tingkatFilterOptions.length > 2 && (
              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase px-1">TK:</span>
                {tingkatFilterOptions.map((tk) => (
                  <button
                    key={String(tk.val)}
                    type="button"
                    onClick={() => setTingkatFilter(tk.val as any)}
                    className={cn(
                      'px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer',
                      tingkatFilter === tk.val
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs font-black'
                        : 'text-slate-500 hover:text-slate-900'
                    )}
                  >
                    {tk.label}
                  </button>
                ))}
              </div>
            )}

            {/* Filter Hari (Khusus Lensa Hari & Sesi) */}
            {lensMode === 'hari_sesi' && daySessionGroups.length > 1 && (
              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
                {daySessionGroups.map((g) => (
                  <button
                    key={g.dateKey}
                    type="button"
                    onClick={() => setSelectedDayKey(g.dateKey)}
                    className={cn(
                      'px-2 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1',
                      activeDayKey === g.dateKey
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs font-black'
                        : 'text-slate-500 hover:text-slate-900'
                    )}
                  >
                    <Calendar size={11} />
                    <span>{g.dateLabel}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Search Input */}
            <div className="relative w-full sm:w-36 lg:w-44 shrink-0">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari ruang/token..."
                aria-label="Cari ruang atau token ujian"
                className="w-full pl-7 pr-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 shadow-2xs"
              />
            </div>
          </div>

          {/* Right: Micro KPIs & Master Action Buttons */}
          <div className="flex items-center gap-1.5 flex-wrap xl:flex-nowrap justify-between xl:justify-end shrink-0">
            {/* Micro KPI Live Badge */}
            {summary.active > 0 ? (
              <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-1 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                <span>{summary.active} Live</span>
              </span>
            ) : (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700 flex items-center gap-1 shrink-0">
                <span>0 Live</span>
              </span>
            )}

            {/* Peserta Badge */}
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400 border border-indigo-200/80 dark:border-indigo-800/60 flex items-center gap-1 shrink-0">
              <Users size={11} />
              <span>{summary.totalPeserta} Peserta</span>
            </span>

            {/* Soal di HP Badge */}
            <span
              className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-1 shrink-0"
              title="Total siswa yang sudah mengunduh paket soal terenkripsi ke HP pada seluruh sesi"
            >
              <span>📥 {summary.totalPrefetched} Soal di HP</span>
            </span>

            {/* Kirim Token ke Pengawas via WA (sesuai filter tanggal/sesi aktif) */}
            {filteredJadwal.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setWaSendResult(null);
                  setWaTargetDayKey(activeDayKey || daySessionGroups[0]?.dateKey || '');
                  setIsWaTokenModalOpen(true);
                }}
                className="text-xs h-7 px-2.5 font-bold text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:text-emerald-300 dark:border-emerald-800 dark:bg-emerald-950/50 cursor-pointer shadow-2xs flex items-center gap-1.5 shrink-0"
                title="Kirim kode token sesi ujian via WA ke pengawas yang bertugas pada hari/filter terpilih"
              >
                <MessageCircle size={12} />
                <span>Kirim Token WA</span>
              </Button>
            )}

            {/* Rotasi Token Countdown */}
            {isAutoRotate && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/60 flex items-center gap-1 shrink-0" title={`Rotasi Token otomatis setiap ${tokenIntervalMinutes} menit`}>
                <Clock size={11} className="text-violet-600 animate-pulse" />
                <span className="font-mono font-black">{countdownText}</span>
              </span>
            )}

            {/* Aktifkan Serentak (Max 2 Kata!) */}
            {summary.draft > 0 && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => handleBatchActivate()}
                disabled={isBatchActivating}
                className="text-xs h-7 px-2.5 font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer flex items-center gap-1 shrink-0"
                title="Aktifkan seluruh sesi yang masih DRAFT secara serentak"
              >
                <Play size={11} className="fill-white" />
                <span>Aktifkan ({summary.draft})</span>
              </Button>
            )}

            {/* Aksi Massal Simulasi & Penanganan Panitia */}
            {effectiveJadwalList.length > 0 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleBulkMonitoringAction('UNBLOCK_ALL')}
                  disabled={bulkMonitoringMutation.isPending}
                  className="text-xs h-7 px-2 font-bold text-sky-700 border-sky-200 bg-white hover:bg-sky-50 dark:text-sky-300 dark:border-sky-800 dark:bg-slate-900 cursor-pointer shadow-2xs flex items-center gap-1 shrink-0"
                  title="Buka blokir seluruh peserta DISQUALIFIED secara massal"
                >
                  <Unlock size={11} />
                  <span>Buka Blokir</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleBulkMonitoringAction('RETAKE_ALL')}
                  disabled={bulkMonitoringMutation.isPending}
                  className="text-xs h-7 px-2 font-bold text-rose-700 border-rose-200 bg-white hover:bg-rose-50 dark:text-rose-300 dark:border-rose-800 dark:bg-slate-900 cursor-pointer shadow-2xs flex items-center gap-1 shrink-0"
                  title="Ulang massal seluruh peserta pada event ini (reset ke STANDBY)"
                >
                  <RotateCcw size={11} />
                  <span>Ulang Massal</span>
                </Button>
                {(summary.active > 0 || summary.paused > 0) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleBulkMonitoringAction('COMPLETE_ALL')}
                    disabled={bulkMonitoringMutation.isPending}
                    className="text-xs h-7 px-2 font-bold text-emerald-700 border-emerald-200 bg-white hover:bg-emerald-50 dark:text-emerald-300 dark:border-emerald-800 dark:bg-slate-900 cursor-pointer shadow-2xs flex items-center gap-1 shrink-0"
                    title="Selesaikan seluruh sesi yang masih aktif/jeda secara massal"
                  >
                    <CheckCircle2 size={11} />
                    <span>Selesaikan ({summary.active + summary.paused})</span>
                  </Button>
                )}
                {effectiveJadwalList.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleBulkDeleteFiltered}
                    disabled={bulkDeleteFilteredMutation.isPending}
                    className="text-xs h-7 px-2 font-bold text-rose-700 border-rose-300 bg-rose-50/60 hover:bg-rose-100 dark:text-rose-300 dark:border-rose-800 dark:bg-rose-950/40 cursor-pointer shadow-2xs flex items-center gap-1 shrink-0"
                    title="Hapus seluruh sesi ujian yang sedang tampil sesuai filter saat ini pada event terpilih (termasuk yang aktif/selesai)"
                  >
                    <Trash2 size={11} className="text-rose-600 dark:text-rose-400" />
                    <span>
                      {bulkDeleteFilteredMutation.isPending
                        ? 'Menghapus...'
                        : `Hapus Sesi Terfilter (${effectiveJadwalList.length})`}
                    </span>
                  </Button>
                )}
              </>
            )}

            {/* Denah Button (1 Kata) */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenRoomDenah('', 'Radar Denah Kampus CBT')}
              className="text-xs h-7 px-2 font-bold text-indigo-700 border-indigo-200 bg-white hover:bg-indigo-50 dark:text-indigo-300 dark:border-indigo-700 dark:bg-slate-900 cursor-pointer shadow-2xs shrink-0"
              title="Buka Denah Spasial Kampus"
            >
              <DoorOpen size={11} className="text-indigo-600 dark:text-indigo-400" />
              <span>Denah</span>
            </Button>

            {/* Refresh Button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => refetchJadwal()}
              className="text-xs h-7 w-7 p-0 flex items-center justify-center font-bold text-slate-600 border-slate-200 bg-white hover:bg-slate-50 dark:text-slate-300 dark:border-slate-700 dark:bg-slate-900 cursor-pointer shadow-2xs shrink-0"
              title="Segarkan data radar"
            >
              <RotateCw size={11} className={isLoadingJadwal ? 'animate-spin text-emerald-600' : ''} />
            </Button>
          </div>
        </div>
      </div>

      {/* ── 4. KONTEN TABEL SESUAI LENSA PILIHAN ── */}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 🏢 LENSA 1: TABEL BERBASIS RUANGAN (ROOM-CENTRIC)             */}
      {/* ───────────────────────────────────────────────────────────── */}
      {lensMode === 'ruangan' && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          {sortedJadwalByRoom.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <Filter size={20} />
              </div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Tidak ada ruangan yang cocok dengan filter
              </p>
              <p className="text-xs text-slate-400">
                Coba sesuaikan kata kunci pencarian atau ganti filter tingkat/status.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-center w-12">No</th>
                    <th className="py-2.5 px-3">Ruang</th>
                    <th className="py-2.5 px-3">Rombel</th>
                    <th className="py-2.5 px-3">Mapel</th>
                    <th className="py-2.5 px-3">Sesi &amp; Jam</th>
                    <th className="py-2.5 px-3">Pengawas</th>
                    <th className="py-2.5 px-3">Token</th>
                    <th className="py-2.5 px-3 text-center">Peserta</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {sortedJadwalByRoom.map((j, idx) => {
                    const info = parseRoomAndClass(j);
                    const tkMeta = TINGKAT_STYLES[info.tingkat] || TINGKAT_STYLES[10];

                    const isLive = j.status === 'ACTIVE';
                    const isDraft = j.status === 'DRAFT';
                    const isPaused = j.status === 'PAUSED';

                    const jamMulai = formatLocalTimeFromISO(j.tanggal_mulai);
                    const jamSelesai = formatLocalTimeFromISO(j.tanggal_selesai);
                    const mapelName = j.BankSoal?.Mapel?.nama_mapel || j.BankSoal?.judul || 'Mata Pelajaran';
                    const pengawas = j.setting_keamanan?.pengawas_1_nama || null;

                    return (
                      <tr
                        key={j.id}
                        className={cn(
                          'hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors',
                          isLive && 'bg-emerald-50/30 dark:bg-emerald-950/20'
                        )}
                      >
                        {/* No */}
                        <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px]">
                          {idx + 1}
                        </td>

                        {/* Ruang with Tingkat Styling */}
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => handleOpenRoomDenah(info.roomCode, `Lokasi Ruang: ${info.roomCode}`)}
                            className={cn(
                              'px-2.5 py-1 rounded-lg border font-mono font-black text-xs inline-flex items-center gap-1.5 shadow-2xs hover:scale-105 transition-all cursor-pointer',
                              tkMeta.bg,
                              tkMeta.border,
                              tkMeta.text
                            )}
                            title="Klik untuk melihat lokasi di denah kampus"
                          >
                            <DoorOpen size={13} className={tkMeta.accent} />
                            <span>{info.roomCode}</span>
                          </button>
                        </td>

                        {/* Tingkat & Rombel */}
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'text-[10px] font-black px-1.5 py-0.5 rounded-md',
                                tkMeta.badge
                              )}
                            >
                              {tkMeta.badgeLabel}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {info.rombel}
                            </span>
                          </div>
                        </td>

                        {/* Mapel */}
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900 dark:text-white truncate max-w-[200px]" title={mapelName}>
                            {mapelName}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[200px]">
                            {j.BankSoal?.kode_bank || 'Bank Soal'} • {j.durasi_menit} menit
                          </div>
                        </td>

                        {/* Sesi & Jam */}
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          <div className="flex items-center gap-1 font-semibold">
                            <Clock size={11} className="text-slate-400 shrink-0" />
                            <span>{jamMulai}–{jamSelesai}</span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {j.setting_keamanan?.nama_sesi_waktu || 'Sesi Ujian'}
                          </div>
                        </td>

                        {/* Pengawas */}
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          {pengawas ? (
                            <div className="font-medium truncate max-w-[150px]" title={pengawas}>
                              👤 {pengawas}
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium italic">
                              ⚠️ Belum diplot
                            </span>
                          )}
                        </td>

                        {/* Token Siswa */}
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
                            <span className="font-mono font-black text-xs tracking-wider text-slate-900 dark:text-white">
                              {j.token_ujian || '------'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyToken(j.token_ujian, j.id)}
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
                              title="Salin Token"
                            >
                              {copiedTokenId === j.id ? (
                                <Check size={12} className="text-emerald-600" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => regenerateTokenMutation.mutate(j.id)}
                              disabled={regenerateTokenMutation.isPending}
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
                              title="Acak Ulang Token"
                            >
                              <RotateCw
                                size={11}
                                className={regenerateTokenMutation.isPending ? 'animate-spin text-emerald-600' : ''}
                              />
                            </button>
                          </div>
                        </td>

                        {/* Peserta (Selesai / Total Terdaftar + Sisa Belum) */}
                        <td className="py-2.5 px-3 text-center">
                          {(() => {
                            const finished = j.finished_count ?? 0;
                            const totalTarget = j.target_siswa_count ?? (j._count?.Peserta || 0);
                            const remaining = j.remaining_count ?? Math.max(0, totalTarget - finished);
                            const isCompleteAll = totalTarget > 0 && remaining === 0;
                            return (
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <div className="inline-flex items-baseline gap-0.5 font-mono">
                                  <span
                                    className={cn(
                                      'font-black text-xs',
                                      isCompleteAll
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : finished > 0
                                          ? 'text-indigo-700 dark:text-indigo-300'
                                          : 'text-slate-700 dark:text-slate-300'
                                    )}
                                  >
                                    {finished}
                                  </span>
                                  <span className="text-[11px] text-slate-400 font-bold">
                                    /{totalTarget}
                                  </span>
                                </div>
                                {remaining > 0 && !isDraft ? (
                                  <span
                                    className="px-1.5 py-0.2 rounded text-[9.5px] font-black bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 whitespace-nowrap"
                                    title={`${remaining} siswa dari ${totalTarget} terdaftar belum selesai (${j.in_progress_count || 0} sedang ujian)`}
                                  >
                                    -{remaining} belum
                                  </span>
                                ) : isCompleteAll ? (
                                  <span className="text-[9.5px] font-bold text-emerald-600 dark:text-emerald-400">
                                    Lengkap ✓
                                  </span>
                                ) : (
                                  <span className="text-[9.5px] text-slate-400">Selesai</span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* Status */}
                        <td className="py-2.5 px-3 text-center">
                          {isLive ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                              <span>LIVE</span>
                            </span>
                          ) : isDraft ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              DRAFT
                            </span>
                          ) : isPaused ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-100 text-yellow-800">
                              DIJEDA
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              SELESAI
                            </span>
                          )}
                        </td>

                        {/* Aksi Operasional */}
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {isDraft ? (
                              <button
                                type="button"
                                onClick={() => activateMutation.mutate(j.id)}
                                disabled={activateMutation.isPending}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
                                title="Aktifkan sesi ini sekarang"
                              >
                                <Play size={10} className="fill-white" />
                                <span>Aktifkan</span>
                              </button>
                            ) : isLive ? (
                              <button
                                type="button"
                                onClick={() => pauseMutation.mutate(j.id)}
                                disabled={pauseMutation.isPending}
                                className="p-1 rounded-lg border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 cursor-pointer"
                                title="Jeda Sesi"
                              >
                                <Pause size={12} />
                              </button>
                            ) : j.status === 'COMPLETED' ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: 'Reaktivasi Sesi Ujian?',
                                    style: 'primary',
                                    confirmText: 'Ya, Reaktivasi',
                                    cancelText: 'Batal',
                                    message: `Sesi "${j.nama_sesi}" akan dibuka kembali ke status ACTIVE (khusus wewenang Panitia). Seluruh nilai peserta yang sudah FINISHED tetap aman dan tidak berubah.`,
                                  });
                                  if (ok) activateMutation.mutate(j.id);
                                }}
                                disabled={activateMutation.isPending}
                                className="px-2 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                                title="Buka kembali sesi yang sudah selesai (Khusus Panitia)"
                              >
                                <RotateCcw size={10} />
                                <span>Reaktivasi</span>
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => setSelectedInspectJadwalId(j.id)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-black text-[11px] border border-indigo-200/80 dark:border-indigo-800 flex items-center gap-1 cursor-pointer transition-all active:scale-95"
                              title="Buka Layar Pengawasan Penuh Ruangan Ini"
                            >
                              <span>Pantau</span>
                              <ChevronRight size={11} />
                            </button>

                            <button
                              type="button"
                              onClick={() => setEditingJadwal(j)}
                              className="p-1.5 rounded-lg border border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer transition-all active:scale-95"
                              title="Edit Tanggal, Jam, Bank Soal & Pengawas Sesi Ini"
                            >
                              <Pencil size={12} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteSesi(j)}
                              disabled={deleteJadwalMutation.isPending}
                              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                              title="Hapus Sesi Ujian"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 📅 LENSA 2: TABEL BERBASIS HARI & SESI (TIMELINE-CENTRIC)     */}
      {/* ───────────────────────────────────────────────────────────── */}
      {lensMode === 'hari_sesi' && (
        <div className="space-y-4">
          {daySessionGroups.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Tidak ada data jadwal sesi pada filter ini
              </p>
            </div>
          ) : (
            daySessionGroups
              .filter((g) => !activeDayKey || g.dateKey === activeDayKey)
              .map((dayGroup) => (
                <div key={dayGroup.dateKey} className="space-y-4">
                  {dayGroup.sessions.map((sesi) => (
                    <div
                      key={sesi.sessionKey}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
                    >
                      {/* Session Header Banner with Batch Control */}
                      <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-850 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="p-2 rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 font-black text-xs">
                            <Clock size={16} />
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-black text-slate-900 dark:text-white">
                                {sesi.sessionName} ({sesi.jamMulai} – {sesi.jamSelesai} {getTimezoneLabel(getTimezone())})
                              </h4>
                              {sesi.stats.active > 0 ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white">
                                  {sesi.stats.active} LIVE
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                  {sesi.stats.draft} MENUNGGU
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span>{sesi.stats.totalRuang} Ruangan Ujian</span>
                              <span>•</span>
                              {(() => {
                                const totFin = sesi.items.reduce((acc, it) => acc + (it.finished_count ?? 0), 0);
                                const totTgt = sesi.items.reduce(
                                  (acc, it) => acc + (it.target_siswa_count ?? (it._count?.Peserta || 0)),
                                  0
                                );
                                const totRem = Math.max(0, totTgt - totFin);
                                return (
                                  <>
                                    <span className="font-bold text-slate-700 dark:text-slate-200">
                                      {totFin}/{totTgt} Selesai
                                    </span>
                                    {totRem > 0 && (
                                      <span className="px-1.5 py-0.2 rounded text-[10px] font-black bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                        -{totRem} belum
                                      </span>
                                    )}
                                  </>
                                );
                              })()}
                              <span>•</span>
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                📥 {sesi.stats.totalPrefetched} Soal di HP
                              </span>
                            </p>
                          </div>
                        </div>

                        {/* Batch Action Button for this Session */}
                        <div className="flex items-center gap-2">
                          {sesi.stats.draft > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleBatchActivate(
                                  sesi.items,
                                  `Aktifkan Seluruh ${sesi.stats.draft} Ruang di ${sesi.sessionName}?`
                                )
                              }
                              disabled={isBatchActivating}
                              className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95"
                            >
                              <Play size={11} className="fill-white" />
                              <span>Aktifkan ({sesi.stats.draft})</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Session Detailed Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-100/60 dark:bg-slate-800/60 text-[11px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                              <th className="py-2.5 px-3 text-center w-12">No</th>
                              <th className="py-2.5 px-3">Ruang</th>
                              <th className="py-2.5 px-3">Rombel</th>
                              <th className="py-2.5 px-3">Mapel</th>
                              <th className="py-2.5 px-3">Pengawas</th>
                              <th className="py-2.5 px-3">Token</th>
                              <th className="py-2.5 px-3 text-center">Peserta</th>
                              <th className="py-2.5 px-3 text-center">Status</th>
                              <th className="py-2.5 px-3 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                            {sesi.items.map((j, sIdx) => {
                              const info = parseRoomAndClass(j);
                              const tkMeta = TINGKAT_STYLES[info.tingkat] || TINGKAT_STYLES[10];
                              const isLive = j.status === 'ACTIVE';
                              const isDraft = j.status === 'DRAFT';

                              return (
                                <tr key={j.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                                  <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                                    {sIdx + 1}
                                  </td>
                                  <td className="py-2 px-3 font-mono font-black">
                                    <span className={cn('px-2 py-0.5 rounded-md border text-xs', tkMeta.bg, tkMeta.border, tkMeta.text)}>
                                      {info.roomCode}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3">
                                    <span className="font-bold text-slate-900 dark:text-white">{info.rombel}</span>
                                    <span className="text-[10px] text-slate-400 block">{tkMeta.name}</span>
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white truncate max-w-[200px]">
                                    {j.BankSoal?.Mapel?.nama_mapel || j.BankSoal?.judul}
                                  </td>
                                  <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                    👤 {j.setting_keamanan?.pengawas_1_nama || '-'}
                                  </td>
                                  <td className="py-2 px-3 font-mono font-bold">
                                    {j.token_ujian || '-'}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap">
                                    {(() => {
                                      const finished = j.finished_count ?? 0;
                                      const totalTarget = j.target_siswa_count ?? (j._count?.Peserta || 0);
                                      const remaining = j.remaining_count ?? Math.max(0, totalTarget - finished);
                                      const isCompleteAll = totalTarget > 0 && remaining === 0;
                                      return (
                                        <div className="mx-auto inline-grid grid-cols-[48px_76px_58px] items-center gap-1.5 text-left">
                                          <span className="font-mono tabular-nums text-right text-xs">
                                            <span
                                              className={cn(
                                                'font-black',
                                                isCompleteAll
                                                  ? 'text-emerald-600 dark:text-emerald-400'
                                                  : finished > 0
                                                    ? 'text-indigo-700 dark:text-indigo-300'
                                                    : 'text-slate-700 dark:text-slate-300'
                                              )}
                                            >
                                              {finished}
                                            </span>
                                            <span className="text-[11px] text-slate-400 font-bold">
                                              /{totalTarget}
                                            </span>
                                          </span>

                                          <span className="flex justify-center">
                                            {remaining > 0 && !isDraft ? (
                                              <span
                                                className="w-full text-center px-1.5 py-0.5 rounded text-[10px] font-black bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 tabular-nums"
                                                title={`${remaining} siswa dari ${totalTarget} terdaftar belum selesai`}
                                              >
                                                -{remaining} belum
                                              </span>
                                            ) : isCompleteAll ? (
                                              <span className="w-full text-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                Lengkap ✓
                                              </span>
                                            ) : (
                                              <span className="w-full text-center text-[10px] text-slate-400 font-medium">
                                                Menunggu
                                              </span>
                                            )}
                                          </span>

                                          <span className="flex justify-start">
                                            {(j.prefetched_count || 0) > 0 ? (
                                              <span
                                                className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 tabular-nums"
                                                title={`${j.prefetched_count} siswa sudah mengunduh paket soal terenkripsi ke HP`}
                                              >
                                                📥 {j.prefetched_count} HP
                                              </span>
                                            ) : null}
                                          </span>
                                        </div>
                                      );
                                    })()}
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    {isLive ? (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white">
                                        LIVE
                                      </span>
                                    ) : isDraft ? (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                        DRAFT
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                                        {j.status}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedInspectJadwalId(j.id)}
                                        className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs cursor-pointer"
                                      >
                                        Pantau
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingJadwal(j)}
                                        className="p-1.5 rounded-lg border border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer"
                                        title="Edit Tanggal, Jam, Bank Soal & Pengawas Sesi Ini"
                                      >
                                        <Pencil size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSesi(j)}
                                        disabled={deleteJadwalMutation.isPending}
                                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer disabled:opacity-50"
                                        title="Hapus Sesi Ujian"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              ))
          )}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 📚 LENSA 3: TABEL BERBASIS MATA PELAJARAN (SUBJECT-CENTRIC)   */}
      {/* ───────────────────────────────────────────────────────────── */}
      {lensMode === 'mapel' && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          {mapelGroups.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Tidak ada data mata pelajaran pada filter ini
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-center w-12">No</th>
                    <th className="py-2.5 px-3">Mapel</th>
                    <th className="py-2.5 px-3 text-center">Tingkat</th>
                    <th className="py-2.5 px-3">Bank Soal</th>
                    <th className="py-2.5 px-3 text-center">Alokasi</th>
                    <th className="py-2.5 px-3 text-center">Ruang</th>
                    <th className="py-2.5 px-3 text-center">Peserta</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {mapelGroups.map((mg, idx) => {
                    const isExpanded = expandedMapelId === mg.bankSoalId;

                    return (
                      <React.Fragment key={mg.bankSoalId || `mapel-${idx}`}>
                        <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="py-3 px-3 text-center text-slate-400 font-mono text-[11px]">
                            {idx + 1}
                          </td>

                          {/* Mapel Name */}
                          <td className="py-3 px-3">
                            <div className="font-black text-slate-900 dark:text-white text-sm">
                              {mg.mapelName}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {mg.bankJudul}
                            </div>
                          </td>

                          {/* Tingkat Badges */}
                          <td className="py-3 px-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              {mg.tingkatList.map((tk) => {
                                const style = TINGKAT_STYLES[tk] || TINGKAT_STYLES[10];
                                return (
                                  <span
                                    key={tk}
                                    className={cn(
                                      'text-[10px] font-black px-2 py-0.5 rounded-md',
                                      style.badge
                                    )}
                                  >
                                    {style.badgeLabel}
                                  </span>
                                );
                              })}
                            </div>
                          </td>

                          {/* Bank & Pembuat */}
                          <td className="py-3 px-3">
                            <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">
                              {mg.kodeBank}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              👤 {mg.guruNama}
                            </div>
                          </td>

                          {/* Alokasi & Butir */}
                          <td className="py-3 px-3 text-center">
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {mg.alokasiMenit} Menit
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {mg.jumlahSoal} Butir PG
                            </div>
                          </td>

                          {/* Cakupan Ruang */}
                          <td className="py-3 px-3 text-center">
                            <span className="font-black text-slate-900 dark:text-white text-xs">
                              {mg.totalRuang}
                            </span>
                            <span className="text-[10px] text-slate-400 block">Ruang</span>
                          </td>

                          {/* Total Peserta */}
                          <td className="py-3 px-3 text-center">
                            <span className="font-black text-indigo-600 dark:text-indigo-400 text-xs">
                              {mg.totalPeserta}
                            </span>
                            <span className="text-[10px] text-slate-400 block">Siswa</span>
                          </td>

                          {/* Status Pelaksanaan */}
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                              {mg.activeCount > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                  {mg.activeCount} Live
                                </span>
                              )}
                              {mg.draftCount > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                  {mg.draftCount} Menunggu
                                </span>
                              )}
                              {mg.completedCount > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                  {mg.completedCount} Selesai
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Aksi & Expand */}
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => setExpandedMapelId(isExpanded ? null : mg.bankSoalId)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>{isExpanded ? 'Tutup' : `Rombel (${mg.totalRuang})`}</span>
                              <ChevronDown
                                size={13}
                                className={cn('transition-transform', isExpanded && 'rotate-180')}
                              />
                            </button>
                          </td>
                        </tr>

                        {/* Accordion Rombel Ruang di Bawah Baris Mapel */}
                        {isExpanded && (
                          <tr className="bg-slate-50/90 dark:bg-slate-850/90">
                            <td colSpan={9} className="p-3 sm:p-4">
                              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
                                <div className="flex items-center justify-between text-xs font-black text-slate-700 dark:text-slate-300 pb-2 border-b border-slate-100 dark:border-slate-800">
                                  <span>Daftar Rombel &amp; Ruangan yang Mengikuti Ujian Mapel Ini:</span>
                                  {mg.draftCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleBatchActivate(
                                          mg.rooms,
                                          `Aktifkan Seluruh ${mg.draftCount} Ruang Mapel ${mg.mapelName}?`
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                                    >
                                      <Play size={10} className="fill-white" />
                                      <span>Aktifkan ({mg.draftCount})</span>
                                    </button>
                                  )}
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 pt-1">
                                  {mg.rooms.map((roomJadwal) => {
                                    const rInfo = parseRoomAndClass(roomJadwal);
                                    const rTk = TINGKAT_STYLES[rInfo.tingkat] || TINGKAT_STYLES[10];
                                    const isLive = roomJadwal.status === 'ACTIVE';

                                    return (
                                      <div
                                        key={roomJadwal.id}
                                        className={cn(
                                          'p-2 rounded-xl border text-xs flex flex-col justify-between gap-1 shadow-2xs',
                                          isLive
                                            ? 'bg-emerald-50/50 border-emerald-400 dark:bg-emerald-950/40 dark:border-emerald-600'
                                            : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700'
                                        )}
                                      >
                                        <div className="flex items-center justify-between">
                                          <span className={cn('px-1.5 py-0.5 rounded font-mono font-black text-[10px]', rTk.badge)}>
                                            {rInfo.roomCode}
                                          </span>
                                          <span className="text-[10px] font-bold text-slate-500">
                                            {roomJadwal._count?.Peserta || 0} Siswa
                                          </span>
                                        </div>
                                        <div className="font-bold text-slate-900 dark:text-white truncate">
                                          {rInfo.rombel}
                                        </div>
                                        <div className="mt-1 flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedInspectJadwalId(roomJadwal.id)}
                                            className="flex-1 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-[10px] text-center cursor-pointer"
                                          >
                                            Pantau
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingJadwal(roomJadwal)}
                                            className="p-1 rounded-lg border border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer"
                                            title="Edit Tanggal, Jam, Bank Soal & Pengawas Sesi Ini"
                                          >
                                            <Pencil size={10} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteSesi(roomJadwal)}
                                            disabled={deleteJadwalMutation.isPending}
                                            className="p-1 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer disabled:opacity-50"
                                            title="Hapus Sesi Ujian"
                                          >
                                            <Trash2 size={10} />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── MODAL DENAH SPASIAL KAMPUS ── */}
      {isDenahModalOpen && (
        <CbtDenahModal
          isOpen={isDenahModalOpen}
          onClose={() => setIsDenahModalOpen(false)}
          eventName="Radar Ruang Ujian CBT"
          highlightRoomCode={highlightRoomCode}
          highlightLabel={highlightRoomLabel}
          isReadOnly={true}
        />
      )}

      {/* ── MODAL KIRIM TOKEN PENGAWAS VIA WA GATEWAY (PER HARI) ── */}
      {isWaTokenModalOpen && (() => {
        const effectiveDayKey = waTargetDayKey || activeDayKey || daySessionGroups[0]?.dateKey || '';
        const selectedDayGroup = daySessionGroups.find((g) => g.dateKey === effectiveDayKey);
        const dayJadwals = selectedDayGroup
          ? selectedDayGroup.sessions.flatMap((s) => s.items)
          : filteredJadwal;

        const targetJadwals = dayJadwals.filter(
          (j) => j.status !== 'COMPLETED' && (j.status as string) !== 'FINISHED' && j.status !== 'ARCHIVED'
        );
        const proctorSessionMap = new Map<string, number>();
        targetJadwals.forEach((j) => {
          const sec = (j.setting_keamanan as any) || {};
          const names = Array.from(
            new Set([sec.pengawas_1_nama, sec.pengawas_2_nama].filter((v): v is string => Boolean(v)))
          );
          names.forEach((n) => proctorSessionMap.set(n, (proctorSessionMap.get(n) || 0) + 1));
        });
        const proctorNames = Array.from(proctorSessionMap.keys());
        const byRoomMap = new Map<string, typeof targetJadwals>();
        targetJadwals.forEach((j) => {
          const info = parseRoomAndClass(j);
          const roomKey = info.roomCode || 'Ruang Ujian';
          const list = byRoomMap.get(roomKey) || [];
          list.push(j);
          byRoomMap.set(roomKey, list);
        });
        const sortedRoomKeys = Array.from(byRoomMap.keys()).sort((a, b) =>
          a.localeCompare(b, 'id', { numeric: true })
        );
        const groupSummaryLines: string[] = [];
        sortedRoomKeys.forEach((roomKey) => {
          const roomItems = [...(byRoomMap.get(roomKey) || [])].sort(
            (a, b) => new Date(a.tanggal_mulai).getTime() - new Date(b.tanggal_mulai).getTime()
          );
          const firstInfo = parseRoomAndClass(roomItems[0]);
          const proctor = (roomItems[0].setting_keamanan as any)?.pengawas_1_nama || '-';
          groupSummaryLines.push(`🏫 *${roomKey}* (${firstInfo.rombel || '-'}) • Pengawas: ${proctor}`);
          roomItems.forEach((j, idx) => {
            const sec = (j.setting_keamanan as any) || {};
            const timeStr = `${formatLocalTimeFromISO(j.tanggal_mulai)}–${formatLocalTimeFromISO(j.tanggal_selesai)}`;
            const tk = sec.tokenless ? 'BEBAS TOKEN' : j.token_ujian || '-';
            const mapel = j.BankSoal?.Mapel?.nama_mapel || j.BankSoal?.judul || j.nama_sesi;
            groupSummaryLines.push(`  • Sesi ${idx + 1} (${timeStr}) ${mapel} → Token: *${tk}*`);
          });
          groupSummaryLines.push('');
        });
        const groupDefaultMessage = [
          `*REKAP TOKEN UJIAN CBT (${selectedDayGroup?.dateLabel || effectiveDayKey})*`,
          `Total ${sortedRoomKeys.length} ruang • ${targetJadwals.length} sesi:`,
          '',
          ...groupSummaryLines,
        ].join('\n');

        return (
          <>
            <Modal
              isOpen={isWaTokenModalOpen}
              onClose={() => setIsWaTokenModalOpen(false)}
              title="Kirim Token Ujian ke Pengawas (Per Hari)"
              size="lg"
            >
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Pilih Hari / Tanggal Ujian yang Akan Dikirim:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {daySessionGroups.map((g) => (
                      <button
                        key={g.dateKey}
                        type="button"
                        onClick={() => {
                          setWaTargetDayKey(g.dateKey);
                          setWaSendResult(null);
                        }}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                          effectiveDayKey === g.dateKey
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        )}
                      >
                        {g.dateLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                  <div className="font-bold">
                    📋 Target: {selectedDayGroup?.dateLabel || effectiveDayKey} ({targetJadwals.length} Sesi • {proctorNames.length} Pengawas)
                  </div>
                  <p className="text-[11px] opacity-90">
                    Setiap pengawas hanya menerima pesan WhatsApp <strong>personal</strong> berisi ruang, jam, dan kode token sesi yang diawasinya pada hari <strong>{selectedDayGroup?.dateLabel || effectiveDayKey}</strong> saja.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Tambahan Panitia (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={waCustomNote}
                    onChange={(e) => setWaCustomNote(e.target.value)}
                    placeholder="Contoh: Mohon token dibagikan ke peserta 5 menit sebelum bel masuk..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {waSendResult && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                    <div className="font-bold text-emerald-700 dark:text-emerald-300">
                      ✅ Terkirim ke {waSendResult.sent_count} dari {waSendResult.total_proctors} pengawas
                    </div>
                    {waSendResult.skipped_no_phone.length > 0 && (
                      <div className="text-amber-700 dark:text-amber-300 text-[11px]">
                        ⚠️ Tidak ada No. HP ({waSendResult.skipped_no_phone.length}): {waSendResult.skipped_no_phone.join(', ')}
                      </div>
                    )}
                    {waSendResult.failed_recipients.length > 0 && (
                      <div className="text-rose-600 text-[11px]">
                        ❌ Gagal kirim ({waSendResult.failed_recipients.length}): {waSendResult.failed_recipients.join(', ')}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsUniversalWaGroupOpen(true)}
                    disabled={targetJadwals.length === 0}
                    className="text-xs font-bold"
                  >
                    👥 Kirim Rekap ke Grup WA
                  </Button>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsWaTokenModalOpen(false)}
                      className="text-xs"
                    >
                      Tutup
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={targetJadwals.length === 0 || sendWaTokensMutation.isPending}
                      onClick={() =>
                        sendWaTokensMutation.mutate({
                          jadwal_ids: targetJadwals.map((j) => j.id),
                          custom_note: waCustomNote,
                        })
                      }
                      className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5"
                    >
                      {sendWaTokensMutation.isPending ? (
                        <>
                          <Loader2 size={13} className="animate-spin" />
                          <span>Mengirim...</span>
                        </>
                      ) : (
                        <>
                          <MessageCircle size={13} />
                          <span>Kirim Personal ke {proctorNames.length} Pengawas</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </Modal>

            {isUniversalWaGroupOpen && (
              <UniversalSendWaModal
                isOpen={isUniversalWaGroupOpen}
                onClose={() => setIsUniversalWaGroupOpen(false)}
                title="Kirim Rekap Token ke Grup WA"
                subtitle="Kirim daftar rekap seluruh token sesi terfilter ke Grup WA Pengawas / Sekolah"
                defaultMessage={groupDefaultMessage}
                defaultRecipientType="GROUP"
              />
            )}
          </>
        );
      })()}
      {editingJadwal && (
        <CbtJadwalFormModal
          isOpen={Boolean(editingJadwal)}
          onClose={() => setEditingJadwal(null)}
          jadwalToEdit={editingJadwal}
          onSuccess={() => {
            setEditingJadwal(null);
            queryClient.invalidateQueries({ queryKey: cbtQueryKeys.jadwal() });
            refetchJadwal();
          }}
        />
      )}
    </div>
  );
};

export default CbtPanitiaLiveCommandPanel;
