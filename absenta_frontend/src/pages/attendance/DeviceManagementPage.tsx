/**
 * DeviceManagementPage.tsx
 * Standalone Page Wrapper untuk Manajemen Terminal & Perangkat IoT Presensi.
 * Mematuhi Universal Role-Ready View (DRY) Pattern.
 *
 * Logika bisnis inti dan antarmuka dipindahkan ke `DeviceManagementView.tsx`
 * sehingga dapat digunakan kembali secara konsisten baik sebagai:
 * 1. Halaman Penuh Standalone (/attendance/devices)
 * 2. Tab Submodul Dashboard Admin (/dashboard?tab=admin&subtab=perangkat_absensi)
 * 3. Quick-Access Modal Dialog
 */

import React from 'react';
import { DeviceManagementView } from '@/components/attendance/device/DeviceManagementView';

export const DeviceManagementPage: React.FC = () => {
  return <DeviceManagementView hideLayout={false} />;
};

export default DeviceManagementPage;
