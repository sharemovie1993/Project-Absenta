import React from 'react';
import {
  Sparkles,
  Layers,
  Settings,
  ShieldCheck,
  History,
  Key,
  Copy,
  Check,
} from 'lucide-react';
import { Button, Badge } from '@/components/ui';
import { formatCurrency, getServiceIcon } from '@/lib/billingUtils';
import { formatDate } from '@/utils/layoutUtils';

export interface ServiceSubscriptionItem {
  id: string;
  status: 'ACTIVE' | 'TRIAL' | 'EXPIRED' | 'CANCELLED' | 'UPGRADE_PENDING';
  start_date: string;
  end_date: string;
  auto_renew: boolean;
  plan_id: string;
  plan_name: string;
  service_code?: string;
  Plan?: {
    name: string;
    service_code?: string;
    price_monthly: number;
    price_yearly: number;
    max_user?: number;
    features_json?: string[];
    Module?: {
      name: string;
      description?: string;
      icon?: string;
    };
  };
  plan_snapshot?: {
    name: string;
    service_code?: string;
    price_monthly: number;
    price_yearly: number;
    features_json?: string[];
  };
  license_key?: string | null;
}

export interface ConsolidatedServiceGroup {
  moduleKey: string;
  latest: ServiceSubscriptionItem;
  history: ServiceSubscriptionItem[];
  mainTitle: string;
  variantName: string;
  isMasterPackage: boolean;
  isPermanent: boolean;
}

interface ServiceCardsGridProps {
  consolidatedServices: ConsolidatedServiceGroup[];
  onExtend: (planId: string) => void;
  onOpenComparison: (title: string, variant: string, svcId?: string) => void;
  onChangePlan: (svc: ServiceSubscriptionItem, group: ConsolidatedServiceGroup) => void;
  onOpenAutoRenew: (serviceId: string) => void;
  onOpenHistory: (title: string, current: ServiceSubscriptionItem, history: ServiceSubscriptionItem[]) => void;
  copiedKey: string | null;
  onCopyKey: (key: string, e?: React.MouseEvent) => void;
}

