const LICENSE_SERVER_URL = process.env.LICENSE_SERVER_URL || 'https://api.absenta.id';

/** Ambil daftar metode pembayaran dari server lisensi */
export async function fetchPaymentChannels(productId: string = 'easy-tunnel'): Promise<any[]> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/payment-channels?productId=${encodeURIComponent(productId)}`, {
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengambil metode pembayaran.');
  return data.data;
}

export interface EasyTunnelPackage {
  id: string;
  title: string;
  price: string;
  duration: string;
  badge: string | null;
}

export interface TunnelConfig {
  license_key: string;
  client_ip: string;
  subdomain: string;
  local_port: number;
  app_name: string | null;
  config: string;
}

export interface LicenseInfo {
  license_key: string;
  school_name: string;
  expires_at: string;
  wireguard_ip: string | null;
  requested_slug: string | null;
  local_port: number | null;
  app_name: string | null;
  active_hostname?: string | null;
  entitlement_status?: string | null;
  host_license_key?: string | null;
  tenant_identifier?: string | null;
  expired?: boolean;
}

/** Ambil daftar paket Easy Tunnel dari server lisensi */
export async function fetchPackages(): Promise<EasyTunnelPackage[]> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/easy-tunnel/packages`, {
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengambil paket.');
  
  const raw = data.data || [];
  return raw.map((p: any) => {
    let duration = '1 Bulan';
    let priceVal = p.priceMonthly;
    if (p.id.includes('annual') || p.id.includes('year') || p.billingPeriod === 'YEAR') {
      duration = '1 Tahun';
      priceVal = p.priceYearly || (p.priceMonthly * 12);
    } else if (p.id.includes('semester')) {
      duration = '6 Bulan (1 Semester)';
      priceVal = p.priceYearly || (p.priceMonthly * 6);
    } else if (p.id.includes('monthly') || p.billingPeriod === 'MONTH') {
      duration = '1 Bulan';
      priceVal = p.priceMonthly;
    }
    const formattedPrice = `Rp ${Number(priceVal).toLocaleString('id-ID')}`;
    return {
      id: p.id,
      title: p.name || p.title || '',
      duration,
      price: formattedPrice,
      badge: p.badge || null
    };
  });
}

