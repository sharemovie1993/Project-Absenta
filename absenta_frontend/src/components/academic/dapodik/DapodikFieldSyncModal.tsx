import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Hash,
  User,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  RefreshCw,
  X,
  Info,
  Sliders,
  MapPin,
  CreditCard,
  Users,
  HeartPulse,
  School,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

export interface DapodikFieldSyncProgress {
  processed: number;
  total: number;
  successCount: number;
  failedCount: number;
  currentBatch: number;
  totalBatches: number;
  status: 'RUNNING' | 'DONE' | 'ERROR';
  errorMessage?: string;
}

export interface DapodikFieldSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetStudents: Array<{
    id: string;
    nama: string;
    nisn?: string;
    rombel?: string;
    absentaRaw?: any;
    dapodikRaw?: any;
  }>;
  onConfirm: (selectedFields: string[]) => void;
  isLoading?: boolean;
  progress?: DapodikFieldSyncProgress | null;
}

type FieldCategory =
  | 'identitas'
  | 'kontak_alamat'
  | 'fisik_bantuan'
  | 'ortu'
  | 'wali'
  | 'registrasi'
  | 'rombel';

interface FieldDefinition {
  key: string;
  label: string;
  description: string;
  category: FieldCategory;
  isSsot?: boolean;
  badge?: string;
  badgeVariant?: 'ssot' | 'safe' | 'danger';
}

interface CategoryGroupConfig {
  id: FieldCategory;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultExpanded: boolean;
  danger?: boolean;
}

const CATEGORY_GROUPS: CategoryGroupConfig[] = [
  {
    id: 'identitas',
    title: 'Identitas Pokok & Kelahiran',
    subtitle: 'Nomor induk resmi, kependudukan, nama, gender, TTL, dan agama',
    icon: CreditCard,
    defaultExpanded: true,
  },
  {
    id: 'kontak_alamat',
    title: 'Kontak, Alamat & Wilayah Domisili',
    subtitle: 'No. HP, email akun, alamat jalan, RT/RW, desa/kelurahan, koordinat & transportasi',
    icon: MapPin,
    defaultExpanded: true,
  },
  {
    id: 'fisik_bantuan',
    title: 'Data Fisik & Bantuan Sosial (KIP/KPS)',
    subtitle: 'Tinggi/berat badan, anak ke-, kebutuhan khusus, dan status bantuan',
    icon: HeartPulse,
    defaultExpanded: true,
  },
  {
    id: 'ortu',
    title: 'Data Ayah & Ibu Kandung',
    subtitle: 'Nama, pekerjaan, pendidikan, penghasilan orang tua, dan kontak',
    icon: Users,
    defaultExpanded: true,
  },
  {
    id: 'wali',
    title: 'Data Wali Siswa',
    subtitle: 'Nama, pekerjaan, dan penghasilan wali (jika ada)',
    icon: UserCheck,
    defaultExpanded: false,
  },
  {
    id: 'registrasi',
    title: 'Registrasi & Sekolah Asal',
    subtitle: 'Sekolah asal (SMP/MTs), tanggal masuk, dan jenis pendaftaran',
    icon: School,
    defaultExpanded: false,
  },
  {
    id: 'rombel',
    title: 'Rombongan Belajar & Kelas',
    subtitle: 'Berpengaruh langsung terhadap penempatan kelas aktif siswa di Absenta',
    icon: AlertTriangle,
    defaultExpanded: false,
    danger: true,
  },
];

