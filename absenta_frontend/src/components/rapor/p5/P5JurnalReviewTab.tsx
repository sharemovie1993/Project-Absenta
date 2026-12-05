import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  Camera,
  X,
  RefreshCw,
  MessageSquare,
  Users,
  BookOpen,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { p5Api, P5_TAHAP_LIST, type P5JurnalItem, type P5ReviewStatus } from '@/api/p5.api';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

export interface P5JurnalReviewTabProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  projekId?: string;
  kelasId?: string;
  projekOptions?: Array<{ value: string; label: string }>;
  kelasOptions?: Array<{ value: string; label: string }>;
}

export const P5JurnalReviewTab: React.FC<P5JurnalReviewTabProps> = ({
  tahunPelajaranId,
  semesterId,
  projekId: initialProjekId,
  kelasId: initialKelasId,
  projekOptions = [],
  kelasOptions = [],
}) => {
  const queryClient = useQueryClient();
  const [selectedProjekId, setSelectedProjekId] = useState(initialProjekId || '');
  const [selectedKelasId, setSelectedKelasId] = useState(initialKelasId || '');
  const [selectedTahap, setSelectedTahap] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [search, setSearch] = useState('');
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const effectiveProjekId = selectedProjekId || initialProjekId || undefined;
  const effectiveKelasId = selectedKelasId || initialKelasId || undefined;

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      'p5-jurnal-review',
      tahunPelajaranId,
      semesterId,
      effectiveProjekId,
      effectiveKelasId,
      selectedTahap,
      selectedStatus,
      search,
    ],
    queryFn: () =>
      p5Api.getJurnalForReview({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        projek_id: effectiveProjekId,
        kelas_id: effectiveKelasId,
        tahap: selectedTahap || undefined,
        status_review: selectedStatus || undefined,
        search: search.trim() || undefined,
      }),
    staleTime: 30 * 1000,
  });

  const reviewMutation = useMutation({
    mutationFn: ({
      id,
      status_review,
      catatan_fasilitator,
    }: {
      id: string;
      status_review: P5ReviewStatus;
      catatan_fasilitator?: string;
    }) => p5Api.reviewJurnal(id, { status_review, catatan_fasilitator }),
    onSuccess: (res) => {
      toast.success(res.message || 'Review jurnal P5 tersimpan');
      queryClient.invalidateQueries({ queryKey: ['p5-jurnal-review'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan review');
    },
  });

  const handleReview = (item: P5JurnalItem, status: P5ReviewStatus) => {
    const note = notesMap[item.id] !== undefined ? notesMap[item.id] : item.catatan_fasilitator || '';
    reviewMutation.mutate({ id: item.id, status_review: status, catatan_fasilitator: note });
  };

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Total Jurnal</span>
            <BookOpen className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
            {data?.kpi.total ?? 0}
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Menunggu Review</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
            {data?.kpi.pending ?? 0}
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Disetujui</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            {data?.kpi.approved ?? 0}
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Perlu Revisi</span>
            <AlertCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
            {data?.kpi.revision ?? 0}
          </div>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Siswa Aktif</span>
            <Users className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
            {data?.kpi.unique_students ?? 0}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {projekOptions.length > 0 && (
            <select
              value={selectedProjekId}
              onChange={(e) => setSelectedProjekId(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="">Semua Projek P5</option>
              {projekOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
          {kelasOptions.length > 0 && (
            <select
              value={selectedKelasId}
              onChange={(e) => setSelectedKelasId(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="">Semua Kelas</option>
              {kelasOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
          <select
            value={selectedTahap}
            onChange={(e) => setSelectedTahap(e.target.value)}
            className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="">Semua Tahap</option>
            {P5_TAHAP_LIST.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="">Semua Status Review</option>
            <option value="PENDING">Menunggu Review</option>
            <option value="APPROVED">Disetujui</option>
            <option value="REVISION">Perlu Revisi</option>
          </select>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari siswa / judul..."
                className="w-full h-9 pl-8 pr-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="h-9 px-2.5"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            </Button>
          </div>
        </div>
      </div>

      {/* Daftar Jurnal Siswa */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400">Memuat jurnal proses P5 siswa...</div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-xs text-slate-400">
          Belum ada jurnal P5 siswa yang sesuai filter.
        </div>
      ) : (
        <div className="space-y-3">
          {data.items.map((item) => {
            const noteVal = notesMap[item.id] !== undefined ? notesMap[item.id] : item.catatan_fasilitator || '';
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {item.Siswa?.nama_siswa || 'Siswa'}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400">
                        NIS {item.Siswa?.nis || '-'}
                      </span>
                      {item.Kelas?.nama_kelas && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                          {item.Kelas.nama_kelas}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold">
                        {item.tahap}
                      </span>
                      <span className="text-[10.5px] text-slate-400">{item.tanggal}</span>
                    </div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white mt-1">
                      {item.judul_aktivitas}
                    </h4>
                    {item.Projek?.judul && (
                      <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                        Projek: {item.Projek.judul}
                      </p>
                    )}
                  </div>

                  <div>
                    {item.status_review === 'APPROVED' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Disetujui
                      </span>
                    )}
                    {item.status_review === 'REVISION' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                        <AlertCircle className="w-3.5 h-3.5" /> Perlu Revisi
                      </span>
                    )}
                    {item.status_review === 'PENDING' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                        <Clock className="w-3.5 h-3.5" /> Menunggu Review
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 space-y-1.5">
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {item.deskripsi}
                    </p>
                    {item.refleksi_siswa && (
                      <p className="text-[11px] text-slate-500 italic bg-slate-50 dark:bg-slate-800/50 rounded-lg px-2.5 py-1.5">
                        Refleksi siswa: "{item.refleksi_siswa}"
                      </p>
                    )}
                  </div>
                  {item.foto_bukti_url && (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(item.foto_bukti_url!)}
                      className="relative w-24 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 group"
                    >
                      <img
                        src={item.foto_bukti_url}
                        alt={item.judul_aktivitas}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute bottom-1 right-1 p-1 rounded-md bg-black/60 text-white">
                        <Camera className="w-3 h-3" />
                      </span>
                    </button>
                  )}
                </div>

                {/* Aksi Review Fasilitator */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative flex-1">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={noteVal}
                      onChange={(e) => setNotesMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder="Tulis umpan balik / catatan fasilitator..."
                      className="w-full h-8.5 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleReview(item, 'REVISION')}
                      className="h-8.5 px-3 text-xs font-bold text-rose-600 border-rose-200 hover:bg-rose-50"
                    >
                      Minta Revisi
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleReview(item, 'APPROVED')}
                      className="h-8.5 px-3.5 text-xs font-bold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Setujui</span>
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Foto */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800 dark:text-white">Foto Bukti Karya P5</span>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={lightboxUrl} alt="Bukti Karya P5" className="w-full max-h-[78vh] object-contain bg-slate-950" />
          </div>
        </div>
      )}
    </div>
  );
};