/** Ambil daftar lisensi Easy Tunnel berdasarkan subdomain slug */
export async function fetchLicensesBySlug(slug: string): Promise<any[]> {
  try {
    if (!slug || slug.trim() === '') return [];
    const res = await fetch(`${LICENSE_SERVER_URL}/api/license/easy-tunnel/by-slug/${encodeURIComponent(slug.trim().toLowerCase())}`, {
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return [];
    const data = await res.json() as any;
    if (!data.success) return [];
    return data.data || [];
  } catch (err: any) {
    console.warn(`[licenseClient] fetchLicensesBySlug (${slug}) warning:`, err.message);
    return [];
  }
}

/** Validasi license key dari server lisensi */
export async function validateLicenseKey(licenseKey: string): Promise<LicenseInfo> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/easy-tunnel/validate/${encodeURIComponent(licenseKey.trim())}`, {
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'License tidak valid.');
  return data.data;
}

/** Order tunnel baru ke server lisensi */
export async function requestTunnelConfig(params: {
  license_key: string;
  subdomain_slug: string;
  local_port: number;
  app_name: string;
  hostname?: string;
  server_license_key?: string;
  tenant_identifier?: string;
}): Promise<TunnelConfig> {
  const payload = {
    ...params,
    server_license_key: params.server_license_key || process.env.LICENSE_KEY || undefined,
    tenant_identifier: params.tenant_identifier || params.subdomain_slug
  };
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/easy-tunnel/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000) // 30s karena ada operasi WireGuard di server
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal memproses tunnel di server.');
  return data.data;
}

/** Lepas kunci perangkat (device lock) lisensi */
export async function releaseLicense(licenseKey: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/easy-tunnel/release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ license_key: licenseKey.trim() }),
    signal: AbortSignal.timeout(10000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal melepas kunci perangkat.');
  return data;
}

/** Request lisensi baru / perpanjangan via billing (order + bayar) */
export async function requestNewLicense(params: {
  school_name: string;
  plan_id: string;
  payment_method: string;
  renew_license_key?: string;
  subdomain_slug?: string;
  requested_slug?: string;
  app_name?: string;
  local_port?: number;
}): Promise<any> {
  const bodyData = {
    ...params,
    product_id: 'easy-tunnel',
    device_limit: 1,
    is_unlimited: 0,
    requested_slug: params.requested_slug || params.subdomain_slug,
    subdomain_slug: params.subdomain_slug || params.requested_slug,
    server_license_key: process.env.LICENSE_KEY || undefined,
    tenant_identifier: params.requested_slug || params.subdomain_slug
  };

  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyData),
    signal: AbortSignal.timeout(15000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengajukan lisensi baru.');
  return data;
}

/** Cek status lisensi key (polling setelah bayar) */
export async function checkLicenseStatus(licenseKey: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/check/${encodeURIComponent(licenseKey)}`, {
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  return data;
}

/** Cek status invoice (untuk polling setelah order) */
export async function checkInvoiceStatus(invoiceNumber: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/invoice-status/${encodeURIComponent(invoiceNumber.trim())}`, {
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  return data;
}

/** Cek ketersediaan subdomain slug */
export async function checkSlugAvailability(slug: string): Promise<{ available: boolean; message: string }> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/check-slug/${encodeURIComponent(slug)}`, {
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  return { available: data.available ?? false, message: data.message || '' };
}

/** Update port lisensi di server */
export async function updateLicensePort(licenseKey: string, localPort: number, appName?: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/easy-tunnel/update-port`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      license_key: licenseKey.trim(),
      local_port: localPort,
      app_name: appName ? appName.trim() : undefined
    }),
    signal: AbortSignal.timeout(10000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal memperbarui port di server.');
  return data;
}

/** Request OTP login ke server lisensi */
export async function requestOTP(nomor: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/auth/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nomor }),
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengirim OTP.');
  return data;
}

/** Verifikasi OTP login ke server lisensi */
export async function verifyOTP(nomor: string, code: string): Promise<{ success: boolean; token: string; message: string }> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nomor, code }),
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal memverifikasi OTP.');
  return data;
}

/** Ambil daftar lisensi milik operator dari server lisensi */
export async function fetchMyLicenses(token: string): Promise<any[]> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/auth/my-licenses`, {
    headers: { 'Authorization': `Bearer ${token}` },
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengambil daftar lisensi.');
  return data.data;
}

/** Klaim lisensi ke operator */
export async function claimLicense(token: string, licenseKey: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/auth/claim-license`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify({ license_key: licenseKey }),
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengklaim lisensi.');
  return data;
}

/** Ambil daftar transaksi milik operator dari server lisensi */
export async function fetchMyOrders(token: string): Promise<any[]> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/auth/my-orders`, {
    headers: { 'Authorization': `Bearer ${token}` },
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengambil riwayat transaksi.');
  return data.data;
}

/** Daftarkan custom domain ke server lisensi + trigger Caddy sync */
export async function setLicenseCustomDomain(licenseKey: string, customDomain: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/tunnel/custom-domain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      license_key: licenseKey.trim(),
      custom_domain: customDomain.trim().toLowerCase()
    }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mendaftarkan custom domain ke server.');
  return data;
}

/** Hapus custom domain dari server lisensi + trigger Caddy sync */
export async function removeLicenseCustomDomain(licenseKey: string): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/tunnel/custom-domain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      license_key: licenseKey.trim(),
      custom_domain: null
    }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal menghapus custom domain dari server.');
  return data;
}

/** Update nama sekolah dan NPSN ke server lisensi */
export async function updateLicenseInfo(params: {
  license_key: string;
  school_name?: string;
  npsn?: string;
}): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/update-info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(10000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal memperbarui informasi lisensi di server pusat.');
  return data;
}

/** Kirim notifikasi WA pendaftaran tenant ke server lisensi */
export async function sendRegistrationWa(params: {
  school_name: string;
  subdomain: string;
  admin_email: string;
  admin_password: string;
  admin_phone: string;
}): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/tenant-registered-wa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(10000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal mengirimkan notifikasi WA pendaftaran ke server pusat.');
  return data;
}

export interface TenantProductLicense {
  license_key: string;
  product_id: string;
  product_name: string;
  package_title: string;
  school_name: string;
  subdomain: string;
  requested_slug: string;
  status: string;
  is_active: number | boolean;
  entitlement_status: 'ACTIVE' | 'PARKED_CLOUD' | 'SUSPENDED' | string;
  expires_at: string;
  local_port: number | null;
  app_name: string | null;
  wireguard_ip: string | null;
  is_bundled?: boolean;
  include_vpn?: number | boolean;
}

export interface QueryTenantProductsParams {
  server_license_key: string;
  tenant_slug?: string;
  npsn?: string;
  deploy_scenario?: 'onpremise' | 'saas-local' | 'saas-public' | string;
}

export interface RebindTenantParams {
  target_host_key: string;
  source_host_key?: string;
  tenant_slug: string;
  npsn?: string;
  target_scenario: 'onpremise' | 'saas-local' | 'saas-public' | string;
  source_scenario?: string;
  entitlement_keys?: string[];
}

/** Mengambil produk/lisensi yang dimiliki tenant secara terotentikasi dan terisolasi */
export async function fetchTenantProducts(params: QueryTenantProductsParams): Promise<TenantProductLicense[]> {
  try {
    const res = await fetch(`${LICENSE_SERVER_URL}/api/license/tenant/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[licenseClient] fetchTenantProducts HTTP ${res.status}:`, errText);
      return [];
    }
    const data = await res.json() as any;
    if (!data.success) return [];
    return data.data || [];
  } catch (err: any) {
    console.warn('[licenseClient] fetchTenantProducts error:', err.message);
    return [];
  }
}

/** Melakukan re-binding atau unpark/park lisensi saat migrasi server (onpremise <-> saas) */
export async function rebindTenantEntitlements(params: RebindTenantParams): Promise<any> {
  const res = await fetch(`${LICENSE_SERVER_URL}/api/license/tenant/rebind`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(15000)
  });
  const data = await res.json() as any;
  if (!data.success) throw new Error(data.message || 'Gagal merekonsiliasi lisensi tenant.');
  return data;
}

