import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCheck,
  Image as ImageIcon,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useSiswaOptions } from '@/hooks/useSiswaOptions';
import {
  EKOLOGI_PRLH_OPTIONS,
  ekologiApi,
  type EkologiAspekPrlh,
} from '@/api/kesiswaan/ekologi.api';

interface EkologiKaderAksiSectionProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  jurusanId?: string;
  kelasOptions: Array<{ value: string; label: string }>;
  isReadOnlyKelas?: boolean;
  canManageKader?: boolean;
  canVerifyAksi?: boolean;
}

const DIVISI_OPTIONS = [
  { value: 'UMUM', label: 'Umum / Lintas Pokja' },
  { value: 'KEBERSIHAN', label: 'Kebersihan, Sanitasi & Drainase' },
  { value: 'BANK_SAMPAH', label: 'Pengelolaan Sampah & Bank Sampah 3R' },
  { value: 'TAMAN', label: 'Penanaman & Pemeliharaan Tanaman' },
  { value: 'ENERGI_AIR', label: 'Konservasi Air & Energi' },
  { value: 'KAMPANYE', label: 'Kampanye, Publikasi & Inovasi PRLH' },
];

const JABATAN_OPTIONS = [
  { value: 'KETUA', label: 'Ketua Kader' },
  { value: 'KOORDINATOR_KELAS', label: 'Koordinator Kelas / Divisi' },
  { value: 'ANGGOTA', label: 'Anggota Kader' },
];

