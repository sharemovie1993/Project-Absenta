import React, { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, Button, Badge, Table, Modal } from '@/components/ui';
import type { Column } from '@/components/ui/Table';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { MobileAcademicList } from '@/components/academic/shared/MobileAcademicList';
import { useIsMobile } from '@/hooks/useIsMobile';
import {
  Award,
  Calculator,
  Lock,
  Unlock,
  Settings2,
  Printer,
  AlertTriangle,
  CheckCircle2,
  UserX,
  TrendingUp,
  TrendingDown,
  GraduationCap,
  Edit3,
  Info,
  ClipboardCheck,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bpbkSnbpApi,
  bpbkSnbpQueryKeys,
  type BkSnbpCandidate,
  type SnbpAvgMethod,
} from '@/api/bpbkSnbp.api';
import { bkAsesmenDigitalApi, bkAsesmenDigitalQueryKeys } from '@/api/bkAsesmenDigital.api';
import { SnbpCandidateModal } from './SnbpCandidateModal';
import { cn } from '@/lib/utils';

const BkSessionFormModal = lazy(() =>
  import('@/pages/bpbk/components/digital/BkSessionFormModal').then((m) => ({ default: m.BkSessionFormModal }))
);

export interface UniversalSnbpEligibleViewProps {
  jurusanId?: string;
  kelasId?: string;
  tahunPelajaranId?: string;
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  onClose?: () => void;
}

