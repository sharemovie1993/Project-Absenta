import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Badge } from '@/components/ui/Badge';
import toast from 'react-hot-toast';
import { Calendar, KeyRound, RefreshCw, Users, Eye, Shuffle, X } from 'lucide-react';
import { bkAsesmenDigitalApi, type BkAsesmenSesi, type BkInstrumen } from '@/api/bkAsesmenDigital.api';

const SmartStudentPicker = lazy(() =>
  import('@/components/common/SmartStudentPicker').then((m) => ({ default: m.SmartStudentPicker }))
);

interface KelasOption {
  id: string;
  nama_kelas: string;
}

interface BkSessionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  instruments: BkInstrumen[];
  classes: KelasOption[];
  editingSesi?: BkAsesmenSesi | null;
  defaultInstrumenId?: string | null;
  defaultJudul?: string | null;
  defaultTargetType?: 'ALL' | 'KELAS' | 'SISWA';
  defaultSelectedStudents?: Array<{ id: string; nama: string; kelas?: string }>;
  defaultTargetLabel?: string | null;
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function makeClientToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const BkSessionFormModal: React.FC<BkSessionFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  instruments,
  classes,
  editingSesi = null,
  defaultInstrumenId = null,
  defaultJudul = null,
  defaultTargetType = 'ALL',
  defaultSelectedStudents = [],
  defaultTargetLabel = null,
}) => {
  const [instrumenId, setInstrumenId] = useState('');
  const [judul, setJudul] = useState('');
  const [instruksi, setInstruksi] = useState('');
  const [targetType, setTargetType] = useState<'ALL' | 'KELAS' | 'SISWA'>('ALL');
  const [targetKelasIds, setTargetKelasIds] = useState<string[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<Array<{ id: string; nama: string; kelas?: string }>>([]);
  const [status, setStatus] = useState<'DRAFT' | 'ACTIVE' | 'CLOSED'>('ACTIVE');
  const [waktuMulai, setWaktuMulai] = useState('');
  const [waktuSelesai, setWaktuSelesai] = useState('');
  const [hasTimer, setHasTimer] = useState(false);
  const [durasiMenit, setDurasiMenit] = useState<number>(30);
  const [acakSoal, setAcakSoal] = useState(false);
  const [wajibToken, setWajibToken] = useState(false);
  const [tokenSesi, setTokenSesi] = useState('');
  const [showResultToStudent, setShowResultToStudent] = useState(true);
  const [visibilityHasil, setVisibilityHasil] = useState<'SENSITIVE' | 'LIMITED' | 'PUBLIC'>('LIMITED');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingSesi) {
      setInstrumenId(editingSesi.instrumen_id);
      setJudul(editingSesi.judul || '');
      setInstruksi(editingSesi.instruksi || '');
      setTargetType(editingSesi.target_type || 'ALL');
      setTargetKelasIds(Array.isArray(editingSesi.target_kelas_ids) ? editingSesi.target_kelas_ids : []);
      setSelectedStudents(
        Array.isArray(editingSesi.target_siswa_ids)
          ? editingSesi.target_siswa_ids.map((id) => ({ id, nama: `Siswa (${id.slice(0, 8)})` }))
          : []
      );
      setStatus(editingSesi.status || 'ACTIVE');
      setWaktuMulai(toDatetimeLocalValue(editingSesi.waktu_mulai));
      setWaktuSelesai(toDatetimeLocalValue(editingSesi.waktu_selesai));
      setHasTimer(Boolean(editingSesi.durasi_menit && editingSesi.durasi_menit > 0));
      setDurasiMenit(editingSesi.durasi_menit || 30);
      setAcakSoal(Boolean(editingSesi.acak_soal));
      setWajibToken(Boolean(editingSesi.wajib_token));
      setTokenSesi(editingSesi.token_sesi || makeClientToken());
      setShowResultToStudent(editingSesi.show_result_to_student !== false);
      setVisibilityHasil(editingSesi.visibility_hasil || 'LIMITED');
    } else {
      const pickedId = defaultInstrumenId || instruments[0]?.id || '';
      const pickedInst = instruments.find((i) => i.id === pickedId);
      setInstrumenId(pickedId);
      setJudul(defaultJudul || (pickedInst ? `${pickedInst.nama} - Gelombang 1` : ''));
      setInstruksi('Jawablah setiap pernyataan dengan jujur sesuai kondisi diri Anda. Tidak ada jawaban benar atau salah.');
      setTargetType(defaultTargetType || 'ALL');
      setTargetKelasIds([]);
      setSelectedStudents(defaultSelectedStudents || []);
      setStatus('ACTIVE');
      setWaktuMulai('');
      setWaktuSelesai('');
      setHasTimer(false);
      setDurasiMenit(30);
      setAcakSoal(false);
      setWajibToken(false);
      setTokenSesi(makeClientToken());
      setShowResultToStudent(true);
      setVisibilityHasil('LIMITED');
    }
  }, [isOpen, editingSesi, defaultInstrumenId, defaultJudul, defaultTargetType, defaultSelectedStudents, instruments]);

  const handleInstrumenChange = (newId: string) => {
    setInstrumenId(newId);
    if (!editingSesi) {
      const found = instruments.find((i) => i.id === newId);
      if (found) setJudul(`${found.nama} - Gelombang 1`);
    }
  };

  const toggleKelas = (kelasId: string) => {
    setTargetKelasIds((prev) =>
      prev.includes(kelasId) ? prev.filter((k) => k !== kelasId) : [...prev, kelasId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instrumenId) {
      toast.error('Harap pilih instrumen asesmen');
      return;
    }
    if (!judul.trim()) {
      toast.error('Judul sesi asesmen wajib diisi');
      return;
    }
    if (targetType === 'KELAS' && targetKelasIds.length === 0) {
      toast.error('Pilih minimal 1 kelas target');
      return;
    }
    if (targetType === 'SISWA' && selectedStudents.length === 0) {
      toast.error('Pilih minimal 1 siswa target');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        instrumen_id: instrumenId,
        judul: judul.trim(),
        instruksi: instruksi.trim() || null,
        target_type: targetType,
        target_kelas_ids: targetType === 'KELAS' ? targetKelasIds : [],
        target_siswa_ids: targetType === 'SISWA' ? selectedStudents.map((s) => s.id) : [],
        status,
        waktu_mulai: waktuMulai ? new Date(waktuMulai).toISOString() : null,
        waktu_selesai: waktuSelesai ? new Date(waktuSelesai).toISOString() : null,
        durasi_menit: hasTimer ? Math.max(1, Number(durasiMenit) || 30) : null,
        acak_soal: acakSoal,
        wajib_token: wajibToken,
        token_sesi: wajibToken ? tokenSesi.trim().toUpperCase() || makeClientToken() : null,
        show_result_to_student: showResultToStudent,
        visibility_hasil: visibilityHasil,
      };

      if (editingSesi) {
        await bkAsesmenDigitalApi.updateSesi(editingSesi.id, payload);
        toast.success('Sesi asesmen digital berhasil diperbarui!');
      } else {
        await bkAsesmenDigitalApi.createSesi(payload);
        toast.success('Sesi asesmen digital berhasil dibuat!');
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan sesi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeOnOutsideClick={false}
      size="3xl"
      title={editingSesi ? 'Edit Sesi Asesmen Digital BK' : 'Jadwalkan Sesi Asesmen Digital (CBT BK)'}
    >
      <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-bold">Pilih Instrumen *</Label>
            <select
              value={instrumenId}
              onChange={(e) => handleInstrumenChange(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
            >
              {instruments.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.nama} ({inst.question_count || inst.questions_json?.length || 0} Soal)
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold">Status Sesi</Label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
            >
              <option value="ACTIVE">AKTIF (Langsung Terbuka di Dashboard Siswa)</option>
              <option value="DRAFT">DRAFT (Simpan Dulu, Belum Tampil ke Siswa)</option>
              <option value="CLOSED">DITUTUP (Sesi Berakhir)</option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-bold">Judul Sesi Pelaksanaan *</Label>
          <Input
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            placeholder="Contoh: Pemetaan Gaya Belajar Kelas X Tahun Ajaran Baru"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-bold">Instruksi untuk Siswa (Opsional)</Label>
          <textarea
            rows={2}
            value={instruksi}
            onChange={(e) => setInstruksi(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            placeholder="Arahan singkat pengisian untuk siswa..."
          />
        </div>

        {/* Target Peserta */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
              Sasaran Peserta Siswa
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {([
              { id: 'ALL', label: 'Seluruh Siswa Aktif' },
              { id: 'KELAS', label: 'Pilih Rombel / Kelas' },
              { id: 'SISWA', label: 'Siswa Tertentu' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTargetType(opt.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  targetType === opt.id
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {targetType === 'KELAS' && (
            <div className="max-h-40 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
              {classes.map((k) => {
                const active = targetKelasIds.includes(k.id);
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => toggleKelas(k.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border text-left truncate cursor-pointer transition-all ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-700 dark:text-indigo-300'
                        : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {active ? '✓ ' : ''}{k.nama_kelas}
                  </button>
                );
              })}
            </div>
          )}

          {targetType === 'SISWA' && (
            <div className="space-y-2">
              <Suspense fallback={<div className="text-xs text-slate-400">Memuat pemilih siswa...</div>}>
                <SmartStudentPicker
                  placeholder="Cari & tambahkan siswa sasaran..."
                  onSelect={(st) => {
                    if (!st?.id) return;
                    setSelectedStudents((prev) => {
                      if (prev.some((p) => p.id === st.id)) return prev;
                      return [
                        ...prev,
                        { id: st.id, nama: st.nama_siswa || st.full_name || 'Siswa', kelas: st.Kelas?.nama_kelas },
                      ];
                    });
                  }}
                />
              </Suspense>
              {selectedStudents.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70">
                    <div className="text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                      {selectedStudents.length} siswa sasaran terpilih
                      {defaultTargetLabel ? ` • ${defaultTargetLabel}` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStudents([])}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedStudents.slice(0, 15)?.map((st) => (
                      <Badge key={st.id} variant="outline" className="text-xs flex items-center gap-1 pr-1">
                        <span>{st.nama}{st.kelas ? ` (${st.kelas})` : ''}</span>
                        <button
                          type="button"
                          onClick={() => setSelectedStudents((prev) => prev.filter((p) => p.id !== st.id))}
                          className="p-0.5 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </Badge>
                    ))}
                    {selectedStudents.length > 15 && (
                      <Badge variant="outline" className="text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        +{selectedStudents.length - 15} siswa lainnya
                      </Badge>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Jadwal & Kontrol Mode Nyaman BK */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
          <div className="space-y-1">
            <Label className="text-xs font-bold flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" /> Waktu Mulai (Opsional)
            </Label>
            <Input type="datetime-local" value={waktuMulai} onChange={(e) => setWaktuMulai(e.target.value)} className="text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" /> Batas Akhir (Opsional)
            </Label>
            <Input type="datetime-local" value={waktuSelesai} onChange={(e) => setWaktuSelesai(e.target.value)} className="text-xs" />
          </div>

          {/* Toggle Timer Opsional */}
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={hasTimer}
                onChange={(e) => setHasTimer(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Aktifkan Timer Durasi</span>
            </label>
            {hasTimer && (
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={1}
                  max={300}
                  value={durasiMenit}
                  onChange={(e) => setDurasiMenit(Number(e.target.value))}
                  className="w-16 h-8 text-xs text-center"
                />
                <span className="text-[11px] text-slate-500">mnt</span>
              </div>
            )}
          </div>

          {/* Toggle Acak Urutan Soal */}
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={acakSoal}
                onChange={(e) => setAcakSoal(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <Shuffle className="w-3.5 h-3.5 text-slate-400" />
              <span>Acak Urutan Soal per Siswa</span>
            </label>
          </div>

          {/* Toggle Token Sesi Opsional */}
          <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={wajibToken}
                onChange={(e) => setWajibToken(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <KeyRound className="w-3.5 h-3.5 text-amber-500" />
              <span>Wajib Kode Token Sesi saat Siswa Memulai</span>
            </label>
            {wajibToken && (
              <div className="flex items-center gap-1.5">
                <Input
                  value={tokenSesi}
                  onChange={(e) => setTokenSesi(e.target.value.toUpperCase())}
                  maxLength={12}
                  className="w-28 h-8 text-xs font-mono font-black tracking-widest uppercase text-center"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setTokenSesi(makeClientToken())}
                  className="h-8 px-2"
                  title="Acak ulang token"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}
          </div>

          {/* Visibilitas Hasil Setelah Submit */}
          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={showResultToStudent}
                onChange={(e) => setShowResultToStudent(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <Eye className="w-3.5 h-3.5 text-emerald-500" />
              <span>Tampilkan Ringkasan Hasil ke Siswa setelah Selesai</span>
            </label>
            <div className="flex items-center gap-2 justify-end">
              <span className="text-[11px] font-bold text-slate-500">Visibilitas Rekap BK:</span>
              <select
                value={visibilityHasil}
                onChange={(e) => setVisibilityHasil(e.target.value as any)}
                className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold"
              >
                <option value="SENSITIVE">Rahasia BK (SENSITIVE)</option>
                <option value="LIMITED">Terbatas BK & Walas (LIMITED)</option>
                <option value="PUBLIC">Terbuka (PUBLIC)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Menyimpan...' : editingSesi ? 'Simpan Perubahan' : 'Terbitkan Sesi Digital'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
