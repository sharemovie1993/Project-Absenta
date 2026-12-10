import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CalendarClock,
  Image as ImageIcon,
  Plus,
  Edit3,
  Trash2,
  Printer,
  MapPin,
  Users,
  CheckCircle2,
  Clock,
  Camera,
  X,
  Lock,
  Loader2,
  Wallet,
  User,
  GraduationCap,
} from 'lucide-react';
import {
  jenisKegiatanMasterApi,
  type JenisKegiatanMaster,
  type EskulJurnalItem,
  type EskulProkerItem,
  type EskulProkerKategori,
  type EskulProkerStatus,
} from '@/api/academic/jenisKegiatanMaster.api';
import { Badge, Button, Input, Modal } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { useConfirm } from '@/providers/ConfirmProvider';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';

export interface EkskulJurnalProkerTabProps {
  eskulList: JenisKegiatanMaster[];
  pembinaList: any[];
  tahunPelajaranId?: string;
  semesterId?: string;
  tpTahun?: string;
  semesterNama?: string;
}

const KATEGORI_LABELS: Record<EskulProkerKategori, string> = {
  LATIHAN_RUTIN: 'Latihan Rutin',
  DIKLAT: 'Diklat / Pelantikan',
  LOMBA: 'Lomba / Festival',
  BAKSOS: 'Bakti Sosial',
  EVENT: 'Event Sekolah',
  LAINNYA: 'Lainnya',
};