export interface ProvisionCloneTenantParams {
  server_license_key: string;
  source_slug: string;
  target_slug: string;
  target_name?: string;
  duration_days?: number;
  deploy_scenario?: string;
}

/**
 * Uji koneksi pre-flight ke Server Lisensi (Master Authority).
 * Wajib mengembalikan true; jika timeout atau offline, melempar Error jelas.
 */
export async function checkLicenseServerConnection(timeoutMs: number = 8000): Promise<boolean> {
  const url = `${LICENSE_SERVER_URL}/api/license/ping`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
      throw new Error(`Server Lisensi merespons status ${res.status}: ${res.statusText}`);
    }
    const data = await res.json() as any;
    return data?.success === true;
  } catch (err: any) {
    const reason = err?.name === 'TimeoutError' || err?.message?.includes('aborted')
      ? `Koneksi timeout setelah ${timeoutMs}ms.`
      : (err?.message || 'Server Lisensi tidak dapat dihubungi.');
    throw new Error(`Tidak dapat terhubung ke Server Lisensi (${LICENSE_SERVER_URL}): ${reason}`);
  }
}

/**
 * Mendaftarkan & menerbitkan lisensi baru untuk tenant hasil kloning di Server Lisensi (Master Authority).
 * Memastikan Caddy On-Demand TLS langsung menyetujui SSL subdomain baru dan produk lisensi aktif.
 */
export async function provisionCloneTenantOnLicenseServer(
  params: ProvisionCloneTenantParams
): Promise<{ success: boolean; message: string; caddy_synced?: boolean; data?: TenantProductLicense[] }> {
  const url = `${LICENSE_SERVER_URL}/api/license/tenant/provision-clone`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(15000)
    });
    const data = await res.json() as any;
    if (!data.success) throw new Error(data.message || 'Gagal menerbitkan lisensi tenant kloning.');
    return data;
  } catch (err: any) {
    console.error('[LicenseClient] provisionCloneTenant error:', err?.message || err);
    throw err;
  }
}

