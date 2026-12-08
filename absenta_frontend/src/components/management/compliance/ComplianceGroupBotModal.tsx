import React, { useState, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Send,
  RefreshCw,
  CalendarClock,
  Copy,
  Check,
  RotateCcw,
  Users,
  Sparkles,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  getWaParticipatingGroups,
  getComplianceBroadcastConfig,
  saveComplianceBroadcastConfig,
  previewComplianceBroadcast,
  sendComplianceBroadcastNow,
  type ComplianceBotMentionMode,
  type ComplianceBotPersonaTone,
  type ComplianceBroadcastFrequency,
  type WaGroupInfo,
} from '@/api/whatsapp.api';

interface ComplianceGroupBotModalProps {
  onClose: () => void;
}

const THRESHOLD_OPTIONS = [
  { value: 3, label: '≥ 3 Hari' },
  { value: 7, label: '≥ 7 Hari (Standar)' },
  { value: 14, label: '≥ 14 Hari' },
  { value: 30, label: '≥ 30 Hari' },
];

const MENTION_OPTIONS: Array<{
  id: ComplianceBotMentionMode;
  title: string;
  desc: string;
}> = [
  {
    id: 'stale_list_never_summary',
    title: 'Daftar Nama ≥7 Hari + Ringkasan Belum Pernah',
    desc: 'Rekomendasi: sebut nama guru yang kangen disentuh (≥7h) + jumlah yang belum pernah mampir.',
  },
  {
    id: 'both_lists',
    title: 'Sebut Semua Daftar Nama',
    desc: 'Tampilkan daftar nama guru pasif ≥7 hari sekaligus guru yang belum pernah menyentuh platform.',
  },
  {
    id: 'summary_only',
    title: 'Ringkasan Angka Saja (Tanpa Sebut Nama)',
    desc: 'Hanya kirim statistik & ajakan hangat dari Si Bot tanpa menyebut nama individu di grup.',
  },
];

const SCHOOL_DAYS: Array<{ code: string; label: string }> = [
  { code: 'SENIN', label: 'Sen' },
  { code: 'SELASA', label: 'Sel' },
  { code: 'RABU', label: 'Rab' },
  { code: 'KAMIS', label: 'Kam' },
  { code: 'JUMAT', label: 'Jum' },
  { code: 'SABTU', label: 'Sab' },
];

