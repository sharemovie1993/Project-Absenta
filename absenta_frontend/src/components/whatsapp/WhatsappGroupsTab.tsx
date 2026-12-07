import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  getWaParticipatingGroups,
  getKbmNotificationConfig,
  saveKbmNotificationConfig,
  getKlasemenBroadcastConfig,
  saveKlasemenBroadcastConfig,
  previewKlasemenBroadcast,
  sendKlasemenBroadcastNow,
  type WaGroupInfo,
  type KbmNotificationConfig,
  type KlasemenBroadcastConfig,
  type KlasemenBroadcastSnapshot,
  type KlasemenBroadcastPreview,
  type KlasemenBroadcastMode,
} from '@/api/whatsapp.api';
import { Button, Loader, Alert, AlertTitle, AlertDescription, Switch } from '@/components/ui';
import {
  Users,
  RefreshCw,
  Search,
  ShieldAlert,
  Copy,
  Check,
  MessageSquare,
  Megaphone,
  Camera,
  CheckCircle2,
  Sparkles,
  Settings2,
  BellRing,
  Trophy,
  Send,
  Eye,
  Clock,
  Scale,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';

interface WhatsappGroupsTabProps {
  localStatus: 'connected' | 'connecting' | 'disconnected' | null;
}

const WhatsappGroupsTab: React.FC<WhatsappGroupsTabProps> = ({ localStatus }) => {
  const [groups, setGroups] = useState<WaGroupInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // KBM WhatsApp Notification Config state
  const [kbmConfig, setKbmConfig] = useState<KbmNotificationConfig>({
    isEnabled: false,
    groupJid: '',
    groupSubject: '',
    template: 'Saya *{{nama_guru}}* Telah Hadir di Kelas *{{nama_kelas}}*',
  });
  const [loadingKbmConfig, setLoadingKbmConfig] = useState(false);
  const [savingKbmConfig, setSavingKbmConfig] = useState(false);
  const [showTemplateConfig, setShowTemplateConfig] = useState(false);

  // Klasemen Pendidik Broadcast Config state
  const [klasemenConfig, setKlasemenConfig] = useState<KlasemenBroadcastConfig>({
    isEnabled: false,
    groupJid: '',
    groupSubject: '',
    mode: 'split',
    topCount: 10,
    scheduleTimes: ['12:00', '16:00'],
    onlyIfChanged: true,
    excludePklNonKbm: true,
    customOpening: '',
  });
  const [scheduleInput, setScheduleInput] = useState('12:00, 16:00');
  const [klasemenSnapshot, setKlasemenSnapshot] = useState<KlasemenBroadcastSnapshot | null>(null);
  const [savingKlasemen, setSavingKlasemen] = useState(false);
  const [loadingPreviewKlasemen, setLoadingPreviewKlasemen] = useState(false);
  const [sendingKlasemen, setSendingKlasemen] = useState(false);
  const [klasemenPreview, setKlasemenPreview] = useState<KlasemenBroadcastPreview | null>(null);

  const fetchKbmConfig = useCallback(async () => {
    try {
      setLoadingKbmConfig(true);
      const [kbmRes, klasemenRes] = await Promise.all([
        getKbmNotificationConfig(),
        getKlasemenBroadcastConfig().catch(() => null),
      ]);
      if (kbmRes.success && kbmRes.data) {
        setKbmConfig(kbmRes.data);
      }
      if (klasemenRes?.success && klasemenRes.data?.config) {
        setKlasemenConfig(klasemenRes.data.config);
        setScheduleInput((klasemenRes.data.config.scheduleTimes || ['12:00', '16:00']).join(', '));
        setKlasemenSnapshot(klasemenRes.data.snapshot || null);
      }
    } catch (_) {
      // ignore
    } finally {
      setLoadingKbmConfig(false);
    }
  }, []);

  const fetchGroups = useCallback(async (refresh = false) => {
    if (localStatus !== 'connected') {
      setGroups([]);
      setErrorMsg('Gateway WhatsApp belum terhubung. Silakan hubungkan WhatsApp terlebih dahulu di tab Koneksi.');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await getWaParticipatingGroups(refresh);
      if (res.success && Array.isArray(res.data)) {
        setGroups(res.data);
      } else {
        setErrorMsg(res.message || 'Gagal memuat daftar grup.');
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Gagal terhubung ke gateway WA untuk mengambil grup.');
    } finally {
      setLoading(false);
    }
  }, [localStatus]);

  useEffect(() => {
    fetchGroups(false);
    fetchKbmConfig();
  }, [fetchGroups, fetchKbmConfig]);

  const handleCopyId = (groupId: string) => {
    navigator.clipboard.writeText(groupId);
    setCopiedId(groupId);
    toast.success('ID Grup berhasil disalin!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSetKbmGroup = async (group: WaGroupInfo) => {
    try {
      setSavingKbmConfig(true);
      const updated: KbmNotificationConfig = {
        ...kbmConfig,
        isEnabled: true,
        groupJid: group.id,
        groupSubject: group.subject,
      };
      await saveKbmNotificationConfig(updated);
      setKbmConfig(updated);
      toast.success(`Grup "${group.subject}" berhasil dijadikan target notifikasi buka sesi KBM!`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan target grup KBM.');
    } finally {
      setSavingKbmConfig(false);
    }
  };

  const handleRemoveKbmGroup = async () => {
    try {
      setSavingKbmConfig(true);
      const updated: KbmNotificationConfig = {
        ...kbmConfig,
        isEnabled: false,
        groupJid: '',
        groupSubject: '',
      };
      await saveKbmNotificationConfig(updated);
      setKbmConfig(updated);
      toast.success('Target grup notifikasi KBM berhasil dinonaktifkan.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengubah konfigurasi.');
    } finally {
      setSavingKbmConfig(false);
    }
  };

  const handleToggleKbmEnabled = async (enabled: boolean) => {
    try {
      setSavingKbmConfig(true);
      const updated: KbmNotificationConfig = {
        ...kbmConfig,
        isEnabled: enabled,
      };
      await saveKbmNotificationConfig(updated);
      setKbmConfig(updated);
      toast.success(enabled ? 'Notifikasi grup KBM diaktifkan.' : 'Notifikasi grup KBM dinonaktifkan.');
    } catch (err: any) {
      toast.error('Gagal memperbarui status notifikasi KBM.');
    } finally {
      setSavingKbmConfig(false);
    }
  };

  const handleSaveTemplate = async () => {
    try {
      setSavingKbmConfig(true);
      await saveKbmNotificationConfig(kbmConfig);
      toast.success('Template pesan notifikasi KBM berhasil disimpan.');
      setShowTemplateConfig(false);
    } catch (err: any) {
      toast.error('Gagal menyimpan template pesan.');
    } finally {
      setSavingKbmConfig(false);
    }
  };

  const parseScheduleTimesInput = (raw: string): string[] => {
    return raw
      .split(/[,\s;]+/)
      .map((s) => s.trim())
      .filter((s) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s))
      .map((s) => {
        const [h, m] = s.split(':');
        return `${h.padStart(2, '0')}:${m}`;
      });
  };

  const handleSetKlasemenGroup = async (group: WaGroupInfo) => {
    try {
      setSavingKlasemen(true);
      const res = await saveKlasemenBroadcastConfig({
        ...klasemenConfig,
        isEnabled: true,
        groupJid: group.id,
        groupSubject: group.subject,
      });
      if (res?.data?.config) {
        setKlasemenConfig(res.data.config);
        setScheduleInput(res.data.config.scheduleTimes.join(', '));
      }
      toast.success(`Grup "${group.subject}" dipilih sebagai target Broadcast Klasemen Pendidik!`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan grup tujuan Klasemen.');
    } finally {
      setSavingKlasemen(false);
    }
  };

  const handleRemoveKlasemenGroup = async () => {
    try {
      setSavingKlasemen(true);
      const res = await saveKlasemenBroadcastConfig({
        ...klasemenConfig,
        isEnabled: false,
        groupJid: '',
        groupSubject: '',
      });
      if (res?.data?.config) setKlasemenConfig(res.data.config);
      toast.success('Target grup Broadcast Klasemen Pendidik dilepas.');
    } catch (err: any) {
      toast.error('Gagal melepas grup Klasemen.');
    } finally {
      setSavingKlasemen(false);
    }
  };

  const handleSaveKlasemenSettings = async (override?: Partial<KlasemenBroadcastConfig>) => {
    try {
      setSavingKlasemen(true);
      const times = parseScheduleTimesInput(scheduleInput);
      const payload: Partial<KlasemenBroadcastConfig> = {
        ...klasemenConfig,
        ...(times.length > 0 ? { scheduleTimes: times } : {}),
        ...(override || {}),
      };
      const res = await saveKlasemenBroadcastConfig(payload);
      if (res?.data?.config) {
        setKlasemenConfig(res.data.config);
        setScheduleInput(res.data.config.scheduleTimes.join(', '));
      }
      toast.success('Pengaturan Broadcast Klasemen Pendidik berhasil disimpan.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan pengaturan Klasemen.');
    } finally {
      setSavingKlasemen(false);
    }
  };

  const handlePreviewKlasemen = async () => {
    if (klasemenPreview) {
      setKlasemenPreview(null);
      return;
    }
    try {
      setLoadingPreviewKlasemen(true);
      const res = await previewKlasemenBroadcast({
        mode: klasemenConfig.mode,
        topCount: klasemenConfig.topCount,
        excludePklNonKbm: klasemenConfig.excludePklNonKbm,
      });
      if (res?.success && res.data) {
        setKlasemenPreview(res.data);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal memuat pratinjau pesan klasemen.');
    } finally {
      setLoadingPreviewKlasemen(false);
    }
  };

  const handleSendKlasemenNow = async () => {
    if (!klasemenConfig.groupJid) {
      toast.info('Pilih grup WhatsApp tujuan Klasemen terlebih dahulu di daftar grup di bawah.');
      return;
    }
    try {
      setSendingKlasemen(true);
      await handleSaveKlasemenSettings();
      const res = await sendKlasemenBroadcastNow(true);
      if (res?.data?.sent) {
        toast.success(res.message || 'Ucapan Top Klasemen berhasil dikirim ke grup WA!');
        const refreshed = await getKlasemenBroadcastConfig().catch(() => null);
        if (refreshed?.data?.snapshot) setKlasemenSnapshot(refreshed.data.snapshot);
      } else {
        toast.info(res?.message || 'Tidak ada data untuk dikirim.');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengirim pesan klasemen ke grup WA.');
    } finally {
      setSendingKlasemen(false);
    }
  };

  const filteredGroups = useMemo(() => {
    if (!searchTerm.trim()) return groups;
    const term = searchTerm.toLowerCase();
    return groups.filter(
      (g) => g.subject.toLowerCase().includes(term) || g.id.toLowerCase().includes(term)
    );
  }, [groups, searchTerm]);

  if (localStatus !== 'connected') {
    return (
      <div className="p-8 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-amber-500 mx-auto" />
        <h3 className="text-base font-bold text-amber-900 dark:text-amber-300">WhatsApp Gateway Belum Terhubung</h3>
        <p className="text-xs text-amber-700 dark:text-amber-400 max-w-md mx-auto">
          Fitur pendeteksi grup WhatsApp memerlukan koneksi WhatsApp yang aktif. Silakan scan QR Code pada tab <strong>Koneksi</strong> untuk menghubungkan nomor WA sekolah.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── CARD NOTIFIKASI KBM KE GROUP WA ── */}
      <div className="p-5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/80 via-white to-emerald-50/40 dark:from-emerald-950/30 dark:via-slate-900 dark:to-emerald-950/20 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Camera className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Notifikasi Pembukaan Sesi KBM ke Grup WA
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Foto Kehadiran
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Kirim pesan otomatis & lampiran foto kegiatan setiap kali guru atau siswa membuka sesi KBM ke grup yang ditentukan.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowTemplateConfig(!showTemplateConfig)}
              className="h-9 px-3 rounded-xl font-medium text-xs gap-1.5 border-slate-300 dark:border-slate-700"
            >
              <Settings2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Format Pesan</span>
            </Button>

            {kbmConfig.groupJid && (
              <Button
                type="button"
                variant={kbmConfig.isEnabled ? 'primary' : 'outline'}
                size="sm"
                onClick={() => handleToggleKbmEnabled(!kbmConfig.isEnabled)}
                disabled={savingKbmConfig}
                className={`h-9 px-3.5 rounded-xl font-bold text-xs gap-1.5 transition-all ${
                  kbmConfig.isEnabled
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'text-slate-600 border-slate-300'
                }`}
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>{kbmConfig.isEnabled ? 'Notif Aktif' : 'Notif Mati'}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Selected Group Indicator */}
        <div className="p-3.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-500/5 dark:bg-emerald-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">Grup Tujuan Notifikasi: </span>
              {kbmConfig.groupJid ? (
                <span className="font-bold text-emerald-700 dark:text-emerald-300">
                  {kbmConfig.groupSubject || kbmConfig.groupJid}
                </span>
              ) : (
                <span className="font-semibold text-amber-600 dark:text-amber-400 italic">
                  Belum ditentukan (Klik tombol "Jadikan Target Notif KBM" pada salah satu grup di bawah)
                </span>
              )}
            </div>
          </div>

          {kbmConfig.groupJid && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemoveKbmGroup}
              disabled={savingKbmConfig}
              className="h-7 px-2 text-[11px] text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg"
            >
              Lepas Target
            </Button>
          )}
        </div>

        {/* Collapsible Template Editor */}
        {showTemplateConfig && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-3 animate-in fade-in duration-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Format Teks Caption Pesan WA (Foto akan dilampirkan otomatis):
              </label>
              <span className="text-[10px] text-slate-400">
                Variabel: <code className="text-emerald-600 dark:text-emerald-400">{'{{tag_guru}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{nama_guru}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{nama_kelas}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{ruangan}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{nama_mapel}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{jam_ke}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{jam_jadwal}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{status_ketepatan}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{topik_materi}}'}</code>, <code className="text-emerald-600 dark:text-emerald-400">{'{{status_pengajar}}'}</code>
              </span>
            </div>
            <textarea
              rows={8}
              value={kbmConfig.template ?? ''}
              onChange={(e) => setKbmConfig({ ...kbmConfig, template: e.target.value })}
              placeholder={`📸 *LOG KEHADIRAN KBM KELAS*\n\nSaya {{tag_guru}} telah hadir dan membuka sesi pembelajaran.\n\n🏫 *Kelas:* {{nama_kelas}} ({{ruangan}})\n📚 *Mata Pelajaran:* {{nama_mapel}}\n⏰ *Jam Pelajaran:* Jam ke-{{jam_ke}} ({{jam_jadwal}} WIB)\n⏱️ *Status Waktu:* {{status_ketepatan}}\n📖 *Materi:* {{topik_materi}}\n👥 *Status Pengajar:* {{status_pengajar}}\n\n_Sistem Presensi Terpadu Absenta_`}
              className="w-full p-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />

            {/* Toggle Tag Guru */}
            <div className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/50">
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tag / Mention Nomor WA Guru di Grup (@)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Menyertakan nama lengkap beserta mention nomor WhatsApp (*Nama Guru* @nomor_hp) agar seluruh anggota grup tetap mengenali guru meskipun belum menyimpan kontaknya.
                </span>
              </div>
              <Switch
                checked={kbmConfig.isTagGuru ?? true}
                onCheckedChange={(checked) => setKbmConfig({ ...kbmConfig, isTagGuru: checked })}
              />
            </div>

            <div className="flex justify-between items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setKbmConfig({
                    ...kbmConfig,
                    template: `📸 *LOG KEHADIRAN KBM KELAS*\n\nSaya {{tag_guru}} telah hadir dan membuka sesi pembelajaran.\n\n🏫 *Kelas:* {{nama_kelas}} ({{ruangan}})\n📚 *Mata Pelajaran:* {{nama_mapel}}\n⏰ *Jam Pelajaran:* Jam ke-{{jam_ke}} ({{jam_jadwal}} WIB)\n⏱️ *Status Waktu:* {{status_ketepatan}}\n📖 *Materi:* {{topik_materi}}\n👥 *Status Pengajar:* {{status_pengajar}}\n\n_Sistem Presensi Terpadu Absenta_`,
                  })
                }
                className="text-xs text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 underline font-medium"
              >
                Gunakan Format Lengkap (Standar Kurikulum & Kepsek)
              </button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowTemplateConfig(false)}
                  className="h-8 px-3 text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveTemplate}
                  disabled={savingKbmConfig}
                  className="h-8 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                >
                  Simpan Format
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── CARD BROADCAST KLASEMEN PENDIDIK (TOP 10 + SMART DIFF + FAIRNESS FILTER) ── */}
      <div className="p-5 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-gradient-to-br from-amber-50/80 via-white to-indigo-50/40 dark:from-amber-950/20 dark:via-slate-900 dark:to-indigo-950/20 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Broadcast Klasemen Pendidik ke Grup WA
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                  Top {klasemenConfig.topCount} &bull; Hybrid Smart Diff
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Kirim ucapan selamat &amp; 10 besar klasemen ke grup WA secara terjadwal dengan indikator naik/turun posisi (mengecualikan kelas sedang PKL / Non-KBM).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePreviewKlasemen}
              disabled={loadingPreviewKlasemen}
              className="h-9 px-3 rounded-xl font-medium text-xs gap-1.5 border-slate-300 dark:border-slate-700"
            >
              <Eye className="w-3.5 h-3.5 text-slate-500" />
              <span>{loadingPreviewKlasemen ? 'Memuat...' : klasemenPreview ? 'Tutup Pratinjau' : 'Pratinjau Pesan'}</span>
            </Button>

            {klasemenConfig.groupJid && (
              <Button
                type="button"
                variant={klasemenConfig.isEnabled ? 'primary' : 'outline'}
                size="sm"
                onClick={() => handleSaveKlasemenSettings({ isEnabled: !klasemenConfig.isEnabled })}
                disabled={savingKlasemen}
                className={`h-9 px-3.5 rounded-xl font-bold text-xs gap-1.5 transition-all ${
                  klasemenConfig.isEnabled
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'text-slate-600 border-slate-300'
                }`}
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>{klasemenConfig.isEnabled ? 'Jadwal Aktif' : 'Jadwal Mati'}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Selected Klasemen Group Indicator */}
        <div className="p-3.5 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-500/5 dark:bg-amber-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">Grup Tujuan Klasemen: </span>
              {klasemenConfig.groupJid ? (
                <span className="font-bold text-amber-800 dark:text-amber-300">
                  {klasemenConfig.groupSubject || klasemenConfig.groupJid}
                </span>
              ) : (
                <span className="font-semibold text-amber-700 dark:text-amber-400 italic">
                  Belum dipilih (Klik tombol &quot;Pilih Klasemen&quot; pada salah satu grup di bawah)
                </span>
              )}
              {klasemenSnapshot?.sentAt && (
                <span className="ml-2 text-[10.5px] text-slate-500 dark:text-slate-400">
                  &bull; Kiriman terakhir: {new Date(klasemenSnapshot.sentAt).toLocaleString('id-ID')}
                </span>
              )}
            </div>
          </div>

          {klasemenConfig.groupJid && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemoveKlasemenGroup}
              disabled={savingKlasemen}
              className="h-7 px-2 text-[11px] text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg shrink-0"
            >
              Lepas Target
            </Button>
          )}
        </div>

        {/* Settings Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="space-y-1">
            <label className="font-bold text-slate-700 dark:text-slate-300 block">
              Kategori Klasemen
            </label>
            <select
              value={klasemenConfig.mode}
              onChange={(e) =>
                setKlasemenConfig((prev) => ({
                  ...prev,
                  mode: e.target.value as KlasemenBroadcastMode,
                }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            >
              <option value="split">2 Blok: Input Nilai &amp; Backfill KBM (Rekomendasi)</option>
              <option value="combined">Gabungan (Nilai + Backfill)</option>
              <option value="nilai">Progres Input Nilai Saja</option>
              <option value="backfill">Progres Backfill KBM Saja</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="font-bold text-slate-700 dark:text-slate-300 block">
              Jumlah Peringkat Ditampilkan
            </label>
            <select
              value={klasemenConfig.topCount}
              onChange={(e) =>
                setKlasemenConfig((prev) => ({
                  ...prev,
                  topCount: Number(e.target.value),
                }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            >
              <option value={5}>Top 5 Pendidik</option>
              <option value={10}>Top 10 Pendidik (Rekomendasi)</option>
              <option value={15}>Top 15 Pendidik</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>Jam Kirim Otomatis (HH:mm)</span>
            </label>
            <input
              type="text"
              value={scheduleInput}
              onChange={(e) => setScheduleInput(e.target.value)}
              placeholder="12:00, 16:00"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            />
          </div>
        </div>

        {/* Fairness & Smart Diff Toggles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 cursor-pointer">
            <input
              type="checkbox"
              checked={klasemenConfig.excludePklNonKbm}
              onChange={(e) =>
                setKlasemenConfig((prev) => ({ ...prev, excludePklNonKbm: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            <div>
              <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                <Scale className="w-3.5 h-3.5 text-indigo-600" />
                Kecualikan Kelas Sedang PKL / Non-KBM (Adil)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                Jadwal &amp; guru mapel yang seluruh kelasnya sedang PKL atau periode Non-KBM tidak dimasukkan ke klasemen.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 cursor-pointer">
            <input
              type="checkbox"
              checked={klasemenConfig.onlyIfChanged}
              onChange={(e) =>
                setKlasemenConfig((prev) => ({ ...prev, onlyIfChanged: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            <div>
              <span className="font-bold text-slate-800 dark:text-slate-200 block">
                Smart Diff Anti-Spam (Hanya Kirim Jika Ada Perubahan)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                Jika peringkat &amp; persentase sama persis dengan kiriman sebelumnya, jadwal otomatis dilewati agar grup tetap bersih.
              </span>
            </div>
          </label>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Jadwal aktif: <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{(klasemenConfig.scheduleTimes || []).join(', ')}</span> (hanya pada hari sekolah efektif)
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleSaveKlasemenSettings()}
              disabled={savingKlasemen}
              className="h-9 px-3.5 rounded-xl font-bold text-xs gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingKlasemen ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleSendKlasemenNow}
              disabled={sendingKlasemen || !klasemenConfig.groupJid}
              className="h-9 px-4 rounded-xl font-bold text-xs gap-1.5 bg-amber-600 hover:bg-amber-700 text-white shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingKlasemen ? 'Mengirim...' : 'Kirim Sekarang'}</span>
            </Button>
          </div>
        </div>

        {/* Preview Box */}
        {klasemenPreview && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 space-y-2 animate-in fade-in duration-200">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Pratinjau Pesan WhatsApp ({klasemenPreview.topCount} dari {klasemenPreview.totalCandidates} pendidik kandidat)
              </span>
              {klasemenPreview.excludedKelasCount > 0 && (
                <span className="px-2 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60">
                  {klasemenPreview.excludedKelasCount} Kelas PKL/Non-KBM Dikecualikan
                </span>
              )}
            </div>
            <pre className="whitespace-pre-wrap text-[11px] font-sans leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 max-h-80 overflow-y-auto">
              {klasemenPreview.previewText}
            </pre>
          </div>
        )}
      </div>

      {/* Top Header Card for Groups */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl border border-blue-100 dark:border-blue-900/40 bg-blue-50/40 dark:bg-blue-950/20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              Daftar Grup WhatsApp Tertaut
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-500 text-white">
                {groups.length} Grup
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih grup untuk dijadikan penerima notifikasi kehadiran guru & pembukaan sesi KBM
            </p>
          </div>
        </div>

        <Button
          type="button"
          onClick={() => fetchGroups(true)}
          disabled={loading}
          variant="outline"
          size="sm"
          className="h-10 px-4 rounded-xl font-bold text-xs gap-2 shrink-0 border-blue-200 dark:border-blue-800 hover:bg-blue-100/50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Segarkan Data
        </Button>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <Alert className="bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900">
          <AlertTitle className="text-red-700 dark:text-red-400 font-bold">Gagal Mengambil Grup</AlertTitle>
          <AlertDescription className="text-xs text-red-600 dark:text-red-300">{errorMsg}</AlertDescription>
        </Alert>
      )}

      {/* Search Input */}
      {groups.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama grup atau ID grup..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
      )}

      {/* Group List Grid */}
      {loading ? (
        <div className="flex justify-center items-center py-16">
          <Loader size="default" />
          <span className="ml-3 text-xs font-semibold text-slate-500">Mendeteksi grup WhatsApp...</span>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl space-y-2">
          <MessageSquare className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
            {searchTerm ? 'Grup Tidak Ditemukan' : 'Tidak Ada Grup WhatsApp'}
          </p>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {searchTerm
              ? 'Tidak ada grup yang cocok dengan kata kunci pencarian Anda.'
              : 'Nomor WhatsApp ini belum terdaftar di grup WhatsApp manapun.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredGroups.map((group) => {
            const isSelectedKbmGroup = kbmConfig.groupJid === group.id;
            const isSelectedKlasemenGroup = klasemenConfig.groupJid === group.id;

            return (
              <div
                key={group.id}
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-3 ${
                  isSelectedKbmGroup || isSelectedKlasemenGroup
                    ? 'border-emerald-500 bg-emerald-50/30 dark:bg-emerald-950/20 shadow-md ring-2 ring-emerald-500/30'
                    : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-sm hover:shadow-md'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border ${
                          isSelectedKbmGroup
                            ? 'bg-emerald-500 text-white border-emerald-600'
                            : isSelectedKlasemenGroup
                            ? 'bg-amber-500 text-white border-amber-600'
                            : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {group.subject.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
                            {group.subject}
                          </h4>
                          {isSelectedKbmGroup && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white shrink-0">
                              <CheckCircle2 className="w-3 h-3" /> Target KBM
                            </span>
                          )}
                          {isSelectedKlasemenGroup && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white shrink-0">
                              <Trophy className="w-3 h-3" /> Target Klasemen
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <Users className="w-3 h-3 text-slate-400" />
                          <span>{group.participantsCount} Anggota</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {group.announce && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20">
                        <Megaphone className="w-2.5 h-2.5" /> Pengumuman (Admin Only)
                      </span>
                    )}
                    {group.isCommunity && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-500/10 text-purple-600 border border-purple-500/20">
                        Komunitas
                      </span>
                    )}
                  </div>
                </div>

                {/* Group Action & ID Footer */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-mono text-slate-400 truncate" title={group.id}>
                      ID: {group.id}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopyId(group.id)}
                      className="h-7 px-2 text-[11px] text-slate-500 hover:text-blue-600 gap-1 rounded-lg"
                    >
                      {copiedId === group.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" />
                          <span className="text-emerald-500 font-bold">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Salin ID</span>
                        </>
                      )}
                    </Button>

                    {isSelectedKbmGroup ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleRemoveKbmGroup}
                        disabled={savingKbmConfig}
                        className="h-7 px-2.5 text-[11px] font-bold text-red-600 border-red-200 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg"
                      >
                        Lepas KBM
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleSetKbmGroup(group)}
                        disabled={savingKbmConfig}
                        className="h-7 px-2.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg gap-1 shadow-sm"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Pilih KBM</span>
                      </Button>
                    )}

                    {isSelectedKlasemenGroup ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleRemoveKlasemenGroup}
                        disabled={savingKlasemen}
                        className="h-7 px-2.5 text-[11px] font-bold text-red-600 border-red-200 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg"
                      >
                        Lepas Klasemen
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleSetKlasemenGroup(group)}
                        disabled={savingKlasemen}
                        className="h-7 px-2.5 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg gap-1 shadow-sm"
                      >
                        <Trophy className="w-3 h-3" />
                        <span>Pilih Klasemen</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default WhatsappGroupsTab;

