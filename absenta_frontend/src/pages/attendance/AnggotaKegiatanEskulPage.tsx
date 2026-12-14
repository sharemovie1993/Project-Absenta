import React, { useState, useCallback, useMemo } from 'react';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Users, Search, Plus, Trash2, AlertCircle, BookOpen, UserCheck, ArrowRightLeft, Check, Lock, Unlock } from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  getAnggotaKegiatanEskul,
  addAnggotaKegiatanEskul,
  removeAnggotaKegiatanEskul,
  moveAnggotaKegiatanEskul,
  pullAnggotaFromOtherEskul,
  getSiswaAkademikPickerList,
  type AnggotaKegiatanEskulItem,
  type SiswaAkademikPickerItem,
} from '@/api/attendance/anggotaKegiatanEskul.api';
import {
  getPembinaKegiatanEskul,
  addPembinaKegiatanEskul,
  removePembinaKegiatanEskul,
  getGuruPickerList,
  type PembinaKegiatanEskulItem,
  type GuruPickerItem,
} from '@/api/attendance/pembinaKegiatanEskul.api';
import { jenisKegiatanMasterApi, type JenisKegiatanMaster } from '@/api/academic/jenisKegiatanMaster.api';
import { getKelasList } from '@/api/academic/kelas.api';
import { Button, SectionCard, TabSwitcher, Loader, Modal, SearchableSelect } from '@/components/ui';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import PremiumFeatureGate from '@/components/auth/PremiumFeatureGate';
import useConfirm from '@/hooks/useConfirm';
import { useIsMobile } from '@/hooks/useIsMobile';
import { syncStrukturCache } from '@/helpers/strukturQuerySync';
import { getFlagLabel } from '@/config/assignmentFlags';
import { useAuthStore } from '@/store/authStore';

import { AnggotaEskulWizardModal } from '@/components/attendance/eskul/AnggotaEskulWizardModal';
import { PembinaEskulModal } from '@/components/attendance/eskul/PembinaEskulModal';

// Zod Schema Validation Guard (Pilar 25)
const eskulAssignmentSchema = z.object({
  eskulId: z.string().min(1, 'Kegiatan wajib dipilih'),
  siswaIds: z.array(z.string()).min(1, 'Minimal satu siswa dipilih').optional(),
  guruId: z.string().min(1, 'Guru pembina wajib dipilih').optional(),
});

export interface AnggotaKegiatanEskulPageProps {
  hideLayout?: boolean;
  tahunPelajaranId?: string;
}

