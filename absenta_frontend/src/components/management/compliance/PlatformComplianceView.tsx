/**
 * PlatformComplianceView.tsx
 * Universal Role-Ready View (DRY) untuk Pusat Evaluasi Kepatuhan & Kelengkapan Data.
 *
 * Standar Industri Arsitektur Tiga Tingkat (Three-Tier Architecture):
 * - Lapisan 1: Standalone Page Wrapper (src/pages/management/PlatformComplianceFollowUpPage.tsx)
 * - Lapisan 2: CORE VIEW (Komponen ini) - reusable di Standalone, Tab Dashboard, maupun Modal
 * - Lapisan 3: Dashboard Role Tab / Modal (Admin Dashboard, Kurikulum Dashboard, dsb)
 */

import React, { useState, useMemo, useCallback, lazy, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  Users,
  CheckCircle2,
  GraduationCap,
  UserCheck,
  Search,
  Phone,
  Download,
  RefreshCw,
  TrendingUp,
  QrCode,
  ShieldCheck,
  X,
  Bot,
} from 'lucide-react';
import { toast } from 'react-hot-toast';

import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { InfraErrorBoundary } from '@/components/superadmin/infra/InfraErrorBoundary';
import { SectionCard, SearchableSelect, Input, Button, TabSwitcher } from '@/components/ui';
import { getGuruList } from '@/api/academic/guru.api';
import { getSiswaList } from '@/api/academic/siswa.api';
import { getComplianceEvaluation360 } from '@/api/whatsapp.api';
import type { Guru, Siswa } from '@/types/academic';
import type { NudgeModalTarget } from '@/components/management/compliance/ComplianceNudgeModal';
import {
  type TeacherComplianceItem,
  type StudentComplianceItem,
  computeComplianceScore,
  formatLastLogin,
} from '@/components/management/compliance/complianceHelpers';
import { ComplianceStatsCards } from '@/components/management/compliance/ComplianceStatsCards';
import { exportDataToExcel } from '@/utils/export.utils';
import { cn } from '@/lib/utils';

// Lazy Loaded Subcomponents (Pilar 13 & Pilar 21)
const ComplianceTrendsView = lazy(() =>
  import('@/components/management/compliance/ComplianceTrendsView').then((m) => ({ default: m.ComplianceTrendsView }))
);
const ComplianceNudgeModal = lazy(() =>
  import('@/components/management/compliance/ComplianceNudgeModal').then((m) => ({ default: m.ComplianceNudgeModal }))
);
const TeacherComplianceList = lazy(() =>
  import('@/components/management/compliance/TeacherComplianceList').then((m) => ({ default: m.TeacherComplianceList }))
);
const StudentComplianceList = lazy(() =>
  import('@/components/management/compliance/StudentComplianceList').then((m) => ({ default: m.StudentComplianceList }))
);
const ComplianceGroupBotModal = lazy(() =>
  import('@/components/management/compliance/ComplianceGroupBotModal').then((m) => ({ default: m.ComplianceGroupBotModal }))
);
const RapatSosialisasiPanel = lazy(() =>
  import('@/components/management/compliance/RapatSosialisasiPanel').then((m) => ({ default: m.RapatSosialisasiPanel }))
);

export type { TeacherComplianceItem, StudentComplianceItem };

export interface UniversalPlatformComplianceViewProps {
  initialTab?: 'GURU' | 'SISWA' | 'TREND' | 'SOSIALISASI';
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  onClose?: () => void;
}

const filterSchema = z.object({
  searchTerm: z.string().optional(),
  statusFilter: z.enum(['ALL', 'ACTIVE', 'PASSIVE', 'DORMANT']).optional(),
  selectedIssueFilter: z.string().optional(),
});

function sortComplianceItems<T extends TeacherComplianceItem | StudentComplianceItem>(
  items: T[],
  sortBy: string,
  sortOrder: 'asc' | 'desc'
): T[] {
  return [...items].sort((a, b) => {
    let result = 0;
    if (sortBy === 'nama') {
      result = a.nama.localeCompare(b.nama, 'id');
    } else if (sortBy === 'complianceScore') {
      result = a.complianceScore - b.complianceScore;
    } else if (sortBy === 'rfidEnrolled') {
      result = (a.rfidEnrolled ? 1 : 0) - (b.rfidEnrolled ? 1 : 0);
    } else if (sortBy === 'hasUserAccount') {
      result = (a.hasUserAccount ? 1 : 0) - (b.hasUserAccount ? 1 : 0);
    } else if (sortBy === 'noWa' && 'noWa' in a && 'noWa' in b) {
      result = ((a as TeacherComplianceItem).noWa || '').localeCompare((b as TeacherComplianceItem).noWa || '');
    } else if (sortBy === 'noWaOrtu' && 'noWaOrtu' in a && 'noWaOrtu' in b) {
      result = ((a as StudentComplianceItem).noWaOrtu || '').localeCompare((b as StudentComplianceItem).noWaOrtu || '');
    } else if (sortBy === 'lastLogin') {
      const timeA = a.lastLogin ? new Date(a.lastLogin).getTime() : 0;
      const timeB = b.lastLogin ? new Date(b.lastLogin).getTime() : 0;
      result = timeA - timeB;
    } else {
      result = a.nama.localeCompare(b.nama, 'id');
    }
    return sortOrder === 'desc' ? -result : result;
  });
}