export const ComplianceGroupBotModal: React.FC<ComplianceGroupBotModalProps> = React.memo(
  ({ onClose }) => {
    const queryClient = useQueryClient();
    const [tab, setTab] = useState<'send' | 'schedule'>('send');

    const [groupJid, setGroupJid] = useState('');
    const [groupSubject, setGroupSubject] = useState('');
    const [inactiveDaysThreshold, setInactiveDaysThreshold] = useState(7);
    const [mentionMode, setMentionMode] = useState<ComplianceBotMentionMode>(
      'stale_list_never_summary'
    );
    const [maxNamesListed, setMaxNamesListed] = useState(15);
    const [personaTone, setPersonaTone] = useState<ComplianceBotPersonaTone>('friendly_bot');
    const [customOpening, setCustomOpening] = useState('');

    // Jadwal otomatis
    const [isEnabled, setIsEnabled] = useState(false);
    const [frequency, setFrequency] = useState<ComplianceBroadcastFrequency>('WEEKLY');
    const [daysOfWeek, setDaysOfWeek] = useState<string[]>(['SENIN', 'KAMIS']);
    const [scheduleTimeInput, setScheduleTimeInput] = useState('08:00');

    // Preview & kirim
    const [editedMessage, setEditedMessage] = useState('');
    const [isCustomEdited, setIsCustomEdited] = useState(false);
    const [copied, setCopied] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [isSavingSchedule, setIsSavingSchedule] = useState(false);
    const [configHydrated, setConfigHydrated] = useState(false);

    const {
      data: groupsRes,
      isLoading: loadingGroups,
      refetch: refetchGroups,
    } = useQuery({
      queryKey: ['wa-participating-groups'],
      queryFn: () => getWaParticipatingGroups(false),
      staleTime: 2 * 60 * 1000,
    });

    const { data: configRes } = useQuery({
      queryKey: ['wa-compliance-broadcast-config'],
      queryFn: () => getComplianceBroadcastConfig(),
      staleTime: 60 * 1000,
    });

    useEffect(() => {
      const cfg = configRes?.data?.config;
      if (cfg && !configHydrated) {
        setGroupJid(cfg.groupJid || '');
        setGroupSubject(cfg.groupSubject || '');
        setInactiveDaysThreshold(cfg.inactiveDaysThreshold || 7);
        setMentionMode(cfg.mentionMode || 'stale_list_never_summary');
        setMaxNamesListed(cfg.maxNamesListed || 15);
        setPersonaTone(cfg.personaTone || 'friendly_bot');
        setCustomOpening(cfg.customOpening || '');
        setIsEnabled(Boolean(cfg.isEnabled));
        setFrequency(cfg.frequency || 'WEEKLY');
        setDaysOfWeek(
          Array.isArray(cfg.daysOfWeek) && cfg.daysOfWeek.length > 0
            ? cfg.daysOfWeek
            : ['SENIN', 'KAMIS']
        );
        setScheduleTimeInput((cfg.scheduleTimes || ['08:00']).join(', '));
        setConfigHydrated(true);
      }
    }, [configRes, configHydrated]);

    const {
      data: previewRes,
      isFetching: loadingPreview,
      refetch: refetchPreview,
    } = useQuery({
      queryKey: [
        'wa-compliance-broadcast-preview',
        inactiveDaysThreshold,
        mentionMode,
        maxNamesListed,
        personaTone,
        customOpening,
      ],
      queryFn: () =>
        previewComplianceBroadcast({
          inactiveDaysThreshold,
          mentionMode,
          maxNamesListed,
          personaTone,
          customOpening,
        }),
      staleTime: 30 * 1000,
    });

    useEffect(() => {
      if (previewRes?.data?.previewText && !isCustomEdited) {
        setEditedMessage(previewRes.data.previewText);
      }
    }, [previewRes?.data?.previewText, isCustomEdited]);

    const groups: WaGroupInfo[] = groupsRes?.data || [];
    const snapshot = configRes?.data?.snapshot || null;

    const handleRefreshGroups = useCallback(async () => {
      try {
        toast('Memuat ulang daftar grup WhatsApp...');
        await getWaParticipatingGroups(true);
        await refetchGroups();
        toast.success('Daftar grup WhatsApp diperbarui');
      } catch {
        toast.error('Gagal memuat daftar grup. Pastikan WhatsApp Gateway terhubung.');
      }
    }, [refetchGroups]);

    const handleGroupChange = useCallback(
      (jid: string) => {
        setGroupJid(jid);
        const matched = groups.find((g) => g.id === jid);
        if (matched) {
          setGroupSubject(matched.subject);
        }
      },
      [groups]
    );

    const handleToggleDay = useCallback((dayCode: string) => {
      setDaysOfWeek((prev) => {
        if (prev.includes(dayCode)) {
          const next = prev.filter((d) => d !== dayCode);
          return next.length > 0 ? next : [dayCode];
        }
        return [...prev, dayCode];
      });
    }, []);

    const handleCopyPreview = useCallback(() => {
      if (!editedMessage.trim()) return;
      navigator.clipboard.writeText(editedMessage);
      setCopied(true);
      toast.success('Pesan Bot disalin ke clipboard');
      setTimeout(() => setCopied(false), 2000);
    }, [editedMessage]);

    const handleResetTemplate = useCallback(() => {
      setIsCustomEdited(false);
      if (previewRes?.data?.previewText) {
        setEditedMessage(previewRes.data.previewText);
      } else {
        refetchPreview();
      }
    }, [previewRes?.data?.previewText, refetchPreview]);

    const handleSendNow = useCallback(async () => {
      if (!groupJid) {
        toast.error('Pilih Grup WhatsApp tujuan terlebih dahulu');
        return;
      }
      setIsSending(true);
      try {
        // Simpan pilihan grup & preferensi agar praktis untuk pengiriman berikutnya
        await saveComplianceBroadcastConfig({
          groupJid,
          groupSubject,
          inactiveDaysThreshold,
          mentionMode,
          maxNamesListed,
          personaTone,
          customOpening,
        });

        const res = await sendComplianceBroadcastNow({
          groupJid,
          groupSubject,
          ...(isCustomEdited && editedMessage.trim() ? { customMessage: editedMessage.trim() } : {}),
          overrides: {
            inactiveDaysThreshold,
            mentionMode,
            maxNamesListed,
            personaTone,
            customOpening,
          },
        });

        toast.success(res.message || `Sapaan Bot berhasil dikirim ke grup ${groupSubject || groupJid}`);
        queryClient.invalidateQueries({ queryKey: ['wa-compliance-broadcast-config'] });
        onClose();
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal mengirim ke Grup WA. Pastikan WhatsApp Gateway Sekolah aktif.';
        toast.error(msg);
      } finally {
        setIsSending(false);
      }
    }, [
      groupJid,
      groupSubject,
      inactiveDaysThreshold,
      mentionMode,
      maxNamesListed,
      personaTone,
      customOpening,
      isCustomEdited,
      editedMessage,
      queryClient,
      onClose,
    ]);

    const handleSaveSchedule = useCallback(async () => {
      if (isEnabled && !groupJid) {
        toast.error('Pilih Grup WhatsApp tujuan sebelum mengaktifkan jadwal otomatis');
        return;
      }
      setIsSavingSchedule(true);
      try {
        const times = scheduleTimeInput
          .split(/[,\s;]+/)
          ?.map((t) => t.trim())
          .filter(Boolean);

        const res = await saveComplianceBroadcastConfig({
          isEnabled,
          groupJid,
          groupSubject,
          inactiveDaysThreshold,
          mentionMode,
          maxNamesListed,
          personaTone,
          customOpening,
          frequency,
          daysOfWeek,
          scheduleTimes: times.length > 0 ? times : ['08:00'],
        });

        toast.success(res.message || 'Jadwal otomatis Bot Kepatuhan berhasil disimpan');
        queryClient.invalidateQueries({ queryKey: ['wa-compliance-broadcast-config'] });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan jadwal otomatis';
        toast.error(msg);
      } finally {
        setIsSavingSchedule(false);
      }
    }, [
      isEnabled,
      groupJid,
      groupSubject,
      inactiveDaysThreshold,
      mentionMode,
      maxNamesListed,
      personaTone,
      customOpening,
      frequency,
      daysOfWeek,
      scheduleTimeInput,
      queryClient,
    ]);

    const staleCount = previewRes?.data?.staleTeachersCount ?? 0;
    const neverCount = previewRes?.data?.neverTouchedCount ?? 0;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
        <div className="bg-white dark:bg-slate-900 w-full max-w-2xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
          {/* Header */}
          <div className="p-4 sm:p-5 bg-linear-to-r from-indigo-700 to-emerald-700 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base flex items-center gap-2">
                  Sapaan Bot Kepatuhan ke Grup WhatsApp
                  {isEnabled && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-400/25 text-[10px] font-extrabold">
                      Auto Aktif
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-indigo-100">
                  Bot Sistem menyapa rekan guru yang ≥ {inactiveDaysThreshold} hari belum menyentuh platform.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-white/90 hover:text-white text-sm font-bold cursor-pointer px-2 py-1"
            >
              ✕
            </button>
          </div>

          {/* Sub-Tabs */}
          <div className="px-4 pt-3 pb-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTab('send')}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all',
                  tab === 'send'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Preview &amp; Kirim ke Grup
              </button>
              <button
                type="button"
                onClick={() => setTab('schedule')}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all',
                  tab === 'schedule'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                )}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Jadwal Otomatis
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                {staleCount} Pasif ≥{inactiveDaysThreshold}h
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300">
                {neverCount} Belum Pernah
              </span>
            </div>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto flex-1">
            {/* Grup WA Selector (dipakai bersama oleh Kirim Sekarang & Jadwal Otomatis) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="compliance-wa-group-select"
                  className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 text-indigo-500" />
                  Grup WhatsApp Tujuan
                </label>
                <button
                  type="button"
                  onClick={handleRefreshGroups}
                  disabled={loadingGroups}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-500 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={cn('w-3 h-3', loadingGroups && 'animate-spin')} />
                  Muat Ulang Grup
                </button>
              </div>
              <select
                id="compliance-wa-group-select"
                value={groupJid}
                onChange={(e) => handleGroupChange(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">
                  {loadingGroups
                    ? 'Memuat daftar grup WhatsApp...'
                    : groups.length === 0
                    ? '— Belum ada grup terdeteksi (Pastikan WA Gateway terhubung) —'
                    : '— Pilih Grup WhatsApp Guru / Dinas Sekolah —'}
                </option>
                {groups?.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.subject} ({g.participantsCount} anggota)
                  </option>
                ))}
              </select>
            </div>

            {tab === 'send' ? (
              <>
                {/* Pengaturan Rentang Hari & Gaya Bahasa */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Batas Tidak Menyentuh Platform
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {THRESHOLD_OPTIONS?.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            setIsCustomEdited(false);
                            setInactiveDaysThreshold(opt.value);
                          }}
                          className={cn(
                            'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all',
                            inactiveDaysThreshold === opt.value
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Karakter Suara Bot
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomEdited(false);
                          setPersonaTone('friendly_bot');
                        }}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer',
                          personaTone === 'friendly_bot'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        )}
                      >
                        🤖 Curhat Bot Ramah
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomEdited(false);
                          setPersonaTone('formal_bot');
                        }}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer',
                          personaTone === 'formal_bot'
                            ? 'bg-slate-800 text-white border-slate-800 dark:bg-white dark:text-slate-900'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        )}
                      >
                        📋 Bot Resmi
                      </button>
                    </div>
                  </div>
                </div>

                {/* Toggle Penyebutan Nama di Grup WA */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    Mode Penyebutan Nama di Grup WA
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {MENTION_OPTIONS?.map((opt) => {
                      const active = mentionMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setIsCustomEdited(false);
                            setMentionMode(opt.id);
                          }}
                          className={cn(
                            'p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                            active
                              ? 'bg-indigo-50/80 dark:bg-indigo-950/50 border-indigo-500'
                              : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                          )}
                        >
                          <div className="font-bold text-xs text-slate-800 dark:text-slate-100">
                            {opt.title}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Editable Live Preview */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Preview &amp; Editor Pesan Grup WA {loadingPreview ? '(Memperbarui...)' : ''}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {isCustomEdited && (
                        <button
                          type="button"
                          onClick={handleResetTemplate}
                          className="text-[11px] font-bold text-amber-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset Otomatis
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyPreview}
                        className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        {copied ? 'Tersalin' : 'Salin Teks'}
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={11}
                    value={editedMessage}
                    onChange={(e) => {
                      setEditedMessage(e.target.value);
                      setIsCustomEdited(true);
                    }}
                    placeholder="Menyiapkan pesan Si Bot Absenta..."
                    className="w-full rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 text-xs font-medium text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </>
            ) : (
              /* TAB JADWAL OTOMATIS */
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-xs text-slate-800 dark:text-slate-100">
                      Aktifkan Sapaan Otomatis Bot Kepatuhan ke Grup WA
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Otomatis melewati hari libur sekolah &amp; kalender libur akademik.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEnabled((v) => !v)}
                    className={cn(
                      'w-12 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0',
                      isEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                    )}
                    aria-label="Toggle jadwal otomatis Bot Kepatuhan"
                  >
                    <span
                      className={cn(
                        'block w-5 h-5 rounded-full bg-white shadow-xs transition-transform',
                        isEnabled ? 'translate-x-6' : 'translate-x-0'
                      )}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Frekuensi Pengiriman
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFrequency('WEEKLY')}
                        className={cn(
                          'px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer',
                          frequency === 'WEEKLY'
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        )}
                      >
                        Mingguan (Pilih Hari)
                      </button>
                      <button
                        type="button"
                        onClick={() => setFrequency('DAILY')}
                        className={cn(
                          'px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer',
                          frequency === 'DAILY'
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        )}
                      >
                        Setiap Hari Sekolah
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="compliance-schedule-times"
                      className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block"
                    >
                      Jam Pengiriman (HH:mm)
                    </label>
                    <input
                      id="compliance-schedule-times"
                      type="text"
                      value={scheduleTimeInput}
                      onChange={(e) => setScheduleTimeInput(e.target.value)}
                      placeholder="Contoh: 08:00 atau 08:00, 15:30"
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {frequency === 'WEEKLY' && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Hari Pengiriman Mingguan
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {SCHOOL_DAYS?.map((d) => {
                        const active = daysOfWeek.includes(d.code);
                        return (
                          <button
                            key={d.code}
                            type="button"
                            onClick={() => handleToggleDay(d.code)}
                            className={cn(
                              'px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all',
                              active
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            )}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="compliance-max-names"
                      className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block"
                    >
                      Maksimal Nama Ditampilkan per Daftar
                    </label>
                    <input
                      id="compliance-max-names"
                      type="number"
                      min={3}
                      max={40}
                      value={maxNamesListed}
                      onChange={(e) => setMaxNamesListed(Number(e.target.value) || 15)}
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="compliance-custom-opening"
                      className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block"
                    >
                      Kalimat Pembuka Kustom (Opsional)
                    </label>
                    <input
                      id="compliance-custom-opening"
                      type="text"
                      value={customOpening}
                      onChange={(e) => {
                        setIsCustomEdited(false);
                        setCustomOpening(e.target.value);
                      }}
                      placeholder="Kosongkan untuk gaya default Si Bot..."
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {snapshot && (
                  <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-[11px] text-emerald-800 dark:text-emerald-200">
                    Terakhir dikirim ke <strong>{snapshot.groupSubject || snapshot.groupJid}</strong> pada{' '}
                    <strong>{new Date(snapshot.sentAt).toLocaleString('id-ID')}</strong> ({snapshot.sentSlot}) —{' '}
                    {snapshot.staleCount} guru pasif &amp; {snapshot.neverTouchedCount} belum pernah sentuh.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
            <Button
              type="button"
              variant="toolbarOutline"
              size="toolbar"
              onClick={onClose}
              className="cursor-pointer"
            >
              Tutup
            </Button>

            {tab === 'send' ? (
              <Button
                type="button"
                variant="toolbarPrimary"
                size="toolbar"
                disabled={isSending || !groupJid}
                onClick={handleSendNow}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {isSending ? 'Mengirim ke Grup...' : 'Kirim Sapaan Bot ke Grup Sekarang'}
              </Button>
            ) : (
              <Button
                type="button"
                variant="toolbarPrimary"
                size="toolbar"
                disabled={isSavingSchedule}
                onClick={handleSaveSchedule}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer flex items-center gap-1.5"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                {isSavingSchedule ? 'Menyimpan...' : 'Simpan Jadwal Otomatis'}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }
);

ComplianceGroupBotModal.displayName = 'ComplianceGroupBotModal';
export default ComplianceGroupBotModal;
