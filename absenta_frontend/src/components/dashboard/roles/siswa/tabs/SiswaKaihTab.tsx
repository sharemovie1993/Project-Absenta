import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sunrise,
  HeartHandshake,
  Dumbbell,
  Salad,
  BookOpen,
  Users,
  Moon,
  Flame,
  CheckCircle2,
  Calendar,
  Award,
  Save,
  Sparkles,
  ShieldCheck,
  Camera,
  X,
  Loader2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { kaihApi, type KaihHabitKey } from '@/api/kaih.api';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

interface HabitConfig {
  key: KaihHabitKey;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  detailField?: 'jam_bangun' | 'catatan_ibadah' | 'catatan_olahraga' | 'catatan_makan' | 'catatan_belajar' | 'catatan_masyarakat' | 'jam_tidur';
  detailPlaceholder?: string;
  detailType?: 'time' | 'text';
}

const HABIT_ITEMS: HabitConfig[] = [
  {
    key: 'bangun_pagi',
    title: '1. Bangun Pagi',
    subtitle: 'Bangun lebih awal untuk memulai hari dengan bugar dan disiplin',
    icon: Sunrise,
    accentBg: 'bg-amber-50 dark:bg-amber-950/40',
    accentBorder: 'border-amber-300 dark:border-amber-700',
    accentText: 'text-amber-600 dark:text-amber-400',
    detailField: 'jam_bangun',
    detailPlaceholder: '05:00',
    detailType: 'time',
  },
  {
    key: 'beribadah',
    title: '2. Beribadah',
    subtitle: 'Melaksanakan ibadah sesuai agama dan keyakinan secara rutin',
    icon: HeartHandshake,
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    accentBorder: 'border-emerald-300 dark:border-emerald-700',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    detailField: 'catatan_ibadah',
    detailPlaceholder: 'Contoh: Sholat 5 waktu & tadarus / Doa pagi',
    detailType: 'text',
  },
  {
    key: 'berolahraga',
    title: '3. Berolahraga',
    subtitle: 'Aktivitas fisik teratur agar tubuh sehat, kuat, dan berenergi',
    icon: Dumbbell,
    accentBg: 'bg-sky-50 dark:bg-sky-950/40',
    accentBorder: 'border-sky-300 dark:border-sky-700',
    accentText: 'text-sky-600 dark:text-sky-400',
    detailField: 'catatan_olahraga',
    detailPlaceholder: 'Contoh: Lari pagi 15 menit / Senam / Push-up',
    detailType: 'text',
  },
  {
    key: 'makan_sehat',
    title: '4. Makan Sehat & Bergizi',
    subtitle: 'Mengonsumsi makanan bergizi seimbang & cukup minum air putih',
    icon: Salad,
    accentBg: 'bg-lime-50 dark:bg-lime-950/40',
    accentBorder: 'border-lime-300 dark:border-lime-700',
    accentText: 'text-lime-600 dark:text-lime-400',
    detailField: 'catatan_makan',
    detailPlaceholder: 'Contoh: Sarapan sayur, lauk protein, & air putih',
    detailType: 'text',
  },
  {
    key: 'gemar_belajar',
    title: '5. Gemar Belajar',
    subtitle: 'Membaca buku, mengulang pelajaran, atau belajar hal baru',
    icon: BookOpen,
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    accentBorder: 'border-indigo-300 dark:border-indigo-700',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    detailField: 'catatan_belajar',
    detailPlaceholder: 'Contoh: Review materi mapel 30 menit / Baca buku',
    detailType: 'text',
  },
  {
    key: 'bermasyarakat',
    title: '6. Bermasyarakat',
    subtitle: 'Membantu orang tua, peduli lingkungan, atau gotong royong',
    icon: Users,
    accentBg: 'bg-violet-50 dark:bg-violet-950/40',
    accentBorder: 'border-violet-300 dark:border-violet-700',
    accentText: 'text-violet-600 dark:text-violet-400',
    detailField: 'catatan_masyarakat',
    detailPlaceholder: 'Contoh: Membantu merapikan rumah / Piket kelas',
    detailType: 'text',
  },
  {
    key: 'tidur_cepat',
    title: '7. Tidur Cepat',
    subtitle: 'Beristirahat tepat waktu agar cukup tidur dan siap esok hari',
    icon: Moon,
    accentBg: 'bg-slate-100 dark:bg-slate-800/70',
    accentBorder: 'border-slate-300 dark:border-slate-600',
    accentText: 'text-slate-700 dark:text-slate-300',
    detailField: 'jam_tidur',
    detailPlaceholder: '21:30',
    detailType: 'time',
  },
];