export interface SyncTenantMetadataParams {
  server_license_key: string;
  deploy_scenario?: string;
  old_name?: string | null;
  new_name?: string | null;
  old_subdomain?: string | null;
  new_subdomain?: string | null;
  old_custom_domain?: string | null;
  custom_domain?: string | null;
  status?: string | null;
  npsn?: string | null;
}

export interface SyncTenantMetadataResult {
  synced: boolean;
  conflict: boolean;
  caddy_synced: boolean;
  updated_licenses?: number;
  updated_subscriptions?: number;
  message?: string;
}

/** Sinkronkan perubahan metadata tenant (nama, subdomain, custom_domain, status) ke Server Lisensi & Caddy */
export async function syncTenantMetadataToLicenseServer(
  params: SyncTenantMetadataParams
): Promise<SyncTenantMetadataResult> {
  try {
    const res = await fetch(`${LICENSE_SERVER_URL}/api/license/tenant/sync-metadata`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(10000)
    });
    const data = (await res.json().catch(() => ({}))) as any;

    if (res.status === 409) {
      return {
        synced: false,
        conflict: true,
        caddy_synced: false,
        message: data.message || 'Subdomain atau custom domain sudah digunakan di Server Lisensi.'
      };
    }

    if (!res.ok || !data.success) {
      console.warn(`[licenseClient] syncTenantMetadata HTTP ${res.status}:`, data.message);
      return {
        synced: false,
        conflict: false,
        caddy_synced: false,
        message: data.message || `HTTP ${res.status}`
      };
    }

    return {
      synced: true,
      conflict: false,
      caddy_synced: Boolean(data.data?.caddy_synced),
      updated_licenses: data.data?.updated_licenses ?? 0,
      updated_subscriptions: data.data?.updated_subscriptions ?? 0,
      message: data.message
    };
  } catch (err: any) {
    console.warn('[licenseClient] syncTenantMetadata offline/error:', err.message);
    return {
      synced: false,
      conflict: false,
      caddy_synced: false,
      message: err.message
    };
  }
}

/**
 * Cabut lisensi & routing domain tenant di Server Lisensi + trigger Caddy sync saat tenant dihapus.
 */
