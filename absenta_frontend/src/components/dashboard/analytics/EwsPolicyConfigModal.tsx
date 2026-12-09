import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Settings2, RotateCcw, Save, ShieldCheck, Flame, Sliders } from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import {
  dashboardHolisticApi,
  type EwsPolicyConfig,
  type EwsPresetKey,
} from '@/api/dashboard-holistic.api';
import { cn } from '@/lib/utils';

export interface EwsPolicyConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

const PRESET_META: Array<{
  key: EwsPresetKey;
  title: string;
  desc: string;
  icon: typeof ShieldCheck;
  accent: string;
}> = [
  {
    key: 'STANDAR',
    title: 'Standar Sekolah',
    desc: 'Seimbang (Min 3 sesi KBM, Kehadiran ≥85%, Panggil Ortu ≥65 / 5 Alpa)',
    icon: ShieldCheck,
    accent: 'border-indigo-300 bg-indigo-50/70 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-200',
  },
  {
    key: 'KETAT',
    title: 'Ketat / Ketarunaan',
    desc: 'Disiplin tinggi (Min 2 sesi, Kehadiran ≥90%, Panggil Ortu ≥55 / 3 Alpa)',
    icon: Flame,
    accent: 'border-rose-300 bg-rose-50/70 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200',
  },
  {
    key: 'ADAPTIF',
    title: 'Adaptif / Awal Semester',
    desc: 'Longgar (Min 5 sesi, Kehadiran ≥75%, anti banjir merah di awal periode)',
    icon: Sliders,
    accent: 'border-emerald-300 bg-emerald-50/70 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200',
  },
];

