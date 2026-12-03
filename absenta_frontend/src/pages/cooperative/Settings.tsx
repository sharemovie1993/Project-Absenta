import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/axiosInstance';
import { Button, SectionCard } from '../../components/ui';
import { TabSwitcher, type TabOption } from '../../components/ui/TabSwitcher';
import { formatDate } from '../../utils/layoutUtils';
import { resolveProfilePhotoUrl } from '../../lib/utils';
import { AcademicPageLayout } from '../../components/academic/AcademicPageLayout';
import { Building2, Layers, Percent, Calendar, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';
import { useCapabilities } from '../../hooks/useCapabilities';
import PremiumFeatureGate from '../../components/auth/PremiumFeatureGate';
import useConfirm from '../../hooks/useConfirm';
import type { CooperativeSettings, SavingCategory } from '../../components/cooperative/settings';

// Lazy-loaded components per architectural audit rule #5
const CooperativeProfileForm = lazy(() => import('../../components/cooperative/settings/CooperativeProfileForm').then(m => ({
  default: m.CooperativeProfileForm
})));
const KopSuratPreview = lazy(() => import('../../components/cooperative/settings/KopSuratPreview').then(m => ({
  default: m.KopSuratPreview
})));
const CategoriesTable = lazy(() => import('../../components/cooperative/settings/CategoriesTable').then(m => ({
  default: m.CategoriesTable
})));
const CategoryModal = lazy(() => import('../../components/cooperative/settings/CategoryModal').then(m => ({
  default: m.CategoryModal
})));
const ShuDistributionSetting = lazy(() => import('../../components/cooperative/settings/ShuDistributionSetting').then(m => ({
  default: m.ShuDistributionSetting
})));
const ShuPeriodsSettingTable = lazy(() => import('../../components/cooperative/settings/ShuPeriodsSettingTable').then(m => ({
  default: m.ShuPeriodsSettingTable
})));
const ChairmanDelegationSetting = lazy(() => import('../../components/cooperative/settings/ChairmanDelegationSetting').then(m => ({
  default: m.ChairmanDelegationSetting
})));
const PRESET_COLORS = ['#3B82F6',
// Blue
'#10B981',
// Green
'#8B5CF6',
// Purple
'#F59E0B',
// Amber
'#EC4899',
// Pink
'#EF4444',
// Red
'#6B7280',
// Gray
'#14B8A6' // Teal
];
export interface SettingsProps {
  hideLayout?: boolean;
  initialTab?: 'profile' | 'categories' | 'shu_distribution' | 'shu_periods' | 'delegation';
}

const Settings: React.FC<SettingsProps> = React.memo(({ hideLayout = false, initialTab = 'profile' }) => {
  const queryClient = useQueryClient();
  const {
    user
  } = useAuthStore();
  const {
    isKoperasiHead,
    isKoperasiFinance,
    isAdmin,
    can
  } = useCapabilities();
  const confirm = useConfirm();

  // Tab State
  const [activeTab, setActiveTab] = useState<'profile' | 'categories' | 'shu_distribution' | 'shu_periods' | 'delegation'>(initialTab);

  // Capability checks
  const canEditProfile = isAdmin || isKoperasiHead || can('cooperative.members.manage') || can('cooperative.settings.manage');
  const canEditCategories = isAdmin || isKoperasiHead || isKoperasiFinance || can('cooperative.savings.types.manage');
  const canManageShu = isAdmin || isKoperasiHead || isKoperasiFinance || can('cooperative.shu.manage') || can('cooperative.shu.view.report');
  const canViewDelegation = isKoperasiHead;

  // Local Form state for profile
  const [formData, setFormData] = useState<CooperativeSettings>({
    cooperative_name: '',
    cooperative_legal_no: '',
    cooperative_address: '',
    cooperative_phone: '',
    cooperative_email: '',
    cooperative_website: '',
    cooperative_logo_url: '',
    cooperative_default_interest_rate: '',
    cooperative_loan_min_membership_enabled: 'false',
    cooperative_loan_min_membership_months: '3',
    cooperative_loan_require_simpanan_pokok: 'true',
    cooperative_show_member_shu_estimate: 'true',
    cooperative_allow_member_teacher: 'true',
    cooperative_allow_member_student: 'true',
    cooperative_allow_member_general: 'true',
  });

  // Category Modal State
  const [showCatModal, setShowCatModal] = useState<boolean>(false);
  const [editingCategory, setEditingCategory] = useState<SavingCategory | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  // Category Form State
  const [catFormData, setCatFormData] = useState({
    code: '',
    name: '',
    description: '',
    color: '#3B82F6',
    order: 0,
    isMandatory: false,
    isWithdrawable: true,
    withdrawRule: 'ANYTIME',
    defaultAmount: '',
    isIncludedInShu: false,
    isVisibleToMember: true,
    accountCode: '2010'
  });

  // React Query Hooks
  const settingsQuery = useQuery({
    queryKey: ['koperasi-settings-detail'],
    queryFn: async () => {
      const response = await api.get('/cooperative/settings');
      return (response.data?.data || {}) as CooperativeSettings;
    },
    staleTime: 5 * 60 * 1000
  });
  const loading = settingsQuery.isLoading;
  useEffect(() => {
    if (settingsQuery.data) {
      setFormData(settingsQuery.data);
    }
  }, [settingsQuery.data]);
  const categoriesQuery = useQuery({
    queryKey: ['koperasi-saving-categories-all'],
    queryFn: async () => {
      const response = await api.get('/cooperative/saving-categories/all');
      return (response.data?.success ? response.data.data : []) as SavingCategory[];
    },
    enabled: activeTab === 'categories',
    staleTime: 5 * 60 * 1000
  });
  const categories = categoriesQuery.data || [];
  const loadingCategories = categoriesQuery.isLoading;
  const fetchCategories = useCallback(async () => {
    await categoriesQuery.refetch();
    await queryClient.invalidateQueries({ queryKey: ['koperasi-saving-categories'] });
    await queryClient.invalidateQueries({ queryKey: ['koperasi-savings-insights'] });
  }, [categoriesQuery, queryClient]);
  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const {
      name,
      value
    } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  }, []);

  const handleToggleChange = useCallback((name: keyof CooperativeSettings, value: string) => {
    setFormData(prev => ({ ...prev, [name]: value }));
  }, []);
  const saveSettingsMutation = useMutation({
    mutationFn: async (payload: CooperativeSettings) => {
      const response = await api.put('/cooperative/settings', payload);
      return response.data;
    },
    onSuccess: data => {
      if (data && data.success) {
        toast.success('Pengaturan koperasi berhasil disimpan!');
        queryClient.invalidateQueries({
          queryKey: ['koperasi-settings-detail']
        });
        queryClient.invalidateQueries({
          queryKey: ['koperasi-settings']
        });
        queryClient.invalidateQueries({
          queryKey: ['koperasi-savings-insights']
        });
        queryClient.invalidateQueries({
          queryKey: ['koperasi-dashboard-member-summary']
        });
      } else {
        toast.error(data?.message || 'Gagal menyimpan pengaturan');
      }
    },
    onError: (err: unknown) => {
      console.error('Error updating settings:', err);
      toast.error('Gagal menyimpan pengaturan koperasi');
    }
  });
  const saving = saveSettingsMutation.isPending;
  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettingsMutation.mutateAsync(formData);
  }, [formData, saveSettingsMutation]);

  // Toggle Category Active Status
  const handleToggleCatActive = useCallback(async (id: string) => {
    try {
      const response = await api.patch(`/cooperative/saving-categories/${id}/toggle`);
      if (response.data?.success) {
        toast.success('Status kategori simpanan diperbarui');
        fetchCategories();
      }
    } catch (err: any) {
      console.error('Error toggling status category:', err);
      toast.error(err?.response?.data?.message || 'Gagal memperbarui status');
    }
  }, [fetchCategories]);

  // Delete Category (Using secure useConfirm instead of alert rule #6)
  const handleDeleteCategory = useCallback(async (id: string) => {
    const isConfirmed = await confirm({
      title: 'Hapus Kategori Simpanan',
      description: 'Apakah Anda yakin ingin menghapus kategori simpanan ini secara permanen?',
      confirmText: 'Hapus',
      cancelText: 'Batal',
      style: 'danger'
    });
    if (!isConfirmed) return;
    try {
      const response = await api.delete(`/cooperative/saving-categories/${id}`);
      if (response.data?.success) {
        toast.success('Kategori simpanan berhasil dihapus');
        fetchCategories();
      }
    } catch (err: unknown) {
      console.error('Error deleting category:', err);
      const errorLike = err as {
        response?: {
          data?: {
            message?: string;
          };
        };
      };
      toast.error(errorLike.response?.data?.message || 'Gagal menghapus kategori simpanan');
    }
  }, [confirm, fetchCategories]);

  // Open Category Modal for Create
  const handleOpenCreateModal = useCallback(() => {
    setEditingCategory(null);
    setCatFormData({
      code: '',
      name: '',
      description: '',
      color: '#3B82F6',
      order: categories.length + 1,
      isMandatory: false,
      isWithdrawable: true,
      withdrawRule: 'ANYTIME',
      defaultAmount: '',
      isIncludedInShu: false,
      isVisibleToMember: true,
      accountCode: '2010'
    });
    setShowCatModal(true);
  }, [categories.length]);

  // Open Category Modal for Edit
  const handleOpenEditModal = useCallback((cat: SavingCategory) => {
    setEditingCategory(cat);
    setCatFormData({
      code: cat.code,
      name: cat.name,
      description: cat.description || '',
      color: cat.color || '#3B82F6',
      order: cat.order,
      isMandatory: cat.isMandatory,
      isWithdrawable: cat.isWithdrawable,
      withdrawRule: cat.withdrawRule || 'ANYTIME',
      defaultAmount: cat.defaultAmount !== null && cat.defaultAmount !== undefined ? String(cat.defaultAmount) : '',
      isIncludedInShu: cat.isIncludedInShu,
      isVisibleToMember: cat.isVisibleToMember !== false,
      accountCode: cat.accountCode || '2010'
    });
    setShowCatModal(true);
  }, []);

  // Handle Category Form Input Change
  const handleCatInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const {
      name,
      value,
      type
    } = e.target;
    const checked = (e.target as HTMLInputElement).checked;
    setCatFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  }, []);
  const handlePresetColorSelect = useCallback((color: string) => {
    setCatFormData(prev => ({
      ...prev,
      color
    }));
  }, []);
  const handleWithdrawRuleChange = useCallback((value: string) => {
    setCatFormData(prev => ({
      ...prev,
      withdrawRule: value
    }));
  }, []);

  // Handle Submit Category Form (Create or Edit)
  const handleCatFormSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catFormData.code || !catFormData.name) {
      toast.error('Kode dan Nama Kategori wajib diisi');
      return;
    }
    setSavingCat(true);
    try {
      const payload = {
        ...catFormData,
        code: catFormData.code.toUpperCase().replace(/\s+/g, '_'),
        order: Number(catFormData.order || 0),
        defaultAmount: catFormData.defaultAmount ? Number(catFormData.defaultAmount) : null
      };
      if (editingCategory) {
        // Update
        const response = await api.put(`/cooperative/saving-categories/${editingCategory.id}`, payload);
        if (response.data?.success) {
          toast.success('Jenis simpanan berhasil diperbarui');
          setShowCatModal(false);
          fetchCategories();
        }
      } else {
        // Create
        const response = await api.post('/cooperative/saving-categories', payload);
        if (response.data?.success) {
          toast.success('Jenis simpanan berhasil dibuat');
          setShowCatModal(false);
          fetchCategories();
        }
      }
    } catch (err: unknown) {
      console.error('Error saving category:', err);
      const errorLike = err as {
        response?: {
          data?: {
            message?: string;
          };
        };
      };
      toast.error(errorLike.response?.data?.message || 'Gagal menyimpan jenis simpanan');
    } finally {
      setSavingCat(false);
    }
  }, [catFormData, editingCategory, fetchCategories]);
  const schoolLogoUrl = (user?.tenant as {
    logo_url?: string;
  })?.logo_url || '/logo.png';
  const effectiveLogoUrl = resolveProfilePhotoUrl(formData.cooperative_logo_url || schoolLogoUrl);
  const breadcrumbs = useMemo(() => [
    { label: 'Koperasi', path: '/cooperative/dashboard' },
    { label: 'Pengaturan Koperasi' }
  ], []);
  const instruction = useMemo(() => ({
    title: "Panduan Pengaturan Koperasi",
    description: "Gunakan menu tab untuk menavigasi konfigurasi profil, simpanan, dan kebijakan SHU.",
    items: [
      { text: "Tab 'Profil & Kop Surat': Mengubah identitas badan hukum, kontak, bunga pinjaman, dan kop surat resmi." },
      { text: "Tab 'Kategori Simpanan': Menambah jenis simpanan (pokok, wajib, sukarela) dan hak jasa modal SHU." },
      { text: "Tab 'Distribusi SHU': Mengatur persentase pembagian SHU (Jasa Modal, Jasa Usaha, Cadangan, Pengurus, Sosial) sesuai AD/ART RAT." },
      { text: "Tab 'Periode SHU': Menetapkan Tahun Buku Aktif dan mengelola tanggal tutup buku tahunan koperasi." }
    ]
  }), []);
  const tabOptions = useMemo((): TabOption[] => [
    ...(canEditProfile ? [{
      id: 'profile',
      label: 'Profil & Kop Surat',
      icon: Building2
    }] : []),
    ...(canEditCategories ? [{
      id: 'categories',
      label: 'Kategori Simpanan',
      icon: Layers
    }] : []),
    ...(canManageShu ? [{
      id: 'shu_distribution',
      label: 'Distribusi SHU',
      icon: Percent
    }] : []),
    ...(canManageShu ? [{
      id: 'shu_periods',
      label: 'Periode SHU',
      icon: Calendar
    }] : []),
    ...(canViewDelegation ? [{
      id: 'delegation',
      label: 'Delegasi Ketua',
      icon: ShieldCheck
    }] : [])
  ], [canEditProfile, canEditCategories, canManageShu, canViewDelegation]);

  if (loading) {
    return <AcademicPageLayout title={hideLayout ? undefined : "Pengaturan Koperasi"} description={hideLayout ? undefined : "Kelola identitas badan hukum dan kategori simpanan koperasi"} breadcrumbs={hideLayout ? undefined : breadcrumbs}>
        <div className="flex items-center justify-center min-h-[300px]">
          <div className="flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin"></div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest animate-pulse">
              Memuat Pengaturan...
            </p>
          </div>
        </div>
      </AcademicPageLayout>;
  }
  return <PremiumFeatureGate moduleName="KOPERASI" featureName="Pengaturan Koperasi">
      <AcademicPageLayout title={hideLayout ? undefined : "Pengaturan Koperasi"} description={hideLayout ? undefined : "Konfigurasi identitas badan hukum, alamat, jenis simpanan, dan kebijakan alokasi SHU secara dinamis"} hardeningModuleKey="coop_settings" breadcrumbs={hideLayout ? undefined : breadcrumbs} instruction={hideLayout ? undefined : instruction}>
        <SectionCard fullWidth noPadding className="border-0 shadow-none bg-transparent p-0 flex flex-col w-full min-w-0 space-y-6">
          {/* Dynamic Tab Switcher */}
          <div>
            <TabSwitcher options={tabOptions} activeTab={activeTab} onChange={id => setActiveTab(id as any)} />
          </div>

          <Suspense fallback={<div className="flex items-center justify-center min-h-[200px]">
              <div className="w-8 h-8 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin" />
            </div>}>
            {activeTab === 'profile' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-8">
                  <CooperativeProfileForm formData={formData} saving={saving} onInputChange={handleInputChange} onSubmit={handleSubmit} effectiveLogoUrl={effectiveLogoUrl} canEditProfile={canEditProfile} onToggleChange={handleToggleChange} />
                </div>
                <div className="xl:col-span-4 xl:sticky xl:top-6">
                  <KopSuratPreview cooperativeName={formData.cooperative_name} cooperativeLegalNo={formData.cooperative_legal_no} effectiveLogoUrl={effectiveLogoUrl} />
                </div>
              </div>
            )}

            {activeTab === 'categories' && (
              <CategoriesTable categories={categories} loadingCategories={loadingCategories} onToggleActive={handleToggleCatActive} onEdit={handleOpenEditModal} onDelete={handleDeleteCategory} onOpenCreate={handleOpenCreateModal} canEditCategories={canEditCategories} />
            )}

            {activeTab === 'shu_distribution' && (
              <ShuDistributionSetting canManageShu={canManageShu} />
            )}

            {activeTab === 'shu_periods' && (
              <ShuPeriodsSettingTable canManageShu={canManageShu} />
            )}

            {activeTab === 'delegation' && (
              <ChairmanDelegationSetting />
            )}

            <CategoryModal isOpen={showCatModal} onClose={() => setShowCatModal(false)} editingCategory={editingCategory} catFormData={catFormData} onInputChange={handleCatInputChange} onPresetColorSelect={handlePresetColorSelect} onWithdrawRuleChange={handleWithdrawRuleChange} onSubmit={handleCatFormSubmit} savingCat={savingCat} presetColors={PRESET_COLORS} />
          </Suspense>
        </SectionCard>
      </AcademicPageLayout>
    </PremiumFeatureGate>;
});
export default Settings;