export async function revokeTenantOnLicenseServer(
  targetSlug: string
): Promise<{ success: boolean; revoked_count?: number; caddy_synced?: boolean; message?: string }> {
  const serverKey = (process.env.LICENSE_KEY || '').trim();
  const cleanSlug = String(targetSlug || '').trim().toLowerCase();
  if (!serverKey || !cleanSlug) {
    return { success: false, message: 'LICENSE_KEY atau target_slug kosong.' };
  }

  try {
    const res = await fetch(`${LICENSE_SERVER_URL}/api/license/tenant/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        server_license_key: serverKey,
        target_slug: cleanSlug
      }),
      signal: AbortSignal.timeout(10000)
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !data.success) {
      console.warn(`[licenseClient] revokeTenant HTTP ${res.status}:`, data.message);
      return { success: false, caddy_synced: false, message: data.message || `HTTP ${res.status}` };
    }
    return {
      success: true,
      revoked_count: data.revoked_count ?? 0,
      caddy_synced: Boolean(data.caddy_synced),
      message: data.message
    };
  } catch (err: any) {
    console.warn('[licenseClient] revokeTenant offline/error:', err.message);
    return { success: false, caddy_synced: false, message: err.message };
  }
}

// =========================================================================
// SKKNI CLOUD CATALOG CLIENT (Single Source of Truth dari Server Lisensi)
// =========================================================================

export interface CloudSkkniUnit {
  id: string;
  kodeUnit: string;
  judulUnitId: string;
  judulUnitEn?: string | null;
  urutan: number;
  kategori?: string | null;
}

export interface CloudSkkniKatalog {
  id: string;
  rumpun: string;
  kodeSkema: string;
  namaSkema: string;
  namaSkemaEn?: string | null;
  levelKkni: number;
  deskripsi?: string | null;
  defaultJudulId?: string | null;
  defaultJudulEn?: string | null;
  units: CloudSkkniUnit[];
}

/** Mengambil daftar master katalog SKKNI dari Server Lisensi */
export async function fetchCloudSkkniKatalog(params?: { search?: string; rumpun?: string }): Promise<CloudSkkniKatalog[]> {
  try {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.rumpun && params.rumpun !== 'ALL') query.append('rumpun', params.rumpun);

    const res = await fetch(`${LICENSE_SERVER_URL}/api/skkni/katalog?${query.toString()}`, {
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.warn(`[licenseClient] fetchCloudSkkniKatalog HTTP ${res.status}`);
      return [];
    }

    const data = (await res.json()) as any;
    if (!data.success) return [];
    return data.data || [];
  } catch (err: any) {
    console.warn('[licenseClient] fetchCloudSkkniKatalog offline/error:', err.message);
    return [];
  }
}

/** Mengambil daftar rumpun kategori kejuruan yang tersedia di Server Lisensi */
export async function fetchCloudSkkniRumpun(): Promise<string[]> {
  try {
    const res = await fetch(`${LICENSE_SERVER_URL}/api/skkni/rumpun`, {
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) return [];
    const data = (await res.json()) as any;
    if (!data.success) return [];
    return data.data || [];
  } catch (err: any) {
    console.warn('[licenseClient] fetchCloudSkkniRumpun offline/error:', err.message);
    return [];
  }
}

export interface CloudPtnProdiItem {
  id?: string;
  nama: string;
  jenjang?: string;
  akreditasi?: string | null;
  dayaTampung?: number | null;
}

export interface CloudPtnKatalogItem {
  id?: string;
  nama: string;
  singkatan?: string | null;
  jenis?: string;
  kota?: string | null;
  provinsi?: string | null;
  akreditasi?: string | null;
  catatan?: string | null;
  prodi?: CloudPtnProdiItem[];
}

/** Mengambil master katalog Perguruan Tinggi (PTN/Politeknik/PTKIN/Kedinasan/PTS) & Prodi dari Server Lisensi */
export async function fetchCloudPtnKatalog(params?: {
  search?: string;
  jenis?: string;
}): Promise<CloudPtnKatalogItem[]> {
  try {
    const query = new URLSearchParams({ include_prodi: 'true' });
    if (params?.search) query.append('search', params.search);
    if (params?.jenis && params.jenis !== 'ALL') query.append('jenis', params.jenis);

    const res = await fetch(`${LICENSE_SERVER_URL}/api/catalog/ptn?${query.toString()}`, {
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      console.warn(`[licenseClient] fetchCloudPtnKatalog HTTP ${res.status}`);
      return [];
    }

    const data = (await res.json()) as any;
    if (!data?.success) return [];
    return Array.isArray(data.data) ? data.data : [];
  } catch (err: any) {
    console.warn('[licenseClient] fetchCloudPtnKatalog offline/error:', err?.message);
    return [];
  }
}

export interface CloudSarprasCatalogVariant {
  id: string;
  catalog_id: string;
  brand: string;
  seri: string;
  spesifikasi?: string | null;
  image_url?: string | null;
  harga_estimasi?: number | null;
  is_active: boolean;
}

export interface CloudSarprasCatalogItem {
  id: string;
  nama: string;
  brand?: string | null;
  jurusan_scope?: string | null;
  category_name: string;
  is_loanable: boolean;
  deskripsi?: string | null;
  image_url?: string | null;
  harga_estimasi?: number | null;
  variants?: CloudSarprasCatalogVariant[];
  source?: string;
}

/** Mengambil master katalog aset Sarpras terpusat dari Server Lisensi (offline-safe timeout 4 detik) */
export async function fetchCloudSarprasCatalog(params?: {
  search?: string;
  category?: string;
  jurusan?: string;
}): Promise<CloudSarprasCatalogItem[]> {
  try {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.category && params.category !== 'ALL') query.append('category', params.category);
    if (params?.jurusan && params.jurusan !== 'ALL') query.append('jurusan', params.jurusan);

    const qs = query.toString();
    const url = `${LICENSE_SERVER_URL}/api/catalog/sarpras${qs ? `?${qs}` : ''}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) {
      console.warn(`[licenseClient] fetchCloudSarprasCatalog HTTP ${res.status}`);
      return [];
    }

    const data = (await res.json()) as any;
    if (!data?.success) return [];
    return Array.isArray(data.data) ? data.data : [];
  } catch (err: any) {
    console.warn('[licenseClient] fetchCloudSarprasCatalog offline/error:', err?.message);
    return [];
  }
}


