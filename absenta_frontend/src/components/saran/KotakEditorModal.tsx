import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  FolderKanban,
  ListChecks,
  Loader2,
  Plus,
  Save,
  Settings2,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  saranApi,
  type SaranAudiens,
  type SaranFieldType,
  type SaranFormField,
  type SaranKategoriItem,
  type SaranKotakAdmin,
  type SaranModeAnonim,
  type SaranPetugasOption,
  type SaranPkksPresetItem,
} from '@/api/saran.api';

export interface KotakEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  kotakId: string | null;
  petugasOptions: SaranPetugasOption[];
  onSaved: () => void;
}

type EditorTab = 'umum' | 'audiens' | 'formulir' | 'kategori' | 'petugas';

const AUDIENS_OPTIONS: Array<{ id: SaranAudiens; label: string }> = [
  { id: 'PUBLIK', label: 'Publik / Tamu / QR' },
  { id: 'SISWA', label: 'Siswa' },
  { id: 'GURU', label: 'Guru' },
  { id: 'TENDIK', label: 'Tendik / Staf' },
  { id: 'ORTU', label: 'Orang Tua / Wali' },
  { id: 'ALUMNI', label: 'Alumni' },
];

const UNIT_OPTIONS = [
  'HUMAS',
  'KURIKULUM',
  'KESISWAAN',
  'SARPRAS',
  'TU',
  'HUBIN',
  'BPBK',
  'KEPSEK',
  'KOPERASI',
];

const COLOR_SWATCHES = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];

function toLocalInputDateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const KotakEditorModal: React.FC<KotakEditorModalProps> = ({
  isOpen,
  onClose,
  kotakId,
  petugasOptions,
  onSaved,
}) => {
  const [tab, setTab] = useState<EditorTab>('umum');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [nama, setNama] = useState('');
  const [slug, setSlug] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [warna, setWarna] = useState('#6366f1');
  const [isActive, setIsActive] = useState(true);
  const [bukaPada, setBukaPada] = useState('');
  const [tutupPada, setTutupPada] = useState('');
  const [batasKirim, setBatasKirim] = useState(5);
  const [urutan, setUrutan] = useState(0);

  const [audiens, setAudiens] = useState<SaranAudiens[]>(['PUBLIK']);
  const [modeAnonim, setModeAnonim] = useState<SaranModeAnonim>('OPSIONAL');
  const [izinkanLampiran, setIzinkanLampiran] = useState(false);
  const [bolehTayangPortal, setBolehTayangPortal] = useState(false);

  const [formSchema, setFormSchema] = useState<SaranFormField[]>([]);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<SaranFieldType>('TEXT');
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptions, setNewFieldOptions] = useState('');

  const [kategoriList, setKategoriList] = useState<SaranKategoriItem[]>([]);
  const [newKatNama, setNewKatNama] = useState('');
  const [newKatUnit, setNewKatUnit] = useState('HUMAS');
  const [newKatPetugas, setNewKatPetugas] = useState('');

  const [petugasUserIds, setPetugasUserIds] = useState<string[]>([]);
  const [notifWa, setNotifWa] = useState(false);
  const [templateNotif, setTemplateNotif] = useState('');
  const [presets, setPresets] = useState<SaranPkksPresetItem[]>([]);

  useEffect(() => {
    if (!isOpen || kotakId) return;
    saranApi
      .listPkksPresets()
      .then((list) => setPresets(list))
      .catch(() => setPresets([]));
  }, [isOpen, kotakId]);

  const applyPreset = (code: string) => {
    const found = presets.find((p) => p.kode === code);
    if (!found) return;
    setNama(found.preset_saran.nama);
    setSlug(found.preset_saran.slug_base);
    setDeskripsi(found.preset_saran.deskripsi);
    setWarna(found.preset_saran.warna);
    setAudiens(found.preset_saran.audiens);
    setModeAnonim(found.preset_saran.mode_anonim);
    setFormSchema(found.preset_saran.form_schema);
    setKategoriList(
      found.preset_saran.kategori?.map((k, idx) => ({
        id: `draft-preset-${idx}`,
        nama: k.nama,
        unit_tujuan: k.unit_tujuan,
        urutan: idx,
        is_active: true,
      })) || []
    );
    toast.success(`Preset ${found.kode.replace('_', '.')} dimuat ke formulir.`);
  };

  useEffect(() => {
    if (!isOpen) return;
    setTab('umum');
    if (!kotakId) {
      setNama('');
      setSlug('');
      setDeskripsi('');
      setWarna('#6366f1');
      setIsActive(true);
      setBukaPada('');
      setTutupPada('');
      setBatasKirim(5);
      setUrutan(0);
      setAudiens(['PUBLIK', 'SISWA', 'GURU', 'TENDIK', 'ORTU']);
      setModeAnonim('OPSIONAL');
      setIzinkanLampiran(true);
      setBolehTayangPortal(false);
      setFormSchema([]);
      setKategoriList([]);
      setPetugasUserIds([]);
      setNotifWa(false);
      setTemplateNotif('');
      return;
    }

    setLoading(true);
    saranApi
      .getManageKotak(kotakId)
      .then((k: SaranKotakAdmin) => {
        setNama(k.nama || '');
        setSlug(k.slug || '');
        setDeskripsi(k.deskripsi || '');
        setWarna(k.warna || '#6366f1');
        setIsActive(Boolean(k.is_active));
        setBukaPada(toLocalInputDateTime(k.buka_pada));
        setTutupPada(toLocalInputDateTime(k.tutup_pada));
        setBatasKirim(k.batas_kirim_per_hari || 5);
        setUrutan(k.urutan || 0);
        setAudiens((k.audiens as SaranAudiens[]) || ['PUBLIK']);
        setModeAnonim(k.mode_anonim || 'OPSIONAL');
        setIzinkanLampiran(Boolean(k.izinkan_lampiran));
        setBolehTayangPortal(Boolean(k.boleh_tayang_portal));
        setFormSchema(Array.isArray(k.form_schema) ? k.form_schema : []);
        setKategoriList(Array.isArray(k.Kategori) ? k.Kategori : []);
        const pIds = (k.Petugas || [])?.map((p) => p.user_id) || [];
        setPetugasUserIds(Array.from(new Set(pIds)));
        setNotifWa(Boolean(k.notif_wa));
        setTemplateNotif(k.template_notif || '');
      })
      .catch(() => toast.error('Gagal memuat detail kotak saran.'))
      .finally(() => setLoading(false));
  }, [isOpen, kotakId]);

  if (!isOpen) return null;

  const toggleAudiens = (id: SaranAudiens) => {
    setAudiens((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleAddField = () => {
    const label = newFieldLabel.trim();
    if (!label) {
      toast.error('Label field wajib diisi.');
      return;
    }
    const keyBase = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'field';
    let key = keyBase;
    while (formSchema.some((f) => f.key === key)) key = `${key}_1`;
    const options =
      newFieldType === 'SELECT'
        ? newFieldOptions
            .split(',')
            ?.map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    if (newFieldType === 'SELECT' && (!options || options.length === 0)) {
      toast.error('Isi minimal 1 pilihan (pisahkan dengan koma) untuk tipe Pilihan.');
      return;
    }
    setFormSchema((prev) => [...prev, { key, label, type: newFieldType, required: newFieldRequired, options }]);
    setNewFieldLabel('');
    setNewFieldType('TEXT');
    setNewFieldRequired(false);
    setNewFieldOptions('');
  };

  const moveField = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= formSchema.length) return;
    setFormSchema((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleAddKategori = async () => {
    const cleanNama = newKatNama.trim();
    if (!cleanNama) {
      toast.error('Nama kategori wajib diisi.');
      return;
    }
    if (kotakId) {
      try {
        const created = await saranApi.upsertKategori(kotakId, {
          nama: cleanNama,
          unit_tujuan: newKatUnit || null,
          petugas_user_id: newKatPetugas || null,
          urutan: kategoriList.length,
        });
        setKategoriList((prev) => [...prev, created]);
        setNewKatNama('');
        toast.success('Kategori ditambahkan.');
      } catch {
        toast.error('Gagal menambah kategori.');
      }
    } else {
      setKategoriList((prev) => [
        ...prev,
        {
          id: `draft-${Date.now()}`,
          nama: cleanNama,
          unit_tujuan: newKatUnit || null,
          petugas_user_id: newKatPetugas || null,
          urutan: prev.length,
          is_active: true,
        },
      ]);
      setNewKatNama('');
    }
  };

  const handleDeleteKategori = async (kid: string) => {
    if (kotakId && !kid.startsWith('draft-')) {
      try {
        await saranApi.deleteKategori(kotakId, kid);
        setKategoriList((prev) => prev.filter((k) => k.id !== kid));
        toast.success('Kategori dihapus.');
      } catch {
        toast.error('Gagal menghapus kategori.');
      }
    } else {
      setKategoriList((prev) => prev.filter((k) => k.id !== kid));
    }
  };

  const togglePetugasUser = (uid: string) => {
    setPetugasUserIds((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  };

  const handleSave = async () => {
    if (!nama.trim()) {
      toast.error('Nama kotak wajib diisi.');
      setTab('umum');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        nama: nama.trim(),
        slug: slug.trim() || undefined,
        deskripsi: deskripsi.trim() || null,
        warna,
        is_active: isActive,
        buka_pada: bukaPada ? new Date(bukaPada).toISOString() : null,
        tutup_pada: tutupPada ? new Date(tutupPada).toISOString() : null,
        batas_kirim_per_hari: batasKirim,
        urutan,
        audiens,
        mode_anonim: modeAnonim,
        izinkan_lampiran: izinkanLampiran,
        boleh_tayang_portal: bolehTayangPortal,
        form_schema: formSchema,
        notif_wa: notifWa,
        template_notif: templateNotif.trim() || null,
      };

      let savedId = kotakId;
      if (kotakId) {
        await saranApi.updateKotak(kotakId, payload);
      } else {
        payload.kategori = kategoriList?.map((k) => ({
          nama: k.nama,
          unit_tujuan: k.unit_tujuan,
        }));
        const created = await saranApi.createKotak(payload);
        savedId = created.id;
      }

      if (savedId) {
        await saranApi.setPetugas(
          savedId,
          petugasUserIds?.map((uid) => ({ user_id: uid, kategori_id: null })) || []
        );
      }

      toast.success(kotakId ? 'Pengaturan kotak saran disimpan!' : 'Kotak saran baru berhasil dibuat!');
      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Gagal menyimpan kotak saran.';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const tabItems: Array<{ id: EditorTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'umum', label: 'Umum & Periode', icon: Settings2 },
    { id: 'audiens', label: 'Audiens & Privasi', icon: Shield },
    { id: 'formulir', label: 'Formulir Dinamis', icon: ListChecks },
    { id: 'kategori', label: 'Kategori & Routing', icon: FolderKanban },
    { id: 'petugas', label: 'Petugas & Notif', icon: Users },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              {kotakId ? 'Atur Kotak Saran Digital' : 'Buat Kotak Saran Baru'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Konfigurasi audiens, formulir dinamis, routing unit, dan notifikasi per kotak.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 overflow-x-auto shrink-0">
          {tabItems?.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Memuat pengaturan...
            </div>
          ) : (
            <>
              {tab === 'umum' && (
                <div className="space-y-4">
                  {!kotakId && presets.length > 0 && (
                    <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                        Muat Cepat dari Preset Survei Refleksi D3 PKKS:
                      </div>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) applyPreset(e.target.value);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value="">-- Pilih Sub-Indikator D3 --</option>
                        {presets?.map((p) => (
                          <option key={p.kode} value={p.kode}>
                            {p.kode.replace('_', '.')} — {p.judul}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Nama Kotak Saran <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={nama}
                        onChange={(e) => setNama(e.target.value)}
                        placeholder="Misal: Survei Layanan PKKS 2026"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Slug URL (Opsional)
                      </label>
                      <input
                        type="text"
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                        placeholder="otomatis-dari-nama"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Deskripsi / Ajakan
                    </label>
                    <textarea
                      rows={3}
                      value={deskripsi}
                      onChange={(e) => setDeskripsi(e.target.value)}
                      placeholder="Jelaskan tujuan kotak saran ini bagi warga sekolah..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Dibuka Mulai (Opsional)
                      </label>
                      <input
                        type="datetime-local"
                        value={bukaPada}
                        onChange={(e) => setBukaPada(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Ditutup Pada (Opsional)
                      </label>
                      <input
                        type="datetime-local"
                        value={tutupPada}
                        onChange={(e) => setTutupPada(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Batas Kirim / Hari / Orang
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={batasKirim}
                        onChange={(e) => setBatasKirim(Math.max(1, Number(e.target.value) || 5))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Warna Aksen
                      </label>
                      <div className="flex items-center gap-1.5 py-1">
                        {COLOR_SWATCHES?.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setWarna(c)}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                              warna === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="w-4 h-4 rounded text-indigo-600"
                      />
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Kotak Aktif
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {tab === 'audiens' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                      Siapa yang Boleh Mengisi Kotak Ini?
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {AUDIENS_OPTIONS?.map((opt) => {
                        const selected = audiens.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleAudiens(opt.id)}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                              selected
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Mode Anonimitas
                    </label>
                    <select
                      value={modeAnonim}
                      onChange={(e) => setModeAnonim(e.target.value as SaranModeAnonim)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      <option value="OPSIONAL">Opsional (Pengirim boleh memilih anonim atau identitas)</option>
                      <option value="WAJIB_ANONIM">Wajib Anonim (Identitas tidak pernah disimpan)</option>
                      <option value="WAJIB_IDENTITAS">Wajib Identitas (Nama pengirim wajib tercatat)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={izinkanLampiran}
                        onChange={(e) => setIzinkanLampiran(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded text-indigo-600"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-800 dark:text-white">Izinkan Lampiran Foto</div>
                        <div className="text-[11px] text-slate-500">Warga dapat mengunggah foto pendukung (misal fasilitas rusak).</div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bolehTayangPortal}
                        onChange={(e) => setBolehTayangPortal(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded text-indigo-600"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-800 dark:text-white">Boleh Tayang ke Portal</div>
                        <div className="text-[11px] text-slate-500">Saran berstatus SELESAI dapat dipilih tayang di halaman tindak lanjut publik.</div>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {tab === 'formulir' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="text-xs font-bold text-slate-800 dark:text-white">
                      Tambah Field Pertanyaan Tambahan
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={newFieldLabel}
                        onChange={(e) => setNewFieldLabel(e.target.value)}
                        placeholder="Label pertanyaan..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <select
                        value={newFieldType}
                        onChange={(e) => setNewFieldType(e.target.value as SaranFieldType)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value="TEXT">Teks Singkat</option>
                        <option value="TEXTAREA">Paragraf</option>
                        <option value="SELECT">Pilihan (Dropdown)</option>
                        <option value="RATING">Rating Bintang (1-5)</option>
                        <option value="NUMBER">Angka</option>
                      </select>
                    </div>
                    {newFieldType === 'SELECT' && (
                      <input
                        type="text"
                        value={newFieldOptions}
                        onChange={(e) => setNewFieldOptions(e.target.value)}
                        placeholder="Opsi pilihan dipisah koma, misal: Sangat Puas, Puas, Cukup, Kurang"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    )}
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newFieldRequired}
                          onChange={(e) => setNewFieldRequired(e.target.checked)}
                          className="w-4 h-4 rounded text-indigo-600"
                        />
                        Wajib diisi
                      </label>
                      <button
                        type="button"
                        onClick={handleAddField}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah Field
                      </button>
                    </div>
                  </div>

                  {formSchema.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">
                      Belum ada field tambahan. Formulir standar (Kategori, Judul, Isi Saran) selalu tersedia.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {formSchema?.map((f, idx) => (
                        <div
                          key={f.key}
                          className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                              {f.label} {f.required && <span className="text-rose-500">*</span>}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {f.type}
                              {f.options && f.options.length > 0 ? ` • [${f.options.join(', ')}]` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveField(idx, -1)}
                              disabled={idx === 0}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, 1)}
                              disabled={idx === formSchema.length - 1}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setFormSchema((prev) => prev.filter((x) => x.key !== f.key))}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'kategori' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="text-xs font-bold text-slate-800 dark:text-white">
                      Tambah Kategori &amp; Routing Unit
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={newKatNama}
                        onChange={(e) => setNewKatNama(e.target.value)}
                        placeholder="Nama kategori..."
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <select
                        value={newKatUnit}
                        onChange={(e) => setNewKatUnit(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {UNIT_OPTIONS?.map((u) => (
                          <option key={u} value={u}>
                            Unit: {u}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newKatPetugas}
                        onChange={(e) => setNewKatPetugas(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value="">-- Petugas Default (Opsional) --</option>
                        {petugasOptions?.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nama} ({p.role})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleAddKategori()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah Kategori
                      </button>
                    </div>
                  </div>

                  {kategoriList.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">
                      Belum ada kategori pada kotak ini.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {kategoriList?.map((k) => (
                        <div
                          key={k.id}
                          className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-800 dark:text-white">{k.nama}</div>
                            <div className="text-[11px] text-slate-500">
                              Unit: <strong>{k.unit_tujuan || '-'}</strong>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteKategori(k.id)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'petugas' && (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Petugas Khusus Kotak Ini
                    </div>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Selain Admin, Kepsek, &amp; Humas, petugas yang dipilih di sini dapat membuka inbox dan menanggapi saran pada kotak ini.
                    </p>
                    <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                      {petugasOptions?.map((p) => {
                        const checked = petugasUserIds.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                          >
                            <div>
                              <span className="font-semibold text-slate-800 dark:text-slate-200">{p.nama}</span>
                              <span className="text-[11px] text-slate-400 ml-2">({p.role})</span>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePetugasUser(p.id)}
                              className="w-4 h-4 rounded text-indigo-600"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notifWa}
                        onChange={(e) => setNotifWa(e.target.checked)}
                        className="w-4 h-4 rounded text-indigo-600"
                      />
                      <Bell className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-800 dark:text-white">
                        Kirim Notifikasi WhatsApp Otomatis ke Pengirim (bila tidak anonim &amp; mengisi no. HP)
                      </span>
                    </label>
                    {notifWa && (
                      <textarea
                        rows={2}
                        value={templateNotif}
                        onChange={(e) => setTemplateNotif(e.target.value)}
                        placeholder="Header pesan WA opsional, misal: [Kotak Saran PKKS Sekolah]"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
