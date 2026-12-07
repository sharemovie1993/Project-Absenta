export type EkologiSubTabId = 'overview' | 'zona' | 'sampah' | 'tanaman' | 'kader_aksi' | 'rekap';

export type EkologiRoleMode =
  | 'koordinator'
  | 'kesiswaan'
  | 'walas'
  | 'kaprog'
  | 'sarpras'
  | 'kurikulum'
  | 'kepsek';

export interface EkologiPermissions {
  canManageConfig: boolean;
  canManageMasterZona: boolean;
  canInputInspeksi: boolean;
  canManageSampah: boolean;
  canManageTanaman: boolean;
  canManageKader: boolean;
  canVerifyAksi: boolean;
  canEditRekap: boolean;
  canLockRekap: boolean;
}

export const EKOLOGI_ROLE_VISIBLE_TABS: Record<EkologiRoleMode, EkologiSubTabId[]> = {
  koordinator: ['overview', 'zona', 'sampah', 'tanaman', 'kader_aksi', 'rekap'],
  kesiswaan: ['overview', 'zona', 'sampah', 'tanaman', 'kader_aksi', 'rekap'],
  walas: ['overview', 'zona', 'sampah', 'tanaman', 'kader_aksi', 'rekap'],
  kaprog: ['overview', 'zona', 'sampah', 'tanaman', 'kader_aksi', 'rekap'],
  kepsek: ['overview', 'zona', 'sampah', 'tanaman', 'kader_aksi', 'rekap'],
  sarpras: ['overview', 'zona', 'sampah', 'tanaman'],
  kurikulum: ['overview', 'rekap'],
};

export function resolveEkologiPermissions(
  roleMode: EkologiRoleMode,
  readOnly = false
): EkologiPermissions {
  if (readOnly || roleMode === 'kepsek' || roleMode === 'kurikulum') {
    return {
      canManageConfig: false,
      canManageMasterZona: false,
      canInputInspeksi: false,
      canManageSampah: false,
      canManageTanaman: false,
      canManageKader: false,
      canVerifyAksi: false,
      canEditRekap: false,
      canLockRekap: false,
    };
  }

  return {
    canManageConfig: roleMode === 'koordinator' || roleMode === 'kesiswaan',
    canManageMasterZona: roleMode === 'koordinator' || roleMode === 'kesiswaan' || roleMode === 'sarpras',
    // Inspeksi Green Class bersifat independen agar Wali Kelas/Kaprog tidak menilai kelas/jurusannya sendiri
    canInputInspeksi: roleMode === 'koordinator' || roleMode === 'kesiswaan' || roleMode === 'sarpras',
    canManageSampah:
      roleMode === 'koordinator' ||
      roleMode === 'kesiswaan' ||
      roleMode === 'walas' ||
      roleMode === 'kaprog' ||
      roleMode === 'sarpras',
    canManageTanaman:
      roleMode === 'koordinator' ||
      roleMode === 'kesiswaan' ||
      roleMode === 'walas' ||
      roleMode === 'kaprog' ||
      roleMode === 'sarpras',
    canManageKader: roleMode === 'koordinator' || roleMode === 'kesiswaan' || roleMode === 'walas',
    canVerifyAksi:
      roleMode === 'koordinator' || roleMode === 'kesiswaan' || roleMode === 'walas' || roleMode === 'kaprog',
    canEditRekap: roleMode === 'koordinator' || roleMode === 'kesiswaan' || roleMode === 'walas',
    canLockRekap: roleMode === 'koordinator' || roleMode === 'kesiswaan',
  };
}
