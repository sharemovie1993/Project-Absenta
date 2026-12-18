import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  KeyRound,
  Loader2,
  Printer,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { pkksApi, type PkksPublicVisitasiResponse } from '@/api/pkks.api';
import { PKKS_BUKTI_KATEGORI_LABELS, PKKS_D3_INDICATORS } from '@/constants/pkksD3Indicators';
import { resolveProfilePhotoUrl } from '@/lib/utils';
import { PkksPortfolioPrintModal } from '@/components/pkks/PkksPortfolioPrintModal';

export const PublicPkksVisitasiPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [pin, setPin] = useState('');
  const [submittedPin, setSubmittedPin] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<PkksPublicVisitasiResponse | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  // Form catatan pengawas
  const [namaPengawas, setNamaPengawas] = useState('');
  const [jabatanPengawas, setJabatanPengawas] = useState('Pengawas Sekolah');
  const [tahap, setTahap] = useState<'BASELINE' | 'MIDLINE' | 'ENDLINE' | 'UMUM'>('UMUM');
  const [isiCatatan, setIsiCatatan] = useState('');
  const [rekomendasi, setRekomendasi] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = async (pinToUse?: string) => {
    if (!token) {
      setErrorMsg('Token visitasi tidak ditemukan.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await pkksApi.getPublicVisitasi(token, pinToUse);
      setData(res);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Tautan visitasi PKKS tidak valid atau sudah kedaluwarsa.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(submittedPin);
  }, [token, submittedPin]);

  const handleSubmitPin = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedPin(pin.trim());
  };

  const handleSubmitCatatan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !namaPengawas.trim() || !isiCatatan.trim()) {
      toast.error('Nama pengawas dan isi catatan wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      await pkksApi.submitPublicVisitasiCatatan(token, {
        pin: submittedPin,
        nama_pengawas: namaPengawas.trim(),
        jabatan_pengawas: jabatanPengawas.trim() || undefined,
        tahap,
        isi_catatan: isiCatatan.trim(),
        rekomendasi: rekomendasi.trim() || undefined,
      });
      setIsiCatatan('');
      setRekomendasi('');
      toast.success('Catatan visitasi pengawas berhasil dikirim!');
      void loadData(submittedPin);
    } catch {
      toast.error('Gagal mengirim catatan visitasi.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-slate-950">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
        <p className="text-xs font-semibold text-slate-500">Memuat Portofolio Visitasi PKKS...</p>
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-md w-full p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
          <ShieldCheck className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-base font-bold text-slate-900 dark:text-white">Akses Visitasi Tidak Tersedia</h1>
          <p className="text-xs text-slate-500">{errorMsg}</p>
        </div>
      </div>
    );
  }

  if (data.requires_pin) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
        <form
          onSubmit={handleSubmitPin}
          className="max-w-md w-full p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-6 h-6 text-indigo-600" />
            <div>
              <h1 className="text-sm font-bold text-slate-900 dark:text-white">
                Verifikasi Kode Akses Visitasi PKKS
              </h1>
              <p className="text-[11px] text-slate-500">
                {data.school_name} • {data.judul_periode}
              </p>
            </div>
          </div>
          {data.pin_invalid && (
            <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
              Kode akses yang Anda masukkan tidak cocok.
            </div>
          )}
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Masukkan Kode Akses / PIN..."
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            required
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
          >
            Buka Portofolio Visitasi
          </button>
        </form>
      </div>
    );
  }

  const siklus = data.siklus!;
  const radar = data.live_radar!;
  const sekolah = data.sekolah;
  const indikator = PKKS_D3_INDICATORS.find((d) => d.kode === siklus.sub_indikator_d3) || PKKS_D3_INDICATORS[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-6 px-4">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <div className="p-5 rounded-2xl bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" /> Mode Visitasi Pengawas (Read-Only)
            </div>
            <h1 className="text-lg sm:text-xl font-black">{sekolah?.nama || 'Sekolah'}</h1>
            <p className="text-xs text-indigo-200">
              {siklus.judul_periode} • Kepala Sekolah: <strong>{siklus.kepsek_nama || sekolah?.kepala_sekolah || '-'}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold cursor-pointer shrink-0"
          >
            <Printer className="w-4 h-4" /> Cetak / Unduh PDF
          </button>
        </div>

        {/* Fokus D3 */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 uppercase">
            <ClipboardCheck className="w-4 h-4" /> Fokus Praktik Kinerja D3 Kepemimpinan Pembelajaran
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {indikator.kode.replace('_', '.')} — {indikator.judul}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">{indikator.deskripsi}</p>
        </div>

        {/* Live Data Radar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">KOSP</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {radar.kosp.tersedia ? 'Tersedia di Sistem' : 'Belum Lengkap'}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Kehadiran Guru</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {radar.kehadiran_guru.persen_kehadiran !== null
                ? `${radar.kehadiran_guru.persen_kehadiran}% (${radar.kehadiran_guru.total_sesi_kbm} sesi)`
                : `${radar.kehadiran_guru.total_guru} guru`}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Supervisi Kelas</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {radar.supervisi.selesai}/{radar.supervisi.total_jadwal} Selesai
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Refleksi Warga</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {radar.refleksi_warga.total_saran_masuk} Masukan
            </div>
          </div>
        </div>

        {/* Siklus Baseline - Midline - Endline */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-600">1. Persiapan</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100">{siklus.baseline_status}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              <strong>Fokus:</strong> {siklus.baseline_fokus_diskusi || '-'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              <strong>Observasi:</strong> {siklus.baseline_catatan_observasi || '-'}
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-600">2. Pelaksanaan</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100">{siklus.midline_status}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              <strong>RTL:</strong> {siklus.midline_rencana_tindak_lanjut || '-'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              <strong>Pelaksanaan:</strong> {siklus.midline_pelaksanaan_catatan || '-'}
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-600">3. Refleksi</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100">{siklus.endline_status}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              <strong>Capaian:</strong> {siklus.endline_refleksi_capaian || '-'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              <strong>Keberlanjutan:</strong> {siklus.endline_rencana_berkelanjutan || '-'}
            </p>
          </div>
        </div>

        {/* Bukti Dukung */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Dokumen Akuntabilitas &amp; Bukti Dukung ({siklus.BuktiDukung.length})
          </h3>
          <div className="space-y-2">
            {siklus.BuktiDukung?.map((b) => (
              <div
                key={b.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-[10px] font-bold text-indigo-600">
                    {PKKS_BUKTI_KATEGORI_LABELS[b.kategori] || b.kategori} • {b.status_verifikasi}
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{b.judul}</div>
                  {b.deskripsi && <div className="text-[11px] text-slate-500">{b.deskripsi}</div>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {b.file_url && (
                    <a
                      href={resolveProfilePhotoUrl(b.file_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold"
                    >
                      <ExternalLink className="w-3 h-3" /> Lihat Berkas
                    </a>
                  )}
                  {b.tautan_eksternal && (
                    <a
                      href={b.tautan_eksternal}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 text-teal-700 text-[11px] font-bold"
                    >
                      <ExternalLink className="w-3 h-3" /> Tautan
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Form Catatan Visitasi Pengawas */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Award className="w-4 h-4 text-indigo-600" />
            Catatan &amp; Rekomendasi Tim Kinerja / Pengawas Sekolah
          </h3>
          <form onSubmit={handleSubmitCatatan} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={namaPengawas}
                onChange={(e) => setNamaPengawas(e.target.value)}
                placeholder="Nama Lengkap Pengawas *"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              <input
                type="text"
                value={jabatanPengawas}
                onChange={(e) => setJabatanPengawas(e.target.value)}
                placeholder="Jabatan / Instansi"
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              <select
                value={tahap}
                onChange={(e) => setTahap(e.target.value as 'BASELINE' | 'MIDLINE' | 'ENDLINE' | 'UMUM')}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                <option value="UMUM">Tahap: Umum / Visitasi</option>
                <option value="BASELINE">Tahap: Persiapan</option>
                <option value="MIDLINE">Tahap: Pelaksanaan</option>
                <option value="ENDLINE">Tahap: Refleksi</option>
              </select>
            </div>
            <textarea
              rows={3}
              required
              value={isiCatatan}
              onChange={(e) => setIsiCatatan(e.target.value)}
              placeholder="Tuliskan catatan hasil observasi, diskusi, atau verifikasi dokumen..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              value={rekomendasi}
              onChange={(e) => setRekomendasi(e.target.value)}
              placeholder="Rekomendasi tindak lanjut (opsional)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Kirim Catatan Visitasi</span>
              </button>
            </div>
          </form>

          {siklus.CatatanVisitasi.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {siklus.CatatanVisitasi?.map((v) => (
                <div key={v.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <strong className="text-slate-800 dark:text-slate-200">
                      {v.nama_pengawas} ({v.tahap})
                    </strong>
                    <span>{new Date(v.created_at).toLocaleString('id-ID')}</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{v.isi_catatan}</p>
                  {v.rekomendasi && <p className="text-slate-500">Rekomendasi: {v.rekomendasi}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PkksPortfolioPrintModal
        isOpen={printOpen}
        onClose={() => setPrintOpen(false)}
        siklus={siklus}
        liveRadar={radar}
      />
    </div>
  );
};

export default PublicPkksVisitasiPage;