const AVAILABLE_FIELDS: FieldDefinition[] = [
  // 1. Identitas Pokok & Kelahiran
  {
    key: 'nisn',
    label: 'NISN (10 Digit)',
    description: 'Nomor Induk Siswa Nasional resmi Dapodik.',
    category: 'identitas',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'nik',
    label: 'NIK (16 Digit)',
    description: 'Nomor Induk Kependudukan siswa (KTP/KK).',
    category: 'identitas',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'nis',
    label: 'NIS / NIPD',
    description: 'Nomor Induk Siswa lokal sekolah.',
    category: 'identitas',
  },
  {
    key: 'no_kk',
    label: 'Nomor KK',
    description: 'Nomor Kartu Keluarga dari Dapodik.',
    category: 'identitas',
  },
  {
    key: 'nama',
    label: 'Nama Lengkap Siswa',
    description: 'Ejaan nama resmi peserta didik di Dapodik.',
    category: 'identitas',
  },
  {
    key: 'jenis_kelamin',
    label: 'Jenis Kelamin (L/P)',
    description: 'Laki-laki (L) atau Perempuan (P).',
    category: 'identitas',
  },
  {
    key: 'tempat_lahir',
    label: 'Tempat Lahir',
    description: 'Kota/kabupaten tempat lahir resmi.',
    category: 'identitas',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'tanggal_lahir',
    label: 'Tanggal Lahir',
    description: 'Tanggal lahir format YYYY-MM-DD.',
    category: 'identitas',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'agama',
    label: 'Agama',
    description: 'Agama siswa sesuai Dapodik.',
    category: 'identitas',
  },

  // 2. Kontak, Alamat & Wilayah Domisili
  {
    key: 'no_hp',
    label: 'No. HP / WhatsApp',
    description: 'Nomor telepon seluler siswa.',
    category: 'kontak_alamat',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'alamat',
    label: 'Alamat Tempat Tinggal',
    description: 'Alamat jalan / domisili utama siswa.',
    category: 'kontak_alamat',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'email',
    label: 'Email Akun Siswa',
    description: 'Disinkronkan aman ke akun login siswa (jika belum dipakai user lain).',
    category: 'kontak_alamat',
  },
  {
    key: 'rt',
    label: 'RT',
    description: 'Nomor Rukun Tetangga domisili.',
    category: 'kontak_alamat',
  },
  {
    key: 'rw',
    label: 'RW',
    description: 'Nomor Rukun Warga domisili.',
    category: 'kontak_alamat',
  },
  {
    key: 'dusun',
    label: 'Dusun / Lingkungan',
    description: 'Nama dusun tempat tinggal.',
    category: 'kontak_alamat',
  },
  {
    key: 'kelurahan',
    label: 'Desa / Kelurahan',
    description: 'Nama desa/kelurahan dari Dapodik.',
    category: 'kontak_alamat',
  },
  {
    key: 'kecamatan',
    label: 'Kecamatan',
    description: 'Nama kecamatan domisili.',
    category: 'kontak_alamat',
  },
  {
    key: 'kode_pos',
    label: 'Kode Pos',
    description: 'Kode pos wilayah domisili.',
    category: 'kontak_alamat',
  },
  {
    key: 'lintang',
    label: 'Koordinat Lintang',
    description: 'Titik latitude lokasi rumah siswa.',
    category: 'kontak_alamat',
  },
  {
    key: 'bujur',
    label: 'Koordinat Bujur',
    description: 'Titik longitude lokasi rumah siswa.',
    category: 'kontak_alamat',
  },
  {
    key: 'transportasi',
    label: 'Alat Transportasi',
    description: 'Moda transportasi siswa ke sekolah.',
    category: 'kontak_alamat',
  },

  // 3. Fisik & Bantuan Sosial
  {
    key: 'tinggi_badan',
    label: 'Tinggi Badan (cm)',
    description: 'Data periodik tinggi badan siswa.',
    category: 'fisik_bantuan',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'berat_badan',
    label: 'Berat Badan (kg)',
    description: 'Data periodik berat badan siswa.',
    category: 'fisik_bantuan',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'anak_ke',
    label: 'Anak Ke-',
    description: 'Urutan anak dalam keluarga.',
    category: 'fisik_bantuan',
  },
  {
    key: 'kebutuhan_khusus',
    label: 'Kebutuhan Khusus',
    description: 'Keterangan kebutuhan khusus dari Dapodik.',
    category: 'fisik_bantuan',
  },
  {
    key: 'penerima_kps',
    label: 'Penerima KPS/PKH',
    description: 'Status penerima KPS/PKH.',
    category: 'fisik_bantuan',
  },
  {
    key: 'penerima_kip',
    label: 'Penerima KIP',
    description: 'Status penerima Kartu Indonesia Pintar.',
    category: 'fisik_bantuan',
  },
  {
    key: 'no_kip',
    label: 'Nomor KIP',
    description: 'Nomor Kartu Indonesia Pintar.',
    category: 'fisik_bantuan',
  },

  // 4. Data Ayah & Ibu Kandung
  {
    key: 'nama_ayah',
    label: 'Nama Ayah Kandung',
    description: 'Nama lengkap ayah kandung siswa.',
    category: 'ortu',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'nama_ibu',
    label: 'Nama Ibu Kandung',
    description: 'Nama lengkap ibu kandung siswa.',
    category: 'ortu',
    isSsot: true,
    badge: 'SSOT Wajib',
    badgeVariant: 'ssot',
  },
  {
    key: 'pekerjaan_ayah',
    label: 'Pekerjaan Ayah',
    description: 'Pekerjaan utama ayah.',
    category: 'ortu',
  },
  {
    key: 'pekerjaan_ibu',
    label: 'Pekerjaan Ibu',
    description: 'Pekerjaan utama ibu.',
    category: 'ortu',
  },
  {
    key: 'pendidikan_ayah',
    label: 'Pendidikan Ayah',
    description: 'Jenjang pendidikan terakhir ayah.',
    category: 'ortu',
  },
  {
    key: 'pendidikan_ibu',
    label: 'Pendidikan Ibu',
    description: 'Jenjang pendidikan terakhir ibu.',
    category: 'ortu',
  },
  {
    key: 'penghasilan_ayah',
    label: 'Penghasilan Ayah',
    description: 'Rentang penghasilan bulanan ayah.',
    category: 'ortu',
  },
  {
    key: 'penghasilan_ibu',
    label: 'Penghasilan Ibu',
    description: 'Rentang penghasilan bulanan ibu.',
    category: 'ortu',
  },
  {
    key: 'no_hp_ortu',
    label: 'No. HP Orang Tua',
    description: 'Nomor telepon kontak orang tua.',
    category: 'ortu',
  },

  // 5. Data Wali
  {
    key: 'nama_wali',
    label: 'Nama Wali',
    description: 'Nama wali siswa (jika tinggal bersama wali).',
    category: 'wali',
  },
  {
    key: 'pekerjaan_wali',
    label: 'Pekerjaan Wali',
    description: 'Pekerjaan utama wali siswa.',
    category: 'wali',
  },
  {
    key: 'penghasilan_wali',
    label: 'Penghasilan Wali',
    description: 'Rentang penghasilan wali siswa.',
    category: 'wali',
  },

  // 6. Registrasi & Sekolah Asal
  {
    key: 'sekolah_asal',
    label: 'Sekolah Asal (SMP/MTs)',
    description: 'Nama sekolah jenjang sebelumnya.',
    category: 'registrasi',
  },
  {
    key: 'tanggal_masuk',
    label: 'Tanggal Masuk Sekolah',
    description: 'Tanggal resmi diterima di sekolah.',
    category: 'registrasi',
  },
  {
    key: 'jenis_pendaftaran',
    label: 'Jenis Pendaftaran',
    description: 'Siswa Baru (BARU) atau Pindahan (PINDAHAN).',
    category: 'registrasi',
  },

  // 7. Rombel & Kelas
  {
    key: 'kelas_id',
    label: 'Rombel & Kelas (Pindahkan Kelas)',
    description: 'Memindahkan kelas aktif siswa di Absenta mengikuti rombongan belajar Dapodik.',
    category: 'rombel',
    badge: 'Berdampak pada Rombel',
    badgeVariant: 'danger',
  },
];

