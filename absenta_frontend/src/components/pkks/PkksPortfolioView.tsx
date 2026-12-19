import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  MessageSquareHeart,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { useJenjang } from '@/hooks/useJenjang';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import {
  pkksApi,
  type PkksBerakhlakItem,
  type PkksBuktiDukungItem,
  type PkksBuktiVerifikasiStatus,
  type PkksKompetensiItem,
  type PkksSiklusStatus,
  type PkksTahapStatus,
  type PkksTargetPerilakuItem,
} from '@/api/pkks.api';
import {
  getPkksJenjangTerminology,
  PKKS_BUKTI_KATEGORI_LABELS,
  PKKS_D3_INDICATORS,
  PKKS_DOKUMEN_AKUNTABILITAS_META,
  type PkksBuktiKategoriCode,
  type PkksSubIndikatorCode,
} from '@/constants/pkksD3Indicators';
import { PkksPortfolioPrintModal } from './PkksPortfolioPrintModal';
import { PkksVisitasiShareModal } from './PkksVisitasiShareModal';
import { Modal, Loader } from '@/components/ui';

// Lazy-load seluruh Universal Role-Ready View sumber SSOT (Zero Network Leak pada Initial Load)
const KospBuilderView = lazy(() =>
  import('@/components/kurikulum/kosp/KospBuilderView').then((m) => ({ default: m.KospBuilderView }))
);
const GuruMonitoringView = lazy(() =>
  import('@/components/attendance/monitoring/GuruMonitoringView').then((m) => ({
    default: m.GuruMonitoringView,
  }))
);
const SupervisiAkademikView = lazy(() =>
  import('@/components/kurikulum/supervisi/SupervisiAkademikView').then((m) => ({
    default: m.SupervisiAkademikView,
  }))
);
const PerangkatAjarView = lazy(() =>
  import('@/components/kurikulum/perangkat-ajar/PerangkatAjarView').then((m) => ({
    default: m.PerangkatAjarView,
  }))
);
const RapatManagementView = lazy(() =>
  import('@/components/management/rapat/RapatManagementView').then((m) => ({
    default: m.RapatManagementView,
  }))
);
const PpidManagementView = lazy(() =>
  import('@/components/ppid/PpidManagementView').then((m) => ({ default: m.PpidManagementView }))
);
const SuratKeluarView = lazy(() =>
  import('@/components/correspondence/surat-keluar/SuratKeluarView').then((m) => ({
    default: m.SuratKeluarView,
  }))
);
const KotakSaranView = lazy(() =>
  import('@/components/saran/KotakSaranView').then((m) => ({ default: m.KotakSaranView }))
);
const PerencanaanSekolahView = lazy(() =>
  import('@/components/perencanaan/PerencanaanSekolahView').then((m) => ({
    default: m.PerencanaanSekolahView,
  }))
);

type PkksSourceModalKey =
  | 'kosp'
  | 'perencanaan'
  | 'kehadiran'
  | 'supervisi'
  | 'perangkat'
  | 'rapat'
  | 'ppid'
  | 'persuratan'
  | 'saran';

const SOURCE_MODAL_TITLES: Record<PkksSourceModalKey, string> = {
  kosp: 'KOSP Satuan Pendidikan (KOSP Builder)',
  perencanaan: 'Perencanaan Sekolah (RKJM • RKT • RKAS)',
  kehadiran: 'Monitoring Kehadiran & Mengajar Guru',
  supervisi: 'Supervisi Akademik Guru',
  perangkat: 'Perangkat Ajar Kurikulum',
  rapat: 'Rapat & Komunitas Belajar Sekolah',
  ppid: 'PPID — Daftar Informasi Publik Sekolah',
  persuratan: 'Persuratan — Arsip Surat Keluar Sekolah',
  saran: 'Kotak Saran Digital & Refleksi Warga',
};

export interface UniversalPkksPortfolioViewProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  isModal?: boolean;
  hideLayout?: boolean;
  readOnly?: boolean;
  onClose?: () => void;
}

type PkksTab = 'ringkasan' | 'perencanaan' | 'siklus' | 'bukti' | 'penilaian';

const STATUS_SIKLUS_OPTIONS: Array<{ id: PkksSiklusStatus; label: string }> = [
  { id: 'PERENCANAAN', label: '1. Perencanaan' },
  { id: 'BASELINE', label: '2. Persiapan' },
  { id: 'MIDLINE', label: '3. Pelaksanaan' },
  { id: 'ENDLINE', label: '4. Refleksi' },
  { id: 'PENILAIAN_SELESAI', label: '5. Penilaian' },
];

const STATUS_SIKLUS_BADGE_LABEL: Record<PkksSiklusStatus, string> = {
  PERENCANAAN: 'PERENCANAAN',
  BASELINE: 'PERSIAPAN',
  MIDLINE: 'PELAKSANAAN',
  ENDLINE: 'REFLEKSI',
  PENILAIAN_SELESAI: 'PENILAIAN',
};

const TAHAP_STATUS_SELECT_CLASS: Record<PkksTahapStatus, string> = {
  BELUM: 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300',
  PROSES: 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300',
  SELESAI: 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
};

const VERIF_BADGE: Record<PkksBuktiVerifikasiStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  SIAP: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  TERVERIFIKASI_PENGAWAS: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  PERLU_REVISI: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

const resolveBuktiSourceModal = (b: PkksBuktiDukungItem): PkksSourceModalKey | null => {
  switch (b.sumber_modul) {
    case 'KOSP_BUILDER':
      return 'kosp';
    case 'PERENCANAAN_SEKOLAH':
      return 'perencanaan';
    case 'REKAP_KEHADIRAN':
      return 'kehadiran';
    case 'SUPERVISI_GURU':
      return 'supervisi';
    case 'RAPAT_SOSIALISASI':
      return 'rapat';
    case 'KOTAK_SARAN':
      return 'saran';
    case 'PPID':
      return 'ppid';
    default:
      return null;
  }
};

function toInputDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export const PkksPortfolioView: React.FC<UniversalPkksPortfolioViewProps> = React.memo(
  ({
    tahunPelajaranId,
    semesterId,
    isModal = false,
    hideLayout = false,
    readOnly = false,
    onClose,
  }) => {
    const queryClient = useQueryClient();
    const { jenjang } = useJenjang();
    const term = useMemo(() => getPkksJenjangTerminology(jenjang), [jenjang]);
    const [activeSourceModal, setActiveSourceModal] = useState<PkksSourceModalKey | null>(null);
    const [kospAutoOpenPrint, setKospAutoOpenPrint] = useState(false);
    const internalAcademic = useAcademicFilter({
      enableTp: true,
      enableSemester: true,
    });

    const effectiveTpId = tahunPelajaranId || internalAcademic.values.tahunPelajaranId || undefined;
    const effectiveSemId = semesterId || internalAcademic.values.semesterId || undefined;

    const [activeTab, setActiveTab] = useState<PkksTab>('ringkasan');
    const [printOpen, setPrintOpen] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [syncingAuto, setSyncingAuto] = useState(false);
    const [spawningFase, setSpawningFase] = useState<'MIDLINE' | 'ENDLINE' | null>(null);

    const { data: workspace, isLoading, refetch } = useQuery({
      queryKey: ['pkks-workspace', effectiveTpId, effectiveSemId],
      queryFn: () =>
        pkksApi.getWorkspace({
          tahunPelajaranId: effectiveTpId,
          semesterId: effectiveSemId,
        }),
    });

    const siklus = workspace?.siklus;
    const radar = workspace?.live_radar;
    const kotakOptions = workspace?.kotak_saran_options || [];
    const canEdit = Boolean(workspace?.can_manage) && !readOnly;

    // Draft form state synced from server
    const [judulPeriode, setJudulPeriode] = useState('');
    const [statusSiklus, setStatusSiklus] = useState<PkksSiklusStatus>('PERENCANAAN');
    const [subIndikatorD3, setSubIndikatorD3] = useState<PkksSubIndikatorCode>('D3_1');
    const [targetPerilaku, setTargetPerilaku] = useState<PkksTargetPerilakuItem[]>([]);
    const [kompetensi, setKompetensi] = useState<PkksKompetensiItem[]>([]);
    const [berakhlak, setBerakhlak] = useState<PkksBerakhlakItem[]>([]);

    const [baselineTgl, setBaselineTgl] = useState('');
    const [baselineFokus, setBaselineFokus] = useState('');
    const [baselineObs, setBaselineObs] = useState('');
    const [baselineStatus, setBaselineStatus] = useState<PkksTahapStatus>('BELUM');

    const [midlineTgl, setMidlineTgl] = useState('');
    const [midlineRtl, setMidlineRtl] = useState('');
    const [midlineCat, setMidlineCat] = useState('');
    const [midlineKotakId, setMidlineKotakId] = useState('');
    const [midlineStatus, setMidlineStatus] = useState<PkksTahapStatus>('BELUM');

    const [endlineTgl, setEndlineTgl] = useState('');
    const [endlineCap, setEndlineCap] = useState('');
    const [endlineTan, setEndlineTan] = useState('');
    const [endlineLan, setEndlineLan] = useState('');
    const [endlineKotakId, setEndlineKotakId] = useState('');
    const [endlineStatus, setEndlineStatus] = useState<PkksTahapStatus>('BELUM');

    const [kepsekNama, setKepsekNama] = useState('');
    const [kepsekNip, setKepsekNip] = useState('');
    const [pengawasNama, setPengawasNama] = useState('');
    const [pengawasNip, setPengawasNip] = useState('');
    const [pengawasJabatan, setPengawasJabatan] = useState('');
    const [penilaiNama, setPenilaiNama] = useState('');
    const [penilaiNip, setPenilaiNip] = useState('');
    const [penilaiJabatan, setPenilaiJabatan] = useState('');
    const [ratingPraktik, setRatingPraktik] = useState('');
    const [ratingPerilaku, setRatingPerilaku] = useState('');
    const [predikatKinerja, setPredikatKinerja] = useState('');
    const [catatanTim, setCatatanTim] = useState('');

    // Form tambah kompetensi
    const [newKompJudul, setNewKompJudul] = useState('');
    const [newKompJp, setNewKompJp] = useState(4);

    // Form tambah bukti dukung
    const [buktiFilterKat, setBuktiFilterKat] = useState<PkksBuktiKategoriCode | 'ALL'>('ALL');
    const [showBuktiForm, setShowBuktiForm] = useState(false);
    const [buktiInputMode, setBuktiInputMode] = useState<'manual' | 'ppid'>('manual');
    const [newBuktiKat, setNewBuktiKat] = useState<PkksBuktiKategoriCode>('KOSP');
    const [newBuktiJudul, setNewBuktiJudul] = useState('');
    const [newBuktiDesk, setNewBuktiDesk] = useState('');
    const [newBuktiFileUrl, setNewBuktiFileUrl] = useState('');
    const [newBuktiLink, setNewBuktiLink] = useState('');
    const [uploadingBukti, setUploadingBukti] = useState(false);
    const [addingBukti, setAddingBukti] = useState(false);
    const [ppidPickId, setPpidPickId] = useState('');

    useEffect(() => {
      if (!siklus) return;
      setJudulPeriode(siklus.judul_periode || '');
      setStatusSiklus(siklus.status_siklus || 'PERENCANAAN');
      setSubIndikatorD3(siklus.sub_indikator_d3 || 'D3_1');
      setTargetPerilaku(Array.isArray(siklus.target_perilaku) ? siklus.target_perilaku : []);
      setKompetensi(Array.isArray(siklus.rencana_kompetensi) ? siklus.rencana_kompetensi : []);
      setBerakhlak(Array.isArray(siklus.perilaku_berakhlak) ? siklus.perilaku_berakhlak : []);

      setBaselineTgl(toInputDate(siklus.baseline_tanggal));
      setBaselineFokus(siklus.baseline_fokus_diskusi || '');
      setBaselineObs(siklus.baseline_catatan_observasi || '');
      setBaselineStatus(siklus.baseline_status || 'BELUM');

      setMidlineTgl(toInputDate(siklus.midline_tanggal));
      setMidlineRtl(siklus.midline_rencana_tindak_lanjut || '');
      setMidlineCat(siklus.midline_pelaksanaan_catatan || '');
      setMidlineKotakId(siklus.midline_kotak_saran_id || '');
      setMidlineStatus(siklus.midline_status || 'BELUM');

      setEndlineTgl(toInputDate(siklus.endline_tanggal));
      setEndlineCap(siklus.endline_refleksi_capaian || '');
      setEndlineTan(siklus.endline_tantangan || '');
      setEndlineLan(siklus.endline_rencana_berkelanjutan || '');
      setEndlineKotakId(siklus.endline_kotak_saran_id || '');
      setEndlineStatus(siklus.endline_status || 'BELUM');

      setKepsekNama(siklus.kepsek_nama || '');
      setKepsekNip(siklus.kepsek_nip || '');
      setPengawasNama(siklus.pengawas_nama || '');
      setPengawasNip(siklus.pengawas_nip || '');
      setPengawasJabatan(siklus.pengawas_jabatan || '');
      setPenilaiNama(siklus.pejabat_penilai_nama || '');
      setPenilaiNip(siklus.pejabat_penilai_nip || '');
      setPenilaiJabatan(siklus.pejabat_penilai_jabatan || '');
      setRatingPraktik(siklus.rating_praktik_kinerja || '');
      setRatingPerilaku(siklus.rating_perilaku_kerja || '');
      setPredikatKinerja(siklus.predikat_kinerja || '');
      setCatatanTim(siklus.catatan_tim_kinerja || '');
    }, [siklus]);

    const selectedD3 = useMemo(
      () => PKKS_D3_INDICATORS.find((d) => d.kode === subIndikatorD3) || PKKS_D3_INDICATORS[0],
      [subIndikatorD3]
    );

    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: ['pkks-workspace'] });
    };

    const handleChangeD3 = (code: PkksSubIndikatorCode) => {
      setSubIndikatorD3(code);
      const found = PKKS_D3_INDICATORS.find((d) => d.kode === code);
      if (found) {
        setTargetPerilaku(
          found.fokus_perilaku?.map((teks, idx) => ({
            id: `tp_${idx + 1}`,
            teks,
            target_terpenuhi: false,
          })) || []
        );
      }
    };

    const handleSaveSiklus = async (customPatch?: Record<string, unknown>, msg = 'Perubahan PKKS disimpan!') => {
      if (!siklus || !canEdit) return;
      setSaving(true);
      try {
        await pkksApi.updateSiklus(
          siklus.id,
          customPatch || {
            judul_periode: judulPeriode,
            status_siklus: statusSiklus,
            sub_indikator_d3: subIndikatorD3,
            target_perilaku: targetPerilaku,
            rencana_kompetensi: kompetensi,
            perilaku_berakhlak: berakhlak,
            baseline_tanggal: baselineTgl || null,
            baseline_fokus_diskusi: baselineFokus,
            baseline_catatan_observasi: baselineObs,
            baseline_status: baselineStatus,
            midline_tanggal: midlineTgl || null,
            midline_rencana_tindak_lanjut: midlineRtl,
            midline_pelaksanaan_catatan: midlineCat,
            midline_kotak_saran_id: midlineKotakId || null,
            midline_status: midlineStatus,
            endline_tanggal: endlineTgl || null,
            endline_refleksi_capaian: endlineCap,
            endline_tantangan: endlineTan,
            endline_rencana_berkelanjutan: endlineLan,
            endline_kotak_saran_id: endlineKotakId || null,
            endline_status: endlineStatus,
            kepsek_nama: kepsekNama,
            kepsek_nip: kepsekNip,
            pengawas_nama: pengawasNama,
            pengawas_nip: pengawasNip,
            pengawas_jabatan: pengawasJabatan,
            pejabat_penilai_nama: penilaiNama,
            pejabat_penilai_nip: penilaiNip,
            pejabat_penilai_jabatan: penilaiJabatan,
            rating_praktik_kinerja: ratingPraktik,
            rating_perilaku_kerja: ratingPerilaku,
            predikat_kinerja: predikatKinerja,
            catatan_tim_kinerja: catatanTim,
          }
        );
        toast.success(msg);
        invalidate();
      } catch {
        toast.error('Gagal menyimpan perubahan PKKS.');
      } finally {
        setSaving(false);
      }
    };

    const handleSyncAuto = async () => {
      if (!siklus || !canEdit) return;
      setSyncingAuto(true);
      try {
        await pkksApi.syncAutoBukti(siklus.id);
        toast.success('Bukti dukung otomatis berhasil disinkronkan dari data Absenta!');
        invalidate();
      } catch {
        toast.error('Gagal menyinkronkan bukti otomatis.');
      } finally {
        setSyncingAuto(false);
      }
    };

    const handleSpawnSurvey = async (fase: 'MIDLINE' | 'ENDLINE') => {
      if (!siklus || !canEdit) return;
      setSpawningFase(fase);
      try {
        const res = await pkksApi.spawnAndLinkSurvey(siklus.id, fase);
        if (fase === 'MIDLINE') setMidlineKotakId(res.kotak.id);
        else setEndlineKotakId(res.kotak.id);
        toast.success(`Survei refleksi ${fase} "${res.kotak.nama}" dibuat & ditautkan!`);
        invalidate();
      } catch {
        toast.error(`Gagal membuat survei refleksi ${fase}.`);
      } finally {
        setSpawningFase(null);
      }
    };

    const handleUploadBuktiFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (!f) return;
      setUploadingBukti(true);
      try {
        const up = await pkksApi.uploadFile(f);
        setNewBuktiFileUrl(up.url);
        if (!newBuktiJudul.trim()) {
          setNewBuktiJudul(f.name.replace(/\.[^.]+$/, ''));
        }
        toast.success('Berkas bukti dukung berhasil diunggah.');
      } catch {
        toast.error('Gagal mengunggah berkas (PDF/JPG/PNG/WEBP).');
      } finally {
        setUploadingBukti(false);
      }
    };

    const handleAddBukti = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!siklus || !canEdit || !newBuktiJudul.trim()) {
        toast.error('Judul bukti dukung wajib diisi.');
        return;
      }
      setAddingBukti(true);
      try {
        await pkksApi.createBukti(siklus.id, {
          kategori: newBuktiKat,
          judul: newBuktiJudul.trim(),
          deskripsi: newBuktiDesk.trim() || null,
          file_url: newBuktiFileUrl || null,
          tautan_eksternal: newBuktiLink.trim() || null,
          sumber_modul: 'MANUAL',
          status_verifikasi: 'SIAP',
        });
        setNewBuktiJudul('');
        setNewBuktiDesk('');
        setNewBuktiFileUrl('');
        setNewBuktiLink('');
        toast.success('Bukti dukung ditambahkan.');
        invalidate();
      } catch {
        toast.error('Gagal menambah bukti dukung.');
      } finally {
        setAddingBukti(false);
      }
    };

    const handleAttachFromPpid = async () => {
      if (!siklus || !canEdit || !ppidPickId || !radar) return;
      const doc = radar.ppid_persuratan.dokumen.find((d) => d.id === ppidPickId);
      if (!doc) return;
      setAddingBukti(true);
      try {
        await pkksApi.createBukti(siklus.id, {
          kategori: newBuktiKat,
          judul: `${doc.judul} (${doc.nomor_dokumen})`,
          deskripsi: `Ditautkan langsung dari Katalog DIP PPID — Bidang ${doc.kategori_bidang} (${doc.klasifikasi}, ${doc.tahun}).`,
          file_url: doc.file_url || null,
          sumber_modul: 'PPID_DIP',
          referensi_data: { ppid_id: doc.id, nomor_dokumen: doc.nomor_dokumen },
          status_verifikasi: 'SIAP',
        });
        setPpidPickId('');
        toast.success('Dokumen PPID berhasil ditautkan ke Portofolio PKKS!');
        invalidate();
      } catch {
        toast.error('Gagal menautkan dokumen PPID.');
      } finally {
        setAddingBukti(false);
      }
    };

    const handleToggleBuktiStatus = async (b: PkksBuktiDukungItem, next: PkksBuktiVerifikasiStatus) => {
      if (!canEdit) return;
      try {
        await pkksApi.updateBukti(b.id, { status_verifikasi: next });
        toast.success('Status bukti diperbarui.');
        invalidate();
      } catch {
        toast.error('Gagal memperbarui status bukti.');
      }
    };

    const handleDeleteBukti = async (b: PkksBuktiDukungItem) => {
      if (!canEdit) return;
      try {
        await pkksApi.deleteBukti(b.id);
        toast.success('Bukti dukung dihapus.');
        invalidate();
      } catch {
        toast.error('Gagal menghapus bukti dukung.');
      }
    };

    const handleAddKompetensi = () => {
      if (!newKompJudul.trim()) return;
      setKompetensi((prev) => [
        ...prev,
        {
          id: `komp_${Date.now()}`,
          kegiatan: newKompJudul.trim(),
          poin_jam: Math.max(0, newKompJp),
          status: 'RENCANA',
        },
      ]);
      setNewKompJudul('');
      setNewKompJp(4);
    };

    const handleFillPresetBerakhlak = () => {
      const defaultsByAspek: Record<string, string> = {
        'Berorientasi Pelayanan': 'Menindaklanjuti masukan warga sekolah melalui Kotak Saran Digital dan menjamin layanan PPID transparan.',
        Akuntabel: 'Menyusun RKJM/RKT/RKAS serta pelaporan BKU BOS/BOPD tepat waktu dan bebas temuan audit.',
        Kompeten: 'Aktif membimbing Komunitas Belajar (Kombel) guru dan melaksanakan supervisi akademik terjadwal.',
        Harmonis: 'Membangun iklim sekolah aman, inklusif, bebas perundungan, dan menghargai keberagaman warga sekolah.',
        Loyal: 'Menjaga integritas tata kelola pendidikan sesuai kebijakan Kemendikdasmen dan visi misi sekolah.',
        Adaptif: 'Mendorong digitalisasi presensi, asesmen CBT, KOSP, dan pengelolaan kinerja berbasis data Rapor Pendidikan.',
        Kolaboratif: 'Menggerakkan sinergi antara guru, tenaga kependidikan, orang tua, komite, DUDI, dan Pengawas Sekolah.',
      };
      let filledCount = 0;
      setBerakhlak((prev) =>
        prev?.map((item) => {
          if (item.catatan && item.catatan.trim().length > 0) return item;
          const presetText =
            defaultsByAspek[item.aspek] ||
            `Menerapkan nilai ${item.aspek} secara konsisten dalam kepemimpinan pembelajaran di satuan pendidikan.`;
          filledCount += 1;
          return { ...item, catatan: presetText };
        }) || []
      );
      if (filledCount > 0) {
        toast.success(`${filledCount} aspek BerAKHLAK diisi contoh siap edit. Jangan lupa klik Simpan Perubahan.`);
      } else {
        toast.success('Seluruh 7 aspek BerAKHLAK sudah terisi.');
      }
    };

    interface GuidedPkksSlot {
      id: string;
      phase: 'perencanaan' | 'pilar' | 'siklus' | 'finalisasi';
      title: string;
      summary: string;
      done: boolean;
      actionLabel: string;
      onAction: () => void;
    }

    const guidedSlots = useMemo<GuidedPkksSlot[]>(() => {
      if (!siklus || !radar) return [];
      const targetChecked = (siklus.target_perilaku || []).filter((t) => t.target_terpenuhi).length;
      const kompCount = (siklus.rencana_kompetensi || []).length;
      const berakhlakFilled = (siklus.perilaku_berakhlak || []).filter(
        (b) => b.catatan && b.catatan.trim().length > 0
      ).length;
      const buktiReadyCount = (siklus.BuktiDukung || []).filter(
        (b) => b.status_verifikasi !== 'DRAFT'
      ).length;
      const buktiCategoriesReady = new Set(
        (siklus.BuktiDukung || [])
          .filter((b) => b.status_verifikasi !== 'DRAFT')
          ?.map((b) => b.kategori) || []
      ).size;

      return [
        // TAHAP 1: PERENCANAAN AWAL (4 SLOT)
        {
          id: 'slot-d3',
          phase: 'perencanaan',
          title: 'Fokus Indikator D3 & Target Perilaku',
          summary:
            targetChecked > 0
              ? `${selectedD3.kode.replace('_', '.')} • ${targetChecked} target perilaku dipilih`
              : 'Belum ada target perilaku D3 yang dicentang',
          done: Boolean(siklus.sub_indikator_d3) && targetChecked > 0,
          actionLabel: targetChecked > 0 ? 'Ubah Fokus' : 'Pilih Fokus D3',
          onAction: () => setActiveTab('perencanaan'),
        },
        {
          id: 'slot-kompetensi',
          phase: 'perencanaan',
          title: 'Rencana Pengembangan Kompetensi',
          summary:
            kompCount > 0
              ? `${kompCount} kegiatan pengembangan diri terjadwal`
              : 'Belum ada kegiatan pengembangan kompetensi',
          done: kompCount > 0,
          actionLabel: kompCount > 0 ? 'Kelola' : 'Isi Rencana',
          onAction: () => setActiveTab('perencanaan'),
        },
        {
          id: 'slot-berakhlak',
          phase: 'perencanaan',
          title: '7 Perilaku Kerja ASN (BerAKHLAK)',
          summary:
            berakhlakFilled >= 7
              ? '7/7 aspek BerAKHLAK lengkap terisi'
              : `${berakhlakFilled}/7 aspek terisi (bisa pakai Preset)`,
          done: berakhlakFilled >= 7,
          actionLabel: berakhlakFilled >= 7 ? 'Lihat' : 'Lengkapi',
          onAction: () => setActiveTab('perencanaan'),
        },
        {
          id: 'slot-aktor',
          phase: 'perencanaan',
          title: 'Identitas Pengawas & Pejabat Penilai',
          summary:
            siklus.pengawas_nama && siklus.pejabat_penilai_nama
              ? `Pengawas: ${siklus.pengawas_nama}`
              : 'Nama Pengawas Sekolah / Kepala Dinas belum lengkap',
          done: Boolean(siklus.pengawas_nama?.trim() && siklus.pejabat_penilai_nama?.trim()),
          actionLabel: siklus.pengawas_nama ? 'Ubah Data' : 'Isi Pengawas',
          onAction: () => setActiveTab('penilaian'),
        },

        // TAHAP 2: 5 PILAR BUKTI AKUNTABILITAS SSOT (5 SLOT)
        {
          id: 'slot-pilar-kosp',
          phase: 'pilar',
          title: 'Pilar 1 — KOSP Satuan Pendidikan',
          summary: radar.kosp.tersedia
            ? 'Visi/Misi & Karakteristik KOSP sudah tersedia'
            : 'Dokumen KOSP belum lengkap di KOSP Builder',
          done: Boolean(radar.kosp.tersedia),
          actionLabel: radar.kosp.tersedia ? 'Buka KOSP' : 'Lengkapi KOSP',
          onAction: () => {
            setKospAutoOpenPrint(false);
            setActiveSourceModal('kosp');
          },
        },
        {
          id: 'slot-pilar-perencanaan',
          phase: 'pilar',
          title: 'Pilar 2 — RKJM / RKT / RKAS',
          summary: radar.perencanaan_sekolah?.tersedia
            ? `${radar.perencanaan_sekolah.total_rkjm} RKJM • ${radar.perencanaan_sekolah.total_rkt} RKT • ${radar.perencanaan_sekolah.total_rkas} RKAS`
            : 'Belum ada RKJM/RKT/RKAS (tersedia Preset 8 SNP)',
          done: Boolean(radar.perencanaan_sekolah?.tersedia),
          actionLabel: radar.perencanaan_sekolah?.tersedia ? 'Buka RKAS' : 'Susun / Preset',
          onAction: () => {
            setKospAutoOpenPrint(false);
            setActiveSourceModal('perencanaan');
          },
        },
        {
          id: 'slot-pilar-laporan',
          phase: 'pilar',
          title: 'Pilar 3 — Rapat, Kotak Saran & PPID',
          summary: `${radar.rapat_kombel.total_rapat} rapat • ${radar.refleksi_warga.total_saran_masuk} saran • ${radar.ppid_persuratan.total_ppid_published} DIP`,
          done:
            radar.rapat_kombel.total_rapat > 0 &&
            (radar.refleksi_warga.total_saran_masuk > 0 || radar.ppid_persuratan.total_ppid_published > 0),
          actionLabel: 'Buka Rapat',
          onAction: () => setActiveSourceModal('rapat'),
        },
        {
          id: 'slot-pilar-kehadiran',
          phase: 'pilar',
          title: 'Pilar 4 — Rangkuman Kehadiran Guru',
          summary: `${radar.kehadiran_guru.persentase_keterlaksanaan}% KBM (${radar.kehadiran_guru.total_sesi_kbm} sesi)`,
          done: radar.kehadiran_guru.total_sesi_kbm > 0 || radar.kehadiran_guru.total_log_absen_guru > 0,
          actionLabel: 'Lihat Rekap',
          onAction: () => setActiveSourceModal('kehadiran'),
        },
        {
          id: 'slot-pilar-supervisi',
          phase: 'pilar',
          title: 'Pilar 5 — Supervisi & Perangkat Ajar',
          summary: `${radar.supervisi.selesai}/${radar.supervisi.total_jadwal} supervisi • ${radar.supervisi.total_perangkat_ajar} perangkat`,
          done: radar.supervisi.selesai > 0 && radar.supervisi.total_perangkat_ajar > 0,
          actionLabel: 'Buka Supervisi',
          onAction: () => setActiveSourceModal('supervisi'),
        },

        // TAHAP 3: SIKLUS BERJALAN SEMESTER (3 SLOT)
        {
          id: 'slot-persiapan',
          phase: 'siklus',
          title: 'Siklus 1 — Persiapan & Observasi Awal',
          summary:
            siklus.baseline_status === 'SELESAI'
              ? 'Diskusi persiapan & observasi awal selesai'
              : 'Belum ditandai SELESAI pada Tab Siklus',
          done: siklus.baseline_status === 'SELESAI',
          actionLabel: siklus.baseline_status === 'SELESAI' ? 'Lihat' : 'Isi Persiapan',
          onAction: () => setActiveTab('siklus'),
        },
        {
          id: 'slot-pelaksanaan',
          phase: 'siklus',
          title: 'Siklus 2 — Pelaksanaan & Survei Warga',
          summary:
            siklus.midline_status === 'SELESAI'
              ? 'Tindak lanjut & refleksi warga terlaksana'
              : 'Isi catatan tindak lanjut & tautkan Kotak Saran',
          done: siklus.midline_status === 'SELESAI',
          actionLabel: siklus.midline_status === 'SELESAI' ? 'Lihat' : 'Isi Pelaksanaan',
          onAction: () => setActiveTab('siklus'),
        },
        {
          id: 'slot-refleksi',
          phase: 'siklus',
          title: 'Siklus 3 — Refleksi & Perbaikan',
          summary:
            siklus.endline_status === 'SELESAI'
              ? 'Evaluasi capaian & rencana berkelanjutan selesai'
              : 'Isi refleksi akhir semester bersama Pengawas',
          done: siklus.endline_status === 'SELESAI',
          actionLabel: siklus.endline_status === 'SELESAI' ? 'Lihat' : 'Isi Refleksi',
          onAction: () => setActiveTab('siklus'),
        },

        // TAHAP 4: FINALISASI & VISITASI (2 SLOT)
        {
          id: 'slot-sync-bukti',
          phase: 'finalisasi',
          title: 'Sinkronisasi & Verifikasi 5 Pilar Bukti',
          summary:
            buktiCategoriesReady >= 5
              ? `5/5 pilar bukti siap (${buktiReadyCount} dokumen)`
              : `${buktiCategoriesReady}/5 pilar siap — klik Sinkronkan SSOT`,
          done: buktiCategoriesReady >= 5,
          actionLabel: buktiCategoriesReady >= 5 ? 'Lihat Bukti' : 'Sinkronkan',
          onAction: () => {
            if (buktiCategoriesReady < 5 && canEdit) {
              void handleSyncAuto();
            } else {
              setActiveTab('bukti');
            }
          },
        },
        {
          id: 'slot-visitasi',
          phase: 'finalisasi',
          title: 'Visitasi Pengawas & Predikat Kinerja',
          summary: siklus.predikat_kinerja
            ? `Predikat akhir: ${siklus.predikat_kinerja}`
            : 'Bagikan tautan visitasi Pengawas & rekap predikat',
          done: Boolean(siklus.predikat_kinerja),
          actionLabel: siklus.predikat_kinerja ? 'Cetak PDF' : 'Visitasi / Nilai',
          onAction: () => {
            if (siklus.predikat_kinerja) setPrintOpen(true);
            else setActiveTab('penilaian');
          },
        },
      ];
    }, [siklus, radar, selectedD3, canEdit]);

    const guidedDoneCount = useMemo(
      () => guidedSlots.filter((s) => s.done).length,
      [guidedSlots]
    );
    const nextIncompleteSlot = useMemo(
      () => guidedSlots.find((s) => !s.done) || null,
      [guidedSlots]
    );

    const progressCount = useMemo(() => {
      if (!siklus) return 0;
      let done = 0;
      if (siklus.sub_indikator_d3) done += 1;
      if (siklus.baseline_status === 'SELESAI') done += 1;
      if (siklus.midline_status === 'SELESAI') done += 1;
      if (siklus.endline_status === 'SELESAI') done += 1;
      if ((siklus.BuktiDukung || []).filter((b) => b.status_verifikasi !== 'DRAFT').length >= 3) done += 1;
      return done;
    }, [siklus]);

    const navItems: Array<{ id: PkksTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { id: 'ringkasan', label: 'Ringkasan', icon: Sparkles },
      { id: 'perencanaan', label: '1. Perencanaan', icon: BookOpen },
      { id: 'siklus', label: '2. Siklus', icon: Calendar },
      { id: 'bukti', label: '3. Bukti', icon: FolderOpen },
      { id: 'penilaian', label: '4. Penilaian', icon: Award },
    ];

    if (isLoading || !siklus || !radar) {
      return (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
          <span className="text-xs text-slate-500 font-medium">Menyiapkan Portofolio PKKS Kemendikdasmen...</span>
        </div>
      );
    }

    return (
      <div className={cn('space-y-4 w-full min-w-0', isModal && 'p-2 sm:p-4')}>
        {!hideLayout && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <ClipboardCheck className="w-6 h-6 text-indigo-600" />
                <span>Portofolio &amp; Siklus {term.code} {term.instansiLabel}</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {term.fullName} (Indikator D3 Kepemimpinan Pembelajaran) terhubung langsung ke data Absenta.
              </p>
            </div>
            {isModal && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            )}
          </div>
        )}

        {!tahunPelajaranId && (
          <AcademicFilterToolbar {...internalAcademic.toolbarProps} />
        )}

        {/* Header Bar Aksi & Progres */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-bold">
                {term.platformLabel} • {term.jenjangCode}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-white text-[10px] font-bold">
                {STATUS_SIKLUS_BADGE_LABEL[siklus.status_siklus] || siklus.status_siklus}
              </span>
              <span className="text-xs text-indigo-200">
                Progres Portofolio: <strong>{progressCount}/5 pilar</strong>
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold">{siklus.judul_periode}</h2>
            <p className="text-xs text-indigo-200">
              Fokus: <strong>{selectedD3.kode.replace('_', '.')} — {selectedD3.judul}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                disabled={syncingAuto}
                onClick={() => void handleSyncAuto()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold cursor-pointer"
              >
                {syncingAuto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>Sinkronkan Bukti SSOT</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Visitasi Pengawas</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-slate-900 hover:bg-indigo-50 text-xs font-bold cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Portofolio PDF</span>
            </button>
          </div>
        </div>

        {/* Sub-Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1">
            {navItems?.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer',
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
          {canEdit && activeTab !== 'ringkasan' && activeTab !== 'bukti' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveSiklus()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Simpan Perubahan</span>
            </button>
          )}
        </div>

        {/* TAB 1: RINGKASAN & RADAR SSOT */}
        {activeTab === 'ringkasan' && (
          <div className="space-y-4">
            {/* Progres Tahap Siklus Otomatis (Posisi Atas agar Alur Tugas Langsung Terbaca) */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Tahap Siklus Aktif Saat Ini
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                      <Sparkles className="w-2.5 h-2.5" /> Otomatis (Berbasis Syarat)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Tahap berpindah otomatis setelah seluruh syarat fase aktif terpenuhi.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {(
                    workspace?.siklus_progression?.stages ||
                    STATUS_SIKLUS_OPTIONS?.map((opt) => ({
                      id: opt.id,
                      label: opt.label,
                      completed: false,
                      is_current: statusSiklus === opt.id,
                      target_tab:
                        opt.id === 'PERENCANAAN'
                          ? ('perencanaan' as const)
                          : opt.id === 'PENILAIAN_SELESAI'
                            ? ('penilaian' as const)
                            : ('siklus' as const),
                      requirements: [],
                    }))
                  )?.map((stage, sIdx, arr) => {
                    const displayLabel =
                      STATUS_SIKLUS_OPTIONS.find((o) => o.id === stage.id)?.label || stage.label;
                    return (
                      <React.Fragment key={stage.id}>
                        <button
                          type="button"
                          onClick={() => setActiveTab(stage.target_tab)}
                          title={`Buka tab ${displayLabel}`}
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap',
                            stage.is_current
                              ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                              : stage.completed
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-indigo-300'
                          )}
                        >
                          {stage.completed && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                          <span>{displayLabel}</span>
                        </button>
                        {sIdx < arr.length - 1 && (
                          <span className="text-slate-300 dark:text-slate-600 text-[10px] font-bold select-none hidden sm:inline">
                            →
                          </span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Checklist Syarat Perpindahan Tahap Berikutnya */}
              {workspace?.siklus_progression && (
                workspace.siklus_progression.computed_status === 'PENILAIAN_SELESAI' ? (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Seluruh tahap siklus PKKS telah terpenuhi dan penilaian akhir sudah ditetapkan. Portofolio siap dicetak atau dibagikan.
                    </span>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Syarat otomatis untuk naik ke tahap berikutnya ({workspace.siklus_progression.current_stage_requirements.filter((r) => r.met).length}/{workspace.siklus_progression.current_stage_requirements.length} terpenuhi):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {workspace.siklus_progression.current_stage_requirements?.map((req) => (
                        <button
                          key={req.key}
                          type="button"
                          onClick={() => setActiveTab(req.target_tab)}
                          className={cn(
                            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer text-left',
                            req.met
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:border-amber-400'
                          )}
                        >
                          {req.met ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                          )}
                          <span>{req.label}</span>
                          {!req.met && (
                            <span className="text-[10px] font-bold underline ml-0.5">Lengkapi →</span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>

            {/* PAPAN 14 SLOT PANDUAN PENYUSUNAN PKKS (ALA SLOT STRUKTUR ORGANISASI) */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                      Papan Slot Penyusunan {term.code} ({guidedDoneCount}/{guidedSlots.length} Terpenuhi)
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                      {guidedSlots.length > 0 ? Math.round((guidedDoneCount / guidedSlots.length) * 100) : 0}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Lengkapi setiap slot bergaris putus-putus di bawah ini secara bertahap agar portofolio PKKS siap visitasi Pengawas.
                  </p>
                </div>
                {nextIncompleteSlot && (
                  <button
                    type="button"
                    onClick={nextIncompleteSlot.onAction}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shrink-0 shadow-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Lanjut: {nextIncompleteSlot.title} →</span>
                  </button>
                )}
              </div>

              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                  style={{
                    width: `${guidedSlots.length > 0 ? Math.round((guidedDoneCount / guidedSlots.length) * 100) : 0}%`,
                  }}
                />
              </div>

              <div className="space-y-4">
                {(
                  [
                    { id: 'perencanaan' as const, label: 'Tahap 1 • Slot Perencanaan Awal (4 Slot)' },
                    { id: 'pilar' as const, label: 'Tahap 2 • Slot 5 Pilar Bukti SSOT (5 Slot)' },
                    { id: 'siklus' as const, label: 'Tahap 3 • Slot Siklus Semester (3 Slot)' },
                    { id: 'finalisasi' as const, label: 'Tahap 4 • Slot Finalisasi & Visitasi (2 Slot)' },
                  ]
                )?.map((group) => {
                  const items = guidedSlots.filter((s) => s.phase === group.id);
                  const doneInGroup = items.filter((s) => s.done).length;
                  return (
                    <div key={group.id} className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <span>{group.label}</span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px]',
                            doneInGroup === items.length
                              ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          )}
                        >
                          {doneInGroup}/{items.length} Selesai
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                        {items?.map((slot) => (
                          <button
                            key={slot.id}
                            type="button"
                            onClick={slot.onAction}
                            className={cn(
                              'group text-left p-3 rounded-xl transition-all cursor-pointer flex flex-col justify-between gap-2',
                              slot.done
                                ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 hover:border-emerald-400'
                                : 'bg-white dark:bg-slate-900 border-2 border-dashed border-amber-300 dark:border-amber-700/80 hover:border-indigo-500 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20'
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                                {slot.title}
                              </div>
                              <span
                                className={cn(
                                  'shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black',
                                  slot.done
                                    ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300'
                                )}
                              >
                                {slot.done ? (
                                  <>
                                    <CheckCircle2 className="w-3 h-3" /> Terpenuhi
                                  </>
                                ) : (
                                  'Belum Diisi'
                                )}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-slate-500 dark:text-slate-400 line-clamp-1">
                                {slot.summary}
                              </span>
                              <span
                                className={cn(
                                  'font-bold shrink-0',
                                  slot.done
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-indigo-600 dark:text-indigo-400 group-hover:underline'
                                )}
                              >
                                {slot.actionLabel} →
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* 1. KOSP Satuan Pendidikan */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActiveSourceModal('kosp')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSourceModal('kosp');
                  }
                }}
                className="group p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-sm transition-all space-y-2 cursor-pointer text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                    KOSP Satuan Pendidikan
                  </span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold',
                      radar.kosp.tersedia ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    )}
                  >
                    {radar.kosp.tersedia ? 'TERSEDIA' : 'BELUM LENGKAP'}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Visi/Misi: {radar.kosp.has_visi_misi ? 'Lengkap' : 'Kosong'} • Karakteristik:{' '}
                  {radar.kosp.has_karakteristik ? 'Ada' : 'Belum'}
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>Sumber: KOSP Builder</span>
                  <span className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 opacity-80 group-hover:opacity-100">
                    Buka <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </div>

              {/* 1b. Perencanaan Sekolah (RKJM / RKT / RKAS — Pilar 2 SSOT) */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  setKospAutoOpenPrint(false);
                  setActiveSourceModal('perencanaan');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setKospAutoOpenPrint(false);
                    setActiveSourceModal('perencanaan');
                  }
                }}
                className="group p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500 hover:shadow-sm transition-all space-y-2 cursor-pointer text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                    Perencanaan (RKJM • RKT • RKAS)
                  </span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold',
                      radar.perencanaan_sekolah?.tersedia
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-700'
                    )}
                  >
                    {radar.perencanaan_sekolah?.tersedia ? 'TERSEDIA' : 'BELUM DIISI'}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {radar.perencanaan_sekolah?.total_rkjm ?? 0} RKJM •{' '}
                  {radar.perencanaan_sekolah?.total_rkt ?? 0} RKT •{' '}
                  {radar.perencanaan_sekolah?.total_rkas_items ?? 0} RKAS
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>
                    Anggaran: Rp {Math.round(radar.perencanaan_sekolah?.total_anggaran ?? 0).toLocaleString('id-ID')}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-sky-600 dark:text-sky-400 opacity-80 group-hover:opacity-100 shrink-0">
                    Buka <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </div>

              {/* 2. Rangkuman Kehadiran Guru */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActiveSourceModal('kehadiran')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSourceModal('kehadiran');
                  }
                }}
                className="group p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-sm transition-all space-y-2 cursor-pointer text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                    Rangkuman Kehadiran Guru
                  </span>
                  <Users className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-white">
                  {radar.kehadiran_guru.persen_kehadiran !== null
                    ? `${radar.kehadiran_guru.persen_kehadiran}%`
                    : `${radar.kehadiran_guru.total_guru} Guru`}
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>
                    {radar.kehadiran_guru.total_sesi_kbm} sesi KBM • {radar.kehadiran_guru.total_catatan} log absen guru
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 opacity-80 group-hover:opacity-100 shrink-0">
                    Buka <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </div>

              {/* 3. Supervisi & Perangkat Ajar */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActiveSourceModal('supervisi')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSourceModal('supervisi');
                  }
                }}
                className="group p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 hover:shadow-sm transition-all space-y-2 cursor-pointer text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                    Supervisi &amp; Perangkat Ajar
                  </span>
                  <FileCheck2 className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-white">
                  {radar.supervisi.selesai}/{radar.supervisi.total_jadwal} Selesai
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>
                    {radar.supervisi.rata_nilai !== null ? `Rata-rata nilai ${radar.supervisi.rata_nilai} • ` : ''}
                    {radar.supervisi.total_perangkat_ajar} perangkat ajar
                  </span>
                  <div className="inline-flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveSourceModal('perangkat');
                      }}
                      className="font-bold text-slate-500 hover:text-emerald-600 underline underline-offset-2 cursor-pointer"
                    >
                      Perangkat
                    </button>
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400 opacity-80 group-hover:opacity-100">
                      Supervisi <ExternalLink className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Rapat & Komunitas Belajar */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActiveSourceModal('rapat')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSourceModal('rapat');
                  }
                }}
                className="group p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 hover:shadow-sm transition-all space-y-2 cursor-pointer text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                    Rapat &amp; Komunitas Belajar
                  </span>
                  <Calendar className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-white">
                  {radar.rapat_kombel.total_rapat} Agenda
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>
                    {radar.rapat_kombel.selesai} selesai • {radar.rapat_kombel.dengan_notulen} ber-notulen
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400 opacity-80 group-hover:opacity-100 shrink-0">
                    Buka <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </div>

              {/* 5. PPID & Persuratan */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActiveSourceModal('ppid')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSourceModal('ppid');
                  }
                }}
                className="group p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-400 dark:hover:border-teal-500 hover:shadow-sm transition-all space-y-2 cursor-pointer text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                    PPID &amp; Persuratan
                  </span>
                  <FileText className="w-4 h-4 text-teal-600" />
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-white">
                  {radar.ppid_persuratan.total_ppid_published} DIP Publik
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>{radar.ppid_persuratan.total_surat_keluar} arsip surat keluar sekolah</span>
                  <div className="inline-flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveSourceModal('persuratan');
                      }}
                      className="font-bold text-slate-500 hover:text-teal-600 underline underline-offset-2 cursor-pointer"
                    >
                      Persuratan
                    </button>
                    <span className="inline-flex items-center gap-1 font-bold text-teal-600 dark:text-teal-400 opacity-80 group-hover:opacity-100">
                      PPID <ExternalLink className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </div>

              {/* 6. Refleksi Warga (Kotak Saran) */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActiveSourceModal('saran')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSourceModal('saran');
                  }
                }}
                className="group p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-pink-400 dark:hover:border-pink-500 hover:shadow-sm transition-all space-y-2 cursor-pointer text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 group-hover:text-pink-600 dark:group-hover:text-pink-400 transition-colors">
                    Refleksi Warga (Kotak Saran)
                  </span>
                  <MessageSquareHeart className="w-4 h-4 text-pink-600" />
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-white">
                  {radar.refleksi_warga.total_saran_masuk} Masukan
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span>{radar.refleksi_warga.selesai_ditindaklanjuti} tuntas ditindaklanjuti</span>
                  <span className="inline-flex items-center gap-1 font-bold text-pink-600 dark:text-pink-400 opacity-80 group-hover:opacity-100 shrink-0">
                    Buka <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PERENCANAAN (8 SUB-INDIKATOR D3, KOMPETENSI, BERAKHLAK) */}
        {activeTab === 'perencanaan' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pilih 1 Sub-Indikator Praktik Kinerja (Indikator D3: Kepemimpinan Pembelajaran)
                </h3>
                <p className="text-xs text-slate-500">
                  Sesuai alur Ruang GTK Kemendikdasmen, Kepala Sekolah memilih 1 sub-indikator prioritas dari Rapor Pendidikan.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {PKKS_D3_INDICATORS?.map((ind) => {
                  const selected = subIndikatorD3 === ind.kode;
                  return (
                    <button
                      key={ind.kode}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleChangeD3(ind.kode)}
                      className={cn(
                        'text-left p-3.5 rounded-xl border transition-all cursor-pointer space-y-1',
                        selected
                          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-600'
                          : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                          {ind.kode.replace('_', '.')}
                        </span>
                        {selected && <CheckCircle2 className="w-4 h-4 text-indigo-600" />}
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{ind.judul}</div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{ind.deskripsi}</p>
                    </button>
                  );
                })}
              </div>

              {/* Checklist Fokus Perilaku */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Target Fokus Perilaku ({selectedD3.kode.replace('_', '.')} — {selectedD3.judul})
                </div>
                {targetPerilaku?.map((tp, idx) => (
                  <label
                    key={tp.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={tp.target_terpenuhi}
                      onChange={(e) => {
                        setTargetPerilaku((prev) =>
                          prev?.map((item, i) => (i === idx ? { ...item, target_terpenuhi: e.target.checked } : item)) || []
                        );
                      }}
                      className="w-4 h-4 mt-0.5 rounded text-indigo-600"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-200">{tp.teks}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Pengembangan Kompetensi */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Rencana Pengembangan Kompetensi
                </div>
                <span className="text-[11px] text-slate-500">
                  Isi minimal 1 kegiatan pengembangan diri semester ini
                </span>
              </div>
              {canEdit && (
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newKompJudul}
                      onChange={(e) => setNewKompJudul(e.target.value)}
                      placeholder="Misal: Pelatihan Coaching Supervisi Akademik / Kombel Kepsek..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 shrink-0">
                      <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">Poin / JP:</span>
                      <input
                        type="number"
                        min={0}
                        value={newKompJp}
                        onChange={(e) => setNewKompJp(Number(e.target.value) || 0)}
                        aria-label="Jumlah Poin atau Jam Pelajaran"
                        className="w-14 bg-transparent text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden text-center"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddKompetensi}
                      className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-slate-400 font-semibold">Saran cepat:</span>
                    {[
                      { label: 'Pelatihan Mandiri Ruang GTK', jp: 8 },
                      { label: 'Komunitas Belajar / MKKS Kepala Sekolah', jp: 4 },
                      { label: 'Workshop Coaching & Supervisi Pembelajaran', jp: 6 },
                    ]?.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setNewKompJudul(preset.label);
                          setNewKompJp(preset.jp);
                        }}
                        className="px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 text-slate-600 dark:text-slate-300 font-medium cursor-pointer transition-colors"
                      >
                        + {preset.label} ({preset.jp} Poin/JP)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {kompetensi.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada rencana pengembangan kompetensi.</p>
              ) : (
                <div className="space-y-2">
                  {kompetensi?.map((k, idx) => (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                      <div className="text-xs font-semibold text-slate-800 dark:text-white">
                        {k.kegiatan} <span className="text-slate-400 font-normal">({k.poin_jam} Poin/JP)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          disabled={!canEdit}
                          value={k.status}
                          onChange={(e) => {
                            const val = e.target.value as 'RENCANA' | 'PROSES' | 'SELESAI';
                            setKompetensi((prev) =>
                              prev?.map((item, i) => (i === idx ? { ...item, status: val } : item)) || []
                            );
                          }}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-bold"
                        >
                          <option value="RENCANA">RENCANA</option>
                          <option value="PROSES">PROSES</option>
                          <option value="SELESAI">SELESAI</option>
                        </select>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setKompetensi((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 7 Aspek Perilaku Kerja BerAKHLAK */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Perilaku Kerja ASN (7 Aspek BerAKHLAK)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Isi praktik kepemimpinan nyata pada 7 aspek atau gunakan preset siap edit.
                  </p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleFillPresetBerakhlak}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Isi Preset 7 BerAKHLAK</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {berakhlak?.map((b, idx) => (
                  <div key={b.kode} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">{b.aspek}</div>
                    <p className="text-[11px] text-slate-500">{b.perwujudan}</p>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={b.catatan}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBerakhlak((prev) =>
                          prev?.map((item, i) => (i === idx ? { ...item, catatan: val } : item)) || []
                        );
                      }}
                      placeholder="Catatan praktik / bukti penerapan..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            {canEdit && (
              <div className="flex items-center justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSiklus()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-xs"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Simpan Perubahan Perencanaan</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SIKLUS (PERSIAPAN - PELAKSANAAN - REFLEKSI) */}
        {activeTab === 'siklus' && (
          <div className="space-y-4">
            {/* TAHAP 2: PERSIAPAN */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase text-indigo-600">Tahap 2</span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Persiapan &amp; Observasi Awal
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={baselineTgl}
                    onChange={(e) => setBaselineTgl(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <select
                    disabled={!canEdit}
                    value={baselineStatus}
                    onChange={(e) => setBaselineStatus(e.target.value as PkksTahapStatus)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors',
                      TAHAP_STATUS_SELECT_CLASS[baselineStatus]
                    )}
                  >
                    <option value="BELUM">BELUM</option>
                    <option value="PROSES">PROSES</option>
                    <option value="SELESAI">SELESAI</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Fokus Diskusi bersama Pengawas
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={baselineFokus}
                    onChange={(e) => setBaselineFokus(e.target.value)}
                    placeholder="Fokus perilaku yang disepakati sebelum observasi..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Catatan Observasi Awal
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={baselineObs}
                    onChange={(e) => setBaselineObs(e.target.value)}
                    placeholder="Ringkasan temuan kondisi awal di sekolah..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* TAHAP 3: PELAKSANAAN */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase text-amber-600">Tahap 3</span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Pelaksanaan Tindak Lanjut
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={midlineTgl}
                    onChange={(e) => setMidlineTgl(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <select
                    disabled={!canEdit}
                    value={midlineStatus}
                    onChange={(e) => setMidlineStatus(e.target.value as PkksTahapStatus)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors',
                      TAHAP_STATUS_SELECT_CLASS[midlineStatus]
                    )}
                  >
                    <option value="BELUM">BELUM</option>
                    <option value="PROSES">PROSES</option>
                    <option value="SELESAI">SELESAI</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Rencana Tindak Lanjut
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={midlineRtl}
                    onChange={(e) => setMidlineRtl(e.target.value)}
                    placeholder="Langkah perbaikan yang direncanakan..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Catatan Pelaksanaan
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={midlineCat}
                    onChange={(e) => setMidlineCat(e.target.value)}
                    placeholder="Dokumentasi aksi tindak lanjut di sekolah..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    Survei Refleksi Warga (Tengah Semester)
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={spawningFase === 'MIDLINE'}
                      onClick={() => void handleSpawnSurvey('MIDLINE')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {spawningFase === 'MIDLINE' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>Buat &amp; Tautkan Survei</span>
                    </button>
                  )}
                </div>
                <select
                  disabled={!canEdit}
                  value={midlineKotakId}
                  onChange={(e) => setMidlineKotakId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">-- Pilih Kotak Saran / Survei Terhubung --</option>
                  {kotakOptions?.map((ko) => (
                    <option key={ko.id} value={ko.id}>
                      {ko.nama}
                    </option>
                  ))}
                </select>
                {radar.refleksi_warga.midline && (
                  <div className="text-[11px] text-slate-700 dark:text-slate-300">
                    Responden: <strong>{radar.refleksi_warga.midline.total_responden}</strong>
                    {radar.refleksi_warga.midline.indeks_rata_rata !== null
                      ? ` • Indeks: ${radar.refleksi_warga.midline.indeks_rata_rata} / 5.00`
                      : ''}
                  </div>
                )}
              </div>
            </div>

            {/* TAHAP 4: REFLEKSI */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase text-emerald-600">Tahap 4</span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Refleksi Capaian &amp; Keberlanjutan
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={endlineTgl}
                    onChange={(e) => setEndlineTgl(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <select
                    disabled={!canEdit}
                    value={endlineStatus}
                    onChange={(e) => setEndlineStatus(e.target.value as PkksTahapStatus)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors',
                      TAHAP_STATUS_SELECT_CLASS[endlineStatus]
                    )}
                  >
                    <option value="BELUM">BELUM</option>
                    <option value="PROSES">PROSES</option>
                    <option value="SELESAI">SELESAI</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Capaian Perubahan
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={endlineCap}
                    onChange={(e) => setEndlineCap(e.target.value)}
                    placeholder="Perubahan nyata yang tercapai..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Tantangan &amp; Solusi
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={endlineTan}
                    onChange={(e) => setEndlineTan(e.target.value)}
                    placeholder="Hambatan dan cara mengatasinya..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Rencana Berkelanjutan
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={endlineLan}
                    onChange={(e) => setEndlineLan(e.target.value)}
                    placeholder="Tindak lanjut untuk periode berikutnya..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/50 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Survei Refleksi Warga (Akhir Semester)
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={spawningFase === 'ENDLINE'}
                      onClick={() => void handleSpawnSurvey('ENDLINE')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {spawningFase === 'ENDLINE' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>Buat &amp; Tautkan Survei</span>
                    </button>
                  )}
                </div>
                <select
                  disabled={!canEdit}
                  value={endlineKotakId}
                  onChange={(e) => setEndlineKotakId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">-- Pilih Kotak Saran / Survei Terhubung --</option>
                  {kotakOptions?.map((ko) => (
                    <option key={ko.id} value={ko.id}>
                      {ko.nama}
                    </option>
                  ))}
                </select>
                {radar.refleksi_warga.endline && (
                  <div className="text-[11px] text-slate-700 dark:text-slate-300">
                    Responden: <strong>{radar.refleksi_warga.endline.total_responden}</strong>
                    {radar.refleksi_warga.endline.indeks_rata_rata !== null
                      ? ` • Indeks: ${radar.refleksi_warga.endline.indeks_rata_rata} / 5.00`
                      : ''}
                  </div>
                )}
              </div>
            </div>

            {canEdit && (
              <div className="flex items-center justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSiklus()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-xs"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Simpan Perubahan Siklus</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: DOKUMEN AKUNTABILITAS & BUKTI DUKUNG */}
        {activeTab === 'bukti' && (() => {
          const filteredBukti =
            buktiFilterKat === 'ALL'
              ? siklus.BuktiDukung || []
              : (siklus.BuktiDukung || []).filter((b) => b.kategori === buktiFilterKat);

          return (
            <div className="space-y-4">
              {/* 5 Pilar Akuntabilitas (Interaktif sebagai filter & pemilih kategori aktif) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {PKKS_DOKUMEN_AKUNTABILITAS_META?.map((meta, idx) => {
                  const count = (siklus.BuktiDukung || []).filter(
                    (b) => b.kategori === meta.kategori && b.status_verifikasi !== 'DRAFT'
                  ).length;
                  const isSelected = buktiFilterKat === meta.kategori;
                  return (
                    <button
                      key={meta.kategori}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setBuktiFilterKat('ALL');
                        } else {
                          setBuktiFilterKat(meta.kategori);
                          setNewBuktiKat(meta.kategori);
                        }
                      }}
                      className={cn(
                        'text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1',
                        isSelected
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-500 ring-1 ring-indigo-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                          Pilar {idx + 1}
                        </span>
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded-full text-[10px] font-bold',
                            count > 0
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          )}
                        >
                          {count} siap
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                        {meta.label}
                      </div>
                      <div className="text-[10px] text-slate-500 line-clamp-1">{meta.sumber_absenta}</div>
                    </button>
                  );
                })}
              </div>

              {/* Daftar Bukti Dukung + Panel Tambah Terintegrasi */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Daftar Bukti Dukung ({filteredBukti.length})
                    </h3>
                    {buktiFilterKat !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setBuktiFilterKat('ALL')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
                      >
                        <span>{PKKS_BUKTI_KATEGORI_LABELS[buktiFilterKat] || buktiFilterKat}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setShowBuktiForm((v) => !v)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors',
                        showBuktiForm
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      )}
                    >
                      <Plus className={cn('w-3.5 h-3.5 transition-transform', showBuktiForm && 'rotate-45')} />
                      <span>{showBuktiForm ? 'Tutup Form' : 'Tambah Bukti'}</span>
                    </button>
                  )}
                </div>

                {/* Form Tambah Bukti (Collapsible, 2 Mode: Manual / PPID) */}
                {canEdit && showBuktiForm && (
                  <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => setBuktiInputMode('manual')}
                          className={cn(
                            'px-3 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors',
                            buktiInputMode === 'manual'
                              ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400'
                          )}
                        >
                          Unggah Manual / Tautan
                        </button>
                        <button
                          type="button"
                          onClick={() => setBuktiInputMode('ppid')}
                          className={cn(
                            'px-3 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors',
                            buktiInputMode === 'ppid'
                              ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400'
                          )}
                        >
                          Ambil dari PPID ({radar.ppid_persuratan.dokumen.length})
                        </button>
                      </div>
                    </div>

                    {buktiInputMode === 'manual' ? (
                      <form onSubmit={handleAddBukti} className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Kategori Pilar
                            </label>
                            <select
                              value={newBuktiKat}
                              onChange={(e) => setNewBuktiKat(e.target.value as PkksBuktiKategoriCode)}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            >
                              {Object.entries(PKKS_BUKTI_KATEGORI_LABELS)?.map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Judul Dokumen
                            </label>
                            <input
                              type="text"
                              value={newBuktiJudul}
                              onChange={(e) => setNewBuktiJudul(e.target.value)}
                              placeholder="Misal: SK Tim Pengembang Kurikulum TP 2026/2027..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Keterangan Singkat <span className="font-normal text-slate-400">(opsional)</span>
                          </label>
                          <input
                            type="text"
                            value={newBuktiDesk}
                            onChange={(e) => setNewBuktiDesk(e.target.value)}
                            placeholder="Ringkasan isi atau konteks dokumen..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Berkas PDF / Gambar
                            </label>
                            <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/20 text-xs font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer">
                              {uploadingBukti ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <span>{newBuktiFileUrl ? 'Berkas Terunggah (Ganti)' : 'Pilih PDF / Foto'}</span>
                              <input
                                type="file"
                                accept=".pdf,image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => void handleUploadBuktiFile(e)}
                              />
                            </label>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Atau Tautan Eksternal
                            </label>
                            <input
                              type="url"
                              value={newBuktiLink}
                              onChange={(e) => setNewBuktiLink(e.target.value)}
                              placeholder="https://drive.google.com/..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={addingBukti}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            {addingBukti ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                            <span>Simpan Bukti</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Kategori Pilar Tujuan
                            </label>
                            <select
                              value={newBuktiKat}
                              onChange={(e) => setNewBuktiKat(e.target.value as PkksBuktiKategoriCode)}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            >
                              {Object.entries(PKKS_BUKTI_KATEGORI_LABELS)?.map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Pilih Dokumen DIP PPID
                            </label>
                            <select
                              value={ppidPickId}
                              onChange={(e) => setPpidPickId(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 text-xs"
                            >
                              <option value="">-- Pilih Dokumen PPID ({radar.ppid_persuratan.dokumen.length}) --</option>
                              {radar.ppid_persuratan.dokumen?.map((d) => (
                                <option key={d.id} value={d.id}>
                                  [{d.kategori_bidang}] {d.judul} ({d.tahun})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {radar.ppid_persuratan.dokumen.length === 0 ? (
                            <button
                              type="button"
                              onClick={() => setActiveSourceModal('ppid')}
                              className="text-xs font-bold text-teal-600 hover:underline cursor-pointer"
                            >
                              Belum ada dokumen publik di PPID — Buka Layanan PPID →
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">
                              Dokumen akan ditautkan ke: <strong>{PKKS_BUKTI_KATEGORI_LABELS[newBuktiKat]}</strong>
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={!ppidPickId || addingBukti}
                            onClick={() => void handleAttachFromPpid()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Tautkan Dokumen</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {filteredBukti.length === 0 ? (
                  <div className="py-8 text-center space-y-2.5">
                    <p className="text-xs text-slate-500">
                      {siklus.BuktiDukung.length === 0
                        ? 'Belum ada bukti dukung. Sinkronkan otomatis dari data Absenta atau tambahkan secara manual.'
                        : 'Belum ada bukti dukung untuk pilar ini.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {canEdit && (
                        <button
                          type="button"
                          disabled={syncingAuto}
                          onClick={() => void handleSyncAuto()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          <RefreshCw className={cn('w-3.5 h-3.5', syncingAuto && 'animate-spin')} />
                          <span>Sinkronkan Bukti SSOT</span>
                        </button>
                      )}
                      {buktiFilterKat === 'PERENCANAAN_SEKOLAH' && (
                        <button
                          type="button"
                          onClick={() => {
                            setKospAutoOpenPrint(false);
                            setActiveSourceModal('perencanaan');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-xs font-bold cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Buka RKJM / RKT / RKAS</span>
                        </button>
                      )}
                      {buktiFilterKat !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setBuktiFilterKat('ALL')}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Tampilkan Semua
                        </button>
                      )}
                      {canEdit && !showBuktiForm && (
                        <button
                          type="button"
                          onClick={() => setShowBuktiForm(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah Manual</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredBukti?.map((b) => (
                      <div
                        key={b.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                              {PKKS_BUKTI_KATEGORI_LABELS[b.kategori] || b.kategori}
                            </span>
                            <span className="text-[10px] font-medium text-slate-400">
                              {b.sumber_modul === 'MANUAL'
                                ? 'Unggahan Manual'
                                : b.sumber_modul === 'PPID'
                                  ? 'Tautan PPID'
                                  : 'Otomatis SSOT'}
                            </span>
                            {!canEdit && (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-bold',
                                  VERIF_BADGE[b.status_verifikasi]
                                )}
                              >
                                {b.status_verifikasi === 'TERVERIFIKASI_PENGAWAS'
                                  ? 'TERVERIFIKASI'
                                  : b.status_verifikasi === 'PERLU_REVISI'
                                    ? 'PERLU REVISI'
                                    : b.status_verifikasi}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">{b.judul}</div>
                          {b.deskripsi && <p className="text-[11px] text-slate-500">{b.deskripsi}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {(() => {
                            const srcKey = resolveBuktiSourceModal(b);
                            return (
                              <>
                                {srcKey && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setKospAutoOpenPrint(false);
                                      setActiveSourceModal(srcKey);
                                    }}
                                    title={`Buka ${SOURCE_MODAL_TITLES[srcKey]}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950/50 text-slate-700 hover:text-indigo-700 dark:text-slate-200 dark:hover:text-indigo-300 text-[11px] font-bold cursor-pointer transition-colors"
                                  >
                                    <ExternalLink className="w-3 h-3" /> Sumber
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (b.sumber_modul === 'KOSP_BUILDER') {
                                      setKospAutoOpenPrint(true);
                                      setActiveSourceModal('kosp');
                                    } else if (b.sumber_modul === 'PERENCANAAN_SEKOLAH') {
                                      setKospAutoOpenPrint(true);
                                      setActiveSourceModal('perencanaan');
                                    } else if (b.file_url) {
                                      window.open(resolveProfilePhotoUrl(b.file_url), '_blank', 'noopener,noreferrer');
                                    } else {
                                      setPrintOpen(true);
                                    }
                                  }}
                                  title={
                                    b.sumber_modul === 'KOSP_BUILDER'
                                      ? 'Buka Pratinjau Cetak & Unduh PDF KOSP'
                                      : b.file_url
                                        ? 'Buka & Cetak Berkas Terunggah'
                                        : 'Cetak Portofolio & Rekap Bukti PKKS'
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer transition-colors"
                                >
                                  <Printer className="w-3 h-3" /> Cetak
                                </button>
                              </>
                            );
                          })()}
                          {b.file_url && (
                            <a
                              href={resolveProfilePhotoUrl(b.file_url)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold"
                            >
                              <ExternalLink className="w-3 h-3" /> Berkas
                            </a>
                          )}
                          {b.tautan_eksternal && (
                            <a
                              href={b.tautan_eksternal}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-[11px] font-bold"
                            >
                              <ExternalLink className="w-3 h-3" /> Tautan
                            </a>
                          )}
                          {canEdit && (
                            <>
                              <select
                                value={b.status_verifikasi}
                                onChange={(e) =>
                                  void handleToggleBuktiStatus(b, e.target.value as PkksBuktiVerifikasiStatus)
                                }
                                className={cn(
                                  'px-2 py-1 rounded-lg border border-transparent text-[11px] font-bold cursor-pointer',
                                  VERIF_BADGE[b.status_verifikasi]
                                )}
                              >
                                <option value="DRAFT">DRAFT</option>
                                <option value="SIAP">SIAP</option>
                                <option value="TERVERIFIKASI_PENGAWAS">TERVERIFIKASI</option>
                                <option value="PERLU_REVISI">REVISI</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => void handleDeleteBukti(b)}
                                aria-label="Hapus bukti dukung"
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* TAB 5: VISITASI & PENILAIAN */}
        {activeTab === 'penilaian' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Identitas Aktor Penilaian</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">{term.kepalaTitle}</div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Nama</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={kepsekNama}
                      onChange={(e) => setKepsekNama(e.target.value)}
                      placeholder={`Nama ${term.kepalaTitle}`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">NIP</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={kepsekNip}
                      onChange={(e) => setKepsekNip(e.target.value)}
                      placeholder={`NIP ${term.kepalaTitle}`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Jabatan</label>
                    <input
                      type="text"
                      disabled
                      value={term.kepalaTitle}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 text-xs text-slate-500"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    Tim Kinerja ({term.pengawasTitle})
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Nama</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={pengawasNama}
                      onChange={(e) => setPengawasNama(e.target.value)}
                      placeholder={`Nama ${term.pengawasTitle}`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">NIP</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={pengawasNip}
                      onChange={(e) => setPengawasNip(e.target.value)}
                      placeholder="NIP Pengawas"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Jabatan</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={pengawasJabatan}
                      onChange={(e) => setPengawasJabatan(e.target.value)}
                      placeholder={`Misal: ${term.pengawasTitle} Pembina`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    Pejabat Penilai ({term.penilaiTitle})
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Nama</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={penilaiNama}
                      onChange={(e) => setPenilaiNama(e.target.value)}
                      placeholder={`Nama ${term.penilaiTitle}`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">NIP</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={penilaiNip}
                      onChange={(e) => setPenilaiNip(e.target.value)}
                      placeholder="NIP Pejabat Penilai"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Jabatan</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={penilaiJabatan}
                      onChange={(e) => setPenilaiJabatan(e.target.value)}
                      placeholder={term.penilaiPlaceholder}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Predikat Hasil Akhir */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Penetapan Rating &amp; Predikat Kinerja
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Rating Praktik Kinerja
                  </label>
                  <select
                    disabled={!canEdit}
                    value={ratingPraktik}
                    onChange={(e) => setRatingPraktik(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <option value="">-- Pilih Rating --</option>
                    <option value="Di Atas Ekspektasi">Di Atas Ekspektasi</option>
                    <option value="Sesuai Ekspektasi">Sesuai Ekspektasi</option>
                    <option value="Di Bawah Ekspektasi">Di Bawah Ekspektasi</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Rating Perilaku Kerja
                  </label>
                  <select
                    disabled={!canEdit}
                    value={ratingPerilaku}
                    onChange={(e) => setRatingPerilaku(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <option value="">-- Pilih Rating --</option>
                    <option value="Di Atas Ekspektasi">Di Atas Ekspektasi</option>
                    <option value="Sesuai Ekspektasi">Sesuai Ekspektasi</option>
                    <option value="Di Bawah Ekspektasi">Di Bawah Ekspektasi</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Predikat Kinerja Akhir
                  </label>
                  <select
                    disabled={!canEdit}
                    value={predikatKinerja}
                    onChange={(e) => setPredikatKinerja(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
                  >
                    <option value="">-- Pilih Predikat --</option>
                    <option value="Sangat Baik">Sangat Baik</option>
                    <option value="Baik">Baik</option>
                    <option value="Butuh Perbaikan">Butuh Perbaikan</option>
                    <option value="Kurang">Kurang</option>
                    <option value="Sangat Kurang">Sangat Kurang</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Catatan Tim Kinerja / Dinas Pendidikan
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={catatanTim}
                  onChange={(e) => setCatatanTim(e.target.value)}
                  placeholder="Catatan umum evaluasi kinerja..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            {/* Riwayat Catatan Visitasi Pengawas */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Catatan Visitasi Pengawas ({siklus.CatatanVisitasi.length})
                </h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShareOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Bagikan Tautan Visitasi</span>
                  </button>
                )}
              </div>
              {siklus.CatatanVisitasi.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Belum ada catatan visitasi masuk. Bagikan tautan visitasi agar Pengawas dapat mengisi catatan langsung.
                </p>
              ) : (
                <div className="space-y-2">
                  {siklus.CatatanVisitasi?.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/40 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-bold text-emerald-800 dark:text-emerald-300">
                          {v.nama_pengawas} {v.jabatan_pengawas ? `(${v.jabatan_pengawas})` : ''} •{' '}
                          {STATUS_SIKLUS_BADGE_LABEL[v.tahap as PkksSiklusStatus] || v.tahap}
                        </span>
                        <span>{new Date(v.created_at).toLocaleString('id-ID')}</span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200">{v.isi_catatan}</p>
                      {v.rekomendasi && (
                        <p className="text-slate-600 dark:text-slate-400">
                          <strong>Rekomendasi:</strong> {v.rekomendasi}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canEdit && (
              <div className="flex items-center justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSiklus()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-xs"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Simpan Perubahan Penilaian</span>
                </button>
              </div>
            )}
          </div>
        )}

        <PkksPortfolioPrintModal
          isOpen={printOpen}
          onClose={() => setPrintOpen(false)}
          siklus={siklus}
          liveRadar={radar}
        />

        {canEdit && (
          <PkksVisitasiShareModal
            isOpen={shareOpen}
            onClose={() => setShareOpen(false)}
            siklus={siklus}
            onUpdated={() => void refetch()}
          />
        )}

        {/* Quick-Access Universal Role-Ready Modal untuk 6 Kartu Radar SSOT */}
        {activeSourceModal && (
          <Modal
            isOpen={Boolean(activeSourceModal)}
            onClose={() => {
              setActiveSourceModal(null);
              setKospAutoOpenPrint(false);
              void refetch();
            }}
            title={SOURCE_MODAL_TITLES[activeSourceModal]}
            size="full"
            className="w-[98vw] max-w-[98vw] 2xl:max-w-[1720px]"
          >
            <div className="max-h-[82vh] overflow-y-auto p-1 sm:p-2">
              <Suspense
                fallback={
                  <div className="py-16 flex items-center justify-center">
                    <Loader text={`Memuat ${SOURCE_MODAL_TITLES[activeSourceModal]}...`} />
                  </div>
                }
              >
                {activeSourceModal === 'kosp' && (
                  <KospBuilderView
                    isModal={true}
                    hideLayout={true}
                    readOnly={readOnly}
                    tahunPelajaranId={effectiveTpId}
                    autoOpenPrint={kospAutoOpenPrint}
                    onClose={() => {
                      setActiveSourceModal(null);
                      setKospAutoOpenPrint(false);
                      void refetch();
                    }}
                  />
                )}
                {activeSourceModal === 'perencanaan' && (
                  <PerencanaanSekolahView
                    isModal={true}
                    hideLayout={true}
                    readOnly={readOnly}
                    tahunPelajaranId={effectiveTpId}
                    autoOpenPrint={kospAutoOpenPrint}
                    onClose={() => {
                      setActiveSourceModal(null);
                      setKospAutoOpenPrint(false);
                      void refetch();
                    }}
                  />
                )}
                {activeSourceModal === 'kehadiran' && (
                  <GuruMonitoringView
                    isModal={true}
                    hideLayout={true}
                    readOnly={readOnly}
                    onClose={() => {
                      setActiveSourceModal(null);
                      void refetch();
                    }}
                  />
                )}
                {activeSourceModal === 'supervisi' && (
                  <SupervisiAkademikView
                    isModal={true}
                    hideLayout={true}
                    readOnly={readOnly}
                    tahunPelajaranId={effectiveTpId}
                    semesterId={effectiveSemId}
                    onClose={() => {
                      setActiveSourceModal(null);
                      void refetch();
                    }}
                  />
                )}
                {activeSourceModal === 'perangkat' && (
                  <PerangkatAjarView
                    isModal={true}
                    hideLayout={true}
                    readOnly={readOnly}
                    tahunPelajaranId={effectiveTpId}
                    semesterId={effectiveSemId}
                    onClose={() => {
                      setActiveSourceModal(null);
                      void refetch();
                    }}
                  />
                )}
                {activeSourceModal === 'rapat' && <RapatManagementView />}
                {activeSourceModal === 'ppid' && <PpidManagementView roleContext="KEPSEK" />}
                {activeSourceModal === 'persuratan' && (
                  <SuratKeluarView
                    isModal={true}
                    hideLayout={true}
                    readOnly={readOnly}
                    onClose={() => {
                      setActiveSourceModal(null);
                      void refetch();
                    }}
                  />
                )}
                {activeSourceModal === 'saran' && (
                  <KotakSaranView
                    isModal={true}
                    hideLayout={true}
                    readOnly={readOnly}
                    defaultMode="kelola"
                    onClose={() => {
                      setActiveSourceModal(null);
                      void refetch();
                    }}
                  />
                )}
              </Suspense>
            </div>
          </Modal>
        )}
      </div>
    );
  }
);

PkksPortfolioView.displayName = 'PkksPortfolioView';
