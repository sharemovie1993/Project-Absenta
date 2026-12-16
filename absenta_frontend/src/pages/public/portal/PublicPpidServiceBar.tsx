import React, { useState } from 'react';
import { Send, Search, Scale, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { publicPpidApi, type PpidRequestItem } from '@/api/ppid.api';

interface PublicPpidServiceBarProps {
  tenantSlug?: string;
}

export const PublicPpidServiceBar: React.FC<PublicPpidServiceBarProps> = ({ tenantSlug }) => {
  const [isRequestOpen, setIsRequestOpen] = useState(false);
  const [isTrackOpen, setIsTrackOpen] = useState(false);

  const [form, setForm] = useState({
    nama_pemohon: '',
    nik_identitas: '',
    no_hp: '',
    email: '',
    instansi_pemohon: '',
    rincian_informasi: '',
    tujuan_penggunaan: '',
    cara_memperoleh: 'SOFTCOPY',
  });
  const [submitting, setSubmitting] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<{ nomor_registrasi: string; sla_deadline: string } | null>(null);

  const [trackCode, setTrackCode] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackedItem, setTrackedItem] = useState<Partial<PpidRequestItem> | null>(null);
  const [objectionText, setObjectionText] = useState('');
  const [submittingObjection, setSubmittingObjection] = useState(false);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nama_pemohon || !form.no_hp || !form.rincian_informasi || !form.tujuan_penggunaan) {
      toast.error('Lengkapi nama, nomor WhatsApp, rincian informasi, dan tujuan penggunaan.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await publicPpidApi.submitRequest(form, tenantSlug);
      if (res.success && res.data) {
        setCreatedTicket(res.data);
        toast.success('Permohonan informasi PPID berhasil dikirim!');
      }
    } catch {
      toast.error('Gagal mengirim permohonan PPID.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackCode.trim()) return;
    setTracking(true);
    setTrackedItem(null);
    try {
      const res = await publicPpidApi.trackRequest(trackCode.trim(), tenantSlug);
      if (res.success && res.data) {
        setTrackedItem(res.data);
      } else {
        toast.error('Nomor registrasi tidak ditemukan.');
      }
    } catch {
      toast.error('Nomor registrasi PPID tidak ditemukan.');
    } finally {
      setTracking(false);
    }
  };

  const handleSubmitObjection = async () => {
    if (!trackedItem?.nomor_registrasi || !objectionText.trim()) return;
    setSubmittingObjection(true);
    try {
      const res = await publicPpidApi.submitObjection(trackedItem.nomor_registrasi, objectionText.trim(), tenantSlug);
      if (res.success) {
        toast.success('Keberatan berhasil diteruskan ke Atasan PPID.');
        setTrackedItem({ ...trackedItem, status: 'KEBERATAN', alasan_keberatan: objectionText.trim() });
        setObjectionText('');
      }
    } catch {
      toast.error('Gagal mengajukan keberatan.');
    } finally {
      setSubmittingObjection(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              Layanan Permohonan Informasi Publik &amp; Keberatan (PPID)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Butuh dokumen/informasi resmi sekolah yang belum tercantum? Ajukan permohonan online atau lacak nomor registrasi Anda.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCreatedTicket(null);
              setIsRequestOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Ajukan Informasi</span>
          </button>
          <button
            type="button"
            onClick={() => setIsTrackOpen(true)}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Lacak Tiket</span>
          </button>
        </div>
      </div>

      {/* Modal Ajukan Permohonan */}
      {isRequestOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Formulir Permohonan Informasi Publik</h3>
              <button type="button" onClick={() => setIsRequestOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdTicket ? (
              <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <div className="text-sm font-bold text-slate-900">Permohonan Berhasil Tercatat!</div>
                <div className="text-xl font-mono font-black text-emerald-700">{createdTicket.nomor_registrasi}</div>
                <p className="text-xs text-slate-600">
                  Simpan nomor registrasi di atas (juga telah dikirim ke WhatsApp Anda). Batas SLA jawaban 10 hari kerja:{' '}
                  <strong>{new Date(createdTicket.sla_deadline).toLocaleDateString('id-ID', { dateStyle: 'long' })}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setIsRequestOpen(false)}
                  className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Nama Lengkap *</label>
                    <input
                      type="text"
                      required
                      value={form.nama_pemohon}
                      onChange={(e) => setForm({ ...form, nama_pemohon: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">No. WhatsApp Aktif *</label>
                    <input
                      type="text"
                      required
                      value={form.no_hp}
                      onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
                      placeholder="08..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">NIK / Identitas (Opsional)</label>
                    <input
                      type="text"
                      value={form.nik_identitas}
                      onChange={(e) => setForm({ ...form, nik_identitas: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Asal Instansi / Orang Tua</label>
                    <input
                      type="text"
                      value={form.instansi_pemohon}
                      onChange={(e) => setForm({ ...form, instansi_pemohon: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Rincian Informasi yang Diminta *</label>
                  <textarea
                    rows={3}
                    required
                    value={form.rincian_informasi}
                    onChange={(e) => setForm({ ...form, rincian_informasi: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tujuan Penggunaan Informasi *</label>
                  <textarea
                    rows={2}
                    required
                    value={form.tujuan_penggunaan}
                    onChange={(e) => setForm({ ...form, tujuan_penggunaan: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setIsRequestOpen(false)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {submitting ? 'Mengirim...' : 'Kirim Permohonan'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Lacak Tiket & Keberatan */}
      {isTrackOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Lacak Tiket Permohonan PPID</h3>
              <button type="button" onClick={() => setIsTrackOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleTrack} className="flex gap-2">
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="Masukkan No. Registrasi (contoh: REG-PPID-2026-1234)"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono"
              />
              <button
                type="submit"
                disabled={tracking}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                {tracking ? 'Mencari...' : 'Lacak'}
              </button>
            </form>

            {trackedItem && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-emerald-700">{trackedItem.nomor_registrasi}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    {trackedItem.status}
                  </span>
                </div>
                <div><strong>Pemohon:</strong> {trackedItem.nama_pemohon}</div>
                <div><strong>Permintaan:</strong> {trackedItem.rincian_informasi}</div>
                {trackedItem.tanggapan_admin && (
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                    <strong>Tanggapan PPID:</strong> {trackedItem.tanggapan_admin}
                  </div>
                )}
                {trackedItem.tanggapan_atasan && (
                  <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200">
                    <strong>Tanggapan Atasan PPID:</strong> {trackedItem.tanggapan_atasan}
                  </div>
                )}

                {trackedItem.status !== 'KEBERATAN' && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <div className="font-bold text-slate-700 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      <span>Tidak puas dengan jawaban? Ajukan Keberatan ke Atasan PPID:</span>
                    </div>
                    <textarea
                      rows={2}
                      value={objectionText}
                      onChange={(e) => setObjectionText(e.target.value)}
                      placeholder="Tuliskan alasan keberatan..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    />
                    <button
                      type="button"
                      disabled={submittingObjection || !objectionText.trim()}
                      onClick={handleSubmitObjection}
                      className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold cursor-pointer"
                    >
                      {submittingObjection ? 'Mengirim...' : 'Ajukan Keberatan'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
