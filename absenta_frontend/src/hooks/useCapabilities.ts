import { useCallback, useMemo } from 'react';
import { useAuth } from './useAuth';
import type { CapabilityCode } from '../types/capabilities';
import { getUserPositions } from '../config/navigation.config';

/**
 * 🛡️ Centralized Capability & Persona Helper Hook (DRY Single Source of Truth)
 * Mengabaikan string role hardcoded dan mengkonsumsi pre-computed capabilities hasil evaluasi Backend Piramida.
 * 
 * 100% COVERAGE DENGAN 24 STRUKTUR_CODES + BASE ROLE ADMIN PADA BACKEND:
 * - Level 1: PETUGAS_KELAS, GERBANG, TOOLMAN
 * - Level 2: TU_PERSURATAN, TU_KEUANGAN, TU_KEPEGAWAIAN, TU_SARPRAS, TU_KESISWAAN, TU_PERPUSTAKAAN, TU_KURIKULUM, TU_HUMAS, TU_IT, TU_LAYANAN_KHUSUS, MANAJER_TOKO_KOPERASI, BENDAHARA_KOPERASI, KETUA_KOPERASI, SEKRETARIS_KOPERASI, PENGAWAS_KOPERASI
 * - Level 3: WALIKELAS, BPBK, PEMBINA_ESKUL, KAPROG, KABENG
 * - Level 4 & 5: KURIKULUM, KESISWAAN, HUBIN, BKK, SARPRAS, TU_KEPALA, KEPALA_SEKOLAH
 * - Base Role: ADMIN
 */
// Kapabilitas eksklusif Pengurus / Pengelola / Delegasi Koperasi (BUKAN self-service anggota seperti GURU/SISWA)
const COOP_MANAGEMENT_CAPS = new Set<string>([
  'coop.pos.access',
  'coop.manage',
  'cooperative.pos.access',
  'cooperative.dashboard.view',
  'cooperative.members.view',
  'cooperative.members.view.list',
  'cooperative.members.manage',
  'cooperative.members.create',
  'cooperative.members.update',
  'cooperative.members.delete',
  'cooperative.members.activate',
  'cooperative.members.deactivate',
  'cooperative.loans.view.list',
  'cooperative.loans.approve',
  'cooperative.loans.reject',
  'cooperative.loans.repay',
  'cooperative.loans.types.manage',
  'cooperative.savings.view.list',
  'cooperative.savings.create',
  'cooperative.savings.manage',
  'cooperative.savings.types.manage',
  'cooperative.store.products.create',
  'cooperative.store.products.update',
  'cooperative.store.products.delete',
  'cooperative.store.categories.manage',
  'cooperative.store.inventory.manage',
  'cooperative.store.orders.manage',
  'cooperative.store.orders.view.list',
  'cooperative.suppliers.manage',
  'cooperative.suppliers.view.list',
  'cooperative.vouchers.manage',
  'cooperative.ppob.manage.products',
  'cooperative.reports.view.financial',
  'cooperative.reports.view.daily',
  'cooperative.reports.view.monthly',
  'cooperative.shu.calculate',
  'cooperative.shu.approve',
  'cooperative.shu.manage',
  'cooperative.assets.create',
  'cooperative.assets.update',
  'cooperative.assets.delete',
  'cooperative.assets.view.list',
  'cooperative.setup.view',
  'cooperative.setup.manage',
  'cooperative.settings.view',
  'cooperative.settings.update',
  'cooperative.settings.manage',
  'cooperative.rat.manage',
  'cooperative.announcements.create',
  'cooperative.announcements.delete',
  'cooperative.tickets.view.list',
  'cooperative.tickets.update.status',
  'cooperative.audit.view',
]);

