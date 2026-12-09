import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal, Button, Badge } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import {
  Award,
  AlertTriangle,
  CheckCircle2,
  UserX,
  Plus,
  Trash2,
  Save,
  GraduationCap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  bpbkSnbpApi,
  bpbkSnbpQueryKeys,
  type BkSnbpCandidate,
  type MultiJenjangEligibilityPolicy,
  type SnbpCandidateStatus,
} from '@/api/bpbkSnbp.api';
import { cn } from '@/lib/utils';

interface SnbpCandidateModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: BkSnbpCandidate | null;
  policy: MultiJenjangEligibilityPolicy;
  isLocked?: boolean;
  readOnly?: boolean;
}

export const SnbpCandidateModal: React.FC<SnbpCandidateModalProps> = ({
  isOpen,
  onClose,
  candidate,
  policy,
  isLocked = false,
  readOnly = false,
}) => {
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<SnbpCandidateStatus>('ELIGIBLE');
  const [ptn1, setPtn1] = useState('');
  const [prodi1, setProdi1] = useState('');
  const [ptn2, setPtn2] = useState('');
  const [prodi2, setProdi2] = useState('');
  const [alasanMundur, setAlasanMundur] = useState('');
  const [catatanKonseling, setCatatanKonseling] = useState('');
  const [prestasi, setPrestasi] = useState<Array<{ judul: string; tingkat?: string; tahun?: string }>>([]);

  // Muat direktori PTN & Prodi agar penamaan 100% seragam & deteksi bentrok akurat
  const { data: ptnCatalog = [] } = useQuery({
    queryKey: bpbkSnbpQueryKeys.ptnCatalog({}),
    queryFn: () => bpbkSnbpApi.listPtnCatalog(),
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });

  const ptnOptions = useMemo(
    () =>
      ptnCatalog?.map((ptn) => ({
        value: ptn.singkatan ? `${ptn.nama} (${ptn.singkatan})` : ptn.nama,
        label: ptn.singkatan ? `${ptn.singkatan} — ${ptn.nama}` : ptn.nama,
      })) || [],
    [ptnCatalog]
  );

  const findProdiOptions = (selectedPtnValue: string) => {
    if (!selectedPtnValue) return [];
    const norm = selectedPtnValue.trim().toLowerCase();
    const matched = ptnCatalog.find((ptn) => {
      const fullLabel = ptn.singkatan ? `${ptn.nama} (${ptn.singkatan})` : ptn.nama;
      return (
        fullLabel.toLowerCase() === norm ||
        ptn.nama.toLowerCase() === norm ||
        (ptn.singkatan && ptn.singkatan.toLowerCase() === norm)
      );
    });
    return (
      matched?.Prodi?.map((pr) => ({
        value: `${pr.jenjang} - ${pr.nama}`,
        label: `[${pr.jenjang}] ${pr.nama}`,
      })) || []
    );
  };

  const prodi1Options = useMemo(() => findProdiOptions(ptn1), [ptnCatalog, ptn1]);
  const prodi2Options = useMemo(() => findProdiOptions(ptn2), [ptnCatalog, ptn2]);

  useEffect(() => {
    if (isOpen && candidate) {
      setStatus(candidate.status);
      setPtn1(candidate.ptn_pilihan_1 || '');
      setProdi1(candidate.prodi_pilihan_1 || '');
      setPtn2(candidate.ptn_pilihan_2 || '');
      setProdi2(candidate.prodi_pilihan_2 || '');
      setAlasanMundur(candidate.alasan_mundur || '');
      setCatatanKonseling(candidate.catatan_konseling || '');
      setPrestasi(Array.isArray(candidate.prestasi_json) ? candidate.prestasi_json : []);
    }
  }, [isOpen, candidate]);

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!candidate) throw new Error('Kandidat tidak ditemukan');
      return bpbkSnbpApi.updateCandidate(candidate.id, {
        ...(!isLocked ? { status } : {}),
        ptn_pilihan_1: ptn1 || null,
        prodi_pilihan_1: prodi1 || null,
        ptn_pilihan_2: ptn2 || null,
        prodi_pilihan_2: prodi2 || null,
        prestasi_json: prestasi.filter((p) => p.judul.trim().length > 0).slice(0, 3),
        alasan_mundur: status === 'MENGUNDURKAN_DIRI' ? (alasanMundur || null) : null,
        catatan_konseling: catatanKonseling || null,
      });
    },
    onSuccess: async () => {
      toast.success(
        status === 'MENGUNDURKAN_DIRI' && candidate?.status !== 'MENGUNDURKAN_DIRI'
          ? 'Siswa ditandai Mengundurkan Diri & slot cadangan otomatis dipromosikan!'
          : 'Data konseling & pilihan prodi siswa berhasil disimpan.'
      );
      await queryClient.invalidateQueries({ queryKey: bpbkSnbpQueryKeys.all, exact: false, refetchType: 'all' });
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal memperbarui data kandidat');
    },
  });

  if (!candidate) return null;

  const isSmpMode = policy.mode === 'SPMB_LANJUTAN';

  const handleAddPrestasi = () => {
    if (prestasi.length >= 3) {
      toast.error('Maksimal 3 prestasi terbaik untuk portofolio SNBP.');
      return;
    }
    setPrestasi([...prestasi, { judul: '', tingkat: 'Provinsi', tahun: '2026' }]);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isSmpMode ? 'Konseling Peminatan Sekolah Lanjutan' : 'Konseling Karir & Pilihan Prodi SNBP'}
      size="2xl"
    >
      <div className="space-y-4">
        {/* Identitas Siswa */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PersonPhoto name={candidate.Siswa.nama_siswa} foto={candidate.Siswa.foto} variant="circle" size="md" />
            <div className="min-w-0">
              <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                {candidate.Siswa.nama_siswa}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {candidate.Kelas?.nama_kelas || '-'} • {candidate.Jurusan?.nama || 'Umum'} • NISN:{' '}
                <span className="font-mono">{candidate.Siswa.nisn || 'Belum Terdata'}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="outline" className="text-xs font-mono font-black bg-indigo-50 text-indigo-700 border-indigo-200">
              Peringkat #{candidate.peringkat_jurusan} • Rata² {candidate.rata_rata_akhir.toFixed(2)}
            </Badge>
            {candidate.riasec_code && (
              <Badge variant="outline" className="text-xs font-bold bg-amber-50 text-amber-800 border-amber-200">
                RIASEC: {candidate.riasec_code}
              </Badge>
            )}
          </div>
        </div>

        {/* Peringatan Bentrok / Minat */}
        {(candidate.needs_resign_confirmation || candidate.conflicts.length > 0) && (
          <div className="space-y-2">
            {candidate.needs_resign_confirmation && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Hasil Asesmen Peminatan siswa menunjukkan minat utama <strong>{candidate.minat_asesmen}</strong>.
                  Konfirmasikan apakah siswa tetap ikut SNBP atau bersedia mengundurkan diri agar kuota dapat diberikan ke siswa cadangan.
                </span>
              </div>
            )}
            {candidate.conflicts.map((conf) => (
              <div
                key={`${conf.pilihan}-${conf.ptn}`}
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2"
              >
                <AlertTriangle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Deteksi Bentrok Pilihan {conf.pilihan}:</strong> {conf.ptn} — {conf.prodi} juga dipilih oleh{' '}
                  {conf.peers.map((p) => `${p.nama} (#${p.rank})`).join(', ')}.
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Keputusan Status Eligible / Pengunduran Diri */}
        {!isSmpMode && (
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
              Status Keikutsertaan SNBP
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={readOnly || isLocked}
                onClick={() => setStatus(candidate.status === 'MENGUNDURKAN_DIRI' ? 'ELIGIBLE' : candidate.status)}
                className={cn(
                  'p-2.5 rounded-xl border text-left text-xs font-bold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60',
                  status !== 'MENGUNDURKAN_DIRI'
                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                )}
              >
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>Aktif dalam Pemeringkatan ({candidate.status === 'MENGUNDURKAN_DIRI' ? 'Kembalikan ke Ranking' : candidate.status})</span>
              </button>

              <button
                type="button"
                disabled={readOnly || isLocked}
                onClick={() => setStatus('MENGUNDURKAN_DIRI')}
                className={cn(
                  'p-2.5 rounded-xl border text-left text-xs font-bold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60',
                  status === 'MENGUNDURKAN_DIRI'
                    ? 'border-rose-500 bg-rose-50/80 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                )}
              >
                <UserX size={15} className="text-rose-600 shrink-0" />
                <span>Mengundurkan Diri (Promosikan Cadangan)</span>
              </button>
            </div>

            {status === 'MENGUNDURKAN_DIRI' && (
              <input
                type="text"
                disabled={readOnly}
                value={alasanMundur}
                onChange={(e) => setAlasanMundur(e.target.value)}
                placeholder="Alasan pengunduran diri (mis. Bekerja di DUDI / Kedinasan / Kuliah Swasta)..."
                className="w-full h-9 px-3 text-xs rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900"
              />
            )}
          </div>
        )}

        {/* Pilihan PTN / Sekolah Lanjutan & Prodi (Terhubung Direktori Master PTN) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
              <GraduationCap size={14} />
              <span>{isSmpMode ? 'Target Sekolah Pilihan 1' : 'Pilihan 1 (PTN & Prodi)'}</span>
            </div>
            {ptnOptions.length > 0 && !readOnly ? (
              <SearchableSelect
                options={[{ value: '', label: '-- Pilih dari Direktori PTN --' }, ...ptnOptions]}
                value={ptnOptions.some((o) => o.value === ptn1) ? ptn1 : ''}
                onValueChange={(val) => {
                  setPtn1(val);
                  if (val) setProdi1('');
                }}
                placeholder={isSmpMode ? 'Cari Sekolah Tujuan 1...' : 'Cari PTN / Politeknik 1...'}
                className="h-8 text-xs"
              />
            ) : null}
            <input
              type="text"
              disabled={readOnly}
              value={ptn1}
              onChange={(e) => setPtn1(e.target.value)}
              placeholder={isSmpMode ? 'Atau ketik nama sekolah tujuan 1' : 'Atau ketik manual nama PTN / Politeknik'}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            {prodi1Options.length > 0 && !readOnly ? (
              <SearchableSelect
                options={[{ value: '', label: '-- Pilih Prodi Terdaftar --' }, ...prodi1Options]}
                value={prodi1Options.some((o) => o.value === prodi1) ? prodi1 : ''}
                onValueChange={(val) => setProdi1(val)}
                placeholder="Pilih Program Studi..."
                className="h-8 text-xs"
              />
            ) : null}
            <input
              type="text"
              disabled={readOnly}
              value={prodi1}
              onChange={(e) => setProdi1(e.target.value)}
              placeholder={isSmpMode ? 'Jalur / Jurusan (mis. IPA / RPL)' : 'Atau ketik manual Program Studi'}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <GraduationCap size={14} />
              <span>{isSmpMode ? 'Target Sekolah Pilihan 2' : 'Pilihan 2 (PTN & Prodi)'}</span>
            </div>
            {ptnOptions.length > 0 && !readOnly ? (
              <SearchableSelect
                options={[{ value: '', label: '-- Pilih dari Direktori PTN --' }, ...ptnOptions]}
                value={ptnOptions.some((o) => o.value === ptn2) ? ptn2 : ''}
                onValueChange={(val) => {
                  setPtn2(val);
                  if (val) setProdi2('');
                }}
                placeholder={isSmpMode ? 'Cari Sekolah Tujuan 2...' : 'Cari PTN / Politeknik 2...'}
                className="h-8 text-xs"
              />
            ) : null}
            <input
              type="text"
              disabled={readOnly}
              value={ptn2}
              onChange={(e) => setPtn2(e.target.value)}
              placeholder={isSmpMode ? 'Atau ketik nama sekolah tujuan 2' : 'Atau ketik manual nama PTN / Politeknik'}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            {prodi2Options.length > 0 && !readOnly ? (
              <SearchableSelect
                options={[{ value: '', label: '-- Pilih Prodi Terdaftar --' }, ...prodi2Options]}
                value={prodi2Options.some((o) => o.value === prodi2) ? prodi2 : ''}
                onValueChange={(val) => setProdi2(val)}
                placeholder="Pilih Program Studi..."
                className="h-8 text-xs"
              />
            ) : null}
            <input
              type="text"
              disabled={readOnly}
              value={prodi2}
              onChange={(e) => setProdi2(e.target.value)}
              placeholder={isSmpMode ? 'Jalur / Jurusan' : 'Atau ketik manual Program Studi'}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        </div>

        {/* Prestasi Portofolio (Maksimal 3 sesuai SNBP) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Award size={14} className="text-amber-500" />
              <span>Portofolio Prestasi Terbaik (Maks. 3)</span>
            </span>
            {!readOnly && prestasi.length < 3 && (
              <Button type="button" variant="outline" size="xs" onClick={handleAddPrestasi} className="text-xs gap-1">
                <Plus size={12} />
                <span>Tambah Prestasi</span>
              </Button>
            )}
          </div>
          {prestasi.map((pr, idx) => (
            <div key={idx} className="flex items-center gap-2 text-xs">
              <input
                type="text"
                disabled={readOnly}
                value={pr.judul}
                onChange={(e) => {
                  const next = [...prestasi];
                  next[idx] = { ...next[idx], judul: e.target.value };
                  setPrestasi(next);
                }}
                placeholder="Nama Lomba / Sertifikat Kejuaraan..."
                className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                type="text"
                disabled={readOnly}
                value={pr.tingkat || ''}
                onChange={(e) => {
                  const next = [...prestasi];
                  next[idx] = { ...next[idx], tingkat: e.target.value };
                  setPrestasi(next);
                }}
                placeholder="Tingkat"
                className="w-28 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setPrestasi(prestasi.filter((_, i) => i !== idx))}
                  className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Catatan Konseling BK */}
        <div className="space-y-1">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
            Catatan Konseling Karir Guru BK
          </label>
          <textarea
            rows={2}
            disabled={readOnly}
            value={catatanKonseling}
            onChange={(e) => setCatatanKonseling(e.target.value)}
            placeholder="Catatan hasil wawancara minat, dukungan orang tua, atau arahan prodi..."
            className="w-full p-2.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
          {!readOnly && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5"
            >
              <Save size={14} />
              <span>{updateMutation.isPending ? 'Menyimpan...' : 'Simpan Keputusan BK'}</span>
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};
