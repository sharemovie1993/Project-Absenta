import { SubscriptionStatus } from '@prisma/client';
import { subscriptionDb as prisma } from '../repositories/subscription.db';
import axios from 'axios';

export async function getMySubscriptionOverviewQuery(tenantId: string) {
  const allSubscriptions = await prisma.subscription.findMany({
    where: { tenant_id: tenantId },
    orderBy: { end_date: 'desc' },
    include: {
      Plan: { include: { Module: true } },
    },
  });

  if (!allSubscriptions || allSubscriptions.length === 0) {
    return null;
  }

  const activeSubscriptions = allSubscriptions.filter(s => 
    [
      SubscriptionStatus.ACTIVE, 
      SubscriptionStatus.TRIAL, 
      SubscriptionStatus.UPGRADE_PENDING,
      SubscriptionStatus.PENDING_PAYMENT
    ].includes(s.status as any)
  );

  // Penentuan Primary Subscription yang cerdas:
  // 1. Paket Lengkap Aktif (All-in-One)
  // 2. Modul Komersial Aktif (Absensi, Koperasi, Hubin, dll)
  // 3. Plan dengan harga/tier tertinggi
  // 4. Fallback ke Core Platform
  const primarySubscription = 
    activeSubscriptions.find(s => s.service_code === 'PAKET_LENGKAP' || s.Plan?.service_code === 'PAKET_LENGKAP') ||
    activeSubscriptions.find(s => !['CORE', 'ACADEMIC', 'KESISWAAN'].includes(String(s.service_code || '').toUpperCase()) && (s.Plan?.price_monthly || 0) > 0) ||
    activeSubscriptions.find(s => !['CORE', 'ACADEMIC', 'KESISWAAN'].includes(String(s.service_code || '').toUpperCase())) ||
    activeSubscriptions.find(s => (s.Plan?.price_monthly || 0) > 0) ||
    allSubscriptions[0];

  const subscription = primarySubscription;

  const upgradePlanChange = await prisma.planChangeRequest.findFirst({
    where: {
      subscription_id: subscription.id,
      status: 'SCHEDULED' as any,
      change_type: 'UPGRADE' as any,
    },
    orderBy: {
      effective_date: 'asc',
    },
    include: {
      toPlan: true,
    },
  });

  const scheduledDowngrade = await prisma.planChangeRequest.findFirst({
    where: {
      subscription_id: subscription.id,
      status: 'SCHEDULED' as any,
      change_type: 'DOWNGRADE' as any,
    },
    orderBy: { effective_date: 'asc' },
    include: { toPlan: true },
  });

  const scheduledCancel = await prisma.planChangeRequest.findFirst({
    where: {
      subscription_id: subscription.id,
      status: 'SCHEDULED' as any,
      change_type: 'CANCEL' as any,
    },
    orderBy: { effective_date: 'asc' },
  });

  // Agregasi fitur hanya dari langganan yang benar-benar aktif (ACTIVE/TRIAL)
  const subscriptionsForFeatures = activeSubscriptions.filter(s => 
    s.status === SubscriptionStatus.ACTIVE || s.status === SubscriptionStatus.TRIAL
  );

  const featureSet = new Set<string>(['CORE', 'ACADEMIC', 'KURIKULUM']);
  for (const s of subscriptionsForFeatures as any[]) {
    const snap: any = (s as any).plan_snapshot || null;
    const fromSnap: string[] = Array.isArray(snap?.features_json) ? snap.features_json : [];
    const fromPlan: string[] = Array.isArray((s as any).Plan?.features_json) ? ((s as any).Plan.features_json as string[]) : [];
    const merged = fromSnap.length > 0 ? fromSnap : fromPlan;
    const serviceCode = (s as any).Plan?.service_code || (s as any).plan_snapshot?.service_code || (s as any).service_code;
    const mid = (s as any).Plan?.module_id || (s as any).plan_snapshot?.module_id;
    const planName = String((s as any).Plan?.name || (s as any).plan_snapshot?.name || '').toUpperCase();
    const scUpper = String(serviceCode || '').toUpperCase();
    const midUpper = String(mid || '').toUpperCase();
    const isPaketLengkap = scUpper === 'PAKET_LENGKAP' || midUpper === 'PAKET_LENGKAP' || planName.includes('PAKET LENGKAP') || planName.includes('ALL-IN-ONE');

    for (const f of merged) {
      const uf = String(f).toUpperCase();
      if (isPaketLengkap && (uf === 'KOPERASI' || uf.startsWith('KOPERASI') || uf === 'COOPERATIVE' || uf === 'COOP')) {
        continue;
      }
      featureSet.add(uf);
      // Auto-extract compound features (misal ABSENSI-MULTI_SESI -> ABSENSI)
      if (uf.includes('-') || uf.includes('_')) {
        const parts = uf.split(/[-_]/);
        if (parts[0]) featureSet.add(parts[0]);
      }
    }
    // Also add the service_code & module_id as feature identifiers
    if (serviceCode) {
      featureSet.add(String(serviceCode).toUpperCase());
    }
    if (mid) {
      featureSet.add(String(mid).toUpperCase());
    }

    // Auto-inject complete ecosystem for PAKET LENGKAP / ALL-IN-ONE
    if (isPaketLengkap) {
      const ALL_ECOSYSTEM_FEATURES = [
        'PAKET_LENGKAP',
        'ALL-IN-ONE',
        'ABSENSI',
        'ATTENDANCE',
        'ATTENDANCE_OPS',
        'ABSENSI-MULTI_SESI',
        'ABSENSI-SIMPLE',
        // KOPERASI DIKECUALIKAN dari Paket Lengkap (Koperasi memiliki dapur & entitas mandiri)
        'SARPRAS',
        'INVENTORY',
        'ASSET',
        'HUBIN',
        'BKK',
        'PRAKERIN',
        'RAPOR',
        'REPORTING',
        'NILAI',
        'CBT',
        'WHATSAPP',
        'EASY_TUNNEL',
        'KESISWAAN',
        'ACADEMIC',
        'KURIKULUM',
        'CORE',
      ];
      for (const m of ALL_ECOSYSTEM_FEATURES) {
        featureSet.add(m);
      }
    }
  }
  const aggregatedFeatures = Array.from(featureSet);

  const fullSubList: any[] = [];
  for (const s of (activeSubscriptions as any[])) {
    fullSubList.push({
      id: s.id,
      plan_id: s.plan_id,
      license_key: (s as any).pricing_meta?.license_key || (s as any).pricing_meta?.cycles?.[0]?.license_key || null,
      service_code: s.service_code || (s as any).Plan?.service_code || 'ABSENSI',
      status: s.status,
      end_date: s.end_date,
      start_date: s.start_date,
      auto_renew: s.auto_renew,
      plan_snapshot: (s as any).plan_snapshot || null,
      plan_name: (s as any).Plan?.name ?? null,
      plan_features: (s as any).Plan?.features_json ?? null,
      Plan: s.Plan || null, // Include full Plan object for UI richness
    });

    // Inklusi seluruh riwayat siklus terdahulu agar tombol Linimasa Siklus di UI aktif
    const meta = (s as any).pricing_meta;
    if (meta && Array.isArray(meta.cycles) && meta.cycles.length > 1) {
      const toSafeDateStr = (val: any): string => {
        if (!val) return '';
        const d = new Date(val);
        return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
      };

      const sEndStr = toSafeDateStr(s.end_date);
      for (const c of meta.cycles) {
        const cEndStr = toSafeDateStr(c.end_date);
        if (cEndStr && cEndStr === sEndStr) {
          // Skip siklus yang sama persis dengan siklus utama aktif
          continue;
        }

        fullSubList.push({
          id: c.id || `${s.id}-cycle-${cEndStr || 'history'}`,
          plan_id: c.plan_id || s.plan_id,
          license_key: c.license_key || (s as any).pricing_meta?.license_key || null,
          service_code: s.service_code || (s as any).Plan?.service_code || 'ABSENSI',
          status: String(c.status || 'EXPIRED').toUpperCase(),
          end_date: c.end_date || null,
          start_date: c.start_date || null,
          auto_renew: false,
          plan_snapshot: (s as any).plan_snapshot || null,
          plan_name: (s as any).Plan?.name ?? null,
          plan_features: (s as any).Plan?.features_json ?? null,
          Plan: s.Plan || null,
        });
      }
    }
  }

  const subList = fullSubList;

  // Academic Core Tier harus diambil dari subscription CORE/ACADEMIC sekolah (sesuai tier registrasi)
  const coreSub = activeSubscriptions.find(s => 
    s.service_code === 'CORE' || 
    s.service_code === 'ACADEMIC' || 
    (s.plan_id && s.plan_id.startsWith('ACADEMIC_'))
  ) || primarySubscription;

  const rawTier = (coreSub?.Plan?.tier || coreSub?.Plan?.size_label || '') as string;
  let resolvedTier = rawTier;
  if (!resolvedTier) {
    const pName = String(coreSub?.Plan?.name || coreSub?.plan_id || '');
    if (/\b(Enterprise)\b/i.test(pName) || /ENTERPRISE/i.test(pName)) resolvedTier = 'Enterprise';
    else if (/\b(Large)\b/i.test(pName) || /LARGE/i.test(pName)) resolvedTier = 'Large';
    else if (/\b(Medium)\b/i.test(pName) || /MEDIUM/i.test(pName)) resolvedTier = 'Medium';
    else if (/\b(Small)\b/i.test(pName) || /SMALL/i.test(pName)) resolvedTier = 'Small';
    else if (/\b(Micro)\b/i.test(pName) || /MICRO/i.test(pName)) resolvedTier = 'Micro';
    else resolvedTier = 'Micro';
  }

  const resolvedPlanName = primarySubscription.Plan?.name || (primarySubscription as any).plan_name || 'Paket Layanan Absenta';

  return {
    ...subscription,
    package_name: resolvedPlanName,
    plan_name: resolvedPlanName,
    active_academic_tier: resolvedTier,
    features: aggregatedFeatures,
    subscriptions: subList,
    services: subList,
    all_subscriptions: subList,
    target_upgrade_plan: upgradePlanChange
      ? {
          id: upgradePlanChange.to_plan_id,
          name: upgradePlanChange.toPlan?.name ?? null,
          billing_period: upgradePlanChange.toPlan?.billing_period ?? null,
        }
      : null,
    upgrade_invoice_id: null,
    upgrade_invoice_status: null,
    upgrade_payment_status: null,
    expected_upgrade_price: upgradePlanChange ? upgradePlanChange.price_snapshot : null,
    scheduled_downgrade: scheduledDowngrade
      ? {
          id: scheduledDowngrade.id,
          to_plan_id: scheduledDowngrade.to_plan_id,
          to_plan_name: scheduledDowngrade.toPlan?.name ?? null,
          effective_at: scheduledDowngrade.effective_date,
          status: scheduledDowngrade.status,
        }
      : null,
    scheduled_cancel: scheduledCancel
      ? {
          id: scheduledCancel.id,
          effective_at: scheduledCancel.effective_date,
          status: scheduledCancel.status,
          reason: scheduledCancel.reason ?? null,
        }
      : null,
  };
}