function getTodayWib(): string {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowWib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SiswaKaihTab: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayWib());

  const [habits, setHabits] = useState<Record<KaihHabitKey, boolean>>({
    bangun_pagi: false,
    beribadah: false,
    berolahraga: false,
    makan_sehat: false,
    gemar_belajar: false,
    bermasyarakat: false,
    tidur_cepat: false,
  });

  const [details, setDetails] = useState({
    jam_bangun: '',
    catatan_ibadah: '',
    catatan_olahraga: '',
    catatan_makan: '',
    catatan_belajar: '',
    catatan_masyarakat: '',
    jam_tidur: '',
    catatan_siswa: '',
  });

  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; label: string } | null>(null);

  const { data: programConfig } = useQuery({
    queryKey: ['kaih-program-config'],
    queryFn: () => kaihApi.getConfig(),
    staleTime: 5 * 60 * 1000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['kaih-my-journal', selectedDate],
    queryFn: () => kaihApi.getMyJournal({ tanggal: selectedDate }),
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (!data) return;
    const e = data.entry;
    setHabits({
      bangun_pagi: Boolean(e?.bangun_pagi),
      beribadah: Boolean(e?.beribadah),
      berolahraga: Boolean(e?.berolahraga),
      makan_sehat: Boolean(e?.makan_sehat),
      gemar_belajar: Boolean(e?.gemar_belajar),
      bermasyarakat: Boolean(e?.bermasyarakat),
      tidur_cepat: Boolean(e?.tidur_cepat),
    });
    setDetails({
      jam_bangun: e?.jam_bangun || '',
      catatan_ibadah: e?.catatan_ibadah || '',
      catatan_olahraga: e?.catatan_olahraga || '',
      catatan_makan: e?.catatan_makan || '',
      catatan_belajar: e?.catatan_belajar || '',
      catatan_masyarakat: e?.catatan_masyarakat || '',
      jam_tidur: e?.jam_tidur || '',
      catatan_siswa: e?.catatan_siswa || '',
    });
    setPhotos(
      e?.foto_bukti_json && typeof e.foto_bukti_json === 'object'
        ? { ...(e.foto_bukti_json as Record<string, string>) }
        : {}
    );
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      kaihApi.upsertMyJournal({
        tanggal: selectedDate,
        ...habits,
        jam_bangun: details.jam_bangun || null,
        catatan_ibadah: details.catatan_ibadah || null,
        catatan_olahraga: details.catatan_olahraga || null,
        catatan_makan: details.catatan_makan || null,
        catatan_belajar: details.catatan_belajar || null,
        catatan_masyarakat: details.catatan_masyarakat || null,
        jam_tidur: details.jam_tidur || null,
        catatan_siswa: details.catatan_siswa || null,
        foto_bukti_json: Object.keys(photos).length > 0 ? photos : null,
      }),
    onSuccess: (res) => {
      toast.success(res.message || 'Jurnal 7 Kebiasaan berhasil disimpan!');
      queryClient.invalidateQueries({ queryKey: ['kaih-my-journal'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan jurnal 7 KAIH');
    },
  });

  const completedCount = useMemo(
    () => Object.values(habits).filter(Boolean).length,
    [habits]
  );

  const toggleHabit = (key: KaihHabitKey) => {
    setHabits((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePhotoUpload = async (habitKey: string, file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar (JPG/PNG/WebP).');
      return;
    }
    try {
      setUploadingKey(habitKey);
      const url = await kaihApi.uploadPhoto(file);
      setPhotos((prev) => ({ ...prev, [habitKey]: url }));
      toast.success('Foto bukti berhasil diunggah! Jangan lupa klik Simpan Jurnal.');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengunggah foto bukti.');
    } finally {
      setUploadingKey(null);
    }
  };

  const removePhoto = (habitKey: string) => {
    setPhotos((prev) => {
      const next = { ...prev };
      delete next[habitKey];
      return next;
    });
  };

  // Build 14-day quick date strip
  const recentDates = useMemo(() => {
    const today = data?.today || getTodayWib();
    const base = new Date(`${today}T00:00:00Z`);
    const historyMap = new Map((data?.history || []).map((h) => [h.tanggal, h]));
    const list: Array<{ ymd: string; dayNum: string; weekday: string; skor: number | null; verified: boolean }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(base.getTime() - i * 86400000);
      const ymd = d.toISOString().slice(0, 10);
      const rec = historyMap.get(ymd);
      list.push({
        ymd,
        dayNum: String(d.getUTCDate()),
        weekday: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][d.getUTCDay()],
        skor: rec ? rec.skor_harian : null,
        verified: Boolean(rec?.verified_by_walas),
      });
    }
    return list;
  }, [data?.today, data?.history]);

  if (programConfig && !programConfig.effectively_open) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
          <Sparkles className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
          Program 7 KAIH Sedang Tidak Aktif
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Jurnal 7 Kebiasaan Anak Indonesia Hebat hanya dibuka pada periode aktif yang ditentukan sekolah (misalnya selama Bulan Ramadhan).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Banner & KPI Ringkas */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-emerald-600 p-5 text-white shadow-md">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{programConfig?.program_label || 'Gerakan 7 Kebiasaan Anak Indonesia Hebat (7 KAIH)'}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
              Jurnal Pembiasaan Harian Saya
            </h2>
            <p className="text-xs text-white/85 max-w-xl">
              Centang kebiasaan baik yang sudah kamu lakukan setiap hari. Capaianmu akan terpantau oleh Wali Kelas dan terhubung ke Kokurikuler Rapor.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-xl bg-white/15 backdrop-blur px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-amber-300 font-extrabold text-lg">
                <Flame className="w-4 h-4" />
                <span>{data?.stats?.streak_hari ?? 0}</span>
              </div>
              <p className="text-[10px] font-semibold text-white/85">Streak Hari</p>
            </div>
            <div className="rounded-xl bg-white/15 backdrop-blur px-3 py-2 text-center">
              <div className="font-extrabold text-lg">
                {data?.stats?.total_hari_isi ?? 0}
              </div>
              <p className="text-[10px] font-semibold text-white/85">Hari Terisi</p>
            </div>
            <div className="rounded-xl bg-white/15 backdrop-blur px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 font-extrabold text-lg text-emerald-200">
                <Award className="w-4 h-4" />
                <span>{data?.stats?.predikat || '-'}</span>
              </div>
              <p className="text-[10px] font-semibold text-white/85">Predikat</p>
            </div>
          </div>
        </div>
      </div>

      {/* Strip Kalender 14 Hari Terakhir */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Pilih Tanggal (14 Hari Terakhir)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              max={data?.today || getTodayWib()}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5">
          {recentDates.map((d) => {
            const isSelected = d.ymd === selectedDate;
            const hasScore = d.skor !== null;
            return (
              <button
                key={d.ymd}
                type="button"
                onClick={() => setSelectedDate(d.ymd)}
                className={cn(
                  'flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-center transition-all',
                  isSelected
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm scale-[1.03]'
                    : hasScore
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-slate-800 dark:text-slate-200 hover:border-emerald-400'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-500 hover:border-indigo-300'
                )}
              >
                <span className={cn('text-[9px] font-bold uppercase', isSelected ? 'text-indigo-100' : 'text-slate-400')}>
                  {d.weekday}
                </span>
                <span className="text-xs font-extrabold">{d.dayNum}</span>
                <span
                  className={cn(
                    'mt-0.5 text-[9px] font-bold px-1 rounded',
                    isSelected
                      ? 'bg-white/20 text-white'
                      : hasScore
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-300 dark:text-slate-600'
                  )}
                >
                  {hasScore ? `${d.skor}/7` : '·'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Checklist 7 Kebiasaan */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Checklist Kebiasaan · {selectedDate}</span>
              {data?.entry?.verified_by_walas && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                  <ShieldCheck className="w-3 h-3" />
                  Terverifikasi Wali Kelas
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Progres hari ini: <strong className="text-indigo-600 dark:text-indigo-400">{completedCount} dari 7</strong> kebiasaan tercapai.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="w-28 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${Math.round((completedCount / 7) * 100)}%` }}
              />
            </div>
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              {Math.round((completedCount / 7) * 100)}%
            </span>
          </div>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-xs text-slate-400">Memuat jurnal 7 Kebiasaan...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {HABIT_ITEMS.map((item) => {
              const Icon = item.icon;
              const checked = habits[item.key];
              const detailKey = item.detailField;
              return (
                <div
                  key={item.key}
                  className={cn(
                    'rounded-xl border p-3.5 transition-all',
                    checked
                      ? `${item.accentBg} ${item.accentBorder} shadow-2xs`
                      : 'bg-slate-50/60 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleHabit(item.key)}
                    className="w-full flex items-start gap-3 text-left"
                  >
                    <div
                      className={cn(
                        'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors',
                        checked
                          ? 'bg-white dark:bg-slate-900 border-transparent shadow-2xs'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      )}
                    >
                      <Icon className={cn('w-4.5 h-4.5', checked ? item.accentText : 'text-slate-400')} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                          {item.title}
                        </span>
                        <CheckCircle2
                          className={cn(
                            'w-5 h-5 shrink-0 transition-transform',
                            checked ? 'text-emerald-600 dark:text-emerald-400 scale-110' : 'text-slate-300 dark:text-slate-600'
                          )}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>

                  {checked && detailKey && (
                    <div className="mt-2.5 pl-12 space-y-2">
                      <input
                        type={item.detailType === 'time' ? 'time' : 'text'}
                        value={details[detailKey]}
                        onChange={(e) =>
                          setDetails((prev) => ({ ...prev, [detailKey]: e.target.value }))
                        }
                        placeholder={item.detailPlaceholder}
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200"
                      />

                      <div className="flex items-center gap-2 flex-wrap">
                        {photos[item.key] ? (
                          <div className="relative inline-flex items-center gap-2 p-1 pr-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                            <button
                              type="button"
                              onClick={() => setPreviewPhoto({ url: photos[item.key], label: item.title })}
                              className="w-10 h-10 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0"
                            >
                              <img
                                src={photos[item.key]}
                                alt={item.title}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <span className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                              Foto terlampir
                            </span>
                            <button
                              type="button"
                              onClick={() => removePhoto(item.key)}
                              title="Hapus foto"
                              className="p-0.5 rounded-full hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white/80 dark:bg-slate-900/80 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer transition-colors">
                            {uploadingKey === item.key ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                            <span>{uploadingKey === item.key ? 'Mengunggah...' : 'Tambah Foto Bukti'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              disabled={uploadingKey === item.key}
                              onChange={(e) => {
                                handlePhotoUpload(item.key, e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Refleksi Singkat Siswa */}
        <div className="pt-2 space-y-1.5">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
            Refleksi / Catatan Singkat Hari Ini (Opsional)
          </label>
          <textarea
            rows={2}
            maxLength={500}
            value={details.catatan_siswa}
            onChange={(e) => setDetails((prev) => ({ ...prev, catatan_siswa: e.target.value }))}
            placeholder="Ceritakan hal baik atau tantangan yang kamu alami hari ini..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center justify-end pt-1">
          <Button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="h-9 px-5 text-xs font-bold gap-2"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saveMutation.isPending ? 'Menyimpan...' : 'Simpan Jurnal Hari Ini'}</span>
          </Button>
        </div>
      </div>

      {/* Ringkasan Capaian Semester & Pratinjau Narasi Rapor */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Konsistensi 7 Kebiasaan Semester Ini
            </h3>
            <div className="space-y-2">
              {HABIT_ITEMS.map((item) => {
                const pct = data.stats.habit_rates?.[item.key] ?? 0;
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-slate-700 dark:text-slate-300">{item.title}</span>
                      <span className="text-slate-900 dark:text-white font-bold">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Pratinjau Kokurikuler Rapor
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                {data.stats.predikat_label}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 border border-slate-100 dark:border-slate-800">
              {data.rekap_semester?.deskripsi_rapor ||
                'Isi jurnal 7 Kebiasaan secara rutin agar rangkuman capaian kokurikuler semester otomatis tersusun di sini.'}
            </p>
            {data.rekap_semester?.catatan_wali && (
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl p-2.5 border border-emerald-200 dark:border-emerald-800">
                <strong>Catatan Wali Kelas:</strong> {data.rekap_semester.catatan_wali}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Pratinjau Foto Bukti */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-w-xl w-full bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                Foto Bukti · {previewPhoto.label}
              </span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewPhoto.url}
              alt={previewPhoto.label}
              className="w-full max-h-[75vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
};
