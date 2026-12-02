import React, { useMemo, useState, useCallback, useRef, lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { AnimatePresence } from 'framer-motion';
import { AlertCircle, ArrowLeft, AlertTriangle, Sparkles } from 'lucide-react';
import { Button, SectionCard, Badge } from '@/components/ui';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { ConfirmModal } from '@/components/ui/Modal';
import { cancelPendingUpgrade, orderSubscriptionPlan } from '@/api/subscription.api';
import { getPublicInvoiceLink, getPaymentChannels, getMySubscription, syncMySubscription } from '@/api/mySubscription.api';
import { useAuthStore } from '@/store/authStore';
import { getPublicPlans } from '@/api/plans.api';
import type { Plan } from '@/types/plans';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { formatDate } from '@/utils/layoutUtils';
import type { Step } from '@/components/billing/checkout/CheckoutWizardHeader';
import { isCompleteBundlePlan } from '@/lib/billingUtils';
import { BundleOverlapWarningModal } from '@/components/billing/BundleOverlapWarningModal';

// Lazy loaded modular subcomponents (Pilar 11 & Pilar 21)
const CheckoutWizardHeader = lazy(() => import('@/components/billing/checkout/CheckoutWizardHeader').then(m => ({ default: m.CheckoutWizardHeader })));
const CheckoutDetailStep = lazy(() => import('@/components/billing/checkout/CheckoutDetailStep').then(m => ({ default: m.CheckoutDetailStep })));
const CheckoutPaymentStep = lazy(() => import('@/components/billing/checkout/CheckoutPaymentStep').then(m => ({ default: m.CheckoutPaymentStep })));
const CheckoutSuccessStep = lazy(() => import('@/components/billing/checkout/CheckoutSuccessStep').then(m => ({ default: m.CheckoutSuccessStep })));

interface PaymentChannelItem {
  code: string;
  name: string;
  icon_url?: string;
  maximum_amount?: number | string;
  fee_flat?: number;
  fee_percent?: number;
  fee_customer?: {
    flat?: number;
    percent?: number;
  };
  fee_merchant?: {
    flat?: number;
    percent?: number;
  };
  total_fee?: {
    flat?: number;
    percent?: number | string;
  };
}

export interface CheckoutViewProps {
  embedded?: boolean;
  initialPlanId?: string;
  initialCycleProp?: 'MONTH' | 'YEAR';
  initialTokenProp?: string;
  onBack?: () => void;
  onGoToService?: () => void;
  onGoToInvoices?: () => void;
}

function CheckoutContent({
  embedded = false,
  initialPlanId,
  initialCycleProp,
  initialTokenProp,
  onBack,
  onGoToService,
  onGoToInvoices,
}: CheckoutViewProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();

  // URL Query Params (atau props saat mode embedded inline)
  const planId = useMemo(() => {
    if (initialPlanId) return initialPlanId;
    const q = new URLSearchParams(location.search);
    return q.get('plan_id') || q.get('planId') || '';
  }, [initialPlanId, location.search]);

  const initialCycle = useMemo(() => {
    if (initialCycleProp) return initialCycleProp;
    const q = new URLSearchParams(location.search);
    const c = q.get('cycle') || q.get('period') || 'MONTH';
    return c === 'YEAR' || c === 'YEARLY' ? 'YEAR' : 'MONTH';
  }, [initialCycleProp, location.search]);

  const initialToken = useMemo(() => {
    if (embedded) return initialTokenProp || '';
    const q = new URLSearchParams(location.search);
    const paramToken = q.get('token') || q.get('invoice_token') || q.get('invoiceToken') || q.get('invoice_id') || q.get('invoiceId');
    if (paramToken) return paramToken;
    try {
      return sessionStorage.getItem('active_checkout_token') || '';
    } catch {
      return '';
    }
  }, [embedded, initialTokenProp, location.search]);

  // States
  const [error, setError] = useState<string | null>(null);
  const [cycle, setCycle] = useState<'MONTH' | 'YEAR'>(initialCycle);
  const [selectedChannel, setSelectedChannel] = useState<string>('QRIS2');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  
  // Wizard Step State
  const [step, setStep] = useState<Step>('detail');
  const [invoiceToken, setInvoiceToken] = useState<string>('');
  const [invoiceDetails, setInvoiceDetails] = useState<Record<string, unknown> | null>(null);
  
  // Action States
  const [processing, setProcessing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [hasPendingUpgrade, setHasPendingUpgrade] = useState<{ 
    invoiceId: string; 
    token?: string; 
    invoiceUrl?: string; 
    planName?: string 
  } | null>(null);

  const targetExpiryTimestamp = useMemo(() => {
    const raw = (invoiceDetails?.data as any)?.active_transaction?.expired_time || 
      (invoiceDetails?.data as any)?.expired_time || 
      (invoiceDetails?.data as any)?.due_date ||
      (invoiceDetails as any)?.expired_time;
    if (!raw) return null;
    if (typeof raw === 'number') {
      return raw < 1e11 ? raw * 1000 : raw;
    }
    const num = Number(raw);
    if (!isNaN(num) && num > 0) {
      return num < 1e11 ? num * 1000 : num;
    }
    const parsed = new Date(raw).getTime();
    return isNaN(parsed) ? null : parsed;
  }, [invoiceDetails]);

  const [countdown, setCountdown] = useState({ dd: 0, hh: 24, mm: 0, ss: 0 });
  const [expiredLocal, setExpiredLocal] = useState(false);

  React.useEffect(() => {
    if (step !== 'payment') return;

    const targetTime = targetExpiryTimestamp || (Date.now() + 24 * 3600 * 1000);

    const updateTimer = () => {
      const now = Date.now();
      const diff = targetTime - now;
      if (diff <= 0) {
        setExpiredLocal(true);
        setCountdown({ dd: 0, hh: 0, mm: 0, ss: 0 });
      } else {
        const totalSec = Math.floor(diff / 1000);
        const dd = Math.floor(totalSec / 86400);
        const hh = Math.floor((totalSec % 86400) / 3600);
        const mm = Math.floor((totalSec % 3600) / 60);
        const ss = totalSec % 60;
        setCountdown({ dd, hh, mm, ss });
        setExpiredLocal(false);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [step, targetExpiryTimestamp]);

  // React Query Fetching (Pilar 31)
  const { data: plan, isLoading: loadingPlan, isError: isPlanError } = useQuery<Plan | null>({
    queryKey: ['checkout-plan-detail', planId],
    queryFn: async () => {
      if (!planId) return null;
      const plansRes = await getPublicPlans();
      const resData = plansRes?.data as { plans?: Plan[] } | Plan[];
      let allPlans: Plan[] = [];
      if (resData && !Array.isArray(resData) && resData.plans) {
        allPlans = resData.plans;
      } else if (Array.isArray(plansRes?.data)) {
        allPlans = plansRes.data as Plan[];
      }
      const found = allPlans.find((p: Plan) => String(p.id) === String(planId) || String(p.code) === String(planId)) || null;
      return found;
    },
    enabled: !!planId,
    staleTime: 5 * 60 * 1000,
  });

  const { data: paymentChannels = [] } = useQuery<PaymentChannelItem[]>({
    queryKey: ['checkout-payment-channels'],
    queryFn: async () => {
      const res = await getPaymentChannels();
      return (res?.data || []) as PaymentChannelItem[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const price = useMemo(() => {
    if (!plan) return 0;
    return cycle === 'YEAR' ? (plan.price_yearly || plan.price_monthly * 12) : plan.price_monthly;
  }, [plan, cycle]);

  // Biaya transaksi / gateway fee dihitung secara dinamis dari saluran pembayaran yang dipilih
  const { gatewayFee, totalPrice } = useMemo(() => {
    if (!price || !selectedChannel || !paymentChannels.length) {
      return { gatewayFee: 0, totalPrice: price };
    }

    const channel = paymentChannels.find((ch) => ch.code === selectedChannel);
    if (!channel) {
      return { gatewayFee: 0, totalPrice: price };
    }

    // Ekstrak biaya customer (flat & percent) yang dibebankan payment gateway
    let flat = 0;
    let percent = 0;

    if (channel.fee_customer) {
      flat = Number(channel.fee_customer.flat) || 0;
      percent = Number(channel.fee_customer.percent) || 0;
    } else {
      flat = Number(channel.fee_flat) || 0;
      percent = Number(channel.fee_percent) || 0;
    }

    const calculatedPercent = Math.round(price * (percent / 100));
    const totalFee = flat + calculatedPercent;

    return {
      gatewayFee: totalFee,
      totalPrice: price + totalFee
    };
  }, [price, selectedChannel, paymentChannels]);

  const expiryDate = useMemo(() => {
    const d = new Date();
    if (cycle === 'YEAR') {
      d.setFullYear(d.getFullYear() + 1);
    } else {
      d.setMonth(d.getMonth() + 1);
    }
    return d;
  }, [cycle]);

  const features = useMemo(() => {
    if (!plan) return [];
    const featJson = (plan as Record<string, unknown>)?.features_json || (plan as Record<string, unknown>)?.features || [];
    return Array.isArray(featJson) ? (featJson as string[]) : [];
  }, [plan]);

  // Smart Soft Guard Overlap Detection
  const [showOverlapWarning, setShowOverlapWarning] = useState(false);
  const [hasConfirmedOverlap, setHasConfirmedOverlap] = useState(false);

  const { data: mySubData } = useQuery({
    queryKey: ['my-subscription-details-checkout'],
    queryFn: async () => {
      try {
        const res = await getMySubscription();
        return res.data;
      } catch {
        return null;
      }
    },
    staleTime: 60 * 1000
  });

  const activeBundle = useMemo(() => {
    const services = (mySubData as any)?.services || (mySubData as any)?.all_subscriptions || (mySubData as any)?.subscriptions || [];
    return Array.isArray(services) && services.find((s: any) => {
      const status = String(s.status || '').toUpperCase();
      const isActive = status === 'ACTIVE' || status === 'TRIAL' || status === 'GRACE_PERIOD';
      const isNotExpired = !s.end_date || new Date(s.end_date).getTime() > Date.now();
      return isActive && isNotExpired && (isCompleteBundlePlan(s) || isCompleteBundlePlan(s.Plan) || isCompleteBundlePlan(s.plan_snapshot));
    });
  }, [mySubData]);

  const isTargetSingleModule = useMemo(() => {
    if (!plan) return false;
    const isKoperasi = String(plan.service_code || '').toUpperCase() === 'KOPERASI' ||
      String(plan.name || '').toUpperCase().includes('KOPERASI');
    return !isCompleteBundlePlan(plan) && plan.service_code !== 'HARDWARE' && !isKoperasi;
  }, [plan]);

  // Deteksi cerdas apakah alur checkout ini berada dalam ekosistem Koperasi (Bukan Global Sekolah)
  const isCoopContext = useMemo(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('from') === 'cooperative' || q.get('context') === 'cooperative') return true;
    if (!plan) {
      const pId = String(planId || '').toUpperCase();
      return pId.includes('KOPERASI');
    }
    const serviceCode = String(plan.service_code || '').toUpperCase();
    const name = String(plan.name || '').toUpperCase();
    return serviceCode === 'KOPERASI' || name.includes('KOPERASI') || String(plan.id || '').toUpperCase().includes('KOPERASI');
  }, [location.search, plan, planId]);

  const activeReturnUrl = useMemo(() => {
    return isCoopContext ? '/cooperative/dashboard?subtab=langganan' : '/service-center?tab=catalog';
  }, [isCoopContext]);

  const executeProceedToPayment = useCallback(async () => {
    if (!plan) return;
    setProcessing(true);
    setError(null);
    try {
      const res: any = await orderSubscriptionPlan({
        plan_id: plan.id,
        billing_cycle: cycle === 'YEAR' ? 'YEARLY' : 'MONTHLY',
        payment_method: selectedChannel,
      });

      const invData = res?.data || res;
      const token = invData?.token || invData?.invoice_token || invData?.invoice_id || invData?.checkout?.public_token;

      if (token) {
        setInvoiceToken(token);
        try {
          sessionStorage.setItem('active_checkout_token', token);
        } catch {}
        if (!embedded) {
          navigate(`/billing/checkout?plan_id=${plan.id}&token=${token}&cycle=${cycle}${isCoopContext ? '&from=cooperative' : ''}`, { replace: true });
        }
        const resolvedInst = invData.payment_instructions || invData.instructions || invData.active_transaction?.payment_instructions || invData.active_transaction?.instructions;
        setInvoiceDetails({
          success: true,
          data: {
            invoice_number: invData.invoice_number || token,
            total_amount: invData.total_amount || totalPrice,
            expired_time: invData.expired_time || invData.active_transaction?.expired_time,
            payment_instructions: resolvedInst,
            instructions: resolvedInst,
            active_transaction: {
              qr_url: invData.qr_url || invData.active_transaction?.qr_url || (invData.checkout_url?.includes('tripay.co.id/qr') ? invData.checkout_url : null),
              pay_code: invData.pay_code || invData.active_transaction?.pay_code,
              payment_instructions: resolvedInst,
              instructions: resolvedInst,
              expired_time: invData.expired_time || invData.active_transaction?.expired_time
            }
          }
        });
        setStep('payment');
      } else {
        toast.success('Pemesanan paket berhasil diproses.');
        setStep('activate');
      }
    } catch (err: unknown) {
      const errObj = err as { message?: string };
      setError(errObj?.message || 'Gagal memproses pesanan paket.');
    } finally {
      setProcessing(false);
    }
  }, [plan, cycle, selectedChannel, totalPrice, isCoopContext, navigate]);

  const handleProceedToPayment = useCallback(async () => {
    if (activeBundle && isTargetSingleModule && !hasConfirmedOverlap) {
      setShowOverlapWarning(true);
      return;
    }
    executeProceedToPayment();
  }, [activeBundle, isTargetSingleModule, hasConfirmedOverlap, executeProceedToPayment]);

  const loadInvoiceDetails = useCallback(async (token: string) => {
    setProcessing(true);
    setError(null);
    try {
      const res: any = await getPublicInvoiceLink(token);
      const isSuccess = res && res.success !== false;
      const invData = res?.data || (res?.invoice_number ? res : null);

      if (isSuccess && invData) {
        setInvoiceDetails(res);
        setInvoiceToken(token);
        const invStatus = String(invData.status || invData.data?.status || '').toUpperCase();
        if (invStatus === 'PAID') {
          setStep('activate');
          // Sinkronkan lisensi terbaru & perbarui authStore agar PREVIEW MODE langsung hilang
          syncMySubscription()
            .catch(() => null)
            .finally(() => {
              useAuthStore.getState().refreshSubscription().catch(() => null);
            });
        } else {
          setStep('payment');
        }
      } else {
        setError(res?.message || 'Data tagihan tidak ditemukan atau sudah kedaluwarsa.');
        setInvoiceDetails(null);
      }
    } catch (err: unknown) {
      const errObj = err as { message?: string };
      setError(errObj?.message || 'Gagal memuat invoice.');
      setInvoiceDetails(null);
    } finally {
      setProcessing(false);
    }
  }, []);

  // Auto-load invoice details if initialToken is provided in query params
  React.useEffect(() => {
    if (initialToken) {
      setInvoiceToken(initialToken);
      loadInvoiceDetails(initialToken);
    }
  }, [initialToken, loadInvoiceDetails]);

  const queryClient = useQueryClient();

  const handleCheckPaymentStatus = useCallback(async (silent = false) => {
    if (!invoiceToken) return false;
    if (!silent) setProcessing(true);
    try {
      const res: any = await getPublicInvoiceLink(invoiceToken);
      if (res && res.success !== false) {
        const invData = res?.data || (res?.invoice_number ? res : null);
        const invStatus = String(invData?.status || '').toUpperCase();
        if (invStatus === 'PAID') {
          try {
            sessionStorage.removeItem('active_checkout_token');
          } catch {}
          toast.success('Pembayaran berhasil dikonfirmasi!');
          setInvoiceDetails(res);
          setStep('activate');
          // Sinkronisasi data lisensi dari Server Lisensi + perbarui Zustand authStore agar PREVIEW MODE langsung hilang
          await syncMySubscription().catch(() => null);
          await useAuthStore.getState().refreshSubscription().catch(() => null);
          queryClient.invalidateQueries({ queryKey: ['my-subscription'] });
          queryClient.invalidateQueries({ queryKey: ['subscription-overview'] });
          queryClient.invalidateQueries({ queryKey: ['academic-tier-plans'] });
          queryClient.invalidateQueries({ queryKey: ['service-center'] });
          queryClient.invalidateQueries({ queryKey: ['my-invoices-list'] });
          queryClient.invalidateQueries({ queryKey: ['my-payments-list'] });
          return true;
        } else if (!silent) {
          toast('Menunggu konfirmasi pembayaran...', { icon: '⏳' });
        }
      }
    } catch {
      if (!silent) {
        toast.error('Gagal memeriksa status pembayaran.');
      }
    } finally {
      if (!silent) {
        setProcessing(false);
      }
    }
    return false;
  }, [invoiceToken, queryClient]);

  // Auto-polling status pembayaran otomatis ke server lisensi (setiap 3 detik di Step payment, seperti Easy Tunnel)
  React.useEffect(() => {
    if (step !== 'payment' || !invoiceToken || expiredLocal) {
      return;
    }

    const intervalId = setInterval(() => {
      handleCheckPaymentStatus(true);
    }, 3000);

    return () => {
      clearInterval(intervalId);
    };
  }, [step, invoiceToken, expiredLocal, handleCheckPaymentStatus]);

  const handleCancelUpgrade = useCallback(async () => {
    if (!hasPendingUpgrade?.invoiceId) return;
    setCancelling(true);
    try {
      await cancelPendingUpgrade(hasPendingUpgrade.invoiceId);
      toast.success('Upgrade pending berhasil dibatalkan.');
      setHasPendingUpgrade(null);
      setCancelModalOpen(false);
    } catch (err: unknown) {
      const errObj = err as { message?: string };
      toast.error(errObj?.message || 'Gagal membatalkan upgrade.');
    } finally {
      setCancelling(false);
    }
  }, [hasPendingUpgrade]);

  const breadcrumbs = useMemo(() => {
    if (isCoopContext) {
      return [
        { label: 'Koperasi', path: '/cooperative/dashboard' },
        { label: 'Paket Langganan', path: '/cooperative/dashboard?subtab=langganan' },
        { label: 'Checkout & Aktivasi' }
      ];
    }
    return [
      { label: 'Layanan', path: '/service-center?tab=catalog' },
      { label: 'Checkout & Aktivasi' }
    ];
  }, [isCoopContext]);

  const handleExitCheckout = useCallback(() => {
    if (embedded && onBack) {
      onBack();
    } else {
      navigate(activeReturnUrl);
    }
  }, [embedded, onBack, navigate, activeReturnUrl]);

  const isDirectInvoice = Boolean(initialToken);
  if (!isDirectInvoice && (!planId || isPlanError)) {
    const notFoundCard = (
      <SectionCard fullWidth className="flex flex-col w-full min-w-0 border-none shadow-none bg-transparent p-0">
        <div className="max-w-md mx-auto text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-8">
          <AlertCircle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
            {isCoopContext ? "Paket koperasi tidak ditemukan. Silakan kembali ke katalog langganan koperasi." : "Paket tidak ditemukan. Silakan kembali ke katalog layanan."}
          </h3>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExitCheckout}
            className="mt-6 font-bold rounded-xl"
          >
            {embedded ? "Kembali ke Katalog Paket" : (isCoopContext ? "Kembali ke Dashboard Koperasi" : "Kembali ke Katalog")}
          </Button>
        </div>
      </SectionCard>
    );

    if (embedded) return notFoundCard;

    return (
      <AcademicPageLayout
        title={isCoopContext ? "Checkout Paket Langganan Koperasi" : "Checkout Layanan"}
        description={isCoopContext ? "Aktivasi langganan modul koperasi & POS sekolah." : "Aktivasi langganan modul aplikasi Absenta."}
        breadcrumbs={breadcrumbs}
        hardeningModuleKey={isCoopContext ? "coop_checkout" : "billing_checkout"}
        instruction={{
          title: "Panduan Checkout",
          description: "Silakan pilih paket modul yang ingin Anda aktifkan.",
          items: [{ text: isCoopContext ? "Pilih paket melalui menu Paket Langganan Koperasi." : "Pilih paket melalui menu Katalog Layanan." }]
        }}
      >
        {notFoundCard}
      </AcademicPageLayout>
    );
  }

  const wizardBody = (
    <>
      <SectionCard fullWidth className="flex flex-col w-full min-w-0 border-none shadow-none bg-transparent p-0">
        <div className={`max-w-6xl mx-auto w-full ${embedded ? 'space-y-3' : 'space-y-8'}`}>
          {embedded && (
            <div className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  Checkout & Aktivasi Layanan
                </h3>
                <span className="hidden md:inline text-[11px] text-slate-400 truncate">
                  • Proses langsung di dalam modul
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (step === 'payment') {
                    setStep('detail');
                  } else {
                    handleExitCheckout();
                  }
                }}
                className="rounded-lg font-bold text-xs h-7 px-2.5 shrink-0 flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {step === 'payment' ? 'Kembali ke Detail' : 'Kembali ke Paket Langganan'}
              </Button>
            </div>
          )}
          <Suspense fallback={<div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />}>
            <CheckoutWizardHeader step={step} compact={embedded} />
          </Suspense>

          {/* Overlap Alert Banner in Checkout Step (Hanya untuk konteks non-koperasi) */}
          {step === 'detail' && !isCoopContext && activeBundle && isTargetSingleModule && plan && (
            <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700/60 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-xs text-amber-950 dark:text-amber-200">
                      Perhatian: Sekolah Anda Memiliki Paket Lengkap Aktif
                    </span>
                    <Badge variant="warning" className="text-[8px] font-black uppercase px-1.5 py-0.2">
                      Active Bundle
                    </Badge>
                  </div>
                  <p className="text-[11.5px] text-amber-800/80 dark:text-amber-300/80 leading-relaxed mt-0.5">
                    Modul <strong>{plan.name}</strong> ini sudah termasuk di dalam Paket Lengkap sekolah. Membeli modul satuan ini tidak akan memperpanjang modul-modul lainnya.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => embedded ? handleExitCheckout() : navigate('/services/SAAS_GROUP_PAKET_LENGKAP')}
                className="rounded-xl border-amber-400 dark:border-amber-600 text-amber-900 dark:text-amber-100 hover:bg-amber-100/70 font-bold text-xs h-8 px-3 shrink-0"
              >
                <Sparkles size={13} className="mr-1 text-amber-600" />
                Beralih ke Paket Lengkap
              </Button>
            </div>
          )}

          <AnimatePresence mode="wait">
            {step === 'detail' && plan && (
              <Suspense fallback={<div className="h-96 bg-slate-100 dark:bg-slate-800 rounded-3xl animate-pulse" />}>
                <CheckoutDetailStep
                  plan={plan}
                  price={price}
                  features={features}
                  paymentChannels={paymentChannels}
                  selectedChannel={selectedChannel}
                  setSelectedChannel={setSelectedChannel}
                  isDropdownOpen={isDropdownOpen}
                  setIsDropdownOpen={setIsDropdownOpen}
                  expiryDate={expiryDate}
                  gatewayFee={gatewayFee}
                  cycle={cycle}
                  totalPrice={totalPrice}
                  error={error}
                  processing={processing}
                  hasPendingUpgrade={hasPendingUpgrade}
                  handleProceedToPayment={handleProceedToPayment}
                  onCancel={handleExitCheckout}
                  setError={setError}
                />
              </Suspense>
            )}

            {step === 'payment' && (
              <Suspense fallback={<div className="h-96 bg-slate-100 dark:bg-slate-800 rounded-3xl animate-pulse" />}>
                <CheckoutPaymentStep
                  invoiceDetails={invoiceDetails}
                  error={error}
                  countdown={countdown}
                  expiredLocal={expiredLocal}
                  processing={processing}
                  paymentChannels={paymentChannels}
                  loadInvoiceDetails={loadInvoiceDetails}
                  invoiceToken={invoiceToken}
                  setStep={setStep}
                  setError={setError}
                  handleCheckPaymentStatus={handleCheckPaymentStatus}
                />
              </Suspense>
            )}

            {step === 'activate' && (
              <Suspense fallback={<div className="h-96 bg-slate-100 dark:bg-slate-800 rounded-3xl animate-pulse" />}>
                <CheckoutSuccessStep 
                  invoiceDetails={invoiceDetails} 
                  plan={plan}
                  cycle={cycle}
                  onGoToService={onGoToService || (embedded ? handleExitCheckout : undefined)}
                  onGoToInvoices={onGoToInvoices || (embedded ? handleExitCheckout : undefined)}
                />
              </Suspense>
            )}
          </AnimatePresence>
        </div>
      </SectionCard>

      <ConfirmModal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        onConfirm={handleCancelUpgrade}
        title="Batalkan Transaksi?"
        message="Pesanan ini akan dibatalkan secara permanen di Server Lisensi pusat."
        confirmText={cancelling ? 'Sesaat...' : 'Ya, Batalkan'}
        cancelText="Kembali"
        variant="danger"
      />

      {/* Smart Soft Guard Overlap Warning Modal */}
      <BundleOverlapWarningModal
        isOpen={showOverlapWarning}
        onClose={() => setShowOverlapWarning(false)}
        activeBundle={activeBundle}
        targetModuleName={plan?.name || 'Modul Satuan'}
        onExtendBundle={() => embedded ? handleExitCheckout() : navigate('/services/SAAS_GROUP_PAKET_LENGKAP')}
        onProceedSingle={() => {
          setShowOverlapWarning(false);
          setHasConfirmedOverlap(true);
          executeProceedToPayment();
        }}
      />
    </>
  );

  if (embedded) {
    return wizardBody;
  }

  return (
    <AcademicPageLayout
      title={isCoopContext ? "Checkout Paket Langganan Koperasi" : "Checkout & Aktivasi Layanan"}
      description={isCoopContext ? "Selesaikan transaksi pemesanan modul koperasi dan nikmati aktivasi instan otomatis." : "Selesaikan transaksi pemesanan modul dan dapatkan aktivasi hak akses instan otomatis."}
      breadcrumbs={breadcrumbs}
      hardeningModuleKey={isCoopContext ? "coop_checkout" : "billing_checkout"}
      backButtonText={step === 'payment' ? 'Kembali ke Detail' : (isCoopContext ? 'Kembali ke Koperasi' : 'Kembali')}
      onBack={() => {
        if (step === 'payment') {
          setStep('detail');
        } else {
          handleExitCheckout();
        }
      }}
      topSlot={
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="toolbarOutline"
            size="toolbar"
            onClick={handleExitCheckout}
            className="flex items-center gap-1.5 font-bold rounded-xl"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {isCoopContext ? 'Kembali ke Dashboard Koperasi' : 'Kembali ke Katalog'}
          </Button>
        </div>
      }
      instruction={{
        title: isCoopContext ? "Panduan Checkout Lisensi Koperasi" : "Panduan Checkout & Aktivasi Modul",
        description: isCoopContext ? "Proses pembelian atau perpanjangan lisensi koperasi dengan aktivasi instan." : "Proses pembelian lisensi modul Absenta dengan aktivasi instan otomatis.",
        items: [
          { text: "Pilih paket dan saluran pembayaran yang Anda kehendaki." },
          { text: "Lakukan pembayaran tepat sesuai jumlah hingga digit terakhir." },
          { text: "Sistem akan mendeteksi webhook secara instan dan mengaktifkan hak akses modul." }
        ]
      }}
    >
      {wizardBody}
    </AcademicPageLayout>
  );
}

export const CheckoutView: React.FC<CheckoutViewProps> = React.memo((props) => {
  return (
    <ErrorBoundary>
      <CheckoutContent {...props} />
    </ErrorBoundary>
  );
});

export const CheckoutPage: React.FC = React.memo(() => <CheckoutView />);

export default CheckoutPage;