function resolveServiceMetadata(planTitle: string, productId: string) {
  const title = String(planTitle || '').toUpperCase();
  const prod = String(productId || '').toUpperCase();

  if (prod === 'PLATFORM-ABSENTA') {
    return {
      service_code: 'CORE',
      plan_name: planTitle || 'Layanan Utama',
      module_name: 'Layanan Utama'
    };
  }

  // Default values
  let service_code = 'MODUL';
  let module_name = planTitle ? planTitle.split('(')[0].trim() : 'Layanan Modular';

  if (title.includes('HUBUNGAN INDUSTRI') || title.includes('HUBIN')) {
    service_code = 'HUBIN';
    module_name = 'Hubungan Industri';
  } else if (title.includes('SARANA PRASARANA') || title.includes('SARPRAS') || title.includes('SARANA & PRASARANA') || title.includes('SARPRAS')) {
    service_code = 'SARPRAS';
    module_name = 'Sarana & Prasarana';
  } else if (title.includes('KOPERASI')) {
    service_code = 'KOPERASI';
    module_name = 'Koperasi';
  } else if (title.includes('KANTIN')) {
    service_code = 'KANTIN';
    module_name = 'Kantin';
  } else if (title.includes('EASY TUNNEL') || title.includes('EASY-TUNNEL')) {
    service_code = 'EASY_TUNNEL';
    module_name = 'Easy Tunnel';
  } else if (title.includes('VPN')) {
    service_code = 'VPN';
    module_name = 'VPN Tunnel';
  } else if (title.includes('RAPOR')) {
    service_code = 'RAPOR';
    module_name = 'Rapor';
  } else if (title.includes('ABSENSI') || title.includes('PRESENCE') || title.includes('ATTENDANCE')) {
    service_code = 'ABSENSI';
    module_name = 'Absensi';
  }

  return {
    service_code,
    plan_name: planTitle || 'Layanan Modular',
    module_name
  };
}

