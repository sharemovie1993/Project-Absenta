import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Send,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  Clock,
  Users,
  Save,
  Plus,
  X,
  RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { raporApi } from '@/api/rapor.api';
import { getWaParticipatingGroups, type WaGroupInfo } from '@/api/whatsapp.api';

interface RaporBroadcastGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  tahunPelajaranId?: string;
  semesterId?: string;
}

export const RaporBroadcastGroupModal: React.FC<RaporBroadcastGroupModalProps> = ({
  isOpen,
  onClose,
  tahunPelajaranId,
  semesterId,
}) => {
  const queryClient = useQueryClient();
  const [isEnabled, setIsEnabled] = useState(false);
  const [groupJid, setGroupJid] = useState('');
  const [groupSubject, setGroupSubject] = useState('');
  const [scheduleTimes, setScheduleTimes] = useState<string[]>(['07:30', '15:00']);
  const [newTimeInput, setNewTimeInput] = useState('12:00');
  const [tokenTtlDays, setTokenTtlDays] = useState(7);
  const [customOpening, setCustomOpening] = useState('');
  const [excludeNonKbm, setExcludeNonKbm] = useState(false);
  const [copied, setCopied] = useState(false);

  const { data: cfgRes, isLoading: loadingCfg } = useQuery({
    queryKey: ['rapor-broadcast-config', tahunPelajaranId, semesterId],
    queryFn: () =>
      raporApi.getRaporBroadcastConfig({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
      }),
    enabled: isOpen,
  });

  const { data: groupsRes, isFetching: loadingGroups, refetch: refetchGroups } = useQuery({
    queryKey: ['wa-participating-groups-rapor'],
    queryFn: () => getWaParticipatingGroups(false),
    enabled: isOpen,
    retry: false,
  });

  const groups: WaGroupInfo[] = groupsRes?.data || [];
  const publicUrl: string = cfgRes?.data?.link?.url || '';
  const state = cfgRes?.data?.state;

  useEffect(() => {
    const cfg = cfgRes?.data?.config;
    if (cfg) {
      setIsEnabled(Boolean(cfg.isEnabled));
      setGroupJid(cfg.groupJid || '');
      setGroupSubject(cfg.groupSubject || '');
      setScheduleTimes(Array.isArray(cfg.scheduleTimes) && cfg.scheduleTimes.length > 0 ? cfg.scheduleTimes : ['07:30', '15:00']);
      setTokenTtlDays(Number(cfg.tokenTtlDays) || 7);
      setCustomOpening(cfg.customOpening || '');
      setExcludeNonKbm(Boolean(cfg.excludeNonKbm));
    }
  }, [cfgRes]);

  const saveMutation = useMutation({
    mutationFn: (opts?: { regenerateToken?: boolean }) =>
      raporApi.saveRaporBroadcastConfig({
        isEnabled,
        groupJid,
        groupSubject,
        scheduleTimes,
        tokenTtlDays,
        customOpening,
        excludeNonKbm,
        regenerateToken: opts?.regenerateToken,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
      }),
    onSuccess: async (_, vars) => {
      toast.success(vars?.regenerateToken ? 'Token tautan berhasil direset!' : 'Pengaturan siaran otomatis disimpan.');
      await queryClient.invalidateQueries({ queryKey: ['rapor-broadcast-config'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan pengaturan.');
    },
  });

  const sendNowMutation = useMutation({
    mutationFn: async () => {
      // Pastikan pengaturan terbaru tersimpan dulu bila grup dipilih
      await raporApi.saveRaporBroadcastConfig({
        isEnabled,
        groupJid,
        groupSubject,
        scheduleTimes,
        tokenTtlDays,
        customOpening,
        excludeNonKbm,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
      });
      return raporApi.sendRaporBroadcastNow({
        groupJid,
        groupSubject,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
      });
    },
    onSuccess: async () => {
      toast.success('Ringkasan & tautan Papan Pantau Rapor berhasil dikirim ke Grup WA!');
      await queryClient.invalidateQueries({ queryKey: ['rapor-broadcast-config'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengirim ke Grup WA.');
    },
  });

  const handleCopy = () => {
    if (!publicUrl) return;
    navigator.clipboard?.writeText(publicUrl);
    setCopied(true);
    toast.success('Tautan papan pantau disalin.');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleAddTime = () => {
    if (!/^\d{2}:\d{2}$/.test(newTimeInput)) return;
    if (!scheduleTimes.includes(newTimeInput)) {
      setScheduleTimes([...scheduleTimes, newTimeInput].sort());
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Publish Progres Nilai Rapor ke Grup WA"
      size="lg"
    >
      <div className="space-y-4 text-xs">
        {/* 1. Preview Link Publik Bertoken */}
        <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-indigo-800 dark:text-indigo-200">
              Tautan Papan Pantau Publik (Tanpa Login • Read-Only)
            </span>
            <button
              type="button"
              onClick={() => saveMutation.mutate({ regenerateToken: true })}
              disabled={saveMutation.isPending}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
              title="Cabut link lama dan buat token baru"
            >
              <RotateCcw size={11} />
              <span>Reset Token</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              readOnly
              value={loadingCfg ? 'Membuat tautan...' : publicUrl}
              className="flex-1 px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 font-mono text-[11px] text-slate-700 dark:text-slate-200"
            />
            <Button type="button" variant="outline" size="xs" onClick={handleCopy} disabled={!publicUrl}>
              {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
            </Button>
            {publicUrl && (
              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-xl border border-indigo-200 bg-white dark:bg-slate-900 text-indigo-600 hover:bg-indigo-50"
                title="Buka preview papan pantau"
              >
                <ExternalLink size={13} />
              </a>
            )}
          </div>
          <p className="text-[10.5px] text-slate-500">
            Data sensitif (NIP &amp; No. HP) disembunyikan otomatis. Hanya menampilkan nama guru, status tuntas/remedial, dan progres rombel.
          </p>
        </div>

        {/* 2. Pilih Grup WhatsApp */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Users size={13} className="text-emerald-600" />
              <span>Grup WhatsApp Tujuan *</span>
            </label>
            <button
              type="button"
              onClick={() => refetchGroups()}
              disabled={loadingGroups}
              className="inline-flex items-center gap-1 text-[11px] text-indigo-600 font-semibold hover:underline cursor-pointer"
            >
              <RefreshCw size={11} className={loadingGroups ? 'animate-spin' : ''} />
              <span>Muat Ulang Grup</span>
            </button>
          </div>

          {groups.length > 0 ? (
            <select
              value={groupJid}
              onChange={(e) => {
                const jid = e.target.value;
                setGroupJid(jid);
                const found = groups.find((g) => g.id === jid);
                setGroupSubject(found?.subject || '');
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="">-- Pilih Grup WA Dewan Guru --</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.subject} ({g.participantsCount} anggota)
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={groupJid}
              onChange={(e) => setGroupJid(e.target.value)}
              placeholder="Masukkan JID Grup WA (mis. 120363xxxx@g.us)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          )}
        </div>

        {/* 3. Engine Kirim Otomatis */}
        <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <div>
              <p className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Clock size={13} className="text-indigo-500" />
                <span>Aktifkan Pengiriman Otomatis Terjadwal</span>
              </p>
              <p className="text-[10.5px] text-slate-500">
                Bot akan mengirim ringkasan &amp; tautan papan pantau secara berkala ke Grup WA pada jam berikut.
              </p>
            </div>
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
            />
          </label>

          <div className="flex flex-wrap items-center gap-1.5">
            {scheduleTimes.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono font-bold text-slate-700 dark:text-slate-200"
              >
                {t}
                <button
                  type="button"
                  onClick={() => setScheduleTimes(scheduleTimes.filter((x) => x !== t))}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            <div className="inline-flex items-center gap-1">
              <input
                type="time"
                value={newTimeInput}
                onChange={(e) => setNewTimeInput(e.target.value)}
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <Button type="button" variant="outline" size="xs" onClick={handleAddTime}>
                <Plus size={12} />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div>
              <label className="text-[11px] font-semibold text-slate-500 block mb-1">Masa Berlaku Token</label>
              <select
                value={tokenTtlDays}
                onChange={(e) => setTokenTtlDays(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value={1}>1 Hari</option>
                <option value={3}>3 Hari</option>
                <option value={7}>7 Hari (Disarankan)</option>
                <option value={14}>14 Hari</option>
                <option value={30}>30 Hari</option>
              </select>
            </div>

            <label className="flex items-center gap-2 pt-4 cursor-pointer text-[11px] text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={excludeNonKbm}
                onChange={(e) => setExcludeNonKbm(e.target.checked)}
                className="w-3.5 h-3.5 accent-indigo-600"
              />
              <span>Kecualikan kelas sedang PKL / Non-KBM</span>
            </label>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-500 block mb-1">
              Pesan Pengantar Tambahan (Opsional)
            </label>
            <textarea
              rows={2}
              value={customOpening}
              onChange={(e) => setCustomOpening(e.target.value)}
              placeholder="Mis. Mohon Bapak/Ibu segera menuntaskan input nilai rapor sebelum rapat pleno hari Jumat."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          {state?.lastSentAt && (
            <p className="text-[10.5px] text-emerald-700 dark:text-emerald-400">
              Terakhir dikirim ({state.lastTriggerSource}):{' '}
              {new Date(state.lastSentAt).toLocaleString('id-ID')}
              {state.lastGroupSubject ? ` ke "${state.lastGroupSubject}"` : ''}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate({})}
            className="gap-1.5"
          >
            <Save size={13} />
            <span>{saveMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!groupJid.trim() || sendNowMutation.isPending}
            onClick={() => sendNowMutation.mutate()}
            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
          >
            <Send size={13} />
            <span>{sendNowMutation.isPending ? 'Mengirim...' : 'Publish ke Grup WA Sekarang'}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default RaporBroadcastGroupModal;
