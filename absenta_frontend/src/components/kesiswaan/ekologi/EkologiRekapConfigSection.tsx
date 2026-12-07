import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Edit3,
  Lock,
  Save,
  Settings2,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { guruApi } from '@/api/academic.api';
import { ekologiApi, type EkologiRekapRow } from '@/api/kesiswaan/ekologi.api';

interface EkologiRekapConfigSectionProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  isReadOnlyKelas?: boolean;
  canEditRekap?: boolean;
  canLockRekap?: boolean;
  canManageConfig?: boolean;
}

function getPredikatBadgeClass(predikat?: string): string {
  switch (predikat) {
    case 'A':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'B':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    case 'C':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'D':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
    default:
      return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }
}

export const EkologiRekapConfigSection: React.FC<EkologiRekapConfigSectionProps> = ({
  tahunPelajaranId,
  semesterId,
  kelasId,
  isReadOnlyKelas = false,
  canEditRekap = true,
  canLockRekap = true,
  canManageConfig = true,
}) => {
  const queryClient = useQueryClient();

  // Inline Edit Rekap State
  const [editingSiswaId, setEditingSiswaId] = useState<string | null>(null);
  const [editPredikat, setEditPredikat] = useState<'A' | 'B' | 'C' | 'D'>('B');
  const [editDeskripsi, setEditDeskripsi] = useState('');

  // Config Form State
  const [isEnabled, setIsEnabled] = useState(true);
  const [bobotAksi, setBobotAksi] = useState(40);
  const [bobotZona, setBobotZona] = useState(25);
  const [bobotSampah, setBobotSampah] = useState(20);
  const [bobotTanaman, setBobotTanaman] = useState(15);
  const [targetAksiSem, setTargetAksiSem] = useState(6);
  const [targetSampahKg, setTargetSampahKg] = useState(5);
  const [skTimNomor, setSkTimNomor] = useState('');
  const [koordinatorGuruId, setKoordinatorGuruId] = useState('');

  const { data: rekapData, isLoading: loadingRekap } = useQuery({
    queryKey: ['ekologi-rekap', tahunPelajaranId, semesterId, kelasId],
    queryFn: () =>
      ekologiApi.getRekap({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
      }),
    enabled: Boolean(kelasId),
  });

  const showConfigPanel = canManageConfig && !isReadOnlyKelas;

  const { data: configData } = useQuery({
    queryKey: ['ekologi-config', tahunPelajaranId, semesterId],
    queryFn: () =>
      ekologiApi.getConfig({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
      }),
    enabled: showConfigPanel,
  });

  const { data: guruRes } = useQuery({
    queryKey: ['guru-list-ekologi-config'],
    queryFn: () => guruApi.getAll({ limit: 500 }),
    enabled: showConfigPanel,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!configData) return;
    setIsEnabled(configData.is_enabled ?? true);
    setBobotAksi(configData.bobot_aksi ?? 40);
    setBobotZona(configData.bobot_zona ?? 25);
    setBobotSampah(configData.bobot_sampah ?? 20);
    setBobotTanaman(configData.bobot_tanaman ?? 15);
    setTargetAksiSem(configData.target_aksi_sem ?? 6);
    setTargetSampahKg(configData.target_sampah_kg ?? 5);
    setSkTimNomor(configData.sk_tim_nomor || '');
    setKoordinatorGuruId(configData.koordinator_guru_id || '');
  }, [configData]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-rekap'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-config'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-program-config'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-my-portal'] });
    queryClient.invalidateQueries({ queryKey: ['rapor-data'] });
  };

  const autoGenerateMut = useMutation({
    mutationFn: () =>
      ekologiApi.autoGenerateRekap({
        kelas_id: kelasId || undefined,
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
      }),
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Nilai dan narasi Ekologi berhasil dihitung otomatis.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghitung otomatis.'),
  });

  const lockMut = useMutation({
    mutationFn: (isLocked: boolean) =>
      ekologiApi.lockRekap({
        kelas_id: kelasId || undefined,
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        is_locked: isLocked,
      }),
    onSuccess: (_, isLocked) => {
      toast.success(isLocked ? 'Rekap Ekologi kelas berhasil dikunci.' : 'Kunci rekap Ekologi dibuka.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal mengubah kunci rekap.'),
  });

  const saveSingleMut = useMutation({
    mutationFn: (row: EkologiRekapRow) =>
      ekologiApi.saveSingleRekap({
        siswa_id: row.siswa_id,
        kelas_id: row.kelas_id || kelasId || null,
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        predikat: editPredikat,
        deskripsi_rapor: editDeskripsi.trim(),
      }),
    onSuccess: () => {
      toast.success('Narasi & predikat rapor siswa disimpan.');
      setEditingSiswaId(null);
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menyimpan rekap siswa.'),
  });

  const totalBobot = Number(bobotAksi) + Number(bobotZona) + Number(bobotSampah) + Number(bobotTanaman);

  const updateConfigMut = useMutation({
    mutationFn: () => {
      if (totalBobot !== 100) {
        throw new Error('Total keempat bobot harus tepat 100%.');
      }
      return ekologiApi.updateConfig({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        is_enabled: isEnabled,
        bobot_aksi: Number(bobotAksi),
        bobot_zona: Number(bobotZona),
        bobot_sampah: Number(bobotSampah),
        bobot_tanaman: Number(bobotTanaman),
        target_aksi_sem: Number(targetAksiSem),
        target_sampah_kg: Number(targetSampahKg),
        sk_tim_nomor: skTimNomor.trim() || null,
        koordinator_guru_id: koordinatorGuruId || null,
      });
    },
    onSuccess: () => {
      toast.success('Pengaturan bobot & SK Ekologi berhasil disimpan.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan pengaturan.'),
  });

  const rows = rekapData?.rows || [];
  const hasLockedRows = rows.some((r) => r.is_locked);
  const gurus = guruRes?.data || [];

  const startEdit = (r: EkologiRekapRow) => {
    setEditingSiswaId(r.siswa_id);
    setEditPredikat((['A', 'B', 'C', 'D'].includes(r.predikat) ? r.predikat : 'B') as 'A' | 'B' | 'C' | 'D');
    setEditDeskripsi(r.deskripsi_rapor || '');
  };

  return (
    <div className="space-y-3">
      {/* 1. REKAP SEMESTER & INTEGRASI RAPOR KOKURIKULER */}
      <Card noPadding className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Rekap Nilai Ekologi Semester (Sumber Rapor Kokurikuler)
            </h4>
            <p className="text-xs text-slate-500">
              Jika Rapor Pengaturan tingkat diatur ke <strong>Ekologi &amp; Adiwiyata (Realtime)</strong>, narasi di bawah ini tampil otomatis di halaman cetak Rapor.
            </p>
          </div>

          {kelasId && (canEditRekap || canLockRekap) ? (
            <div className="flex flex-wrap items-center gap-2">
              {canEditRekap && (
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  disabled={autoGenerateMut.isPending}
                  onClick={() => autoGenerateMut.mutate()}
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                  {autoGenerateMut.isPending ? 'Menghitung...' : 'Auto-Generate Nilai & Narasi'}
                </Button>
              )}
              {canLockRekap && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={lockMut.isPending || rows.length === 0}
                  onClick={() => lockMut.mutate(!hasLockedRows)}
                >
                  {hasLockedRows ? (
                    <>
                      <Unlock className="w-3.5 h-3.5 mr-1.5 text-amber-600" />
                      Buka Kunci Kelas
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                      Kunci Nilai Rapor
                    </>
                  )}
                </Button>
              )}
            </div>
          ) : (
            <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
              Mode Pantau — Nilai &amp; Narasi dikelola Koordinator Ekologi
            </span>
          )}
        </div>

        {!kelasId ? (
          <div className="py-8 text-center text-xs text-slate-500 bg-slate-50/70 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
            Pilih <strong>Kelas / Rombel</strong> pada filter di atas untuk melihat dan meng-generate Rekap Nilai Ekologi Semester per siswa.
          </div>
        ) : loadingRekap ? (
          <div className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">Tidak ada data siswa aktif di kelas ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10.5px] uppercase text-slate-500">
                  <th className="py-1.5 pr-2">Siswa</th>
                  <th className="py-1.5 px-2 text-center">Aksi</th>
                  <th className="py-1.5 px-2 text-center">Sampah (kg)</th>
                  <th className="py-1.5 px-2 text-center">Zona</th>
                  <th className="py-1.5 px-2 text-center">Tanaman</th>
                  <th className="py-1.5 px-2 text-center">Skor</th>
                  <th className="py-1.5 px-2 text-center">Predikat</th>
                  <th className="py-1.5 px-2">Narasi Kokurikuler Rapor</th>
                  {canEditRekap && <th className="py-1.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => {
                  const isEditing = editingSiswaId === r.siswa_id;
                  const isEvaluated = Boolean(r.predikat);
                  return (
                    <tr key={r.siswa_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                      <td className="py-1.5 pr-2 whitespace-nowrap">
                        <p className="font-bold text-slate-800 dark:text-slate-100">{r.nama_siswa}</p>
                        <p className="text-[10.5px] font-mono text-slate-500">{r.nis}</p>
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono">{r.total_aksi_verified}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{r.total_sampah_kg}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{r.rata_skor_zona}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{r.skor_tanaman}</td>
                      <td
                        className={`py-1.5 px-2 text-center font-mono ${
                          isEvaluated
                            ? 'font-black text-emerald-600 dark:text-emerald-400'
                            : 'font-semibold text-slate-400'
                        }`}
                      >
                        {isEvaluated ? r.skor_akhir : '-'}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {isEditing ? (
                          <select
                            value={editPredikat}
                            onChange={(e) => setEditPredikat(e.target.value as 'A' | 'B' | 'C' | 'D')}
                            className="h-7 px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                          >
                            <option value="A">A</option>
                            <option value="B">B</option>
                            <option value="C">C</option>
                            <option value="D">D</option>
                          </select>
                        ) : isEvaluated ? (
                          <Badge className={`${getPredikatBadgeClass(r.predikat)} font-bold`}>
                            {r.predikat}
                          </Badge>
                        ) : (
                          <Badge className={`${getPredikatBadgeClass('')} text-[10px] font-semibold`}>
                            Belum Dinilai
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 px-2 min-w-[240px]">
                        {isEditing ? (
                          <textarea
                            rows={2}
                            value={editDeskripsi}
                            onChange={(e) => setEditDeskripsi(e.target.value)}
                            className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          />
                        ) : (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {r.deskripsi_rapor || (
                              <span className="italic text-slate-400">Belum ada narasi tersimpan.</span>
                            )}
                          </p>
                        )}
                      </td>
                      {canEditRekap && (
                        <td className="py-2 text-right whitespace-nowrap">
                          {r.is_locked ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-600">
                              <Lock className="w-3 h-3" /> Terkunci
                            </span>
                          ) : isEditing ? (
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => saveSingleMut.mutate(r)}
                                disabled={saveSingleMut.isPending}
                                className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                                title="Simpan"
                              >
                                <Save className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSiswaId(null)}
                                className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                title="Batal"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startEdit(r)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                              title="Sunting predikat & narasi"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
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

      {/* 2. PENGATURAN BOBOT & SK KOORDINATOR (KHUSUS KOORDINATOR & KESISWAAN) */}
      {showConfigPanel && (
        <Card noPadding className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-emerald-600" />
                Pengaturan Bobot Penilaian, Target &amp; SK Tim Adiwiyata
              </h4>
              <p className="text-xs text-slate-500">
                Menentukan bobot perhitungan otomatis nilai akhir Ekologi dan penandatangan portofolio sekolah.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              Aktifkan Modul di Portal Siswa
            </label>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Bobot Aksi PRLH (%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                value={bobotAksi}
                onChange={(e) => setBobotAksi(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Bobot Kebersihan Zona (%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                value={bobotZona}
                onChange={(e) => setBobotZona(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Bobot Bank Sampah 3R (%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                value={bobotSampah}
                onChange={(e) => setBobotSampah(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Bobot Pohon Asuh (%)
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                value={bobotTanaman}
                onChange={(e) => setBobotTanaman(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs">
            <span>Total Bobot Penilaian (Wajib 100%):</span>
            <span
              className={`font-black font-mono ${
                totalBobot === 100 ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {totalBobot}% {totalBobot === 100 ? '✓ Valid' : '(Harus tepat 100%)'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Target Aksi / Semester
              </label>
              <Input
                type="number"
                min={1}
                value={targetAksiSem}
                onChange={(e) => setTargetAksiSem(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Target Sampah / Siswa (kg)
              </label>
              <Input
                type="number"
                step="0.5"
                min={0.5}
                value={targetSampahKg}
                onChange={(e) => setTargetSampahKg(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Nomor SK Tim Adiwiyata
              </label>
              <Input
                value={skTimNomor}
                onChange={(e) => setSkTimNomor(e.target.value)}
                placeholder="SK Kepsek No. .../2026"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Koordinator Ekologi
              </label>
              <select
                value={koordinatorGuruId}
                onChange={(e) => setKoordinatorGuruId(e.target.value)}
                className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="">-- Pilih Guru Koordinator --</option>
                {gurus.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nama_guru}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={totalBobot !== 100 || updateConfigMut.isPending}
              onClick={() => updateConfigMut.mutate()}
            >
              <Save className="w-3.5 h-3.5 mr-1.5" />
              {updateConfigMut.isPending ? 'Menyimpan...' : 'Simpan Pengaturan Ekologi'}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};