// Status konektivitas realtime ke server lisensi pusat (Graceful Degradation Tracking)
let lastLicenseServerStatus = {
  isOnline: true,
  lastChecked: new Date(),
  error: null as string | null
};

export function getLicenseServerConnectivity() {
  return lastLicenseServerStatus;
}

export async function getInvoicesByTenantQuery(_tenantId: string) {
  const LICENSE_SERVER_URL = process.env.LICENSE_SERVER_URL || 'https://api.absenta.id';
  const coreKey = process.env.LICENSE_KEY || '';
  if (!coreKey) {
    const empty: any[] = [];
    (empty as any).isLicenseServerOffline = false;
    return empty;
  }

  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: _tenantId },
      select: { subdomain: true, name: true }
    });
    const slug = tenant?.subdomain?.toLowerCase();
    const tenantName = tenant?.name?.toLowerCase();

    const response = await axios.get(`${LICENSE_SERVER_URL}/api/license/history-by-core-key/${coreKey}`, { timeout: 2500 });
    lastLicenseServerStatus = { isOnline: true, lastChecked: new Date(), error: null };

    if (response.data?.success && response.data?.data?.invoices) {
      let rawInvoices = response.data.data.invoices;

      if (slug || tenantName) {
        const licenses = response.data.data.licenses || [];
        const tenantLicenses = licenses
          .filter((l: any) => (slug && l.requested_slug?.toLowerCase() === slug) || (tenantName && l.school_name?.toLowerCase() === tenantName))
          .map((l: any) => l.id);

        rawInvoices = rawInvoices.filter((inv: any) => {
          const invSchool = String(inv.school_name || inv.schoolName || '').toLowerCase().trim();
          const matchLicense = tenantLicenses.includes(inv.license_id);
          const matchSlug = slug && (invSchool === slug || invSchool.split('|').map((p: string) => p.trim()).includes(slug));
          const matchName = tenantName && (invSchool === tenantName || invSchool.includes(tenantName));
          return matchLicense || matchSlug || matchName;
        });
      }

      const mappedList: any[] = rawInvoices.map((inv: any) => {
        const mappedStatus = String(inv.status).toUpperCase();
        let status = 'SENT';
        if (mappedStatus === 'PAID') status = 'PAID';
        else if (mappedStatus === 'CANCELLED') status = 'CANCELLED';
        else if (mappedStatus === 'EXPIRED') status = 'OVERDUE';

        const nowUnix = Math.floor(Date.now() / 1000);
        const expTime = Number(inv.expired_time || 0);
        if (status !== 'PAID' && status !== 'CANCELLED' && expTime > 0 && nowUnix > expTime) {
          status = 'OVERDUE';
        }

        const meta = resolveServiceMetadata(inv.plan_title || inv.planTitle || '', inv.product_id || inv.productId || '');

        return {
          id: String(inv.invoice_number),
          invoice_number: inv.invoice_number,
          amount: inv.amount,
          total_amount: inv.amount,
          currency: 'IDR',
          status: status,
          created_at: inv.created_at,
          paid_at: inv.paid_at,
          expired_time: inv.expired_time,
          plan_id: inv.plan_id || null,
          plan_name: meta.plan_name,
          payment_method: inv.payment_method || null,
          payments: inv.paid_at ? [{ status: 'SUCCESS', payment_method: inv.payment_method || 'TRIPAY' }] : [],
          Subscription: {
            service_code: meta.service_code,
            Plan: {
              name: meta.plan_name,
              Module: {
                name: meta.module_name
              }
            }
          }
        };
      });

      (mappedList as any).isLicenseServerOffline = false;
      return mappedList;
    }
  } catch (err: any) {
    lastLicenseServerStatus = { isOnline: false, lastChecked: new Date(), error: err.message };
    console.warn('[getInvoicesByTenantQuery] Server lisensi pusat offline/unreachable:', err.message);
    const fallbackList: any[] = [];
    (fallbackList as any).isLicenseServerOffline = true;
    return fallbackList;
  }
  const empty: any[] = [];
  (empty as any).isLicenseServerOffline = false;
  return empty;
}

