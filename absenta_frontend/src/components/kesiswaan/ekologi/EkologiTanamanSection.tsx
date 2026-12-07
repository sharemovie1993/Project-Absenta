import React, { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Sprout, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ekologiApi } from '@/api/kesiswaan/ekologi.api';

interface EkologiTanamanSectionProps {
  tahunPelajaranId?: string;
  kelasId?: string;
  jurusanId?: string;
  kelasOptions: Array<{ value: string; label: string }>;
  isReadOnlyKelas?: boolean;
  canManageTanaman?: boolean;
}

export const EkologiTanamanSection: React.FC<EkologiTanamanSectionProps> = ({
  tahunPelajaranId,
  kelasId,
  jurusanId,
  kelasOptions,
  isReadOnlyKelas = false,
  canManageTanaman = true,
}) => {
  const queryClient = useQueryClient();
  const [namaTanaman, setNamaTanaman] = useState('');
  const [jenisTanaman, setJenisTanaman] = useState('POHON_PELINDUNG');
  const [jumlah, setJumlah] = useState(1);
  const [formKelasId, setFormKelasId] = useState(kelasId || '');
  const [formZonaId, setFormZonaId] = useState('');

  useEffect(() => {
    if (kelasId) setFormKelasId(kelasId);
  }, [kelasId]);

  const { data: zonas = [] } = useQuery({
    queryKey: ['ekologi-zonas', kelasId, jurusanId],
    queryFn: () => ekologiApi.listZonas({ kelas_id: kelasId || undefined, jurusan_id: jurusanId || undefined }),
  });

  const { data: tanamans = [], isLoading } = useQuery({
    queryKey: ['ekologi-tanaman', tahunPelajaranId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listTanaman({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-tanaman'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-rekap'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-my-portal'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      ekologiApi.createTanaman({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        zona_id: formZonaId || null,
        kelas_id: formKelasId || kelasId || null,
        nama_tanaman: namaTanaman.trim(),
        jenis_tanaman: jenisTanaman,
        jumlah: Math.max(1, jumlah),
      }),
    onSuccess: () => {
      toast.success('Tanaman / Pohon Asuh berhasil dicatat!');
      setNamaTanaman('');
      setJumlah(1);
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal mencatat tanaman'),
  });

  const updateKondisiMut = useMutation({
    mutationFn: ({ id, kondisi }: { id: string; kondisi: string }) =>
      ekologiApi.updateTanaman(id, { kondisi_terakhir: kondisi }),
    onSuccess: () => {
      toast.success('Status kesehatan tanaman diperbarui');
      invalidate();
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => ekologiApi.deleteTanaman(id),
    onSuccess: () => {
      toast.success('Data tanaman dihapus');
      invalidate();
    },
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      {canManageTanaman && (
        <Card noPadding className="lg:col-span-4 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center gap-2">
          <Sprout className="w-4 h-4 text-lime-600" />
          <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
            Tambah Pohon &amp; Kebun Asuh
          </h4>
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Nama Tanaman / Pohon</label>
          <Input
            value={namaTanaman}
            onChange={(e) => setNamaTanaman(e.target.value)}
            placeholder="cth. Pohon Mangga / Kangkung Hidroponik"
            className="h-9 text-xs rounded-xl"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Jenis</label>
            <select
              value={jenisTanaman}
              onChange={(e) => setJenisTanaman(e.target.value)}
              className="w-full h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="POHON_PELINDUNG">Pohon Pelindung</option>
              <option value="TOGA">Tanaman Obat (TOGA)</option>
              <option value="SAYUR_ORGANIK">Sayur Organik</option>
              <option value="HIDROPONIK">Hidroponik</option>
              <option value="HIAS">Tanaman Hias</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Jumlah</label>
            <Input
              type="number"
              min={1}
              value={jumlah}
              onChange={(e) => setJumlah(Math.max(1, Number(e.target.value) || 1))}
              className="h-9 text-xs font-bold text-center rounded-xl"
            />
          </div>
        </div>

        {!isReadOnlyKelas && (
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Kelas Pengampu</label>
            <select
              value={formKelasId}
              onChange={(e) => setFormKelasId(e.target.value)}
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="">Umum / Sekolah</option>
              {kelasOptions.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Lokasi Zona</label>
          <select
            value={formZonaId}
            onChange={(e) => setFormZonaId(e.target.value)}
            className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="">-- Pilih Zona (Opsional) --</option>
            {zonas.map((z) => (
              <option key={z.id} value={z.id}>
                {z.nama_zona}
              </option>
            ))}
          </select>
        </div>

        <Button
          type="button"
          disabled={!namaTanaman.trim() || createMut.isPending}
          onClick={() => createMut.mutate()}
          className="w-full h-9 rounded-xl bg-lime-600 hover:bg-lime-700 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          {createMut.isPending ? 'Menyimpan...' : 'Simpan Tanaman'}
        </Button>
      </Card>
      )}

      <Card noPadding className={`${canManageTanaman ? 'lg:col-span-8' : 'lg:col-span-12'} p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
            Daftar Pohon Asuh &amp; Kebun Sekolah ({tanamans.length} catatan)
          </h4>
          {!canManageTanaman && (
            <span className="px-2.5 py-0.5 rounded-lg bg-lime-50 dark:bg-lime-950/40 text-lime-700 dark:text-lime-300 text-[11px] font-semibold">
              Mode Pantau — Pengelolaan inventaris oleh Tim Ekologi &amp; Sarpras
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-xs text-slate-400">Memuat inventaris tanaman...</div>
        ) : tanamans.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">Belum ada tanaman tercatat.</div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-1.5 px-2">Nama Tanaman</th>
                  <th className="py-1.5 px-2">Zona / Pengasuh</th>
                  <th className="py-1.5 px-2 text-center">Jml</th>
                  <th className="py-1.5 px-2 text-center">Kondisi</th>
                  {canManageTanaman && <th className="py-1.5 px-2 text-center">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tanamans.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-1.5 px-2">
                      <div className="font-bold text-slate-800 dark:text-slate-100">{t.nama_tanaman}</div>
                      <div className="text-[10px] text-slate-400">{t.jenis_tanaman}</div>
                    </td>
                    <td className="py-1.5 px-2 text-[11px] text-slate-600 dark:text-slate-300">
                      {t.Zona?.nama_zona || '-'}
                      {t.Siswa?.nama_siswa && <span className="block text-[10px] text-emerald-600">Siswa: {t.Siswa.nama_siswa}</span>}
                    </td>
                    <td className="py-1.5 px-2 text-center font-mono font-bold">{t.jumlah}</td>
                    <td className="py-1.5 px-2 text-center">
                      {canManageTanaman ? (
                        <select
                          value={t.kondisi_terakhir}
                          onChange={(e) => updateKondisiMut.mutate({ id: t.id, kondisi: e.target.value })}
                          className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold"
                        >
                          <option value="SEHAT">SEHAT</option>
                          <option value="PERLU_RAWAT">PERLU_RAWAT</option>
                          <option value="MATI">MATI</option>
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold">
                          {t.kondisi_terakhir}
                        </span>
                      )}
                    </td>
                    {canManageTanaman && (
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => deleteMut.mutate(t.id)}
                          className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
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
    </div>
  );
};