const STATUS_META: Record<EskulProkerStatus, { label: string; cls: string }> = {
  RENCANA: {
    label: 'Direncanakan',
    cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
  BERJALAN: {
    label: 'Berjalan',
    cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  TERLAKSANA: {
    label: 'Terlaksana',
    cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  DIBATALKAN: {
    label: 'Dibatalkan',
    cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
};

function formatDateIndo(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toInputDate(iso?: string | null): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/** Kompres gambar di browser agar ringan & cepat disimpan sebagai bukti dokumentasi */
async function compressImageToDataUrl(file: File, maxWidth = 900, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas tidak tersedia'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const EkskulJurnalProkerTab: React.FC<EkskulJurnalProkerTabProps> = React.memo(({
  eskulList,
  pembinaList,
  tahunPelajaranId,
  semesterId,
  tpTahun = '2026/2027',
  semesterNama = '',
}) => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { user } = useAuthStore();

  const roleName = String((user as any)?.role?.name || (user as any)?.roleName || '').toUpperCase();
  const currentGuruId = (user as any)?.guru_profile?.id || (user as any)?.guru_id || null;
  const orgPositions: string[] = Array.isArray((user as any)?.organizational_assignments)
    ? (user as any).organizational_assignments.map((a: any) => String(a?.position?.code || a?.code || '').toUpperCase())
    : [];

  const isPrivilegedManager =
    ['ADMIN', 'SUPERADMIN', 'KEPALA_SEKOLAH', 'KESISWAAN', 'KURIKULUM', 'WAKIL_KURIKULUM'].includes(roleName) ||
    orgPositions.includes('KESISWAAN') ||
    orgPositions.includes('KURIKULUM');

  const myAssignedEskulIds = useMemo(() => {
    const ids = new Set<string>();
    if (currentGuruId) {
      pembinaList.forEach((p: any) => {
        if (p.guru_id === currentGuruId) {
          const eid = p.jenis_kegiatan_id || p.eskul_id;
          if (eid) ids.add(eid);
        }
      });
    }
    if (Array.isArray((user as any)?.organizational_assignments)) {
      (user as any).organizational_assignments.forEach((a: any) => {
        if (String(a?.position?.code || '').toUpperCase() === 'PEMBINA_ESKUL' && a?.jenis_kegiatan_id) {
          ids.add(String(a.jenis_kegiatan_id));
        }
      });
    }
    if (Array.isArray((user as any)?.guru_profile?.pelatih_eskul_ids)) {
      (user as any).guru_profile.pelatih_eskul_ids.forEach((eid: string) => {
        if (eid) ids.add(String(eid));
      });
    }
    return ids;
  }, [pembinaList, currentGuruId, user]);

  const visibleEskuls = useMemo(() => {
    const activeEskuls = (eskulList || []).filter((e) => e.tipe === 'ESKUL' && e.aktif);
    if (isPrivilegedManager) return activeEskuls;
    if (myAssignedEskulIds.size > 0) return activeEskuls.filter((e) => myAssignedEskulIds.has(e.id));
    return activeEskuls;
  }, [eskulList, isPrivilegedManager, myAssignedEskulIds]);

  const [selectedEskulId, setSelectedEskulId] = useState<string>('');
  const [innerTab, setInnerTab] = useState<'jurnal' | 'proker' | 'galeri'>('jurnal');

  // Jurnal modal state
  const [isJurnalModalOpen, setIsJurnalModalOpen] = useState(false);
  const [editingJurnal, setEditingJurnal] = useState<EskulJurnalItem | null>(null);
  const [jTanggal, setJTanggal] = useState(toInputDate());
  const [jMateri, setJMateri] = useState('');
  const [jRingkasan, setJRingkasan] = useState('');
  const [jEvaluasi, setJEvaluasi] = useState('');
  const [jLokasi, setJLokasi] = useState('');
  const [jHadir, setJHadir] = useState<number>(0);
  const [jFotos, setJFotos] = useState<string[]>([]);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  // Proker modal state
  const [isProkerModalOpen, setIsProkerModalOpen] = useState(false);
  const [editingProker, setEditingProker] = useState<EskulProkerItem | null>(null);
  const [pJudul, setPJudul] = useState('');
  const [pKategori, setPKategori] = useState<EskulProkerKategori>('LATIHAN_RUTIN');
  const [pDeskripsi, setPDeskripsi] = useState('');
  const [pMulai, setPMulai] = useState(toInputDate());
  const [pSelesai, setPSelesai] = useState('');
  const [pLokasi, setPLokasi] = useState('');
  const [pPj, setPPj] = useState('');
  const [pBiaya, setPBiaya] = useState<number>(0);
  const [pStatus, setPStatus] = useState<EskulProkerStatus>('RENCANA');
  const [pFoto, setPFoto] = useState<string>('');

  // Print & Lightbox states
  const [isPrintLpjOpen, setIsPrintLpjOpen] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<{ url: string; title: string; date: string; source: string } | null>(null);

  useEffect(() => {
    if (visibleEskuls.length > 0 && !visibleEskuls.some((e) => e.id === selectedEskulId)) {
      setSelectedEskulId(visibleEskuls[0].id);
    }
  }, [visibleEskuls, selectedEskulId]);

  const activeEskul = useMemo(
    () => visibleEskuls.find((e) => e.id === selectedEskulId) || visibleEskuls[0] || null,
    [visibleEskuls, selectedEskulId]
  );

  const activePembinas = useMemo(() => {
    if (!activeEskul) return [];
    return (pembinaList || []).filter((p: any) => (p.jenis_kegiatan_id || p.eskul_id) === activeEskul.id);
  }, [pembinaList, activeEskul]);

  const canEditActiveEskul = useMemo(() => {
    if (!activeEskul) return false;
    if (isPrivilegedManager) return true;
    return myAssignedEskulIds.has(activeEskul.id);
  }, [activeEskul, isPrivilegedManager, myAssignedEskulIds]);

  // Queries
  const { data: jurnalRes, isLoading: loadingJurnal } = useQuery({
    queryKey: ['eskul-jurnal', activeEskul?.id, tahunPelajaranId, semesterId],
    queryFn: () =>
      activeEskul
        ? jenisKegiatanMasterApi.listJurnal(activeEskul.id, {
            ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
            ...(semesterId ? { semester_id: semesterId } : {}),
          })
        : Promise.resolve({ success: true, data: [] }),
    enabled: Boolean(activeEskul?.id),
    staleTime: 30 * 1000,
  });

  const { data: prokerRes, isLoading: loadingProker } = useQuery({
    queryKey: ['eskul-proker', activeEskul?.id, tahunPelajaranId, semesterId],
    queryFn: () =>
      activeEskul
        ? jenisKegiatanMasterApi.listProker(activeEskul.id, {
            ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
            ...(semesterId ? { semester_id: semesterId } : {}),
          })
        : Promise.resolve({ success: true, data: [] }),
    enabled: Boolean(activeEskul?.id),
    staleTime: 30 * 1000,
  });

  const jurnalList = useMemo(() => jurnalRes?.data || [], [jurnalRes]);
  const prokerList = useMemo(() => prokerRes?.data || [], [prokerRes]);

  // Galeri otomatis menghimpun seluruh foto dari Jurnal & Proker
  const galleryItems = useMemo(() => {
    const list: Array<{ url: string; title: string; date: string; source: 'Jurnal Latihan' | 'Program Kerja' }> = [];
    jurnalList.forEach((j) => {
      const fotos = Array.isArray(j.foto_urls) ? j.foto_urls : [];
      fotos.forEach((url) => {
        if (url) list.push({ url, title: j.materi, date: formatDateIndo(j.tanggal), source: 'Jurnal Latihan' });
      });
    });
    prokerList.forEach((p) => {
      if (p.foto_url) {
        list.push({ url: p.foto_url, title: p.judul, date: formatDateIndo(p.tanggal_mulai), source: 'Program Kerja' });
      }
    });
    return list;
  }, [jurnalList, prokerList]);

  // Mutations — Jurnal
  const saveJurnalMutation = useMutation({
    mutationFn: async () => {
      if (!activeEskul) throw new Error('Ekstrakurikuler belum dipilih');
      const payload = {
        tanggal: jTanggal,
        materi: jMateri.trim(),
        ringkasan: jRingkasan.trim() || null,
        catatan_evaluasi: jEvaluasi.trim() || null,
        lokasi: jLokasi.trim() || null,
        jumlah_hadir: Number(jHadir) || 0,
        foto_urls: jFotos,
        tahun_pelajaran_id: tahunPelajaranId || null,
        semester_id: semesterId || null,
      };
      if (editingJurnal) {
        return jenisKegiatanMasterApi.updateJurnal(activeEskul.id, editingJurnal.id, payload);
      }
      return jenisKegiatanMasterApi.createJurnal(activeEskul.id, payload);
    },
    onSuccess: async () => {
      toast.success(editingJurnal ? 'Jurnal latihan diperbarui' : 'Jurnal latihan berhasil dicatat');
      setIsJurnalModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['eskul-jurnal', activeEskul?.id] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan jurnal'),
  });

  const deleteJurnalMutation = useMutation({
    mutationFn: (jurnalId: string) => jenisKegiatanMasterApi.deleteJurnal(activeEskul!.id, jurnalId),
    onSuccess: async () => {
      toast.success('Jurnal latihan dihapus');
      await queryClient.invalidateQueries({ queryKey: ['eskul-jurnal', activeEskul?.id] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghapus jurnal'),
  });

  // Mutations — Proker
  const saveProkerMutation = useMutation({
    mutationFn: async () => {
      if (!activeEskul) throw new Error('Ekstrakurikuler belum dipilih');
      const payload = {
        judul: pJudul.trim(),
        kategori: pKategori,
        deskripsi: pDeskripsi.trim() || null,
        tanggal_mulai: pMulai,
        tanggal_selesai: pSelesai || null,
        lokasi: pLokasi.trim() || null,
        penanggung_jawab: pPj.trim() || null,
        estimasi_biaya: Number(pBiaya) || 0,
        status: pStatus,
        foto_url: pFoto || null,
        tampil_di_siswa: true,
        tahun_pelajaran_id: tahunPelajaranId || null,
        semester_id: semesterId || null,
      };
      if (editingProker) {
        return jenisKegiatanMasterApi.updateProker(activeEskul.id, editingProker.id, payload);
      }
      return jenisKegiatanMasterApi.createProker(activeEskul.id, payload);
    },
    onSuccess: async () => {
      toast.success(editingProker ? 'Program kerja diperbarui' : 'Program kerja ditambahkan');
      setIsProkerModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['eskul-proker', activeEskul?.id] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan program kerja'),
  });

  const quickStatusMutation = useMutation({
    mutationFn: ({ prokerId, status }: { prokerId: string; status: EskulProkerStatus }) =>
      jenisKegiatanMasterApi.updateProker(activeEskul!.id, prokerId, { status }),
    onSuccess: async () => {
      toast.success('Status program kerja diperbarui');
      await queryClient.invalidateQueries({ queryKey: ['eskul-proker', activeEskul?.id] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal memperbarui status'),
  });

  const deleteProkerMutation = useMutation({
    mutationFn: (prokerId: string) => jenisKegiatanMasterApi.deleteProker(activeEskul!.id, prokerId),
    onSuccess: async () => {
      toast.success('Program kerja dihapus');
      await queryClient.invalidateQueries({ queryKey: ['eskul-proker', activeEskul?.id] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menghapus program kerja'),
  });

  // Modal openers
  const openCreateJurnal = useCallback(() => {
    setEditingJurnal(null);
    setJTanggal(toInputDate());
    setJMateri('');
    setJRingkasan('');
    setJEvaluasi('');
    setJLokasi('');
    setJHadir(0);
    setJFotos([]);
    setIsJurnalModalOpen(true);
  }, []);

  const openEditJurnal = useCallback((item: EskulJurnalItem) => {
    setEditingJurnal(item);
    setJTanggal(toInputDate(item.tanggal));
    setJMateri(item.materi || '');
    setJRingkasan(item.ringkasan || '');
    setJEvaluasi(item.catatan_evaluasi || '');
    setJLokasi(item.lokasi || '');
    setJHadir(item.jumlah_hadir || 0);
    setJFotos(Array.isArray(item.foto_urls) ? item.foto_urls : []);
    setIsJurnalModalOpen(true);
  }, []);

  const openCreateProker = useCallback(() => {
    setEditingProker(null);
    setPJudul('');
    setPKategori('LATIHAN_RUTIN');
    setPDeskripsi('');
    setPMulai(toInputDate());
    setPSelesai('');
    setPLokasi('');
    setPPj('');
    setPBiaya(0);
    setPStatus('RENCANA');
    setPFoto('');
    setIsProkerModalOpen(true);
  }, []);

  const openEditProker = useCallback((item: EskulProkerItem) => {
    setEditingProker(item);
    setPJudul(item.judul || '');
    setPKategori(item.kategori || 'LATIHAN_RUTIN');
    setPDeskripsi(item.deskripsi || '');
    setPMulai(toInputDate(item.tanggal_mulai));
    setPSelesai(item.tanggal_selesai ? toInputDate(item.tanggal_selesai) : '');
    setPLokasi(item.lokasi || '');
    setPPj(item.penanggung_jawab || '');
    setPBiaya(item.estimasi_biaya || 0);
    setPStatus(item.status || 'RENCANA');
    setPFoto(item.foto_url || '');
    setIsProkerModalOpen(true);
  }, []);

  const handleJurnalPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    if (jFotos.length + files.length > 6) {
      toast.error('Maksimal 6 foto dokumentasi per jurnal');
      return;
    }
    try {
      setIsUploadingPhoto(true);
      const compressed = await Promise.all(files.map((f) => compressImageToDataUrl(f)));
      setJFotos((prev) => [...prev, ...compressed].slice(0, 6));
    } catch (err: any) {
      toast.error(err?.message || 'Gagal memproses foto');
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleProkerPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingPhoto(true);
      const compressed = await compressImageToDataUrl(file);
      setPFoto(compressed);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal memproses foto');
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = '';
    }
  };

  if (visibleEskuls.length === 0) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
        <BookOpen className="w-8 h-8 mx-auto text-slate-400" />
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Belum Ada Ekstrakurikuler Aktif</h3>
        <p className="text-xs text-slate-500">
          Pastikan ekstrakurikuler sudah terdaftar pada Master Jenis Kegiatan (tipe ESKUL).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full max-w-full min-w-0 pb-12 animate-in fade-in duration-200">
      {/* 1. Header & Eskul Switcher (Isolasi Ketat Per Eskul) */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Jurnal Latihan, Program Kerja &amp; Dokumentasi
            </span>
            {!isPrivilegedManager && (
              <Badge variant="outline" className="text-[10px] border-emerald-200 text-emerald-700 dark:text-emerald-300">
                <Lock size={10} className="mr-1" />
                Terisolasi Per Eskul
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPrintLpjOpen(true)}
              className="h-7 px-2.5 text-xs font-bold"
            >
              <Printer size={12} className="mr-1" />
              Cetak LPJ
            </Button>
            {canEditActiveEskul && innerTab !== 'galeri' && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={innerTab === 'jurnal' ? openCreateJurnal : openCreateProker}
                className="h-7 px-2.5 text-xs font-bold"
              >
                <Plus size={12} className="mr-1" />
                {innerTab === 'jurnal' ? 'Catat Jurnal' : 'Tambah Proker'}
              </Button>
            )}
          </div>
        </div>

        {/* Eskul Selector Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {visibleEskuls.map((e) => {
            const isSelected = e.id === activeEskul?.id;
            const jurKode = e.Jurusan?.kode || e.Jurusan?.singkatan;
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => setSelectedEskulId(e.id)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 border',
                  isSelected
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                )}
              >
                <span>{e.nama}</span>
                {jurKode && (
                  <span className={cn('text-[9px] px-1.5 rounded font-black', isSelected ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700')}>
                    {jurKode}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Inner Segmented Sub-tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setInnerTab('jurnal')}
            className={cn(
              'py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all',
              innerTab === 'jurnal'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            )}
          >
            <BookOpen size={13} />
            <span>Jurnal ({jurnalList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setInnerTab('proker')}
            className={cn(
              'py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all',
              innerTab === 'proker'
                ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            )}
          >
            <CalendarClock size={13} />
            <span>Proker &amp; Agenda ({prokerList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setInnerTab('galeri')}
            className={cn(
              'py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all',
              innerTab === 'galeri'
                ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            )}
          >
            <ImageIcon size={13} />
            <span>Galeri ({galleryItems.length})</span>
          </button>
        </div>
      </div>

      {/* 2. KONTEN SUB-TAB */}
      {innerTab === 'jurnal' && (
        <div className="space-y-3">
          {loadingJurnal ? (
            <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-indigo-500" /></div>
          ) : jurnalList.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-center space-y-2">
              <BookOpen className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Belum ada catatan jurnal latihan untuk {activeEskul?.nama}
              </p>
              <p className="text-xs text-slate-500">
                Catat materi pertemuan, kehadiran, evaluasi, dan foto dokumentasi sebagai bukti LPJ kegiatan.
              </p>
              {canEditActiveEskul && (
                <Button type="button" variant="primary" size="sm" onClick={openCreateJurnal} className="mt-2">
                  <Plus size={14} className="mr-1" />
                  Catat Jurnal Pertama
                </Button>
              )}
            </div>
          ) : (
            jurnalList.map((item) => {
              const fotos = Array.isArray(item.foto_urls) ? item.foto_urls : [];
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800">
                          {formatDateIndo(item.tanggal)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                          <Users size={11} /> {item.jumlah_hadir} Hadir
                        </span>
                        {item.lokasi && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                            <MapPin size={11} /> {item.lokasi}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">{item.materi}</h4>
                      {item.ringkasan && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                          {item.ringkasan}
                        </p>
                      )}
                      {item.catatan_evaluasi && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60 px-2.5 py-1.5 rounded-lg">
                          <strong>Evaluasi:</strong> {item.catatan_evaluasi}
                        </p>
                      )}
                    </div>

                    {canEditActiveEskul && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditJurnal(item)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                          title="Edit Jurnal"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Hapus Jurnal Latihan?',
                              message: `Jurnal "${item.materi}" (${formatDateIndo(item.tanggal)}) akan dihapus permanen.`,
                              confirmText: 'Ya, Hapus',
                              cancelText: 'Batal',
                              style: 'danger',
                            });
                            if (ok) deleteJurnalMutation.mutate(item.id);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Hapus Jurnal"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>

                  {fotos.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {fotos.map((url, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setLightboxItem({
                              url,
                              title: item.materi,
                              date: formatDateIndo(item.tanggal),
                              source: 'Jurnal Latihan',
                            })
                          }
                          className="aspect-square rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-indigo-500 cursor-pointer"
                        >
                          <img src={url} alt={item.materi} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {innerTab === 'proker' && (
        <div className="space-y-3">
          {loadingProker ? (
            <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
          ) : prokerList.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-center space-y-2">
              <CalendarClock className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Belum ada Program Kerja &amp; Agenda untuk {activeEskul?.nama}
              </p>
              <p className="text-xs text-slate-500">
                Susun agenda Diklat, Lomba, Baksos, atau Event sekolah lengkap dengan penanggung jawab dan progresnya.
              </p>
              {canEditActiveEskul && (
                <Button type="button" variant="primary" size="sm" onClick={openCreateProker} className="mt-2">
                  <Plus size={14} className="mr-1" />
                  Tambah Program Kerja
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {prokerList.map((item) => {
                const stMeta = STATUS_META[item.status] || STATUS_META.RENCANA;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                            {KATEGORI_LABELS[item.kategori] || item.kategori}
                          </span>
                          <span className={cn('px-2 py-0.5 rounded-md text-[10px] font-black border', stMeta.cls)}>
                            {stMeta.label}
                          </span>
                        </div>
                        {canEditActiveEskul && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditProker(item)}
                              className="p-1 rounded-lg text-slate-400 hover:text-indigo-600 cursor-pointer"
                              title="Edit Proker"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: 'Hapus Program Kerja?',
                                  message: `Program kerja "${item.judul}" akan dihapus permanen.`,
                                  confirmText: 'Ya, Hapus',
                                  cancelText: 'Batal',
                                  style: 'danger',
                                });
                                if (ok) deleteProkerMutation.mutate(item.id);
                              }}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Hapus Proker"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>

                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">{item.judul}</h4>
                      {item.deskripsi && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">{item.deskripsi}</p>
                      )}

                      <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={11} />
                          {formatDateIndo(item.tanggal_mulai)}
                          {item.tanggal_selesai ? ` – ${formatDateIndo(item.tanggal_selesai)}` : ''}
                        </span>
                        {item.lokasi && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin size={11} /> {item.lokasi}
                          </span>
                        )}
                        {item.penanggung_jawab && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <User size={11} /> PJ: {item.penanggung_jawab}
                          </span>
                        )}
                        {item.estimasi_biaya > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Wallet size={11} /> Rp {item.estimasi_biaya.toLocaleString('id-ID')}
                          </span>
                        )}
                      </div>
                    </div>

                    {canEditActiveEskul && item.status !== 'TERLAKSANA' && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-1.5">
                        {item.status === 'RENCANA' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => quickStatusMutation.mutate({ prokerId: item.id, status: 'BERJALAN' })}
                            className="h-7 text-[11px] font-bold"
                          >
                            Tandai Berjalan
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => quickStatusMutation.mutate({ prokerId: item.id, status: 'TERLAKSANA' })}
                          className="h-7 text-[11px] font-bold text-emerald-700 border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100"
                        >
                          <CheckCircle2 size={12} className="mr-1" />
                          Tandai Terlaksana
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {innerTab === 'galeri' && (
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          {galleryItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <ImageIcon className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Belum ada foto dokumentasi untuk {activeEskul?.nama}
              </p>
              <p className="text-xs text-slate-500">
                Foto yang diunggah saat mencatat Jurnal Latihan atau Program Kerja otomatis muncul di galeri ini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {galleryItems.map((g, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setLightboxItem(g)}
                  className="group relative aspect-video rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 text-left cursor-pointer"
                >
                  <img
                    src={g.url}
                    alt={g.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 text-white">
                    <p className="text-[11px] font-bold line-clamp-1">{g.title}</p>
                    <p className="text-[9px] text-white/80">
                      {g.date} • {g.source}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Modal Catat / Edit Jurnal Latihan */}
      <Modal
        isOpen={isJurnalModalOpen}
        onClose={() => setIsJurnalModalOpen(false)}
        title={`${editingJurnal ? 'Edit' : 'Catat'} Jurnal Latihan — ${activeEskul?.nama || ''}`}
        size="lg"
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Tanggal *</label>
              <Input type="date" value={jTanggal} onChange={(e) => setJTanggal(e.target.value)} className="h-9 text-xs font-bold rounded-xl" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Jumlah Hadir</label>
              <Input type="number" min={0} value={jHadir} onChange={(e) => setJHadir(Number(e.target.value))} className="h-9 text-xs font-bold rounded-xl" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Lokasi</label>
              <Input value={jLokasi} onChange={(e) => setJLokasi(e.target.value)} placeholder="Lapangan / Lab..." className="h-9 text-xs font-bold rounded-xl" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-slate-500">Materi / Topik Latihan *</label>
            <Input value={jMateri} onChange={(e) => setJMateri(e.target.value)} placeholder="Contoh: PBB Dasar & Formasi Barisan..." className="h-9 text-xs font-bold rounded-xl" />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-slate-500">Ringkasan Kegiatan</label>
            <textarea
              value={jRingkasan}
              onChange={(e) => setJRingkasan(e.target.value)}
              rows={3}
              placeholder="Uraikan jalannya latihan..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-slate-500">Catatan Evaluasi / Kendala</label>
            <Input value={jEvaluasi} onChange={(e) => setJEvaluasi(e.target.value)} placeholder="Opsional: kendala alat, tindak lanjut minggu depan..." className="h-9 text-xs rounded-xl" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase text-slate-500">Foto Dokumentasi (Maks. 6)</label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer border border-indigo-200 dark:border-indigo-800">
                <Camera size={12} />
                <span>{isUploadingPhoto ? 'Memproses...' : 'Unggah Foto'}</span>
                <input type="file" accept="image/*" multiple onChange={handleJurnalPhotoUpload} className="hidden" disabled={isUploadingPhoto} />
              </label>
            </div>
            {jFotos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {jFotos.map((url, idx) => (
                  <div key={idx} className="relative aspect-square rounded-lg overflow-hidden border border-slate-200">
                    <img src={url} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setJFotos((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsJurnalModalOpen(false)}>Batal</Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saveJurnalMutation.isPending || !jMateri.trim()}
              onClick={() => saveJurnalMutation.mutate()}
            >
              {saveJurnalMutation.isPending ? 'Menyimpan...' : 'Simpan Jurnal'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* 4. Modal Tambah / Edit Program Kerja */}
      <Modal
        isOpen={isProkerModalOpen}
        onClose={() => setIsProkerModalOpen(false)}
        title={`${editingProker ? 'Edit' : 'Tambah'} Program Kerja — ${activeEskul?.nama || ''}`}
        size="lg"
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Judul Program / Agenda *</label>
              <Input value={pJudul} onChange={(e) => setPJudul(e.target.value)} placeholder="Contoh: Pelantikan Anggota Baru..." className="h-9 text-xs font-bold rounded-xl" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Kategori</label>
              <select
                value={pKategori}
                onChange={(e) => setPKategori(e.target.value as EskulProkerKategori)}
                className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold"
              >
                {Object.entries(KATEGORI_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Tanggal Mulai *</label>
              <Input type="date" value={pMulai} onChange={(e) => setPMulai(e.target.value)} className="h-9 text-xs font-bold rounded-xl" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Tanggal Selesai</label>
              <Input type="date" value={pSelesai} onChange={(e) => setPSelesai(e.target.value)} className="h-9 text-xs font-bold rounded-xl" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Status</label>
              <select
                value={pStatus}
                onChange={(e) => setPStatus(e.target.value as EskulProkerStatus)}
                className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold"
              >
                {Object.entries(STATUS_META).map(([k, m]) => (
                  <option key={k} value={k}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Lokasi</label>
              <Input value={pLokasi} onChange={(e) => setPLokasi(e.target.value)} placeholder="Kampus / Bumi Perkemahan..." className="h-9 text-xs rounded-xl" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Penanggung Jawab</label>
              <Input value={pPj} onChange={(e) => setPPj(e.target.value)} placeholder="Nama Ketua / Seksi..." className="h-9 text-xs rounded-xl" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-500">Estimasi Biaya (Rp)</label>
              <Input type="number" min={0} value={pBiaya} onChange={(e) => setPBiaya(Number(e.target.value))} className="h-9 text-xs font-bold rounded-xl" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-slate-500">Deskripsi / Tujuan</label>
            <textarea
              value={pDeskripsi}
              onChange={(e) => setPDeskripsi(e.target.value)}
              rows={3}
              placeholder="Tujuan, sasaran peserta, dan rincian kegiatan..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer">
              <Camera size={12} />
              <span>{pFoto ? 'Ganti Foto Poster / Bukti' : 'Unggah Foto Poster / Bukti'}</span>
              <input type="file" accept="image/*" onChange={handleProkerPhotoUpload} className="hidden" disabled={isUploadingPhoto} />
            </label>
            {pFoto && (
              <button type="button" onClick={() => setPFoto('')} className="text-xs text-rose-600 font-bold cursor-pointer">
                Hapus Foto
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsProkerModalOpen(false)}>Batal</Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saveProkerMutation.isPending || !pJudul.trim()}
              onClick={() => saveProkerMutation.mutate()}
            >
              {saveProkerMutation.isPending ? 'Menyimpan...' : 'Simpan Program Kerja'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* 5. Modal Cetak LPJ Jurnal & Proker */}
      <Modal
        isOpen={isPrintLpjOpen}
        onClose={() => setIsPrintLpjOpen(false)}
        title={`Pratinjau Cetak LPJ — ${activeEskul?.nama || ''}`}
        size="xl"
      >
        <div className="space-y-4">
          <div className="p-6 bg-white text-slate-900 rounded-xl border border-slate-200 space-y-5 max-h-[65vh] overflow-y-auto">
            <div className="text-center border-b-2 border-slate-900 pb-3">
              <h2 className="text-base font-black uppercase">
                LAPORAN KEGIATAN &amp; PROGRAM KERJA EKSTRAKURIKULER {activeEskul?.nama?.toUpperCase()}
              </h2>
              <p className="text-xs text-slate-600 font-semibold">
                Tahun Pelajaran {tpTahun} {semesterNama ? `• ${semesterNama}` : ''}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pembina: {activePembinas.length > 0 ? activePembinas.map((p: any) => p.nama_guru).join(', ') : '-'}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-black uppercase mb-2">A. Rekap Jurnal Latihan ({jurnalList.length} Pertemuan)</h3>
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 p-1.5 text-left w-8">No</th>
                    <th className="border border-slate-300 p-1.5 text-left w-28">Tanggal</th>
                    <th className="border border-slate-300 p-1.5 text-left">Materi &amp; Ringkasan</th>
                    <th className="border border-slate-300 p-1.5 text-center w-16">Hadir</th>
                  </tr>
                </thead>
                <tbody>
                  {jurnalList.length === 0 ? (
                    <tr><td colSpan={4} className="border border-slate-300 p-2 text-center text-slate-400">Belum ada jurnal</td></tr>
                  ) : (
                    jurnalList.map((j, i) => (
                      <tr key={j.id}>
                        <td className="border border-slate-300 p-1.5">{i + 1}</td>
                        <td className="border border-slate-300 p-1.5">{formatDateIndo(j.tanggal)}</td>
                        <td className="border border-slate-300 p-1.5">
                          <div className="font-bold">{j.materi}</div>
                          {j.ringkasan && <div className="text-[11px] text-slate-600">{j.ringkasan}</div>}
                        </td>
                        <td className="border border-slate-300 p-1.5 text-center font-bold">{j.jumlah_hadir}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-xs font-black uppercase mb-2">B. Program Kerja &amp; Agenda ({prokerList.length} Kegiatan)</h3>
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 p-1.5 text-left w-8">No</th>
                    <th className="border border-slate-300 p-1.5 text-left">Nama Program</th>
                    <th className="border border-slate-300 p-1.5 text-left w-28">Jadwal</th>
                    <th className="border border-slate-300 p-1.5 text-left w-24">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {prokerList.length === 0 ? (
                    <tr><td colSpan={4} className="border border-slate-300 p-2 text-center text-slate-400">Belum ada proker</td></tr>
                  ) : (
                    prokerList.map((p, i) => (
                      <tr key={p.id}>
                        <td className="border border-slate-300 p-1.5">{i + 1}</td>
                        <td className="border border-slate-300 p-1.5 font-bold">{p.judul}</td>
                        <td className="border border-slate-300 p-1.5">{formatDateIndo(p.tanggal_mulai)}</td>
                        <td className="border border-slate-300 p-1.5">{STATUS_META[p.status]?.label || p.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsPrintLpjOpen(false)}>Tutup</Button>
            <Button type="button" variant="primary" size="sm" onClick={() => window.print()}>
              <Printer size={14} className="mr-1.5" />
              Cetak / Simpan PDF
            </Button>
          </div>
        </div>
      </Modal>

      {/* 6. Lightbox Preview Foto */}
      <Modal
        isOpen={Boolean(lightboxItem)}
        onClose={() => setLightboxItem(null)}
        title={lightboxItem ? `${lightboxItem.title} (${lightboxItem.date})` : ''}
        size="lg"
      >
        {lightboxItem && (
          <div className="space-y-2">
            <img src={lightboxItem.url} alt={lightboxItem.title} className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-950" />
            <p className="text-xs text-slate-500 text-center">
              Sumber: {lightboxItem.source} • {lightboxItem.date}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
});

EkskulJurnalProkerTab.displayName = 'EkskulJurnalProkerTab';
