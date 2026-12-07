import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardCheck,
  Layers,
  MapPin,
  Plus,
  Recycle,
  ShieldCheck,
  Sparkles,
  Sprout,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { guruApi, jurusanApi } from '@/api/academic.api';
import { useSiswaOptions } from '@/hooks/useSiswaOptions';
import {
  EKOLOGI_PRLH_OPTIONS,
  EKOLOGI_SAMPAH_LABELS,
  ekologiApi,
  type EkologiAspekPrlh,
  type EkologiJenisSampah,
} from '@/api/kesiswaan/ekologi.api';

interface EkologiUnifiedTransaksiSectionProps {
  tahunPelajaranId?: string;
  semesterId?: string;
  kelasId?: string;
  jurusanId?: string;
  kelasOptions: Array<{ value: string; label: string }>;
  isReadOnlyKelas?: boolean;
  canInputInspeksi?: boolean;
  canManageMasterZona?: boolean;
  canManageSampah?: boolean;
  canManageTanaman?: boolean;
  canCreateAksi?: boolean;
}

type TransaksiMode = 'inspeksi' | 'sampah' | 'tanaman' | 'aksi';
type LedgerFilter = 'ALL' | 'INSPEKSI' | 'SAMPAH' | 'TANAMAN' | 'AKSI';

function getTodayLocalYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const EkologiUnifiedTransaksiSection: React.FC<EkologiUnifiedTransaksiSectionProps> = ({
  tahunPelajaranId,
  semesterId,
  kelasId,
  jurusanId,
  kelasOptions,
  isReadOnlyKelas = false,
  canInputInspeksi = false,
  canManageMasterZona = false,
  canManageSampah = false,
  canManageTanaman = false,
  canCreateAksi = false,
}) => {
  const queryClient = useQueryClient();

  const availableModes = useMemo<Array<{ id: TransaksiMode; label: string; icon: React.FC<{ className?: string }> }>>(() => {
    const list: Array<{ id: TransaksiMode; label: string; icon: React.FC<{ className?: string }> }> = [];
    if (canInputInspeksi) list.push({ id: 'inspeksi', label: 'Inspeksi', icon: ClipboardCheck });
    if (canManageSampah) list.push({ id: 'sampah', label: 'Sampah 3R', icon: Recycle });
    if (canManageTanaman) list.push({ id: 'tanaman', label: 'Tanaman', icon: Sprout });
    if (canCreateAksi) list.push({ id: 'aksi', label: 'Aksi PRLH', icon: ShieldCheck });
    return list;
  }, [canInputInspeksi, canManageSampah, canManageTanaman, canCreateAksi]);

  const [activeMode, setActiveMode] = useState<TransaksiMode>(() => availableModes[0]?.id || 'inspeksi');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('ALL');

  useEffect(() => {
    if (availableModes.length > 0 && !availableModes.some((m) => m.id === activeMode)) {
      setActiveMode(availableModes[0].id);
    }
  }, [availableModes, activeMode]);

  // ── Konteks Target Bersama (1-Pintu) ───────────────────────────────────────
  const [sharedTanggal, setSharedTanggal] = useState<string>(() => getTodayLocalYYYYMMDD());
  const [sharedKelasId, setSharedKelasId] = useState<string>(kelasId || kelasOptions[0]?.value || '');
  const [sharedZonaId, setSharedZonaId] = useState<string>('');
  const [sharedSiswaId, setSharedSiswaId] = useState<string>('');

  useEffect(() => {
    if (kelasId) {
      setSharedKelasId(kelasId);
      setSharedSiswaId('');
    } else if (!sharedKelasId && kelasOptions.length > 0) {
      setSharedKelasId(kelasOptions[0].value);
    }
  }, [kelasId, kelasOptions, sharedKelasId]);

  const { rawList: studentList = [] } = useSiswaOptions({
    kelasId: sharedKelasId,
    enabled: Boolean(sharedKelasId) && (canManageSampah || canCreateAksi),
  });

  // ── Form States per Mode ────────────────────────────────────────────────────
  // 1. Inspeksi
  const [skorKebersihan, setSkorKebersihan] = useState(22);
  const [skorSanitasi, setSkorSanitasi] = useState(22);
  const [skorAir, setSkorAir] = useState(22);
  const [skorEnergi, setSkorEnergi] = useState(22);
  const [inspeksiCatatan, setInspeksiCatatan] = useState('');

  // 2. Bank Sampah 3R
  const [jenisSampah, setJenisSampah] = useState<EkologiJenisSampah>('PLASTIK');
  const [metode3r, setMetode3r] = useState('RECYCLE');
  const [beratKg, setBeratKg] = useState('1.5');
  const [nilaiRp, setNilaiRp] = useState('0');
  const [sampahKet, setSampahKet] = useState('');

  // 3. Tanaman
  const [namaTanaman, setNamaTanaman] = useState('');
  const [jenisTanaman, setJenisTanaman] = useState('POHON_PELINDUNG');
  const [jumlahTanaman, setJumlahTanaman] = useState(1);

  // 4. Catat Aksi Langsung (Staff)
  const [aspekPrlh, setAspekPrlh] = useState<EkologiAspekPrlh>('KEBERSIHAN_SANITASI');
  const [judulAksi, setJudulAksi] = useState('');
  const [deskripsiAksi, setDeskripsiAksi] = useState('');

  // ── Master Zona Modal State ─────────────────────────────────────────────────
  const [isZonaModalOpen, setIsZonaModalOpen] = useState(false);
  const [newZonaNama, setNewZonaNama] = useState('');
  const [newZonaKategori, setNewZonaKategori] = useState<'KELAS' | 'TAMAN' | 'BENGKEL' | 'SANITASI' | 'UMUM'>('KELAS');
  const [newZonaKelasId, setNewZonaKelasId] = useState(kelasId || '');
  const [newZonaJurusanId, setNewZonaJurusanId] = useState(jurusanId || '');
  const [newZonaPicGuruId, setNewZonaPicGuruId] = useState('');
  const [zonaKategoriFilter, setZonaKategoriFilter] = useState<string>('ALL');

  useEffect(() => {
    if (kelasId) setNewZonaKelasId(kelasId);
  }, [kelasId]);

  // ── Queries ─────────────────────────────────────────────────────────────────
  const { data: zonas = [], isLoading: loadingZonas } = useQuery({
    queryKey: ['ekologi-zonas', kelasId, jurusanId],
    queryFn: () => ekologiApi.listZonas({ kelas_id: kelasId || undefined, jurusan_id: jurusanId || undefined }),
  });

  useEffect(() => {
    if (zonas.length === 0) return;
    if (sharedKelasId) {
      const matched = zonas.find((z) => z.kelas_id === sharedKelasId);
      if (matched) {
        setSharedZonaId(matched.id);
        return;
      }
    }
    if (!sharedZonaId || !zonas.some((z) => z.id === sharedZonaId)) {
      setSharedZonaId(zonas[0].id);
    }
  }, [zonas, sharedKelasId, sharedZonaId]);

  const { data: inspeksiRows = [], isLoading: loadingInspeksi } = useQuery({
    queryKey: ['ekologi-inspeksi', tahunPelajaranId, semesterId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listInspeksi({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
  });

  const { data: sampahRows = [], isLoading: loadingSampah } = useQuery({
    queryKey: ['ekologi-bank-sampah', tahunPelajaranId, semesterId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listBankSampah({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
  });

  const { data: tanamanRows = [], isLoading: loadingTanaman } = useQuery({
    queryKey: ['ekologi-tanaman', tahunPelajaranId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listTanaman({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
      }),
  });

  const { data: aksiRows = [], isLoading: loadingAksi } = useQuery({
    queryKey: ['ekologi-aksi', 'verified', tahunPelajaranId, semesterId, kelasId, jurusanId],
    queryFn: () =>
      ekologiApi.listAksi({
        tahun_pelajaran_id: tahunPelajaranId || undefined,
        semester_id: semesterId || undefined,
        kelas_id: kelasId || undefined,
        jurusan_id: jurusanId || undefined,
        status: 'VERIFIED',
      }),
  });

  const { data: guruRes } = useQuery({
    queryKey: ['guru-list-ekologi-zona'],
    queryFn: () => guruApi.getAll({ limit: 500 }),
    enabled: isZonaModalOpen && canManageMasterZona && !isReadOnlyKelas,
    staleTime: 5 * 60 * 1000,
  });

  const { data: jurusanRes } = useQuery({
    queryKey: ['jurusan-list-ekologi-zona'],
    queryFn: () => jurusanApi.getAll({ limit: 100 }),
    enabled: isZonaModalOpen && canManageMasterZona && !isReadOnlyKelas,
    staleTime: 5 * 60 * 1000,
  });

  const gurus = guruRes?.data || [];
  const jurusans = jurusanRes?.data || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['ekologi-zonas'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-inspeksi'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-bank-sampah'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-tanaman'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-aksi'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-rekap'] });
    queryClient.invalidateQueries({ queryKey: ['ekologi-my-portal'] });
  };

  // ── Transaksi Mutations ─────────────────────────────────────────────────────
  const saveInspeksiMut = useMutation({
    mutationFn: () =>
      ekologiApi.upsertInspeksi({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        zona_id: sharedZonaId,
        kelas_id: sharedKelasId || undefined,
        tanggal: sharedTanggal,
        skor_kebersihan: skorKebersihan,
        skor_sanitasi: skorSanitasi,
        skor_air: skorAir,
        skor_energi: skorEnergi,
        catatan: inspeksiCatatan.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Inspeksi zona berhasil disimpan!');
      setInspeksiCatatan('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menyimpan inspeksi'),
  });

  const createSampahMut = useMutation({
    mutationFn: () =>
      ekologiApi.createBankSampah({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        tanggal: sharedTanggal,
        siswa_id: sharedSiswaId || null,
        kelas_id: sharedKelasId,
        jenis_sampah: jenisSampah,
        metode_3r: metode3r,
        berat_kg: Number(beratKg),
        nilai_estimasi_rp: Number(nilaiRp || 0),
        keterangan: sampahKet.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Setoran Bank Sampah 3R berhasil dicatat!');
      setSampahKet('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal mencatat setoran sampah'),
  });

  const deleteSampahMut = useMutation({
    mutationFn: (id: string) => ekologiApi.deleteBankSampah(id),
    onSuccess: () => {
      toast.success('Log Bank Sampah dihapus');
      invalidateAll();
    },
  });

  const createTanamanMut = useMutation({
    mutationFn: () =>
      ekologiApi.createTanaman({
        tahun_pelajaran_id: tahunPelajaranId,
        zona_id: sharedZonaId || null,
        kelas_id: sharedKelasId || null,
        nama_tanaman: namaTanaman.trim(),
        jenis_tanaman: jenisTanaman,
        jumlah: jumlahTanaman,
        tanggal_tanam: sharedTanggal,
      }),
    onSuccess: () => {
      toast.success('Pohon / tanaman berhasil ditambahkan!');
      setNamaTanaman('');
      setJumlahTanaman(1);
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menambah tanaman'),
  });

  const updateKondisiMut = useMutation({
    mutationFn: ({ id, kondisi }: { id: string; kondisi: string }) =>
      ekologiApi.updateTanaman(id, { kondisi_terakhir: kondisi }),
    onSuccess: () => {
      toast.success('Kondisi tanaman diperbarui');
      invalidateAll();
    },
  });

  const deleteTanamanMut = useMutation({
    mutationFn: (id: string) => ekologiApi.deleteTanaman(id),
    onSuccess: () => {
      toast.success('Tanaman dihapus');
      invalidateAll();
    },
  });

  const createAksiMut = useMutation({
    mutationFn: () =>
      ekologiApi.createAksi({
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        siswa_id: sharedSiswaId,
        kelas_id: sharedKelasId || undefined,
        tanggal: sharedTanggal,
        aspek_prlh: aspekPrlh,
        judul_aksi: judulAksi.trim(),
        deskripsi: deskripsiAksi.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Aksi ekologi siswa berhasil dicatat & terverifikasi!');
      setJudulAksi('');
      setDeskripsiAksi('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal mencatat aksi ekologi'),
  });

  // ── Master Zona Mutations ───────────────────────────────────────────────────
  const autoGenMut = useMutation({
    mutationFn: () =>
      ekologiApi.autoGenerateZonas({
        include_bengkel: true,
        include_sarpras: true,
        include_umum_defaults: true,
      }),
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Zona ekologi otomatis disiapkan.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal generate zona'),
  });

  const createZonaMut = useMutation({
    mutationFn: () =>
      ekologiApi.createZona({
        nama_zona: newZonaNama.trim(),
        kategori_zona: newZonaKategori,
        kelas_id: newZonaKelasId || null,
        jurusan_id: newZonaJurusanId || null,
        pic_guru_id: newZonaPicGuruId || null,
      }),
    onSuccess: () => {
      toast.success('Zona ekologi berhasil ditambahkan.');
      setNewZonaNama('');
      setNewZonaPicGuruId('');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menambah zona'),
  });

  const updatePicMut = useMutation({
    mutationFn: ({ id, picGuruId }: { id: string; picGuruId: string | null }) =>
      ekologiApi.updateZona(id, { pic_guru_id: picGuruId }),
    onSuccess: () => {
      toast.success('PIC Guru zona diperbarui.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal memperbarui PIC zona'),
  });

  const deleteZonaMut = useMutation({
    mutationFn: (id: string) => ekologiApi.deleteZona(id),
    onSuccess: () => {
      toast.success('Zona dinonaktifkan.');
      invalidateAll();
    },
  });

  // ── Unified Ledger Aggregation ──────────────────────────────────────────────
  interface UnifiedLedgerEntry {
    uid: string;
    id: string;
    kind: 'INSPEKSI' | 'SAMPAH' | 'TANAMAN' | 'AKSI';
    dateStr: string;
    targetLabel: string;
    subTargetLabel?: string;
    detailTitle: string;
    detailMeta: string;
    rawTanamanKondisi?: string;
  }

  const ledgerEntries = useMemo<UnifiedLedgerEntry[]>(() => {
    const items: UnifiedLedgerEntry[] = [];

    for (const row of inspeksiRows) {
      items.push({
        uid: `INS-${row.id}`,
        id: row.id,
        kind: 'INSPEKSI',
        dateStr: String(row.tanggal).slice(0, 10),
        targetLabel: row.Zona?.nama_zona || '-',
        subTargetLabel: row.Zona?.Kelas?.nama_kelas || row.Zona?.kategori_zona,
        detailTitle: `Skor ${row.skor_total}/100`,
        detailMeta: `Keb ${row.skor_kebersihan} · San ${row.skor_sanitasi} · Air ${row.skor_air} · Ene ${row.skor_energi}${
          row.catatan ? ` — ${row.catatan}` : ''
        }`,
      });
    }

    for (const row of sampahRows) {
      items.push({
        uid: `SMP-${row.id}`,
        id: row.id,
        kind: 'SAMPAH',
        dateStr: String(row.tanggal).slice(0, 10),
        targetLabel: row.Siswa?.nama_siswa || `Kolektif ${row.Kelas?.nama_kelas || ''}`,
        subTargetLabel: row.Kelas?.nama_kelas || '-',
        detailTitle: `${row.berat_kg} kg · +${row.poin_ekologi} poin`,
        detailMeta: `${EKOLOGI_SAMPAH_LABELS[row.jenis_sampah] || row.jenis_sampah} (${row.metode_3r})${
          row.nilai_estimasi_rp ? ` · Rp ${Number(row.nilai_estimasi_rp).toLocaleString('id-ID')}` : ''
        }`,
      });
    }

    for (const t of tanamanRows) {
      items.push({
        uid: `TAN-${t.id}`,
        id: t.id,
        kind: 'TANAMAN',
        dateStr: String(t.tanggal_tanam).slice(0, 10),
        targetLabel: t.Zona?.nama_zona || t.Siswa?.nama_siswa || 'Kebun Sekolah',
        subTargetLabel: t.Siswa?.nama_siswa ? `Pengasuh: ${t.Siswa.nama_siswa}` : t.jenis_tanaman,
        detailTitle: `${t.nama_tanaman} (${t.jumlah})`,
        detailMeta: `Kondisi: ${t.kondisi_terakhir}`,
        rawTanamanKondisi: t.kondisi_terakhir,
      });
    }

    for (const a of aksiRows) {
      const aspekLabel = EKOLOGI_PRLH_OPTIONS.find((o) => o.value === a.aspek_prlh)?.shortLabel || a.aspek_prlh;
      items.push({
        uid: `AKS-${a.id}`,
        id: a.id,
        kind: 'AKSI',
        dateStr: String(a.tanggal).slice(0, 10),
        targetLabel: a.Siswa?.nama_siswa || '-',
        subTargetLabel: a.Kelas?.nama_kelas || '-',
        detailTitle: `${a.judul_aksi} (+${a.poin}p)`,
        detailMeta: aspekLabel,
      });
    }

    return items.sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  }, [inspeksiRows, sampahRows, tanamanRows, aksiRows]);

  const filteredLedger = useMemo(
    () => (ledgerFilter === 'ALL' ? ledgerEntries : ledgerEntries.filter((e) => e.kind === ledgerFilter)),
    [ledgerEntries, ledgerFilter]
  );

  const totalSampahKg = useMemo(
    () => Math.round(sampahRows.reduce((s, r) => s + Number(r.berat_kg || 0), 0) * 100) / 100,
    [sampahRows]
  );

  const totalLiveInspeksi = skorKebersihan + skorSanitasi + skorAir + skorEnergi;
  const showLeftColumn = availableModes.length > 0 || canManageMasterZona;
  const isLoadingLedger = loadingInspeksi || loadingSampah || loadingTanaman || loadingAksi;

  const badgeByKind: Record<UnifiedLedgerEntry['kind'], { label: string; cls: string }> = {
    INSPEKSI: {
      label: 'Inspeksi',
      cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    SAMPAH: {
      label: 'Sampah 3R',
      cls: 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
    },
    TANAMAN: {
      label: 'Tanaman',
      cls: 'bg-lime-100 text-lime-700 dark:bg-lime-950/60 dark:text-lime-300',
    },
    AKSI: {
      label: 'Aksi PRLH',
      cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
    },
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      {/* KIRI: LOKET UNIFIED TRANSAKSI 1-PINTU */}
      {showLeftColumn && (
        <Card
          noPadding
          className="lg:col-span-5 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5"
        >
          {/* Header Loket + Tombol Master Zona */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-emerald-600" />
              <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
                Loket Transaksi Ekologi
              </h4>
            </div>

            {canManageMasterZona && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsZonaModalOpen(true)}
                className="h-7 px-2 text-[11px] font-bold rounded-lg border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 cursor-pointer"
              >
                <MapPin className="w-3 h-3 mr-1" />
                Master Zona ({zonas.length})
              </Button>
            )}
          </div>

          {/* 1. Target Bersama (Diisi 1 Kali untuk Semua Mode) */}
          {availableModes.length > 0 && (
            <>
              <div className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="ekologi-tx-tgl" className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                        Tanggal
                      </label>
                      <button
                        type="button"
                        onClick={() => setSharedTanggal(getTodayLocalYYYYMMDD())}
                        className="text-[10px] font-bold text-emerald-600 hover:underline cursor-pointer"
                      >
                        Hari Ini
                      </button>
                    </div>
                    <input
                      id="ekologi-tx-tgl"
                      type="date"
                      value={sharedTanggal}
                      onChange={(e) => setSharedTanggal(e.target.value)}
                      className="block w-full min-w-0 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    />
                  </div>

                  <div>
                    <label htmlFor="ekologi-tx-kelas" className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Kelas / Rombel
                    </label>
                    <select
                      id="ekologi-tx-kelas"
                      disabled={isReadOnlyKelas}
                      value={sharedKelasId}
                      onChange={(e) => {
                        setSharedKelasId(e.target.value);
                        setSharedSiswaId('');
                      }}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold disabled:opacity-60"
                    >
                      <option value="">-- Umum / Pilih Kelas --</option>
                      {kelasOptions.map((k) => (
                        <option key={k.value} value={k.value}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Target Kontekstual: Zona (Inspeksi/Tanaman) atau Siswa (Sampah/Aksi) */}
                {(activeMode === 'inspeksi' || activeMode === 'tanaman') ? (
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Lokasi / Zona Rawat
                    </label>
                    <select
                      value={sharedZonaId}
                      onChange={(e) => setSharedZonaId(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      {zonas.length === 0 && <option value="">-- Belum ada zona --</option>}
                      {zonas.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.nama_zona} ({z.kategori_zona})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      {activeMode === 'sampah'
                        ? 'Siswa Penyetor (Opsional — Kosongkan bila Kolektif Kelas)'
                        : 'Siswa Pelaksana Aksi (Wajib)'}
                    </label>
                    <select
                      value={sharedSiswaId}
                      onChange={(e) => setSharedSiswaId(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      <option value="">
                        {activeMode === 'sampah' ? '-- Setoran Kolektif Kelas --' : '-- Pilih Siswa --'}
                      </option>
                      {studentList.map((s: any) => (
                        <option key={s.id} value={s.id}>
                          {s.nama_siswa || s.nama} ({s.nis || '-'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* 2. Switcher Jenis Transaksi */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                {availableModes.map((m) => {
                  const Icon = m.icon;
                  const isActive = activeMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActiveMode(m.id)}
                      className={cn(
                        'inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer',
                        isActive
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 3A. FORM INSPEKSI ZONA */}
              {activeMode === 'inspeksi' && canInputInspeksi && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Skor 4 Indikator PRLH (0–25)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                      Total: {totalLiveInspeksi}/100
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: 'Kebersihan', val: skorKebersihan, set: setSkorKebersihan },
                      { label: 'Sanitasi', val: skorSanitasi, set: setSkorSanitasi },
                      { label: 'Hemat Air', val: skorAir, set: setSkorAir },
                      { label: 'Energi', val: skorEnergi, set: setSkorEnergi },
                    ].map((f) => (
                      <div key={f.label}>
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">{f.label}</label>
                        <Input
                          type="number"
                          min={0}
                          max={25}
                          value={f.val}
                          onChange={(e) => f.set(Math.min(25, Math.max(0, Number(e.target.value) || 0)))}
                          className="h-8 text-xs font-bold text-center rounded-lg"
                        />
                      </div>
                    ))}
                  </div>

                  <textarea
                    rows={2}
                    value={inspeksiCatatan}
                    onChange={(e) => setInspeksiCatatan(e.target.value)}
                    placeholder="Catatan temuan inspeksi (opsional)..."
                    className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs resize-none"
                  />

                  <Button
                    type="button"
                    disabled={!sharedZonaId || saveInspeksiMut.isPending}
                    onClick={() => saveInspeksiMut.mutate()}
                    className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                    {saveInspeksiMut.isPending ? 'Menyimpan...' : 'Simpan Nilai Inspeksi'}
                  </Button>
                </div>
              )}

              {/* 3B. FORM BANK SAMPAH 3R */}
              {activeMode === 'sampah' && canManageSampah && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Jenis Sampah
                      </label>
                      <select
                        value={jenisSampah}
                        onChange={(e) => setJenisSampah(e.target.value as EkologiJenisSampah)}
                        className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                      >
                        {(Object.keys(EKOLOGI_SAMPAH_LABELS) as EkologiJenisSampah[]).map((k) => (
                          <option key={k} value={k}>
                            {EKOLOGI_SAMPAH_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Metode 3R
                      </label>
                      <select
                        value={metode3r}
                        onChange={(e) => setMetode3r(e.target.value)}
                        className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                      >
                        <option value="REDUCE">Reduce (Kurangi)</option>
                        <option value="REUSE">Reuse (Guna Ulang)</option>
                        <option value="RECYCLE">Recycle (Daur Ulang)</option>
                        <option value="KOMPOS">Kompos Organik</option>
                        <option value="ECO_ENZYME">Eco-Enzyme</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Berat (kg)
                      </label>
                      <Input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={beratKg}
                        onChange={(e) => setBeratKg(e.target.value)}
                        className="h-8 text-xs font-bold rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Estimasi Nilai (Rp)
                      </label>
                      <Input
                        type="number"
                        min="0"
                        value={nilaiRp}
                        onChange={(e) => setNilaiRp(e.target.value)}
                        className="h-8 text-xs font-bold rounded-lg"
                      />
                    </div>
                  </div>

                  <Input
                    value={sampahKet}
                    onChange={(e) => setSampahKet(e.target.value)}
                    placeholder="Keterangan setoran (opsional)..."
                    className="h-8 text-xs rounded-lg"
                  />

                  <Button
                    type="button"
                    disabled={!sharedKelasId || createSampahMut.isPending}
                    onClick={() => createSampahMut.mutate()}
                    className="w-full h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1.5" />
                    {createSampahMut.isPending ? 'Menyimpan...' : 'Catat Setoran Sampah 3R'}
                  </Button>
                </div>
              )}

              {/* 3C. FORM POHON & KEBUN ASUH */}
              {activeMode === 'tanaman' && canManageTanaman && (
                <div className="space-y-2.5">
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Nama Tanaman / Pohon
                    </label>
                    <Input
                      value={namaTanaman}
                      onChange={(e) => setNamaTanaman(e.target.value)}
                      placeholder="cth. Pohon Mangga / Kangkung Hidroponik"
                      className="h-8 text-xs rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Jenis Tanaman
                      </label>
                      <select
                        value={jenisTanaman}
                        onChange={(e) => setJenisTanaman(e.target.value)}
                        className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                      >
                        <option value="POHON_PELINDUNG">Pohon Pelindung</option>
                        <option value="TOGA">Tanaman Obat (TOGA)</option>
                        <option value="SAYUR_ORGANIK">Sayur Organik</option>
                        <option value="HIDROPONIK">Hidroponik</option>
                        <option value="HIAS">Tanaman Hias</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Jumlah
                      </label>
                      <Input
                        type="number"
                        min={1}
                        value={jumlahTanaman}
                        onChange={(e) => setJumlahTanaman(Math.max(1, Number(e.target.value) || 1))}
                        className="h-8 text-xs font-bold text-center rounded-lg"
                      />
                    </div>
                  </div>

                  <Button
                    type="button"
                    disabled={!namaTanaman.trim() || createTanamanMut.isPending}
                    onClick={() => createTanamanMut.mutate()}
                    className="w-full h-9 rounded-xl bg-lime-600 hover:bg-lime-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1.5" />
                    {createTanamanMut.isPending ? 'Menyimpan...' : 'Simpan Pohon & Kebun Asuh'}
                  </Button>
                </div>
              )}

              {/* 3D. FORM CATAT AKSI LANGSUNG (STAFF AUTO-VERIFIED) */}
              {activeMode === 'aksi' && canCreateAksi && (
                <div className="space-y-2.5">
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Aspek 6 PRLH (PermenLHK P.52/2019)
                    </label>
                    <select
                      value={aspekPrlh}
                      onChange={(e) => setAspekPrlh(e.target.value as EkologiAspekPrlh)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      {EKOLOGI_PRLH_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Input
                    value={judulAksi}
                    onChange={(e) => setJudulAksi(e.target.value)}
                    placeholder="Judul aksi ekologi (cth. Jumat Bersih Drainase Belakang)"
                    className="h-8 text-xs rounded-lg"
                  />

                  <textarea
                    rows={2}
                    value={deskripsiAksi}
                    onChange={(e) => setDeskripsiAksi(e.target.value)}
                    placeholder="Keterangan singkat aksi (opsional)..."
                    className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs resize-none"
                  />

                  <Button
                    type="button"
                    disabled={!sharedSiswaId || !judulAksi.trim() || createAksiMut.isPending}
                    onClick={() => createAksiMut.mutate()}
                    className="w-full h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                    {createAksiMut.isPending ? 'Menyimpan...' : 'Catat & Sah-kan Aksi PRLH'}
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* KANAN: UNIFIED LEDGER / RIWAYAT TRANSAKSI GABUNGAN */}
      <Card
        noPadding
        className={`${showLeftColumn ? 'lg:col-span-7' : 'lg:col-span-12'} p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-extrabold uppercase text-slate-800 dark:text-slate-100">
              Riwayat Transaksi Ekologi Terpadu ({filteredLedger.length})
            </h4>
            {!showLeftColumn && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                Mode Pantau — Transaksi dicatat oleh Tim / Koordinator Ekologi &amp; Sarpras
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-[11px] font-bold text-teal-700 dark:text-teal-300">
              Sampah: {totalSampahKg} kg
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              Inspeksi: {inspeksiRows.length}
            </span>
          </div>
        </div>

        {/* Filter Chip Jenis Transaksi */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'ALL', label: `Semua (${ledgerEntries.length})` },
              { id: 'INSPEKSI', label: `Inspeksi (${inspeksiRows.length})` },
              { id: 'SAMPAH', label: `Sampah 3R (${sampahRows.length})` },
              { id: 'TANAMAN', label: `Tanaman (${tanamanRows.length})` },
              { id: 'AKSI', label: `Aksi Sah (${aksiRows.length})` },
            ] as Array<{ id: LedgerFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setLedgerFilter(f.id)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer',
                ledgerFilter === f.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isLoadingLedger ? (
          <div className="py-10 text-center text-xs text-slate-400">Memuat transaksi ekologi terpadu...</div>
        ) : filteredLedger.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Belum ada transaksi ekologi pada filter &amp; periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-1.5 px-2">Tanggal</th>
                  <th className="py-1.5 px-2">Jenis</th>
                  <th className="py-1.5 px-2">Target / Lokasi</th>
                  <th className="py-1.5 px-2">Rincian Capaian</th>
                  {(canManageSampah || canManageTanaman) && <th className="py-1.5 px-2 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLedger.map((entry) => {
                  const badge = badgeByKind[entry.kind];
                  return (
                    <tr key={entry.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-1.5 px-2 font-mono text-[11px] whitespace-nowrap">{entry.dateStr}</td>
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        <span className={cn('px-2 py-0.5 rounded-md text-[10px] font-extrabold', badge.cls)}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-1.5 px-2">
                        <div className="font-bold text-slate-800 dark:text-slate-100">{entry.targetLabel}</div>
                        {entry.subTargetLabel && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[160px]">{entry.subTargetLabel}</div>
                        )}
                      </td>
                      <td className="py-1.5 px-2">
                        <div className="font-bold text-slate-800 dark:text-slate-100">{entry.detailTitle}</div>
                        <div className="text-[10px] text-slate-500 truncate max-w-[240px]">{entry.detailMeta}</div>
                      </td>
                      {(canManageSampah || canManageTanaman) && (
                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 justify-end">
                            {entry.kind === 'TANAMAN' && canManageTanaman && (
                              <>
                                <select
                                  value={entry.rawTanamanKondisi || 'SEHAT'}
                                  onChange={(e) =>
                                    updateKondisiMut.mutate({ id: entry.id, kondisi: e.target.value })
                                  }
                                  className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold"
                                >
                                  <option value="SEHAT">SEHAT</option>
                                  <option value="PERLU_RAWAT">PERLU_RAWAT</option>
                                  <option value="MATI">MATI</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => deleteTanamanMut.mutate(entry.id)}
                                  className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                                  title="Hapus tanaman"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {entry.kind === 'SAMPAH' && canManageSampah && (
                              <button
                                type="button"
                                onClick={() => deleteSampahMut.mutate(entry.id)}
                                className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                                title="Hapus setoran sampah"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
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

      {/* MODAL MASTER ZONA RAWAT & PIC GURU */}
      {canManageMasterZona && (
        <Modal
          isOpen={isZonaModalOpen}
          onClose={() => setIsZonaModalOpen(false)}
          title={`Master Zona Rawat Ekologi (${zonas.length})`}
          description="Kelola titik pantau kebersihan, bengkel, taman, & sanitasi beserta PIC Guru penanggung jawabnya."
          size="lg"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Sinkronisasi otomatis dari Kelas Aktif, Bengkel Jurusan, Lokasi Sarpras &amp; 4 Zona Inti Adiwiyata.
              </span>
              {!isReadOnlyKelas && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={autoGenMut.isPending}
                  onClick={() => autoGenMut.mutate()}
                  className="h-8 px-3 text-xs font-bold rounded-lg border-emerald-300 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                  {autoGenMut.isPending ? 'Membuat...' : 'Auto-Generate Zona Lengkap'}
                </Button>
              )}
            </div>

            {/* Form Tambah Zona Manual */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
              <Input
                value={newZonaNama}
                onChange={(e) => setNewZonaNama(e.target.value)}
                placeholder="Nama zona baru (cth. Taman Depan)"
                className="sm:col-span-6 h-8 text-xs rounded-lg"
              />
              <select
                value={newZonaKategori}
                onChange={(e) => setNewZonaKategori(e.target.value as any)}
                className="sm:col-span-6 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="KELAS">KELAS</option>
                <option value="TAMAN">TAMAN</option>
                <option value="BENGKEL">BENGKEL</option>
                <option value="SANITASI">SANITASI</option>
                <option value="UMUM">UMUM</option>
              </select>

              {!isReadOnlyKelas && (
                <>
                  <select
                    value={newZonaKelasId}
                    onChange={(e) => setNewZonaKelasId(e.target.value)}
                    className="sm:col-span-4 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">Semua/Non-Kelas</option>
                    {kelasOptions.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newZonaJurusanId}
                    onChange={(e) => setNewZonaJurusanId(e.target.value)}
                    className="sm:col-span-4 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">Semua Jurusan</option>
                    {jurusans.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.singkatan || j.nama}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newZonaPicGuruId}
                    onChange={(e) => setNewZonaPicGuruId(e.target.value)}
                    className="sm:col-span-4 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">-- PIC Guru (Opsional) --</option>
                    {gurus.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.nama_guru}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <Button
                type="button"
                size="sm"
                disabled={!newZonaNama.trim() || createZonaMut.isPending}
                onClick={() => createZonaMut.mutate()}
                className="sm:col-span-12 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Tambah Zona Manual
              </Button>
            </div>

            {/* Daftar Zona */}
            {!loadingZonas && zonas.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1">
                  {['ALL', 'KELAS', 'BENGKEL', 'TAMAN', 'SANITASI', 'UMUM'].map((kat) => (
                    <button
                      key={kat}
                      type="button"
                      onClick={() => setZonaKategoriFilter(kat)}
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[10.5px] font-bold cursor-pointer transition-colors',
                        zonaKategoriFilter === kat
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      )}
                    >
                      {kat === 'ALL'
                        ? `Semua (${zonas.length})`
                        : `${kat} (${zonas.filter((z) => z.kategori_zona === kat).length})`}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {zonas
                    .filter((z) => zonaKategoriFilter === 'ALL' || z.kategori_zona === zonaKategoriFilter)
                    .map((z) => (
                      <div
                        key={z.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 text-[11px]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-extrabold">
                              {z.kategori_zona}
                            </span>
                            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {z.nama_zona}
                            </span>
                            {(z.Kelas?.nama_kelas || z.jurusan_nama) && (
                              <span className="text-[10px] text-slate-500">
                                ({z.Kelas?.nama_kelas || z.jurusan_nama})
                              </span>
                            )}
                          </div>
                        </div>

                        {!isReadOnlyKelas && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              value={z.pic_guru_id || ''}
                              onChange={(e) =>
                                updatePicMut.mutate({ id: z.id, picGuruId: e.target.value || null })
                              }
                              className="h-7 max-w-[160px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px]"
                              title="Tetapkan PIC Guru Zona"
                            >
                              <option value="">PIC: Belum dipilih</option>
                              {gurus.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.nama_guru}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => deleteZonaMut.mutate(z.id)}
                              className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                              title="Nonaktifkan zona"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