export const SnbpEligibleView: React.FC<UniversalSnbpEligibleViewProps> = React.memo(({
  jurusanId,
  tahunPelajaranId,
  isModal = false,
  readOnly = false,
}) => {
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();

  const filter = useAcademicFilter({
    enableTp: true,
    enableSearch: true,
    searchDebounceMs: 350,
  });

  const effectiveTpId = tahunPelajaranId || filter.values.tahunPelajaranId || undefined;

  const [selectedJurusan, setSelectedJurusan] = useState<string>(jurusanId || 'ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState<number>(1);
  const pageSize = 25;
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [activeCandidate, setActiveCandidate] = useState<BkSnbpCandidate | null>(null);
  const [isAsesmenTargetPickerOpen, setIsAsesmenTargetPickerOpen] = useState(false);
  const [asesmenModalTarget, setAsesmenModalTarget] = useState<{
    judul: string;
    label: string;
    students: Array<{ id: string; nama: string; kelas?: string }>;
  } | null>(null);

  useEffect(() => {
    if (jurusanId) setSelectedJurusan(jurusanId);
  }, [jurusanId]);

  useEffect(() => {
    setPage(1);
  }, [selectedJurusan, statusFilter, filter.debouncedSearchQuery, effectiveTpId]);

  // Fetch 1x per Tahun Pelajaran (cached di Redis & React Query) lalu filter jurusan/status/search secara instan di memori (0ms)
  const { data, isLoading } = useQuery({
    queryKey: bpbkSnbpQueryKeys.summary({
      tahun_pelajaran_id: effectiveTpId,
    }),
    queryFn: () =>
      bpbkSnbpApi.getSummary({
        tahun_pelajaran_id: effectiveTpId,
      }),
    staleTime: 2 * 60 * 1000,
  });

  // Lazy-load instrumen Asesmen BK hanya saat modal target asesmen dibuka
  const { data: instrumenRes } = useQuery({
    queryKey: bkAsesmenDigitalQueryKeys.instrumenList(),
    queryFn: () => bkAsesmenDigitalApi.listInstrumen(),
    enabled: Boolean(isAsesmenTargetPickerOpen || asesmenModalTarget),
    staleTime: 5 * 60 * 1000,
  });
  const bkInstruments = instrumenRes?.data || [];
  const defaultPeminatanInstrumenId = useMemo(() => {
    const peminatan = bkInstruments.find((i) => String(i.kode || '').toUpperCase() === 'PEMINATAN_LANJUTAN');
    if (peminatan) return peminatan.id;
    const riasec = bkInstruments.find((i) => String(i.kode || '').toUpperCase() === 'RIASEC');
    return riasec?.id || bkInstruments[0]?.id || null;
  }, [bkInstruments]);

  const policy = data?.policy;
  const config = data?.config;
  const allCandidates = data?.candidates || [];
  const jurusanQuotas = data?.jurusan_quotas || [];
  const stats = data?.stats;

  const candidates = useMemo(() => {
    const q = String(filter.debouncedSearchQuery || '').trim().toLowerCase();
    return allCandidates.filter((c) => {
      if (selectedJurusan && selectedJurusan !== 'ALL') {
        if (selectedJurusan === 'UMUM') {
          if (c.jurusan_id !== null) return false;
        } else if (c.jurusan_id !== selectedJurusan) {
          return false;
        }
      }
      if (statusFilter && statusFilter !== 'ALL' && c.status !== statusFilter) {
        return false;
      }
      if (q) {
        const nama = String(c.Siswa?.nama_siswa || '').toLowerCase();
        const nis = String(c.Siswa?.nis || '').toLowerCase();
        const nisn = String(c.Siswa?.nisn || '').toLowerCase();
        const kelas = String(c.Kelas?.nama_kelas || '').toLowerCase();
        return nama.includes(q) || nis.includes(q) || nisn.includes(q) || kelas.includes(q);
      }
      return true;
    });
  }, [allCandidates, selectedJurusan, statusFilter, filter.debouncedSearchQuery]);

  const totalPages = Math.max(1, Math.ceil(candidates.length / pageSize));
  const paginatedCandidates = useMemo(() => {
    const start = (page - 1) * pageSize;
    return candidates.slice(start, start + pageSize);
  }, [candidates, page]);

  const openAsesmenForGroup = (group: 'ELIGIBLE' | 'ELIGIBLE_CADANGAN' | 'BELUM_ISI' | 'FILTERED') => {
    let picked: BkSnbpCandidate[] = [];
    let label = '';
    if (group === 'ELIGIBLE') {
      picked = allCandidates.filter((c) => c.status === 'ELIGIBLE');
      label = 'Siswa Eligible SNBP';
    } else if (group === 'ELIGIBLE_CADANGAN') {
      picked = allCandidates.filter((c) => c.status === 'ELIGIBLE' || c.status === 'CADANGAN');
      label = 'Siswa Eligible + Cadangan SNBP';
    } else if (group === 'BELUM_ISI') {
      picked = allCandidates.filter((c) => !c.minat_asesmen || c.minat_asesmen === 'BELUM_ISI');
      label = 'Kandidat Belum Isi Asesmen Minat';
    } else {
      picked = candidates;
      label = 'Siswa Sesuai Filter SNBP';
    }

    if (picked.length === 0) {
      toast.error('Tidak ada siswa pada kelompok sasaran tersebut.');
      return;
    }

    setIsAsesmenTargetPickerOpen(false);
    setAsesmenModalTarget({
      judul: `Asesmen Peminatan SNBP — ${label}`,
      label: `${label} (${picked.length} siswa)`,
      students: picked?.map((c) => ({
        id: c.siswa_id,
        nama: c.Siswa?.nama_siswa || 'Siswa',
        kelas: c.Kelas?.nama_kelas || undefined,
      })),
    });
  };

  // Local state for config modal
  const [akreditasi, setAkreditasi] = useState<'A' | 'B' | 'C' | 'LAINNYA'>('A');
  const [kuotaPersen, setKuotaPersen] = useState<number>(40);
  const [bonusErapor, setBonusErapor] = useState<number>(0);
  const [rentangSemester, setRentangSemester] = useState<number>(5);
  const [includePkl, setIncludePkl] = useState<boolean>(true);
  const [avgMethod, setAvgMethod] = useState<SnbpAvgMethod>('PER_MAPEL_TOTAL');
  const [cadanganBuffer, setCadanganBuffer] = useState<number>(10);
  const [excludeKasusBerat, setExcludeKasusBerat] = useState<boolean>(false);

  useEffect(() => {
    if (config) {
      setAkreditasi(config.akreditasi);
      setKuotaPersen(config.kuota_persen);
      setBonusErapor(config.bonus_erapor_persen);
      setRentangSemester(config.rentang_semester);
      setIncludePkl(config.include_pkl);
      setAvgMethod(config.avg_method);
      setCadanganBuffer(config.cadangan_buffer);
      setExcludeKasusBerat(config.exclude_kasus_berat);
    }
  }, [config]);

  const calculateMutation = useMutation({
    mutationFn: () => bpbkSnbpApi.calculate({ tahun_pelajaran_id: effectiveTpId }),
    onSuccess: async (res) => {
      toast.success(`Pemeringkatan selesai dihitung untuk ${res.calculated_count} siswa.`);
      await queryClient.invalidateQueries({ queryKey: bpbkSnbpQueryKeys.all, exact: false, refetchType: 'all' });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menghitung peringkat');
    },
  });

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      bpbkSnbpApi.updateConfig({
        tahun_pelajaran_id: effectiveTpId,
        akreditasi,
        kuota_persen: kuotaPersen,
        bonus_erapor_persen: bonusErapor,
        rentang_semester: rentangSemester,
        include_pkl: includePkl,
        avg_method: avgMethod,
        cadangan_buffer: cadanganBuffer,
        exclude_kasus_berat: excludeKasusBerat,
      }),
    onSuccess: async () => {
      toast.success('Pengaturan SNBP disimpan. Menghitung ulang peringkat...');
      setIsConfigOpen(false);
      await bpbkSnbpApi.calculate({ tahun_pelajaran_id: effectiveTpId });
      await queryClient.invalidateQueries({ queryKey: bpbkSnbpQueryKeys.all, exact: false, refetchType: 'all' });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan pengaturan');
    },
  });

  const lockMutation = useMutation({
    mutationFn: (isLocked: boolean) =>
      bpbkSnbpApi.toggleLock({ tahun_pelajaran_id: effectiveTpId, is_locked: isLocked }),
    onSuccess: async (_res, isLocked) => {
      toast.success(isLocked ? 'SK Siswa Eligible resmi dikunci!' : 'Kunci SK dibuka kembali.');
      await queryClient.invalidateQueries({ queryKey: bpbkSnbpQueryKeys.all, exact: false, refetchType: 'all' });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengubah status kunci');
    },
  });

  // Dynamic import XLSX on user click (anti-chunk-leak)
  const handleExportExcel = async () => {
    if (candidates.length === 0) {
      toast.error('Belum ada data kandidat untuk diekspor.');
      return;
    }
    const XLSX = await import('xlsx');
    const semCount = config?.rentang_semester || 5;
    const rows = candidates.map((c) => {
      const semFields: Record<string, any> = {};
      for (let i = 1; i <= semCount; i++) {
        semFields[`Sem ${i}`] = (c.semester_scores_json as any)?.[`sem_${i}`] ?? '-';
      }
      if (policy?.supportsPkl) {
        semFields['Nilai PKL'] = c.semester_scores_json?.pkl_score ?? '-';
      }
      return {
        'Peringkat Jurusan': c.peringkat_jurusan,
        'Peringkat Angkatan': c.peringkat_angkatan ?? '-',
        NIS: c.Siswa.nis,
        NISN: c.Siswa.nisn || '-',
        'Nama Siswa': c.Siswa.nama_siswa,
        Kelas: c.Kelas?.nama_kelas || '-',
        Jurusan: c.Jurusan?.nama || 'Umum',
        ...semFields,
        'Rata-rata Akhir': c.rata_rata_akhir,
        Status: c.status,
        'Minat Asesmen': c.minat_asesmen || 'BELUM_ISI',
        RIASEC: c.riasec_code || '-',
        'Pilihan 1': c.ptn_pilihan_1 ? `${c.ptn_pilihan_1} - ${c.prodi_pilihan_1 || ''}` : '-',
        'Pilihan 2': c.ptn_pilihan_2 ? `${c.ptn_pilihan_2} - ${c.prodi_pilihan_2 || ''}` : '-',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SNBP Eligible');
    XLSX.writeFile(wb, `Rekap_Eligible_${policy?.jenjang || 'Sekolah'}_${data?.tahun_pelajaran?.tahun?.replace('/', '-') || 'Aktif'}.xlsx`);
    toast.success('File Excel berhasil diunduh.');
  };

  // True WYSIWYG Print SK / Berita Acara
  const handlePrintSk = () => {
    const eligibleRows = candidates.filter((c) => c.status === 'ELIGIBLE');
    if (eligibleRows.length === 0) {
      toast.error('Belum ada siswa berstatus ELIGIBLE untuk dicetak.');
      return;
    }
    const win = window.open('', '_blank', 'width=960,height=720');
    if (!win) return;
    const rowsHtml = eligibleRows
      .map(
        (c, i) => `
      <tr>
        <td style="text-align:center">${i + 1}</td>
        <td style="text-align:center">${c.peringkat_jurusan}</td>
        <td>${c.Siswa.nisn || '-'}</td>
        <td><strong>${c.Siswa.nama_siswa}</strong></td>
        <td>${c.Kelas?.nama_kelas || '-'}</td>
        <td>${c.Jurusan?.nama || 'Umum'}</td>
        <td style="text-align:center"><strong>${c.rata_rata_akhir.toFixed(2)}</strong></td>
        <td>${c.ptn_pilihan_1 ? `${c.ptn_pilihan_1} (${c.prodi_pilihan_1 || '-'})` : '-'}</td>
      </tr>`
      )
      .join('');
    win.document.write(`
      <html>
        <head>
          <title>Daftar Siswa Eligible ${policy?.mode === 'SPMB_LANJUTAN' ? 'Jalur Prestasi' : 'SNBP'}</title>
          <style>
            @page { size: A4 portrait; margin: 15mm; }
            body { font-family: Arial, sans-serif; font-size: 11px; color: #111; }
            h2, p { margin: 0 0 6px 0; text-align: center; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #333; padding: 5px 6px; text-align: left; }
            th { background: #f1f5f9; text-align: center; }
          </style>
        </head>
        <body>
          <h2>DAFTAR PENETAPAN SISWA ELIGIBLE (${policy?.jenjang || ''})</h2>
          <p>Tahun Pelajaran ${data?.tahun_pelajaran?.tahun || ''} • Akreditasi ${config?.akreditasi || '-'} (Kuota ${config?.kuota_persen || 0}%)</p>
          <table>
            <thead>
              <tr>
                <th>No</th><th>Rank</th><th>NISN</th><th>Nama Siswa</th><th>Kelas</th><th>Jurusan</th><th>Rata²</th><th>Target Prodi 1</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <script>window.onload = function(){ window.print(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const renderStatusBadge = (row: BkSnbpCandidate) => {
    if (row.status === 'ELIGIBLE') {
      return (
        <div className="flex flex-col items-center gap-0.5">
          <Badge variant="success" className="text-[10px] font-black">
            ELIGIBLE
          </Badge>
          {row.promoted_from_cadangan && (
            <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400">
              Naik dari Cadangan
            </span>
          )}
        </div>
      );
    }
    if (row.status === 'CADANGAN') {
      return (
        <Badge variant="warning" className="text-[10px] font-bold">
          CADANGAN
        </Badge>
      );
    }
    if (row.status === 'MENGUNDURKAN_DIRI') {
      return (
        <Badge variant="danger" className="text-[10px] font-bold">
          MUNDUR
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="text-[10px] text-slate-500">
        TIDAK ELIGIBLE
      </Badge>
    );
  };

  const columns: Column[] = useMemo(
    () => [
      {
        key: 'rank',
        title: 'Rank',
        label: 'Rank',
        className: 'w-16 text-center',
        render: (_v: unknown, row: BkSnbpCandidate) => (
          <div className="flex flex-col items-center">
            <span className="font-mono text-sm font-black text-indigo-700 dark:text-indigo-300">
              #{row.peringkat_jurusan}
            </span>
            {row.peringkat_angkatan && (
              <span className="text-[9.5px] text-slate-400">Angk #{row.peringkat_angkatan}</span>
            )}
          </div>
        ),
      },
      {
        key: 'siswa',
        title: 'Siswa & Jurusan',
        label: 'Siswa & Jurusan',
        className: 'min-w-[230px]',
        render: (_v: unknown, row: BkSnbpCandidate) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <PersonPhoto name={row.Siswa.nama_siswa} foto={row.Siswa.foto} variant="circle" size="sm" />
            <div className="min-w-0">
              <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                {row.Siswa.nama_siswa}
              </div>
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                <span>{row.Kelas?.nama_kelas || '-'}</span>
                <span>•</span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {row.Jurusan?.singkatan || row.Jurusan?.nama || 'Umum'}
                </span>
                {row.semester_scores_json?.missing_nisn && (
                  <span className="px-1 py-0.2 rounded bg-rose-100 text-rose-700 text-[9px] font-bold">
                    NISN Kosong
                  </span>
                )}
              </div>
            </div>
          </div>
        ),
      },
      {
        key: 'nilai',
        title: 'Rata-rata Rapor',
        label: 'Rata-rata Rapor',
        className: 'min-w-[160px] text-center',
        render: (_v: unknown, row: BkSnbpCandidate) => {
          const sem = row.semester_scores_json || {};
          const trend = Number(sem.trend_delta || 0);
          return (
            <div className="space-y-0.5">
              <div className="inline-flex items-center gap-1.5">
                <span className="font-mono text-sm font-black text-slate-900 dark:text-white">
                  {row.rata_rata_akhir.toFixed(2)}
                </span>
                {trend !== 0 && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 text-[10px] font-bold',
                      trend > 0 ? 'text-emerald-600' : 'text-rose-500'
                    )}
                  >
                    {trend > 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                    {trend > 0 ? `+${trend}` : trend}
                  </span>
                )}
              </div>
              {policy?.supportsPkl && sem.pkl_score != null && (
                <div className="text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                  PKL Sem 5: {sem.pkl_score}
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'asesmen',
        title: 'Asesmen Peminatan',
        label: 'Asesmen Peminatan',
        className: 'min-w-[165px]',
        render: (_v: unknown, row: BkSnbpCandidate) => (
          <div className="space-y-1">
            <div className="flex items-center gap-1 flex-wrap">
              <span
                className={cn(
                  'px-2 py-0.5 rounded-md text-[10px] font-bold border',
                  row.minat_asesmen === 'KULIAH'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : row.minat_asesmen === 'BEKERJA' || row.minat_asesmen === 'WIRAUSAHA'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                )}
              >
                {row.minat_asesmen || 'BELUM_ISI'}
              </span>
              {row.riasec_code && (
                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold border border-indigo-200">
                  {row.riasec_code}
                </span>
              )}
            </div>
            {row.needs_resign_confirmation && (
              <div className="text-[10px] font-bold text-amber-700 flex items-center gap-1">
                <AlertTriangle size={10} /> Perlu konfirmasi mundur
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'prodi',
        title: policy?.mode === 'SPMB_LANJUTAN' ? 'Target Lanjutan' : 'Pilihan PTN / Prodi',
        label: 'Target Prodi',
        className: 'min-w-[200px]',
        render: (_v: unknown, row: BkSnbpCandidate) => (
          <div className="space-y-0.5 text-[11px]">
            {row.ptn_pilihan_1 ? (
              <div className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[220px]">
                1. {row.ptn_pilihan_1} — {row.prodi_pilihan_1 || '-'}
              </div>
            ) : (
              <span className="text-slate-400 italic">Belum diisi</span>
            )}
            {row.conflicts.length > 0 && (
              <div className="text-[10px] font-bold text-rose-600 flex items-center gap-1">
                <AlertTriangle size={10} /> Bentrok Pilihan ({row.conflicts.length})
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'status',
        title: 'Status',
        label: 'Status',
        className: 'min-w-[125px] text-center',
        render: (_v: unknown, row: BkSnbpCandidate) => renderStatusBadge(row),
      },
      {
        key: 'aksi',
        title: 'Aksi',
        label: 'Aksi',
        className: 'w-28 text-right',
        render: (_v: unknown, row: BkSnbpCandidate) => (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setActiveCandidate(row)}
            className="text-xs font-bold gap-1"
          >
            <Edit3 size={12} />
            <span>Konseling</span>
          </Button>
        ),
      },
    ],
    [policy]
  );

  // Jika jenjang SD / PAUD / SLB -> tampilkan informasi adaptif
  if (policy && !policy.isVisible) {
    return (
      <Card className="p-8 text-center space-y-2 border-dashed">
        <GraduationCap size={32} className="mx-auto text-slate-400" />
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
          Fitur Tidak Berlaku untuk Jenjang {policy.jenjang}
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          {policy.featureSubtitle}
        </p>
      </Card>
    );
  }

  return (
    <div className={cn('space-y-4 w-full max-w-full min-w-0', isModal && 'p-2 sm:p-4')}>
      {/* Header Konteks Multi-Jenjang */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-600/10 via-sky-500/10 to-emerald-500/10 border border-indigo-200/70 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] font-black bg-indigo-600 text-white border-indigo-600">
              {policy?.jenjang || 'SMK'} {policy?.supportsPkl ? `(${policy.durasiSmk === '4_TAHUN' ? '4 Tahun' : '3 Tahun'})` : ''}
            </Badge>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              {policy?.featureTitle || 'Seleksi Siswa Eligible SNBP & Peminatan'}
            </h2>
            {config?.is_locked && (
              <Badge variant="danger" className="text-[10px] font-black gap-1">
                <Lock size={10} /> SK TERKUNCI
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {policy?.featureSubtitle}
          </p>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsConfigOpen(true)}
              className="text-xs font-bold gap-1.5"
            >
              <Settings2 size={14} />
              <span>Aturan &amp; Kuota</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={calculateMutation.isPending || config?.is_locked}
              onClick={() => calculateMutation.mutate()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
            >
              <Calculator size={14} />
              <span>{calculateMutation.isPending ? 'Menghitung...' : 'Hitung Peringkat'}</span>
            </Button>
            {allCandidates.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAsesmenTargetPickerOpen(true)}
                className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-700 bg-emerald-50/80 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                title="Buat sesi Asesmen Digital BK khusus untuk siswa hasil kalkulasi SNBP"
              >
                <ClipboardCheck size={14} />
                <span>Kirim Asesmen Minat</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrintSk}
              className="text-xs font-bold gap-1.5"
            >
              <Printer size={14} />
              <span>Cetak SK</span>
            </Button>
            {policy?.supportsQuota && (
              <Button
                type="button"
                variant={config?.is_locked ? 'outline' : 'danger'}
                size="sm"
                disabled={lockMutation.isPending}
                onClick={() => lockMutation.mutate(!config?.is_locked)}
                className="text-xs font-bold gap-1.5"
              >
                {config?.is_locked ? <Unlock size={14} /> : <Lock size={14} />}
                <span>{config?.is_locked ? 'Buka Kunci' : 'Kunci SK'}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Toolbar Filter Terpadu */}
      <AcademicFilterToolbar
        {...filter.toolbarProps}
        onExportExcel={handleExportExcel}
        className="shadow-2xs"
      />

      {/* Ringkasan Kuota per Jurusan & Statistik */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <Card className="p-3">
            <div className="text-[11px] font-bold text-slate-500">Total Kandidat</div>
            <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">{stats.total_siswa} Siswa</div>
          </Card>
          <Card className="p-3 border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20">
            <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Status Eligible</div>
            <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5">{stats.total_eligible} Siswa</div>
          </Card>
          <Card className="p-3 border-amber-200 bg-amber-50/40 dark:bg-amber-950/20">
            <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">Cadangan</div>
            <div className="text-lg font-black text-amber-700 dark:text-amber-300 mt-0.5">{stats.total_cadangan} Siswa</div>
          </Card>
          <Card className="p-3 border-rose-200 bg-rose-50/40 dark:bg-rose-950/20">
            <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Mundur / Bentrok Prodi</div>
            <div className="text-lg font-black text-rose-700 dark:text-rose-300 mt-0.5">
              {stats.total_mundur} / {stats.total_bentrok}
            </div>
          </Card>
          <Card className="p-3">
            <div className="text-[11px] font-bold text-slate-500">Belum Isi Asesmen Minat</div>
            <div className="text-lg font-black text-slate-800 dark:text-slate-200 mt-0.5">{stats.belum_isi_asesmen} Siswa</div>
          </Card>
        </div>
      )}

      {/* Filter Pills Jurusan & Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap pb-1">
          <button
            type="button"
            onClick={() => setSelectedJurusan('ALL')}
            className={cn(
              'px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap border cursor-pointer',
              selectedJurusan === 'ALL'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-900 text-slate-600 border-slate-200 dark:border-slate-700'
            )}
          >
            Semua Jurusan
          </button>
          {jurusanQuotas.map((jq) => (
            <button
              key={jq.jurusan_id}
              type="button"
              onClick={() => setSelectedJurusan(jq.jurusan_id)}
              className={cn(
                'px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap border cursor-pointer flex items-center gap-1.5',
                selectedJurusan === jq.jurusan_id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-slate-900 text-slate-600 border-slate-200 dark:border-slate-700'
              )}
            >
              <span>{jq.kode || jq.nama_jurusan}</span>
              <span className="text-[10px] opacity-85">
                ({jq.eligible_count}/{jq.kuota_maksimal})
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap">
          {(['ALL', 'ELIGIBLE', 'CADANGAN', 'MENGUNDURKAN_DIRI', 'TIDAK_ELIGIBLE'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap border cursor-pointer',
                statusFilter === st
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 text-slate-600 border-slate-200 dark:border-slate-700'
              )}
            >
              {st === 'ALL' ? 'Semua Status' : st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Tabel Desktop / Card Mobile */}
      {isMobile ? (
        <MobileAcademicList
          title={policy?.featureTitle || 'SNBP Eligible'}
          data={paginatedCandidates}
          loading={isLoading}
          totalItems={candidates.length}
          emptyMessage='Belum ada data peringkat. Klik "Hitung Peringkat" untuk memulai.'
          onItemClick={(item) => setActiveCandidate(item)}
          renderCard={(row: BkSnbpCandidate) => (
            <div
              key={row.id}
              onClick={() => setActiveCandidate(row)}
              className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-xs font-black text-indigo-600">#{row.peringkat_jurusan}</span>
                  <PersonPhoto name={row.Siswa.nama_siswa} foto={row.Siswa.foto} variant="circle" size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{row.Siswa.nama_siswa}</div>
                    <div className="text-[11px] text-slate-500">{row.Kelas?.nama_kelas || '-'} • {row.Jurusan?.singkatan || row.Jurusan?.nama || 'Umum'}</div>
                  </div>
                </div>
                {renderStatusBadge(row)}
              </div>
              <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-100 dark:border-slate-800">
                <span>Rata²: <strong className="font-mono">{row.rata_rata_akhir.toFixed(2)}</strong></span>
                <span className="text-[11px] font-semibold text-slate-600">Minat: {row.minat_asesmen || 'BELUM_ISI'}</span>
              </div>
            </div>
          )}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <Table
            data={paginatedCandidates}
            columns={columns}
            loading={isLoading}
            hoverable={true}
            emptyMessage='Belum ada data peringkat. Klik "Hitung Peringkat" untuk mengkalkulasi nilai rapor & PKL.'
          />
        </div>
      )}

      {/* Paginasi Instan Client-Side (Ringan untuk 600+ Siswa) */}
      {candidates.length > pageSize && (
        <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Menampilkan <strong>{(page - 1) * pageSize + 1}</strong>–<strong>{Math.min(page * pageSize, candidates.length)}</strong> dari{' '}
            <strong>{candidates.length}</strong> siswa
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 text-xs"
            >
              <ChevronLeft size={14} />
              <span>Prev</span>
            </Button>
            <span className="font-mono font-bold px-2">
              {page} / {totalPages}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-2.5 text-xs"
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* Modal Konfigurasi Akreditasi, Kuota & PKL */}
      {isConfigOpen && (
        <Modal isOpen={isConfigOpen} onClose={() => setIsConfigOpen(false)} title="Aturan Kuota & Perhitungan SNBP" size="lg">
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Akreditasi Sekolah</label>
                <select
                  value={akreditasi}
                  onChange={(e) => {
                    const ak = e.target.value as 'A' | 'B' | 'C' | 'LAINNYA';
                    setAkreditasi(ak);
                    setKuotaPersen(ak === 'A' ? 40 : ak === 'B' ? 25 : 5);
                  }}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="A">Akreditasi A (Kuota 40%)</option>
                  <option value="B">Akreditasi B (Kuota 25%)</option>
                  <option value="C">Akreditasi C (Kuota 5%)</option>
                  <option value="LAINNYA">Lainnya (Kuota 5%)</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Kuota Dasar (%) &amp; Bonus e-Rapor (%)</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={kuotaPersen}
                    onChange={(e) => setKuotaPersen(Number(e.target.value))}
                    className="w-1/2 h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <select
                    value={bonusErapor}
                    onChange={(e) => setBonusErapor(Number(e.target.value))}
                    className="w-1/2 h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value={0}>Tanpa Bonus (+0%)</option>
                    <option value={5}>Pakai e-Rapor (+5%)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">Rentang Semester Rapor</label>
                <select
                  value={rentangSemester}
                  onChange={(e) => setRentangSemester(Number(e.target.value))}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value={4}>Semester 1 – 4 (Simulasi Awal)</option>
                  <option value={5}>Semester 1 – 5 (Standar 3 Tahun)</option>
                  {policy?.durasiSmk === '4_TAHUN' && (
                    <option value={7}>Semester 1 – 7 (Standar SMK 4 Tahun)</option>
                  )}
                </select>
              </div>

              <div>
                <label className="font-bold block mb-1">Metode Rata-rata Nilai</label>
                <select
                  value={avgMethod}
                  onChange={(e) => setAvgMethod(e.target.value as SnbpAvgMethod)}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="PER_MAPEL_TOTAL">Rata-rata Total Seluruh Mapel (Disarankan utk PKL)</option>
                  <option value="PER_SEMESTER">Rata-rata per Semester (Bobot Setara)</option>
                </select>
              </div>
            </div>

            {policy?.supportsPkl && (
              <label className="flex items-start gap-2 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePkl}
                  onChange={(e) => setIncludePkl(e.target.checked)}
                  className="mt-0.5 rounded text-indigo-600"
                />
                <div>
                  <span className="font-bold text-sky-900 dark:text-sky-200 block">
                    Sertakan Nilai PKL (`SiswaPkl.nilai_akhir_pkl`) pada Semester 5
                  </span>
                  <span className="text-[11px] text-sky-800/80 dark:text-sky-300/80">
                    Menggabungkan nilai akhir PKL siswa sebagai nilai resmi pada Semester 5 Kurikulum Merdeka SMK.
                  </span>
                </div>
              </label>
            )}

            <label className="flex items-start gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeKasusBerat}
                onChange={(e) => setExcludeKasusBerat(e.target.checked)}
                className="mt-0.5 rounded text-indigo-600"
              />
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block">
                  Gugurkan Siswa dengan Kasus Pelanggaran Berat Aktif di BP/BK
                </span>
                <span className="text-[11px] text-slate-500">
                  Jika tidak dicentang, siswa tetap masuk peringkat sesuai nilai rapor.
                </span>
              </div>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsConfigOpen(false)}>
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={saveConfigMutation.isPending}
                onClick={() => saveConfigMutation.mutate()}
                className="bg-indigo-600 text-white font-bold"
              >
                {saveConfigMutation.isPending ? 'Menyimpan...' : 'Simpan & Hitung Ulang'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Detail Konseling & Prodi */}
      {policy && (
        <SnbpCandidateModal
          isOpen={Boolean(activeCandidate)}
          onClose={() => setActiveCandidate(null)}
          candidate={activeCandidate}
          policy={policy}
          isLocked={Boolean(config?.is_locked)}
          readOnly={readOnly}
        />
      )}

      {/* Modal Pilih Kelompok Sasaran Asesmen BK dari Hasil Kalkulasi SNBP */}
      {isAsesmenTargetPickerOpen && (
        <Modal
          isOpen={isAsesmenTargetPickerOpen}
          onClose={() => setIsAsesmenTargetPickerOpen(false)}
          title="Pilih Target Siswa Asesmen Minat SNBP"
          size="md"
        >
          <div className="p-4 sm:p-5 space-y-2.5 text-xs">
            <p className="text-slate-600 dark:text-slate-400">
              Arahkan sesi Asesmen Digital BK (Peminatan Lanjutan / RIASEC) langsung ke siswa hasil kalkulasi SNBP:
            </p>
            <button
              type="button"
              onClick={() => openAsesmenForGroup('ELIGIBLE')}
              className="w-full p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/70 text-left flex items-center justify-between cursor-pointer transition-colors"
            >
              <div>
                <div className="font-black text-emerald-800 dark:text-emerald-200">Siswa Eligible Saja</div>
                <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">Khusus siswa yang masuk kuota Eligible SNBP</div>
              </div>
              <Badge variant="success" className="font-mono font-black">{stats?.total_eligible || 0} Siswa</Badge>
            </button>
            <button
              type="button"
              onClick={() => openAsesmenForGroup('ELIGIBLE_CADANGAN')}
              className="w-full p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 hover:bg-indigo-100/70 text-left flex items-center justify-between cursor-pointer transition-colors"
            >
              <div>
                <div className="font-black text-indigo-800 dark:text-indigo-200">Siswa Eligible + Cadangan</div>
                <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">Disarankan agar siswa cadangan juga terpetakan minatnya</div>
              </div>
              <Badge variant="outline" className="font-mono font-black border-indigo-300 text-indigo-700 dark:text-indigo-300">
                {(stats?.total_eligible || 0) + (stats?.total_cadangan || 0)} Siswa
              </Badge>
            </button>
            <button
              type="button"
              onClick={() => openAsesmenForGroup('BELUM_ISI')}
              className="w-full p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-100/70 text-left flex items-center justify-between cursor-pointer transition-colors"
            >
              <div>
                <div className="font-black text-amber-800 dark:text-amber-200">Kandidat Belum Isi Asesmen</div>
                <div className="text-[11px] text-amber-700/80 dark:text-amber-300/80">Seluruh kandidat tingkat akhir yang statusnya BELUM_ISI</div>
              </div>
              <Badge variant="warning" className="font-mono font-black">{stats?.belum_isi_asesmen || 0} Siswa</Badge>
            </button>
            <button
              type="button"
              onClick={() => openAsesmenForGroup('FILTERED')}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center justify-between cursor-pointer transition-colors"
            >
              <div>
                <div className="font-black text-slate-800 dark:text-slate-100">Sesuai Filter Tabel Saat Ini</div>
                <div className="text-[11px] text-slate-500">Mengikuti filter jurusan, status &amp; pencarian yang sedang aktif</div>
              </div>
              <Badge variant="outline" className="font-mono font-black">{candidates.length} Siswa</Badge>
            </button>
          </div>
        </Modal>
      )}

      {/* Modal Buat Sesi Asesmen Digital BK dengan Target Siswa Hasil SNBP */}
      {asesmenModalTarget && (
        <Suspense fallback={null}>
          <BkSessionFormModal
            isOpen={Boolean(asesmenModalTarget)}
            onClose={() => setAsesmenModalTarget(null)}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: bkAsesmenDigitalQueryKeys.all });
              toast.success('Sesi Asesmen BK berhasil diarahkan ke siswa hasil kalkulasi SNBP!');
            }}
            instruments={bkInstruments}
            classes={[]}
            defaultInstrumenId={defaultPeminatanInstrumenId}
            defaultJudul={asesmenModalTarget.judul}
            defaultTargetType="SISWA"
            defaultSelectedStudents={asesmenModalTarget.students}
            defaultTargetLabel={asesmenModalTarget.label}
          />
        </Suspense>
      )}
    </div>
  );
});

SnbpEligibleView.displayName = 'SnbpEligibleView';
export default SnbpEligibleView;
