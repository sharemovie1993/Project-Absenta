import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sparkles,
  Users,
  CheckCircle2,
  AlertTriangle,
  Award,
  Search,
  Calendar,
  Wand2,
  ShieldCheck,
  Eye,
  Save,
  Lock,
  Unlock,
  RefreshCw,
  Camera,
  X,
  Power,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { kaihApi, type KaihMonitoringStudentRow } from '@/api/kaih.api';
import { getKelasList } from '@/api/academic/kelas.api';
import { ModuleFinalizationBar } from '@/components/rapor/shared/ModuleFinalizationBar';
import { useAcademicContext } from '@/hooks/useAcademicContext';
import { useJenjang } from '@/hooks/useJenjang';
import { Button, Modal } from '@/components/ui';
import { cn } from '@/lib/utils';

export interface KaihMonitoringViewProps {
  isEmbedded?: boolean;
  lockedKelasId?: string;
  lockedKelasName?: string;
  readOnly?: boolean;
}

const ROMAN_TINGKAT: Record<number, string> = {
  1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI',
  7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X', 11: 'XI', 12: 'XII', 13: 'XIII',
};

function getTodayWib(): string {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowWib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const PREDIKAT_BADGE: Record<string, string> = {
  A: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  B: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  C: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  D: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
};

export const KaihMonitoringView: React.FC<KaihMonitoringViewProps> = ({
  isEmbedded = false,
  lockedKelasId,
  lockedKelasName,
  readOnly = false,
}) => {
  const queryClient = useQueryClient();
  const academic = useAcademicContext();
  const { jenjang, tingkatList } = useJenjang();

  const [selectedTingkat, setSelectedTingkat] = useState<string>('');
  const [selectedKelasId, setSelectedKelasId] = useState<string>(lockedKelasId || '');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayWib());
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeStudent, setActiveStudent] = useState<KaihMonitoringStudentRow | null>(null);

  // Program Activation Config (Toggle Aktif/Nonaktif + Periode Ramadhan/Semester + Wajib Foto)
  const { data: programConfig } = useQuery({
    queryKey: ['kaih-program-config'],
    queryFn: () => kaihApi.getConfig(),
    staleTime: 60 * 1000,
  });

  const [cfgActive, setCfgActive] = useState(false);
  const [cfgLabel, setCfgLabel] = useState('Gerakan 7 Kebiasaan Anak Indonesia Hebat');
  const [cfgStart, setCfgStart] = useState('');
  const [cfgEnd, setCfgEnd] = useState('');
  const [cfgRequirePhoto, setCfgRequirePhoto] = useState(false);
  const [cfgTargetTingkat, setCfgTargetTingkat] = useState<string[]>([]);
  const [showScheduleConfig, setShowScheduleConfig] = useState(false);

  useEffect(() => {
    if (!programConfig) return;
    setCfgActive(Boolean(programConfig.is_active));
    setCfgLabel(programConfig.program_label || 'Gerakan 7 Kebiasaan Anak Indonesia Hebat');
    setCfgStart(programConfig.start_date || '');
    setCfgEnd(programConfig.end_date || '');
    setCfgRequirePhoto(Boolean(programConfig.require_photo));
    setCfgTargetTingkat(Array.isArray(programConfig.target_tingkat) ? programConfig.target_tingkat : []);
  }, [programConfig]);

  const updateConfigMutation = useMutation({
    mutationFn: (override?: Partial<{ is_active: boolean; program_label: string; start_date: string | null; end_date: string | null; require_photo: boolean; target_tingkat: string[] }>) =>
      kaihApi.updateConfig({
        is_active: override?.is_active ?? cfgActive,
        program_label: override?.program_label ?? cfgLabel,
        start_date: override?.start_date !== undefined ? override.start_date : (cfgStart || null),
        end_date: override?.end_date !== undefined ? override.end_date : (cfgEnd || null),
        require_photo: override?.require_photo ?? cfgRequirePhoto,
        target_tingkat: override?.target_tingkat ?? cfgTargetTingkat,
      }),
    onSuccess: (res) => {
      toast.success(res.message || 'Pengaturan program 7 KAIH berhasil disimpan');
      queryClient.invalidateQueries({ queryKey: ['kaih-program-config'] });
      queryClient.invalidateQueries({ queryKey: ['school-phase'] });
      queryClient.invalidateQueries({ queryKey: ['kaih-monitoring'] });
      queryClient.invalidateQueries({ queryKey: ['kaih-my-journal'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan pengaturan 7 KAIH');
    },
  });

  // Sync lockedKelasId when prop updates (e.g. Wali Kelas dashboard resolves homeroom)
  useEffect(() => {
    if (lockedKelasId) {
      setSelectedKelasId(lockedKelasId);
    }
  }, [lockedKelasId]);

  const effectiveTpId = academic.selectedTahunPelajaran || academic.activeYear?.id;
  const effectiveSemId = academic.selectedSemester || academic.activeSemester?.id;
  const effectiveKelasId = lockedKelasId || selectedKelasId || undefined;

  const { data: kelasRes } = useQuery({
    queryKey: ['kaih-kelas-list', effectiveTpId],
    queryFn: () => getKelasList({ limit: 200, tahun_pelajaran_id: effectiveTpId } as any),
    enabled: !lockedKelasId,
    staleTime: 5 * 60 * 1000,
  });

  const kelasOptions = useMemo(() => {
    const raw = ((kelasRes as any)?.data || kelasRes || []) as any[];
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((k) => !selectedTingkat || String(k.tingkat) === selectedTingkat)
      .sort((a, b) => String(a.nama_kelas || '').localeCompare(String(b.nama_kelas || '')));
  }, [kelasRes, selectedTingkat]);

  const {
    data: monitoring,
    isLoading,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: [
      'kaih-monitoring',
      effectiveTpId,
      effectiveSemId,
      effectiveKelasId,
      selectedTingkat,
      selectedDate,
      searchTerm,
    ],
    queryFn: () =>
      kaihApi.getMonitoring({
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
        kelas_id: effectiveKelasId,
        tingkat: !lockedKelasId && selectedTingkat ? selectedTingkat : undefined,
        tanggal: selectedDate,
        search: searchTerm.trim() || undefined,
      }),
    staleTime: 30 * 1000,
  });

  const verifyMutation = useMutation({
    mutationFn: (payload: { jurnal_ids: string[]; verified: boolean }) => kaihApi.verifyEntries(payload),
    onSuccess: () => {
      toast.success('Status verifikasi diperbarui');
      queryClient.invalidateQueries({ queryKey: ['kaih-monitoring'] });
      queryClient.invalidateQueries({ queryKey: ['kaih-student-detail'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal memperbarui verifikasi');
    },
  });

  const autoGenerateMutation = useMutation({
    mutationFn: () =>
      kaihApi.autoGenerateNarratives({
        kelas_id: effectiveKelasId,
        tahun_pelajaran_id: effectiveTpId,
        semester_id: effectiveSemId,
      }),
    onSuccess: (res) => {
      toast.success(res.message || `Berhasil menyusun narasi untuk ${res.data.generated} siswa`);
      queryClient.invalidateQueries({ queryKey: ['kaih-monitoring'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyusun narasi otomatis');
    },
  });

  return (
    <div className={cn('space-y-4', !isEmbedded && 'p-4 sm:p-6')}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Kokurikuler · 7 Kebiasaan Anak Indonesia Hebat</span>
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Monitoring 7 KAIH {lockedKelasName ? `· Kelas ${lockedKelasName}` : `· Jenjang ${jenjang}`}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau kepatuhan jurnal harian siswa, verifikasi capaian, dan susun narasi Kokurikuler Rapor secara realtime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-8.5 px-3 text-xs gap-1.5"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
          {!readOnly && (
            <Button
              type="button"
              size="sm"
              onClick={() => autoGenerateMutation.mutate()}
              disabled={autoGenerateMutation.isPending}
              className="h-8.5 px-3.5 text-xs font-bold gap-1.5"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{autoGenerateMutation.isPending ? 'Menyusun...' : 'Auto-Susun Narasi Rapor'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Banner Aktivasi & Periode Program 7 KAIH (Toggle Ramadhan / Insidental) */}
      <div
        className={cn(
          'rounded-2xl border p-4 transition-colors space-y-3',
          programConfig?.effectively_open
            ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
            : 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/70'
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                'w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
                programConfig?.effectively_open
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-500 text-white'
              )}
            >
              <Power className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Status Program: {programConfig?.effectively_open ? 'AKTIF (Tampil di Dashboard Siswa)' : 'NONAKTIF (Tersembunyi di Siswa)'}
                </span>
                {programConfig?.is_active && !programConfig?.is_within_schedule && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                    Di luar rentang tanggal
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {programConfig?.program_label || 'Gerakan 7 Kebiasaan Anak Indonesia Hebat'}
                {programConfig?.start_date || programConfig?.end_date
                  ? ` · Periode ${programConfig.start_date || '...'} s.d. ${programConfig.end_date || '...'}`
                  : ' · Tanpa batasan tanggal (manual on/off)'}
                {programConfig?.target_tingkat && programConfig.target_tingkat.length > 0
                  ? ` · Target: Tingkat ${programConfig.target_tingkat.map((t) => ROMAN_TINGKAT[Number(t)] || t).join(', ')}`
                  : ' · Target: Semua Tingkat'}
                {programConfig?.require_photo ? ' · Wajib Foto Bukti' : ''}
              </p>
            </div>
          </div>

          {!lockedKelasId && !readOnly && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowScheduleConfig((v) => !v)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
              >
                {showScheduleConfig ? 'Tutup Jadwal' : 'Atur Periode'}
              </button>
              <button
                type="button"
                disabled={updateConfigMutation.isPending}
                onClick={() => {
                  const next = !cfgActive;
                  setCfgActive(next);
                  updateConfigMutation.mutate({ is_active: next });
                }}
                className={cn(
                  'h-8 px-3.5 rounded-lg text-[11px] font-extrabold text-white transition-colors inline-flex items-center gap-1.5',
                  cfgActive
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                )}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{cfgActive ? 'Nonaktifkan KAIH' : 'Aktifkan KAIH'}</span>
              </button>
            </div>
          )}
        </div>

        {!lockedKelasId && !readOnly && showScheduleConfig && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="sm:col-span-2">
              <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Nama / Momentum Program
              </label>
              <input
                type="text"
                value={cfgLabel}
                onChange={(e) => setCfgLabel(e.target.value)}
                placeholder="Contoh: 7 KAIH Ramadhan 1447 H"
                className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Tanggal Mulai (Opsional)
              </label>
              <input
                type="date"
                value={cfgStart}
                onChange={(e) => setCfgStart(e.target.value)}
                className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Tanggal Selesai (Opsional)
              </label>
              <input
                type="date"
                value={cfgEnd}
                onChange={(e) => setCfgEnd(e.target.value)}
                className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 space-y-1.5 pt-1">
              <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block">
                Target Tingkat Sasaran · Jenjang {jenjang} (Kosongkan untuk Semua Tingkat)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCfgTargetTingkat([])}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors',
                    cfgTargetTingkat.length === 0
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  )}
                >
                  Semua Tingkat
                </button>
                {tingkatList.map((t) => {
                  const key = String(t);
                  const active = cfgTargetTingkat.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        setCfgTargetTingkat((prev) =>
                          prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
                        )
                      }
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors',
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                      )}
                    >
                      Tingkat {ROMAN_TINGKAT[t] || key} (Kelas {t})
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={cfgRequirePhoto}
                  onChange={(e) => setCfgRequirePhoto(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-indigo-600"
                />
                <span>Wajibkan siswa melampirkan minimal 1 foto bukti saat mengisi jurnal</span>
              </label>
              <Button
                type="button"
                size="sm"
                onClick={() => updateConfigMutation.mutate(undefined)}
                disabled={updateConfigMutation.isPending}
                className="h-8 px-3.5 text-xs font-bold gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Pengaturan</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {/* Tahun Pelajaran */}
          <select
            value={effectiveTpId || ''}
            onChange={(e) => academic.handleTpChange(e.target.value)}
            className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            {academic.tpOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                TP {opt.label}
              </option>
            ))}
          </select>

          {/* Semester */}
          <select
            value={effectiveSemId || ''}
            onChange={(e) => academic.handleSemesterChange(e.target.value)}
            className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            {academic.semesterOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {/* Tanggal */}
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="w-full h-9 pl-8 pr-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
            />
          </div>

          {/* Tingkat & Kelas (if not locked by Wali Kelas) */}
          {!lockedKelasId ? (
            <>
              <select
                value={selectedTingkat}
                onChange={(e) => {
                  setSelectedTingkat(e.target.value);
                  setSelectedKelasId('');
                }}
                className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="">Semua Tingkat ({jenjang})</option>
                {tingkatList.map((t) => (
                  <option key={t} value={String(t)}>
                    Tingkat {ROMAN_TINGKAT[t] || t} (Kelas {t})
                  </option>
                ))}
              </select>

              <select
                value={selectedKelasId}
                onChange={(e) => setSelectedKelasId(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="">Semua Kelas</option>
                {kelasOptions.map((k: any) => (
                  <option key={k.id} value={k.id}>
                    {k.nama_kelas}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <div className="lg:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama atau NIS siswa..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
              />
            </div>
          )}
        </div>

        {!lockedKelasId && (
          <div className="mt-2.5 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama siswa, NIS, atau kelas..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
            />
          </div>
        )}

        {!readOnly && effectiveKelasId && effectiveTpId && effectiveSemId && (
          <ModuleFinalizationBar
            className="mt-3"
            moduleKey="KAIH"
            scopeKey={effectiveKelasId}
            tahunPelajaranId={effectiveTpId}
            semesterId={effectiveSemId}
            kelasId={effectiveKelasId}
            entityLabel={`7 KAIH (${lockedKelasName || kelasOptions.find((k: any) => k.id === effectiveKelasId)?.nama_kelas || 'Kelas'})`}
          />
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span>Total Siswa</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {monitoring?.kpi.total_siswa ?? 0}
          </div>
          <p className="text-[10.5px] text-slate-400 mt-0.5">Terdaftar pada konteks akademik</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span>Isi Tanggal Ini</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            {monitoring?.kpi.sudah_isi_hari_ini ?? 0}
            <span className="text-xs font-bold text-slate-400 ml-1.5">
              ({monitoring?.kpi.persentase_hari_ini ?? 0}%)
            </span>
          </div>
          <p className="text-[10.5px] text-slate-400 mt-0.5">Tanggal {selectedDate}</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span>Rata-Rata Skor</span>
            <Award className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {monitoring?.kpi.rata_skor_semester ?? 0}
            <span className="text-xs font-bold text-slate-400 ml-1">/ 7</span>
          </div>
          <p className="text-[10.5px] text-slate-400 mt-0.5">
            {monitoring?.kpi.total_terverifikasi ?? 0} entri terverifikasi
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span>Perlu Perhatian</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
            {monitoring?.kpi.perlu_perhatian ?? 0}
          </div>
          <p className="text-[10.5px] text-slate-400 mt-0.5">Belum isi / capaian &lt; 55%</p>
        </div>
      </div>

      {/* Breakdown 7 Kebiasaan */}
      {monitoring && monitoring.habit_breakdown.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Capaian Per Kebiasaan (Semester Aktif)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {monitoring.habit_breakdown.map((h) => (
              <div
                key={h.key}
                className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-2.5 text-center space-y-1.5"
              >
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                  {h.shortLabel}
                </div>
                <div className="text-base font-extrabold text-indigo-600 dark:text-indigo-400">
                  {h.persentase}%
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${h.persentase}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabel Monitoring Siswa */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Siswa</th>
                <th className="py-3 px-3">Kelas</th>
                <th className="py-3 px-3 text-center">Status ({selectedDate})</th>
                <th className="py-3 px-3 text-center">Hari Terisi</th>
                <th className="py-3 px-3 text-center">Rata Skor</th>
                <th className="py-3 px-3 text-center">Predikat</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Memuat data monitoring 7 KAIH...
                  </td>
                </tr>
              ) : !monitoring || monitoring.students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Tidak ada data siswa yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                monitoring.students.map((s) => (
                  <tr
                    key={s.siswa_id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{s.nama_siswa}</div>
                      <div className="text-[10.5px] text-slate-400 font-mono">NIS {s.nis}</div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700 dark:text-slate-300">
                      {s.nama_kelas}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {s.isi_hari_ini ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-[11px]">
                            {s.skor_hari_ini}/7
                          </span>
                          {(s.today_photo_count ?? 0) > 0 && (
                            <span
                              title={`${s.today_photo_count} foto bukti terlampir`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-bold text-[10px]"
                            >
                              <Camera className="w-2.5 h-2.5" />
                              {s.today_photo_count}
                            </span>
                          )}
                          {!readOnly && s.today_jurnal_id && (
                            <button
                              type="button"
                              onClick={() =>
                                verifyMutation.mutate({
                                  jurnal_ids: [s.today_jurnal_id!],
                                  verified: !s.today_verified,
                                })
                              }
                              title={s.today_verified ? 'Batalkan verifikasi' : 'Verifikasi entri hari ini'}
                              className={cn(
                                'p-1 rounded-lg border transition-colors',
                                s.today_verified
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 hover:text-emerald-600 hover:border-emerald-300'
                              )}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Belum isi</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-700 dark:text-slate-200">
                      {s.total_hari_isi} hr
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="font-extrabold text-slate-900 dark:text-white">{s.rata_skor}</span>
                      <span className="text-[10px] text-slate-400 ml-1">({s.persentase_capaian}%)</span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={cn(
                          'inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full border font-extrabold text-[11px]',
                          PREDIKAT_BADGE[s.predikat] || 'bg-slate-50 text-slate-500 border-slate-200'
                        )}
                      >
                        {s.predikat}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setActiveStudent(s)}
                        className="h-7.5 px-2.5 text-[11px] font-bold gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Detail & Rapor</span>
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detail & Edit Narasi Kokurikuler Rapor */}
      {activeStudent && (
        <KaihStudentDetailModal
          student={activeStudent}
          tahunPelajaranId={effectiveTpId}
          semesterId={effectiveSemId}
          readOnly={readOnly}
          onClose={() => setActiveStudent(null)}
        />
      )}
    </div>
  );
};

interface KaihStudentDetailModalProps {
  student: KaihMonitoringStudentRow;
  tahunPelajaranId?: string;
  semesterId?: string;
  readOnly?: boolean;
  onClose: () => void;
}

const KaihStudentDetailModal: React.FC<KaihStudentDetailModalProps> = ({
  student,
  tahunPelajaranId,
  semesterId,
  readOnly = false,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const [predikat, setPredikat] = useState<'A' | 'B' | 'C' | 'D'>(
    (['A', 'B', 'C', 'D'].includes(student.predikat) ? student.predikat : 'B') as 'A' | 'B' | 'C' | 'D'
  );
  const [deskripsiRapor, setDeskripsiRapor] = useState(student.deskripsi_rapor || '');
  const [catatanWali, setCatatanWali] = useState(student.catatan_wali || '');
  const [isLocked, setIsLocked] = useState(student.is_locked);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; label: string } | null>(null);

  const habitLabelMap: Record<string, string> = {
    bangun_pagi: 'Bangun Pagi',
    beribadah: 'Beribadah',
    berolahraga: 'Berolahraga',
    makan_sehat: 'Makan Sehat',
    gemar_belajar: 'Gemar Belajar',
    bermasyarakat: 'Bermasyarakat',
    tidur_cepat: 'Tidur Cepat',
  };

  const { data, isLoading } = useQuery({
    queryKey: ['kaih-student-detail', student.siswa_id, tahunPelajaranId, semesterId],
    queryFn: () =>
      kaihApi.getStudentDetail(student.siswa_id, {
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
      }),
  });

  useEffect(() => {
    if (!data?.rekap) return;
    setPredikat(data.rekap.predikat || 'B');
    setDeskripsiRapor(data.rekap.deskripsi_rapor || '');
    setCatatanWali(data.rekap.catatan_wali || '');
    setIsLocked(Boolean(data.rekap.is_locked));
  }, [data]);

  const saveRekapMutation = useMutation({
    mutationFn: () =>
      kaihApi.saveRekap({
        siswa_id: student.siswa_id,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        predikat,
        deskripsi_rapor: deskripsiRapor,
        catatan_wali: catatanWali,
        is_locked: isLocked,
      }),
    onSuccess: () => {
      toast.success('Rekap & Narasi Kokurikuler 7 KAIH berhasil disimpan');
      queryClient.invalidateQueries({ queryKey: ['kaih-monitoring'] });
      queryClient.invalidateQueries({ queryKey: ['kaih-student-detail'] });
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan rekap 7 KAIH');
    },
  });

  const verifyEntryMutation = useMutation({
    mutationFn: (payload: { jurnal_ids: string[]; verified: boolean }) => kaihApi.verifyEntries(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kaih-student-detail'] });
      queryClient.invalidateQueries({ queryKey: ['kaih-monitoring'] });
    },
  });

  return (
    <Modal isOpen onClose={onClose} size="3xl" className="p-0 overflow-hidden rounded-2xl">
      <div className="bg-white dark:bg-slate-900 flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Detail 7 KAIH · {student.nama_siswa}
            </h3>
            <p className="text-[11px] text-slate-500">
              NIS {student.nis} · Kelas {student.nama_kelas}
            </p>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Edit Rekap & Narasi Rapor */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Narasi Kokurikuler Rapor (Realtime)
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setIsLocked((v) => !v)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors',
                    isLocked
                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                      : 'bg-white text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                  )}
                >
                  {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  <span>{isLocked ? 'Terkunci (Manual Final)' : 'Auto-Update Aktif'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                  Predikat Semester
                </label>
                <select
                  value={predikat}
                  disabled={readOnly}
                  onChange={(e) => setPredikat(e.target.value as 'A' | 'B' | 'C' | 'D')}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold disabled:opacity-70"
                >
                  <option value="A">A — Sangat Baik</option>
                  <option value="B">B — Baik</option>
                  <option value="C">C — Cukup</option>
                  <option value="D">D — Perlu Bimbingan</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                  Catatan Wali Kelas (Tampil di Dashboard Siswa)
                </label>
                <input
                  type="text"
                  value={catatanWali}
                  readOnly={readOnly}
                  onChange={(e) => setCatatanWali(e.target.value)}
                  placeholder="Apresiasi atau arahan singkat untuk siswa..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Deskripsi Kokurikuler Rapor
              </label>
              <textarea
                rows={3}
                value={deskripsiRapor}
                readOnly={readOnly}
                onChange={(e) => setDeskripsiRapor(e.target.value)}
                placeholder="Narasi capaian 7 Kebiasaan Anak Indonesia Hebat untuk rapor..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs leading-relaxed"
              />
            </div>
          </div>

          {/* Riwayat Jurnal Harian Siswa */}
          <div className="space-y-2">
            <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Riwayat Jurnal Harian ({data?.entries?.length ?? 0} entri terakhir)
            </h4>
            {isLoading ? (
              <div className="py-6 text-center text-slate-400">Memuat riwayat jurnal...</div>
            ) : !data?.entries || data.entries.length === 0 ? (
              <div className="py-6 text-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                Siswa belum mengisi jurnal 7 KAIH pada semester ini.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {data.entries.map((entry) => {
                  const photoEntries =
                    entry.foto_bukti_json && typeof entry.foto_bukti_json === 'object'
                      ? Object.entries(entry.foto_bukti_json).filter(([, u]) => Boolean(u))
                      : [];
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-slate-900 dark:text-white">{entry.tanggal}</span>
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[10.5px]">
                              Skor {entry.skor_harian}/7
                            </span>
                            {photoEntries.length > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-bold text-[10px]">
                                <Camera className="w-3 h-3" />
                                {photoEntries.length} foto
                              </span>
                            )}
                          </div>
                          {entry.catatan_siswa && (
                            <p className="text-[11px] text-slate-500 italic">"{entry.catatan_siswa}"</p>
                          )}
                        </div>

                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              verifyEntryMutation.mutate({
                                jurnal_ids: [entry.id],
                                verified: !entry.verified_by_walas,
                              })
                            }
                            className={cn(
                              'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors',
                              entry.verified_by_walas
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                            )}
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>{entry.verified_by_walas ? 'Terverifikasi' : 'Verifikasi'}</span>
                          </button>
                        )}
                      </div>

                      {photoEntries.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {photoEntries.map(([habitKey, url]) => {
                            const label = `${habitLabelMap[habitKey] || habitKey} (${entry.tanggal})`;
                            return (
                              <button
                                key={habitKey}
                                type="button"
                                onClick={() => setLightboxPhoto({ url, label })}
                                className="group relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0"
                                title={label}
                              >
                                <img
                                  src={url}
                                  alt={label}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <span className="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[9px] font-bold px-1 py-0.5 truncate">
                                  {habitLabelMap[habitKey] || habitKey}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="h-8 px-3 text-xs">
            Tutup
          </Button>
          {!readOnly && (
            <Button
              type="button"
              size="sm"
              onClick={() => saveRekapMutation.mutate()}
              disabled={saveRekapMutation.isPending}
              className="h-8 px-4 text-xs font-bold gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saveRekapMutation.isPending ? 'Menyimpan...' : 'Simpan Rekap Rapor'}</span>
            </Button>
          )}
        </div>
      </div>

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                Foto Bukti · {lightboxPhoto.label}
              </span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.label}
              className="w-full max-h-[78vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
    </Modal>
  );
};