export const EkologiKaderAksiSection: React.FC<EkologiKaderAksiSectionProps> = ({
  tahunPelajaranId,
  semesterId,
  kelasId,
  jurusanId,
  kelasOptions,
  isReadOnlyKelas = false,
  canManageKader = true,
  canVerifyAksi = true,
}) => {
  const queryClient = useQueryClient();

  // State Form Kader Adiwiyata
  const [formKelasId, setFormKelasId] = useState(kelasId || '');
  const [selectedSiswaId, setSelectedSiswaId] = useState('');
  const [divisi, setDivisi] = useState('BANK_SAMPAH');
  const [jabatan, setJabatan] = useState('ANGGOTA');

  // State Verifikasi Aksi Ekologi
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [aspekFilter, setAspekFilter] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rejectTargetIds, setRejectTargetIds] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState('');
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (kelasId) setFormKelasId(kelasId);
  }, [kelasId]);

  const effectiveFormKelas = kelasId || formKelasId;

  const { options: siswaOptions, isLoading: loadingSiswa } = useSiswaOptions({
    kelasId: effectiveFormKelas || undefined,
    enabled: Boolean(effectiveFormKelas),
  });

  const { data: kadersData, isLoading: loadingKaders } = useQuery({
    queryKey: ['ekologi-kaders', tahunPelajaranId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listKaders({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
  });

  const { data: aksiList = [], isLoading: loadingAksi } = useQuery({
    queryKey: ['ekologi-aksi', tahunPelajaranId, semesterId, kelasId, jurusanId, statusFilter, aspekFilter],
    queryFn: () =>
      ekologiApi.listAksi({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        aspek_prlh: (aspekFilter as EkologiAspekPrlh) || undefined,
      }),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-kaders'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-aksi'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-rekap'] });
  };

  const addKaderMut = useMutation({
    mutationFn: () =>
      ekologiApi.addKader({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        siswa_id: selectedSiswaId,
        kelas_id: effectiveFormKelas || null,
        divisi,
        jabatan,
      }),
    onSuccess: () => {
      toast.success('Kader Adiwiyata berhasil ditambahkan.');
      setSelectedSiswaId('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menambah kader.'),
  });

  const removeKaderMut = useMutation({
    mutationFn: (id: string) => ekologiApi.removeKader(id),
    onSuccess: () => {
      toast.success('Kader dihapus.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghapus kader.'),
  });

  const verifyMut = useMutation({
    mutationFn: (payload: {
      ids: string[];
      status: 'VERIFIED' | 'REJECTED';
      catatan_verifikasi?: string | null;
    }) => ekologiApi.verifyAksi(payload),
    onSuccess: (_, vars) => {
      toast.success(
        vars.status === 'VERIFIED'
          ? `${vars.ids.length} aksi ekologi diverifikasi sah.`
          : `${vars.ids.length} aksi ekologi ditolak.`
      );
      setSelectedIds([]);
      setRejectTargetIds([]);
      setRejectReason('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal memproses verifikasi aksi.'),
  });

  const kaders = kadersData?.kaders || [];
  const rasioPersen = kadersData?.rasio_persen ?? 0;
  const totalKader = kadersData?.total_kader ?? 0;
  const totalSiswaAktif = kadersData?.total_siswa_aktif ?? 0;

  const selectablePendingIds = aksiList.filter((a) => a.status === 'PENDING').map((a) => a.id);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleToggleAllPending = () => {
    if (selectablePendingIds.length === 0) return;
    const allSelected = selectablePendingIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : selectablePendingIds);
  };

  const getAspectLabel = (aspek: EkologiAspekPrlh) =>
    EKOLOGI_PRLH_OPTIONS.find((opt) => opt.value === aspek)?.shortLabel || aspek;

  return (
    <div className="space-y-3">
      {/* 1. MANAJEMEN TIM KADER ADIWIYATA (POKJA SISWA) */}
      <Card noPadding className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              Tim Kader Adiwiyata (PermenLHK P.52/2019 — Minimal 20% Siswa)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Terdaftar <strong>{totalKader}</strong> dari <strong>{totalSiswaAktif}</strong> siswa ({rasioPersen}%).
            </p>
          </div>
          <Badge
            className={
              rasioPersen >= 20
                ? 'bg-emerald-600 text-white text-xs'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-xs'
            }
          >
            {rasioPersen >= 20 ? `Target ≥20% Tercapai (${rasioPersen}%)` : `Capaian Rasio: ${rasioPersen}% / 20%`}
          </Badge>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              rasioPersen >= 20 ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            style={{ width: `${Math.min(100, Math.round((rasioPersen / 20) * 100))}%` }}
          />
        </div>

        {/* Form Tambah Kader */}
        {canManageKader && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end bg-slate-50/80 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200/70 dark:border-slate-800">
            {!isReadOnlyKelas && (
              <div className="md:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Filter Kelas</label>
                <select
                  value={formKelasId}
                  onChange={(e) => {
                    setFormKelasId(e.target.value);
                    setSelectedSiswaId('');
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">-- Pilih Kelas --</option>
                  {kelasOptions.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={isReadOnlyKelas ? 'md:col-span-5 space-y-1' : 'md:col-span-4 space-y-1'}>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Pilih Siswa</label>
              <SearchableSelect
                value={selectedSiswaId}
                onValueChange={setSelectedSiswaId}
                options={siswaOptions}
                placeholder={effectiveFormKelas ? 'Cari nama / NIS siswa...' : 'Pilih kelas terlebih dahulu...'}
                isLoading={loadingSiswa}
                disabled={!effectiveFormKelas}
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Pokja / Divisi</label>
              <select
                value={divisi}
                onChange={(e) => setDivisi(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {DIVISI_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Jabatan</label>
              <select
                value={jabatan}
                onChange={(e) => setJabatan(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {JABATAN_OPTIONS.map((j) => (
                  <option key={j.value} value={j.value}>
                    {j.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={isReadOnlyKelas ? 'md:col-span-1' : 'md:col-span-1'}>
              <Button
                size="sm"
                className="w-full h-9 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={!selectedSiswaId || addKaderMut.isPending}
                onClick={() => addKaderMut.mutate()}
              >
                <UserPlus className="w-3.5 h-3.5 mr-1" />
                Angkat
              </Button>
            </div>
          </div>
        )}

        {/* Tabel Kader */}
        {loadingKaders ? (
          <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : kaders.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">
            Belum ada kader Adiwiyata terdaftar pada filter ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10.5px] uppercase text-slate-500">
                  <th className="py-1.5 pr-3">Nama Siswa</th>
                  <th className="py-1.5 pr-3">NIS</th>
                  <th className="py-1.5 pr-3">Kelas</th>
                  <th className="py-1.5 pr-3">Divisi Pokja</th>
                  <th className="py-1.5 pr-3">Jabatan</th>
                  {canManageKader && <th className="py-1.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {kaders.map((k) => (
                  <tr key={k.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-1.5 pr-3 font-bold text-slate-800 dark:text-slate-100">
                      {k.Siswa?.nama_siswa || '-'}
                    </td>
                    <td className="py-1.5 pr-3 font-mono text-slate-500">{k.Siswa?.nis || '-'}</td>
                    <td className="py-1.5 pr-3">{k.Kelas?.nama_kelas || '-'}</td>
                    <td className="py-1.5 pr-3">
                      <Badge variant="outline" className="text-[10px]">
                        {DIVISI_OPTIONS.find((d) => d.value === k.divisi)?.label || k.divisi}
                      </Badge>
                    </td>
                    <td className="py-1.5 pr-3">
                      <Badge className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px]">
                        {JABATAN_OPTIONS.find((j) => j.value === k.jabatan)?.label || k.jabatan}
                      </Badge>
                    </td>
                    {canManageKader && (
                      <td className="py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => removeKaderMut.mutate(k.id)}
                          disabled={removeKaderMut.isPending}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg cursor-pointer"
                          title="Hapus kader"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* 2. ANTREAN VERIFIKASI AKSI EKOLOGI SISWA */}
      <Card noPadding className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              Antrean Verifikasi Aksi Nyata Ekologi Siswa
            </h4>
            <p className="text-xs text-slate-500">
              Verifikasi bukti foto aksi siswa pada 6 aspek PRLH sebelum masuk ke nilai semester.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setSelectedIds([]);
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="ALL">Semua Status</option>
              <option value="PENDING">Menunggu Verifikasi</option>
              <option value="VERIFIED">Terverifikasi (Sah)</option>
              <option value="REJECTED">Ditolak</option>
            </select>

            <select
              value={aspekFilter}
              onChange={(e) => setAspekFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="">Semua 6 Aspek PRLH</option>
              {EKOLOGI_PRLH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Batch Action Bar */}
        {canVerifyAksi && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
              {selectedIds.length} aksi terpilih
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white h-8"
                disabled={verifyMut.isPending}
                onClick={() => verifyMut.mutate({ ids: selectedIds, status: 'VERIFIED' })}
              >
                <CheckCheck className="w-3.5 h-3.5 mr-1" />
                Setujui Massal
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-rose-300 text-rose-600 hover:bg-rose-50 h-8"
                disabled={verifyMut.isPending}
                onClick={() => setRejectTargetIds(selectedIds)}
              >
                <X className="w-3.5 h-3.5 mr-1" />
                Tolak Massal
              </Button>
            </div>
          </div>
        )}

        {/* Modal/Box Alasan Penolakan */}
        {canVerifyAksi && rejectTargetIds.length > 0 && (
          <div className="p-3 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2">
            <p className="text-xs font-bold text-rose-800 dark:text-rose-200">
              Alasan Penolakan ({rejectTargetIds.length} aksi dipilih — wajib diisi)
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Foto tidak menunjukkan aksi kebersihan secara jelas..."
                className="flex-1 h-9 px-3 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="bg-rose-600 hover:bg-rose-700 text-white h-9"
                  disabled={!rejectReason.trim() || verifyMut.isPending}
                  onClick={() =>
                    verifyMut.mutate({
                      ids: rejectTargetIds,
                      status: 'REJECTED',
                      catatan_verifikasi: rejectReason.trim(),
                    })
                  }
                >
                  Konfirmasi Tolak
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9"
                  onClick={() => {
                    setRejectTargetIds([]);
                    setRejectReason('');
                  }}
                >
                  Batal
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Tabel Antrean Aksi */}
        {loadingAksi ? (
          <div className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : aksiList.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-8">
            Tidak ada log aksi ekologi pada filter ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10.5px] uppercase text-slate-500">
                  {canVerifyAksi && (
                    <th className="py-2 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={
                          selectablePendingIds.length > 0 &&
                          selectablePendingIds.every((id) => selectedIds.includes(id))
                        }
                        onChange={handleToggleAllPending}
                        title="Pilih semua PENDING"
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="py-2 pr-2">Tanggal</th>
                  <th className="py-2 pr-2">Siswa &amp; Kelas</th>
                  <th className="py-2 pr-2">Aspek PRLH</th>
                  <th className="py-2 pr-2">Judul Aksi</th>
                  <th className="py-2 pr-2">Foto</th>
                  <th className="py-2 pr-2">Status</th>
                  {canVerifyAksi && <th className="py-2 text-right">Verifikasi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {aksiList.map((a) => {
                  const isPending = a.status === 'PENDING';
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      {canVerifyAksi && (
                        <td className="py-2 pr-2">
                          {isPending && (
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(a.id)}
                              onChange={() => toggleSelect(a.id)}
                              className="rounded border-slate-300"
                            />
                          )}
                        </td>
                      )}
                      <td className="py-2 pr-2 whitespace-nowrap font-mono text-slate-500">
                        {new Date(a.tanggal).toLocaleDateString('id-ID')}
                      </td>
                      <td className="py-2 pr-2">
                        <p className="font-bold text-slate-800 dark:text-slate-100">{a.Siswa?.nama_siswa || '-'}</p>
                        <p className="text-[10.5px] text-slate-500">{a.Kelas?.nama_kelas || '-'}</p>
                      </td>
                      <td className="py-2 pr-2">
                        <Badge variant="outline" className="text-[10px]">
                          {getAspectLabel(a.aspek_prlh)}
                        </Badge>
                      </td>
                      <td className="py-2 pr-2 max-w-[260px]">
                        <p className="font-semibold text-slate-800 dark:text-slate-100">{a.judul_aksi}</p>
                        {a.deskripsi && <p className="text-[11px] text-slate-500 line-clamp-2">{a.deskripsi}</p>}
                        {a.catatan_verifikasi && (
                          <p className="text-[10.5px] text-rose-600 mt-0.5 italic">
                            Catatan: {a.catatan_verifikasi}
                          </p>
                        )}
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-1">
                          {a.foto_sebelum_url && (
                            <button
                              type="button"
                              onClick={() => setPreviewPhoto(a.foto_sebelum_url || null)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] hover:bg-slate-200 cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" /> Sebelum
                            </button>
                          )}
                          {a.foto_sesudah_url && (
                            <button
                              type="button"
                              onClick={() => setPreviewPhoto(a.foto_sesudah_url || null)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] hover:bg-emerald-100 cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" /> Sesudah
                            </button>
                          )}
                          {!a.foto_sebelum_url && !a.foto_sesudah_url && (
                            <span className="text-[10.5px] text-slate-400">-</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 pr-2">
                        {a.status === 'VERIFIED' ? (
                          <Badge className="bg-emerald-600 text-white text-[10px]">Sah (+{a.poin})</Badge>
                        ) : a.status === 'REJECTED' ? (
                          <Badge className="bg-rose-600 text-white text-[10px]">Ditolak</Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px]">
                            Menunggu
                          </Badge>
                        )}
                      </td>
                      {canVerifyAksi && (
                        <td className="py-2 text-right whitespace-nowrap">
                          {a.status !== 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={() => verifyMut.mutate({ ids: [a.id], status: 'VERIFIED' })}
                              disabled={verifyMut.isPending}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-bold hover:bg-emerald-700 mr-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" /> Sah
                            </button>
                          )}
                          {a.status !== 'REJECTED' && (
                            <button
                              type="button"
                              onClick={() => setRejectTargetIds([a.id])}
                              disabled={verifyMut.isPending}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-300 text-rose-600 text-[10.5px] font-bold hover:bg-rose-50 cursor-pointer"
                            >
                              <X className="w-3 h-3" /> Tolak
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Lightbox Preview Foto */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-slate-900 rounded-2xl p-3 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Bukti Foto Aksi Ekologi
              </span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewPhoto}
              alt="Bukti aksi ekologi"
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-100 dark:bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
};
