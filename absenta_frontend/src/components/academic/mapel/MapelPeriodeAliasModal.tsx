import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarRange, Loader2, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import {
  deleteMapelAlias,
  getMapelAliases,
  getMapelList,
  upsertMapelAlias,
  type MapelPeriodeAliasItem,
} from '@/api/academic/mapel.api';
import { tahunPelajaranApi } from '@/api/academic.api';
import { useJenjang } from '@/hooks/useJenjang';

interface MapelPeriodeAliasModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTahunPelajaranId?: string;
  defaultMapelId?: string;
}

export const MapelPeriodeAliasModal: React.FC<MapelPeriodeAliasModalProps> = ({
  isOpen,
  onClose,
  defaultTahunPelajaranId,
  defaultMapelId,
}) => {
  const queryClient = useQueryClient();
  const { tingkatList } = useJenjang();

  const [tahunPelajaranId, setTahunPelajaranId] = useState(defaultTahunPelajaranId || '');
  const [mapelId, setMapelId] = useState(defaultMapelId || '');
  const [tingkat, setTingkat] = useState<string>('');
  const [namaMapel, setNamaMapel] = useState('');
  const [kodeMapel, setKodeMapel] = useState('');
  const [catatan, setCatatan] = useState('');

  useEffect(() => {
    if (defaultTahunPelajaranId) setTahunPelajaranId(defaultTahunPelajaranId);
  }, [defaultTahunPelajaranId]);

  useEffect(() => {
    if (defaultMapelId) setMapelId(defaultMapelId);
  }, [defaultMapelId]);

  const { data: tpRes } = useQuery({
    queryKey: ['tahun-pelajaran-list-alias'],
    queryFn: () => tahunPelajaranApi.getAll(),
    enabled: isOpen,
  });

  const { data: mapelRes } = useQuery({
    queryKey: ['mapel-list-alias'],
    queryFn: () => getMapelList(1, 1000),
    enabled: isOpen,
  });

  const { data: aliasRes, isLoading: loadingAliases } = useQuery({
    queryKey: ['mapel-periode-aliases', tahunPelajaranId || 'ALL'],
    queryFn: () => getMapelAliases(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : undefined),
    enabled: isOpen,
  });

  const tpList: Array<{ id: string; tahun: string; is_active?: boolean }> = (tpRes as any)?.data || tpRes || [];
  const rawMapelList = Array.isArray(mapelRes?.data) ? mapelRes.data : [];
  const mapelList = [...rawMapelList].sort((a: any, b: any) =>
    String(a.nama_mapel_master || a.nama_mapel || '').localeCompare(
      String(b.nama_mapel_master || b.nama_mapel || '')
    )
  );
  const aliases: MapelPeriodeAliasItem[] = aliasRes?.data || [];

  useEffect(() => {
    if (!tahunPelajaranId && tpList.length > 0) {
      const active = tpList.find((t) => t.is_active) || tpList[0];
      if (active) setTahunPelajaranId(active.id);
    }
  }, [tahunPelajaranId, tpList]);

  const invalidateRelated = () => {
    queryClient.invalidateQueries({ queryKey: ['mapel-periode-aliases'] });
    queryClient.invalidateQueries({ queryKey: ['mapel'] });
    queryClient.invalidateQueries({ queryKey: ['kurikulum-struktur'] });
    queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      upsertMapelAlias({
        mapel_id: mapelId,
        tahun_pelajaran_id: tahunPelajaranId,
        tingkat: tingkat ? Number(tingkat) : null,
        nama_mapel: namaMapel.trim(),
        kode_mapel: kodeMapel.trim() || null,
        catatan: catatan.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Nama mapel periode berhasil disimpan & diterapkan seragam di seluruh sistem.');
      setNamaMapel('');
      setKodeMapel('');
      setCatatan('');
      invalidateRelated();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan alias mapel periode.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMapelAlias(id),
    onSuccess: () => {
      toast.success('Alias mapel periode dihapus.');
      invalidateRelated();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menghapus alias.');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tahunPelajaranId || !mapelId || !namaMapel.trim()) {
      toast.error('Tahun Pelajaran, Mata Pelajaran, dan Nama Tampilan wajib diisi.');
      return;
    }
    saveMutation.mutate();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Penyesuaian Nama Mapel per Periode"
      size="xl"
    >
      <div className="space-y-5">
        <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5 text-xs text-indigo-900 dark:text-indigo-200 space-y-1">
          <div className="flex items-center gap-2 font-semibold">
            <CalendarRange className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Seragam di Seluruh Sistem tanpa Memutus Riwayat Nilai</span>
          </div>
          <p className="text-indigo-800/80 dark:text-indigo-300/80 leading-relaxed">
            Gunakan pengaturan ini jika mata pelajaran berganti nama pada tahun pelajaran tertentu (misal{' '}
            <strong>PKK</strong> menjadi <strong>Kreativitas, Inovasi, dan Kewirausahaan (KIK)</strong> di TP{' '}
            <strong>2026/2027</strong>). Arsip rapor tahun sebelumnya tetap menampilkan nama lama, sedangkan seluruh
            modul (Jadwal, Absensi, Input Nilai, Action Hub, Leger, &amp; Rapor) pada periode target otomatis memakai
            nama baru.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Tahun Pelajaran Target *
            </label>
            <select
              value={tahunPelajaranId}
              onChange={(e) => setTahunPelajaranId(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
            >
              <option value="">Pilih Tahun Pelajaran</option>
              {tpList.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {tp.tahun} {tp.is_active ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Mata Pelajaran Master *
            </label>
            <select
              value={mapelId}
              onChange={(e) => setMapelId(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
            >
              <option value="">Pilih Mapel</option>
              {mapelList.map((m: any) => (
                <option key={m.id} value={m.id}>
                  {m.nama_mapel_master || m.nama_mapel} {m.kode_mapel ? `(${m.kode_mapel})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Mapel Tampilan pada Periode Ini *
              </label>
              <input
                type="text"
                value={namaMapel}
                onChange={(e) => setNamaMapel(e.target.value)}
                placeholder="Contoh: Kreativitas, Inovasi, dan Kewirausahaan (KIK)"
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Berlaku untuk Tingkat
              </label>
              <select
                value={tingkat}
                onChange={(e) => setTingkat(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
              >
                <option value="">Semua Tingkat</option>
                {tingkatList.map((t) => (
                  <option key={t} value={String(t)}>
                    Khusus Tingkat {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Kode Mapel Tampilan (Opsional)
            </label>
            <input
              type="text"
              value={kodeMapel}
              onChange={(e) => setKodeMapel(e.target.value)}
              placeholder="Contoh: KIK"
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Contoh: Penyesuaian Permendikdasmen 2026"
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
            />
          </div>

          <div className="md:col-span-2 flex justify-end pt-1">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={saveMutation.isPending}
              className="flex items-center gap-1.5 rounded-xl text-xs px-4"
            >
              {saveMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Simpan Nama Mapel Periode</span>
            </Button>
          </div>
        </form>

        <div>
          <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
            Daftar Penyesuaian Aktif ({aliases.length})
          </h4>
          {loadingAliases ? (
            <div className="py-8 text-center text-xs text-slate-500">Memuat daftar alias...</div>
          ) : aliases.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Belum ada penyesuaian nama mapel pada periode yang dipilih.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Periode &amp; Tingkat</th>
                    <th className="px-3 py-2.5 font-semibold">Nama Master → Nama Tampilan</th>
                    <th className="px-3 py-2.5 font-semibold">Kode</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {aliases.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {item.TahunPelajaran?.tahun || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.tingkat ? `Tingkat ${item.tingkat}` : 'Semua Tingkat'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-slate-500 line-through">
                            {item.Mapel?.nama_mapel || '-'}
                          </span>
                          <ArrowRight className="w-3 h-3 text-indigo-500 shrink-0" />
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.nama_mapel}
                          </span>
                        </div>
                        {item.catatan && (
                          <p className="text-[11px] text-slate-500 mt-0.5">{item.catatan}</p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {item.kode_mapel ? (
                          <Badge variant="info">{item.kode_mapel}</Badge>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => deleteMutation.mutate(item.id)}
                          disabled={deleteMutation.isPending}
                          className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-2"
                          title="Hapus penyesuaian"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
