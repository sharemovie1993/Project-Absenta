import React from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { KotakSaranView } from '@/components/saran/KotakSaranView';
import { useAuthStore } from '@/store/authStore';

export const KotakSaranPage: React.FC = () => {
  const { user } = useAuthStore();
  const [searchParams] = useSearchParams();
  const kotak = searchParams.get('kotak');
  const roleName = String((user as { role?: { name?: string } | string } | null)?.role && typeof (user as { role?: unknown }).role === 'object'
    ? ((user as { role?: { name?: string } }).role?.name || '')
    : ((user as { role?: string } | null)?.role || '')).toUpperCase();

  // Redirect ke inline tab Kotak Saran di dalam Dashboard masing-masing agar sidebar & konteks tetap utuh
  if (user && !['ORANG_TUA', 'WALI_MURID', 'ORTU'].includes(roleName)) {
    const targetTab = roleName === 'SISWA' ? 'kotak-saran' : 'kotak_saran';
    const qs = new URLSearchParams({ tab: targetTab });
    if (kotak) qs.set('kotak', kotak);
    return <Navigate to={`/dashboard?${qs.toString()}`} replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-4 sm:py-6">
      <KotakSaranView />
    </div>
  );
};

export default KotakSaranPage;