export const PlatformComplianceView: React.FC<UniversalPlatformComplianceViewProps> = React.memo(({
  initialTab = 'GURU',
  isModal = false,
  hideLayout = false,
  readOnly = false,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'GURU' | 'SISWA' | 'TREND' | 'SOSIALISASI'>(initialTab);

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PASSIVE' | 'DORMANT'>('ALL');
  const [selectedIssueFilter, setSelectedIssueFilter] = useState<string>('ALL');

  const [selectedTeacherIds, setSelectedTeacherIds] = useState<Set<string>>(new Set());
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [isExporting, setIsExporting] = useState(false);

  const [teacherPage, setTeacherPage] = useState(1);
  const [teacherLimit, setTeacherLimit] = useState(10);
  const [teacherSortBy, setTeacherSortBy] = useState<string>('nama');
  const [teacherSortOrder, setTeacherSortOrder] = useState<'asc' | 'desc'>('asc');

  const [studentPage, setStudentPage] = useState(1);
  const [studentLimit, setStudentLimit] = useState(10);
  const [studentSortBy, setStudentSortBy] = useState<string>('nama');
  const [studentSortOrder, setStudentSortOrder] = useState<'asc' | 'desc'>('asc');

  const [nudgeModalTarget, setNudgeModalTarget] = useState<NudgeModalTarget | null>(null);
  const [isGroupBotOpen, setIsGroupBotOpen] = useState(false);

  const isGuruScopeActive = activeTab === 'GURU' || activeTab === 'TREND';
  const isSiswaScopeActive = activeTab === 'SISWA' || activeTab === 'TREND';

  const { data: rawGurusData, isLoading: loadingGurus } = useQuery<Guru[]>({
    queryKey: ['compliance-guru-list'],
    queryFn: async () => {
      const res = await getGuruList(1, 1000);
      return Array.isArray(res) ? res : res?.data || [];
    },
    enabled: isGuruScopeActive,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: rawSiswaData, isLoading: loadingSiswa } = useQuery<Siswa[]>({
    queryKey: ['compliance-siswa-list'],
    queryFn: async () => {
      const res = await getSiswaList(1, 5000, '', '', 'AKTIF');
      return Array.isArray(res) ? res : res?.data || [];
    },
    enabled: isSiswaScopeActive,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: evaluation360 } = useQuery({
    queryKey: ['compliance-evaluation-360'],
    queryFn: async () => (await getComplianceEvaluation360()).data,
    enabled: isGuruScopeActive,
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const processedTeachers: TeacherComplianceItem[] = useMemo(() => {
    // Sumber utama: evaluasi 360° server (sentuhan multi-kanal). Fallback: data daftar guru lama.
    if (evaluation360?.teachers && evaluation360.teachers.length > 0) {
      return evaluation360.teachers?.map((t) => ({
        id: t.guru_id,
        nama: t.nama,
        nip: t.nip,
        noWa: t.no_wa,
        mapel: t.mapel,
        jabatan: t.jabatan,
        rfidEnrolled: t.rfid_enrolled,
        hasUserAccount: t.has_user_account,
        lastLogin: t.last_login_at,
        lastTouchedAt: t.last_touched_at,
        lastTouchChannelLabel: t.last_touch_channel_label,
        daysSinceLastTouch: t.days_since_last_touch,
        touchSegment: t.touch_segment,
        isAppInstalled: t.is_app_installed,
        appVersion: t.app_version,
        isWaBotConnected: t.is_wa_bot_connected,
        kbmSessions7d: t.kbm_sessions_7d,
        complianceScore: t.compliance_score,
        issues: t.issues,
      }));
    }
    const list = Array.isArray(rawGurusData) ? rawGurusData : [];
    return (list ?? [])?.map((g: Guru) => {
      const teacherRecord = g as Record<string, unknown>;
      const displayName = String(g.nama_guru || g.nama || teacherRecord.nama_lengkap || g.User?.full_name || 'Guru');
      const rfidEnrolled = Boolean(g.no_rfid || teacherRecord.rfid || teacherRecord.card_uid);
      const noWa = String(g.no_hp || g.telepon || teacherRecord.wa_phone || g.User?.phone || g.user?.phone || '').trim();
      const hasUserAccount = Boolean(g.user_id || g.user?.id || g.User?.id);
      const lastLogin = (g.last_login || g.User?.last_login || teacherRecord.last_login || null) as string | null;

      const { complianceScore, issues } = computeComplianceScore({
        rfidEnrolled,
        noWa,
        hasUserAccount,
        lastLogin,
        rfidMissingMsg: 'Kartu RFID Presensi belum terdaftar',
        waMissingMsg: 'Nomor WhatsApp belum terdata',
        accountMissingMsg: 'Akun login portal mandiri belum aktif',
      });

      return {
        id: g.id || `guru-${Math.random()}`,
        nama: displayName,
        nip: g.nip || g.nik || g.nuptk || '-',
        noWa,
        mapel: g.mapel?.nama_mapel || g.jabatan || 'Tenaga Pendidik',
        jabatan: g.jenis_ptk || g.status_kepegawaian || 'Guru',
        rfidEnrolled,
        hasUserAccount,
        lastLogin,
        complianceScore,
        issues,
      };
    }) ?? [];
  }, [rawGurusData, evaluation360]);

  const processedStudents: StudentComplianceItem[] = useMemo(() => {
    const list = Array.isArray(rawSiswaData) ? rawSiswaData : [];
    const rfidShare = list.length
      ? list.filter((s: Siswa) => Boolean(s.no_rfid)).length / list.length
      : 0;
    const isRfidEnforced = rfidShare >= 0.05;
    return (list ?? [])?.map((s: Siswa) => {
      const studentRecord = s as Record<string, unknown>;
      const displayName = String(s.nama_siswa || s.nama || studentRecord.nama_lengkap || 'Siswa');
      const rfidEnrolled = Boolean(s.no_rfid || studentRecord.rfid || studentRecord.card_uid);
      const noWaOrtu = String(s.no_hp_ortu || s.telepon_ortu || studentRecord.no_hp_ayah || studentRecord.no_hp_ibu || s.no_hp || s.telepon || studentRecord.no_wa_wali || '').trim();
      const hasUserAccount = Boolean(s.user_id || s.user?.id || studentRecord.User);
      const lastLogin = (s.last_login || s.User?.last_login || studentRecord.last_login || null) as string | null;

      const { complianceScore, issues } = computeComplianceScore({
        rfidEnrolled,
        noWa: noWaOrtu,
        hasUserAccount,
        lastLogin,
        isRfidEnforced,
        rfidMissingMsg: 'Kartu RFID Siswa belum dipasangkan',
        waMissingMsg: 'Nomor WhatsApp orang tua belum terdaftar',
        accountMissingMsg: 'Akses portal siswa mandiri belum aktif',
      });

      return {
        id: s.id || `siswa-${Math.random()}`,
        nama: displayName,
        nisn: s.nisn || s.nis || '-',
        kelas: s.kelas?.nama_kelas || s.rombel || 'Siswa',
        noWaOrtu,
        rfidEnrolled,
        hasUserAccount,
        lastLogin,
        complianceScore,
        issues,
      };
    }) ?? [];
  }, [rawSiswaData]);

  const filteredTeachers = useMemo(() => {
    filterSchema.safeParse({ searchTerm, statusFilter, selectedIssueFilter });
    return (processedTeachers ?? []).filter((t) => {
      const matchSearch =
        t.nama.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.nip.includes(searchTerm) ||
        t.mapel.toLowerCase().includes(searchTerm.toLowerCase());

      let matchStatus = true;
      if (statusFilter === 'ACTIVE') matchStatus = t.complianceScore >= 80;
      else if (statusFilter === 'PASSIVE') matchStatus = t.complianceScore >= 50 && t.complianceScore < 80;
      else if (statusFilter === 'DORMANT') matchStatus = t.complianceScore < 50;

      let matchIssue = true;
      if (selectedIssueFilter === 'NO_RFID') matchIssue = !t.rfidEnrolled;
      else if (selectedIssueFilter === 'NO_WA') matchIssue = !t.noWa;

      return matchSearch && matchStatus && matchIssue;
    });
  }, [processedTeachers, searchTerm, statusFilter, selectedIssueFilter]);

  const filteredStudents = useMemo(() => {
    return (processedStudents ?? []).filter((s) => {
      const matchSearch =
        s.nama.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.nisn.includes(searchTerm) ||
        s.kelas.toLowerCase().includes(searchTerm.toLowerCase());

      let matchStatus = true;
      if (statusFilter === 'ACTIVE') matchStatus = s.complianceScore >= 80;
      else if (statusFilter === 'PASSIVE') matchStatus = s.complianceScore >= 50 && s.complianceScore < 80;
      else if (statusFilter === 'DORMANT') matchStatus = s.complianceScore < 50;

      let matchIssue = true;
      if (selectedIssueFilter === 'NO_RFID') matchIssue = !s.rfidEnrolled;
      else if (selectedIssueFilter === 'NO_WA') matchIssue = !s.noWaOrtu;

      return matchSearch && matchStatus && matchIssue;
    });
  }, [processedStudents, searchTerm, statusFilter, selectedIssueFilter]);

  const sortedTeachers = useMemo(() => {
    return sortComplianceItems(filteredTeachers, teacherSortBy, teacherSortOrder);
  }, [filteredTeachers, teacherSortBy, teacherSortOrder]);

  const paginatedTeachers = useMemo(() => {
    const start = (teacherPage - 1) * teacherLimit;
    return (sortedTeachers ?? []).slice(start, start + teacherLimit);
  }, [sortedTeachers, teacherPage, teacherLimit]);

  const sortedStudents = useMemo(() => {
    return sortComplianceItems(filteredStudents, studentSortBy, studentSortOrder);
  }, [filteredStudents, studentSortBy, studentSortOrder]);

  const paginatedStudents = useMemo(() => {
    const start = (studentPage - 1) * studentLimit;
    return (sortedStudents ?? []).slice(start, start + studentLimit);
  }, [sortedStudents, studentPage, studentLimit]);

  const stats = useMemo(() => {
    const totalGuru = (processedTeachers ?? []).length;
    const guruRfidCount = (processedTeachers ?? []).filter((t) => t.rfidEnrolled).length;
    const guruWaCount = (processedTeachers ?? []).filter((t) => t.noWa && t.noWa.length >= 8).length;
    const guruLoginCount = (processedTeachers ?? []).filter((t) => t.lastLogin).length;
    const guruActiveCount = (processedTeachers ?? []).filter((t) => t.complianceScore >= 80).length;
    const guruPassiveCount = (processedTeachers ?? []).filter((t) => t.complianceScore >= 50 && t.complianceScore < 80).length;
    const guruDormantCount = (processedTeachers ?? []).filter((t) => t.complianceScore < 50).length;

    const totalSiswa = (processedStudents ?? []).length;
    const siswaRfidCount = (processedStudents ?? []).filter((s) => s.rfidEnrolled).length;
    const siswaWaCount = (processedStudents ?? []).filter((s) => s.noWaOrtu && s.noWaOrtu.length >= 8).length;
    const siswaLoginCount = (processedStudents ?? []).filter((s) => s.lastLogin).length;
    const siswaActiveCount = (processedStudents ?? []).filter((s) => s.complianceScore >= 80).length;
    const siswaPassiveCount = (processedStudents ?? []).filter((s) => s.complianceScore >= 50 && s.complianceScore < 80).length;
    const siswaDormantCount = (processedStudents ?? []).filter((s) => s.complianceScore < 50).length;

    const teacherRfidPct = totalGuru ? Math.round((guruRfidCount / totalGuru) * 100) : 0;
    const teacherWaPct = totalGuru ? Math.round((guruWaCount / totalGuru) * 100) : 0;
    const teacherLoginPct = totalGuru ? Math.round((guruLoginCount / totalGuru) * 100) : 0;
    const studentRfidPct = totalSiswa ? Math.round((siswaRfidCount / totalSiswa) * 100) : 0;
    const studentWaPct = totalSiswa ? Math.round((siswaWaCount / totalSiswa) * 100) : 0;
    const studentLoginPct = totalSiswa ? Math.round((siswaLoginCount / totalSiswa) * 100) : 0;

    return {
      totalGuru,
      totalSiswa,
      teacherRfidPct,
      teacherWaPct,
      teacherLoginPct,
      studentRfidPct,
      studentWaPct,
      studentLoginPct,
      teacherActiveTouch7dPct: evaluation360?.summary?.active_within_threshold_pct,
      teacherStale7dCount: evaluation360?.summary?.stale_count,
      teacherNeverTouchedCount: evaluation360?.summary?.never_touched_count,
      teacherAppInstalledPct: evaluation360?.summary?.app_installed_pct,
      teacherWaBotConnectedPct: evaluation360?.summary?.wa_bot_connected_pct,
      guruActiveCount,
      guruPassiveCount,
      guruDormantCount,
      siswaActiveCount,
      siswaPassiveCount,
      siswaDormantCount,
    };
  }, [processedTeachers, processedStudents, evaluation360]);

  const statCards = useMemo(() => {
    return [
      {
        title: 'RFID GURU',
        value: `${stats.teacherRfidPct}%`,
        icon: <Users size={14} />,
        gradient: 'from-blue-600 to-indigo-600',
        subtitle: `Dari ${stats.totalGuru} Guru Terdata`,
      },
      {
        title: 'WA GURU',
        value: `${stats.teacherWaPct}%`,
        icon: <CheckCircle2 size={14} />,
        gradient: 'from-emerald-500 to-teal-600',
        subtitle: 'Nomor WhatsApp Valid',
      },
      {
        title: 'RFID SISWA',
        value: `${stats.studentRfidPct}%`,
        icon: <GraduationCap size={14} />,
        gradient: 'from-slate-600 to-slate-800',
        subtitle: `Dari ${stats.totalSiswa} Siswa Terdaftar`,
      },
      {
        title: 'WA WALI SISWA',
        value: `${stats.studentWaPct}%`,
        icon: <UserCheck size={14} />,
        gradient: 'from-indigo-600 to-purple-600',
        subtitle: 'Terhubung Notifikasi WA',
      },
    ];
  }, [stats]);

  const handleOpenNudgeTeacher = useCallback((guru: TeacherComplianceItem) => {
    if (readOnly) return;
    setNudgeModalTarget({
      nama: guru.nama,
      role: 'GURU',
      noWa: guru.noWa,
      issues: guru.issues,
    });
  }, [readOnly]);

  const handleOpenNudgeStudent = useCallback((siswa: StudentComplianceItem) => {
    if (readOnly) return;
    setNudgeModalTarget({
      nama: siswa.nama,
      role: 'SISWA',
      noWa: siswa.noWaOrtu,
      issues: siswa.issues,
    });
  }, [readOnly]);

  const handleRefresh = useCallback(() => {
    toast('Memperbarui data kepatuhan...');
    queryClient.invalidateQueries({ queryKey: ['compliance-guru-list'] });
    queryClient.invalidateQueries({ queryKey: ['compliance-evaluation-360'] });
    queryClient.invalidateQueries({ queryKey: ['compliance-siswa-list'] });
  }, [queryClient]);

  const handleExport = useCallback(async () => {
    try {
      setIsExporting(true);
      toast('Menyiapkan file laporan kepatuhan...');
      if (activeTab === 'GURU') {
        exportDataToExcel(
          filteredTeachers,
          [
            { header: 'Nama Guru', accessor: (r) => r.nama, width: 28 },
            { header: 'NIP/Identitas', accessor: (r) => r.nip, width: 20 },
            { header: 'Jabatan / Mapel', accessor: (r) => `${r.jabatan} - ${r.mapel}`, width: 25 },
            { header: 'No. WhatsApp', accessor: (r) => r.noWa || 'Belum Ada', width: 18 },
            { header: 'Kartu RFID', accessor: (r) => (r.rfidEnrolled ? 'Terdaftar' : 'Belum Ada'), width: 15 },
            { header: 'Akun Portal', accessor: (r) => (r.hasUserAccount ? 'Aktif' : 'Belum Aktif'), width: 15 },
            { header: 'Login Terakhir', accessor: (r) => formatLastLogin(r.lastLogin).text, width: 20 },
            { header: 'Skor (%)', accessor: (r) => `${r.complianceScore}%`, width: 12 },
            { header: 'Catatan Kendala', accessor: (r) => (r.issues ?? [])?.join('; '), width: 35 },
          ],
          `Laporan_Kepatuhan_Guru_${new Date().toISOString().split('T')[0]}`,
          'Laporan Evaluasi Kepatuhan & Kelengkapan Data Guru'
        );
      } else {
        exportDataToExcel(
          filteredStudents,
          [
            { header: 'Nama Siswa', accessor: (r) => r.nama, width: 28 },
            { header: 'NISN', accessor: (r) => r.nisn, width: 18 },
            { header: 'Kelas', accessor: (r) => r.kelas, width: 15 },
            { header: 'WhatsApp Wali', accessor: (r) => r.noWaOrtu || 'Belum Ada', width: 18 },
            { header: 'Kartu RFID', accessor: (r) => (r.rfidEnrolled ? 'Terdaftar' : 'Belum Ada'), width: 15 },
            { header: 'Akun Portal', accessor: (r) => (r.hasUserAccount ? 'Aktif' : 'Belum Aktif'), width: 15 },
            { header: 'Login Terakhir', accessor: (r) => formatLastLogin(r.lastLogin).text, width: 20 },
            { header: 'Skor (%)', accessor: (r) => `${r.complianceScore}%`, width: 12 },
            { header: 'Catatan Kendala', accessor: (r) => (r.issues ?? [])?.join('; '), width: 35 },
          ],
          `Laporan_Kepatuhan_Siswa_${new Date().toISOString().split('T')[0]}`,
          'Laporan Evaluasi Kepatuhan & Kelengkapan Data Siswa'
        );
      }
      toast.success('Laporan berhasil diekspor!');
    } catch {
      toast.error('Gagal mengekspor laporan');
    } finally {
      setIsExporting(false);
    }
  }, [activeTab, filteredTeachers, filteredStudents]);

  const selectedCount = activeTab === 'GURU' ? selectedTeacherIds.size : selectedStudentIds.size;

  const handleBulkNudge = useCallback(() => {
    if (readOnly) return;
    if (activeTab === 'GURU') {
      const selected = filteredTeachers.filter((t) => selectedTeacherIds.has(t.id));
      const target = selected.find((t) => t.issues.length > 0) || selected[0];
      if (target) {
        handleOpenNudgeTeacher(target);
      } else {
        toast.error('Pilih setidaknya satu guru dari tabel untuk di-nudge');
      }
    } else {
      const selected = filteredStudents.filter((s) => selectedStudentIds.has(s.id));
      const target = selected.find((s) => s.issues.length > 0) || selected[0];
      if (target) {
        handleOpenNudgeStudent(target);
      } else {
        toast.error('Pilih setidaknya satu siswa dari tabel untuk di-nudge');
      }
    }
  }, [
    activeTab,
    filteredTeachers,
    filteredStudents,
    selectedTeacherIds,
    selectedStudentIds,
    handleOpenNudgeTeacher,
    handleOpenNudgeStudent,
    readOnly,
  ]);

  const breadcrumbs = useMemo(
    () => [
      { label: 'System Utilities' },
      { label: 'Evaluasi Kepatuhan Platform' },
    ],
    []
  );

  const toolbarNode = useMemo(
    () => (
      <div className="flex flex-col w-full gap-2.5 px-3.5 py-3">
        {/* Baris 1: Tab Switcher (kiri) + Tombol Aksi Cepat (kanan) dalam 1 baris ramping */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 w-full">
          <TabSwitcher
            activeTab={activeTab}
            onChange={(val) => setActiveTab(val as 'GURU' | 'SISWA' | 'TREND' | 'SOSIALISASI')}
            tabs={[
              { id: 'GURU', label: `Guru (${filteredTeachers.length})`, icon: Users },
              { id: 'SISWA', label: `Siswa (${filteredStudents.length})`, icon: GraduationCap },
              { id: 'TREND', label: 'Tren Adopsi', icon: TrendingUp },
              { id: 'SOSIALISASI', label: 'Rapat Sosialisasi', icon: QrCode },
            ]}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {!readOnly && (activeTab === 'GURU' || activeTab === 'SISWA') && (
              <Button
                variant="toolbarPrimary"
                size="toolbar"
                onClick={handleBulkNudge}
                disabled={selectedCount === 0}
                className="h-8 text-xs px-3 rounded-xl"
              >
                <Phone className="w-3.5 h-3.5 mr-1.5" />
                Nudge WA {selectedCount > 0 ? `(${selectedCount})` : ''}
              </Button>
            )}

            {!readOnly && (
              <Button
                variant="toolbarOutline"
                size="toolbar"
                onClick={() => setIsGroupBotOpen(true)}
                className="h-8 text-xs px-3 rounded-xl border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
              >
                <Bot className="w-3.5 h-3.5 mr-1.5" />
                Sapaan Bot Grup WA
              </Button>
            )}

            <Button
              variant="toolbarOutline"
              size="toolbar"
              onClick={handleExport}
              disabled={isExporting}
              className="h-8 text-xs px-3 rounded-xl"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Export Excel
            </Button>

            <Button
              variant="toolbarOutline"
              size="toolbarIcon"
              onClick={handleRefresh}
              aria-label="Refresh Data"
              className="h-8 w-8 rounded-xl"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Baris 2: Pencarian & Filter Ringkas (hanya saat tab Guru/Siswa) */}
        {(activeTab === 'GURU' || activeTab === 'SISWA') && (
          <div className="flex flex-col md:flex-row gap-2 items-center w-full">
            <div className="flex-1 w-full">
              <Input
                type="text"
                placeholder={activeTab === 'GURU' ? 'Cari nama, NIP, atau mata pelajaran...' : 'Cari nama, NISN, atau kelas...'}
                aria-label="Cari entitas kepatuhan"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                leftIcon={<Search className="h-3.5 w-3.5 text-gray-400" />}
                className="h-9 text-xs rounded-xl bg-slate-50/70 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
              <div className="w-full sm:w-48">
                <SearchableSelect
                  value={statusFilter}
                  onValueChange={(val) => setStatusFilter(val as 'ALL' | 'ACTIVE' | 'PASSIVE' | 'DORMANT')}
                  options={[
                    { label: 'Semua Status Kepatuhan', value: 'ALL' },
                    { label: 'Lengkap (≥80%)', value: 'ACTIVE' },
                    { label: 'Sebagian (50-79%)', value: 'PASSIVE' },
                    { label: 'Belum Lengkap (<50%)', value: 'DORMANT' },
                  ]}
                  placeholder="Semua Status"
                  searchPlaceholder="Cari Status..."
                  className="w-full"
                  triggerClassName="h-9 text-xs rounded-xl bg-slate-50/70 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                />
              </div>

              <div className="w-full sm:w-48">
                <SearchableSelect
                  value={selectedIssueFilter}
                  onValueChange={setSelectedIssueFilter}
                  options={[
                    { label: 'Semua Kendala', value: 'ALL' },
                    { label: 'Belum Ada Kartu RFID', value: 'NO_RFID' },
                    { label: 'Belum Ada WhatsApp', value: 'NO_WA' },
                  ]}
                  placeholder="Semua Kendala"
                  searchPlaceholder="Cari Kendala..."
                  className="w-full"
                  triggerClassName="h-9 text-xs rounded-xl bg-slate-50/70 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    ),
    [
      activeTab,
      filteredTeachers.length,
      filteredStudents.length,
      searchTerm,
      statusFilter,
      selectedIssueFilter,
      selectedCount,
      handleBulkNudge,
      handleExport,
      isExporting,
      handleRefresh,
      readOnly,
    ]
  );

  const contentNode = (
    <>
      <div className="space-y-3">
        <SectionCard fullWidth noPadding>
          {activeTab === 'GURU' && (
            <Suspense
              fallback={
                <div className="flex justify-center items-center py-16 w-full">
                  <div className="w-8 h-8 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
                </div>
              }
            >
              <TeacherComplianceList
                data={paginatedTeachers}
                loading={loadingGurus}
                totalItems={filteredTeachers.length}
                currentPage={teacherPage}
                itemsPerPage={teacherLimit}
                sortBy={teacherSortBy}
                sortOrder={teacherSortOrder}
                onSort={(col, dir) => {
                  setTeacherSortBy(col);
                  setTeacherSortOrder(dir);
                }}
                onPageChange={setTeacherPage}
                onLimitChange={(limit) => {
                  setTeacherLimit(limit);
                  setTeacherPage(1);
                }}
                onNudge={handleOpenNudgeTeacher}
                toolbarLeft={toolbarNode}
                selectedRowKeys={selectedTeacherIds}
                onSelectedRowKeysChange={setSelectedTeacherIds}
              />
            </Suspense>
          )}

          {activeTab === 'SISWA' && (
            <Suspense
              fallback={
                <div className="flex justify-center items-center py-16 w-full">
                  <div className="w-8 h-8 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
                </div>
              }
            >
              <StudentComplianceList
                data={paginatedStudents}
                loading={loadingSiswa}
                totalItems={filteredStudents.length}
                currentPage={studentPage}
                itemsPerPage={studentLimit}
                sortBy={studentSortBy}
                sortOrder={studentSortOrder}
                onSort={(col, dir) => {
                  setStudentSortBy(col);
                  setStudentSortOrder(dir);
                }}
                onPageChange={setStudentPage}
                onLimitChange={(limit) => {
                  setStudentLimit(limit);
                  setStudentPage(1);
                }}
                onNudge={handleOpenNudgeStudent}
                toolbarLeft={toolbarNode}
                selectedRowKeys={selectedStudentIds}
                onSelectedRowKeysChange={setSelectedStudentIds}
              />
            </Suspense>
          )}

          {activeTab === 'TREND' && (
            <div className="flex flex-col w-full">
              {toolbarNode}
              <div className="p-4 sm:p-6 border-t border-gray-100 dark:border-gray-800">
                <Suspense
                  fallback={
                    <div className="flex justify-center items-center py-16 w-full">
                      <div className="w-8 h-8 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
                    </div>
                  }
                >
                  <ComplianceTrendsView
                    stats={stats}
                    teachers={processedTeachers}
                    students={processedStudents}
                  />
                </Suspense>
              </div>
            </div>
          )}

          {activeTab === 'SOSIALISASI' && (
            <div className="flex flex-col w-full">
              <div className="p-4 border-b border-gray-100 dark:border-gray-800">
                <TabSwitcher
                  activeTab={activeTab}
                  onChange={(val) => setActiveTab(val as 'GURU' | 'SISWA' | 'TREND' | 'SOSIALISASI')}
                  tabs={[
                    { id: 'GURU', label: `Guru (${filteredTeachers.length})`, icon: Users },
                    { id: 'SISWA', label: `Siswa (${filteredStudents.length})`, icon: GraduationCap },
                    { id: 'TREND', label: 'Tren Adopsi', icon: TrendingUp },
                    { id: 'SOSIALISASI', label: 'Rapat Sekolah', icon: QrCode },
                  ]}
                />
              </div>
              <div className="p-4 sm:p-6">
                <Suspense
                  fallback={
                    <div className="flex justify-center items-center py-16 w-full">
                      <div className="w-8 h-8 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
                    </div>
                  }
                >
                  <RapatSosialisasiPanel />
                </Suspense>
              </div>
            </div>
          )}
        </SectionCard>
      </div>

      {isGroupBotOpen && !readOnly && (
        <Suspense fallback={null}>
          <ComplianceGroupBotModal onClose={() => setIsGroupBotOpen(false)} />
        </Suspense>
      )}

      {/* ── MODAL NUDGE WHATSAPP (LAZY LOADED) ── */}
      {nudgeModalTarget && (
        <Suspense fallback={null}>
          <ComplianceNudgeModal
            target={nudgeModalTarget}
            onClose={() => setNudgeModalTarget(null)}
          />
        </Suspense>
      )}
    </>
  );

  // JIKA TAMPIL DALAM TAB DASHBOARD ATAU MODAL (hideLayout = true)
  if (hideLayout) {
    return (
      <InfraErrorBoundary>
        <div className={cn('space-y-3 animate-in fade-in duration-200 w-full min-w-0', isModal ? 'p-3 sm:p-4' : 'pb-8')}>
          {/* Compact Header View Controller */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl text-indigo-600 dark:text-indigo-400 shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                    Pusat Evaluasi Kepatuhan &amp; Kelengkapan Data
                  </h2>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
                    Kepatuhan Sistem
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate">
                  Monitoring kelengkapan RFID presensi, kontak WhatsApp, akun portal mandiri, serta tindak lanjut instan.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              {isModal && onClose && (
                <Button variant="ghost" size="sm" onClick={onClose}>
                  <X className="w-4 h-4 mr-1" />
                  Tutup
                </Button>
              )}
            </div>
          </div>

          {/* High-Density 1-Card Flat Bento Strip (Klikable ke Filter) */}
          <ComplianceStatsCards
            stats={stats}
            activeTab={activeTab}
            activeIssue={selectedIssueFilter}
            onSelectMetric={({ tab, issue, status }) => {
              setActiveTab(tab);
              if (issue !== undefined) setSelectedIssueFilter(issue);
              if (status !== undefined) setStatusFilter(status);
              setTeacherPage(1);
              setStudentPage(1);
            }}
          />

          {/* Main Body */}
          {contentNode}
        </div>
      </InfraErrorBoundary>
    );
  }

  // STANDALONE ROUTE MODE (hideLayout = false)
  return (
    <InfraErrorBoundary>
      <AcademicPageLayout
        title="Pusat Evaluasi Kepatuhan & Kelengkapan Data"
        description="Direktori & pemantauan kelengkapan RFID presensi, nomor kontak WhatsApp, dan akun portal mandiri."
        breadcrumbs={breadcrumbs}
        stats={statCards}
        isLoadingStats={loadingGurus || loadingSiswa}
        hardeningModuleKey="platformcompliancefollowuppage"
        instruction={{
          title: 'Pusat Evaluasi Kepatuhan & Kelengkapan Data',
          description:
            'Alat kendali IT & Pimpinan untuk memantau kelengkapan RFID, kontak WhatsApp, aktivasi akun, dan melakukan follow-up instan.',
          items: [
            { text: 'Pantau kelengkapan registrasi Kartu RFID tap presensi, nomor kontak WhatsApp, dan akun login.' },
            { text: 'Gunakan tombol [Nudge WA] untuk mengirimkan pesan pengingat langsung ke WhatsApp target.' },
            { text: 'Tersedia pilihan kirim via Server WA Bot atau langsung membuka WhatsApp di perangkat Anda.' },
          ],
        }}
      >
        {contentNode}
      </AcademicPageLayout>
    </InfraErrorBoundary>
  );
});

PlatformComplianceView.displayName = 'PlatformComplianceView';

export default PlatformComplianceView;
