import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Crown,
  UserCheck,
  FileText,
  Wallet,
  Sparkles,
  ShieldCheck,
  Megaphone,
  Wrench,
  Edit3,
  RotateCcw,
  Users,
  GitBranch,
  ListTree,
  Printer,
  Check,
  Loader2,
  GraduationCap,
  Lock,
  Award,
  Plus,
  Trash2,
  Upload,
  Image as ImageIcon,
} from 'lucide-react';
import {
  jenisKegiatanMasterApi,
  type JenisKegiatanMaster,
  type EskulPengurusPosition,
} from '@/api/academic/jenisKegiatanMaster.api';
import {
  getGuruPickerList,
  addPembinaKegiatanEskul,
  removePembinaKegiatanEskul,
  type PembinaKegiatanEskulItem,
} from '@/api/attendance/pembinaKegiatanEskul.api';
import { getAssignmentFlagsForPosition, getFlagLabel } from '@/config/assignmentFlags';
import { syncStrukturCache } from '@/helpers/strukturQuerySync';
import { Badge, Button, Input, Modal, SearchableSelect } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import toast from 'react-hot-toast';

export interface EkskulStrukturTabProps {
  eskulList: JenisKegiatanMaster[];
  anggotaList: any[];
  pembinaList: any[];
  tahunPelajaranId?: string;
  tpTahun?: string;
  initialEskulId?: string;
}

const DEFAULT_PELATIH_POSITION: EskulPengurusPosition = {
  id: 'pelatih',
  roleTitle: 'Pelatih Ekstrakurikuler',
  roleCode: 'PELATIH',
  category: 'PELATIH',
  description: 'Pelatih / instruktur teknis latihan (bisa eksternal, alumni, maupun guru internal)',
  assignedStudentIds: [],
  assignedStudentNames: [],
  maxPersons: 3,
};

const DEFAULT_ESKUL_POSITIONS: EskulPengurusPosition[] = [
  DEFAULT_PELATIH_POSITION,
  {
    id: 'ketua',
    roleTitle: 'Ketua Umum',
    roleCode: 'KETUA',
    category: 'PIMPINAN',
    description: 'Penanggung jawab utama organisasi & koordinator seluruh kegiatan eskul (bisa 2 untuk Ketua Putra & Putri)',
    assignedStudentIds: [],
    assignedStudentNames: ['(Belum Ditentukan)'],
    maxPersons: 2,
  },
  {
    id: 'wakil_ketua',
    roleTitle: 'Wakil Ketua',
    roleCode: 'WAKIL_KETUA',
    category: 'PIMPINAN',
    description: 'Pendamping ketua & koordinator operasional harian latihan',
    assignedStudentIds: [],
    assignedStudentNames: ['(Belum Ditentukan)'],
    maxPersons: 1,
  },
  {
    id: 'sekretaris',
    roleTitle: 'Sekretaris',
    roleCode: 'SEKRETARIS',
    category: 'ADMINISTRASI',
    description: 'Pengelola presensi, surat-menyurat, arsip & notulensi kegiatan',
    assignedStudentIds: [],
    assignedStudentNames: ['Sekretaris 1', 'Sekretaris 2'],
    maxPersons: 2,
  },
  {
    id: 'bendahara',
    roleTitle: 'Bendahara',
    roleCode: 'BENDAHARA',
    category: 'KEUANGAN',
    description: 'Pengelola kas organisasi, iuran kegiatan & laporan keuangan',
    assignedStudentIds: [],
    assignedStudentNames: ['Bendahara 1', 'Bendahara 2'],
    maxPersons: 2,
  },
  {
    id: 'seksi_kegiatan',
    roleTitle: 'Seksi Kegiatan & Latihan',
    roleCode: 'SEKSI_KEGIATAN',
    category: 'SEKSI',
    description: 'Penyusun materi latihan rutin, jadwal event & lomba',
    assignedStudentIds: [],
    assignedStudentNames: ['(Belum Ditentukan)'],
    maxPersons: 2,
  },
  {
    id: 'seksi_perlengkapan',
    roleTitle: 'Seksi Perlengkapan & Logistik',
    roleCode: 'SEKSI_PERLENGKAPAN',
    category: 'SEKSI',
    description: 'Pengelola inventaris alat, atribut & sarana latihan',
    assignedStudentIds: [],
    assignedStudentNames: ['(Belum Ditentukan)'],
    maxPersons: 2,
  },
  {
    id: 'seksi_humas',
    roleTitle: 'Seksi Humas & Dokumentasi',
    roleCode: 'SEKSI_HUMAS',
    category: 'SEKSI',
    description: 'Publikasi mading, dokumentasi foto/video & komunikasi anggota',
    assignedStudentIds: [],
    assignedStudentNames: ['(Belum Ditentukan)'],
    maxPersons: 2,
  },
  {
    id: 'seksi_kaderisasi',
    roleTitle: 'Seksi Kaderisasi & Disiplin',
    roleCode: 'SEKSI_KADERISASI',
    category: 'SEKSI',
    description: 'Pembinaan anggota baru, tata tertib & kekompakan tim',
    assignedStudentIds: [],
    assignedStudentNames: ['(Belum Ditentukan)'],
    maxPersons: 2,
  },
];

const cloneDefaults = (): EskulPengurusPosition[] =>
  DEFAULT_ESKUL_POSITIONS.map((p) => ({
    ...p,
    assignedStudentIds: [...p.assignedStudentIds],
    assignedStudentNames: [...p.assignedStudentNames],
  }));

