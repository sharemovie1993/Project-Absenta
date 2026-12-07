import React, { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, MapPin, Plus, Sparkles, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ekologiApi } from '@/api/kesiswaan/ekologi.api';

interface EkologiZonaInspeksiSectionProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  jurusanId?: string;
  kelasOptions: Array<{ value: string; label: string }>;
  isReadOnlyKelas?: boolean;
  canInputInspeksi?: boolean;
  canManageMasterZona?: boolean;
}

export const EkologiZonaInspeksiSection: React.FC<EkologiZonaInspeksiSectionProps> = ({
  tahunPelajaranId,
  semesterId,
  kelasId,
  jurusanId,
  kelasOptions,
  isReadOnlyKelas = false,
  canInputInspeksi = true,
  canManageMasterZona = true,
}) => {
  const queryClient = useQueryClient();

  const [newZonaNama, setNewZonaNama] = useState('');
  const [newZonaKategori, setNewZonaKategori] = useState<'KELAS' | 'TAMAN' | 'BENGKEL' | 'SANITASI' | 'UMUM'>('KELAS');
  const [newZonaKelasId, setNewZonaKelasId] = useState(kelasId || '');

  const [inspeksiZonaId, setInspeksiZonaId] = useState('');
  const [inspeksiTanggal, setInspeksiTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [skorKebersihan, setSkorKebersihan] = useState(22);
  const [skorSanitasi, setSkorSanitasi] = useState(22);
  const [skorAir, setSkorAir] = useState(22);
  const [skorEnergi, setSkorEnergi] = useState(22);
  const [inspeksiCatatan, setInspeksiCatatan] = useState('');

  useEffect(() => {
    if (kelasId) setNewZonaKelasId(kelasId);
  }, [kelasId]);

  const { data: zonas = [], isLoading: loadingZonas } = useQuery({
    queryKey: ['ekologi-zonas', kelasId, jurusanId],
    queryFn: () => ekologiApi.listZonas({ kelas_id: kelasId || undefined, jurusan_id: jurusanId || undefined }),
  });

  useEffect(() => {
    if (zonas.length > 0 && (!inspeksiZonaId || !zonas.some((z) => z.id === inspeksiZonaId))) {
      setInspeksiZonaId(zonas[0].id);
    }
  }, [zonas, inspeksiZonaId]);

  const { data: inspeksiRows = [], isLoading: loadingInspeksi } = useQuery({
    queryKey: ['ekologi-inspeksi', tahunPelajaranId, semesterId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listInspeksi({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-zonas'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-inspeksi'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
  };

  const autoGenMut = useMutation({
    mutationFn: () => ekologiApi.autoGenerateZonas(),
    onSuccess: (res) => {
      toast.success(res.message || 'Zona rombel berhasil dibuat otomatis');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal generate zona otomatis'),
  });

  const createZonaMut = useMutation({
    mutationFn: () =>
      ekologiApi.createZona({
        nama_zona: newZonaNama.trim(),
        kategori_zona: newZonaKategori,
        kelas_id: newZonaKelasId || kelasId || null,
      }),
    onSuccess: () => {
      toast.success('Zona ekologi ditambahkan');
      setNewZonaNama('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menambah zona'),
  });

  const deleteZonaMut = useMutation({
    mutationFn: (id: string) => ekologiApi.deleteZona(id),
    onSuccess: () => {
      toast.success('Zona dinonaktifkan');
      invalidateAll();
    },
  });

  const saveInspeksiMut = useMutation({
    mutationFn: () =>
      ekologiApi.upsertInspeksi({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        zona_id: inspeksiZonaId,
        tanggal: inspeksiTanggal,
        skor_kebersihan: skorKebersihan,
        skor_sanitasi: skorSanitasi,
        skor_air: skorAir,
        skor_energi: skorEnergi,
        catatan: inspeksiCatatan.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Inspeksi zona berhasil disimpan!');
      setInspeksiCatatan('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menyimpan inspeksi'),
  });

  const totalLive = skorKebersihan + skorSanitasi + skorAir + skorEnergi;
  const showLeftColumn = canInputInspeksi || canManageMasterZona;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Kiri: Form Inspeksi Cepat 4 Indikator PRLH & Master Zona */}
      {showLeftColumn && (
        <Card className="lg:col-span-5 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          {canInputInspeksi && (
            <>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-emerald-600" />
                  <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
                    Form Inspeksi Zona (Green Class)
                  </h4>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-xs font-black text-emerald-700 dark:text-emerald-300">
                  Total: {totalLive}/100
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Zona Penilaian</label>
                  <select
                    value={inspeksiZonaId}
                    onChange={(e) => setInspeksiZonaId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    {zonas.length === 0 && <option value="">-- Belum ada zona --</option>}
                    {zonas.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.nama_zona} ({z.kategori_zona})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Tanggal Inspeksi</label>
                  <Input
                    type="date"
                    value={inspeksiTanggal}
                    onChange={(e) => setInspeksiTanggal(e.target.value)}
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: 'Kebersihan (0-25)', val: skorKebersihan, set: setSkorKebersihan },
                  { label: 'Sanitasi (0-25)', val: skorSanitasi, set: setSkorSanitasi },
                  { label: 'Hemat Air (0-25)', val: skorAir, set: setSkorAir },
                  { label: 'Hemat Energi (0-25)', val: skorEnergi, set: setSkorEnergi },
                ].map((f) => (
                  <div key={f.label}>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">{f.label}</label>
                    <Input
                      type="number"
                      min={0}
                      max={25}
                      value={f.val}
                      onChange={(e) => f.set(Math.min(25, Math.max(0, Number(e.target.value) || 0)))}
                      className="h-9 text-xs font-bold text-center rounded-xl"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Catatan Temuan (Opsional)</label>
                <textarea
                  rows={2}
                  value={inspeksiCatatan}
                  onChange={(e) => setInspeksiCatatan(e.target.value)}
                  placeholder="Misal: Kelas bersih, tempat sampah terpilah, lampu/kipas mati saat kosong..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs resize-none"
                />
              </div>

              <Button
                type="button"
                disabled={!inspeksiZonaId || saveInspeksiMut.isPending}
                onClick={() => saveInspeksiMut.mutate()}
                className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                {saveInspeksiMut.isPending ? 'Menyimpan...' : 'Simpan Nilai Inspeksi'}
              </Button>
            </>
          )}

          {/* Master Zona & Auto Generate */}
          {canManageMasterZona && (
            <div className={`${canInputInspeksi ? 'pt-3 border-t border-slate-100 dark:border-slate-800' : ''} space-y-2.5`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">Master Zona Rawat</span>
                </div>
                {!isReadOnlyKelas && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={autoGenMut.isPending}
                    onClick={() => autoGenMut.mutate()}
                    className="h-7 px-2.5 text-[11px] font-bold rounded-lg border-emerald-300 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 mr-1" />
                    Auto-Zona Rombel
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <Input
                  value={newZonaNama}
                  onChange={(e) => setNewZonaNama(e.target.value)}
                  placeholder="Nama zona baru (cth. Taman Depan)"
                  className="sm:col-span-5 h-8 text-xs rounded-lg"
                />
                <select
                  value={newZonaKategori}
                  onChange={(e) => setNewZonaKategori(e.target.value as any)}
                  className="sm:col-span-3 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold"
                >
                  <option value="KELAS">KELAS</option>
                  <option value="TAMAN">TAMAN</option>
                  <option value="BENGKEL">BENGKEL</option>
                  <option value="SANITASI">SANITASI</option>
                  <option value="UMUM">UMUM</option>
                </select>
                {!isReadOnlyKelas && (
                  <select
                    value={newZonaKelasId}
                    onChange={(e) => setNewZonaKelasId(e.target.value)}
                    className="sm:col-span-2 h-8 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                  >
                    <option value="">Umum</option>
                    {kelasOptions.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={!newZonaNama.trim() || createZonaMut.isPending}
                  onClick={() => createZonaMut.mutate()}
                  className={`${isReadOnlyKelas ? 'sm:col-span-4' : 'sm:col-span-2'} h-8 rounded-lg bg-slate-800 text-white text-xs font-bold cursor-pointer`}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Tambah
                </Button>
              </div>

              {!loadingZonas && zonas.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
                  {zonas.map((z) => (
                    <span
                      key={z.id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <span>{z.nama_zona}</span>
                      {!isReadOnlyKelas && (
                        <button
                          type="button"
                          onClick={() => deleteZonaMut.mutate(z.id)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Nonaktifkan zona"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Kanan: Riwayat Inspeksi Zona */}
      <Card className={`${showLeftColumn ? 'lg:col-span-7' : 'lg:col-span-12'} p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
            Riwayat Inspeksi Kebersihan, Sanitasi, Air &amp; Energi ({inspeksiRows.length})
          </h4>
          {!canInputInspeksi && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
              Mode Pantau Objektif — Penilaian dilakukan Tim / Koordinator Ekologi &amp; Sarpras
            </span>
          )}
        </div>

        {loadingInspeksi ? (
          <div className="py-10 text-center text-xs text-slate-400">Memuat riwayat inspeksi...</div>
        ) : inspeksiRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Belum ada catatan inspeksi zona untuk periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 px-2">Tanggal</th>
                  <th className="py-2 px-2">Zona</th>
                  <th className="py-2 px-1 text-center">Keb</th>
                  <th className="py-2 px-1 text-center">San</th>
                  <th className="py-2 px-1 text-center">Air</th>
                  <th className="py-2 px-1 text-center">Ene</th>
                  <th className="py-2 px-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inspeksiRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-2 font-mono text-[11px] whitespace-nowrap">
                      {String(row.tanggal).slice(0, 10)}
                    </td>
                    <td className="py-2 px-2">
                      <div className="font-bold text-slate-800 dark:text-slate-100">{row.Zona?.nama_zona || '-'}</div>
                      {row.catatan && <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{row.catatan}</div>}
                    </td>
                    <td className="py-2 px-1 text-center font-mono">{row.skor_kebersihan}</td>
                    <td className="py-2 px-1 text-center font-mono">{row.skor_sanitasi}</td>
                    <td className="py-2 px-1 text-center font-mono">{row.skor_air}</td>
                    <td className="py-2 px-1 text-center font-mono">{row.skor_energi}</td>
                    <td className="py-2 px-2 text-right font-black text-emerald-600">{row.skor_total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