export async function getPaymentsByTenantQuery(_tenantId: string) {
  const LICENSE_SERVER_URL = process.env.LICENSE_SERVER_URL || 'https://api.absenta.id';
  const coreKey = process.env.LICENSE_KEY || '';
  if (!coreKey) {
    const empty: any[] = [];
    (empty as any).isLicenseServerOffline = false;
    return empty;
  }

  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: _tenantId },
      select: { subdomain: true, name: true }
    });
    const slug = tenant?.subdomain?.toLowerCase();
    const tenantName = tenant?.name?.toLowerCase();

    const response = await axios.get(`${LICENSE_SERVER_URL}/api/license/history-by-core-key/${coreKey}`, { timeout: 2500 });
    lastLicenseServerStatus = { isOnline: true, lastChecked: new Date(), error: null };

    if (response.data?.success && response.data?.data?.invoices) {
      let rawInvoices = response.data.data.invoices;

      if (slug || tenantName) {
        const licenses = response.data.data.licenses || [];
        const tenantLicenses = licenses
          .filter((l: any) => (slug && l.requested_slug?.toLowerCase() === slug) || (tenantName && l.school_name?.toLowerCase() === tenantName))
          .map((l: any) => l.id);

        rawInvoices = rawInvoices.filter((inv: any) => {
          const invSchool = String(inv.school_name || inv.schoolName || '').toLowerCase().trim();
          const matchLicense = tenantLicenses.includes(inv.license_id);
          const matchSlug = slug && (invSchool === slug || invSchool.split('|').map((p: string) => p.trim()).includes(slug));
          const matchName = tenantName && (invSchool === tenantName || invSchool.includes(tenantName));
          return matchLicense || matchSlug || matchName;
        });
      }

      const mappedList: any[] = rawInvoices
        .filter((inv: any) => inv.paid_at)
        .map((inv: any) => {
          const meta = resolveServiceMetadata(inv.plan_title || inv.planTitle || '', inv.product_id || inv.productId || '');
          return {
            id: `PAY-${inv.invoice_number}`,
            amount: inv.amount,
            currency: 'IDR',
            status: 'SUCCESS',
            payment_method: inv.payment_method || 'TRIPAY',
            created_at: inv.paid_at || inv.created_at,
            Invoice: {
              invoice_number: inv.invoice_number,
              Subscription: {
                service_code: meta.service_code,
                Plan: {
                  name: meta.plan_name,
                  Module: {
                    name: meta.module_name
                  }
                }
              }
            }
          };
        });

      (mappedList as any).isLicenseServerOffline = false;
      return mappedList;
    }
  } catch (err: any) {
    lastLicenseServerStatus = { isOnline: false, lastChecked: new Date(), error: err.message };
    console.warn('[getPaymentsByTenantQuery] Server lisensi pusat offline/unreachable:', err.message);
    const fallbackList: any[] = [];
    (fallbackList as any).isLicenseServerOffline = true;
    return fallbackList;
  }
  const empty: any[] = [];
  (empty as any).isLicenseServerOffline = false;
  return empty;
}