export default React.memo(function AnggotaKegiatanEskulPage({
  hideLayout = false,
  tahunPelajaranId,
}: AnggotaKegiatanEskulPageProps = {}) {
  const isMobile = useIsMobile();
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

  // -- Tab Selector ('ANGGOTA' | 'PEMBINA')
  const [activeTab, setActiveTab] = useState<'ANGGOTA' | 'PEMBINA'>('ANGGOTA');

  // -- Search filters
  const [memberSearch, setMemberSearch] = useState('');
  const [pembinaSearch, setPembinaSearch] = useState('');

  // -- Modal Form states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Student Wizard states
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [selectedWizardEskulId, setSelectedWizardEskulId] = useState('');
  const [selectedWizardSiswaIds, setSelectedWizardSiswaIds] = useState<Set<string>>(new Set());
  const [selectedSiswaMap, setSelectedSiswaMap] = useState<Record<string, SiswaAkademikPickerItem>>({});
  const [wizardSiswaSearch, setWizardSiswaSearch] = useState('');
  const [wizardSiswaKelasId, setWizardSiswaKelasId] = useState('');
  
  // Teacher single form states
  const [selectedFormGuruId, setSelectedFormGuruId] = useState('');
  const [selectedFormEskulId, setSelectedFormEskulId] = useState('');
  const [selectedFormFlag, setSelectedFormFlag] = useState('');
  const [selectedFormCustomTitle, setSelectedFormCustomTitle] = useState('');

  // Move Member(s) to another Eskul states
  const [selectedMoveIds, setSelectedMoveIds] = useState<Set<string>>(new Set());
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [moveTargetEskulId, setMoveTargetEskulId] = useState('');
  const [singleMoveItem, setSingleMoveItem] = useState<AnggotaKegiatanEskulItem | null>(null);

  // Pull Member(s) from another Eskul (e.g. Pelatih Futsal menarik anggota dari Olahraga)
  const [isPullModalOpen, setIsPullModalOpen] = useState(false);
  const [pullTargetEskulId, setPullTargetEskulId] = useState('');
  const [pullSourceEskulId, setPullSourceEskulId] = useState('');
  const [pullMode, setPullMode] = useState<'MOVE' | 'COPY'>('MOVE');
  const [pullSearch, setPullSearch] = useState('');
  const [pullKelasFilter, setPullKelasFilter] = useState('');
  const [selectedPullIds, setSelectedPullIds] = useState<Set<string>>(new Set());

  // -- Master data eskul Query
  const eskulQuery = useQuery({
    queryKey: ['jenis-kegiatan-eskul-list'],
    queryFn: async () => {
      const res = await jenisKegiatanMasterApi.getAll({ limit: 200 });
      const eskulOnly = (res.data ?? []).filter(e => e.tipe === 'ESKUL' && e.aktif);
      return [...eskulOnly].sort((a, b) => {
        if (a.tipe === 'ESKUL' && b.tipe !== 'ESKUL') return -1;
        if (a.tipe !== 'ESKUL' && b.tipe === 'ESKUL') return 1;
        const isAOsis = a.nama.toUpperCase().includes('OSIS');
        const isBOsis = b.nama.toUpperCase().includes('OSIS');
        if (isAOsis && !isBOsis) return -1;
        if (!isAOsis && isBOsis) return 1;
        return a.nama.localeCompare(b.nama);
      });
    },
    staleTime: 5 * 60 * 1000,
  });

  const allEskulList = eskulQuery.data || [];
  const loadingEskul = eskulQuery.isLoading;

  // Query pembina selalu aktif untuk menentukan scope isolasi Pembina Eskul (terikat TP)
  const allPembinaScopeQuery = useQuery({
    queryKey: ['eskul-members-pembinas-global', 'PEMBINA', tahunPelajaranId],
    queryFn: () => getPembinaKegiatanEskul('ALL', tahunPelajaranId),
    staleTime: 5 * 60 * 1000,
  });

  const myAssignedEskulIds = useMemo(() => {
    const ids = new Set<string>();
    const pembinaRows = allPembinaScopeQuery.data || [];
    if (currentGuruId) {
      pembinaRows.forEach((p: any) => {
        if (p.guru_id === currentGuruId) {
          const eid = p.jenis_kegiatan_id || p.eskul_id;
          if (eid) ids.add(String(eid));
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
  }, [allPembinaScopeQuery.data, currentGuruId, user]);

  // Isolasi ketat: Guru Pembina Eskul HANYA melihat & mengelola eskul yang dibinanya
  const isScopedToPembina = !isPrivilegedManager && myAssignedEskulIds.size > 0;

  const eskulList = useMemo(() => {
    if (!isScopedToPembina) return allEskulList;
    return allEskulList.filter((e) => myAssignedEskulIds.has(e.id));
  }, [allEskulList, isScopedToPembina, myAssignedEskulIds]);

  // -- Kelas Query
  const kelasQuery = useQuery({
    queryKey: ['kelas-list-eskul'],
    queryFn: async () => {
      const r = await getKelasList(1, 500, '', '', '', '', 'true');
      const rObj = r as unknown as Record<string, unknown>;
      if (Array.isArray(r)) return r as Array<{ id: string; nama_kelas: string }>;
      if (Array.isArray(rObj?.data)) return rObj.data as Array<{ id: string; nama_kelas: string }>;
      return [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const classes = useMemo(() => (Array.isArray(kelasQuery.data) ? kelasQuery.data : []), [kelasQuery.data]);

  // -- Global Members / Pembinas Query (terikat Konteks Akademik tahunPelajaranId)
  const globalDataQuery = useQuery({
    queryKey: ['eskul-members-pembinas-global', activeTab, tahunPelajaranId],
    queryFn: async () => {
      if (activeTab === 'ANGGOTA') {
        const data = await getAnggotaKegiatanEskul('ALL', tahunPelajaranId);
        return { members: data ?? [], pembinas: [] };
      } else {
        const data = await getPembinaKegiatanEskul('ALL', tahunPelajaranId);
        return { members: [], pembinas: data ?? [] };
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const rawMembers = useMemo(() => (Array.isArray(globalDataQuery.data?.members) ? globalDataQuery.data.members : []), [globalDataQuery.data?.members]);
  const rawPembinas = useMemo(() => {
    const base = activeTab === 'PEMBINA'
      ? (globalDataQuery.data?.pembinas || allPembinaScopeQuery.data || [])
      : (allPembinaScopeQuery.data || []);
    return Array.isArray(base) ? base : [];
  }, [activeTab, globalDataQuery.data?.pembinas, allPembinaScopeQuery.data]);

  const members = useMemo(() => {
    if (!isScopedToPembina) return rawMembers;
    return rawMembers.filter((m: any) => myAssignedEskulIds.has(String(m.jenis_kegiatan_id || m.eskul_id || '')));
  }, [rawMembers, isScopedToPembina, myAssignedEskulIds]);

  const pembinas = useMemo(() => {
    if (!isScopedToPembina) return rawPembinas;
    return rawPembinas.filter((p: any) => myAssignedEskulIds.has(String(p.jenis_kegiatan_id || p.eskul_id || '')));
  }, [rawPembinas, isScopedToPembina, myAssignedEskulIds]);

  const loadingData = globalDataQuery.isLoading;

  // -- Pickers Query (terikat Konteks Akademik tahunPelajaranId)
  const pickerQuery = useQuery({
    queryKey: ['eskul-pickers', activeTab, wizardSiswaSearch, wizardSiswaKelasId, tahunPelajaranId],
    queryFn: async () => {
      if (activeTab === 'ANGGOTA') {
        const students = await getSiswaAkademikPickerList(
          wizardSiswaSearch || undefined,
          wizardSiswaKelasId || undefined,
          tahunPelajaranId
        );
        return { siswa: students ?? [], guru: [] };
      } else {
        const teachers = await getGuruPickerList();
        return { siswa: [], guru: teachers ?? [] };
      }
    },
    enabled: isAddModalOpen,
    staleTime: 2 * 60 * 1000,
  });

  const siswaPickerList = useMemo(
    () => (Array.isArray(pickerQuery.data?.siswa) ? pickerQuery.data.siswa : []),
    [pickerQuery.data?.siswa]
  );
  const guruPickerList = useMemo(
    () => (Array.isArray(pickerQuery.data?.guru) ? pickerQuery.data.guru : []),
    [pickerQuery.data?.guru]
  );
  const loadingPicker = pickerQuery.isLoading;

  // Mutations
  const addAnggotaMutation = useMutation({
    mutationFn: (payload: { jenis_kegiatan_id: string; siswa_akademik_ids: string[] }) =>
      addAnggotaKegiatanEskul(payload.jenis_kegiatan_id, payload.siswa_akademik_ids),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['eskul-members-pembinas-global'] }),
        queryClient.invalidateQueries({ queryKey: ['anggota-kegiatan-eskul-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['rapor-eskul-options'] }),
        queryClient.invalidateQueries({ queryKey: ['rapor-eskul-matrix'] }),
      ]);
      const addedCount = res?.added;
      toast.success(
        typeof addedCount === 'number'
          ? `${addedCount} anggota eskul berhasil ditambahkan`
          : 'Anggota eskul berhasil ditambahkan'
      );
      setIsAddModalOpen(false);
      resetWizardForm();
    },
    onError: (err: unknown) => {
      const errObj = err as { message?: string };
      toast.error(errObj?.message || 'Gagal menambahkan anggota');
    }
  });

  const removeAnggotaMutation = useMutation({
    mutationFn: removeAnggotaKegiatanEskul,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['eskul-members-pembinas-global'] }),
        queryClient.invalidateQueries({ queryKey: ['anggota-kegiatan-eskul-summary'] }),
      ]);
      toast.success('Anggota eskul berhasil dihapus');
    },
    onError: (err: unknown) => {
      const errObj = err as { message?: string };
      toast.error(errObj?.message || 'Gagal menghapus anggota');
    }
  });

  const moveAnggotaMutation = useMutation({
    mutationFn: (payload: { anggotaIds: string[]; targetEskulId: string }) =>
      moveAnggotaKegiatanEskul(payload.anggotaIds, payload.targetEskulId),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['eskul-members-pembinas-global'] }),
        queryClient.invalidateQueries({ queryKey: ['anggota-kegiatan-eskul-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['rapor-eskul-options'] }),
        queryClient.invalidateQueries({ queryKey: ['rapor-eskul-matrix'] }),
      ]);
      toast.success(`${res?.moved || 0} anggota berhasil dipindahkan ke ${res?.target_nama || 'eskul tujuan'}`);
      setIsMoveModalOpen(false);
      setSingleMoveItem(null);
      setMoveTargetEskulId('');
      setSelectedMoveIds(new Set());
    },
    onError: (err: unknown) => {
      const errObj = err as { message?: string };
      toast.error(errObj.message || 'Gagal memindahkan anggota');
    }
  });

  const pullAnggotaMutation = useMutation({
    mutationFn: (payload: { targetEskulId: string; sourceAnggotaIds: string[]; mode: 'MOVE' | 'COPY' }) =>
      pullAnggotaFromOtherEskul(payload.targetEskulId, payload.sourceAnggotaIds, payload.mode),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['eskul-members-pembinas-global'] }),
        queryClient.invalidateQueries({ queryKey: ['anggota-kegiatan-eskul-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['rapor-eskul-options'] }),
        queryClient.invalidateQueries({ queryKey: ['rapor-eskul-matrix'] }),
      ]);
      toast.success(`${res?.affected || 0} siswa berhasil dimasukkan ke ${res?.target_nama || 'eskul tujuan'}`);
      setIsPullModalOpen(false);
      setSelectedPullIds(new Set());
    },
    onError: (err: unknown) => {
      const errObj = err as { message?: string };
      toast.error(errObj.message || 'Gagal menarik anggota dari eskul lain');
    }
  });

  const addPembinaMutation = useMutation({
    mutationFn: (payload: { guru_id: string; jenis_kegiatan_id: string; assignment_flag?: string; custom_title?: string }) =>
      addPembinaKegiatanEskul(payload.jenis_kegiatan_id, [payload.guru_id], tahunPelajaranId, {
        assignment_flag: payload.assignment_flag || undefined,
        custom_title: payload.custom_title || undefined,
        is_leader: payload.assignment_flag === 'PEMBINA_UTAMA' ? true : undefined,
      }),
    onSuccess: async () => {
      await syncStrukturCache(queryClient);
      toast.success('Pembina eskul berhasil ditambahkan');
      setIsAddModalOpen(false);
      resetPembinaForm();
    },
    onError: (err: unknown) => {
      const errObj = err as { message?: string };
      toast.error(errObj.message || 'Gagal menambahkan pembina');
    }
  });

  const removePembinaMutation = useMutation({
    mutationFn: removePembinaKegiatanEskul,
    onSuccess: async (res) => {
      await syncStrukturCache(queryClient);
      toast.success(res?.message || 'Pembina eskul berhasil dihapus');
    },
    onError: (err: unknown) => {
      const errObj = err as { message?: string };
      toast.error(errObj.message || 'Gagal menghapus pembina');
    }
  });

  const resetWizardForm = useCallback(() => {
    const defaultEskulId = eskulList.length === 1 ? eskulList[0].id : '';
    setCurrentStep(defaultEskulId ? 2 : 1);
    setSelectedWizardEskulId(defaultEskulId);
    setSelectedWizardSiswaIds(new Set());
    setSelectedSiswaMap({});
    setWizardSiswaSearch('');
    setWizardSiswaKelasId('');
  }, [eskulList]);

  const resetPembinaForm = useCallback(() => {
    setSelectedFormGuruId('');
    setSelectedFormEskulId(eskulList.length === 1 ? eskulList[0].id : '');
    setSelectedFormFlag('');
    setSelectedFormCustomTitle('');
  }, [eskulList]);

  const handleOpenAddModal = useCallback((type: 'ANGGOTA' | 'PEMBINA') => {
    if (type === 'ANGGOTA') {
      resetWizardForm();
    } else {
      resetPembinaForm();
    }
    setIsAddModalOpen(true);
  }, [resetWizardForm, resetPembinaForm]);

  const handleToggleSiswa = useCallback((siswaId: string) => {
    const matched = siswaPickerList.find((s) => s.siswa_akademik_id === siswaId);
    if (matched) {
      setSelectedSiswaMap((prev) => ({ ...prev, [siswaId]: matched }));
    }
    setSelectedWizardSiswaIds(prev => {
      const next = new Set(prev);
      if (next.has(siswaId)) next.delete(siswaId);
      else next.add(siswaId);
      return next;
    });
  }, [siswaPickerList]);

  const handleSelectAllSiswa = useCallback(() => {
    if (selectedWizardSiswaIds.size === siswaPickerList.length) {
      setSelectedWizardSiswaIds(new Set());
    } else {
      const cacheEntries: Record<string, SiswaAkademikPickerItem> = {};
      siswaPickerList.forEach((s) => {
        cacheEntries[s.siswa_akademik_id] = s;
      });
      setSelectedSiswaMap((prev) => ({ ...prev, ...cacheEntries }));
      setSelectedWizardSiswaIds(new Set(siswaPickerList?.map(s => s.siswa_akademik_id) ?? []));
    }
  }, [selectedWizardSiswaIds.size, siswaPickerList]);

  const handleSaveWizard = useCallback(async () => {
    const payload = {
      eskulId: selectedWizardEskulId,
      siswaIds: Array.from(selectedWizardSiswaIds),
    };
    const parsed = eskulAssignmentSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Data penugasan tidak valid');
      return;
    }
    try {
      await addAnggotaMutation.mutateAsync({
        jenis_kegiatan_id: selectedWizardEskulId,
        siswa_akademik_ids: Array.from(selectedWizardSiswaIds)
      });
    } catch {
      // Error sudah ditangani melalui onError mutation
    }
  }, [selectedWizardEskulId, selectedWizardSiswaIds, addAnggotaMutation]);

  const handleSavePembinaForm = useCallback(async () => {
    const payload = {
      eskulId: selectedFormEskulId,
      guruId: selectedFormGuruId,
    };
    const parsed = eskulAssignmentSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Data penugasan tidak valid');
      return;
    }
    try {
      await addPembinaMutation.mutateAsync({
        guru_id: selectedFormGuruId,
        jenis_kegiatan_id: selectedFormEskulId,
        assignment_flag: selectedFormFlag || undefined,
        custom_title: selectedFormCustomTitle.trim() || undefined,
      });
    } catch {
      // Error sudah ditangani melalui onError mutation
    }
  }, [selectedFormGuruId, selectedFormEskulId, selectedFormFlag, selectedFormCustomTitle, addPembinaMutation]);

  const handleDeleteAnggota = useCallback(async (item: AnggotaKegiatanEskulItem) => {
    const ok = await confirm({
      title: 'Hapus Anggota Ekstrakurikuler?',
      description: `Apakah Anda yakin ingin menghapus ${item.nama_siswa} dari eskul ${item.nama_kegiatan}?`,
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      style: 'danger'
    });
    if (ok) {
      try {
        await removeAnggotaMutation.mutateAsync(item.id);
      } catch {
        // Error sudah ditangani melalui onError mutation
      }
    }
  }, [confirm, removeAnggotaMutation]);

  const handleToggleMoveSelect = useCallback((anggotaId: string) => {
    setSelectedMoveIds((prev) => {
      const next = new Set(prev);
      if (next.has(anggotaId)) next.delete(anggotaId);
      else next.add(anggotaId);
      return next;
    });
  }, []);

  const handleToggleGroupSelect = useCallback((groupItems: AnggotaKegiatanEskulItem[]) => {
    setSelectedMoveIds((prev) => {
      const next = new Set(prev);
      const groupIds = groupItems?.map((it) => it.id) ?? [];
      const allSelected = groupIds.length > 0 && groupIds.every((id) => next.has(id));
      if (allSelected) {
        groupIds.forEach((id) => next.delete(id));
      } else {
        groupIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }, []);

  const handleOpenSingleMove = useCallback((item: AnggotaKegiatanEskulItem) => {
    setSingleMoveItem(item);
    setMoveTargetEskulId('');
    setIsMoveModalOpen(true);
  }, []);

  const handleOpenBulkMove = useCallback(() => {
    if (selectedMoveIds.size === 0) return;
    setSingleMoveItem(null);
    setMoveTargetEskulId('');
    setIsMoveModalOpen(true);
  }, [selectedMoveIds.size]);

  const handleConfirmMove = useCallback(async () => {
    const ids = singleMoveItem ? [singleMoveItem.id] : Array.from(selectedMoveIds);
    if (ids.length === 0 || !moveTargetEskulId) {
      toast.error('Pilih ekstrakurikuler tujuan terlebih dahulu');
      return;
    }
    try {
      await moveAnggotaMutation.mutateAsync({
        anggotaIds: ids,
        targetEskulId: moveTargetEskulId,
      });
    } catch {
      // Error sudah ditangani melalui onError mutation
    }
  }, [singleMoveItem, selectedMoveIds, moveTargetEskulId, moveAnggotaMutation]);

  const handleOpenPullModal = useCallback(() => {
    const defaultTarget = eskulList[0]?.id || '';
    const candidateSources = allEskulList.filter((e) => e.id !== defaultTarget);
    const preferredSource =
      candidateSources.find((e) =>
        rawMembers.some((m) => (m.jenis_kegiatan_id || m.eskul_id) === e.id)
      ) || candidateSources[0];
    setPullTargetEskulId(defaultTarget);
    setPullSourceEskulId(preferredSource?.id || '');
    setPullMode('MOVE');
    setPullSearch('');
    setPullKelasFilter('');
    setSelectedPullIds(new Set());
    setIsPullModalOpen(true);
  }, [eskulList, allEskulList, rawMembers]);

  const pullSourceMembers = useMemo(() => {
    if (!pullSourceEskulId) return [];
    const targetMemberSiswaIds = new Set(
      rawMembers
        .filter((m) => (m.jenis_kegiatan_id || m.eskul_id) === pullTargetEskulId)
        .map((m) => m.siswa_akademik_id)
    );
    const q = pullSearch.trim().toLowerCase();
    return rawMembers
      .filter((m) => (m.jenis_kegiatan_id || m.eskul_id) === pullSourceEskulId)
      .filter((m) => (!pullKelasFilter ? true : m.kelas_id === pullKelasFilter))
      .filter((m) => {
        if (!q) return true;
        return (
          m.nama_siswa?.toLowerCase().includes(q) ||
          m.nis?.toLowerCase().includes(q) ||
          (m.nama_kelas || m.kelas || '').toLowerCase().includes(q)
        );
      })
      .map((m) => ({
        ...m,
        alreadyInTarget: targetMemberSiswaIds.has(m.siswa_akademik_id),
      }));
  }, [rawMembers, pullSourceEskulId, pullTargetEskulId, pullKelasFilter, pullSearch]);

  const handleTogglePullSelect = useCallback((anggotaId: string) => {
    setSelectedPullIds((prev) => {
      const next = new Set(prev);
      if (next.has(anggotaId)) next.delete(anggotaId);
      else next.add(anggotaId);
      return next;
    });
  }, []);

  const handleTogglePullSelectAll = useCallback(() => {
    const selectableIds = pullSourceMembers
      .filter((m) => !(pullMode === 'COPY' && m.alreadyInTarget))
      .map((m) => m.id);
    if (selectableIds.length === 0) return;
    setSelectedPullIds((prev) => {
      const allChecked = selectableIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allChecked) selectableIds.forEach((id) => next.delete(id));
      else selectableIds.forEach((id) => next.add(id));
      return next;
    });
  }, [pullSourceMembers, pullMode]);

  const handleConfirmPull = useCallback(async () => {
    if (!pullTargetEskulId || selectedPullIds.size === 0) {
      toast.error('Pilih eskul tujuan dan minimal 1 siswa');
      return;
    }
    try {
      await pullAnggotaMutation.mutateAsync({
        targetEskulId: pullTargetEskulId,
        sourceAnggotaIds: Array.from(selectedPullIds),
        mode: pullMode,
      });
    } catch {
      // Error sudah ditangani melalui onError mutation
    }
  }, [pullTargetEskulId, selectedPullIds, pullMode, pullAnggotaMutation]);

  const handleDeletePembina = useCallback(async (item: PembinaKegiatanEskulItem) => {
    const ok = await confirm({
      title: 'Hapus Pembina Ekstrakurikuler?',
      description: `Apakah Anda yakin ingin menghapus ${item.nama_guru} dari pembina ${item.nama_kegiatan}?`,
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      style: 'danger'
    });
    if (ok) {
      try {
        await removePembinaMutation.mutateAsync(item.id);
      } catch {
        // Error sudah ditangani melalui onError mutation
      }
    }
  }, [confirm, removePembinaMutation]);

  // Grouped members by eskul
  const filteredMembers = useMemo(() => {
    if (!memberSearch.trim()) return members;
    const q = memberSearch.toLowerCase();
    return members.filter(m => 
      m.nama_siswa?.toLowerCase().includes(q) ||
      m.nis?.toLowerCase().includes(q) ||
      (m.nama_kelas || (m as any).kelas)?.toLowerCase().includes(q) ||
      (m.nama_kegiatan || (m as any).eskul_nama)?.toLowerCase().includes(q)
    );
  }, [members, memberSearch]);

  const groupedMembers = useMemo(() => {
    const groups: Record<string, { eskul: JenisKegiatanMaster | undefined; items: AnggotaKegiatanEskulItem[] }> = {};
    (eskulList ?? []).forEach(e => {
      groups[e.id] = { eskul: e, items: [] };
    });
    (filteredMembers ?? []).forEach(m => {
      const targetId = m.jenis_kegiatan_id || (m as any).eskul_id;
      if (targetId && groups[targetId]) {
        groups[targetId].items.push({
          ...m,
          jenis_kegiatan_id: targetId,
          nama_kelas: m.nama_kelas || (m as any).kelas || '-',
          nama_kegiatan: m.nama_kegiatan || (m as any).eskul_nama || '-',
        });
      }
    });
    return Object.values(groups)
      .filter(g => g.eskul !== undefined)
      .sort((a, b) => (b.items.length > 0 ? 1 : 0) - (a.items.length > 0 ? 1 : 0));
  }, [eskulList, filteredMembers]);

  // Grouped pembinas by eskul
  const filteredPembinas = useMemo(() => {
    if (!pembinaSearch.trim()) return pembinas;
    const q = pembinaSearch.toLowerCase();
    return pembinas.filter(p => 
      p.nama_guru?.toLowerCase().includes(q) ||
      p.nip?.toLowerCase().includes(q) ||
      (p.nama_kegiatan || (p as any).eskul_nama)?.toLowerCase().includes(q)
    );
  }, [pembinas, pembinaSearch]);

  const groupedPembinas = useMemo(() => {
    const groups: Record<string, { eskul: JenisKegiatanMaster | undefined; items: PembinaKegiatanEskulItem[] }> = {};
    (eskulList ?? []).forEach(e => {
      groups[e.id] = { eskul: e, items: [] };
    });
    (filteredPembinas ?? []).forEach(p => {
      const targetId = p.jenis_kegiatan_id || (p as any).eskul_id;
      if (targetId && groups[targetId]) {
        groups[targetId].items.push({
          ...p,
          jenis_kegiatan_id: targetId,
          nama_kegiatan: p.nama_kegiatan || (p as any).eskul_nama || '-',
        });
      }
    });
    return Object.values(groups)
      .filter(g => g.eskul !== undefined)
      .sort((a, b) => (b.items.length > 0 ? 1 : 0) - (a.items.length > 0 ? 1 : 0));
  }, [eskulList, filteredPembinas]);

  const wizardEskulName = useMemo(() => {
    return eskulList.find(e => e.id === selectedWizardEskulId)?.nama || '-';
  }, [eskulList, selectedWizardEskulId]);

  const selectedSiswaDetails = useMemo(() => {
    const currentById = new Map(siswaPickerList?.map((s) => [s.siswa_akademik_id, s]) ?? []);
    return Array.from(selectedWizardSiswaIds)
      ?.map((id) => currentById.get(id) || selectedSiswaMap[id])
      .filter((item): item is SiswaAkademikPickerItem => Boolean(item)) ?? [];
  }, [siswaPickerList, selectedWizardSiswaIds, selectedSiswaMap]);

  const submittingForm = addAnggotaMutation.isPending || addPembinaMutation.isPending;

  const breadcrumbs = useMemo(() => [
    { label: 'Presensi', path: '/attendance' },
    { label: 'Anggota Eskul & Pembiasaan' }
  ], []);

  const [lockingEskulId, setLockingEskulId] = useState<string | null>(null);

  const handleToggleRegistrationLock = useCallback(
    async (eskul: JenisKegiatanMaster) => {
      setLockingEskulId(eskul.id);
      try {
        const nextLocked = !Boolean(eskul.is_registration_locked);
        await jenisKegiatanMasterApi.setRegistrationLock(eskul.id, nextLocked);
        toast.success(
          nextLocked
            ? `Pendaftaran mandiri siswa untuk ${eskul.nama} dikunci.`
            : `Pendaftaran mandiri siswa untuk ${eskul.nama} dibuka.`
        );
        queryClient.invalidateQueries({ queryKey: ['jenis-kegiatan-master'] });
        queryClient.invalidateQueries({ queryKey: ['eskul-list'] });
        queryClient.invalidateQueries({ queryKey: ['siswa-ekskul-masters'] });
      } catch (err: any) {
        toast.error(err?.response?.data?.message || err?.message || 'Gagal mengubah kunci pendaftaran');
      } finally {
        setLockingEskulId(null);
      }
    },
    [queryClient]
  );

  const tabOptions = useMemo(() => [
    { id: 'ANGGOTA', label: 'Daftar Anggota (Siswa)', icon: Users },
    { id: 'PEMBINA', label: 'Daftar Pembina (Guru)', icon: UserCheck },
  ], []);

  const topToolbar = (
    <div className="flex items-center justify-end gap-2 flex-wrap">
      {activeTab === 'ANGGOTA' && allEskulList.length > 1 && eskulList.length > 0 && (
        <Button
          type="button"
          variant="toolbarOutline"
          size="toolbar"
          onClick={handleOpenPullModal}
          className="flex items-center gap-1.5 font-bold rounded-xl"
        >
          <ArrowRightLeft className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          Tarik dari Eskul Lain
        </Button>
      )}
      <Button
        variant="toolbarPrimary"
        size="toolbar"
        onClick={() => handleOpenAddModal(activeTab)}
        className="flex items-center gap-1.5 font-bold rounded-xl shadow-md"
      >
        <Plus className="w-4 h-4" />
        {activeTab === 'ANGGOTA' ? 'Tambah Anggota Siswa' : 'Tambah Pembina Guru'}
      </Button>
    </div>
  );

  const mainBody = (
    <>
      <SectionCard fullWidth className="flex flex-col w-full min-w-0 border-none shadow-none bg-transparent p-0">
      <div className="space-y-6">
        {hideLayout && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <TabSwitcher
              tabs={tabOptions}
              activeTab={activeTab}
              onChange={(id) => setActiveTab(id as 'ANGGOTA' | 'PEMBINA')}
            />
            {topToolbar}
          </div>
        )}
        {!hideLayout && (
          <TabSwitcher
            tabs={tabOptions}
            activeTab={activeTab}
            onChange={(id) => setActiveTab(id as 'ANGGOTA' | 'PEMBINA')}
          />
        )}

            {/* TAB CONTENT: ANGGOTA (SISWA) */}
            {activeTab === 'ANGGOTA' && (
              <div className="space-y-6">
                {/* Search Bar */}
                <div className="flex items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                  <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="memberSearchInput"
                      aria-label="Cari siswa anggota eskul"
                      value={memberSearch}
                      onChange={e => setMemberSearch(e.target.value)}
                      placeholder="Cari nama siswa, NIS, kelas, atau kegiatan..."
                      className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                    />
                  </div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    Total: {filteredMembers.length} Penugasan
                  </div>
                </div>

                {selectedMoveIds.size > 0 && eskulList.length > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 shadow-xs">
                    <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
                      {selectedMoveIds.size} anggota siswa dipilih untuk dipindahkan
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedMoveIds(new Set())}
                        className="h-8 text-xs font-bold"
                      >
                        Batal Pilih
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={handleOpenBulkMove}
                        className="h-8 text-xs font-bold"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 mr-1.5" />
                        Pindahkan ke Eskul Lain ({selectedMoveIds.size})
                      </Button>
                    </div>
                  </div>
                )}

                {/* Grouped Eskul Cards List */}
                {loadingData || loadingEskul ? (
                  <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
                    <Loader size="lg" />
                    <span className="text-xs font-medium">Memuat data anggota kegiatan...</span>
                  </div>
                ) : groupedMembers.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-8 text-center">
                    <AlertCircle className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-3" />
                    <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">Belum Ada Data Kegiatan</h4>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm">
                      Silakan buat jenis kegiatan eskul terlebih dahulu di Master Jenis Kegiatan.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupedMembers?.map(group => {
                      if (!group.eskul) return null;
                      return (
                        <div 
                          key={group.eskul.id} 
                          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden"
                        >
                          <div className="px-5 py-3.5 bg-slate-50/60 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                                <BookOpen className="w-4 h-4" />
                              </div>
                              <div>
                                <h4 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
                                  {group.eskul.nama}
                                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border border-indigo-100/60 dark:border-indigo-800">
                                    {group.eskul.tipe}
                                  </span>
                                </h4>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 flex-wrap">
                              <button
                                type="button"
                                disabled={lockingEskulId === group.eskul.id}
                                onClick={() => handleToggleRegistrationLock(group.eskul!)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                                  group.eskul.is_registration_locked
                                    ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                }`}
                                title={
                                  group.eskul.is_registration_locked
                                    ? 'Klik untuk membuka pendaftaran mandiri siswa dari form biodata'
                                    : 'Klik untuk mengunci pendaftaran mandiri siswa dari form biodata'
                                }
                              >
                                {group.eskul.is_registration_locked ? (
                                  <>
                                    <Lock className="w-3 h-3" />
                                    <span>Pendaftaran Dikunci</span>
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="w-3 h-3" />
                                    <span>Pendaftaran Terbuka</span>
                                  </>
                                )}
                              </button>
                              {group.items.length > 0 && eskulList.length > 1 && (
                                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={group.items.length > 0 && group.items.every((it) => selectedMoveIds.has(it.id))}
                                    onChange={() => handleToggleGroupSelect(group.items)}
                                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                  />
                                  <span>Pilih Semua</span>
                                </label>
                              )}
                              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                {group.items.length} Anggota Terdaftar
                              </span>
                            </div>
                          </div>

                          {group.items.length === 0 ? (
                            <div className="px-5 py-6 text-center text-xs text-slate-400">
                              Belum ada anggota siswa yang terdaftar di kegiatan ini.
                            </div>
                          ) : isMobile ? (
                            <div className="p-3 space-y-2">
                              {group.items?.map((item) => (
                                <div key={item.id} className="p-3 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {eskulList.length > 1 && (
                                      <input
                                        type="checkbox"
                                        aria-label={`Pilih ${item.nama_siswa}`}
                                        checked={selectedMoveIds.has(item.id)}
                                        onChange={() => handleToggleMoveSelect(item.id)}
                                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                                      />
                                    )}
                                    <div className="space-y-0.5 min-w-0">
                                      <span className="font-extrabold text-xs text-slate-800 dark:text-slate-100 block truncate">
                                        {item.nama_siswa}
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-mono text-slate-400">NIS: {item.nis || '-'}</span>
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                          {item.nama_kelas || '-'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {eskulList.length > 1 && (
                                      <button
                                        type="button"
                                        aria-label={`Pindahkan ${item.nama_siswa}`}
                                        onClick={() => handleOpenSingleMove(item)}
                                        className="p-2 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
                                        title="Pindahkan ke eskul lain"
                                      >
                                        <ArrowRightLeft className="w-4 h-4" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      aria-label={`Hapus ${item.nama_siswa}`}
                                      onClick={() => handleDeleteAnggota(item)}
                                      className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                                      title="Hapus dari eskul"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-slate-50/30 dark:bg-slate-800/20 text-slate-400 font-semibold border-b border-slate-100 dark:border-slate-800">
                                  <tr>
                                    {eskulList.length > 1 && (
                                      <th className="px-4 py-2.5 w-10 text-center">
                                        <input
                                          type="checkbox"
                                          aria-label={`Pilih semua anggota ${group.eskul.nama}`}
                                          checked={group.items.length > 0 && group.items.every((it) => selectedMoveIds.has(it.id))}
                                          onChange={() => handleToggleGroupSelect(group.items)}
                                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                        />
                                      </th>
                                    )}
                                    <th className="px-5 py-2.5 w-12 text-center">No</th>
                                    <th className="px-5 py-2.5">NIS</th>
                                    <th className="px-5 py-2.5">Nama Siswa</th>
                                    <th className="px-5 py-2.5">Kelas</th>
                                    <th className="px-5 py-2.5 text-right">Aksi</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {group.items?.map((item, idx) => (
                                    <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/10 transition-colors">
                                      {eskulList.length > 1 && (
                                        <td className="px-4 py-2.5 text-center">
                                          <input
                                            type="checkbox"
                                            aria-label={`Pilih ${item.nama_siswa}`}
                                            checked={selectedMoveIds.has(item.id)}
                                            onChange={() => handleToggleMoveSelect(item.id)}
                                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                          />
                                        </td>
                                      )}
                                      <td className="px-5 py-2.5 text-center text-slate-400 font-bold">{idx + 1}</td>
                                      <td className="px-5 py-2.5 font-mono text-slate-500">{item.nis || '-'}</td>
                                      <td className="px-5 py-2.5 font-bold text-slate-800 dark:text-slate-100">{item.nama_siswa}</td>
                                      <td className="px-5 py-2.5">
                                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                          {item.nama_kelas || '-'}
                                        </span>
                                      </td>
                                      <td className="px-5 py-2.5 text-right">
                                        <div className="inline-flex items-center gap-1">
                                          {eskulList.length > 1 && (
                                            <button
                                              type="button"
                                              aria-label={`Pindahkan ${item.nama_siswa}`}
                                              onClick={() => handleOpenSingleMove(item)}
                                              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer"
                                              title="Pindahkan ke eskul lain"
                                            >
                                              <ArrowRightLeft className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            aria-label={`Hapus ${item.nama_siswa}`}
                                            onClick={() => handleDeleteAnggota(item)}
                                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                                            title="Hapus dari eskul"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: PEMBINA (GURU) */}
            {activeTab === 'PEMBINA' && (
              <div className="space-y-6">
                {/* Search Bar */}
                <div className="flex items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                  <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="pembinaSearchInput"
                      aria-label="Cari guru pembina eskul"
                      value={pembinaSearch}
                      onChange={e => setPembinaSearch(e.target.value)}
                      placeholder="Cari nama guru, NIP, atau kegiatan..."
                      className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                    />
                  </div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    Total: {filteredPembinas.length} Pembina
                  </div>
                </div>

                {/* Grouped Pembinas Cards List */}
                {loadingData || loadingEskul ? (
                  <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
                    <Loader size="lg" />
                    <span className="text-xs font-medium">Memuat data pembina kegiatan...</span>
                  </div>
                ) : groupedPembinas.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-8 text-center">
                    <AlertCircle className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-3" />
                    <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">Belum Ada Data Kegiatan</h4>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm">
                      Silakan buat jenis kegiatan eskul terlebih dahulu di Master Jenis Kegiatan.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupedPembinas?.map(group => {
                      if (!group.eskul) return null;
                      return (
                        <div 
                          key={group.eskul.id} 
                          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden"
                        >
                          <div className="px-5 py-3.5 bg-slate-50/60 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                                <BookOpen className="w-4 h-4" />
                              </div>
                              <div>
                                <h4 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
                                  {group.eskul.nama}
                                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border border-indigo-100/60 dark:border-indigo-800">
                                    {group.eskul.tipe}
                                  </span>
                                </h4>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                              {group.items.length} Pembina Terdaftar
                            </span>
                          </div>

                          {group.items.length === 0 ? (
                            <div className="px-5 py-6 text-center text-xs text-slate-400">
                              Belum ada pembina guru yang terdaftar di kegiatan ini.
                            </div>
                          ) : isMobile ? (
                            <div className="p-3 space-y-2">
                              {group.items.map((item) => (
                                <div key={item.id} className="p-3 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                  <div className="space-y-0.5 min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-extrabold text-xs text-slate-800 dark:text-slate-100 truncate">
                                        {item.nama_guru}
                                      </span>
                                      {(item.custom_title || item.assignment_flag) && (
                                        <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[9px] font-bold border border-rose-200/70 dark:border-rose-800">
                                          {item.custom_title || getFlagLabel('PEMBINA_ESKUL', item.assignment_flag)}
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] font-mono text-slate-400">NIP: {item.nip || '-'}</span>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={`Hapus pembina ${item.nama_guru}`}
                                    onClick={() => handleDeletePembina(item)}
                                    className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors shrink-0"
                                    title="Hapus pembina"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-slate-50/30 dark:bg-slate-800/20 text-slate-400 font-semibold border-b border-slate-100 dark:border-slate-800">
                                  <tr>
                                    <th className="px-5 py-2.5 w-12 text-center">No</th>
                                    <th className="px-5 py-2.5">NIP</th>
                                    <th className="px-5 py-2.5">Nama Guru Pembina</th>
                                    <th className="px-5 py-2.5 text-right">Aksi</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {group.items?.map((item, idx) => (
                                    <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/10 transition-colors">
                                      <td className="px-5 py-2.5 text-center text-slate-400 font-bold">{idx + 1}</td>
                                      <td className="px-5 py-2.5 font-mono text-slate-500">{item.nip || '-'}</td>
                                      <td className="px-5 py-2.5 font-bold text-slate-800 dark:text-slate-100">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span>{item.nama_guru}</span>
                                          {(item.custom_title || item.assignment_flag) && (
                                            <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[10px] font-bold border border-rose-200/70 dark:border-rose-800">
                                              {item.custom_title || getFlagLabel('PEMBINA_ESKUL', item.assignment_flag)}
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td className="px-5 py-2.5 text-right">
                                        <button
                                          type="button"
                                          aria-label={`Hapus pembina ${item.nama_guru}`}
                                          onClick={() => handleDeletePembina(item)}
                                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                                          title="Hapus pembina"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </SectionCard>

        {/* Modals */}
        {isAddModalOpen && activeTab === 'ANGGOTA' && (
          <AnggotaEskulWizardModal
            isOpen={isAddModalOpen}
            onClose={() => setIsAddModalOpen(false)}
            currentStep={currentStep}
            setCurrentStep={setCurrentStep}
            eskulList={eskulList}
            classes={classes}
            selectedWizardEskulId={selectedWizardEskulId}
            setSelectedWizardEskulId={setSelectedWizardEskulId}
            selectedWizardSiswaIds={selectedWizardSiswaIds}
            wizardSiswaSearch={wizardSiswaSearch}
            setWizardSiswaSearch={setWizardSiswaSearch}
            wizardSiswaKelasId={wizardSiswaKelasId}
            setWizardSiswaKelasId={setWizardSiswaKelasId}
            siswaPickerList={siswaPickerList}
            loadingPicker={loadingPicker}
            handleSelectAllSiswa={handleSelectAllSiswa}
            handleToggleSiswa={handleToggleSiswa}
            wizardEskulName={wizardEskulName}
            selectedSiswaDetails={selectedSiswaDetails}
            handleSaveWizard={handleSaveWizard}
            submittingForm={submittingForm}
          />
        )}

        {isAddModalOpen && activeTab === 'PEMBINA' && (
          <PembinaEskulModal
            isOpen={isAddModalOpen}
            onClose={() => setIsAddModalOpen(false)}
            selectedFormGuruId={selectedFormGuruId}
            setSelectedFormGuruId={setSelectedFormGuruId}
            selectedFormEskulId={selectedFormEskulId}
            setSelectedFormEskulId={setSelectedFormEskulId}
            selectedFormFlag={selectedFormFlag}
            setSelectedFormFlag={setSelectedFormFlag}
            selectedFormCustomTitle={selectedFormCustomTitle}
            setSelectedFormCustomTitle={setSelectedFormCustomTitle}
            guruPickerList={guruPickerList}
            eskulList={eskulList}
            loadingPicker={loadingPicker}
            submittingForm={submittingForm}
            handleSavePembinaForm={handleSavePembinaForm}
          />
        )}

        {/* Modal Pindahkan Anggota Eskul (Satuan / Massal) */}
        <Modal
          isOpen={isMoveModalOpen}
          onClose={() => {
            if (!moveAnggotaMutation.isPending) {
              setIsMoveModalOpen(false);
              setSingleMoveItem(null);
            }
          }}
          title="Pindahkan Ekstrakurikuler Anggota"
          size="md"
        >
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Anggota yang Akan Dipindahkan
              </p>
              {singleMoveItem ? (
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {singleMoveItem.nama_siswa}{' '}
                  <span className="text-xs font-semibold text-slate-500">
                    ({singleMoveItem.nama_kelas || '-'} • dari {singleMoveItem.nama_kegiatan || singleMoveItem.eskul_nama || '-'})
                  </span>
                </p>
              ) : (
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {selectedMoveIds.size} Siswa Terpilih
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                Data pilihan ekstrakurikuler pada biodata siswa juga akan otomatis disinkronkan agar tidak kembali ke eskul lama.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Pilih Ekstrakurikuler Tujuan <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                value={moveTargetEskulId}
                onValueChange={setMoveTargetEskulId}
                options={eskulList
                  ?.filter((e) => !singleMoveItem || e.id !== (singleMoveItem.jenis_kegiatan_id || singleMoveItem.eskul_id))
                  ?.map((e) => ({
                    value: e.id,
                    label: e.nama,
                  })) ?? []}
                placeholder="Cari & pilih eskul tujuan (mis. Futsal, Bola Voli)..."
                triggerClassName="h-10 text-xs font-bold rounded-xl"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={moveAnggotaMutation.isPending}
                onClick={() => {
                  setIsMoveModalOpen(false);
                  setSingleMoveItem(null);
                }}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={moveAnggotaMutation.isPending || !moveTargetEskulId}
                onClick={handleConfirmMove}
              >
                <Check className="w-3.5 h-3.5 mr-1.5" />
                {moveAnggotaMutation.isPending ? 'Memindahkan...' : 'Pindahkan Sekarang'}
              </Button>
            </div>
          </div>
        </Modal>

        {/* Modal Tarik Anggota dari Eskul Lain (untuk Pembina & Pelatih Guru Internal) */}
        <Modal
          isOpen={isPullModalOpen}
          onClose={() => !pullAnggotaMutation.isPending && setIsPullModalOpen(false)}
          title="Tarik Anggota dari Eskul Lain"
          size="lg"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Dari Eskul Asal
                </label>
                <SearchableSelect
                  value={pullSourceEskulId}
                  onValueChange={(val) => {
                    setPullSourceEskulId(val);
                    setSelectedPullIds(new Set());
                  }}
                  options={allEskulList
                    ?.filter((e) => e.id !== pullTargetEskulId)
                    ?.map((e) => {
                      const count = rawMembers.filter((m) => (m.jenis_kegiatan_id || m.eskul_id) === e.id).length;
                      return {
                        value: e.id,
                        label: `${e.nama} (${count} Siswa)`,
                      };
                    }) ?? []}
                  placeholder="Pilih eskul sumber (mis. Olahraga)..."
                  triggerClassName="h-10 text-xs font-bold rounded-xl"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Masukkan ke Eskul Tujuan
                </label>
                <SearchableSelect
                  value={pullTargetEskulId}
                  onValueChange={(val) => {
                    setPullTargetEskulId(val);
                    if (val === pullSourceEskulId) {
                      const alt = allEskulList.find((e) => e.id !== val);
                      setPullSourceEskulId(alt?.id || '');
                    }
                    setSelectedPullIds(new Set());
                  }}
                  options={eskulList?.map((e) => ({
                    value: e.id,
                    label: e.nama,
                  })) ?? []}
                  placeholder="Pilih eskul binaan Anda..."
                  triggerClassName="h-10 text-xs font-bold rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPullMode('MOVE')}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  pullMode === 'MOVE'
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Pindahkan (Keluar dari Eskul Asal)
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Cocok untuk memecah anggota lama (mis. dari Olahraga ke Futsal).
                </p>
              </button>
              <button
                type="button"
                onClick={() => setPullMode('COPY')}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  pullMode === 'COPY'
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Salin Saja (Tetap Ada di Eskul Asal)
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Siswa terdaftar ganda di kedua ekstrakurikuler.
                </p>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pullSearch}
                  onChange={(e) => setPullSearch(e.target.value)}
                  placeholder="Cari nama siswa, NIS, atau kelas..."
                  className="w-full pl-9 pr-3 h-9 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                />
              </div>
              <SearchableSelect
                value={pullKelasFilter}
                onValueChange={setPullKelasFilter}
                options={[
                  { value: '', label: 'Semua Kelas' },
                  ...(classes?.map((c) => ({ value: c.id, label: c.nama_kelas })) ?? []),
                ]}
                placeholder="Filter kelas..."
                triggerClassName="h-9 text-xs font-semibold rounded-xl sm:w-48"
              />
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={
                      pullSourceMembers.length > 0 &&
                      pullSourceMembers
                        .filter((m) => !(pullMode === 'COPY' && m.alreadyInTarget))
                        .every((m) => selectedPullIds.has(m.id))
                    }
                    onChange={handleTogglePullSelectAll}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span>Pilih Semua Tampil ({pullSourceMembers.length})</span>
                </label>
                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                  {selectedPullIds.size} dipilih
                </span>
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {pullSourceMembers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Tidak ada siswa yang sesuai di eskul sumber terpilih.
                  </div>
                ) : (
                  pullSourceMembers?.map((m) => {
                    const isDisabled = pullMode === 'COPY' && m.alreadyInTarget;
                    const isChecked = selectedPullIds.has(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                          isDisabled
                            ? 'opacity-50 cursor-not-allowed bg-slate-50/40 dark:bg-slate-900'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={isDisabled}
                            checked={isChecked}
                            onChange={() => handleTogglePullSelect(m.id)}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {m.nama_siswa}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              NIS: {m.nis || '-'} • {m.nama_kelas || m.kelas || '-'}
                            </p>
                          </div>
                        </div>
                        {m.alreadyInTarget && (
                          <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 shrink-0">
                            Sudah Terdaftar
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pullAnggotaMutation.isPending}
                onClick={() => setIsPullModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={pullAnggotaMutation.isPending || !pullTargetEskulId || selectedPullIds.size === 0}
                onClick={handleConfirmPull}
              >
                <Check className="w-3.5 h-3.5 mr-1.5" />
                {pullAnggotaMutation.isPending
                  ? 'Memproses...'
                  : `Tarik ${selectedPullIds.size} Siswa`}
              </Button>
            </div>
          </div>
        </Modal>
    </>
  );

  if (hideLayout) {
    return (
      <PremiumFeatureGate feature="attendance_ops">
        {mainBody}
      </PremiumFeatureGate>
    );
  }

  return (
    <PremiumFeatureGate feature="attendance_ops">
      <AcademicPageLayout
        title="Anggota Eskul & Pembiasaan"
        description="Kelola pemetaan penugasan anggota siswa dan guru pembina untuk kegiatan ekstrakurikuler serta pembiasaan karakter."
        breadcrumbs={breadcrumbs}
        hardeningModuleKey="attendance_anggota_eskul"
        topSlot={topToolbar}
        instruction={{
          title: "Panduan Pemetaan Ekstrakurikuler",
          description: "Petakan siswa dan guru pembina ke dalam ekstrakurikuler atau kegiatan pembiasaan.",
          items: [
            { text: "Pilih tab Anggota Siswa atau Pembina Guru sesuai data yang ingin dikelola." },
            { text: "Gunakan Mode Matriks untuk checklist visual seluruh siswa dan kegiatan sekaligus." },
            { text: "Gunakan tombol Tambah untuk wizard penugasan cepat." }
          ]
        }}
      >
        {mainBody}
      </AcademicPageLayout>
    </PremiumFeatureGate>
  );
});
