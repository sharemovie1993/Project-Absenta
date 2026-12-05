import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Layers,
  CheckCircle2,
  Clock,
  AlertCircle,
  Camera,
  Send,
  Trash2,
  UserCheck,
  Award,
  BookOpen,
  Calendar,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { p5Api, P5_TAHAP_LIST, type P5TahapType } from '@/api/p5.api';
import { parseProjekMetadata } from '@/pages/rapor/components/p5/p5Constants';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

const KUALIFIKASI_BADGE: Record<string, { label: string; cls: string }> = {
  SB: {
    label: 'Sangat Berkembang (SB)',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
  BSH: {
    label: 'Berkembang Sesuai Harapan (BSH)',
    cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  },
  MB: {
    label: 'Mulai Berkembang (MB)',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  BB: {
    label: 'Belum Berkembang (BB)',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  },
};

function getTodayWib(): string {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return nowWib.toISOString().slice(0, 10);
}

export const SiswaP5Tab: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [tahap, setTahap] = useState<P5TahapType>('AKSI');
  const [tanggal, setTanggal] = useState<string>(() => getTodayWib());
  const [judulAktivitas, setJudulAktivitas] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [refleksi, setRefleksi] = useState('');
  const [fotoUrl, setFotoUrl] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['p5-student-dashboard'],
    queryFn: () => p5Api.getStudentDashboard(),
    staleTime: 60 * 1000,
  });

  const projects = data?.projects || [];

  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const activeMeta = useMemo(
    () => (activeProject ? parseProjekMetadata(activeProject.deskripsi) : null),
    [activeProject]
  );

  const submitMutation = useMutation({
    mutationFn: () => {
      if (!activeProject) throw new Error('Projek P5 belum dipilih');
      return p5Api.createStudentJurnal({
        projek_id: activeProject.id,
        tanggal,
        tahap,
        judul_aktivitas: judulAktivitas,
        deskripsi,
        refleksi_siswa: refleksi || null,
        foto_bukti_url: fotoUrl || null,
      });
    },
    onSuccess: (res) => {
      toast.success(res.message || 'Jurnal proses P5 berhasil dikirim!');
      setJudulAktivitas('');
      setDeskripsi('');
      setRefleksi('');
      setFotoUrl('');
      queryClient.invalidateQueries({ queryKey: ['p5-student-dashboard'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengirim jurnal P5');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => p5Api.deleteStudentJurnal(id),
    onSuccess: () => {
      toast.success('Jurnal P5 dihapus');
      queryClient.invalidateQueries({ queryKey: ['p5-student-dashboard'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menghapus jurnal P5');
    },
  });

  const handlePhotoSelect = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar (JPG/PNG/WebP).');
      return;
    }
    try {
      setUploadingPhoto(true);
      const url = await p5Api.uploadPhoto(file);
      setFotoUrl(url);
      toast.success('Foto bukti karya berhasil diunggah!');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengunggah foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-xs text-slate-400">
        Memuat Workspace Projek P5 Anda...
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
          <Layers className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
          Belum Ada Projek P5 Aktif untuk Kelas Anda
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Projek Penguatan Profil Pelajar Pancasila (P5) akan otomatis tampil di sini begitu tim Kurikulum / Koordinator P5 mengaktifkannya untuk tingkat kelas Anda.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 p-5 text-white shadow-md">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Projek Penguatan Profil Pelajar Pancasila (P5)</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
              {activeProject?.judul}
            </h2>
            <p className="text-xs text-white/85 max-w-2xl">
              {activeMeta?.deskripsi || 'Dokumentasikan proses pengerjaan projek, unggah foto bukti karya, dan pantau capaian dimensi P5 Anda.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <div className="rounded-xl bg-white/15 backdrop-blur px-3.5 py-2 text-center">
              <div className="text-lg font-extrabold">{activeProject?.jurnal.length ?? 0}</div>
              <p className="text-[10px] font-semibold text-white/85">Jurnal Proses</p>
            </div>
            <div className="rounded-xl bg-white/15 backdrop-blur px-3.5 py-2 text-center">
              <div className="text-lg font-extrabold">
                {activeProject?.completed_phases.length ?? 0}/5
              </div>
              <p className="text-[10px] font-semibold text-white/85">Tahap Projek</p>
            </div>
            <div className="rounded-xl bg-white/15 backdrop-blur px-3.5 py-2 text-center">
              <div className="text-lg font-extrabold">{activeProject?.nilai.length ?? 0}</div>
              <p className="text-[10px] font-semibold text-white/85">Dimensi Dinilai</p>
            </div>
          </div>
        </div>

        {/* Selector Projek jika > 1 */}
        {projects.length > 1 && (
          <div className="mt-4 pt-3 border-t border-white/15 flex flex-wrap gap-2">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProjectId(p.id)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-all',
                  p.id === activeProject?.id
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'bg-white/15 text-white hover:bg-white/25'
                )}
              >
                {p.judul}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Info Tim Fasilitator & Progress 5 Tahap P5 */}
      {activeProject && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Alur 5 Tahap Projek P5
              </h3>
              {(activeProject.tanggal_mulai || activeProject.tanggal_selesai) && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Calendar className="w-3.5 h-3.5" />
                  {activeProject.tanggal_mulai || '...'} s.d. {activeProject.tanggal_selesai || '...'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {P5_TAHAP_LIST.map((t) => {
                const done = activeProject.completed_phases.includes(t.key);
                return (
                  <div
                    key={t.key}
                    className={cn(
                      'rounded-xl border p-2.5 text-center space-y-1',
                      done
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                    )}
                  >
                    <div className="flex items-center justify-center">
                      <CheckCircle2
                        className={cn(
                          'w-4 h-4',
                          done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'
                        )}
                      />
                    </div>
                    <div className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100">
                      {t.shortLabel}
                    </div>
                    <p className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-tight">
                      {t.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              <span>Guru Fasilitator Kelas</span>
            </div>
            {activeProject.fasilitator.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada fasilitator ter-plot untuk kelas Anda.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {activeProject.fasilitator.map((f) => (
                  <span
                    key={f.id}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold"
                  >
                    {f.nama_guru}
                  </span>
                ))}
              </div>
            )}
            {activeMeta?.tema && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                <strong className="text-slate-800 dark:text-white">Tema:</strong> {activeMeta.tema}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Form Kirim Jurnal Proses & Bukti Karya */}
      {activeProject && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <BookOpen className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Kirim Jurnal Proses & Bukti Karya P5
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Tahap Projek
              </label>
              <select
                value={tahap}
                onChange={(e) => setTahap(e.target.value as P5TahapType)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                {P5_TAHAP_LIST.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Tanggal Kegiatan
              </label>
              <input
                type="date"
                value={tanggal}
                max={getTodayWib()}
                onChange={(e) => e.target.value && setTanggal(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Judul Aktivitas / Progres
              </label>
              <input
                type="text"
                maxLength={160}
                value={judulAktivitas}
                onChange={(e) => setJudulAktivitas(e.target.value)}
                placeholder="Contoh: Diskusi kelompok & pembuatan prototipe"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Deskripsi Kegiatan & Peran Saya
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                placeholder="Jelaskan kegiatan yang dilakukan bersama tim dan kontribusimu..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                Refleksi Diri (Opsional)
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={refleksi}
                onChange={(e) => setRefleksi(e.target.value)}
                placeholder="Hal baru apa yang kamu pelajari atau tantangan yang berhasil diatasi?"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              {fotoUrl ? (
                <div className="inline-flex items-center gap-2 p-1 pr-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setLightboxUrl(fotoUrl)}
                    className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shrink-0"
                  >
                    <img src={fotoUrl} alt="Bukti Karya P5" className="w-full h-full object-cover" />
                  </button>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    Foto bukti siap dikirim
                  </span>
                  <button
                    type="button"
                    onClick={() => setFotoUrl('')}
                    className="p-0.5 rounded-full hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer">
                  {uploadingPhoto ? (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  <span>{uploadingPhoto ? 'Mengunggah Foto...' : 'Lampirkan Foto Bukti Karya'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={uploadingPhoto}
                    onChange={(e) => {
                      handlePhotoSelect(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>

            <Button
              type="button"
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending || !judulAktivitas.trim() || !deskripsi.trim()}
              className="h-9 px-5 text-xs font-bold gap-2"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitMutation.isPending ? 'Mengirim...' : 'Kirim Jurnal P5'}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Riwayat Jurnal & Capaian Dimensi P5 */}
      {activeProject && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Timeline Jurnal */}
          <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Riwayat Jurnal Saya ({activeProject.jurnal.length})
            </h3>
            {activeProject.jurnal.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                Belum ada jurnal proses yang dikirim pada projek ini.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeProject.jurnal.map((j) => (
                  <div
                    key={j.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold">
                            {j.tahap}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400">{j.tanggal}</span>
                        </div>
                        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white mt-1">
                          {j.judul_aktivitas}
                        </h4>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {j.status_review === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Disetujui
                          </span>
                        )}
                        {j.status_review === 'REVISION' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10.5px] font-bold">
                            <AlertCircle className="w-3 h-3" /> Perlu Revisi
                          </span>
                        )}
                        {j.status_review === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10.5px] font-bold">
                            <Clock className="w-3 h-3" /> Menunggu Review
                          </span>
                        )}
                        {j.status_review !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => deleteMutation.mutate(j.id)}
                            title="Hapus jurnal"
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {j.deskripsi}
                    </p>

                    {j.refleksi_siswa && (
                      <p className="text-[11px] text-slate-500 italic bg-slate-50 dark:bg-slate-800/50 rounded-lg px-2.5 py-1.5">
                        Refleksi: "{j.refleksi_siswa}"
                      </p>
                    )}

                    {j.foto_bukti_url && (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(j.foto_bukti_url!)}
                        className="w-24 h-20 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 block"
                      >
                        <img
                          src={j.foto_bukti_url}
                          alt={j.judul_aktivitas}
                          className="w-full h-full object-cover hover:scale-105 transition-transform"
                        />
                      </button>
                    )}

                    {j.catatan_fasilitator && (
                      <div className="text-[11px] text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 rounded-lg p-2.5 border border-indigo-200 dark:border-indigo-800">
                        <strong>Catatan Fasilitator:</strong> {j.catatan_fasilitator}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Capaian Dimensi P5 (Live Rapor) */}
          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <Award className="w-4 h-4 text-emerald-600" />
              <span>Capaian Dimensi P5</span>
            </div>
            {activeProject.nilai.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                Penilaian dimensi P5 oleh fasilitator belum dipublikasikan.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeProject.nilai.map((n) => {
                  const badge = KUALIFIKASI_BADGE[n.kualifikasi] || {
                    label: n.kualifikasi,
                    cls: 'bg-slate-50 text-slate-600 border-slate-200',
                  };
                  return (
                    <div
                      key={n.id}
                      className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 p-3 space-y-1.5"
                    >
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {n.dimensi}
                      </div>
                      <div className="text-[11px] text-slate-500">{n.sub_elemen}</div>
                      <span
                        className={cn(
                          'inline-block px-2 py-0.5 rounded-full border text-[10.5px] font-extrabold',
                          badge.cls
                        )}
                      >
                        {badge.label}
                      </span>
                      {n.catatan_proses && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 pt-1 leading-relaxed">
                          {n.catatan_proses}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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