export const ServiceCardsGrid: React.FC<ServiceCardsGridProps> = ({
  consolidatedServices,
  onExtend,
  onOpenComparison,
  onChangePlan,
  onOpenAutoRenew,
  onOpenHistory,
  copiedKey,
  onCopyKey,
}) => {
  const groups = consolidatedServices ?? [];

  return (
    <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden w-full max-w-full min-w-0">
      {/* Desktop Table View (>= md) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">Modul &amp; Varian</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3">Masa Aktif</th>
              <th className="py-3 px-3">Kuota &amp; Biaya</th>
              <th className="py-3 px-3">Kode Lisensi</th>
              <th className="py-3 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            {groups.map((group, sIdx) => {
              const svc = group.latest;
              const sCode = String(
                svc.service_code || svc.plan_snapshot?.service_code || svc.Plan?.service_code || ''
              ).toUpperCase();
              const IconComp = getServiceIcon(sCode || svc.Plan?.service_code || svc.plan_snapshot?.service_code);
              const price = svc.Plan?.price_monthly || svc.plan_snapshot?.price_monthly || 0;
              const maxUser = svc.Plan?.max_user;
              const features = svc.Plan?.features_json || svc.plan_snapshot?.features_json || [];
              const daysLeft = Math.ceil((new Date(svc.end_date).getTime() - Date.now()) / (1000 * 3600 * 24));
              const isExpired = !group.isPermanent && daysLeft <= 0;
              const hasHistory = group.history.length > 0;
              const nonCoreFeatures = Array.isArray(features)
                ? features.filter((f: string) => !String(f).toUpperCase().includes('CORE'))
                : [];

              return (
                <tr
                  key={svc.id || `row-${sIdx}`}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors align-middle"
                >
                  {/* 1. Modul & Varian */}
                  <td className="py-3 px-4 max-w-[280px]">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          group.isMasterPackage
                            ? 'bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-xs'
                            : 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 border border-blue-100/80 dark:border-blue-800/80'
                        }`}
                      >
                        <IconComp size={16} />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="font-extrabold text-slate-900 dark:text-white leading-snug">
                          {group.mainTitle}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-black bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70">
                            Varian {group.variantName}
                          </span>
                          {group.isMasterPackage && (
                            <span className="text-[8.5px] font-black px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 uppercase">
                              ALL-IN-ONE
                            </span>
                          )}
                          {group.isPermanent && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                              <ShieldCheck size={10} className="text-emerald-500" />
                              Bawaan Platform
                            </span>
                          )}
                        </div>
                        {group.isMasterPackage && nonCoreFeatures.length > 0 && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            Cakupan: {nonCoreFeatures.slice(0, 3).map((f: string) => String(f).replace(/_/g, ' ')).join(', ')}
                            {nonCoreFeatures.length > 3 && ` +${nonCoreFeatures.length - 3} modul`}
                          </div>
                        )}
                        {hasHistory && (
                          <button
                            type="button"
                            onClick={() => onOpenHistory(group.mainTitle, svc, group.history)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            <History size={10} />
                            <span>Siklus ke-{group.history.length + 1} (Riwayat)</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* 2. Status */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    <Badge
                      variant={['ACTIVE', 'TRIAL', 'UPGRADE_PENDING'].includes(svc.status) ? 'success' : 'warning'}
                      className="text-[9px] font-black uppercase px-2 py-0.5"
                    >
                      {svc.status}
                    </Badge>
                  </td>

                  {/* 3. Masa Aktif */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-bold text-slate-900 dark:text-white text-xs">
                      {group.isPermanent ? 'Permanen' : formatDate(svc.end_date)}
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${
                        group.isPermanent
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isExpired
                          ? 'text-rose-500'
                          : daysLeft <= 14
                          ? 'text-amber-500'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {group.isPermanent ? 'Seumur Hidup' : `${daysLeft} Hari tersisa`}
                    </div>
                  </td>

                  {/* 4. Kuota & Biaya */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-bold text-slate-900 dark:text-white text-xs">
                      {price > 0 ? formatCurrency(price) : 'Gratis'}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Kuota:{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {maxUser
                          ? `${maxUser.toLocaleString('id-ID')} ${
                              group.moduleKey === 'KOPERASI' ||
                              String(svc.service_code || '').toUpperCase().includes('KOPERASI')
                                ? 'Anggota'
                                : 'Siswa'
                            }`
                          : 'Unlimited'}
                      </span>
                    </div>
                  </td>

                  {/* 5. Kode Lisensi */}
                  <td className="py-3 px-3 whitespace-nowrap">
                    {svc.license_key ? (
                      <div className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 rounded-lg px-2 py-1">
                        <Key size={11} className="text-amber-500 shrink-0" />
                        <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200">
                          {svc.license_key}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => onCopyKey(svc.license_key!, e)}
                          className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                          title="Salin kode lisensi"
                        >
                          {copiedKey === svc.license_key ? (
                            <Check size={12} className="text-emerald-500" />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400 text-[11px]">-</span>
                    )}
                  </td>

                  {/* 6. Aksi */}
                  <td className="py-3 px-4 whitespace-nowrap text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {!group.isPermanent && (
                        <Button
                          type="button"
                          variant="toolbarPrimary"
                          size="sm"
                          aria-label="Perpanjang Masa Aktif"
                          onClick={() => onExtend(svc.plan_id || svc.id)}
                          className="rounded-lg font-bold text-[11px] h-7 px-2.5 bg-blue-600 hover:bg-blue-700 text-white shadow-xs inline-flex items-center gap-1"
                        >
                          <Sparkles size={11} />
                          <span>Perpanjang</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="Detail Paket & Komparasi"
                        onClick={() => onOpenComparison(group.mainTitle, group.variantName, svc.id)}
                        className="rounded-lg font-bold text-[11px] h-7 px-2.5 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1"
                        title="Lihat Detail Paket & Komparasi Varian"
                      >
                        <Layers size={11} />
                        <span>Detail</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="Ganti Paket"
                        onClick={() => onChangePlan(svc, group)}
                        className="rounded-lg font-bold text-[11px] h-7 px-2.5 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        title="Ganti atau Upgrade Paket"
                      >
                        Ganti
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="Pengaturan Tagihan"
                        onClick={() => onOpenAutoRenew(svc.id)}
                        className="rounded-lg font-bold text-[11px] h-7 w-7 p-0 flex items-center justify-center border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white"
                        title="Pengaturan Tagihan & Auto-Renew"
                      >
                        <Settings size={12} />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Compact List View (< md) */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
        {groups.map((group, sIdx) => {
          const svc = group.latest;
          const sCode = String(
            svc.service_code || svc.plan_snapshot?.service_code || svc.Plan?.service_code || ''
          ).toUpperCase();
          const IconComp = getServiceIcon(sCode || svc.Plan?.service_code || svc.plan_snapshot?.service_code);
          const price = svc.Plan?.price_monthly || svc.plan_snapshot?.price_monthly || 0;
          const daysLeft = Math.ceil((new Date(svc.end_date).getTime() - Date.now()) / (1000 * 3600 * 24));
          const isExpired = !group.isPermanent && daysLeft <= 0;

          return (
            <div key={svc.id || `mob-${sIdx}`} className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      group.isMasterPackage
                        ? 'bg-gradient-to-br from-indigo-600 to-blue-600 text-white'
                        : 'bg-blue-50 dark:bg-blue-900/30 text-blue-600'
                    }`}
                  >
                    <IconComp size={15} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                      {group.mainTitle}
                    </h4>
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10px]">
                      <span className="font-bold text-indigo-600 dark:text-indigo-300">
                        Varian {group.variantName}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        {price > 0 ? formatCurrency(price) : 'Gratis'}
                      </span>
                    </div>
                  </div>
                </div>
                <Badge
                  variant={['ACTIVE', 'TRIAL', 'UPGRADE_PENDING'].includes(svc.status) ? 'success' : 'warning'}
                  className="text-[8px] font-black uppercase px-1.5 py-0.5 shrink-0"
                >
                  {svc.status}
                </Badge>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Aktif:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {group.isPermanent ? 'Permanen' : formatDate(svc.end_date)}
                  </strong>{' '}
                  {!group.isPermanent && (
                    <span className={isExpired ? 'text-rose-500 font-bold' : ''}>({daysLeft}h)</span>
                  )}
                </span>
                {svc.license_key && (
                  <button
                    type="button"
                    onClick={(e) => onCopyKey(svc.license_key!, e)}
                    className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded"
                  >
                    {copiedKey === svc.license_key ? <Check size={10} className="text-emerald-500" /> : <Copy size={10} />}
                    <span>{svc.license_key}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                {!group.isPermanent && (
                  <Button
                    type="button"
                    variant="toolbarPrimary"
                    size="sm"
                    onClick={() => onExtend(svc.plan_id || svc.id)}
                    className="flex-1 rounded-lg font-bold text-[11px] h-7 bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    Perpanjang
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenComparison(group.mainTitle, group.variantName, svc.id)}
                  className="flex-1 rounded-lg font-bold text-[11px] h-7"
                >
                  Detail
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onChangePlan(svc, group)}
                  className="rounded-lg font-bold text-[11px] h-7 px-2.5"
                >
                  Ganti
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenAutoRenew(svc.id)}
                  className="rounded-lg h-7 w-7 p-0 flex items-center justify-center"
                >
                  <Settings size={12} />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ServiceCardsGrid;
