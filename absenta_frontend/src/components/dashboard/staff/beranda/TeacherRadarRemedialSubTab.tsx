import React, { useState, useMemo, useDeferredValue, useEffect, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  Radio, 
  AlertCircle, 
  CheckCircle2, 
  Clock, 
  Search, 
  ArrowRight, 
  Users, 
  Award,
  X,
  Check,
  Copy,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  BookOpen,
  GraduationCap,
  Layers,
  List,
  FileSpreadsheet,
  Printer
} from 'lucide-react';
import { toast } from 'sonner';
import { raporApi } from '@/api/rapor.api';
import { HubCard, HubBentoGrid, type HubBentoCell } from '@/components/ui/hub';
import { RemedialQuickModal, RadarRemedialItem } from './RemedialQuickModal';
import { TeacherMicroAnalyticsPanel } from './TeacherMicroAnalyticsPanel';
import { useAcademicFilter } from '@/components/common/academic-filter';

const RadarRemedialPrintModal = React.lazy(() =>
  import('./RadarRemedialPrintModal').then((m) => ({ default: m.RadarRemedialPrintModal }))
);

export interface RadarKbmTask {
  kelas_id: string;
  nama_kelas: string;
  mapel_id?: string;
  nama_mapel?: string;
  guru_id?: string;
  nama_guru?: string;
}

export interface RadarStatusCounts {
  total: number;
  needs_remedial: number;
  unassessed: number;
  completed: number;
}

export interface RadarMapelGroup {
  key: string;
  kelas_id: string;
  nama_kelas: string;
  mapel_id: string;
  nama_mapel: string;
  nama_guru?: string;
  kkm: number;
  items: RadarRemedialItem[];
  counts: RadarStatusCounts;
  totalRawInMapel: number;
}

export interface RadarKelasGroup {
  kelas_id: string;
  nama_kelas: string;
  mapelGroups: RadarMapelGroup[];
  counts: RadarStatusCounts;
}

const STATUS_PRIORITY: Record<RadarRemedialItem['status'], number> = {
  needs_remedial: 0,
  unassessed: 1,
  completed: 2,
};

function createEmptyCounts(): RadarStatusCounts {
  return { total: 0, needs_remedial: 0, unassessed: 0, completed: 0 };
}

function incrementStatusCounts(counts: RadarStatusCounts, status: RadarRemedialItem['status']) {
  counts.total += 1;
  counts[status] += 1;
}

export interface UniversalRadarRemedialProps {
  guruId?: string;
  kelasId?: string;
  kelasNama?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  roleMode?: 'guru' | 'walas';
  className?: string;
}

