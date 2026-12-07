import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Camera,
  CheckCircle2,
  Clock,
  Leaf,
  Plus,
  Recycle,
  ShieldCheck,
  Sprout,
  Upload,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import {
  EKOLOGI_PRLH_OPTIONS,
  EKOLOGI_SAMPAH_LABELS,
  ekologiApi,
  type EkologiAspekPrlh,
  type EkologiJenisSampah,
} from '@/api/kesiswaan/ekologi.api';

export const SiswaEkologiTab: React.FC = () => {
  const queryClient = useQueryClient();

  const [aspekPrlh, setAspekPrlh] = useState<EkologiAspekPrlh>('PENGELOLAAN_SAMPAH');
  const [judulAksi, setJudulAksi] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [fotoSebelumUrl, setFotoSebelumUrl] = useState<string>('');
  const [fotoSesudahUrl, setFotoSesudahUrl] = useState<string>('');
  const [uploadingBefore, setUploadingBefore] = useState(false);
  const [uploadingAfter, setUploadingAfter] = useState(false);

  const { data: portal, isLoading } = useQuery({
    queryKey: ['ekologi-my-portal'],
    queryFn: () => ekologiApi.getMyPortal(),
  });

  const submitMut = useMutation({
    mutationFn: () =>
      ekologiApi.createAksi({
        aspek_prlh: aspekPrlh,
        judul_aksi: judulAksi.trim(),
        deskripsi: deskripsi.trim() || null,
        foto_sebelum_url: fotoSebelumUrl || null,
        foto_sesudah_url: fotoSesudahUrl || null,
      }),
    onSuccess: () => {
      toast.success('Laporan aksi ekologi dikirim! Menunggu verifikasi Kader/Pembina.');
      setJudulAksi('');
      setDeskripsi('');
      setFotoSebelumUrl('');
      setFotoSesudahUrl('');
      queryClient.invalidateQueries({ queryKey: ['ekologi-my-portal'] });
      queryClient.invalidateQueries({ queryKey: ['ekologi-aksi'] });
      queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengirim laporan aksi ekologi.');
    },
  });

  const handleUploadFoto = async (file: File | undefined, type: 'before' | 'after') => {
    if (!file) return;
    if (type === 'before') setUploadingBefore(true);
    else setUploadingAfter(true);

    try {
      const url = await ekologiApi.uploadPhoto(file);
      if (type === 'before') setFotoSebelumUrl(url);
      else setFotoSesudahUrl(url);
      toast.success(`Foto ${type === 'before' ? 'Sebelum' : 'Sesudah'} berhasil dikompres & diunggah.`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengunggah foto.');
    } finally {
      if (type === 'before') setUploadingBefore(false);
      else setUploadingAfter(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  const summary = portal?.summary || {
    total_aksi_verified: 0,
    total_aksi_pending: 0,
    total_sampah_kg: 0,
    total_poin: 0,
  };
  const kader = portal?.kader;
  const rekap = portal?.rekap;
  const aksiLogs: any[] = portal?.aksi_logs || [];
  const bankSampahLogs: any[] = portal?.bank_sampah_logs || [];
  const tanamanList: any[] = portal?.tanaman_list || [];

  return (
    <div className="space-y-4">
      {/* Banner Identitas & Kader Badge */}
      <Card className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-gradient-to-r from-emerald-50 via-teal-50 to-white dark:from-emerald-950/40 dark:via-teal-950/20 dark:to-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Leaf className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                Portal Ekologi &amp; Adiwiyata Siswa
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {portal?.siswa?.nama_siswa} • Kelas {portal?.siswa?.nama_kelas || '-'}
              </p>
            </div>
          </div>

          {kader ? (
            <Badge className="bg-emerald-600 text-white text-xs px-3 py-1">
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
              Kader Adiwiyata · {kader.divisi} ({kader.jabatan})
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs text-slate-500">
              Peserta Program GPBLHS
            </Badge>
          )}
        </div>
      </Card>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
            <span>Aksi Sah</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.total_aksi_verified}
          </p>
          <p className="text-[11px] text-slate-500">Terverifikasi Pembina</p>
        </Card>

        <Card className="p-3.5 rounded-2xl border border-amber-200/70 dark:border-amber-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">
            <span>Menunggu</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.total_aksi_pending}
          </p>
          <p className="text-[11px] text-slate-500">Antrean verifikasi</p>
        </Card>

        <Card className="p-3.5 rounded-2xl border border-teal-200/70 dark:border-teal-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-teal-700 dark:text-teal-300">
            <span>Bank Sampah</span>
            <Recycle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.total_sampah_kg} <span className="text-xs font-bold text-slate-500">kg</span>
          </p>
          <p className="text-[11px] text-slate-500">Setoran 3R semester ini</p>
        </Card>

        <Card className="p-3.5 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
            <span>Total Poin Ekologi</span>
            <Award className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.total_poin}
          </p>
          <p className="text-[11px] text-slate-500">
            {rekap?.predikat ? `Predikat Rapor: ${rekap.predikat}` : 'Akumulasi poin aktif'}
          </p>
        </Card>
      </div>

      {/* Preview Narasi Rapor Kokurikuler Semester (Jika tersedia) */}
      {rekap?.deskripsi_rapor && (
        <Card className="p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
              Pratinjau Capaian Kokurikuler Ekologi (Semester Ini)
            </span>
            <Badge className="bg-emerald-600 text-white text-xs">Predikat {rekap.predikat}</Badge>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{rekap.deskripsi_rapor}</p>
        </Card>
      )}

      {/* Form Lapor Aksi Ekologi */}
      <Card className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-emerald-600" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Lapor Aksi Nyata Ekologi (6 Aspek PRLH)
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Pilih Aspek PRLH
            </label>
            <select
              value={aspekPrlh}
              onChange={(e) => setAspekPrlh(e.target.value as EkologiAspekPrlh)}
              className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              {EKOLOGI_PRLH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Judul Aksi Lingkungan
            </label>
            <Input
              value={judulAksi}
              onChange={(e) => setJudulAksi(e.target.value)}
              placeholder="Contoh: Membersihkan drainase depan kelas X"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Deskripsi Singkat Aksi (Opsional)
          </label>
          <textarea
            rows={2}
            value={deskripsi}
            onChange={(e) => setDeskripsi(e.target.value)}
            placeholder="Jelaskan kegiatan atau dampak lingkungan yang dilakukan..."
            className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> Foto Kondisi Sebelum (Opsional)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleUploadFoto(e.target.files?.[0], 'before')}
              disabled={uploadingBefore}
              className="text-xs w-full"
            />
            {uploadingBefore && <p className="text-[11px] text-amber-600">Mengompres &amp; mengunggah...</p>}
            {fotoSebelumUrl && (
              <img src={fotoSebelumUrl} alt="Sebelum" className="h-24 w-full object-cover rounded-lg" />
            )}
          </div>

          <div className="p-3 rounded-xl border border-dashed border-emerald-300 dark:border-emerald-800 space-y-2">
            <label className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> Foto Kondisi Sesudah (Bukti Hasil)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleUploadFoto(e.target.files?.[0], 'after')}
              disabled={uploadingAfter}
              className="text-xs w-full"
            />
            {uploadingAfter && <p className="text-[11px] text-amber-600">Mengompres &amp; mengunggah...</p>}
            {fotoSesudahUrl && (
              <img src={fotoSesudahUrl} alt="Sesudah" className="h-24 w-full object-cover rounded-lg" />
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={!judulAksi.trim() || submitMut.isPending || uploadingBefore || uploadingAfter}
            onClick={() => submitMut.mutate()}
          >
            <Plus className="w-4 h-4 mr-1.5" />
            {submitMut.isPending ? 'Mengirim...' : 'Kirim Laporan Aksi Ekologi'}
          </Button>
        </div>
      </Card>

      {/* Riwayat Aksi, Bank Sampah & Tanaman Asuh */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Riwayat Aksi Saya */}
        <Card className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Riwayat Aksi Ekologi Saya ({aksiLogs.length})
          </h4>
          {aksiLogs.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">
              Belum ada aksi ekologi dilaporkan. Yuk mulai laporkan aksi nyata pertamamu!
            </p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {aksiLogs.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 flex items-start justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant="outline" className="text-[10px]">
                        {EKOLOGI_PRLH_OPTIONS.find((o) => o.value === a.aspek_prlh)?.shortLabel || a.aspek_prlh}
                      </Badge>
                      <span className="text-[10.5px] font-mono text-slate-500">
                        {new Date(a.tanggal).toLocaleDateString('id-ID')}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{a.judul_aksi}</p>
                    {a.catatan_verifikasi && (
                      <p className="text-[11px] text-rose-600 flex items-center gap-1">
                        <XCircle className="w-3 h-3 shrink-0" />
                        {a.catatan_verifikasi}
                      </p>
                    )}
                  </div>
                  {a.status === 'VERIFIED' ? (
                    <Badge className="bg-emerald-600 text-white text-[10px] shrink-0">Sah (+{a.poin})</Badge>
                  ) : a.status === 'REJECTED' ? (
                    <Badge className="bg-rose-600 text-white text-[10px] shrink-0">Ditolak</Badge>
                  ) : (
                    <Badge className="bg-amber-100 text-amber-800 text-[10px] shrink-0">Menunggu</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Setoran Bank Sampah & Pohon Asuh Kelas */}
        <div className="space-y-4">
          <Card className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Recycle className="w-4 h-4 text-teal-600" />
              Setoran Bank Sampah Saya ({bankSampahLogs.length})
            </h4>
            {bankSampahLogs.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">Belum ada setoran bank sampah tercatat atas namamu.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {bankSampahLogs.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 dark:bg-slate-900/50"
                  >
                    <div>
                      <span className="font-semibold">
                        {EKOLOGI_SAMPAH_LABELS[b.jenis_sampah as EkologiJenisSampah] || b.jenis_sampah}
                      </span>
                      <span className="text-[10.5px] text-slate-500 ml-2">
                        {new Date(b.tanggal).toLocaleDateString('id-ID')}
                      </span>
                    </div>
                    <span className="font-bold text-teal-700 dark:text-teal-300 font-mono">
                      {b.berat_kg} kg (+{b.poin_ekologi})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sprout className="w-4 h-4 text-lime-600" />
              Pohon &amp; Kebun Asuh Kelas/Saya ({tanamanList.length})
            </h4>
            {tanamanList.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">Belum ada data pohon asuh kelasmu.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {tanamanList.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 dark:bg-slate-900/50"
                  >
                    <div>
                      <span className="font-semibold">{t.nama_tanaman}</span>
                      <span className="text-[10.5px] text-slate-500 ml-2">
                        ({t.jumlah}x · {t.Zona?.nama_zona || 'Area Kelas'})
                      </span>
                    </div>
                    <Badge
                      className={
                        t.kondisi_terakhir === 'SEHAT'
                          ? 'bg-emerald-600 text-white text-[10px]'
                          : 'bg-amber-500 text-white text-[10px]'
                      }
                    >
                      {t.kondisi_terakhir}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
