import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  Search,
  Trash2,
  ChevronDown,
  ChevronRight,
  Sparkles,
  GraduationCap,
  MapPin,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal, Button, Badge, Input } from '@/components/ui';
import {
  bpbkSnbpApi,
  bpbkSnbpQueryKeys,
  type BkPerguruanTinggi,
  type PtnJenis,
} from '@/api/bpbkSnbp.api';
import { cn } from '@/lib/utils';

export interface SnbpPtnDirectoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isSmpMode?: boolean;
}

const JENIS_OPTIONS: Array<{ id: 'ALL' | PtnJenis; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'PTN', label: 'PTN' },
  { id: 'POLITEKNIK', label: 'Politeknik' },
  { id: 'PTKIN', label: 'PTKIN' },
  { id: 'KEDINASAN', label: 'Kedinasan' },
  { id: 'PTS', label: 'PTS' },
  { id: 'SEKOLAH_LANJUTAN', label: 'SMA/SMK' },
];

export const SnbpPtnDirectoryModal: React.FC<SnbpPtnDirectoryModalProps> = React.memo(({
  isOpen,
  onClose,
  isSmpMode = false,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [jenisFilter, setJenisFilter] = useState<'ALL' | PtnJenis>('ALL');
  const [expandedPtnId, setExpandedPtnId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(50);

  // Add Kampus state
  const [showAddPtn, setShowAddPtn] = useState(false);
  const [newNama, setNewNama] = useState('');
  const [newSingkatan, setNewSingkatan] = useState('');
  const [newJenis, setNewJenis] = useState<PtnJenis>(isSmpMode ? 'SEKOLAH_LANJUTAN' : 'PTN');
  const [newKota, setNewKota] = useState('');
  const [newAkreditasi, setNewAkreditasi] = useState('UNGGUL');

  // Inline Add Prodi state
  const [prodiNama, setProdiNama] = useState('');
  const [prodiJenjang, setProdiJenjang] = useState(isSmpMode ? 'SMA' : 'S1');
  const [prodiDayaTampung, setProdiDayaTampung] = useState('');

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: bpbkSnbpQueryKeys.ptnCatalog({}),
    queryFn: () => bpbkSnbpApi.listPtnCatalog(),
    enabled: isOpen,
    staleTime: 3 * 60 * 1000,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((ptn) => {
      if (jenisFilter !== 'ALL' && ptn.jenis !== jenisFilter) return false;
      if (!q) return true;
      return (
        ptn.nama.toLowerCase().includes(q) ||
        (ptn.singkatan || '').toLowerCase().includes(q) ||
        (ptn.kota || '').toLowerCase().includes(q) ||
        ptn.Prodi?.some((pr) => pr.nama.toLowerCase().includes(q))
      );
    });
  }, [catalog, jenisFilter, search]);

  const visibleItems = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: bpbkSnbpQueryKeys.ptnCatalog({}), exact: false });

  const seedMutation = useMutation({
    mutationFn: () => bpbkSnbpApi.seedNationalPtn(),
    onSuccess: async (res) => {
      const srcLabel = res.source === 'LICENSE_SERVER' ? 'Server Lisensi' : 'Preset Lokal';
      toast.success(`Katalog Nasional (${srcLabel}) disinkronkan (+${res.created_ptn} kampus, +${res.created_prodi} prodi).`);
      await invalidate();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        'Gagal memuat katalog nasional.';
      toast.error(msg);
    },
  });

  const createPtnMutation = useMutation({
    mutationFn: () =>
      bpbkSnbpApi.createPtn({
        nama: newNama.trim(),
        singkatan: newSingkatan.trim() || null,
        jenis: newJenis,
        kota: newKota.trim() || null,
        akreditasi: newAkreditasi || null,
      }),
    onSuccess: async (created) => {
      toast.success(`${created.nama} ditambahkan ke direktori.`);
      setNewNama('');
      setNewSingkatan('');
      setNewKota('');
      setShowAddPtn(false);
      setExpandedPtnId(created.id);
      await invalidate();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        'Gagal menambahkan kampus (pastikan nama belum duplikat).';
      toast.error(msg);
    },
  });

  const deletePtnMutation = useMutation({
    mutationFn: (id: string) => bpbkSnbpApi.deletePtn(id),
    onSuccess: async () => {
      toast.success('Kampus dihapus dari direktori.');
      await invalidate();
    },
    onError: () => toast.error('Gagal menghapus kampus.'),
  });

  const createProdiMutation = useMutation({
    mutationFn: (ptnId: string) =>
      bpbkSnbpApi.createProdi(ptnId, {
        nama: prodiNama.trim(),
        jenjang: prodiJenjang,
        daya_tampung: prodiDayaTampung ? Number(prodiDayaTampung) : null,
      }),
    onSuccess: async () => {
      toast.success('Program studi ditambahkan.');
      setProdiNama('');
      setProdiDayaTampung('');
      await invalidate();
    },
    onError: () => toast.error('Gagal menambahkan program studi.'),
  });

  const deleteProdiMutation = useMutation({
    mutationFn: (prodiId: string) => bpbkSnbpApi.deleteProdi(prodiId),
    onSuccess: async () => {
      toast.success('Program studi dihapus.');
      await invalidate();
    },
    onError: () => toast.error('Gagal menghapus program studi.'),
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isSmpMode ? 'Direktori Sekolah Lanjutan (SMA/SMK/MA)' : 'Direktori Perguruan Tinggi & Program Studi'}
      size="3xl"
    >
      <div className="p-4 sm:p-5 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama kampus, singkatan, kota, atau prodi..."
              className="pl-8 h-9 text-xs rounded-xl"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {!isSmpMode && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={seedMutation.isPending}
                onClick={() => seedMutation.mutate()}
                className="text-xs font-bold gap-1.5 border-indigo-200 text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100"
              >
                <Sparkles size={13} />
                <span>{seedMutation.isPending ? 'Memuat...' : 'Sinkron Katalog Nasional'}</span>
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setShowAddPtn((v) => !v)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1"
            >
              <Plus size={14} />
              <span>{isSmpMode ? 'Tambah Sekolah' : 'Tambah Kampus'}</span>
            </Button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {JENIS_OPTIONS?.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setJenisFilter(opt.id)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap border cursor-pointer',
                jenisFilter === opt.id
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 text-slate-600 border-slate-200 dark:border-slate-700'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Form Tambah Kampus Baru */}
        {showAddPtn && (
          <div className="p-3.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2.5">
            <div className="font-extrabold text-indigo-800 dark:text-indigo-200 flex items-center gap-1.5">
              <Building2 size={14} />
              <span>{isSmpMode ? 'Tambah Sekolah Lanjutan Baru' : 'Tambah Perguruan Tinggi Baru'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                value={newNama}
                onChange={(e) => setNewNama(e.target.value)}
                placeholder={isSmpMode ? 'Nama Sekolah (mis. SMAN 1 Purwakarta)' : 'Nama Kampus (mis. Politeknik Negeri Bandung)'}
                className="h-8 text-xs bg-white dark:bg-slate-900"
              />
              <Input
                value={newSingkatan}
                onChange={(e) => setNewSingkatan(e.target.value)}
                placeholder="Singkatan (mis. POLBAN / ITB)"
                className="h-8 text-xs bg-white dark:bg-slate-900"
              />
              <select
                value={newJenis}
                onChange={(e) => setNewJenis(e.target.value as PtnJenis)}
                className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="PTN">PTN (Universitas / Institut Negeri)</option>
                <option value="POLITEKNIK">Politeknik Negeri (Vokasi)</option>
                <option value="PTKIN">PTKIN (UIN / IAIN)</option>
                <option value="KEDINASAN">Sekolah Kedinasan</option>
                <option value="PTS">PTS (Swasta)</option>
                <option value="SEKOLAH_LANJUTAN">Sekolah Lanjutan (SMA / SMK / MA)</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={newKota}
                  onChange={(e) => setNewKota(e.target.value)}
                  placeholder="Kota (mis. Bandung)"
                  className="h-8 text-xs bg-white dark:bg-slate-900"
                />
                <select
                  value={newAkreditasi}
                  onChange={(e) => setNewAkreditasi(e.target.value)}
                  className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="UNGGUL">Unggul</option>
                  <option value="A">A</option>
                  <option value="BAIK_SEKALI">Baik Sekali</option>
                  <option value="B">B</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="xs" onClick={() => setShowAddPtn(false)}>
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="xs"
                disabled={!newNama.trim() || createPtnMutation.isPending}
                onClick={() => createPtnMutation.mutate()}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {createPtnMutation.isPending ? 'Menyimpan...' : 'Simpan Kampus'}
              </Button>
            </div>
          </div>
        )}

        {/* Daftar Kampus & Program Studi */}
        {isLoading ? (
          <div className="py-12 text-center text-slate-400">Memuat direktori Perguruan Tinggi...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-slate-400 border border-dashed rounded-xl">
            Belum ada data kampus yang cocok. Klik <strong>Sinkron Katalog Nasional</strong> atau <strong>Tambah Kampus</strong>.
          </div>
        ) : (
          <div className="space-y-2">
            {visibleItems?.map((ptn: BkPerguruanTinggi) => {
              const isOpenRow = expandedPtnId === ptn.id;
              return (
                <div
                  key={ptn.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <div
                    onClick={() => setExpandedPtnId(isOpenRow ? null : ptn.id)}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isOpenRow ? (
                        <ChevronDown size={15} className="text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight size={15} className="text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-800 dark:text-white truncate flex items-center gap-1.5">
                          <span>{ptn.nama}</span>
                          {ptn.singkatan && (
                            <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {ptn.singkatan}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className="font-bold text-slate-600 dark:text-slate-300">{ptn.jenis}</span>
                          {ptn.kota && (
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin size={10} /> {ptn.kota}
                            </span>
                          )}
                          {ptn.akreditasi && <span>• Akreditasi {ptn.akreditasi}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {ptn.Prodi?.length || 0} Prodi
                      </Badge>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Hapus ${ptn.nama} beserta seluruh prodinya?`)) {
                            deletePtnMutation.mutate(ptn.id);
                          }
                        }}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                        title="Hapus Kampus"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {isOpenRow && (
                    <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      {/* Daftar Prodi */}
                      <div className="flex flex-wrap gap-1.5">
                        {(ptn.Prodi || []).length === 0 ? (
                          <span className="text-[11px] text-slate-400 italic">Belum ada program studi terdaftar.</span>
                        ) : (
                          ptn.Prodi?.map((pr) => (
                            <span
                              key={pr.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                            >
                              <GraduationCap size={11} className="text-indigo-500" />
                              <span className="font-mono text-[10px] font-black text-indigo-600">{pr.jenjang}</span>
                              <span>{pr.nama}</span>
                              {pr.daya_tampung ? (
                                <span className="text-[10px] text-slate-400">(Kuota {pr.daya_tampung})</span>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => deleteProdiMutation.mutate(pr.id)}
                                className="text-rose-400 hover:text-rose-600 cursor-pointer ml-0.5"
                                title="Hapus Prodi"
                              >
                                ×
                              </button>
                            </span>
                          ))
                        )}
                      </div>

                      {/* Inline Tambah Prodi */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
                        <select
                          value={prodiJenjang}
                          onChange={(e) => setProdiJenjang(e.target.value)}
                          className="h-7 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold"
                        >
                          <option value="S1">S1</option>
                          <option value="D4">D4</option>
                          <option value="D3">D3</option>
                          <option value="D2">D2</option>
                          <option value="SMA">SMA</option>
                          <option value="SMK">SMK</option>
                        </select>
                        <Input
                          value={prodiNama}
                          onChange={(e) => setProdiNama(e.target.value)}
                          placeholder="Tambah nama program studi..."
                          className="h-7 text-[11px] flex-1 min-w-[160px] bg-white dark:bg-slate-900"
                        />
                        <Input
                          type="number"
                          min={0}
                          value={prodiDayaTampung}
                          onChange={(e) => setProdiDayaTampung(e.target.value)}
                          placeholder="Kuota (ops.)"
                          className="h-7 text-[11px] w-24 bg-white dark:bg-slate-900"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={!prodiNama.trim() || createProdiMutation.isPending}
                          onClick={() => createProdiMutation.mutate(ptn.id)}
                          className="h-7 px-2.5 text-[11px] font-bold border-indigo-300 text-indigo-700"
                        >
                          <Plus size={12} className="mr-0.5" /> Tambah Prodi
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {filtered.length > visibleLimit && (
              <div className="pt-2 flex flex-col items-center gap-1.5">
                <p className="text-[11px] text-slate-500">
                  Menampilkan {visibleItems.length.toLocaleString('id-ID')} dari {filtered.length.toLocaleString('id-ID')} kampus
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setVisibleLimit((prev) => prev + 50)}
                  className="text-xs font-bold"
                >
                  Tampilkan 50 Kampus Berikutnya
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
});

SnbpPtnDirectoryModal.displayName = 'SnbpPtnDirectoryModal';
export default SnbpPtnDirectoryModal;