export const TeacherRadarRemedialSubTab: React.FC<UniversalRadarRemedialProps> = React.memo(({
  guruId,
  kelasId,
  kelasNama,
  tahunPelajaranId: propTpId,
  semesterId: propSemId,
  roleMode = 'guru',
  className,
}) => {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [selectedKelasFilter, setSelectedKelasFilter] = useState<string>('all');
  const [selectedMapelFilter, setSelectedMapelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs_remedial' | 'unassessed' | 'completed'>('needs_remedial');
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>(() => (roleMode === 'walas' ? 'grouped' : 'flat'));
  const [expandedMapelKeys, setExpandedMapelKeys] = useState<Set<string>>(() => new Set());
  const [collapsedKelasIds, setCollapsedKelasIds] = useState<Set<string>>(() => new Set());
  const [activeModalItem, setActiveModalItem] = useState<RadarRemedialItem | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [printModalTarget, setPrintModalTarget] = useState<{
    kelasGroups: RadarKelasGroup[];
    scopeLabel: string;
    title: string;
  } | null>(null);

  // Pagination State (High Density & 60 FPS Multi-Device Performance)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Selalu pastikan default filter terkunci di "Perlu Remedial" dan mode tampilan sesuai peran saat konteks rombel/role berubah
  useEffect(() => {
    setStatusFilter('needs_remedial');
    setViewMode(roleMode === 'walas' ? 'grouped' : 'flat');
    setSelectedMapelFilter('all');
  }, [kelasId, roleMode]);

  useEffect(() => {
    setSelectedMapelFilter('all');
  }, [selectedKelasFilter]);

  // Reset page ke 1 setiap kali kriteria filter berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedKelasFilter, selectedMapelFilter, statusFilter, deferredSearch]);

  const { activeTpYear, activeSemester } = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });

  const effectiveTpId = propTpId || activeTpYear?.id;
  const effectiveSemId = propSemId || activeSemester?.id;

  const { data: radarRes, isLoading, refetch } = useQuery({
    queryKey: ['rapor-radar-remedial', guruId, kelasId, roleMode, effectiveTpId, effectiveSemId],
    queryFn: () => raporApi.getRadarRemedial({
      guru_id: roleMode === 'walas' ? undefined : guruId,
      kelas_id: kelasId || undefined,
      role_mode: roleMode,
      tahun_pelajaran_id: effectiveTpId,
      semester_id: effectiveSemId,
      kkm: 70,
    }).catch(() => ({ success: true, data: null })),
    staleTime: 30 * 1000,
  });

  const radarData = radarRes?.data || radarRes || {};
  const stats = radarData?.stats || {
    total_siswa_diampu: 0,
    total_perlu_remedial: 0,
    total_belum_dinilai: 0,
    total_tuntas: 0,
    kkm_threshold: 70,
  };

  const tasks: RadarKbmTask[] = radarData?.tasks || [];
  const rawItems: RadarRemedialItem[] = radarData?.items || [];

  // Opsi Kelas untuk Filter Rombel
  const classOptions = useMemo(() => {
    const map = new Map<string, string>();
    tasks.forEach((t) => {
      if (t.kelas_id && t.nama_kelas) {
        map.set(t.kelas_id, t.nama_kelas);
      }
    });
    return Array.from(map.entries())
      .map(([id, nama]) => ({ id, nama }))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id', { numeric: true }));
  }, [tasks]);

  // Opsi Mata Pelajaran untuk Filter Mapel (terscoping oleh kelas yang dipilih)
  const mapelOptions = useMemo(() => {
    const map = new Map<string, string>();
    const source = tasks.length > 0 ? tasks : rawItems;
    source.forEach((item) => {
      if (selectedKelasFilter !== 'all' && item.kelas_id !== selectedKelasFilter) return;
      if (item.mapel_id && item.nama_mapel) {
        map.set(item.mapel_id, item.nama_mapel);
      }
    });
    return Array.from(map.entries())
      .map(([id, nama]) => ({ id, nama }))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [tasks, rawItems, selectedKelasFilter]);

  // Filter Items (Menggunakan deferredSearch untuk isolasi komputasi dari main-thread)
  const filteredItems = useMemo(() => {
    let result = rawItems;

    // Filter Kelas
    if (selectedKelasFilter !== 'all') {
      result = result.filter((item) => item.kelas_id === selectedKelasFilter);
    }

    // Filter Mapel
    if (selectedMapelFilter !== 'all') {
      result = result.filter((item) => item.mapel_id === selectedMapelFilter);
    }

    // Filter Status
    if (statusFilter !== 'all') {
      result = result.filter((item) => item.status === statusFilter);
    }

    // Filter Search
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter((item) =>
        item.nama_siswa?.toLowerCase().includes(q) ||
        item.nis?.toLowerCase().includes(q) ||
        item.nama_kelas?.toLowerCase().includes(q) ||
        item.nama_mapel?.toLowerCase().includes(q) ||
        item.nama_guru?.toLowerCase().includes(q)
      );
    }

    return result;
  }, [rawItems, selectedKelasFilter, selectedMapelFilter, statusFilter, deferredSearch]);

  // Precompute total siswa mentah per (kelas_id, mapel_id) untuk konteks proporsi pada header mapel
  const rawCountByKelasMapel = useMemo(() => {
    const map = new Map<string, number>();
    rawItems.forEach((item) => {
      const key = `${item.kelas_id}::${item.mapel_id}`;
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [rawItems]);

  // Hierarchical Grouping: Level 1 Kelas -> Level 2 Mapel -> Level 3 Siswa
  const groupedByKelasMapel = useMemo<RadarKelasGroup[]>(() => {
    const kelasMap = new Map<string, { kelas_id: string; nama_kelas: string; mapelMap: Map<string, RadarMapelGroup>; counts: RadarStatusCounts }>();

    filteredItems.forEach((item) => {
      const kelasIdKey = item.kelas_id || 'unknown-kelas';
      const kelasLabel = item.nama_kelas || 'Kelas';
      let kelasEntry = kelasMap.get(kelasIdKey);
      if (!kelasEntry) {
        kelasEntry = {
          kelas_id: kelasIdKey,
          nama_kelas: kelasLabel,
          mapelMap: new Map<string, RadarMapelGroup>(),
          counts: createEmptyCounts(),
        };
        kelasMap.set(kelasIdKey, kelasEntry);
      }
      incrementStatusCounts(kelasEntry.counts, item.status);

      const mapelIdKey = item.mapel_id || 'unknown-mapel';
      const mapelKey = `${kelasIdKey}::${mapelIdKey}`;
      let mapelEntry = kelasEntry.mapelMap.get(mapelKey);
      if (!mapelEntry) {
        mapelEntry = {
          key: mapelKey,
          kelas_id: kelasIdKey,
          nama_kelas: kelasLabel,
          mapel_id: mapelIdKey,
          nama_mapel: item.nama_mapel || 'Mata Pelajaran',
          nama_guru: item.nama_guru,
          kkm: item.kkm || stats.kkm_threshold || 70,
          items: [],
          counts: createEmptyCounts(),
          totalRawInMapel: rawCountByKelasMapel.get(mapelKey) || 0,
        };
        kelasEntry.mapelMap.set(mapelKey, mapelEntry);
      } else if (!mapelEntry.nama_guru && item.nama_guru) {
        mapelEntry.nama_guru = item.nama_guru;
      }

      mapelEntry.items.push(item);
      incrementStatusCounts(mapelEntry.counts, item.status);
    });

    const priorityField = statusFilter === 'unassessed' ? 'unassessed' : 'needs_remedial';

    return Array.from(kelasMap.values())
      .sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true }))
      .map((kelasEntry) => {
        const mapelGroups = Array.from(kelasEntry.mapelMap.values())
          .map((group) => ({
            ...group,
            items: [...group.items].sort((a, b) => {
              const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
              if (statusDiff !== 0) return statusDiff;
              const scoreA = a.nilai_saat_ini ?? -1;
              const scoreB = b.nilai_saat_ini ?? -1;
              if (scoreA !== scoreB) return scoreA - scoreB;
              return (a.nama_siswa || '').localeCompare(b.nama_siswa || '', 'id');
            }),
          }))
          .sort((a, b) => {
            const countDiff = b.counts[priorityField] - a.counts[priorityField];
            if (countDiff !== 0) return countDiff;
            return a.nama_mapel.localeCompare(b.nama_mapel, 'id');
          });

        return {
          kelas_id: kelasEntry.kelas_id,
          nama_kelas: kelasEntry.nama_kelas,
          mapelGroups,
          counts: kelasEntry.counts,
        };
      });
  }, [filteredItems, rawCountByKelasMapel, stats.kkm_threshold, statusFilter]);

  const allMapelGroupKeys = useMemo(
    () => groupedByKelasMapel.flatMap((k) => k.mapelGroups.map((m) => m.key)),
    [groupedByKelasMapel]
  );

  // Auto-expand grup mapel saat filter/pencarian berubah agar ringkas tapi informatif
  useEffect(() => {
    setCollapsedKelasIds(new Set());
    if (allMapelGroupKeys.length === 0) {
      setExpandedMapelKeys(new Set());
      return;
    }
    const shouldExpandAll =
      allMapelGroupKeys.length <= 3 ||
      deferredSearch.trim().length > 0 ||
      selectedMapelFilter !== 'all';

    setExpandedMapelKeys(
      new Set(shouldExpandAll ? allMapelGroupKeys : allMapelGroupKeys.slice(0, 2))
    );
  }, [allMapelGroupKeys, kelasId, statusFilter, selectedKelasFilter, selectedMapelFilter, deferredSearch]);

  const toggleMapelGroup = useCallback((key: string) => {
    setExpandedMapelKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleKelasGroup = useCallback((kelasIdKey: string) => {
    setCollapsedKelasIds((prev) => {
      const next = new Set(prev);
      if (next.has(kelasIdKey)) next.delete(kelasIdKey);
      else next.add(kelasIdKey);
      return next;
    });
  }, []);

  const expandAllMapels = useCallback(() => {
    setCollapsedKelasIds(new Set());
    setExpandedMapelKeys(new Set(allMapelGroupKeys));
  }, [allMapelGroupKeys]);

  const collapseAllMapels = useCallback(() => {
    setExpandedMapelKeys(new Set());
  }, []);

  const totalPages = Math.ceil(filteredItems.length / pageSize) || 1;
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, currentPage, pageSize]);

  const kkm = stats.kkm_threshold || 70;
  const isWalas = roleMode === 'walas';
  const headerTitle = isWalas ? 'Radar Ketuntasan Nilai Rombel' : 'Radar Remedial & Penuntasan Nilai';
  const headerBadge = isWalas ? 'Pantauan Walas' : 'Deteksi Dini';
  const headerDesc = isWalas
    ? `Pantau ketuntasan seluruh mata pelajaran siswa ${kelasNama || 'Kelas Binaan'} yang dikelompokkan per kelas dan mapel untuk kesiapan rapor.`
    : 'Pantau dan tuntaskan siswa yang butuh perbaikan nilai pada semester berjalan agar tidak menjadi beban kelulusan.';

  const cardTitle = useMemo(() => {
    switch (statusFilter) {
      case 'needs_remedial':
        return 'Siswa Harus Remedial';
      case 'unassessed':
        return 'Asesmen Belum Dinilai';
      case 'completed':
        return 'Siswa Tuntas KKM';
      default:
        return 'Rekap Ketuntasan Belajar';
    }
  }, [statusFilter]);

  const cardBadge = useMemo(() => {
    if (viewMode === 'grouped' && allMapelGroupKeys.length > 0) {
      if (groupedByKelasMapel.length > 1) {
        return `${groupedByKelasMapel.length} Kelas • ${allMapelGroupKeys.length} Mapel`;
      }
      return `${filteredItems.length} Data • ${allMapelGroupKeys.length} Mapel`;
    }
    return `${filteredItems.length} Siswa`;
  }, [viewMode, allMapelGroupKeys.length, groupedByKelasMapel.length, filteredItems.length]);

  const activePeriodLabel = `${activeSemester?.nama_semester || 'Semester Ganjil'} ${activeTpYear?.nama || activeTpYear?.tahun || ''}`.trim();

  const handleCopyRekap = () => {
    const remedialList = rawItems.filter((item) => {
      if (item.status !== 'needs_remedial') return false;
      if (selectedKelasFilter !== 'all' && item.kelas_id !== selectedKelasFilter) return false;
      if (selectedMapelFilter !== 'all' && item.mapel_id !== selectedMapelFilter) return false;
      return true;
    });
    if (remedialList.length === 0) {
      toast.info('Tidak ada siswa yang berstatus perlu remedial pada cakupan ini.');
      return;
    }

    let text = `*📋 RADAR KETUNTASAN & REMEDIAL SISWA*\n`;
    text += `*Periode:* ${activePeriodLabel}\n`;
    if (kelasNama && selectedKelasFilter === 'all') text += `*Kelas:* ${kelasNama}\n`;
    text += `--------------------------------------\n`;

    // Kelompokkan per Kelas -> Mapel agar rapi saat dibagikan via WhatsApp
    const byKelas = new Map<string, Map<string, { nama_mapel: string; nama_guru?: string; items: RadarRemedialItem[] }>>();
    remedialList.forEach((r) => {
      const kName = r.nama_kelas || 'Kelas';
      if (!byKelas.has(kName)) byKelas.set(kName, new Map());
      const mapelMap = byKelas.get(kName)!;
      const mKey = r.mapel_id || r.nama_mapel;
      if (!mapelMap.has(mKey)) {
        mapelMap.set(mKey, { nama_mapel: r.nama_mapel, nama_guru: r.nama_guru, items: [] });
      }
      mapelMap.get(mKey)!.items.push(r);
    });

    Array.from(byKelas.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'id', { numeric: true }))
      .forEach(([kName, mapelMap]) => {
        text += `\n*🏫 ${kName}*\n`;
        Array.from(mapelMap.values())
          .sort((a, b) => a.nama_mapel.localeCompare(b.nama_mapel, 'id'))
          .forEach((mGroup) => {
            text += `📘 *${mGroup.nama_mapel}*${mGroup.nama_guru ? ` (${mGroup.nama_guru})` : ''}\n`;
            mGroup.items
              .sort((a, b) => (a.nama_siswa || '').localeCompare(b.nama_siswa || '', 'id'))
              .forEach((r, idx) => {
                text += `   ${idx + 1}. ${r.nama_siswa} (NIS: ${r.nis || '-'}) — Nilai: *${r.nilai_saat_ini ?? '-'}* / KKM ${r.kkm}\n`;
              });
          });
      });

    text += `\n--------------------------------------\n`;
    text += `_Mohon siswa yang bersangkutan segera menghubungi guru pengajar untuk jadwal remedial._`;

    navigator.clipboard.writeText(text);
    toast.success(`${remedialList.length} data remedial berhasil disalin (dikelompokkan per kelas & mapel)!`);
  };

  const handleCopyMapelGroup = (group: RadarMapelGroup) => {
    if (group.items.length === 0) return;
    let text = `*📋 RADAR KETUNTASAN — ${group.nama_mapel.toUpperCase()}*\n`;
    text += `*Kelas:* ${group.nama_kelas}\n`;
    if (group.nama_guru) text += `*Pengajar:* ${group.nama_guru}\n`;
    text += `*Periode:* ${activePeriodLabel} • *KKM:* ${group.kkm}\n`;
    text += `--------------------------------------\n`;
    group.items.forEach((r, idx) => {
      const statusText =
        r.status === 'needs_remedial'
          ? `Remedial (${r.nilai_saat_ini ?? '-'})`
          : r.status === 'unassessed'
          ? 'Nilai Kosong'
          : `Tuntas (${r.nilai_saat_ini ?? '-'})`;
      text += `${idx + 1}. *${r.nama_siswa}* (NIS: ${r.nis || '-'}) — ${statusText}\n`;
    });
    text += `--------------------------------------`;

    navigator.clipboard.writeText(text);
    toast.success(`Daftar ${group.items.length} siswa mapel ${group.nama_mapel} (${group.nama_kelas}) disalin!`);
  };

  const statusFilterLabel = useMemo(() => {
    switch (statusFilter) {
      case 'needs_remedial':
        return 'Harus Remedial';
      case 'unassessed':
        return 'Belum Ada Nilai';
      case 'completed':
        return 'Tuntas KKM';
      default:
        return 'Semua Status';
    }
  }, [statusFilter]);

  const resolvedScopeLabel = useMemo(() => {
    if (selectedKelasFilter !== 'all') {
      const kName = classOptions.find((k) => k.id === selectedKelasFilter)?.nama || kelasNama || 'Kelas';
      if (selectedMapelFilter !== 'all') {
        const mName = mapelOptions.find((m) => m.id === selectedMapelFilter)?.nama || 'Mapel';
        return `${kName} - ${mName}`;
      }
      return kName;
    }
    if (selectedMapelFilter !== 'all') {
      const mName = mapelOptions.find((m) => m.id === selectedMapelFilter)?.nama || 'Mapel';
      return kelasNama ? `${kelasNama} - ${mName}` : mName;
    }
    if (kelasNama) return kelasNama;
    if (groupedByKelasMapel.length === 1) return groupedByKelasMapel[0].nama_kelas;
    return `Semua Kelas (${groupedByKelasMapel.length})`;
  }, [selectedKelasFilter, selectedMapelFilter, classOptions, mapelOptions, kelasNama, groupedByKelasMapel]);

  const buildSingleMapelKelasGroups = useCallback((group: RadarMapelGroup): RadarKelasGroup[] => {
    return [
      {
        kelas_id: group.kelas_id,
        nama_kelas: group.nama_kelas,
        mapelGroups: [group],
        counts: group.counts,
      },
    ];
  }, []);

  const handleExportExcel = async (customGroups?: RadarKelasGroup[], customScopeLabel?: string) => {
    const groups = customGroups || groupedByKelasMapel;
    const totalCount = groups.reduce((sum, g) => sum + g.counts.total, 0);
    if (totalCount === 0) {
      toast.info('Tidak ada data siswa untuk diekspor ke Excel.');
      return;
    }

    try {
      setIsExportingExcel(true);
      const { exportRadarRemedialExcel } = await import('@/utils/export/exportRadarRemedialExcel');
      await exportRadarRemedialExcel({
        kelasGroups: groups,
        title: cardTitle,
        periodLabel: activePeriodLabel,
        scopeLabel: customScopeLabel || resolvedScopeLabel,
        kkm,
        statusFilterLabel,
      });
      toast.success(`Berhasil mengekspor ${totalCount} data siswa ke Excel (.xlsx).`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengekspor data ke Excel.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleOpenPrintPdf = (customGroups?: RadarKelasGroup[], customScopeLabel?: string) => {
    const groups = customGroups || groupedByKelasMapel;
    const totalCount = groups.reduce((sum, g) => sum + g.counts.total, 0);
    if (totalCount === 0) {
      toast.info('Tidak ada data siswa untuk dicetak / diekspor ke PDF.');
      return;
    }

    setPrintModalTarget({
      kelasGroups: groups,
      scopeLabel: customScopeLabel || resolvedScopeLabel,
      title: cardTitle,
    });
  };

  // ─── Bento Grid 4 Sel Garis Rambut (Standar Shopee-Grade UI) ───
  const bentoCells: HubBentoCell[] = useMemo(() => [
    {
      id: 'all',
      title: 'Total Terdeteksi',
      value: `${rawItems.length} Siswa`,
      icon: Users,
      iconColorClass: statusFilter === 'all'
        ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 ring-1 ring-indigo-500/40'
        : 'text-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40',
      badge: statusFilter === 'all' ? (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
          <Check size={9} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'all',
      onClick: () => setStatusFilter('all'),
    },
    {
      id: 'needs_remedial',
      title: 'Harus Remedial',
      value: `${stats.total_perlu_remedial} Siswa`,
      icon: AlertCircle,
      iconColorClass: statusFilter === 'needs_remedial'
        ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 ring-1 ring-rose-500/40'
        : 'text-rose-600 bg-rose-50/70 dark:bg-rose-950/40',
      badge: statusFilter === 'needs_remedial' ? (
        <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded-full text-[8.5px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300 shrink-0">
          <Check size={8} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'needs_remedial',
      onClick: () => setStatusFilter((prev) => (prev === 'needs_remedial' ? 'all' : 'needs_remedial')),
    },
    {
      id: 'unassessed',
      title: 'Asesmen Kosong',
      value: `${stats.total_belum_dinilai} Belum Nilai`,
      icon: Clock,
      iconColorClass: statusFilter === 'unassessed'
        ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 ring-1 ring-amber-500/40'
        : 'text-amber-600 bg-amber-50/70 dark:bg-amber-950/40',
      badge: statusFilter === 'unassessed' ? (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
          <Check size={9} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'unassessed',
      onClick: () => setStatusFilter((prev) => (prev === 'unassessed' ? 'all' : 'unassessed')),
    },
    {
      id: 'completed',
      title: 'Tuntas Remedial',
      value: `${stats.total_tuntas} Tuntas`,
      icon: CheckCircle2,
      iconColorClass: statusFilter === 'completed'
        ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-500/40'
        : 'text-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40',
      badge: statusFilter === 'completed' ? (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
          <Check size={9} /> Aktif
        </span>
      ) : undefined,
      isActive: statusFilter === 'completed',
      onClick: () => setStatusFilter((prev) => (prev === 'completed' ? 'all' : 'completed')),
    },
  ], [rawItems.length, stats.total_perlu_remedial, stats.total_belum_dinilai, stats.total_tuntas, statusFilter]);

  return (
    <div className={`space-y-4 ${className || ''}`}>
      {/* ─── Header Banner Radar Remedial (Desktop only, di mobile hemat ruang) ─── */}
      <div className="hidden sm:flex p-4 rounded-2xl bg-gradient-to-r from-rose-500/10 via-amber-500/5 to-purple-500/10 border border-rose-200/80 dark:border-rose-900/50 flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-md">
            <Radio size={20} className="animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base">
                {headerTitle}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 uppercase tracking-wide">
                {headerBadge}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {headerDesc}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {activePeriodLabel}
          </span>
        </div>
      </div>

      {/* ─── Bento Grid 4 Sel Garis Rambut (Standar Shopee UI) ─── */}
      <HubCard noPadding>
        <HubBentoGrid cells={bentoCells} columns={4} />
      </HubCard>

      {/* ─── Analitik Mikro Guru Pengampu: Korelasi Kehadiran vs Nilai & Perbandingan Kelas ─── */}
      {!isWalas && (
        <TeacherMicroAnalyticsPanel
          guruId={guruId}
          tahunPelajaranId={effectiveTpId}
          semesterId={effectiveSemId}
          selectedKelasId={selectedKelasFilter}
          kkm={kkm}
        />
      )}

      {/* ─── Kontainer Utama: Daftar Siswa Radar Remedial ─── */}
      <HubCard noPadding>
        <div className="px-3.5 py-2.5 border-b border-slate-100/90 dark:border-slate-800/60 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h3 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 tracking-tight truncate">
              {cardTitle}
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                statusFilter === 'needs_remedial'
                  ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                  : statusFilter === 'unassessed'
                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                  : statusFilter === 'completed'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800'
              }`}
            >
              {cardBadge}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto">
            {/* Toggle Mode Tampilan: Grup (Kelas -> Mapel) vs Tabel Datar */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  viewMode === 'grouped'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
                title="Kelompokkan per Kelas &amp; Mata Pelajaran"
              >
                <Layers size={12} />
                <span>Grup</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  viewMode === 'flat'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
                title="Tampilan Tabel Datar"
              >
                <List size={12} />
                <span>Tabel</span>
              </button>
            </div>

            {/* Tombol Ekspor Excel (.xlsx) */}
            <button
              type="button"
              disabled={isExportingExcel || filteredItems.length === 0}
              onClick={() => handleExportExcel()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 dark:text-emerald-300 font-semibold transition-all cursor-pointer shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed"
              title="Ekspor daftar ke Excel (.xlsx)"
            >
              <FileSpreadsheet size={13} />
              <span>{isExportingExcel ? 'Mengekspor...' : 'Excel'}</span>
            </button>

            {/* Tombol Pratinjau Cetak & Unduh PDF Resmi */}
            <button
              type="button"
              disabled={filteredItems.length === 0}
              onClick={() => handleOpenPrintPdf()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 dark:text-rose-300 font-semibold transition-all cursor-pointer shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed"
              title="Cetak atau Unduh PDF Resmi"
            >
              <Printer size={13} />
              <span>PDF</span>
            </button>

            {/* Tombol Salin Rekap WhatsApp */}
            <button
              type="button"
              onClick={handleCopyRekap}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 hover:bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:hover:bg-purple-900/60 dark:text-purple-300 font-semibold transition-all cursor-pointer shadow-2xs"
              title="Salin rekap siswa remedial untuk WhatsApp"
            >
              <Copy size={13} />
              <span>Salin Rekap</span>
            </button>

            {/* Filter Rombel Dropdown */}
            {classOptions.length > 1 && (
              <select
                value={selectedKelasFilter}
                onChange={(e) => setSelectedKelasFilter(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold focus:outline-none focus:ring-1 focus:ring-purple-500"
              >
                <option value="all">Semua Kelas ({classOptions.length})</option>
                {classOptions.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama}
                  </option>
                ))}
              </select>
            )}

            {/* Filter Mapel Dropdown */}
            {mapelOptions.length > 1 && (
              <select
                value={selectedMapelFilter}
                onChange={(e) => setSelectedMapelFilter(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold focus:outline-none focus:ring-1 focus:ring-purple-500 max-w-[180px]"
              >
                <option value="all">Semua Mapel ({mapelOptions.length})</option>
                {mapelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nama}
                  </option>
                ))}
              </select>
            )}

            {/* Input Pencarian Siswa / Mapel */}
            <div className="relative w-44 sm:w-56">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari siswa / mapel..."
                className="w-full pl-8 pr-7 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="p-2.5 sm:p-3">
        {isLoading ? (
          <div className="py-12 flex justify-center items-center text-slate-400 text-xs">
            Memindai status kelulusan &amp; remedial siswa...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 text-center text-xs space-y-2">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
              statusFilter === 'needs_remedial' 
                ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
            }`}>
              <Award size={24} />
            </div>
            <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm">
              {statusFilter === 'needs_remedial'
                ? 'Luar Biasa! Tidak Ada Siswa Bermasalah'
                : statusFilter === 'completed'
                ? 'Belum Ada Data Siswa Tuntas'
                : statusFilter === 'unassessed'
                ? 'Semua Siswa Telah Memiliki Nilai'
                : 'Tidak Ada Data Siswa'}
            </h4>
            <p className="text-slate-400 max-w-md mx-auto text-[11px]">
              {statusFilter === 'needs_remedial'
                ? `Seluruh siswa pada kelas yang diampu telah tuntas dan tidak ada nilai di bawah batas KKM (${kkm}).`
                : statusFilter === 'completed'
                ? `Belum ada siswa yang nilainya telah mencapai batas ketuntasan KKM (${kkm}).`
                : statusFilter === 'unassessed'
                ? 'Seluruh siswa telah memiliki asesmen dan tidak ada nilai yang kosong.'
                : 'Silakan ubah kata kunci pencarian atau filter rombel.'}
            </p>
          </div>
        ) : viewMode === 'grouped' ? (
          <div className="space-y-3">
            {/* Bar Ringkasan & Kontrol Accordion */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Menampilkan <span className="font-bold text-slate-800 dark:text-slate-200">{groupedByKelasMapel.length} kelas</span>,{' '}
                <span className="font-bold text-slate-800 dark:text-slate-200">{allMapelGroupKeys.length} mata pelajaran</span> ({filteredItems.length} catatan siswa)
              </p>
              {allMapelGroupKeys.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={expandAllMapels}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                  >
                    Buka Semua
                  </button>
                  <button
                    type="button"
                    onClick={collapseAllMapels}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                  >
                    Tutup Semua
                  </button>
                </div>
              )}
            </div>

            {groupedByKelasMapel.map((kelasGroup) => {
              const isKelasCollapsed = collapsedKelasIds.has(kelasGroup.kelas_id);

              return (
                <div
                  key={kelasGroup.kelas_id}
                  className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 overflow-hidden"
                >
                  {/* Header Level 1: Kelas */}
                  <button
                    type="button"
                    onClick={() => toggleKelasGroup(kelasGroup.kelas_id)}
                    className="w-full px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 bg-white/80 dark:bg-slate-900/80 border-b border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center shrink-0">
                        <GraduationCap size={16} />
                      </div>
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {kelasGroup.nama_kelas}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                          {kelasGroup.mapelGroups.length} Mapel
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {kelasGroup.counts.needs_remedial > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60">
                          {kelasGroup.counts.needs_remedial} Remedial
                        </span>
                      )}
                      {kelasGroup.counts.unassessed > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                          {kelasGroup.counts.unassessed} Kosong
                        </span>
                      )}
                      {kelasGroup.counts.completed > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                          {kelasGroup.counts.completed} Tuntas
                        </span>
                      )}
                      <ChevronDown
                        size={16}
                        className={`text-slate-400 transition-transform duration-200 ml-1 ${isKelasCollapsed ? '-rotate-90' : ''}`}
                      />
                    </div>
                  </button>

                  {/* Level 2: Daftar Mata Pelajaran di dalam Kelas */}
                  {!isKelasCollapsed && (
                    <div className="p-2.5 sm:p-3 space-y-2.5">
                      {kelasGroup.mapelGroups.map((mapelGroup) => {
                        const isMapelExpanded = expandedMapelKeys.has(mapelGroup.key);

                        return (
                          <div
                            key={mapelGroup.key}
                            className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs"
                          >
                            {/* Mapel Header Row */}
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => toggleMapelGroup(mapelGroup.key)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  toggleMapelGroup(mapelGroup.key);
                                }
                              }}
                              className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <ChevronDown
                                  size={15}
                                  className={`text-slate-400 shrink-0 transition-transform duration-200 ${isMapelExpanded ? '' : '-rotate-90'}`}
                                />
                                <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/60 dark:border-purple-800/60 flex items-center justify-center shrink-0">
                                  <BookOpen size={14} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <h4 className="font-bold text-xs sm:text-[13px] text-slate-900 dark:text-white truncate">
                                      {mapelGroup.nama_mapel}
                                    </h4>
                                  </div>
                                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                                    Pengajar: {mapelGroup.nama_guru || 'Guru Pengajar'} &bull; KKM {mapelGroup.kkm}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                {mapelGroup.counts.needs_remedial > 0 && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60">
                                    {mapelGroup.counts.needs_remedial} Remedial
                                  </span>
                                )}
                                {mapelGroup.counts.unassessed > 0 && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                                    {mapelGroup.counts.unassessed} Kosong
                                  </span>
                                )}
                                {mapelGroup.counts.completed > 0 && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                                    {mapelGroup.counts.completed} Tuntas
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {mapelGroup.counts.total}/{mapelGroup.totalRawInMapel || mapelGroup.counts.total} Siswa
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleExportExcel(
                                      buildSingleMapelKelasGroups(mapelGroup),
                                      `${mapelGroup.nama_kelas}_${mapelGroup.nama_mapel}`,
                                    );
                                  }}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-300 hover:border-emerald-300 transition-colors cursor-pointer"
                                  title="Ekspor Excel mapel ini"
                                  aria-label={`Ekspor Excel ${mapelGroup.nama_mapel}`}
                                >
                                  <FileSpreadsheet size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenPrintPdf(
                                      buildSingleMapelKelasGroups(mapelGroup),
                                      `${mapelGroup.nama_kelas} - ${mapelGroup.nama_mapel}`,
                                    );
                                  }}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 hover:border-rose-300 transition-colors cursor-pointer"
                                  title="Cetak / Unduh PDF mapel ini"
                                  aria-label={`Cetak PDF ${mapelGroup.nama_mapel}`}
                                >
                                  <Printer size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCopyMapelGroup(mapelGroup);
                                  }}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-purple-600 dark:text-slate-400 dark:hover:text-purple-300 hover:border-purple-300 transition-colors cursor-pointer"
                                  title="Salin daftar siswa mapel ini"
                                  aria-label={`Salin daftar siswa ${mapelGroup.nama_mapel}`}
                                >
                                  <Copy size={12} />
                                </button>
                              </div>
                            </div>

                            {/* Level 3: Daftar Siswa di dalam Mapel */}
                            {isMapelExpanded && (
                              <div className="border-t border-slate-100 dark:border-slate-800">
                                {/* Mobile View inside Mapel Card */}
                                <div className="block sm:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                                  {mapelGroup.items.map((item, idx) => {
                                    const isRemedial = item.status === 'needs_remedial';
                                    const isUnassessed = item.status === 'unassessed';
                                    const isCompleted = item.status === 'completed';

                                    return (
                                      <div key={`grp-mob-${item.id}-${idx}`} className="p-3 space-y-2 bg-white dark:bg-slate-900">
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0 flex-1">
                                            <p className="font-bold text-slate-900 dark:text-white text-xs leading-tight">
                                              {idx + 1}. {item.nama_siswa}
                                            </p>
                                            <p className="text-[10px] text-slate-400 mt-0.5">
                                              NIS: {item.nis || '-'}
                                            </p>
                                          </div>

                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <span
                                              className={`px-1.5 py-0.5 rounded font-black text-xs ${
                                                isRemedial
                                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                                  : isUnassessed
                                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 text-[10px]'
                                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                              }`}
                                            >
                                              {item.nilai_saat_ini !== null ? item.nilai_saat_ini : 'Kosong'}
                                            </span>
                                            <span className="text-[10px] font-semibold text-slate-400">/{mapelGroup.kkm}</span>
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 pt-0.5">
                                          <span
                                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                              isRemedial
                                                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                                                : isUnassessed
                                                ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                                            }`}
                                          >
                                            <span
                                              className={`w-1.5 h-1.5 rounded-full ${
                                                isRemedial
                                                  ? 'bg-rose-500 animate-pulse'
                                                  : isUnassessed
                                                  ? 'bg-amber-500'
                                                  : 'bg-emerald-500'
                                              }`}
                                            />
                                            <span>
                                              {isRemedial ? 'Butuh Remedial' : isUnassessed ? 'Belum Ada Nilai' : 'Tuntas KKM'}
                                            </span>
                                          </span>

                                          <button
                                            type="button"
                                            onClick={() => setActiveModalItem(item)}
                                            className={
                                              isWalas
                                                ? 'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 inline-flex items-center gap-1'
                                                : `px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer inline-flex items-center gap-1 ${
                                                    isRemedial
                                                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                                      : isUnassessed
                                                      ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                  }`
                                            }
                                          >
                                            {isWalas ? (
                                              <>
                                                <Eye size={12} />
                                                <span>Rincian</span>
                                              </>
                                            ) : (
                                              <>
                                                <span>{isCompleted ? 'Perbarui' : 'Input'}</span>
                                                <ArrowRight size={12} />
                                              </>
                                            )}
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>

                                {/* Desktop Table inside Mapel Card */}
                                <div className="hidden sm:block overflow-x-auto">
                                  <table className="w-full text-left border-collapse">
                                    <thead>
                                      <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                        <th className="py-2 px-3 w-10 text-center">No</th>
                                        <th className="py-2 px-3">Nama Siswa</th>
                                        <th className="py-2 px-3 text-center">Nilai Saat Ini</th>
                                        <th className="py-2 px-3 text-center">KKM</th>
                                        <th className="py-2 px-3">Status Radar</th>
                                        <th className="py-2 px-3 text-right">Aksi</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                                      {mapelGroup.items.map((item, idx) => {
                                        const isRemedial = item.status === 'needs_remedial';
                                        const isUnassessed = item.status === 'unassessed';
                                        const isCompleted = item.status === 'completed';

                                        return (
                                          <tr
                                            key={`grp-desk-${item.id}-${idx}`}
                                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                          >
                                            <td className="py-2.5 px-3 text-center text-slate-400 font-semibold">
                                              {idx + 1}
                                            </td>
                                            <td className="py-2.5 px-3">
                                              <div className="font-bold text-slate-900 dark:text-white">
                                                {item.nama_siswa}
                                              </div>
                                              <div className="text-[11px] text-slate-400 font-normal">
                                                NIS: {item.nis || '-'}
                                              </div>
                                            </td>
                                            <td className="py-2.5 px-3 text-center">
                                              <span
                                                className={`inline-block px-2.5 py-0.5 rounded-lg font-black text-xs ${
                                                  isRemedial
                                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                                    : isUnassessed
                                                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300 italic font-semibold text-[11px]'
                                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                                }`}
                                              >
                                                {item.nilai_saat_ini !== null ? item.nilai_saat_ini : 'Kosong'}
                                              </span>
                                            </td>
                                            <td className="py-2.5 px-3 text-center font-bold text-slate-600 dark:text-slate-300">
                                              {mapelGroup.kkm}
                                            </td>
                                            <td className="py-2.5 px-3">
                                              <span
                                                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                                  isRemedial
                                                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                                                    : isUnassessed
                                                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                                                }`}
                                              >
                                                <span
                                                  className={`w-1.5 h-1.5 rounded-full ${
                                                    isRemedial
                                                      ? 'bg-rose-500 animate-pulse'
                                                      : isUnassessed
                                                      ? 'bg-amber-500'
                                                      : 'bg-emerald-500'
                                                  }`}
                                                />
                                                <span>
                                                  {isRemedial
                                                    ? 'Butuh Remedial'
                                                    : isUnassessed
                                                    ? 'Belum Ada Nilai'
                                                    : 'Tuntas Remedial'}
                                                </span>
                                              </span>
                                            </td>
                                            <td className="py-2.5 px-3 text-right">
                                              <button
                                                type="button"
                                                onClick={() => setActiveModalItem(item)}
                                                className={
                                                  isWalas
                                                    ? 'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                                                    : `inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs ${
                                                        isRemedial
                                                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                                          : isUnassessed
                                                          ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                      }`
                                                }
                                              >
                                                {isWalas ? (
                                                  <>
                                                    <Eye size={13} />
                                                    <span>Lihat Rincian</span>
                                                  </>
                                                ) : (
                                                  <>
                                                    <span>{isCompleted ? 'Perbarui Nilai' : 'Input Remedial'}</span>
                                                    <ArrowRight size={13} />
                                                  </>
                                                )}
                                              </button>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div>
            {/* ─── Mode Mobile: Shopee-Grade Flat List Cards (< sm) ─── */}
            <div className="block sm:hidden space-y-2.5">
              {paginatedItems.map((item, idx) => {
                const isRemedial = item.status === 'needs_remedial';
                const isUnassessed = item.status === 'unassessed';
                const isCompleted = item.status === 'completed';
                const rowNumber = (currentPage - 1) * pageSize + idx + 1;

                return (
                  <div
                    key={`mobile-${item.id}-${idx}`}
                    className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs space-y-2.5"
                  >
                    {/* Header Siswa-Centrik: Nama Siswa, Tag Kelas, & Status Badge */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm leading-tight">
                            {rowNumber}. {item.nama_siswa}
                          </h4>
                          <span className="px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 font-bold text-[9.5px] border border-purple-200/60 dark:border-purple-800/60 shrink-0">
                            {item.nama_kelas}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          NIS: {item.nis || '-'}
                        </p>
                      </div>

                      {/* Status Badge */}
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${
                          isRemedial
                            ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                            : isUnassessed
                            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isRemedial
                              ? 'bg-rose-500 animate-pulse'
                              : isUnassessed
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                        />
                        <span>
                          {isRemedial
                            ? 'Remedial'
                            : isUnassessed
                            ? 'Kosong'
                            : 'Tuntas'}
                        </span>
                      </span>
                    </div>

                    {/* Strip Konteks: Mata Pelajaran & Nilai vs KKM */}
                    <div className="p-2 sm:p-2.5 rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                          Mata Pelajaran
                        </span>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate mt-0.5">
                          {item.nama_mapel}
                        </p>
                        {item.nama_guru && (
                          <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                            Pengajar: {item.nama_guru}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0 pl-2.5 border-l border-slate-200 dark:border-slate-700">
                        <span className="text-[9px] font-bold uppercase text-slate-400 block">Nilai vs KKM</span>
                        <div className="flex items-center gap-1 justify-end mt-0.5">
                          <span
                            className={`px-1.5 py-0.2 rounded font-black text-xs ${
                              isRemedial
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                : isUnassessed
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 text-[10px]'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            }`}
                          >
                            {item.nilai_saat_ini !== null ? item.nilai_saat_ini : '-'}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400">/{kkm}</span>
                        </div>
                      </div>
                    </div>

                    {/* Tombol Aksi Mobile Touch-Friendly */}
                    <div className="pt-0.5 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => setActiveModalItem(item)}
                        className={isWalas 
                          ? "w-full py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center gap-1.5"
                          : `w-full py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs flex items-center justify-center gap-1.5 ${
                            isRemedial
                              ? 'bg-rose-600 hover:bg-rose-700 text-white'
                              : isUnassessed
                              ? 'bg-amber-500 hover:bg-amber-600 text-white'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`
                        }
                      >
                        {isWalas ? (
                          <>
                            <Eye size={13} />
                            <span>Lihat Rincian</span>
                          </>
                        ) : (
                          <>
                            <span>{isCompleted ? 'Perbarui Nilai' : 'Input Remedial'}</span>
                            <ArrowRight size={13} />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ─── Mode Desktop: Tabular Data Table (>= sm) ─── */}
            <div className="hidden sm:block overflow-x-auto -mx-4 sm:mx-0">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-3.5 w-12 text-center">No</th>
                    <th className="py-3 px-3.5">Nama Siswa</th>
                    <th className="py-3 px-3.5">Kelas</th>
                    <th className="py-3 px-3.5">Mata Pelajaran</th>
                    <th className="py-3 px-3.5 text-center">Nilai Saat Ini</th>
                    <th className="py-3 px-3 text-center">KKM</th>
                    <th className="py-3 px-3.5">Status Radar</th>
                    <th className="py-3 px-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {paginatedItems.map((item, idx) => {
                    const isRemedial = item.status === 'needs_remedial';
                    const isUnassessed = item.status === 'unassessed';
                    const isCompleted = item.status === 'completed';
                    const rowNumber = (currentPage - 1) * pageSize + idx + 1;

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors group"
                      >
                        <td className="py-3 px-3.5 text-center text-slate-400 font-semibold">
                          {rowNumber}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {item.nama_siswa}
                          </div>
                          <div className="text-[11px] text-slate-400 font-normal">
                            NIS: {item.nis || '-'}
                          </div>
                        </td>
                        <td className="py-3 px-3.5">
                          <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 font-bold text-[11px] border border-purple-200/60 dark:border-purple-800/60">
                            {item.nama_kelas}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 font-medium text-slate-700 dark:text-slate-300">
                          <div className="font-bold text-slate-900 dark:text-white">{item.nama_mapel}</div>
                          {item.nama_guru && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                              Pengajar: {item.nama_guru}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-lg font-black text-xs ${
                              isRemedial
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                : isUnassessed
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300 italic font-semibold text-[11px]'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            }`}
                          >
                            {item.nilai_saat_ini !== null ? item.nilai_saat_ini : 'Kosong'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-slate-600 dark:text-slate-300">
                          {kkm}
                        </td>
                        <td className="py-3 px-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                              isRemedial
                                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                                : isUnassessed
                                ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isRemedial
                                  ? 'bg-rose-500 animate-pulse'
                                  : isUnassessed
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                            />
                            <span>
                              {isRemedial
                                ? 'Butuh Remedial'
                                : isUnassessed
                                ? 'Belum Ada Nilai'
                                : 'Tuntas Remedial'}
                            </span>
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setActiveModalItem(item)}
                            className={isWalas 
                              ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                              : `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs ${
                                isRemedial
                                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                  : isUnassessed
                                  ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              }`
                            }
                          >
                            {isWalas ? (
                              <>
                                <Eye size={13} />
                                <span>Lihat Rincian</span>
                              </>
                            ) : (
                              <>
                                <span>{isCompleted ? 'Perbarui Nilai' : 'Input Remedial'}</span>
                                <ArrowRight size={13} />
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* ─── Paginasi High-Density (Phase 4 Performance Optimization) ─── */}
            {filteredItems.length > pageSize && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                  <span>
                    Menampilkan <span className="font-bold text-slate-800 dark:text-slate-200">{(currentPage - 1) * pageSize + 1}</span> - <span className="font-bold text-slate-800 dark:text-slate-200">{Math.min(currentPage * pageSize, filteredItems.length)}</span> dari <span className="font-bold text-slate-800 dark:text-slate-200">{filteredItems.length}</span> data
                  </span>
                  <span className="hidden sm:inline">&bull;</span>
                  <div className="hidden sm:flex items-center gap-1">
                    <span>Per hal:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 focus:outline-none"
                    >
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-all shadow-2xs"
                    title="Halaman Sebelumnya"
                    aria-label="Halaman Sebelumnya"
                  >
                    <ChevronLeft size={14} />
                  </button>

                  <div className="flex items-center gap-1 px-1">
                    <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800">
                      {currentPage} / {totalPages}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-all shadow-2xs"
                    title="Halaman Selanjutnya"
                    aria-label="Halaman Selanjutnya"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        </div>
      </HubCard>

      {/* ─── Modal Remedial Cepat Per Siswa ─── */}
      {activeModalItem && (
        <RemedialQuickModal
          isOpen={!!activeModalItem}
          onClose={() => setActiveModalItem(null)}
          item={activeModalItem}
          tahunPelajaranId={effectiveTpId || ''}
          semesterId={effectiveSemId || ''}
          readOnly={isWalas}
          onSuccess={() => refetch()}
        />
      )}

      {/* ─── Modal Pratinjau Cetak & Ekspor PDF Resmi ─── */}
      {printModalTarget && (
        <React.Suspense fallback={null}>
          <RadarRemedialPrintModal
            isOpen={!!printModalTarget}
            onClose={() => setPrintModalTarget(null)}
            kelasGroups={printModalTarget.kelasGroups}
            title={printModalTarget.title}
            statusFilterLabel={statusFilterLabel}
            periodLabel={activePeriodLabel}
            scopeLabel={printModalTarget.scopeLabel}
            kkm={kkm}
            roleMode={roleMode}
            kelasId={kelasId || (selectedKelasFilter !== 'all' ? selectedKelasFilter : undefined)}
            tahunPelajaranId={effectiveTpId}
            semesterId={effectiveSemId}
          />
        </React.Suspense>
      )}
    </div>
  );
});

TeacherRadarRemedialSubTab.displayName = 'TeacherRadarRemedialSubTab';