const ALL_NON_ROMBEL_KEYS = AVAILABLE_FIELDS.filter((f) => f.key !== 'kelas_id').map((f) => f.key);
const ALL_KEYS = AVAILABLE_FIELDS.map((f) => f.key);
const SSOT_10_KEYS = AVAILABLE_FIELDS.filter((f) => f.isSsot).map((f) => f.key);
const BIRTH_ONLY_KEYS = ['tempat_lahir', 'tanggal_lahir'];

const buildSelectionMap = (keys: string[]): Record<string, boolean> => {
  const keySet = new Set(keys);
  const map: Record<string, boolean> = {};
  for (const f of AVAILABLE_FIELDS) {
    map[f.key] = keySet.has(f.key);
  }
  return map;
};

const isExactSelection = (map: Record<string, boolean>, expectedKeys: string[]): boolean => {
  const expectedSet = new Set(expectedKeys);
  let activeCount = 0;
  for (const f of AVAILABLE_FIELDS) {
    const checked = Boolean(map[f.key]);
    if (checked) activeCount++;
    if (checked !== expectedSet.has(f.key)) return false;
  }
  return activeCount === expectedSet.size;
};

export const DapodikFieldSyncModal: React.FC<DapodikFieldSyncModalProps> = ({
  isOpen,
  onClose,
  targetStudents,
  onConfirm,
  isLoading = false,
  progress = null,
}) => {
  // Default aman & SSOT: langsung centang 10 Butir Wajib Sampul Rapor & Buku Induk (tanpa kelas_id)
  const [selectedFields, setSelectedFields] = useState<Record<string, boolean>>(() =>
    buildSelectionMap(SSOT_10_KEYS)
  );

  const [expandedGroups, setExpandedGroups] = useState<Record<FieldCategory, boolean>>(() => {
    const init: Record<FieldCategory, boolean> = {
      identitas: true,
      kontak_alamat: true,
      fisik_bantuan: true,
      ortu: true,
      wali: false,
      registrasi: false,
      rombel: false,
    };
    for (const g of CATEGORY_GROUPS) {
      init[g.id] = g.defaultExpanded;
    }
    return init;
  });

  const activeFieldKeys = useMemo(
    () => AVAILABLE_FIELDS.filter((f) => Boolean(selectedFields[f.key])).map((f) => f.key),
    [selectedFields]
  );

  const activeFieldLabels = useMemo(
    () => AVAILABLE_FIELDS.filter((f) => Boolean(selectedFields[f.key])).map((f) => f.label),
    [selectedFields]
  );

  if (!isOpen) return null;

  const toggleField = (key: string) => {
    setSelectedFields((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleGroupExpand = (catId: FieldCategory) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const toggleGroupAll = (catId: FieldCategory, e: React.MouseEvent) => {
    e.stopPropagation();
    const groupFields = AVAILABLE_FIELDS.filter((f) => f.category === catId);
    const allChecked = groupFields.every((f) => Boolean(selectedFields[f.key]));
    setSelectedFields((prev) => {
      const next = { ...prev };
      for (const f of groupFields) {
        next[f.key] = !allChecked;
      }
      return next;
    });
  };

  // Preset Handlers (akurat sesuai seluruh daftar kolom)
  const applyPresetSsot10 = () => setSelectedFields(buildSelectionMap(SSOT_10_KEYS));
  const applyPresetBiodataLengkap = () => setSelectedFields(buildSelectionMap(ALL_NON_ROMBEL_KEYS));
  const applyPresetSemuaTermasukKelas = () => setSelectedFields(buildSelectionMap(ALL_KEYS));
  const applyPresetHanyaLahir = () => setSelectedFields(buildSelectionMap(BIRTH_ONLY_KEYS));
  const applyPresetKosongkan = () => setSelectedFields(buildSelectionMap([]));

  const isSsot10 = isExactSelection(selectedFields, SSOT_10_KEYS);
  const isBiodataLengkap = isExactSelection(selectedFields, ALL_NON_ROMBEL_KEYS);
  const isAllIncluded = isExactSelection(selectedFields, ALL_KEYS);
  const isBirthOnly = isExactSelection(selectedFields, BIRTH_ONLY_KEYS);
  const isCustomMode = !isSsot10 && !isBiodataLengkap && !isAllIncluded && !isBirthOnly;

  const handleSubmit = (e?: React.MouseEvent | React.FormEvent) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (activeFieldKeys.length === 0) {
      toast.warning('Pilih setidaknya 1 kolom data untuk diperbarui.');
      return;
    }
    onConfirm(activeFieldKeys);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-snug">
                Pilih Kolom Data yang Ingin Diperbarui
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tarik data terkelompok dari Dapodik ke Absenta untuk{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">{targetStudents.length} siswa</strong>.
                <span className="hidden sm:inline"> Kolom kosong di Dapodik tidak akan menimpa data Absenta.</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        {progress ? (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex flex-col items-center text-center space-y-2">
              <div
                className={cn(
                  'w-12 h-12 rounded-2xl flex items-center justify-center border shadow-xs',
                  progress.status === 'DONE'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                    : progress.status === 'ERROR'
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                    : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
                )}
              >
                {progress.status === 'DONE' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : progress.status === 'ERROR' ? (
                  <AlertTriangle className="w-6 h-6" />
                ) : (
                  <RefreshCw className="w-6 h-6 animate-spin" />
                )}
              </div>
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                {progress.status === 'DONE'
                  ? 'Pembaruan Data Dapodik Selesai!'
                  : progress.status === 'ERROR'
                  ? 'Sinkronisasi Terhenti Sebagian'
                  : 'Sedang Memperbarui Data Siswa...'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                {progress.status === 'DONE'
                  ? `Seluruh ${progress.total} siswa telah diproses (${activeFieldKeys.length} kolom terpilih).`
                  : progress.status === 'ERROR'
                  ? progress.errorMessage || 'Terjadi kendala pada sebagian batch sinkronisasi.'
                  : `Memproses batch ${progress.currentBatch} dari ${progress.totalBatches}. Mohon jangan tutup halaman ini.`}
              </p>
            </div>

            {/* Progress Bar Real-Time */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                  {progress.processed} / {progress.total} Siswa
                </span>
                <span className="text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
                  {progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0}%
                </span>
              </div>
              <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden border border-slate-200/70 dark:border-slate-700">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-300 ease-out',
                    progress.status === 'DONE'
                      ? 'bg-emerald-500'
                      : progress.status === 'ERROR'
                      ? 'bg-rose-500'
                      : 'bg-indigo-600'
                  )}
                  style={{
                    width: `${progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0}%`,
                  }}
                />
              </div>
            </div>

            {/* 3 KPI Counters */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/50 text-center">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 block">Berhasil</span>
                <span className="text-lg font-black text-emerald-800 dark:text-emerald-200 tabular-nums">
                  {progress.successCount}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-800/50 text-center">
                <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 block">Gagal</span>
                <span className="text-lg font-black text-rose-800 dark:text-rose-200 tabular-nums">
                  {progress.failedCount}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 text-center">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">Sisa</span>
                <span className="text-lg font-black text-slate-800 dark:text-slate-100 tabular-nums">
                  {Math.max(0, progress.total - progress.processed)}
                </span>
              </div>
            </div>
          </div>
        ) : (
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Quick Preset Buttons */}
          <div className="space-y-2 p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isAllIncluded}
                  ref={(el) => {
                    if (el) el.indeterminate = activeFieldKeys.length > 0 && !isAllIncluded;
                  }}
                  onChange={() => {
                    if (isAllIncluded) {
                      applyPresetKosongkan();
                    } else {
                      applyPresetSemuaTermasukKelas();
                    }
                  }}
                  className="rounded w-4 h-4 text-indigo-600 focus:ring-indigo-500 border-slate-300 cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Centang Semua Kolom ({AVAILABLE_FIELDS.length})
                </span>
              </label>
              <span className="text-xs text-indigo-600 dark:text-indigo-400 font-bold">
                {activeFieldKeys.length} dari {AVAILABLE_FIELDS.length} kolom aktif
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={applyPresetSsot10}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer',
                  isSsot10
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs ring-2 ring-emerald-600/20'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                )}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>10 Butir Wajib SSOT (Rapor &amp; Walas)</span>
              </button>

              <button
                type="button"
                onClick={applyPresetBiodataLengkap}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer',
                  isBiodataLengkap
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs ring-2 ring-indigo-600/20'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                )}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Semua Biodata ({ALL_NON_ROMBEL_KEYS.length} Kolom, Tanpa Kelas)</span>
              </button>

              <button
                type="button"
                onClick={applyPresetHanyaLahir}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer',
                  isBirthOnly
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs ring-2 ring-indigo-600/20'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Hanya Tempat &amp; Tgl Lahir</span>
              </button>

              <button
                type="button"
                onClick={applyPresetSemuaTermasukKelas}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer',
                  isAllIncluded
                    ? 'bg-rose-600 text-white border-rose-600 shadow-2xs ring-2 ring-rose-600/20'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                )}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Semua + Rombel ({ALL_KEYS.length})</span>
              </button>

              <button
                type="button"
                onClick={applyPresetKosongkan}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer',
                  isCustomMode
                    ? 'bg-amber-600 text-white border-amber-600 shadow-2xs ring-2 ring-amber-600/20'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                )}
                title="Kosongkan pilihan lalu centang bebas kolom yang Anda butuhkan"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Kosongkan / Kustom</span>
              </button>
            </div>
          </div>

          {/* Grouped Collapsible Checkbox Sections */}
          <div className="space-y-2.5">
            {CATEGORY_GROUPS.map((group) => {
              const fields = AVAILABLE_FIELDS.filter((f) => f.category === group.id);
              if (fields.length === 0) return null;

              const checkedCount = fields.filter((f) => Boolean(selectedFields[f.key])).length;
              const allChecked = checkedCount === fields.length;
              const someChecked = checkedCount > 0 && !allChecked;
              const isExpanded = expandedGroups[group.id];
              const GroupIcon = group.icon;

              return (
                <div
                  key={group.id}
                  className={cn(
                    'rounded-xl border overflow-hidden transition-colors',
                    group.danger
                      ? 'border-rose-200/80 dark:border-rose-900/60 bg-rose-50/20 dark:bg-rose-950/10'
                      : checkedCount > 0
                        ? 'border-indigo-200/80 dark:border-indigo-900/60 bg-white dark:bg-slate-900'
                        : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900'
                  )}
                >
                  {/* Group Header with Master Checkbox & Expand Toggle */}
                  <div
                    onClick={() => toggleGroupExpand(group.id)}
                    className={cn(
                      'px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors',
                      group.danger
                        ? 'bg-rose-50/60 dark:bg-rose-950/30 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                        : 'bg-slate-50/80 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = someChecked;
                        }}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          e.stopPropagation();
                          toggleGroupAll(group.id, e as unknown as React.MouseEvent);
                        }}
                        aria-label={`Pilih semua kolom di kelompok ${group.title}`}
                        title={allChecked ? `Batal pilih semua ${group.title}` : `Pilih semua ${group.title}`}
                        className={cn(
                          'rounded w-4 h-4 cursor-pointer shrink-0',
                          group.danger
                            ? 'text-rose-600 focus:ring-rose-500 border-rose-300'
                            : 'text-indigo-600 focus:ring-indigo-500 border-slate-300'
                        )}
                      />
                      <div
                        className={cn(
                          'p-1.5 rounded-lg shrink-0',
                          group.danger
                            ? 'bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400'
                            : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                        )}
                      >
                        <GroupIcon className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'font-bold text-xs truncate',
                              group.danger ? 'text-rose-800 dark:text-rose-300' : 'text-slate-800 dark:text-slate-100'
                            )}
                          >
                            {group.title}
                          </span>
                          <span
                            className={cn(
                              'text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0',
                              checkedCount === 0
                                ? 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                : group.danger
                                  ? 'bg-rose-100 dark:bg-rose-900/70 text-rose-700 dark:text-rose-300'
                                  : 'bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300'
                            )}
                          >
                            {checkedCount}/{fields.length}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {group.subtitle}
                        </p>
                      </div>
                    </div>

                    {/* Master Group Select-All Button & Expand Chevron */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => toggleGroupAll(group.id, e)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer',
                          allChecked
                            ? group.danger
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-indigo-600 text-white border-indigo-600'
                            : someChecked
                              ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                        )}
                      >
                        {allChecked ? 'Batal Semua' : 'Pilih Semua'}
                      </button>
                      <span className="text-slate-400">
                        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </span>
                    </div>
                  </div>

                  {/* Group Fields Grid */}
                  {isExpanded && (
                    <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800/80">
                      {fields.map((field) => {
                        const isChecked = Boolean(selectedFields[field.key]);
                        const isDanger = field.key === 'kelas_id';

                        return (
                          <div
                            key={field.key}
                            onClick={() => toggleField(field.key)}
                            className={cn(
                              'p-2.5 rounded-lg border transition-all cursor-pointer flex items-start gap-2.5 select-none',
                              isDanger && 'sm:col-span-2',
                              isChecked
                                ? isDanger
                                  ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/50 dark:bg-rose-950/25 ring-1 ring-rose-500/20'
                                  : 'border-indigo-300 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-indigo-950/20 ring-1 ring-indigo-500/20'
                                : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {}}
                              className={cn(
                                'mt-0.5 rounded w-4 h-4 cursor-pointer shrink-0',
                                isDanger
                                  ? 'text-rose-600 focus:ring-rose-500'
                                  : 'text-indigo-600 focus:ring-indigo-500'
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap font-bold text-xs text-slate-900 dark:text-slate-100">
                                <span>{field.label}</span>
                                {field.badge && (
                                  <span
                                    className={cn(
                                      'text-[9px] font-bold px-1.5 py-0.2 rounded border',
                                      field.badgeVariant === 'danger'
                                        ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200/60'
                                        : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/60'
                                    )}
                                  >
                                    {field.badge}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {field.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pratinjau Singkat Target Siswa */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 text-xs">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 font-semibold mb-1">
              <span>Siswa yang akan diperbarui:</span>
              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                {targetStudents.length} Siswa
              </span>
            </div>
            <div className="flex flex-wrap gap-1 text-[11px] text-slate-500">
              {targetStudents.slice(0, 4).map((s) => (
                <span
                  key={s.id}
                  className="bg-white dark:bg-slate-700 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600"
                >
                  {s.nama}
                </span>
              ))}
              {targetStudents.length > 4 && (
                <span className="text-slate-400 self-center">
                  +{targetStudents.length - 4} siswa lainnya
                </span>
              )}
            </div>
          </div>
        </div>
        )}

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
            <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="truncate">
              {progress ? (
                progress.status === 'RUNNING' ? (
                  <span>Sinkronisasi per batch 50 siswa sedang berjalan...</span>
                ) : (
                  <span>
                    Selesai: <strong>{progress.successCount} berhasil</strong>
                    {progress.failedCount > 0 ? `, ${progress.failedCount} gagal` : ''}.
                  </span>
                )
              ) : activeFieldKeys.length === 0 ? (
                <span className="text-rose-500 font-bold">Pilih minimal 1 kolom data</span>
              ) : (
                <span>
                  <strong>{activeFieldKeys.length} kolom</strong> terpilih:{' '}
                  {activeFieldLabels.slice(0, 3).join(', ')}
                  {activeFieldLabels.length > 3 ? ` +${activeFieldLabels.length - 3} lainnya` : ''}
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            {progress ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={onClose}
                disabled={progress.status === 'RUNNING'}
                className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                <span>{progress.status === 'RUNNING' ? 'Memproses...' : 'Selesai & Tutup'}</span>
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isLoading}>
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleSubmit}
                  disabled={isLoading || activeFieldKeys.length === 0}
                  className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  <RefreshCw className={cn('w-3.5 h-3.5', isLoading && 'animate-spin')} />
                  <span>{isLoading ? 'Memperbarui...' : `Perbarui ${targetStudents.length} Siswa`}</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
