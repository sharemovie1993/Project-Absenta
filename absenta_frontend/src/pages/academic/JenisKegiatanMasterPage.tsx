import React, { useEffect, useMemo, useState, useCallback, lazy, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { 
  SectionCard,
  Button,
  Input
} from '../../components/ui';
import { 
  ListChecks,
  GraduationCap,
  CheckCircle2,
  Sparkles
} from 'lucide-react';
import { jenisKegiatanMasterApi, type JenisKegiatanMaster } from '../../api/academic/jenisKegiatanMaster.api';
import { getJurusanList } from '../../api/academic/jurusan.api';
import { syncStrukturCache } from '../../helpers/strukturQuerySync';
import { useAuthStore } from '../../store/authStore';
import { useCapabilities } from '../../hooks/useCapabilities';
import toast from 'react-hot-toast';
import { useDebounce } from '../../hooks/useDebounce';
import { AcademicPageLayout } from '../../components/academic/AcademicPageLayout';
import { JenisKegiatanList } from '../../components/academic/jenis-kegiatan/JenisKegiatanList';
import useConfirm from '../../hooks/useConfirm';
import { exportDataToExcel } from '../../utils/export.utils';
import { Loader } from '../../components/ui/Loader';

const Modal = lazy(() => import('../../components/ui/Modal').then(module => ({ default: module.Modal })));
const JenisKegiatanForm = lazy(() => import('../../components/academic/jenis-kegiatan/JenisKegiatanForm').then(module => ({ default: module.JenisKegiatanForm })));

type ModalMode = 'create' | 'edit' | 'view' | null;

export default React.memo(function JenisKegiatanMasterPage() {
  const queryClient = useQueryClient();
  

  const invalidateJenisKegiatanCache = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['jenis-kegiatan-list'] });
    queryClient.invalidateQueries({ queryKey: ['jenis-kegiatan-eskul-list'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-config'] });
    queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
    void syncStrukturCache(queryClient);
  }, [queryClient]);

  const showConfirm = useConfirm();
  
  const { isKurikulum, isKesiswaan, isAdmin, can } = useCapabilities();
  const canManage = isAdmin || isKurikulum || isKesiswaan || can('academic.subjects.manage');
  const [search, setSearch] = useState('');
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [isSyncingDefaults, setIsSyncingDefaults] = useState(false);
  const [isJurusanGenOpen, setIsJurusanGenOpen] = useState(false);
  const [jurusanList, setJurusanList] = useState<Array<{ id: string; nama: string; kode?: string; singkatan?: string }>>([]);
  const [loadingJurusan, setLoadingJurusan] = useState(false);
  const [selectedJurusanMap, setSelectedJurusanMap] = useState<Record<string, { checked: boolean; nama: string }>>({});
  const [isGeneratingJurusan, setIsGeneratingJurusan] = useState(false);

  const { data: jenisKegiatanRes, isLoading: loading, refetch: fetchList } = useQuery({
    queryKey: ['jenis-kegiatan-list', search],
    queryFn: () => jenisKegiatanMasterApi.getAll({ limit: 100, search }),
    staleTime: 5 * 60 * 1000,
  });

  const items = jenisKegiatanRes?.data || [];

  const openCreate = () => { setSelectedId(undefined); setModalMode('create'); };
  const openEdit = (item: JenisKegiatanMaster) => { setSelectedId(item.id); setModalMode('edit'); };
  const openView = (item: JenisKegiatanMaster) => { setSelectedId(item.id); setModalMode('view'); };
  const closeModal = () => { setModalMode(null); setSelectedId(undefined); };

  const onFormSuccess = () => {
    closeModal();
    invalidateJenisKegiatanCache();
    fetchList();
  };

  const deleteItem = async (id: string) => { 
    const ok = await showConfirm({
      title: 'Hapus Kategori Kegiatan?',
      description: 'Menghapus kategori ini dapat berdampak pada data sesi yang sudah ada. Lanjutkan?',
      confirmText: 'Ya, Hapus',
      cancelText: 'Batal',
      style: 'danger'
    });

    if (!ok) return;

    try {
      const res = await jenisKegiatanMasterApi.delete(id); 
      if (res.success) {
        toast.success('Kategori berhasil dihapus');
        invalidateJenisKegiatanCache();
        fetchList(); 
      }
    } catch (error: unknown) {
      const err = error as { response?: { data?: { message?: string } } };
      toast.error(err.response?.data?.message || 'Gagal menghapus data');
    }
  };

  const handleToggleActive = useCallback(async (item: JenisKegiatanMaster) => {
    try {
      const targetState = !item.aktif;
      const res = await jenisKegiatanMasterApi.update(item.id, { aktif: targetState });
      if (res.success) {
        toast.success(`Kategori ${item.nama} berhasil ${targetState ? 'diaktifkan' : 'dinonaktifkan'}.`);
        fetchList();
      } else {
        toast.error(res.message || 'Gagal mengubah status');
      }
    } catch (error: unknown) {
      console.error(error);
      const err = error as { response?: { data?: { message?: string } } };
      toast.error(err.response?.data?.message || 'Gagal mengubah status');
    }
  }, [fetchList]);

  const handleSyncDefaults = useCallback(async () => {
    try {
      setIsSyncingDefaults(true);
      const res = await jenisKegiatanMasterApi.syncDefaults();
      if (res.success) {
        toast.success(res.message || 'Sinkronisasi kegiatan default selesai');
        invalidateJenisKegiatanCache();
        fetchList();
      } else {
        toast.error(res.message || 'Gagal menyinkronkan default');
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Gagal menyinkronkan kegiatan default');
    } finally {
      setIsSyncingDefaults(false);
    }
  }, [invalidateJenisKegiatanCache, fetchList]);

  const handleOpenJurusanGenerator = useCallback(async () => {
    setIsJurusanGenOpen(true);
    try {
      setLoadingJurusan(true);
      const res: any = await getJurusanList({ limit: 100 });
      const rows = Array.isArray(res) ? res : res?.data || [];
      setJurusanList(rows);
      const nextMap: Record<string, { checked: boolean; nama: string }> = {};
      rows.forEach((j: any) => {
        const kode = j.kode || j.singkatan || j.nama;
        nextMap[j.id] = {
          checked: false,
          nama: `Eskul ${kode}`,
        };
      });
      setSelectedJurusanMap(nextMap);
    } catch {
      toast.error('Gagal memuat daftar jurusan');
    } finally {
      setLoadingJurusan(false);
    }
  }, []);

  const handleSubmitJurusanGenerator = useCallback(async () => {
    const chosen = Object.entries(selectedJurusanMap)
      .filter(([, cfg]) => cfg.checked && cfg.nama.trim().length >= 2)
      .map(([jurusan_id, cfg]) => ({ jurusan_id, nama: cfg.nama.trim() }));
    if (chosen.length === 0) {
      toast.error('Centang minimal 1 jurusan dan isi nama eskulnya');
      return;
    }
    try {
      setIsGeneratingJurusan(true);
      const res = await jenisKegiatanMasterApi.generateJurusanEskul(chosen);
      if (res.success) {
        toast.success(res.message || 'Eskul binaan jurusan berhasil dibuat');
        setIsJurusanGenOpen(false);
        invalidateJenisKegiatanCache();
        fetchList();
      } else {
        toast.error(res.message || 'Gagal membuat eskul jurusan');
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Gagal membuat eskul jurusan');
    } finally {
      setIsGeneratingJurusan(false);
    }
  }, [selectedJurusanMap, invalidateJenisKegiatanCache, fetchList]);

  const handleExport = useCallback(() => {
    try {
      exportDataToExcel(items, [
        { header: 'Nama Kegiatan', accessor: (row) => row.nama || '', width: 25 },
        { header: 'Tipe', accessor: (row) => row.tipe || '', width: 15 },
        { header: 'Urutan', accessor: (row) => row.urutan || '', width: 10 },
        { header: 'Status', accessor: (row) => row.aktif ? 'Aktif' : 'Nonaktif', width: 15 }
      ], 'Laporan_Jenis_Kegiatan', 'DATA MASTER KATEGORI KEGIATAN');
      toast.success('Data berhasil diekspor');
    } catch (error: unknown) {
      const err = error as { message?: string };
      toast(err.message || 'Gagal mengekspor data', { icon: '⚠️' });
    }
  }, [items]);

  const academicStats = useMemo(() => [
    {
      title: "Total Kategori",
      value: items.length,
      icon: <ListChecks size={14} />,
      gradient: "from-blue-500 to-indigo-600"
    },
    {
      title: "Kategori Aktif",
      value: items.filter(i => i.aktif).length,
      icon: <ListChecks size={14} />,
      gradient: "from-emerald-500 to-teal-600"
    }
  ], [items]);

  const breadcrumbs = useMemo(() => [
    { label: 'Akademik' },
    { label: 'Jenis Kegiatan' },
  ], []);

  return (
    <AcademicPageLayout
      title="Jenis Kegiatan"
      description="Atur kategori kegiatan sekolah (seperti KBM, Ekskul, Upacara). Digunakan jika ada jenis kegiatan baru."
      stats={academicStats}
      isLoadingStats={loading}
      breadcrumbs={breadcrumbs}
      instruction={{
        title: "Tentang Kategori Kegiatan",
        description: (
          <div className="space-y-2">
            <p>Mengatur kategori aktivitas yang absensinya ingin dicatat oleh sekolah pada sistem presensi harian.</p>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-slate-500">
              <p><strong>Fungsi:</strong> Mengatur jenis kegiatan absensi sekolah.</p>
              <p><strong>Waktu Penggunaan:</strong> Hanya di awal pengaturan sistem sekolah atau ketika ada jenis kegiatan baru yang ingin ditambahkan.</p>
            </div>
          </div>
        ),
        items: [
          { text: "Tipe KBM & ESKUL akan mewajibkan input guru pengampu dan mata pelajaran." },
          { text: "Urutan menentukan posisi prioritas saat pemilihan jenis di form pendaftaran." }
        ]
      }}
      canView={true}
      hardeningModuleKey="jeniskegiatanmasterpage"
    >
      <SectionCard
        fullWidth
        noPadding
      >
        <JenisKegiatanList 
          items={items}
          loading={loading}
          search={search}
          onSearchChange={setSearch}
          onRefresh={fetchList}
          onExport={handleExport}
          onAdd={openCreate}
          onEdit={openEdit}
          onDelete={deleteItem}
          onView={openView}
          onToggleActive={handleToggleActive}
          onSyncDefaults={handleSyncDefaults}
          isSyncingDefaults={isSyncingDefaults}
          onOpenJurusanGenerator={handleOpenJurusanGenerator}
          canManage={canManage}
        />
      </SectionCard>

      <Suspense fallback={<div className="flex items-center justify-center p-8"><Loader size="lg" /></div>}>
        <Modal 
          isOpen={modalMode !== null} 
          onClose={closeModal} 
          title={
            <div className="flex items-center gap-3">
               <div className="w-10 h-10 bg-blue-50 dark:bg-blue-900/20 rounded-xl flex items-center justify-center text-blue-600 dark:text-blue-400">
                  <ListChecks size={20} />
               </div>
               <div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">Form Kategori</h2>
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                    {modalMode === 'create' ? 'Input Data Baru' : modalMode === 'edit' ? 'Update Data' : 'Informasi Detail'}
                  </p>
               </div>
            </div>
          }
          size="lg"
        >
          {modalMode && (
            <JenisKegiatanForm
              itemId={selectedId}
              mode={modalMode}
              onCancel={closeModal}
              onSuccess={onFormSuccess}
            />
          )}
        </Modal>

        <Modal
          isOpen={isJurusanGenOpen}
          onClose={() => setIsJurusanGenOpen(false)}
          title={
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-indigo-50 dark:bg-indigo-900/30 rounded-xl flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                <GraduationCap size={20} />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">
                  Generator Eskul Binaan Jurusan (Opt-In)
                </h2>
                <p className="text-[11px] text-slate-500 font-medium">
                  Centang hanya jurusan yang memiliki eskul aktif dan ubah namanya sesuai nama eskul asli (mis. Robotik, Barista).
                </p>
              </div>
            </div>
          }
          size="lg"
        >
          <div className="space-y-4">
            {loadingJurusan ? (
              <div className="py-10 flex justify-center">
                <Loader size="md" />
              </div>
            ) : jurusanList.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">
                Belum ada data jurusan terdaftar pada sekolah ini.
              </p>
            ) : (
              <div className="max-h-[55vh] overflow-y-auto space-y-2 pr-1">
                {jurusanList.map((jur) => {
                  const cfg = selectedJurusanMap[jur.id] || { checked: false, nama: `Eskul ${jur.kode || jur.nama}` };
                  const linkedEskuls = items.filter((it) => it.jurusan_id === jur.id);
                  return (
                    <div
                      key={jur.id}
                      className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center gap-3 ${
                        cfg.checked
                          ? 'bg-indigo-50/50 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-700'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <label className="flex items-center gap-2.5 flex-1 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={cfg.checked}
                          onChange={(e) =>
                            setSelectedJurusanMap((prev) => ({
                              ...prev,
                              [jur.id]: { ...cfg, checked: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-slate-900 dark:text-slate-100">
                              {jur.kode || jur.singkatan || jur.nama}
                            </span>
                            <span className="text-xs text-slate-500 truncate">{jur.nama}</span>
                          </div>
                          {linkedEskuls.length > 0 && (
                            <div className="flex items-center gap-1 mt-1 flex-wrap">
                              <CheckCircle2 size={11} className="text-emerald-500 shrink-0" />
                              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Sudah ada: {linkedEskuls.map((e) => e.nama).join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                      </label>
                      <div className="sm:w-56 shrink-0">
                        <Input
                          value={cfg.nama}
                          disabled={!cfg.checked}
                          onChange={(e) =>
                            setSelectedJurusanMap((prev) => ({
                              ...prev,
                              [jur.id]: { ...cfg, nama: e.target.value },
                            }))
                          }
                          placeholder="Nama eskul (mis. Robotik)"
                          className="h-9 text-xs font-bold rounded-lg"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="toolbarOutline"
                size="toolbar"
                onClick={() => setIsJurusanGenOpen(false)}
                disabled={isGeneratingJurusan}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="toolbarPrimary"
                size="toolbar"
                onClick={handleSubmitJurusanGenerator}
                disabled={
                  isGeneratingJurusan ||
                  Object.values(selectedJurusanMap).filter((v) => v.checked).length === 0
                }
              >
                <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                {isGeneratingJurusan
                  ? 'Membuat...'
                  : `Buat ${Object.values(selectedJurusanMap).filter((v) => v.checked).length} Eskul Terpilih`}
              </Button>
            </div>
          </div>
        </Modal>
      </Suspense>
    </AcademicPageLayout>
  );
});