export const EkskulStrukturTab: React.FC<EkskulStrukturTabProps> = React.memo(({
  eskulList,
  anggotaList,
  pembinaList,
  tahunPelajaranId,
  tpTahun = '2026/2027',
  initialEskulId,
}) => {
  const queryClient = useQueryClient();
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

  // Daftar eskul yang dibina oleh guru login (isolasi ketat antar-eskul)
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

  // Isolasi Eskul: Pembina hanya melihat eskul binaannya; Admin/Kesiswaan dapat memilih semua eskul aktif
  const visibleEskuls = useMemo(() => {
    const activeEskuls = (eskulList || []).filter((e) => e.tipe === 'ESKUL' && e.aktif);
    if (isPrivilegedManager) return activeEskuls;
    if (myAssignedEskulIds.size > 0) {
      return activeEskuls.filter((e) => myAssignedEskulIds.has(e.id));
    }
    return activeEskuls;
  }, [eskulList, isPrivilegedManager, myAssignedEskulIds]);

  const [selectedEskulId, setSelectedEskulId] = useState<string>(initialEskulId || '');

  useEffect(() => {
    if (initialEskulId && visibleEskuls.some((e) => e.id === initialEskulId)) {
      setSelectedEskulId(initialEskulId);
    }
  }, [initialEskulId, visibleEskuls]);
  const [viewMode, setViewMode] = useState<'diagram' | 'list'>('diagram');
  const [editingPos, setEditingPos] = useState<EskulPengurusPosition | null>(null);
  const [editRoleTitle, setEditRoleTitle] = useState('');
  const [selectedIdsDraft, setSelectedIdsDraft] = useState<string[]>([]);
  const [pelatihNamesDraft, setPelatihNamesDraft] = useState<string[]>(['']);
  const [pelatihGuruIdsDraft, setPelatihGuruIdsDraft] = useState<Array<string | null>>([null]);
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [isPembinaModalOpen, setIsPembinaModalOpen] = useState(false);
  const [pembinaGuruIdDraft, setPembinaGuruIdDraft] = useState('');
  const [pembinaFlagDraft, setPembinaFlagDraft] = useState('');
  const [pembinaCustomTitleDraft, setPembinaCustomTitleDraft] = useState('');

  const pembinaFlags = useMemo(() => getAssignmentFlagsForPosition('PEMBINA_ESKUL'), []);

  const getPembinaRoleLabel = useCallback((pb: PembinaKegiatanEskulItem): string => {
    if (pb.custom_title?.trim()) return pb.custom_title.trim();
    const flagLabel = pb.assignment_flag ? getFlagLabel('PEMBINA_ESKUL', pb.assignment_flag) : null;
    if (flagLabel) return flagLabel;
    return pb.is_leader ? 'Pembina Utama' : 'Pembina Ekstrakurikuler';
  }, []);

  const { data: guruPickerList = [] } = useQuery({
    queryKey: ['eskul-struktur-guru-picker'],
    queryFn: () => getGuruPickerList(),
    enabled: editingPos?.category === 'PELATIH' || isPembinaModalOpen,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (visibleEskuls.length > 0 && !visibleEskuls.some((e) => e.id === selectedEskulId)) {
      setSelectedEskulId(visibleEskuls[0].id);
    }
  }, [visibleEskuls, selectedEskulId]);

  const activeEskul = useMemo(
    () => visibleEskuls.find((e) => e.id === selectedEskulId) || visibleEskuls[0] || null,
    [visibleEskuls, selectedEskulId]
  );

  // Isolasi Pembina & Anggota HANYA untuk eskul yang sedang aktif dipilih
  // (assignment_flag PELATIH_ESKUL ditampilkan khusus pada kartu Level 1B Pelatih agar tidak duplikat)
  const activePembinas = useMemo(() => {
    if (!activeEskul) return [];
    return (pembinaList || []).filter(
      (p: any) =>
        (p.jenis_kegiatan_id || p.eskul_id) === activeEskul.id &&
        p.assignment_flag !== 'PELATIH_ESKUL'
    );
  }, [pembinaList, activeEskul]);

  const activeMembers = useMemo(() => {
    if (!activeEskul) return [];
    return (anggotaList || []).filter((a: any) => (a.jenis_kegiatan_id || a.eskul_id) === activeEskul.id);
  }, [anggotaList, activeEskul]);

  const canEditActiveEskul = useMemo(() => {
    if (!activeEskul) return false;
    if (isPrivilegedManager) return true;
    return myAssignedEskulIds.has(activeEskul.id);
  }, [activeEskul, isPrivilegedManager, myAssignedEskulIds]);

  // Fetch struktur organisasi terisolasi per Eskul & per Tahun Pelajaran dari backend DB
  const { data: strukturRes, isLoading: isLoadingStruktur } = useQuery({
    queryKey: ['eskul-struktur-organisasi', activeEskul?.id, tahunPelajaranId],
    queryFn: () =>
      activeEskul ? jenisKegiatanMasterApi.getStrukturOrganisasi(activeEskul.id, tahunPelajaranId) : Promise.resolve(null),
    enabled: Boolean(activeEskul?.id),
    staleTime: 30 * 1000,
  });

  const positions: EskulPengurusPosition[] = useMemo(() => {
    const saved = strukturRes?.data?.positions;
    if (Array.isArray(saved) && saved.length > 0) {
      const hasPelatih = saved.some((p) => p.roleCode === 'PELATIH' || p.category === 'PELATIH');
      return hasPelatih ? saved : [{ ...DEFAULT_PELATIH_POSITION, assignedStudentIds: [], assignedStudentNames: [] }, ...saved];
    }
    return cloneDefaults();
  }, [strukturRes]);

  const saveMutation = useMutation({
    mutationFn: (nextPositions: EskulPengurusPosition[]) => {
      if (!activeEskul) throw new Error('Ekstrakurikuler belum dipilih');
      return jenisKegiatanMasterApi.updateStrukturOrganisasi(activeEskul.id, nextPositions, tahunPelajaranId);
    },
    onSuccess: async () => {
      toast.success(`Struktur organisasi ${activeEskul?.nama || 'eskul'} berhasil disimpan`);
      await syncStrukturCache(queryClient);
      setEditingPos(null);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan struktur organisasi');
    },
  });

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const invalidateEskulLogoQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['ekskul-jenis-kegiatan'] }),
      queryClient.invalidateQueries({ queryKey: ['jenis-kegiatan-master'] }),
      queryClient.invalidateQueries({ queryKey: ['public-portal-calendar-ekskul'] }),
      queryClient.invalidateQueries({ queryKey: ['public-portal-eskul-detail'] }),
      queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['action-hub'] }),
    ]);
  }, [queryClient]);

  const uploadLogoMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!activeEskul) throw new Error('Ekstrakurikuler belum dipilih');
      const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      if (!allowed.includes(file.type.toLowerCase())) {
        throw new Error('Format logo harus PNG, JPG, atau WebP');
      }
      if (file.size > 4 * 1024 * 1024) {
        throw new Error('Ukuran file terlalu besar (maksimal 4 MB sebelum kompresi)');
      }

      const dataUrl: string = await new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 512;
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              if (width >= height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              URL.revokeObjectURL(objectUrl);
              reject(new Error('Gagal memproses gambar logo'));
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            const outMime = file.type.toLowerCase() === 'image/jpeg' || file.type.toLowerCase() === 'image/jpg'
              ? 'image/jpeg'
              : 'image/png';
            const result = canvas.toDataURL(outMime, 0.9);
            URL.revokeObjectURL(objectUrl);
            resolve(result);
          } catch (e) {
            URL.revokeObjectURL(objectUrl);
            reject(e);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('File gambar tidak dapat dibaca'));
        };
        img.src = objectUrl;
      });

      return jenisKegiatanMasterApi.updateLogo(activeEskul.id, dataUrl);
    },
    onSuccess: async () => {
      toast.success(`Logo ${activeEskul?.nama || 'organisasi'} berhasil diperbarui`);
      await invalidateEskulLogoQueries();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal mengunggah logo organisasi');
    },
  });

  const removeLogoMutation = useMutation({
    mutationFn: () => {
      if (!activeEskul) throw new Error('Ekstrakurikuler belum dipilih');
      return jenisKegiatanMasterApi.removeLogo(activeEskul.id);
    },
    onSuccess: async () => {
      toast.success(`Logo ${activeEskul?.nama || 'organisasi'} berhasil dihapus`);
      await invalidateEskulLogoQueries();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menghapus logo organisasi');
    },
  });

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    uploadLogoMutation.mutate(file);
  };

  const addPembinaMutation = useMutation({
    mutationFn: (payload: { guruId: string; flag?: string; customTitle?: string }) => {
      if (!activeEskul) throw new Error('Ekstrakurikuler belum dipilih');
      return addPembinaKegiatanEskul(activeEskul.id, [payload.guruId], tahunPelajaranId, {
        assignment_flag: payload.flag || '',
        custom_title: payload.customTitle?.trim() || '',
        is_leader: payload.flag === 'PEMBINA_UTAMA',
      });
    },
    onSuccess: async () => {
      toast.success(`Pembina ${activeEskul?.nama || 'eskul'} berhasil disimpan`);
      setPembinaGuruIdDraft('');
      setPembinaFlagDraft('');
      setPembinaCustomTitleDraft('');
      await syncStrukturCache(queryClient);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pembina eskul';
      toast.error(msg);
    },
  });

  const removePembinaMutation = useMutation({
    mutationFn: (pembinaId: string) => removePembinaKegiatanEskul(pembinaId),
    onSuccess: async () => {
      toast.success('Pembina berhasil dihapus dari formasi');
      await syncStrukturCache(queryClient);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus pembina eskul';
      toast.error(msg);
    },
  });

  const openPembinaModal = useCallback(() => {
    if (!canEditActiveEskul) {
      toast.error('Anda hanya dapat mengubah struktur pada eskul yang Anda bina.');
      return;
    }
    setPembinaGuruIdDraft('');
    setPembinaFlagDraft('');
    setPembinaCustomTitleDraft('');
    setIsPembinaModalOpen(true);
  }, [canEditActiveEskul]);

  const handleSavePembina = useCallback(() => {
    if (!pembinaGuruIdDraft) {
      toast.error('Silakan pilih guru pembina terlebih dahulu');
      return;
    }
    addPembinaMutation.mutate({
      guruId: pembinaGuruIdDraft,
      flag: pembinaFlagDraft || undefined,
      customTitle: pembinaCustomTitleDraft || undefined,
    });
  }, [pembinaGuruIdDraft, pembinaFlagDraft, pembinaCustomTitleDraft, addPembinaMutation]);

  const memberOptions = useMemo(() => {
    return activeMembers.map((m: any) => {
      const kls = m.nama_kelas || m.kelas || '-';
      return {
        value: String(m.siswa_akademik_id || m.id),
        label: `${m.nama_siswa} (${kls}${m.nis ? ` • ${m.nis}` : ''})`,
        shortName: `${m.nama_siswa} (${kls})`,
      };
    });
  }, [activeMembers]);

  const openEditModal = useCallback(
    (pos: EskulPengurusPosition) => {
      if (!canEditActiveEskul) {
        toast.error('Anda hanya dapat mengubah struktur pada eskul yang Anda bina.');
        return;
      }
      setEditingPos(pos);
      setEditRoleTitle(pos.roleTitle);
      if (pos.category === 'PELATIH') {
        const existingNames = (pos.assignedStudentNames || []).filter(
          (n) => n && n.trim() && !n.includes('(Belum Ditentukan)')
        );
        const existingGuruIds = existingNames.map((_, idx) => pos.assignedGuruIds?.[idx] ?? null);
        setPelatihNamesDraft(existingNames.length > 0 ? existingNames : ['']);
        setPelatihGuruIdsDraft(existingNames.length > 0 ? existingGuruIds : [null]);
      } else {
        setSelectedIdsDraft(pos.assignedStudentIds || []);
      }
    },
    [canEditActiveEskul]
  );

  const handleSavePosition = useCallback(() => {
    if (!editingPos) return;

    if (editingPos.category === 'PELATIH') {
      const pairedEntries = pelatihNamesDraft
        ?.map((n, idx) => {
          const cleanName = n.trim();
          const explicitGuruId = pelatihGuruIdsDraft[idx] || null;
          const matchedGuru =
            !explicitGuruId && cleanName
              ? guruPickerList.find(
                  (g: { id: string; nama_guru: string }) =>
                    g.nama_guru.trim().toLowerCase() === cleanName.toLowerCase()
                )
              : null;
          return {
            name: cleanName,
            guruId: explicitGuruId || matchedGuru?.id || null,
          };
        })
        .filter((entry) => Boolean(entry.name))
        .slice(0, editingPos.maxPersons) ?? [];

      const cleanNames = pairedEntries.map((entry) => entry.name);
      const cleanGuruIds = pairedEntries.map((entry) => entry.guruId);
      const nextPositions = positions.map((p) =>
        p.id === editingPos.id
          ? {
              ...p,
              roleTitle: editRoleTitle.trim() || p.roleTitle,
              assignedStudentIds: cleanNames?.map((_, idx) => `pelatih-${idx + 1}`) ?? [],
              assignedStudentNames: cleanNames,
              assignedGuruIds: cleanGuruIds,
            }
          : p
      );
      saveMutation.mutate(nextPositions);
      return;
    }

    const cleanIds = selectedIdsDraft.filter(Boolean).slice(0, editingPos.maxPersons);
    const cleanNames =
      cleanIds.length > 0
        ? cleanIds.map((id) => memberOptions.find((o) => o.value === id)?.shortName || 'Siswa')
        : ['(Belum Ditentukan)'];

    const nextPositions = positions.map((p) =>
      p.id === editingPos.id
        ? {
            ...p,
            roleTitle: editRoleTitle.trim() || p.roleTitle,
            assignedStudentIds: cleanIds,
            assignedStudentNames: cleanNames,
          }
        : p
    );
    saveMutation.mutate(nextPositions);
  }, [editingPos, pelatihNamesDraft, pelatihGuruIdsDraft, guruPickerList, selectedIdsDraft, editRoleTitle, memberOptions, positions, saveMutation]);

  const handleResetDefaults = useCallback(() => {
    if (!canEditActiveEskul) return;
    saveMutation.mutate(cloneDefaults());
  }, [canEditActiveEskul, saveMutation]);

  const pelatihPos = positions.find((p) => p.roleCode === 'PELATIH' || p.category === 'PELATIH');
  const ketuaPos = positions.find((p) => p.roleCode === 'KETUA');
  const wakilPos = positions.find((p) => p.roleCode === 'WAKIL_KETUA');
  const sekretarisPos = positions.find((p) => p.roleCode === 'SEKRETARIS');
  const bendaharaPos = positions.find((p) => p.roleCode === 'BENDAHARA');
  const seksiList = positions.filter((p) => p.category === 'SEKSI');

  const getRoleIcon = (code: string) => {
    switch (code) {
      case 'PELATIH':
        return <Award className="w-4 h-4 text-rose-500" />;
      case 'KETUA':
        return <Crown className="w-4 h-4 text-amber-500" />;
      case 'WAKIL_KETUA':
        return <UserCheck className="w-4 h-4 text-indigo-500" />;
      case 'SEKRETARIS':
        return <FileText className="w-4 h-4 text-sky-500" />;
      case 'BENDAHARA':
        return <Wallet className="w-4 h-4 text-emerald-500" />;
      case 'SEKSI_KEGIATAN':
        return <Sparkles className="w-4 h-4 text-purple-500" />;
      case 'SEKSI_PERLENGKAPAN':
        return <Wrench className="w-4 h-4 text-orange-500" />;
      case 'SEKSI_HUMAS':
        return <Megaphone className="w-4 h-4 text-pink-500" />;
      case 'SEKSI_KADERISASI':
        return <ShieldCheck className="w-4 h-4 text-teal-500" />;
      default:
        return <Users className="w-4 h-4 text-slate-500" />;
    }
  };

  if (visibleEskuls.length === 0) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
        <GitBranch className="w-8 h-8 mx-auto text-slate-400" />
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Belum Ada Ekstrakurikuler Aktif</h3>
        <p className="text-xs text-slate-500">
          Pastikan ekstrakurikuler sudah terdaftar pada Master Jenis Kegiatan (tipe ESKUL) dan Pembina sudah di-assign pada Struktur Organisasi.
        </p>
      </div>
    );
  }

  const renderNodeCard = (pos?: EskulPengurusPosition, accent: 'amber' | 'indigo' | 'sky' | 'emerald' | 'slate' = 'slate') => {
    if (!pos) return null;
    const isFilled = pos.assignedStudentIds.length > 0;
    const accentClasses: Record<string, string> = {
      amber: 'border-amber-200/90 dark:border-amber-800/70 bg-gradient-to-b from-amber-50/60 to-white dark:from-amber-950/30 dark:to-slate-900',
      indigo: 'border-indigo-200/90 dark:border-indigo-800/70 bg-gradient-to-b from-indigo-50/50 to-white dark:from-indigo-950/30 dark:to-slate-900',
      sky: 'border-sky-200/90 dark:border-sky-800/70 bg-gradient-to-b from-sky-50/50 to-white dark:from-sky-950/30 dark:to-slate-900',
      emerald: 'border-emerald-200/90 dark:border-emerald-800/70 bg-gradient-to-b from-emerald-50/50 to-white dark:from-emerald-950/30 dark:to-slate-900',
      slate: 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900',
    };

    return (
      <div
        key={pos.id}
        onClick={() => canEditActiveEskul && openEditModal(pos)}
        className={cn(
          'relative rounded-2xl border p-3.5 shadow-2xs transition-all group',
          accentClasses[accent],
          canEditActiveEskul && 'cursor-pointer hover:shadow-md hover:border-indigo-400 dark:hover:border-indigo-500'
        )}
      >
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center shrink-0 shadow-2xs">
              {getRoleIcon(pos.roleCode)}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 leading-none">
                {pos.category}
              </p>
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                {pos.roleTitle}
              </h4>
            </div>
          </div>
          {canEditActiveEskul && (
            <span className="p-1 rounded-lg text-slate-400 group-hover:text-indigo-600 group-hover:bg-indigo-50 dark:group-hover:bg-indigo-950/60 transition-colors shrink-0">
              <Edit3 size={12} />
            </span>
          )}
        </div>

        <div className="space-y-1">
          {isFilled ? (
            pos.assignedStudentNames.map((name, i) => (
              <div
                key={i}
                className="px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-1.5"
              >
                <span className="truncate">{name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {pos.category === 'PELATIH' && pos.assignedGuruIds?.[i] && (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                      Guru Internal
                    </span>
                  )}
                  {pos.assignedStudentNames.length > 1 && (
                    <span className="text-[9px] font-black text-indigo-500">#{i + 1}</span>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-400 text-center">
              {canEditActiveEskul
                ? pos.category === 'PELATIH'
                  ? '+ Klik untuk isi nama pelatih'
                  : '+ Klik untuk pilih siswa'
                : '(Belum Ditentukan)'}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 w-full max-w-full min-w-0 pb-12 animate-in fade-in duration-200">
      {/* 1. Eskul Switcher (Isolasi Per Ekstrakurikuler) */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Struktur Organisasi Ekstrakurikuler
            </span>
            {!isPrivilegedManager && (
              <Badge variant="outline" className="text-[10px] border-emerald-200 text-emerald-700 dark:text-emerald-300">
                <Lock size={10} className="mr-1" />
                Terisolasi Per Eskul Binaan
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('diagram')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all',
                  viewMode === 'diagram'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                <GitBranch size={12} />
                <span>Bagan</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all',
                  viewMode === 'list'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                <ListTree size={12} />
                <span>Daftar</span>
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPrintOpen(true)}
              className="h-7 px-2.5 text-xs font-bold"
            >
              <Printer size={12} className="mr-1" />
              Cetak Bagan
            </Button>

            {canEditActiveEskul && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetDefaults}
                disabled={saveMutation.isPending}
                className="h-7 px-2 text-xs text-slate-500 hover:text-rose-600"
                title="Reset formasi struktur ke posisi default kosong"
              >
                <RotateCcw size={12} />
              </Button>
            )}
          </div>
        </div>

        {/* Pill selector per Eskul */}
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
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                <span>{e.nama}</span>
                {jurKode && (
                  <span
                    className={cn(
                      'text-[9px] px-1.5 py-0.2 rounded font-black',
                      isSelected ? 'bg-white/20 text-white' : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                    )}
                  >
                    {jurKode}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Strip Pengaturan Logo Resmi Organisasi (SSOT JenisKegiatanMaster.logo_url -> Dashboard & Web Sekolah) */}
        {activeEskul && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex items-center justify-center overflow-hidden shrink-0 p-1">
                {activeEskul.logo_url ? (
                  <img
                    src={resolveProfilePhotoUrl(activeEskul.logo_url)}
                    alt={`Logo ${activeEskul.nama}`}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <ImageIcon className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                  Logo Organisasi {activeEskul.nama}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {activeEskul.logo_url
                    ? 'Tampil otomatis di Dashboard Ekskul & halaman Web Sekolah.'
                    : 'Unggah logo PNG/WebP transparan atau JPG agar tampil di Web Sekolah.'}
                </p>
              </div>
            </div>

            {canEditActiveEskul && (
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={uploadLogoMutation.isPending || removeLogoMutation.isPending}
                  className="h-8 px-3 text-xs font-bold"
                >
                  {uploadLogoMutation.isPending ? (
                    <Loader2 size={13} className="mr-1.5 animate-spin" />
                  ) : (
                    <Upload size={13} className="mr-1.5" />
                  )}
                  {activeEskul.logo_url ? 'Ganti Logo' : 'Upload Logo'}
                </Button>
                {activeEskul.logo_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeLogoMutation.mutate()}
                    disabled={uploadLogoMutation.isPending || removeLogoMutation.isPending}
                    className="h-8 px-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Hapus logo organisasi"
                  >
                    {removeLogoMutation.isPending ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Kanvas Struktur Organisasi (Mirip BaganStrukturOrganisasi Wali Kelas) */}
      <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs space-y-6">
        {isLoadingStruktur ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
            <span className="text-xs font-medium">Memuat struktur organisasi {activeEskul?.nama}...</span>
          </div>
        ) : viewMode === 'diagram' ? (
          <div className="space-y-5">
            {/* Header Info */}
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-black uppercase tracking-wider border border-indigo-200/70 dark:border-indigo-800">
                <span>Struktur Organisasi {activeEskul?.nama}</span>
                {activeEskul?.Jurusan?.kode && (
                  <span className="inline-flex items-center gap-0.5 text-indigo-500">
                    • <GraduationCap size={11} /> {activeEskul.Jurusan.kode}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tahun Pelajaran {tpTahun} • {activeMembers.length} Anggota Terdaftar • {activePembinas.length} Pembina
              </p>
            </div>

            {/* LEVEL 1: PEMBINA EKSTRAKURIKULER (Otomatis & Sinkron dengan Struktur Organisasi Sekolah) */}
            <div className="flex flex-col items-center">
              <div
                onClick={() => canEditActiveEskul && openPembinaModal()}
                className={cn(
                  'w-full max-w-2xl rounded-2xl border-2 border-rose-200 dark:border-rose-800/80 bg-gradient-to-br from-rose-50 via-white to-indigo-50/40 dark:from-rose-950/40 dark:via-slate-900 dark:to-indigo-950/20 p-4 shadow-xs text-center transition-all group',
                  canEditActiveEskul && 'cursor-pointer hover:shadow-md hover:border-rose-400 dark:hover:border-rose-600'
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="w-6 shrink-0" />
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-600 text-white">
                    Pembina Ekstrakurikuler {activePembinas.length > 1 ? `(${activePembinas.length})` : ''}
                  </span>
                  {canEditActiveEskul ? (
                    <span className="p-1 rounded-lg text-rose-500/80 group-hover:text-rose-700 group-hover:bg-rose-100/70 dark:group-hover:bg-rose-950/60 transition-colors shrink-0">
                      <Edit3 size={13} />
                    </span>
                  ) : (
                    <div className="w-6 shrink-0" />
                  )}
                </div>

                {activePembinas.length > 0 ? (
                  <div className={cn(
                    'grid gap-2.5',
                    activePembinas.length === 1 ? 'grid-cols-1 max-w-sm mx-auto' : 'grid-cols-1 sm:grid-cols-2'
                  )}>
                    {(activePembinas as PembinaKegiatanEskulItem[])?.map((pb, idx) => (
                      <div
                        key={pb.id || idx}
                        className="px-3 py-2.5 rounded-xl bg-white/90 dark:bg-slate-800/80 border border-rose-200/70 dark:border-rose-800/60 shadow-2xs"
                      >
                        <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 mb-1">
                          {getPembinaRoleLabel(pb)}
                        </span>
                        <p className="text-sm font-black text-slate-900 dark:text-white leading-snug">{pb.nama_guru}</p>
                        {pb.nip && pb.nip !== '-' && (
                          <p className="text-[11px] font-mono text-slate-500 mt-0.5">NIP {pb.nip}</p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-3 py-2 rounded-xl border border-dashed border-rose-300 dark:border-rose-800 text-xs font-medium text-rose-500/90">
                    {canEditActiveEskul
                      ? '+ Klik untuk menambahkan Pembina Putra / Putri'
                      : 'Belum ada Pembina terdaftar pada Struktur Organisasi Sekolah'}
                  </div>
                )}

                {canEditActiveEskul && activePembinas.length > 0 && (
                  <p className="mt-2.5 text-[10px] font-semibold text-rose-600/80 dark:text-rose-400/80">
                    Klik kartu untuk menambah Pembina Putra/Putri atau mengubah label peran (tersinkron ke SK Struktur)
                  </p>
                )}
              </div>
              <div className="w-0.5 h-6 bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* LEVEL 1B: PELATIH EKSTRAKURIKULER (Eksternal / Alumni / Guru Internal) */}
            {pelatihPos && (
              <div className="flex flex-col items-center">
                <div className="w-full max-w-md">
                  {renderNodeCard(pelatihPos, 'amber')}
                </div>
                <div className="w-0.5 h-6 bg-slate-300 dark:bg-slate-700" />
              </div>
            )}

            {/* LEVEL 2: PIMPINAN INTI (KETUA & WAKIL KETUA) */}
            <div className="flex flex-col items-center">
              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3">
                {renderNodeCard(ketuaPos, 'amber')}
                {renderNodeCard(wakilPos, 'indigo')}
              </div>
              <div className="w-0.5 h-6 bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* LEVEL 3: ADMINISTRASI & KEUANGAN (SEKRETARIS & BENDAHARA) */}
            <div className="flex flex-col items-center">
              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3">
                {renderNodeCard(sekretarisPos, 'sky')}
                {renderNodeCard(bendaharaPos, 'emerald')}
              </div>
              <div className="w-0.5 h-6 bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* LEVEL 4: SEKSI / BIDANG OPERASIONAL */}
            <div className="space-y-2">
              <p className="text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                Koordinator Seksi &amp; Bidang
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {seksiList.map((sec) => renderNodeCard(sec, 'slate'))}
              </div>
            </div>
          </div>
        ) : (
          /* LIST VIEW */
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase text-rose-600">Pembina Ekstrakurikuler</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {activePembinas.length > 0
                    ? (activePembinas as PembinaKegiatanEskulItem[])?.map((p) => `${p.nama_guru} (${getPembinaRoleLabel(p)})`).join(' • ')
                    : '(Belum ada Pembina terdaftar)'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge variant="outline" className="text-[10px] hidden sm:inline-flex">Sinkron SK Struktur</Badge>
                {canEditActiveEskul && (
                  <Button type="button" variant="outline" size="sm" onClick={openPembinaModal} className="h-7 text-xs">
                    <Edit3 size={12} className="mr-1" />
                    Atur
                  </Button>
                )}
              </div>
            </div>
            {positions.map((pos) => (
              <div key={pos.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    {getRoleIcon(pos.roleCode)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">{pos.roleTitle}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      {pos.assignedStudentIds.length > 0 ? pos.assignedStudentNames.join(', ') : '(Belum Ditentukan)'}
                    </p>
                  </div>
                </div>
                {canEditActiveEskul && (
                  <Button type="button" variant="outline" size="sm" onClick={() => openEditModal(pos)} className="h-7 text-xs shrink-0">
                    <Edit3 size={12} className="mr-1" />
                    Atur
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Modal Edit Posisi Pengurus (Picker Terisolasi Hanya Anggota Eskul Ini) */}
      <Modal
        isOpen={Boolean(editingPos)}
        onClose={() => setEditingPos(null)}
        title={`Atur Pengurus — ${activeEskul?.nama || ''}`}
        size="md"
      >
        {editingPos && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Nama Jabatan (Bisa Disesuaikan, mis. Pradana / Komandan)
              </label>
              <Input
                value={editRoleTitle}
                onChange={(e) => setEditRoleTitle(e.target.value)}
                placeholder="Nama jabatan..."
                className="h-10 text-sm font-bold rounded-xl"
              />
            </div>

            {editingPos.category === 'PELATIH' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Daftar Pelatih / Instruktur (Maks. {editingPos.maxPersons})
                  </label>
                  {pelatihNamesDraft.length < editingPos.maxPersons && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPelatihNamesDraft((prev) => [...prev, '']);
                        setPelatihGuruIdsDraft((prev) => [...prev, null]);
                      }}
                      className="h-7 px-2 text-[11px] font-bold"
                    >
                      <Plus size={12} className="mr-1" />
                      Tambah Pelatih
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Ketik nama pelatih eksternal/alumni, atau sisipkan dari daftar guru internal agar otomatis mendapat akses Dashboard Ekskul &amp; Penilaian.
                </p>

                <div className="space-y-2">
                  {pelatihNamesDraft?.map((nama, idx) => {
                    const isInternal = Boolean(pelatihGuruIdsDraft[idx]);
                    return (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Input
                            value={nama}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPelatihNamesDraft((prev) => prev?.map((item, i) => (i === idx ? val : item)) ?? []);
                              setPelatihGuruIdsDraft((prev) => prev?.map((item, i) => (i === idx ? null : item)) ?? []);
                            }}
                            placeholder={`Nama Pelatih ${idx + 1} (mis. Budi Santoso / Alumni)`}
                            className="h-9 text-xs font-bold rounded-xl flex-1"
                          />
                          {pelatihNamesDraft.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPelatihNamesDraft((prev) => prev.filter((_, i) => i !== idx));
                                setPelatihGuruIdsDraft((prev) => prev.filter((_, i) => i !== idx));
                              }}
                              className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title="Hapus baris pelatih"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                        {isInternal && (
                          <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 pl-1">
                            Guru Internal terhubung — mendapat hak akses Dashboard Ekstrakurikuler &amp; pengisian nilai {activeEskul?.nama}.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {guruPickerList.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Atau Sisipkan dari Guru Internal
                    </span>
                    <SearchableSelect
                      value=""
                      onValueChange={(guruId) => {
                        const found = guruPickerList.find((g: { id: string; nama_guru: string }) => g.id === guruId);
                        if (!found) return;
                        const emptyIdx = pelatihNamesDraft.findIndex((v) => !v.trim());
                        if (emptyIdx >= 0) {
                          setPelatihNamesDraft((prev) => prev?.map((v, i) => (i === emptyIdx ? found.nama_guru : v)) ?? []);
                          setPelatihGuruIdsDraft((prev) => prev?.map((v, i) => (i === emptyIdx ? found.id : v)) ?? []);
                        } else if (pelatihNamesDraft.length < editingPos.maxPersons) {
                          setPelatihNamesDraft((prev) => [...prev, found.nama_guru]);
                          setPelatihGuruIdsDraft((prev) => [...prev, found.id]);
                        }
                      }}
                      options={guruPickerList?.map((g: { id: string; nama_guru: string; nip?: string }) => ({
                        value: g.id,
                        label: `${g.nama_guru}${g.nip && g.nip !== '-' ? ` (${g.nip})` : ''}`,
                      })) ?? []}
                      placeholder="Pilih guru internal untuk ditambahkan..."
                      triggerClassName="h-9 text-xs font-semibold rounded-xl"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Pilih Siswa Anggota {activeEskul?.nama} (Maks. {editingPos.maxPersons})
                  </label>
                  <span className="text-[10px] text-slate-400">{activeMembers.length} anggota tersedia</span>
                </div>

                {activeMembers.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                    Belum ada siswa yang terdaftar sebagai anggota <strong>{activeEskul?.nama}</strong>. Tambahkan anggota terlebih dahulu di tab <strong>Anggota</strong>.
                  </div>
                ) : (
                  Array.from({ length: editingPos.maxPersons }).map((_, slotIdx) => (
                    <div key={slotIdx} className="space-y-1">
                      {editingPos.maxPersons > 1 && (
                        <span className="text-[10px] font-bold text-slate-500">
                          {editRoleTitle || editingPos.roleTitle} {slotIdx + 1}
                        </span>
                      )}
                      <SearchableSelect
                        value={selectedIdsDraft[slotIdx] || ''}
                        onValueChange={(val) => {
                          setSelectedIdsDraft((prev) => {
                            const next = [...prev];
                            next[slotIdx] = val;
                            return next;
                          });
                        }}
                        options={[{ value: '', label: '— Kosongkan Slot —' }, ...memberOptions]}
                        placeholder={`Pilih anggota ${activeEskul?.nama}...`}
                        triggerClassName="h-10 text-xs font-bold rounded-xl"
                      />
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditingPos(null)}>
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleSavePosition}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Check size={14} className="mr-1.5" />}
                Simpan Pengurus
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* 3B. Modal Atur Multi-Pembina Ekstrakurikuler (Putra / Putri / Utama / Pendamping) */}
      <Modal
        isOpen={isPembinaModalOpen}
        onClose={() => setIsPembinaModalOpen(false)}
        title={`Atur Pembina — ${activeEskul?.nama || ''}`}
        size="md"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Daftar Pembina Aktif ({activePembinas.length})
              </span>
              <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                Tersinkron ke Struktur Organisasi Sekolah
              </span>
            </div>

            {activePembinas.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 text-center">
                Belum ada pembina terdaftar. Tambahkan Pembina Putra, Pembina Putri, atau Pembina Utama di bawah.
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {(activePembinas as PembinaKegiatanEskulItem[])?.map((pb) => (
                  <div
                    key={pb.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {pb.nama_guru}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-[9.5px] font-bold">
                          {getPembinaRoleLabel(pb)}
                        </span>
                      </div>
                      {pb.nip && pb.nip !== '-' && (
                        <p className="text-[10px] font-mono text-slate-500">NIP {pb.nip}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPembinaGuruIdDraft(pb.guru_id);
                          setPembinaFlagDraft(pb.assignment_flag || '');
                          setPembinaCustomTitleDraft(pb.custom_title || '');
                        }}
                        className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
                        title="Ubah peran pembina ini"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={removePembinaMutation.isPending}
                        onClick={() => removePembinaMutation.mutate(pb.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer disabled:opacity-50"
                        title="Hapus pembina dari eskul"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Tambah Pembina Baru / Ubah Peran
            </p>

            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Pilih Guru Pembina
              </label>
              <SearchableSelect
                value={pembinaGuruIdDraft}
                onValueChange={setPembinaGuruIdDraft}
                options={guruPickerList?.map((g: { id: string; nama_guru: string; nip: string }) => ({
                  value: g.id,
                  label: `${g.nama_guru}${g.nip && g.nip !== '-' ? ` (${g.nip})` : ''}`,
                })) ?? []}
                placeholder="Cari & pilih guru pembina..."
                triggerClassName="h-9 text-xs font-semibold rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Peran / Satuan (mis. Pembina Putra / Putri)
              </label>
              <select
                value={pembinaFlagDraft}
                onChange={(e) => setPembinaFlagDraft(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value="">— Standar (Pembina Ekstrakurikuler) —</option>
                {pembinaFlags?.map((f) => (
                  <option key={f.flag} value={f.flag}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Label Khusus (Opsional)
              </label>
              <Input
                value={pembinaCustomTitleDraft}
                onChange={(e) => setPembinaCustomTitleDraft(e.target.value)}
                placeholder="Contoh: Pembina Ambalan Putra / Gudep 01"
                className="h-9 text-xs font-semibold rounded-xl"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsPembinaModalOpen(false)}>
              Tutup
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleSavePembina}
              disabled={addPembinaMutation.isPending || !pembinaGuruIdDraft}
            >
              {addPembinaMutation.isPending ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Plus size={14} className="mr-1.5" />}
              Simpan Pembina
            </Button>
          </div>
        </div>
      </Modal>

      {/* 4. Modal Pratinjau Cetak Bagan Struktur Organisasi Eskul */}
      <Modal
        isOpen={isPrintOpen}
        onClose={() => setIsPrintOpen(false)}
        title={`Cetak Struktur Organisasi ${activeEskul?.nama || ''}`}
        size="lg"
      >
        <div className="space-y-4">
          <div id="print-eskul-struktur" className="p-6 bg-white text-slate-900 rounded-xl border border-slate-200 space-y-5">
            <div className="text-center border-b-2 border-slate-900 pb-3">
              <h2 className="text-base font-black uppercase tracking-wide">
                STRUKTUR ORGANISASI EKSTRAKURIKULER {activeEskul?.nama?.toUpperCase()}
              </h2>
              <p className="text-xs text-slate-600 font-semibold mt-0.5">
                Tahun Pelajaran {tpTahun}
              </p>
            </div>

            <div className="text-center p-3 rounded-lg border-2 border-slate-800 max-w-lg mx-auto">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Pembina Ekstrakurikuler</p>
              <div className="text-sm font-black mt-1 space-y-0.5">
                {activePembinas.length > 0 ? (
                  (activePembinas as PembinaKegiatanEskulItem[])?.map((p, idx) => (
                    <p key={p.id || idx}>
                      {p.nama_guru}
                      {(p.custom_title || p.assignment_flag) ? ` — ${getPembinaRoleLabel(p)}` : ''}
                    </p>
                  ))
                ) : (
                  <p>-</p>
                )}
              </div>
            </div>

            {pelatihPos && (
              <div className="text-center p-2.5 rounded-lg border border-slate-400 max-w-md mx-auto">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{pelatihPos.roleTitle}</p>
                <p className="text-xs font-extrabold mt-0.5">
                  {pelatihPos.assignedStudentNames.length > 0 ? pelatihPos.assignedStudentNames.join(' • ') : '-'}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {[ketuaPos, wakilPos, sekretarisPos, bendaharaPos].filter(Boolean).map((p) => (
                <div key={p!.id} className="p-3 rounded-lg border border-slate-300 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-500">{p!.roleTitle}</p>
                  <p className="text-xs font-extrabold mt-1">
                    {p!.assignedStudentIds.length > 0 ? p!.assignedStudentNames.join(' & ') : '-'}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {seksiList.map((s) => (
                <div key={s.id} className="p-2.5 rounded-lg border border-slate-300 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-500">{s.roleTitle}</p>
                  <p className="text-[11px] font-bold mt-1">
                    {s.assignedStudentIds.length > 0 ? s.assignedStudentNames.join(', ') : '-'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsPrintOpen(false)}>
              Tutup
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={() => window.print()}>
              <Printer size={14} className="mr-1.5" />
              Cetak / Simpan PDF
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
});

EkskulStrukturTab.displayName = 'EkskulStrukturTab';