export const EwsPolicyConfigModal: React.FC<EwsPolicyConfigModalProps> = React.memo(({
  isOpen,
  onClose,
  onSaved,
}) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EwsPolicyConfig | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-holistic', 'ews-policy'],
    queryFn: () => dashboardHolisticApi.getEwsPolicy(),
    enabled: isOpen,
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (isOpen && data?.data?.policy) {
      setForm(data.data.policy);
    }
  }, [isOpen, data]);

  const presets = data?.data?.presets;

  const saveMutation = useMutation({
    mutationFn: (payload: EwsPolicyConfig) => dashboardHolisticApi.updateEwsPolicy(payload),
    onSuccess: async () => {
      toast.success('Pengaturan bobot & ambang tindakan EWS berhasil disimpan.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard-holistic'], exact: false }),
        queryClient.invalidateQueries({ queryKey: ['student-holistic-analytics'], exact: false }),
      ]);
      onSaved?.();
      onClose();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err instanceof Error ? err.message : 'Gagal menyimpan pengaturan EWS.');
      toast.error(msg);
    },
  });

  const applyPreset = (key: EwsPresetKey) => {
    if (!presets?.[key]) return;
    setForm({ ...presets[key] });
  };

  const updateNum = (field: keyof EwsPolicyConfig, raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setForm((prev) => (prev ? { ...prev, preset: 'CUSTOM', [field]: parsed } : prev));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Pengaturan Bobot & Ambang Tindakan EWS"
      size="2xl"
    >
      <div className="p-4 sm:p-5 space-y-5 max-h-[80vh] overflow-y-auto text-xs">
        {isLoading || !form ? (
          <div className="py-10 text-center text-slate-400">Memuat kebijakan EWS sekolah...</div>
        ) : (
          <>
            {/* 1. Preset 1-Klik */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5 text-indigo-600" /> Pilih Preset Bawaan (1-Klik)
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  Aktif: {form.preset}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {PRESET_META?.map((p) => {
                  const Icon = p.icon;
                  const active = form.preset === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applyPreset(p.key)}
                      className={cn(
                        'p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1',
                        active
                          ? `${p.accent} ring-2 ring-indigo-500/40 shadow-xs`
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      )}
                    >
                      <div className="font-extrabold flex items-center gap-1.5 text-xs">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{p.title}</span>
                      </div>
                      <p className="text-[10.5px] opacity-80 leading-snug">{p.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Guard Sampel & Ambang Dasar */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Ambang Dasar &amp; Anti False-Positive
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Min. Sesi KBM</Label>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={form.min_kbm_sessions}
                    onChange={(e) => updateNum('min_kbm_sessions', e.target.value)}
                    className="h-8 text-xs"
                  />
                  <span className="text-[10px] text-slate-400 block">Sebelum KBM% dihitung kritis</span>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Ambang Hadir (%)</Label>
                  <Input
                    type="number"
                    min={50}
                    max={99}
                    value={form.kbm_threshold_pct}
                    onChange={(e) => updateNum('kbm_threshold_pct', e.target.value)}
                    className="h-8 text-xs"
                  />
                  <span className="text-[10px] text-slate-400 block">Batas aman KBM &amp; Non-KBM</span>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Pelanggaran Tinggi</Label>
                  <Input
                    type="number"
                    min={5}
                    max={500}
                    value={form.pelanggaran_poin_tinggi}
                    onChange={(e) => updateNum('pelanggaran_poin_tinggi', e.target.value)}
                    className="h-8 text-xs"
                  />
                  <span className="text-[10px] text-slate-400 block">Poin kumulatif</span>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Mapel Merah Berat</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={form.mapel_merah_berat}
                    onChange={(e) => updateNum('mapel_merah_berat', e.target.value)}
                    className="h-8 text-xs"
                  />
                  <span className="text-[10px] text-slate-400 block">Jumlah mapel &lt; KKM</span>
                </div>
              </div>
            </div>

            {/* 3. Bobot Poin Skor Risiko (0-100) */}
            <div className="p-3.5 rounded-xl bg-indigo-50/40 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-800/50 space-y-3">
              <div className="text-[11px] font-black uppercase tracking-wider text-indigo-800 dark:text-indigo-200">
                Bobot Poin Skor Risiko (Skala 0–100)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Maks. Poin KBM Rendah</Label>
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={form.weight_kbm_max}
                    onChange={(e) => updateNum('weight_kbm_max', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Poin per 1× Alpa</Label>
                  <Input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    value={form.weight_per_alpa}
                    onChange={(e) => updateNum('weight_per_alpa', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Maks. Poin Alpa</Label>
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    value={form.weight_alpa_max}
                    onChange={(e) => updateNum('weight_alpa_max', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Poin Pelanggaran (Maks)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    value={form.weight_pelanggaran_max}
                    onChange={(e) => updateNum('weight_pelanggaran_max', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Poin Kasus BK Aktif</Label>
                  <Input
                    type="number"
                    min={0}
                    max={40}
                    value={form.weight_bk_active}
                    onChange={(e) => updateNum('weight_bk_active', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Poin Mapel Merah (Maks)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    value={form.weight_mapel_merah_max}
                    onChange={(e) => updateNum('weight_mapel_merah_max', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* 4. Ambang Eskalasi Tindakan */}
            <div className="p-3.5 rounded-xl bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-800/50 space-y-3">
              <div className="text-[11px] font-black uppercase tracking-wider text-rose-800 dark:text-rose-200">
                Ambang Eskalasi Label Tindakan
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Konfirmasi Wali Kelas (Skor ≥)</Label>
                  <Input
                    type="number"
                    min={5}
                    max={90}
                    value={form.threshold_medium_score}
                    onChange={(e) => updateNum('threshold_medium_score', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Konseling Individu BK (Skor ≥)</Label>
                  <Input
                    type="number"
                    min={10}
                    max={95}
                    value={form.threshold_high_score}
                    onChange={(e) => updateNum('threshold_high_score', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Panggil Ortu &amp; BK (Skor ≥)</Label>
                  <Input
                    type="number"
                    min={15}
                    max={100}
                    value={form.threshold_panggil_ortu_score}
                    onChange={(e) => updateNum('threshold_panggil_ortu_score', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">SP1 / Home Visit (Alpa ≥)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={form.threshold_panggil_ortu_alpa}
                    onChange={(e) => updateNum('threshold_panggil_ortu_alpa', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">SP1 / Home Visit (Streak ≥ hari)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={15}
                    value={form.threshold_panggil_ortu_streak}
                    onChange={(e) => updateNum('threshold_panggil_ortu_streak', e.target.value)}
                    className="h-8 text-xs bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset('STANDAR')}
                className="text-xs font-bold gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset ke Preset Standar
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={saveMutation.isPending}
                  onClick={() => saveMutation.mutate(form)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan EWS'}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
});

EwsPolicyConfigModal.displayName = 'EwsPolicyConfigModal';
export default EwsPolicyConfigModal;
