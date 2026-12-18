import React from 'react';
import { GuruMonitoringView } from '@/components/attendance/monitoring/GuruMonitoringView';

/**
 * Standalone Page Wrapper untuk Monitoring Mengajar Guru.
 * Mengadopsi standar Universal Role-Ready View (DRY Pattern).
 */
export default function GuruMonitoringPage() {
  return <GuruMonitoringView hideLayout={false} />;
}
