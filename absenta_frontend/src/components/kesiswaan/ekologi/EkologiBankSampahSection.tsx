import React, { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Recycle, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useSiswaOptions } from '@/hooks/useSiswaOptions';
import {
  EKOLOGI_SAMPAH_LABELS,
  ekologiApi,
  type EkologiJenisSampah,
} from '@/api/kesiswaan/ekologi.api';

interface EkologiBankSampahSectionProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  jurusanId?: string;
  kelasOptions: Array<{ value: string; label: string }>;
  isReadOnlyKelas?: boolean;
  canManageSampah?: boolean;
}

export const EkologiBankSampahSection: React.FC<EkologiBankSampahSectionProps> = ({
  tahunPelajaranId,
  semesterId,
  kelasId,
  jurusanId,
  kelasOptions,
  isReadOnlyKelas = false,
  canManageSampah = true,
}) => {
  const queryClient = useQueryClient();

  const [formKelasId, setFormKelasId] = useState(kelasId || kelasOptions[0]?.value || '');
  const [formSiswaId, setFormSiswaId] = useState('');
  const [formTanggal, setFormTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [jenisSampah, setJenisSampah] = useState<EkologiJenisSampah>('PLASTIK');
  const [metode3r, setMetode3r] = useState('RECYCLE');
  const [beratKg, setBeratKg] = useState('1.5');
  const [nilaiRp, setNilaiRp] = useState('0');
  const [keterangan, setKeterangan] = useState('');

  useEffect(() => {
    if (kelasId) {
      setFormKelasId(kelasId);
      setFormSiswaId('');
    } else if (!formKelasId && kelasOptions.length > 0) {
      setFormKelasId(kelasOptions[0].value);
    }
  }, [kelasId, kelasOptions, formKelasId]);

  const { rawList: studentList = [] } = useSiswaOptions({
    kelasId: formKelasId,
    enabled: Boolean(formKelasId),
  });

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['ekologi-bank-sampah', tahunPelajaranId, semesterId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listBankSampah({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-bank-sampah'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-rekap'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-my-portal'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      ekologiApi.createBankSampah({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        tanggal: formTanggal,
        kelas_id: formKelasId,
        siswa_id: formSiswaId || null,
        jenis_sampah: jenisSampah,
        metode_3r: metode3r,
        berat_kg: Math.max(0.1, Number(beratKg) || 0.1),
        nilai_estimasi_rp: Math.max(0, Number(nilaiRp) || 0),
        keterangan: keterangan.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Setoran Bank Sampah berhasil dicatat!');
      setKeterangan('');
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal mencatat setoran sampah'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => ekologiApi.deleteBankSampah(id),
    onSuccess: () => {
      toast.success('Log Bank Sampah dihapus');
      invalidate();
    },
  });

  const totalKg = logs.reduce((s, l) => s + Number(l.berat_kg || 0), 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      {canManageSampah && (
        <Card noPadding className="lg:col-span-5 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center gap-2">
          <Recycle className="w-4 h-4 text-teal-600" />
          <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
            Catat Setoran Bank Sampah &amp; 3R
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Kelas</label>
            <select
              disabled={isReadOnlyKelas}
              value={formKelasId}
              onChange={(e) => {
                setFormKelasId(e.target.value);
                setFormSiswaId('');
              }}
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold disabled:opacity-60"
            >
              {kelasOptions.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Tanggal</label>
            <Input
              type="date"
              value={formTanggal}
              onChange={(e) => setFormTanggal(e.target.value)}
              className="h-9 text-xs rounded-xl"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
            Siswa Penyetor (Kosongkan bila Kolektif Kelas)
          </label>
          <select
            value={formSiswaId}
            onChange={(e) => setFormSiswaId(e.target.value)}
            className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="">-- Setoran Kolektif Kelas --</option>
            {studentList.map((s: any) => (
              <option key={s.id} value={s.id}>
                {s.nama_siswa || s.nama} ({s.nis || '-'})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Jenis Sampah</label>
            <select
              value={jenisSampah}
              onChange={(e) => setJenisSampah(e.target.value as EkologiJenisSampah)}
              className="w-full h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              {(Object.keys(EKOLOGI_SAMPAH_LABELS) as EkologiJenisSampah[]).map((k) => (
                <option key={k} value={k}>
                  {EKOLOGI_SAMPAH_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Metode 3R</label>
            <select
              value={metode3r}
              onChange={(e) => setMetode3r(e.target.value)}
              className="w-full h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="REDUCE">Reduce (Kurangi)</option>
              <option value="REUSE">Reuse (Guna Ulang)</option>
              <option value="RECYCLE">Recycle (Daur Ulang)</option>
              <option value="KOMPOS">Kompos Organik</option>
              <option value="ECO_ENZYME">Eco-Enzyme</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Berat (kg)</label>
            <Input
              type="number"
              step="0.1"
              min="0.1"
              value={beratKg}
              onChange={(e) => setBeratKg(e.target.value)}
              className="h-9 text-xs font-bold rounded-xl"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">Estimasi Nilai (Rp)</label>
            <Input
              type="number"
              min="0"
              value={nilaiRp}
              onChange={(e) => setNilaiRp(e.target.value)}
              className="h-9 text-xs font-bold rounded-xl"
            />
          </div>
        </div>

        <Input
          value={keterangan}
          onChange={(e) => setKeterangan(e.target.value)}
          placeholder="Catatan (opsional, cth. Botol air mineral bersih)"
          className="h-9 text-xs rounded-xl"
        />

        <Button
          type="button"
          disabled={!formKelasId || createMut.isPending}
          onClick={() => createMut.mutate()}
          className="w-full h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          {createMut.isPending ? 'Menyimpan...' : 'Catat Setoran Sampah'}
        </Button>
      </Card>
      )}

      <Card noPadding className={`${canManageSampah ? 'lg:col-span-7' : 'lg:col-span-12'} p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
              Riwayat Setoran Bank Sampah ({logs.length})
            </h4>
            {!canManageSampah && (
              <span className="px-2.5 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-[11px] font-semibold">
                Mode Pantau — Pencatatan setoran oleh Tim / Koordinator Ekologi
              </span>
            )}
          </div>
          <span className="px-2.5 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-xs font-black text-teal-700 dark:text-teal-300">
            Total: {Math.round(totalKg * 100) / 100} kg
          </span>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-xs text-slate-400">Memuat log bank sampah...</div>
        ) : logs.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">Belum ada setoran bank sampah pada periode ini.</div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-1.5 px-2">Tanggal</th>
                  <th className="py-1.5 px-2">Penyetor / Kelas</th>
                  <th className="py-1.5 px-2">Jenis &amp; 3R</th>
                  <th className="py-1.5 px-2 text-right">Berat</th>
                  <th className="py-1.5 px-2 text-right">Poin</th>
                  {canManageSampah && <th className="py-1.5 px-2 text-center">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-1.5 px-2 font-mono text-[11px] whitespace-nowrap">{String(row.tanggal).slice(0, 10)}</td>
                    <td className="py-1.5 px-2">
                      <div className="font-bold text-slate-800 dark:text-slate-100">
                        {row.Siswa?.nama_siswa || `Kolektif ${row.Kelas?.nama_kelas || ''}`}
                      </div>
                      <div className="text-[10px] text-slate-400">{row.Kelas?.nama_kelas || '-'}</div>
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="font-semibold">{EKOLOGI_SAMPAH_LABELS[row.jenis_sampah] || row.jenis_sampah}</div>
                      <div className="text-[10px] text-teal-600 font-bold">{row.metode_3r}</div>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-bold">{row.berat_kg} kg</td>
                    <td className="py-1.5 px-2 text-right font-mono font-bold text-emerald-600">+{row.poin_ekologi}</td>
                    {canManageSampah && (
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => deleteMut.mutate(row.id)}
                          className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                          title="Hapus log"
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