export function useCapabilities() {
  const { user, can, canAny, isAdmin, isAuthenticated } = useAuth();
  const caps = useMemo(() => user?.capabilities || [], [user?.capabilities]);
  const isAdminFlag = isAdmin();

  const personaHelpers = useMemo(() => {
    const userPositions = getUserPositions(user);

    // ═══════════════════════════════════════════════════════════════════
    // LEVEL 1: OPERASIONAL LAPANGAN & KELAS
    // ═══════════════════════════════════════════════════════════════════
    const isPetugasKelas =
      userPositions.includes('PETUGAS_KELAS') ||
      can('dashboard.view.petugas');

    const isGerbang =
      userPositions.includes('GERBANG') ||
      can('dashboard.view.gerbang');

    const isToolman =
      userPositions.includes('TOOLMAN');

    const isPiketGuru =
      userPositions.includes('PIKET') ||
      userPositions.includes('GURU_PIKET') ||
      Boolean(
        (user as any)?.guru_profile?.is_piket_guru ||
        ((user as any)?.guru_profile?.active_piket_count && (user as any).guru_profile.active_piket_count > 0) ||
        (user as any)?.is_piket_guru
      );

    // ═══════════════════════════════════════════════════════════════════
    // LEVEL 2: STAF OPERASIONAL & ADMINISTRASI (TU & KOPERASI)
    // ═══════════════════════════════════════════════════════════════════
    const isTUKepala =
      userPositions.includes('TU_KEPALA');

    const isTUPersuratan =
      userPositions.includes('TU_PERSURATAN');

    const isTUKeuangan =
      userPositions.includes('TU_KEUANGAN');

    const isTUKepegawaian =
      userPositions.includes('TU_KEPEGAWAIAN');

    const isTUSarpras =
      userPositions.includes('TU_SARPRAS');

    const isTUKesiswaan =
      userPositions.includes('TU_KESISWAAN');

    const isTUPerpustakaan =
      userPositions.includes('TU_PERPUSTAKAAN');

    const isTUKurikulum =
      userPositions.includes('TU_KURIKULUM');

    const isTUHumas =
      userPositions.includes('TU_HUMAS');

    const isTUIt =
      userPositions.includes('TU_IT');

    const isTULayananKhusus =
      userPositions.includes('TU_LAYANAN_KHUSUS');

    const isTU =
      isTUKepala ||
      isTUPersuratan ||
      isTUKeuangan ||
      isTUKepegawaian ||
      isTUSarpras ||
      isTUKesiswaan ||
      isTUPerpustakaan ||
      isTUKurikulum ||
      isTUHumas ||
      isTUIt ||
      isTULayananKhusus ||
      userPositions.includes('TU');

    // Koperasi: 5 Jabatan Kanonikal (Ketua, Bendahara, Sekretaris, Manajer/Kasir, Pengawas)
    const isKoperasiHead = userPositions.includes('KETUA_KOPERASI');
    const isKoperasiFinance = userPositions.includes('BENDAHARA_KOPERASI');
    const isKoperasiSecretary = userPositions.includes('SEKRETARIS_KOPERASI');
    const isKoperasiStore = userPositions.includes('MANAJER_TOKO_KOPERASI');
    const isKoperasiAuditor = userPositions.includes('PENGAWAS_KOPERASI');

    const hasCoopManagementCap = !isAdminFlag && caps.some((c) => COOP_MANAGEMENT_CAPS.has(String(c || '')));

    const isKoperasi =
      userPositions.includes('KOPERASI') ||
      userPositions.some(p => p.includes('KOPERASI')) ||
      isKoperasiHead ||
      isKoperasiFinance ||
      isKoperasiSecretary ||
      isKoperasiStore ||
      isKoperasiAuditor ||
      hasCoopManagementCap;

    // Bendahara Dana BOS & BOPD (langsung di bawah Kepala Sekolah)
    const isBendaharaBos = userPositions.includes('BENDAHARA_BOS');
    const isBendaharaBopd = userPositions.includes('BENDAHARA_BOPD');
    const isBendahara =
      isBendaharaBos ||
      isBendaharaBopd ||
      can('dashboard.view.bendahara');

    // ═══════════════════════════════════════════════════════════════════
    // LEVEL 3: KOORDINATOR UNIT & PEMBINA
    // ═══════════════════════════════════════════════════════════════════
    const isWaliKelas =
      userPositions.includes('WALIKELAS') ||
      !!user?.guru_profile?.wali_kelas_di ||
      can('dashboard.view.walikelas');

    const isBpbk =
      userPositions.includes('BPBK');

    const isPembinaEskul =
      userPositions.includes('PEMBINA_ESKUL');

    const pelatihEskulIds: string[] = Array.isArray((user as any)?.guru_profile?.pelatih_eskul_ids)
      ? ((user as any).guru_profile.pelatih_eskul_ids as string[])
      : [];
    const isPelatihEskul = Boolean((user as any)?.guru_profile?.is_pelatih_eskul) || pelatihEskulIds.length > 0;

    const isKetarunaan =
      userPositions.includes('KETUA_PEMBINA_TARUNA') ||
      userPositions.includes('PEMBINA_TARUNA') ||
      userPositions.includes('KETARUNAAN');

    const isPembinaDhuha =
      userPositions.includes('KOORDINATOR_DHUHA') ||
      userPositions.includes('PEMBINA_DHUHA') ||
      userPositions.includes('ROHIS');

    const isEkologi =
      userPositions.includes('KOORDINATOR_EKOLOGI') ||
      userPositions.includes('PEMBINA_EKOLOGI') ||
      userPositions.includes('ADIWIYATA') ||
      userPositions.includes('EKOLOGI');

    const isKaprog =
      userPositions.includes('KAPROG');

    const isKabeng =
      userPositions.includes('KABENG');

    const isPembimbingPkl =
      userPositions.includes('PEMBIMBING_PKL') ||
      Boolean(
        (typeof (user as any)?.guru_profile?.active_pkl_count === 'number' && Number((user as any)?.guru_profile?.active_pkl_count) > 0) ||
        (typeof (user as any)?.active_pkl_count === 'number' && Number((user as any)?.active_pkl_count) > 0) ||
        (Boolean((user as any)?.guru_profile?.is_pembimbing_pkl) && Number((user as any)?.guru_profile?.active_pkl_count ?? 1) > 0) ||
        (Boolean((user as any)?.is_pembimbing_pkl) && Number((user as any)?.active_pkl_count ?? 1) > 0)
      );

    // ═══════════════════════════════════════════════════════════════════
    // LEVEL 4 & 5: MANAJEMEN MANAJERIAL & PIMPINAN EKSEKUTIF
    // ═══════════════════════════════════════════════════════════════════
    const isKurikulum =
      userPositions.includes('KURIKULUM');

    const isKesiswaan =
      userPositions.includes('KESISWAAN');

    const rawRole = typeof user?.role === 'string' ? user.role : user?.role?.name;
    const roleName = String(rawRole || '').toUpperCase();
    const userEmail = String(user?.email || '').toLowerCase();
    const isRoleHubin = Boolean(
      (roleName && (roleName.includes('HUBIN') || roleName.includes('HUMAS'))) ||
      userEmail.startsWith('hubin') ||
      userEmail.includes('hubinmas')
    );

    const isHubin =
      !isKaprog && (
        userPositions.includes('HUBIN') ||
        isRoleHubin ||
        can('hubin.partners.manage') ||
        can('hubin.mou.manage')
      );

    const isBkk =
      userPositions.includes('BKK');

    const isSarpras =
      userPositions.includes('SARPRAS');

    const isKepsek =
      userPositions.includes('KEPALA_SEKOLAH') ||
      can('dashboard.view.kepsek');

    const isBillingAdmin =
      can('billing.subscriptions.view.active');

    const isSiswa =
      roleName === 'SISWA' ||
      roleName === 'STUDENT' ||
      Boolean(user?.isStudent) ||
      Boolean((user as any)?.siswa_profile) ||
      Boolean(user?.siswa_id);

    return {
      // Level 1
      isPetugasKelas,
      isGerbang,
      isPiketGuru,
      isToolman,
      isSiswa,
      isStudent: isSiswa,

      // Level 2
      isTUPersuratan,
      isTUKeuangan,
      isTUKepegawaian,
      isTUSarpras,
      isTUKesiswaan,
      isTUPerpustakaan,
      isTUKurikulum,
      isTUHumas,
      isTUIt,
      isTULayananKhusus,
      isKoperasiStore,
      isKoperasiFinance,
      isKoperasiHead,
      isKoperasiSecretary,
      isKoperasiAuditor,
      isTU,
      isTUKepala,
      isTuHead: isTUKepala,      // canonical alias
      isKoperasi,
      isBendaharaBos,
      isBendaharaBopd,
      isBendahara,

      // Level 3
      isWaliKelas,
      isHomeroomTeacher: isWaliKelas, // canonical alias
      walikelasKelas: (user as any)?.walikelas_kelas || (user as any)?.guru_profile?.wali_kelas_di || null,
      walikelasKelasIds: (user as any)?.walikelas_kelas?.id
        ? [(user as any).walikelas_kelas.id]
        : ((user as any)?.guru_profile?.wali_kelas_di?.id
          ? [(user as any).guru_profile.wali_kelas_di.id]
          : ((user as any)?.kelas_ids || [])),
      isPembimbingPkl,
      isBpbk,
      isPembinaEskul,
      isPelatihEskul,
      pelatihEskulIds,
      isKetarunaan,
      isPembinaDhuha,
      isEkologi,
      isKaprog,
      kaprogJurusan: user?.kaprog_jurusan || null,
      kaprogUnitIds: user?.unit_ids || [],
      isKabeng,

      // Level 4 & 5
      isKurikulum,
      isKesiswaan,
      isHubin,
      isBkk,
      isSarpras,
      isKepsek,
      isKepalaSekolah: isKepsek,  // canonical alias
      isBillingAdmin,
      activeGuruId: (user as any)?.guru_profile?.id || (user as any)?.guru_id || (user as any)?.Guru?.id || null,
      isFasilitatorP5: Boolean((user as any)?.guru_profile?.is_fasilitator_p5 || (user as any)?.is_fasilitator_p5),
      fasilitatorP5Count: Number((user as any)?.guru_profile?.active_p5_count || 0),
    };
  }, [user, can, caps, isAdminFlag]);

  // Type-safe wrapper so callers get IDE autocompletion on all CapabilityCode values (memoized untuk cegah re-render/flicker navigasi)
  const typedCan = useCallback(
    (permission: CapabilityCode): boolean => can(permission as string),
    [can]
  );
  const typedCanAny = useCallback(
    (permissions: (CapabilityCode | string)[]): boolean => canAny(permissions as string[]),
    [canAny]
  );

  return useMemo(() => ({
    user,
    can: typedCan,
    canAny: typedCanAny,
    hasCapability: typedCan,
    isAdmin: isAdminFlag,
    isAuthenticated,
    caps,
    ...personaHelpers,
  }), [user, typedCan, typedCanAny, isAdminFlag, isAuthenticated, caps, personaHelpers]);
}

export default useCapabilities;
