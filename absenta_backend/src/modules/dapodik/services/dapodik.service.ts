import os from 'os';
import path from 'path';
import fs from 'fs';
import axios from 'axios';
import { prisma } from '@/utils/prisma';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { storageService } from '@/infra/storage/storage.service';
import { createSiswaCommand } from '@/modules/academic/siswa/services/commands/create-siswa.command';
import {
  evaluateSiswaBiodataCompleteness,
  type BiodataCompletenessResult,
} from '@/modules/academic/siswa/services/siswa-biodata-completeness.helper';

export interface ServerNetworkInfo {
  primaryIp: string;
  allIps: { address: string; family: string; interface: string; isInternal: boolean }[];
  port: number;
}

export interface DapodikConfigDto {
  dapodik_host: string;
  npsn: string;
  api_token: string;
  is_active?: boolean;
}

export interface StudentDiffItem {
  field: string;
  label: string;
  dapodikValue: any;
  absentaValue: any;
}

export interface CompareOptions {
  checkNama?: boolean;
  checkNis?: boolean;
  checkNisn?: boolean;
  checkNik?: boolean;
  checkKelas?: boolean;
  checkJenisKelamin?: boolean;
  checkTanggalLahir?: boolean;
  checkTempatLahir?: boolean;
  // 6 Butir Biodata Wajib Tambahan (SSOT Sampul Rapor & Buku Induk / Analitik Wali Kelas)
  checkNoHp?: boolean;
  checkAlamat?: boolean;
  checkTinggiBadan?: boolean;
  checkBeratBadan?: boolean;
  checkNamaAyah?: boolean;
  checkNamaIbu?: boolean;
  ignoreClassWhitespace?: boolean;
  onlyActiveStudents?: boolean;
  /** Hanya bandingkan siswa yang terdaftar di SiswaAkademik pada periode aktif (mencegah sisa backfill/periode lama ikut terhitung) */
  onlyActivePeriodRegistered?: boolean;
}

export interface StudentAcademicRegistrationMeta {
  isRegisteredInActivePeriod: boolean;
  activePeriodLabel: string | null;
  lastRegisteredKelas: string | null;
  lastRegisteredPeriod: string | null;
}

export interface StudentArchiveMatch {
  id: string;
  nama_siswa: string;
  status: string;
  nis?: string | null;
  nisn?: string | null;
  tanggal_keluar?: string | null;
  alasan_keluar?: string | null;
  last_kelas?: string | null;
  match_kind: 'MUTASI_NONAKTIF' | 'MASTER_UNREGISTERED';
}

export interface StudentWaliKelasInfo {
  nama: string;
  no_hp?: string | null;
  kelas_nama?: string | null;
}

export type StudentReconciliationStatus = 'MATCH' | 'MISMATCH' | 'DAPODIK_ONLY' | 'ABSENTA_ONLY';

export interface ReconciledStudent {
  id: string; // Absenta ID or Dapodik peserta_didik_id
  nisn: string;
  nik: string | null;
  nis: string | null;
  nama: string;
  jenis_kelamin: string;
  tempat_lahir?: string | null;
  tanggal_lahir?: string | null;
  rombel?: string | null;
  status: StudentReconciliationStatus;
  diffs: StudentDiffItem[];
  /** Hasil evaluasi SSOT 10 butir wajib Sampul Rapor & Buku Induk pada record siswa Absenta */
  biodataCompleteness?: BiodataCompletenessResult;
  /** Status pendaftaran SiswaAkademik pada periode aktif vs riwayat lama (anti salah kamar periode) */
  academicRegistration?: StudentAcademicRegistrationMeta;
  /** Cross-check arsip Absenta (PINDAH/KELUAR/LULUS/CALON/belum terdaftar periode aktif) khusus baris DAPODIK_ONLY */
  absentaArchiveMatch?: StudentArchiveMatch | null;
  /** Informasi Wali Kelas rombel aktif/ekuivalen (untuk koordinasi cepat operator Dapodik) */
  waliKelas?: StudentWaliKelasInfo | null;
  dapodikRaw?: any;
  absentaRaw?: any;
}

export interface StagingStorageMeta {
  exists: boolean;
  savedAt: string | null;
  totalStudents: number;
  npsn: string | null;
  host: string | null;
  fileSizeBytes: number;
  storageDriver?: 's3' | 'local';
  storageKey?: string;
}

export interface ReconciliationReport {
  summary: {
    totalDapodik: number;
    totalAbsenta: number;
    matchCount: number;
    mismatchCount: number;
    dapodikOnlyCount: number;
    absentaOnlyCount: number;
  };
  academicContext?: {
    tahunPelajaran?: { id: string; tahun: string } | null;
    semester?: { id: string; nama_semester: string } | null;
  };
  lastCheckAt: string;
  cacheInfo: {
    isFromCache: boolean;
    cachedAt: string;
    totalCached: number;
    sourceMode: 'LIVE' | 'STAGING';
    fallbackReason?: string;
  };
  stagingMeta?: StagingStorageMeta;
  students: ReconciledStudent[];
}

export class DapodikService {
  /**
   * In-Memory Cache Snapshot Data Dapodik per Tenant.
   * Melindungi Web Service lokal Dapodik dari request berulang yang tidak perlu.
   */
  private static studentCache = new Map<
    string,
    {
      fetchedAt: Date;
      rows: any[];
      npsn: string;
      host: string;
    }
  >();

  /**
   * Key Object Storage (S3/MinIO atau Local Disk sesuai STORAGE_DRIVER) untuk Staging Dapodik per Tenant.
   */
  private static getStagingStorageKey(tenantId: string): string {
    const safeTenant = tenantId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return `storage/dapodik/staging_${safeTenant}.json`;
  }

  private static getLegacyLocalStagingPath(key: string): string {
    return path.resolve(process.cwd(), key);
  }

  /**
   * Standar Normalisasi Kesetaraan Rombel Dapodik vs Platform Absenta (Rombel Halal / Equivalent)
   * Mengatasi perbedaan nomenklatur resmi antara Dapodik dan Platform Absenta:
   * - KULINER = KUL (KULINER 1/2 -> KUL 1/2)
   * - TP 1..3 = TM 1..3 (Teknik Pemesinan di Dapodik setara Teknik Mesin di Absenta)
   * - TKJ 1..3 = TJKT 1..3 (Teknik Komputer Jaringan setara TJKT Kurikulum Merdeka)
   */
  static normalizeClassEquivalent(className?: string | null): string {
    if (!className) return '';

    let s = String(className).toUpperCase().trim();

    // 1. Hilangkan prefix "KELAS " atau "TINGKAT " jika ada
    s = s.replace(/^(?:KELAS|TINGKAT)\s+/i, '');

    // 2. Normalisasi angka tingkat ke romawi di awal: 10 -> X, 11 -> XI, 12 -> XII
    s = s.replace(/^10\b|^10(?=[A-Z\s\-_])/, 'X');
    s = s.replace(/^11\b|^11(?=[A-Z\s\-_])/, 'XI');
    s = s.replace(/^12\b|^12(?=[A-Z\s\-_])/, 'XII');

    // 3. Bersihkan tanda hubung / titik / spasi ganda
    s = s.replace(/[\-_.]+/g, ' ').replace(/\s+/g, ' ').trim();

    // 4. Substitusi Alias Jurusan / Rombel Resmi:
    // KULINER -> KUL (e.g. KULINER, KULINER 1, KULINER1, KULINER 2, KULINER2)
    s = s.replace(/\bKULINER\b/g, 'KUL');
    s = s.replace(/KULINER(\d+)/g, 'KUL $1');

    // TKJ -> TJKT (e.g. TKJ 1, TKJ1, TKJ 2, TKJ2, TKJ 3, TKJ3)
    s = s.replace(/\bTKJ\b/g, 'TJKT');
    s = s.replace(/TKJ(\d+)/g, 'TJKT $1');

    // TP -> TM (Teknik Pemesinan -> Teknik Mesin: e.g. TP 1, TP1, TP 2, TP2, TP 3, TP3)
    s = s.replace(/\bTP\b/g, 'TM');
    s = s.replace(/TP(\d+)/g, 'TM $1');

    // 5. Normalisasi spasi dan digit (misal: "XTM1" -> "X TM 1")
    s = s.replace(/([A-Z])(\d+)/g, '$1 $2');
    s = s.replace(/\s+/g, ' ').trim();

    return s;
  }

  static isClassEquivalent(classA?: string | null, classB?: string | null): boolean {
    if (!classA && !classB) return true;
    if (!classA || !classB) return false;

    const rawA = String(classA).trim().toUpperCase();
    const rawB = String(classB).trim().toUpperCase();

    // 1. Exact match langsung (dengan atau tanpa spasi)
    if (rawA === rawB) return true;
    if (rawA.replace(/\s+/g, '') === rawB.replace(/\s+/g, '')) return true;

    // 2. Bandingkan setelah substitusi alias halal (KULINER=KUL, TP=TM, TKJ=TJKT)
    const normA = DapodikService.normalizeClassEquivalent(rawA);
    const normB = DapodikService.normalizeClassEquivalent(rawB);

    if (normA === normB) return true;
    if (normA.replace(/\s+/g, '') === normB.replace(/\s+/g, '')) return true;

    // 3. Ekstrak tingkat (X, XI, XII, XIII) untuk mencegah pencocokan beda jenjang (misal X PHT 1 vs XII PHT 1)
    const gradeMatchA = normA.match(/^(XIII|XII|XI|X)\b/);
    const gradeMatchB = normB.match(/^(XIII|XII|XI|X)\b/);
    const gradeA = gradeMatchA ? gradeMatchA[1] : null;
    const gradeB = gradeMatchB ? gradeMatchB[1] : null;

    // Jika KEDUA belah pihak memiliki tingkat dan tingkatnya BERBEDA -> Pasti BUKAN kelas yang sama!
    if (gradeA && gradeB && gradeA !== gradeB) {
      return false;
    }

    // 4. Toleransi fleksibel jika SALAH SATU pihak tidak mencantumkan tingkat "X/XI/XII" di awal
    // Misal salah satu pihak hanya menulis "KULINER 1" vs "X KUL 1"
    if (!gradeA || !gradeB) {
      const stripGradeA = normA.replace(/^(?:XIII|XII|XI|X)\s*/, '').replace(/\s+/g, '');
      const stripGradeB = normB.replace(/^(?:XIII|XII|XI|X)\s*/, '').replace(/\s+/g, '');
      if (stripGradeA && stripGradeB && stripGradeA === stripGradeB) {
        return true;
      }
    }

    return false;
  }

  /**
   * Migrasi otomatis satu kali jika snapshot lama masih berada di disk lokal VPS saat driver aktif adalah S3.
   */
  private static async promoteLegacyLocalStagingIfNeeded(key: string): Promise<void> {
    if (storageService.getDriverName() !== 's3') return;
    const legacyPath = DapodikService.getLegacyLocalStagingPath(key);
    if (!fs.existsSync(legacyPath)) return;

    try {
      const legacyBuffer = await fs.promises.readFile(legacyPath);
      const parsed = JSON.parse(legacyBuffer.toString('utf8'));
      const existingS3Keys = await storageService.listObjects(key);
      let s3Confirmed = existingS3Keys.includes(key);

      if (!s3Confirmed && Array.isArray(parsed?.rows) && parsed.rows.length > 0) {
        await storageService.uploadBuffer(key, legacyBuffer, {
          contentType: 'application/json',
        });
        s3Confirmed = true;
      }

      if (s3Confirmed || (Array.isArray(parsed?.rows) && parsed.rows.length === 0)) {
        await fs.promises.unlink(legacyPath).catch(() => {});
      }
    } catch (err: any) {
      console.warn('[DapodikService] Gagal memigrasikan snapshot staging lokal ke S3:', err?.message || err);
    }
  }

  private static async readStagingPayload(
    tenantId: string
  ): Promise<{ parsed: any; fileSizeBytes: number; key: string } | null> {
    const key = DapodikService.getStagingStorageKey(tenantId);
    await DapodikService.promoteLegacyLocalStagingIfNeeded(key);

    try {
      const buffer = await storageService.readFileBuffer(key);
      const parsed = JSON.parse(buffer.toString('utf8'));
      return { parsed, fileSizeBytes: buffer.length, key };
    } catch {
      return null;
    }
  }

  /**
   * Membaca Metadata Snapshot Staging yang tersimpan di platform (S3/Object Storage atau Local)
   */
  static async getStagingMeta(tenantId: string): Promise<StagingStorageMeta> {
    const key = DapodikService.getStagingStorageKey(tenantId);
    const driver = storageService.getDriverName();
    const loaded = await DapodikService.readStagingPayload(tenantId);

    if (!loaded) {
      return {
        exists: false,
        savedAt: null,
        totalStudents: 0,
        npsn: null,
        host: null,
        fileSizeBytes: 0,
        storageDriver: driver,
        storageKey: key,
      };
    }

    const { parsed, fileSizeBytes } = loaded;
    return {
      exists: true,
      savedAt: parsed.savedAt || null,
      totalStudents: Array.isArray(parsed.rows) ? parsed.rows.length : 0,
      npsn: parsed.npsn || null,
      host: parsed.host || null,
      fileSizeBytes,
      storageDriver: driver,
      storageKey: key,
    };
  }

  /**
   * Menyimpan Snapshot Siswa Dapodik ke Persistent Staging Storage (mengikuti StorageService: S3 / Local)
   */
  static async saveStagingSnapshot(
    tenantId: string,
    rows: any[],
    npsn?: string,
    host?: string
  ): Promise<StagingStorageMeta> {
    const key = DapodikService.getStagingStorageKey(tenantId);
    const savedAt = new Date().toISOString();
    const payload = {
      tenantId,
      npsn: npsn || null,
      host: host || null,
      savedAt,
      totalStudents: rows.length,
      rows,
    };
    const buffer = Buffer.from(JSON.stringify(payload), 'utf8');
    const uploaded = await storageService.uploadBuffer(key, buffer, {
      contentType: 'application/json',
    });

    return {
      exists: true,
      savedAt,
      totalStudents: rows.length,
      npsn: npsn || null,
      host: host || null,
      fileSizeBytes: uploaded.sizeBytes,
      storageDriver: storageService.getDriverName(),
      storageKey: uploaded.key,
    };
  }

  /**
   * Mengambil Snapshot Siswa Dapodik dari Persistent Staging Storage (mengikuti StorageService: S3 / Local)
   */
  static async loadStagingSnapshot(
    tenantId: string
  ): Promise<{ rows: any[]; savedAt: Date; npsn?: string; host?: string } | null> {
    const loaded = await DapodikService.readStagingPayload(tenantId);
    if (!loaded || !Array.isArray(loaded.parsed?.rows)) {
      return null;
    }

    const { parsed } = loaded;
    return {
      rows: parsed.rows,
      savedAt: parsed.savedAt ? new Date(parsed.savedAt) : new Date(),
      npsn: parsed.npsn,
      host: parsed.host,
    };
  }

  /**
   * Mengosongkan cache in-memory snapshot Dapodik jika dibutuhkan
   */
  static clearCache(tenantId?: string) {
    if (tenantId) {
      DapodikService.studentCache.delete(tenantId);
    } else {
      DapodikService.studentCache.clear();
    }
  }

  /**
   * Menghancurkan metadata dan snapshot staging Dapodik (baik di persistent storage S3/MinIO/Lokal maupun in-memory cache).
   * Digunakan untuk memastikan staging bersih total sebelum penarikan baru.
   */
  static async clearStagingSnapshot(tenantId: string): Promise<boolean> {
    const key = DapodikService.getStagingStorageKey(tenantId);
    // 1. Bersihkan in-memory cache
    DapodikService.clearCache(tenantId);

    // 2. Hapus file persistent snapshot dari storage (S3/MinIO/Lokal)
    try {
      await storageService.delete(key);
    } catch (err: any) {
      console.warn(`[DapodikService] Gagal menghapus storage key ${key}:`, err?.message || err);
    }

    // 3. Hapus legacy local file jika ada
    const legacyPath = DapodikService.getLegacyLocalStagingPath(key);
    if (fs.existsSync(legacyPath)) {
      await fs.promises.unlink(legacyPath).catch(() => {});
    }

    return true;
  }

  /**
   * Mendeteksi alamat IP Server Absenta dari network interface OS host.
   * Digunakan untuk ditampilkan di UI agar operator bisa menyalin dan mendaftarkannya di Dapodik.
   */
  getServerNetworkInfo(): ServerNetworkInfo {
    const interfaces = os.networkInterfaces();
    const allIps: { address: string; family: string; interface: string; isInternal: boolean }[] = [];
    let detectedPrimary = '';

    for (const [name, netList] of Object.entries(interfaces)) {
      if (!netList) continue;
      for (const net of netList) {
        if (net.family === 'IPv4') {
          allIps.push({
            address: net.address,
            family: net.family,
            interface: name,
            isInternal: net.internal,
          });

          // Prioritaskan IP privat LAN (10.x.x.x, 192.168.x.x, 172.16-31.x.x) yang non-internal
          if (!net.internal && !detectedPrimary) {
            if (
              net.address.startsWith('10.') ||
              net.address.startsWith('192.168.') ||
              /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(net.address)
            ) {
              detectedPrimary = net.address;
            }
          }
        }
      }
    }

    // Jika environment variable di-set manual (e.g., di docker/reverse proxy), gunakan itu
    const envIp = process.env.SERVER_IP || process.env.ABSENTA_SERVER_IP || process.env.HOST_IP;
    const finalPrimaryIp = envIp || detectedPrimary || (allIps.find((i) => !i.isInternal)?.address) || '10.10.10.116';

    const serverPort = parseInt(process.env.PORT || '3000', 10);

    return {
      primaryIp: finalPrimaryIp,
      allIps,
      port: serverPort,
    };
  }

  /**
   * Mengambil konfigurasi integrasi Dapodik untuk tenant tertentu.
   */
  async getConfig(tenantId: string) {
    let config = await prisma.dapodikConfig.findUnique({
      where: { tenant_id: tenantId },
    });

    // Jika belum ada record config, periksa profil sekolah tenant untuk mengambil default NPSN
    let defaultNpsn = '';
    const sekolah = await prisma.sekolah.findFirst({
      where: { tenant_id: tenantId },
      select: { npsn: true, nama: true },
    });

    if (sekolah?.npsn) {
      defaultNpsn = sekolah.npsn;
    }

    if (!config) {
      return {
        dapodik_host: 'http://localhost:5774',
        npsn: defaultNpsn,
        api_token: '',
        is_active: true,
        last_sync_at: null,
        last_status: null,
        school_name: sekolah?.nama || null,
        is_configured: false,
      };
    }

    return {
      ...config,
      school_name: sekolah?.nama || null,
      is_configured: Boolean(config.api_token && config.npsn),
    };
  }

  /**
   * Menyimpan / memperbarui konfigurasi Dapodik untuk tenant tertentu.
   */
  async saveConfig(tenantId: string, payload: DapodikConfigDto) {
    const cleanHost = (payload.dapodik_host || 'http://localhost:5774').trim().replace(/\/+$/, '');
    const cleanNpsn = (payload.npsn || '').trim();
    const cleanToken = (payload.api_token || '').trim();

    return await prisma.dapodikConfig.upsert({
      where: { tenant_id: tenantId },
      create: {
        tenant_id: tenantId,
        dapodik_host: cleanHost,
        npsn: cleanNpsn,
        api_token: cleanToken,
        is_active: payload.is_active ?? true,
      },
      update: {
        dapodik_host: cleanHost,
        npsn: cleanNpsn,
        api_token: cleanToken,
        is_active: payload.is_active ?? true,
      },
    });
  }

  /**
   * Melakukan test koneksi (Handshake) ke Web Service Dapodik lokal (port 5774).
   * Memanggil /WebService/getSekolah?npsn=...
   */
  /**
   * Mem-parsing respons Web Service Dapodik secara defensif.
   * Menangani kasus khas PHP/Symfony Dapodik yang sering mengembalikan HTTP 200
   * dengan body string berisi header HTTP mentah (misal: "HTTP/1.0 403 Forbidden\r\n...\r\n\r\n{...}")
   * atau JSON berkonten text/html, serta menolak payload error ({ success: false }).
   */
  private parseDapodikPayload(rawData: unknown, httpStatus?: number): any {
    let embeddedStatus: number | undefined;
    let parsed: any = rawData;

    if (typeof rawData === 'string') {
      let cleaned = rawData.replace(/^\uFEFF/, '').trim();

      // Tangani header HTTP mentah yang ikut tercetak di dalam body oleh Web Service Dapodik
      const httpHeaderMatch = cleaned.match(/^HTTP\/\d\.\d\s+(\d{3})\b/i);
      if (httpHeaderMatch) {
        embeddedStatus = parseInt(httpHeaderMatch[1], 10);
        const separatorIdx = cleaned.search(/\r?\n\r?\n/);
        if (separatorIdx !== -1) {
          cleaned = cleaned.slice(separatorIdx).trim();
        } else {
          const jsonStartIdx = cleaned.search(/[\{\[]/);
          if (jsonStartIdx !== -1) {
            cleaned = cleaned.slice(jsonStartIdx).trim();
          }
        }
      }

      if (!cleaned) {
        const err: any = new Error(
          `Web Service Dapodik mengembalikan respons kosong${embeddedStatus ? ` (HTTP ${embeddedStatus})` : ''}.`
        );
        err.httpCode = embeddedStatus || httpStatus;
        throw err;
      }

      try {
        parsed = JSON.parse(cleaned);
      } catch {
        const preview = cleaned.slice(0, 180).replace(/\s+/g, ' ');
        const err: any = new Error(
          `Respons Web Service Dapodik bukan JSON yang valid${embeddedStatus ? ` (HTTP ${embeddedStatus})` : ''}: ${preview}`
        );
        err.httpCode = embeddedStatus || httpStatus;
        throw err;
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      const err: any = new Error('Format respons Web Service Dapodik tidak dikenali.');
      err.httpCode = embeddedStatus || httpStatus;
      throw err;
    }

    const effectiveCode =
      (typeof parsed.http_code === 'number' ? parsed.http_code : undefined) ||
      embeddedStatus ||
      (httpStatus && httpStatus >= 400 ? httpStatus : undefined);

    if (parsed.success === false || (effectiveCode !== undefined && effectiveCode >= 400)) {
      const dapodikMsg = parsed.message || parsed.status_code || 'Permintaan ditolak oleh Web Service Dapodik.';
      const serverIp = this.getServerNetworkInfo().primaryIp;
      const err: any = new Error(
        effectiveCode === 401 || effectiveCode === 403
          ? `Autentikasi/Akses ditolak Dapodik (HTTP ${effectiveCode}): ${dapodikMsg}. Pastikan IP Server (${serverIp}) sudah terdaftar pada whitelist Web Service Dapodik dan Token valid.`
          : `Web Service Dapodik mengembalikan error${effectiveCode ? ` (HTTP ${effectiveCode})` : ''}: ${dapodikMsg}`
      );
      err.httpCode = effectiveCode;
      err.dapodikDetails = parsed;
      throw err;
    }

    return parsed;
  }

  async testConnection(tenantId: string, customConfig?: DapodikConfigDto) {
    let host = customConfig?.dapodik_host;
    let npsn = customConfig?.npsn;
    let token = customConfig?.api_token;

    if (!host || !npsn || !token) {
      const savedConfig = await prisma.dapodikConfig.findUnique({
        where: { tenant_id: tenantId },
      });
      if (!savedConfig) {
        throw new Error('Konfigurasi Dapodik belum disimpan. Harap masukkan Host, NPSN, dan Token.');
      }
      host = host || savedConfig.dapodik_host;
      npsn = npsn || savedConfig.npsn;
      token = token || savedConfig.api_token;
    }

    const cleanHost = host.trim().replace(/\/+$/, '');
    const cleanNpsn = npsn.trim();
    const cleanToken = token.trim();

    const targetUrl = `${cleanHost}/WebService/getSekolah?npsn=${cleanNpsn}`;

    try {
      const response = await axios.get(targetUrl, {
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          Accept: 'application/json',
        },
        timeout: 8000, // 8 detik
      });

      const resData = this.parseDapodikPayload(response.data, response.status);
      let schoolPayload = resData;
      if (resData && Array.isArray(resData.rows) && resData.rows.length > 0) {
        schoolPayload = resData.rows[0];
      } else if (resData && typeof resData === 'object' && resData.sekolah_id) {
        schoolPayload = resData;
      }

      // Update status di database HANYA setelah payload Dapodik tervalidasi sukses
      await prisma.dapodikConfig.updateMany({
        where: { tenant_id: tenantId },
        data: {
          last_sync_at: new Date(),
          last_status: 'SUCCESS',
        },
      });

      return {
        success: true,
        message: 'Koneksi ke Web Service Dapodik Berhasil!',
        targetUrl,
        schoolInfo: {
          nama: schoolPayload?.nama || schoolPayload?.nama_sekolah || 'Sekolah Dapodik',
          npsn: schoolPayload?.npsn || cleanNpsn,
          bentuk_pendidikan: schoolPayload?.bentuk_pendidikan_id_str || schoolPayload?.bentuk_pendidikan || '-',
          alamat: schoolPayload?.alamat_jalan || '-',
          desa_kelurahan: schoolPayload?.desa_kelurahan || '-',
          kecamatan: schoolPayload?.kecamatan || '-',
          status_sekolah: schoolPayload?.status_sekolah_str || schoolPayload?.status_sekolah || '-',
        },
      };
    } catch (err: any) {
      // Catat status gagal
      await prisma.dapodikConfig.updateMany({
        where: { tenant_id: tenantId },
        data: {
          last_status: err.code === 'ECONNABORTED' ? 'TIMEOUT' : 'FAILED',
        },
      });

      const serverIp = this.getServerNetworkInfo().primaryIp;
      const statusCode = err.httpCode || err.response?.status;
      let errorMsg = 'Gagal terhubung ke Web Service Dapodik.';
      if (err.code === 'ECONNREFUSED') {
        errorMsg = `Koneksi ditolak di ${cleanHost}. Pastikan aplikasi Dapodik di komputer operator aktif dan Web Service di port 5774 running.`;
      } else if (err.code === 'ETIMEDOUT' || err.code === 'ECONNABORTED') {
        errorMsg = `Koneksi timeout ke ${cleanHost}. Pastikan komputer server Absenta (${serverIp}) dapat menjangkau IP komputer Dapodik dalam jaringan LAN yang sama.`;
      } else if (err.dapodikDetails) {
        errorMsg = err.message;
      } else if (statusCode === 401 || statusCode === 403) {
        errorMsg = `Autentikasi ditolak (Status ${statusCode}). Periksa kembali apakah Token valid dan IP Server (${serverIp}) sudah terdaftar di whitelist Dapodik.`;
      } else if (err.message) {
        errorMsg = err.message;
      }

      return {
        success: false,
        message: errorMsg,
        targetUrl,
        details: err.dapodikDetails || err.response?.data || null,
      };
    }
  }

  /**
   * Menarik data peserta didik langsung dari Web Service Dapodik port 5774,
   * memvalidasi payload, serta menyimpannya ke in-memory cache dan Staging Storage.
   */
  private async fetchLiveDapodikRows(
    tenantId: string,
    cleanHost: string,
    cleanNpsn: string,
    cleanToken: string
  ): Promise<{ rows: any[]; fetchedAt: Date }> {
    try {
      const studentUrl = `${cleanHost}/WebService/getPesertaDidik?npsn=${cleanNpsn}`;
      const response = await axios.get(studentUrl, {
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          Accept: 'application/json',
        },
        timeout: 20000,
      });

      const parsedPayload = this.parseDapodikPayload(response.data, response.status);
      let rows: any[];

      if (parsedPayload && Array.isArray(parsedPayload.rows)) {
        rows = parsedPayload.rows;
      } else if (Array.isArray(parsedPayload)) {
        rows = parsedPayload;
      } else if (parsedPayload && Array.isArray(parsedPayload.data)) {
        rows = parsedPayload.data;
      } else {
        throw new Error(
          'Web Service Dapodik tidak mengembalikan daftar peserta didik (array rows/data tidak ditemukan).'
        );
      }

      const fetchedAt = new Date();

      // Simpan cache & Staging HANYA jika data siswa valid (> 0), agar snapshot Staging tidak tertimpa data kosong!
      if (rows.length > 0) {
        DapodikService.studentCache.set(tenantId, {
          fetchedAt,
          rows,
          npsn: cleanNpsn,
          host: cleanHost,
        });
        await DapodikService.saveStagingSnapshot(tenantId, rows, cleanNpsn, cleanHost);
      }

      await prisma.dapodikConfig.updateMany({
        where: { tenant_id: tenantId },
        data: {
          last_sync_at: fetchedAt,
          last_status: 'SUCCESS',
        },
      });

      return { rows, fetchedAt };
    } catch (err: any) {
      await prisma.dapodikConfig.updateMany({
        where: { tenant_id: tenantId },
        data: {
          last_status: err.code === 'ECONNABORTED' ? 'TIMEOUT' : 'FAILED',
        },
      });
      throw err;
    }
  }

  /**
   * Menjalankan Diff Engine: Komparasi Siswa Dapodik vs Siswa Absenta.
   * Mendukung mode:
   * - 'STAGING' (Default): Mengambil dari penyimpanan lokal platform dulu; jika lokal kosong, otomatis tarik Live dari port 5774
   * - 'LIVE': Mengambil fresh dari server Dapodik port 5774 (fallback ke staging/memory jika gagal saat non-refresh)
   */
  async compareStudents(
    tenantId: string,
    options?: CompareOptions,
    forceRefresh = false,
    sourceMode: 'LIVE' | 'STAGING' = 'STAGING'
  ): Promise<ReconciliationReport> {
    const opt: Required<CompareOptions> = {
      checkNama: options?.checkNama ?? true,
      checkNis: options?.checkNis ?? true,
      checkNisn: options?.checkNisn ?? true,
      checkNik: options?.checkNik ?? true,
      checkKelas: options?.checkKelas ?? true,
      checkJenisKelamin: options?.checkJenisKelamin ?? true,
      checkTanggalLahir: options?.checkTanggalLahir ?? true,
      checkTempatLahir: options?.checkTempatLahir ?? true,
      checkNoHp: options?.checkNoHp ?? true,
      checkAlamat: options?.checkAlamat ?? true,
      checkTinggiBadan: options?.checkTinggiBadan ?? true,
      checkBeratBadan: options?.checkBeratBadan ?? true,
      checkNamaAyah: options?.checkNamaAyah ?? true,
      checkNamaIbu: options?.checkNamaIbu ?? true,
      ignoreClassWhitespace: options?.ignoreClassWhitespace ?? true,
      onlyActiveStudents: options?.onlyActiveStudents ?? true,
      onlyActivePeriodRegistered: options?.onlyActivePeriodRegistered ?? true,
    };

    const config = await prisma.dapodikConfig.findUnique({
      where: { tenant_id: tenantId },
    });

    if (!config || !config.api_token || !config.npsn) {
      throw new Error('Konfigurasi Dapodik belum lengkap. Masukkan Host, NPSN, dan Token terlebih dahulu.');
    }

    const cleanHost = config.dapodik_host.trim().replace(/\/+$/, '');
    const cleanNpsn = config.npsn.trim();
    const cleanToken = config.api_token.trim();

    // 1. Ambil Data Peserta Didik (Dari Staging Platform ATAU Live Web Service Dapodik)
    let dapodikRows: any[] = [];
    let isFromCache = false;
    let cachedAtDate = new Date();
    let effectiveSourceMode: 'LIVE' | 'STAGING' = sourceMode;
    let fallbackReason: string | undefined;

    // Saat forceRefresh=true, bypass pembacaan existingCache namun JANGAN hapus in-memory cache lama sebelum penarikan Live baru sukses (> 0 baris)
    const existingCache = !forceRefresh ? DapodikService.studentCache.get(tenantId) : undefined;
    const hasValidCache = Boolean(
      existingCache &&
      Array.isArray(existingCache.rows) &&
      existingCache.rows.length > 0 &&
      existingCache.npsn === cleanNpsn &&
      existingCache.host === cleanHost
    );

    const stagingSnapshot = await DapodikService.loadStagingSnapshot(tenantId);

    if (sourceMode === 'STAGING') {
      // MODE STAGING PLATFORM:
      // Gunakan snapshot lokal bila ada dan TIDAK sedang meminta forceRefresh.
      // Jika forceRefresh=true ATAU lokal masih kosong, wajib tarik Live fresh dari server Dapodik!
      if (!forceRefresh && stagingSnapshot && stagingSnapshot.rows.length > 0) {
        dapodikRows = stagingSnapshot.rows;
        isFromCache = true;
        cachedAtDate = stagingSnapshot.savedAt;
        effectiveSourceMode = 'STAGING';
      } else if (!forceRefresh && hasValidCache && existingCache) {
        dapodikRows = existingCache.rows;
        isFromCache = true;
        cachedAtDate = existingCache.fetchedAt;
        effectiveSourceMode = 'STAGING';
        await DapodikService.saveStagingSnapshot(tenantId, existingCache.rows, cleanNpsn, cleanHost);
      } else {
        try {
          const live = await this.fetchLiveDapodikRows(tenantId, cleanHost, cleanNpsn, cleanToken);
          dapodikRows = live.rows;
          cachedAtDate = live.fetchedAt;
          effectiveSourceMode = 'STAGING';
          isFromCache = false;
          // fetchLiveDapodikRows sudah menyimpan snapshot ke Staging hanya jika rows.length > 0
        } catch (err: any) {
          if (forceRefresh) {
            throw new Error(`Gagal menarik data baru dari Web Service Dapodik: ${err.message || 'Koneksi bermasalah'}`);
          }
          throw new Error(
            `Belum ada snapshot Dapodik di Staging Lokal dan penarikan otomatis Live gagal: ${err.message || 'Koneksi bermasalah'}`
          );
        }
      }
    } else {
      // MODE LIVE DAPODIK: Ambil langsung dari port 5774
      if (!forceRefresh && hasValidCache && existingCache) {
        // Gunakan snapshot in-memory (0ms network request)
        dapodikRows = existingCache.rows;
        isFromCache = true;
        cachedAtDate = existingCache.fetchedAt;
        effectiveSourceMode = 'LIVE';
      } else {
        // Tarik fresh dari Dapodik Web Service
        try {
          const live = await this.fetchLiveDapodikRows(tenantId, cleanHost, cleanNpsn, cleanToken);
          dapodikRows = live.rows;
          cachedAtDate = live.fetchedAt;
          effectiveSourceMode = 'LIVE';
          // fetchLiveDapodikRows sudah otomatis memperbarui snapshot Staging hanya jika rows.length > 0
        } catch (err: any) {
          // Jika user eksplisit klik "Tarik Data Baru" (forceRefresh=true), langsung tampilkan error asli (jangan menyembunyikan kegagalan di balik fallback staging)
          if (!forceRefresh) {
            if (stagingSnapshot && stagingSnapshot.rows.length > 0) {
              dapodikRows = stagingSnapshot.rows;
              isFromCache = true;
              cachedAtDate = stagingSnapshot.savedAt;
              effectiveSourceMode = 'STAGING';
              fallbackReason = err.message || 'Gagal menghubungi Web Service Dapodik';
            } else if (hasValidCache && existingCache) {
              dapodikRows = existingCache.rows;
              isFromCache = true;
              cachedAtDate = existingCache.fetchedAt;
              effectiveSourceMode = 'STAGING';
              fallbackReason = err.message || 'Gagal menghubungi Web Service Dapodik';
            } else {
              throw new Error(err.message || `Komputer Dapodik (${cleanHost}) tidak dapat dihubungi dan belum ada snapshot di Staging Platform.`);
            }
          } else {
            throw new Error(err.message || `Gagal menarik data fresh dari Web Service Dapodik (${cleanHost}).`);
          }
        }
      }
    }

    // 2. Tarik Data Siswa & Akademik dari Database Absenta untuk Tenant ini
    const studentWhereClause: any = { tenant_id: tenantId };
    if (opt.onlyActiveStudents) {
      studentWhereClause.status = 'AKTIF';
    }

    // Ambil Konteks Tahun Pelajaran & Semester Aktif Tenant Ini
    const [activeTp, activeSem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true } }),
      prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true } }),
    ]);

    const activePeriodLabel = activeTp
      ? `${activeTp.tahun}${activeSem?.nama_semester ? ` • ${activeSem.nama_semester}` : ''}`
      : null;

    // Jika cakupan "Hanya Siswa Terdaftar di Periode Aktif" aktif dan periode aktif tersedia,
    // saring langsung ke siswa yang terdaftar di SiswaAkademik periode berjalan (anti sisa backfill/periode lama).
    if (opt.onlyActivePeriodRegistered && activeTp) {
      studentWhereClause.SiswaAkademik = {
        some: {
          status: 'AKTIF',
          tahun_pelajaran_id: activeTp.id,
          ...(activeSem ? { semester_id: activeSem.id } : {}),
        },
      };
    }

    const absentaStudents = await prisma.siswa.findMany({
      where: studentWhereClause,
      include: {
        Kelas: {
          select: { id: true, nama_kelas: true, tingkat: true },
        },
        SiswaAkademik: {
          where: { status: 'AKTIF' },
          include: {
            kelas: {
              select: { id: true, nama_kelas: true, tingkat: true },
            },
            tahunPelajaran: {
              select: { id: true, tahun: true, is_active: true },
            },
            semester: {
              select: { id: true, nama_semester: true, is_active: true },
            },
          },
          orderBy: [
            { tahunPelajaran: { tahun: 'desc' } },
            { created_at: 'desc' },
          ],
        },
      },
    });

    // Helper resolusi rombel aktif & status registrasi periode aktif (ANTI-FALLBACK KE PERIODE LAMA):
    // 1. SiswaAkademik pada Tahun Pelajaran (& Semester) Aktif -> terdaftar resmi di periode aktif
    // 2. Jika tidak terdaftar di periode aktif, JANGAN fallback ke kelas tahun lalu seolah-olah kelas aktif;
    //    simpan kelas/periode lama di academicRegistration agar transparan bagi operator.
    const resolveAcademicMeta = (s: typeof absentaStudents[0]) => {
      const saList = s.SiswaAkademik || [];
      const activeSa = activeTp
        ? saList.find(
            (sa) =>
              sa.tahun_pelajaran_id === activeTp.id &&
              (!activeSem || sa.semester_id === activeSem.id)
          ) || saList.find((sa) => sa.tahun_pelajaran_id === activeTp.id)
        : saList[0];

      const isRegisteredInActivePeriod = Boolean(activeTp ? activeSa : (activeSa || s.Kelas));
      const resolvedKelas = activeSa?.kelas || (isRegisteredInActivePeriod ? s.Kelas : null) || (!activeTp ? s.Kelas : null);

      const latestSa = saList[0];
      const lastRegisteredKelas = latestSa?.kelas?.nama_kelas || s.Kelas?.nama_kelas || null;
      const lastRegisteredPeriod = latestSa?.tahunPelajaran?.tahun
        ? `${latestSa.tahunPelajaran.tahun}${latestSa.semester?.nama_semester ? ` • ${latestSa.semester.nama_semester}` : ''}`
        : null;

      return {
        resolvedKelas,
        academicRegistration: {
          isRegisteredInActivePeriod,
          activePeriodLabel,
          lastRegisteredKelas,
          lastRegisteredPeriod,
        } satisfies StudentAcademicRegistrationMeta,
      };
    };

    // 3. Bangun Indeks Pencocokan (Lookup Maps) untuk Efisiensi O(N)
    // Menggunakan Map<string, Array<Siswa>> untuk mencegah overwrite jika di Absenta terdapat duplikasi NISN/NIK.
    const absentaByNisn = new Map<string, Array<typeof absentaStudents[0]>>();
    const absentaByNik = new Map<string, Array<typeof absentaStudents[0]>>();
    const matchedAbsentaIds = new Set<string>();

    for (const s of absentaStudents) {
      if (s.nisn && s.nisn.trim()) {
        const k = s.nisn.trim().toLowerCase();
        if (!absentaByNisn.has(k)) absentaByNisn.set(k, []);
        absentaByNisn.get(k)!.push(s);
      }
      if (s.nik && s.nik.trim()) {
        const k = s.nik.trim().toLowerCase();
        if (!absentaByNik.has(k)) absentaByNik.set(k, []);
        absentaByNik.get(k)!.push(s);
      }
    }

    const resultList: ReconciledStudent[] = [];

    // Helper normalisasi nilai teks, nomor HP, dan angka positif (SSOT komparasi anti-blind-spot)
    const norm = (str?: unknown) => {
      if (str === null || str === undefined) return '';
      const cleaned = String(str).replace(/\s+/g, ' ').trim();
      if (!cleaned || cleaned === '-') return '';
      return cleaned.toUpperCase();
    };
    const cleanRawStr = (str?: unknown): string | null => {
      if (str === null || str === undefined) return null;
      const cleaned = String(str).trim();
      return cleaned && cleaned !== '-' ? cleaned : null;
    };
    const normPhone = (str?: unknown): string => {
      const raw = cleanRawStr(str);
      if (!raw) return '';
      let digits = raw.replace(/\D/g, '');
      if (digits.startsWith('62')) {
        digits = '0' + digits.slice(2);
      }
      return digits;
    };
    const toPositiveInt = (val?: unknown): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const n = Math.round(Number(val));
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    // 4. Iterasi Data Dapodik -> Bandingkan dengan Absenta
    for (const dRow of dapodikRows) {
      const dNisn = (dRow.nisn || '').trim().toLowerCase();
      const dNik = (dRow.nik || '').trim().toLowerCase();
      const dNama = norm(dRow.nama || dRow.nama_siswa);
      const dNipd = (dRow.registrasi_peserta_didik?.nipd || dRow.nipd || '').trim();
      const dJk = norm(dRow.jenis_kelamin).charAt(0) || '';
      const dTglLahir = dRow.tanggal_lahir ? String(dRow.tanggal_lahir).split('T')[0] : null;
      const dTempatLahir = norm(dRow.tempat_lahir);
      const dRombel = norm(dRow.nama_rombel || dRow.rombongan_belajar?.nama || dRow.rombel);
      // 6 Butir Biodata Wajib Tambahan (SSOT Sampul Rapor & Buku Induk)
      const dNoHpRaw = cleanRawStr(dRow.nomor_telepon_seluler || dRow.no_hp);
      const dNoHp = normPhone(dNoHpRaw);
      const dAlamatRaw = cleanRawStr(dRow.alamat_jalan || dRow.alamat);
      const dAlamat = norm(dAlamatRaw);
      const dTinggi = toPositiveInt(dRow.tinggi_badan);
      const dBerat = toPositiveInt(dRow.berat_badan);
      const dNamaAyahRaw = cleanRawStr(dRow.nama_ayah);
      const dNamaAyah = norm(dNamaAyahRaw);
      const dNamaIbuRaw = cleanRawStr(dRow.nama_ibu_kandung || dRow.nama_ibu);
      const dNamaIbu = norm(dNamaIbuRaw);

      // Cari pasangan di Absenta (Primary: NISN, Secondary: NIK)
      // ZERO-FALLBACK: NISN hanya dicocokkan dengan NISN, NIK hanya dengan NIK (tidak boleh fallback ke NIS).
      // Jika terdapat multi-kandidat dengan NISN sama di Absenta, prioritaskan yang namanya cocok.
      let match: typeof absentaStudents[0] | undefined;
      if (dNisn && absentaByNisn.has(dNisn)) {
        const candidates = absentaByNisn.get(dNisn)!;
        match = candidates.find((c) => !matchedAbsentaIds.has(c.id) && norm(c.nama_siswa) === dNama)
             || candidates.find((c) => !matchedAbsentaIds.has(c.id));
      } else if (dNik && absentaByNik.has(dNik)) {
        const candidates = absentaByNik.get(dNik)!;
        match = candidates.find((c) => !matchedAbsentaIds.has(c.id) && norm(c.nama_siswa) === dNama)
             || candidates.find((c) => !matchedAbsentaIds.has(c.id));
      }

      if (!match) {
        // Siswa ada di Dapodik tapi tidak ditemukan di Absenta
        resultList.push({
          id: dRow.peserta_didik_id || `dapodik-${dNisn || dNik || Math.random()}`,
          nisn: dRow.nisn || '',
          nik: dRow.nik || null,
          nis: dNipd || null,
          nama: dRow.nama || dRow.nama_siswa || '',
          jenis_kelamin: dJk || 'L',
          tempat_lahir: dRow.tempat_lahir || null,
          tanggal_lahir: dTglLahir,
          rombel: dRombel || null,
          status: 'DAPODIK_ONLY',
          diffs: [],
          dapodikRaw: dRow,
        });
      } else {
        matchedAbsentaIds.add(match.id);
        const diffs: StudentDiffItem[] = [];

        const { resolvedKelas, academicRegistration } = resolveAcademicMeta(match);
        const aNama = norm(match.nama_siswa);
        const aNis = (match.nis || '').trim();
        const aNisn = (match.nisn || '').trim();
        const aNik = (match.nik || '').trim();
        const aJk = norm(match.jenis_kelamin).charAt(0) || '';
        const aTglLahir = match.tanggal_lahir ? new Date(match.tanggal_lahir).toISOString().split('T')[0] : null;
        const aTempatLahir = norm(match.tempat_lahir);
        const aKelas = norm(resolvedKelas?.nama_kelas);
        // 6 Butir Biodata Wajib Tambahan (Absenta)
        const aNoHp = normPhone(match.no_hp);
        const aAlamat = norm(match.alamat);
        const aTinggi = toPositiveInt(match.tinggi_badan);
        const aBerat = toPositiveInt(match.berat_badan);
        const aNamaAyah = norm(match.nama_ayah);
        const aNamaIbu = norm(match.nama_ibu);

        // Bandingkan atribut sesuai opsi yang dipilih operator.
        // ANTI-BLIND-SPOT: Jika data TERISI di Dapodik namun KOSONG di Absenta, tetap dicatat sebagai MISMATCH
        // agar operator dapat langsung menyinkronkan data dari Dapodik ke Absenta.
        if (opt.checkNama && dNama && (!aNama || dNama !== aNama)) {
          diffs.push({
            field: 'nama_siswa',
            label: 'Nama Siswa',
            dapodikValue: dRow.nama || dRow.nama_siswa,
            absentaValue: match.nama_siswa || null,
          });
        }

        if (opt.checkNis && dNipd && (!aNis || dNipd !== aNis)) {
          diffs.push({
            field: 'nis',
            label: 'Nomor Induk Siswa (NIS)',
            dapodikValue: dNipd,
            absentaValue: match.nis || null,
          });
        }

        if (opt.checkNisn && dNisn && (!aNisn || dNisn !== aNisn.toLowerCase())) {
          diffs.push({
            field: 'nisn',
            label: 'NISN',
            dapodikValue: dRow.nisn,
            absentaValue: match.nisn || null,
          });
        }

        if (opt.checkNik && dNik && (!aNik || dNik !== aNik.toLowerCase())) {
          diffs.push({
            field: 'nik',
            label: 'NIK',
            dapodikValue: dRow.nik,
            absentaValue: match.nik || null,
          });
        }

        if (opt.checkJenisKelamin && dJk && (!aJk || dJk !== aJk)) {
          diffs.push({
            field: 'jenis_kelamin',
            label: 'Jenis Kelamin',
            dapodikValue: dJk,
            absentaValue: aJk || null,
          });
        }

        if (opt.checkTempatLahir && dTempatLahir && (!aTempatLahir || dTempatLahir !== aTempatLahir)) {
          diffs.push({
            field: 'tempat_lahir',
            label: 'Tempat Lahir',
            dapodikValue: dRow.tempat_lahir,
            absentaValue: match.tempat_lahir || null,
          });
        }

        if (opt.checkTanggalLahir && dTglLahir && (!aTglLahir || dTglLahir !== aTglLahir)) {
          diffs.push({
            field: 'tanggal_lahir',
            label: 'Tanggal Lahir',
            dapodikValue: dTglLahir,
            absentaValue: aTglLahir || null,
          });
        }

        if (opt.checkKelas && dRombel) {
          // Kesetaraan Rombel Halal (KULINER=KUL, TP=TM, TKJ=TJKT)
          const isEquivalent = aKelas ? DapodikService.isClassEquivalent(dRombel, aKelas) : false;
          if (!isEquivalent) {
            diffs.push({
              field: 'kelas',
              label: 'Rombongan Belajar / Kelas',
              dapodikValue: dRow.nama_rombel || dRow.rombongan_belajar?.nama || dRow.rombel,
              absentaValue: resolvedKelas?.nama_kelas || null,
            });
          }
        }

        // --- 6 Butir Biodata Wajib Tambahan (SSOT Sampul Rapor & Buku Induk) ---
        if (opt.checkNoHp && dNoHp && (!aNoHp || dNoHp !== aNoHp)) {
          diffs.push({
            field: 'no_hp',
            label: 'No. HP / WhatsApp',
            dapodikValue: dNoHpRaw,
            absentaValue: cleanRawStr(match.no_hp),
          });
        }

        if (opt.checkAlamat && dAlamat && (!aAlamat || dAlamat !== aAlamat)) {
          diffs.push({
            field: 'alamat',
            label: 'Alamat Tempat Tinggal',
            dapodikValue: dAlamatRaw,
            absentaValue: cleanRawStr(match.alamat),
          });
        }

        if (opt.checkTinggiBadan && dTinggi && (!aTinggi || dTinggi !== aTinggi)) {
          diffs.push({
            field: 'tinggi_badan',
            label: 'Tinggi Badan',
            dapodikValue: `${dTinggi} cm`,
            absentaValue: aTinggi ? `${aTinggi} cm` : null,
          });
        }

        if (opt.checkBeratBadan && dBerat && (!aBerat || dBerat !== aBerat)) {
          diffs.push({
            field: 'berat_badan',
            label: 'Berat Badan',
            dapodikValue: `${dBerat} kg`,
            absentaValue: aBerat ? `${aBerat} kg` : null,
          });
        }

        if (opt.checkNamaAyah && dNamaAyah && (!aNamaAyah || dNamaAyah !== aNamaAyah)) {
          diffs.push({
            field: 'nama_ayah',
            label: 'Nama Ayah Kandung',
            dapodikValue: dNamaAyahRaw,
            absentaValue: cleanRawStr(match.nama_ayah),
          });
        }

        if (opt.checkNamaIbu && dNamaIbu && (!aNamaIbu || dNamaIbu !== aNamaIbu)) {
          diffs.push({
            field: 'nama_ibu',
            label: 'Nama Ibu Kandung',
            dapodikValue: dNamaIbuRaw,
            absentaValue: cleanRawStr(match.nama_ibu),
          });
        }

        const isMatch = diffs.length === 0;
        const biodataCompleteness = evaluateSiswaBiodataCompleteness(match);

        resultList.push({
          id: match.id,
          nisn: match.nisn || dRow.nisn || '',
          nik: match.nik || dRow.nik || null,
          nis: match.nis || dNipd || null,
          nama: match.nama_siswa,
          jenis_kelamin: match.jenis_kelamin,
          tempat_lahir: match.tempat_lahir,
          tanggal_lahir: aTglLahir || dTglLahir,
          rombel: resolvedKelas?.nama_kelas || aKelas || dRombel || null,
          status: isMatch ? 'MATCH' : 'MISMATCH',
          diffs,
          biodataCompleteness,
          academicRegistration,
          dapodikRaw: dRow,
          absentaRaw: {
            ...match,
            SiswaAkademik: resolvedKelas
              ? [{ kelas: resolvedKelas, status: 'AKTIF' }, ...(match.SiswaAkademik || [])]
              : [],
          },
        });
      }
    }

    // 4b. Smart Cross-Check Arsip Absenta untuk baris DAPODIK_ONLY
    // Mendeteksi apakah siswa yang tampak "Dapodik Saja" sebenarnya sudah ada di Absenta dengan status
    // PINDAH/KELUAR/LULUS/TIDAK_AKTIF (belum dikeluarkan di Dapodik) atau AKTIF/CALON belum masuk periode berjalan.
    const dapodikOnlyRows = resultList.filter((r) => r.status === 'DAPODIK_ONLY');
    if (dapodikOnlyRows.length > 0) {
      const lookupNisns = Array.from(
        new Set(dapodikOnlyRows.map((r) => (r.nisn || '').trim()).filter(Boolean))
      );
      const lookupNiks = Array.from(
        new Set(dapodikOnlyRows.map((r) => (r.nik || '').trim()).filter(Boolean))
      );

      const archiveOr: any[] = [];
      if (lookupNisns.length > 0) archiveOr.push({ nisn: { in: lookupNisns } });
      if (lookupNiks.length > 0) archiveOr.push({ nik: { in: lookupNiks } });

      if (archiveOr.length > 0) {
        const archiveStudents = await prisma.siswa.findMany({
          where: {
            tenant_id: tenantId,
            OR: archiveOr,
          },
          select: {
            id: true,
            nama_siswa: true,
            status: true,
            nis: true,
            nisn: true,
            nik: true,
            tanggal_keluar: true,
            alasan_keluar: true,
            alasan_pindah: true,
            catatan: true,
            Kelas: { select: { nama_kelas: true } },
            SiswaAkademik: {
              take: 1,
              orderBy: [
                { tahunPelajaran: { tahun: 'desc' } },
                { created_at: 'desc' },
              ],
              select: {
                kelas: { select: { nama_kelas: true } },
              },
            },
          },
        });

        const archiveByNisn = new Map<string, typeof archiveStudents[0]>();
        const archiveByNik = new Map<string, typeof archiveStudents[0]>();
        for (const arch of archiveStudents) {
          if (arch.nisn && arch.nisn.trim()) archiveByNisn.set(arch.nisn.trim().toLowerCase(), arch);
          if (arch.nik && arch.nik.trim()) archiveByNik.set(arch.nik.trim().toLowerCase(), arch);
        }

        for (const row of dapodikOnlyRows) {
          const kNisn = (row.nisn || '').trim().toLowerCase();
          const kNik = (row.nik || '').trim().toLowerCase();
          const found = (kNisn ? archiveByNisn.get(kNisn) : undefined) || (kNik ? archiveByNik.get(kNik) : undefined);
          if (found) {
            const stUpper = String(found.status || '').trim().toUpperCase();
            const isMasterUnregistered = stUpper === 'AKTIF' || stUpper === 'ACTIVE' || stUpper === 'CALON';
            const resolvedNote =
              [found.alasan_keluar, found.catatan, found.alasan_pindah]
                .map((v) => (v ? String(v).trim() : ''))
                .filter(Boolean)
                .filter((v, idx, arr) => arr.indexOf(v) === idx)
                .join(' • ') || null;
            row.absentaArchiveMatch = {
              id: found.id,
              nama_siswa: found.nama_siswa,
              status: found.status || 'TIDAK_AKTIF',
              nis: found.nis,
              nisn: found.nisn,
              tanggal_keluar: found.tanggal_keluar ? new Date(found.tanggal_keluar).toISOString().split('T')[0] : null,
              alasan_keluar: resolvedNote,
              last_kelas: found.Kelas?.nama_kelas || found.SiswaAkademik?.[0]?.kelas?.nama_kelas || null,
              match_kind: isMasterUnregistered ? 'MASTER_UNREGISTERED' : 'MUTASI_NONAKTIF',
            };
          } else {
            row.absentaArchiveMatch = null;
          }
        }
      }
    }

    // 5. Tambahkan Siswa Absenta yang Tidak Ditemukan di Dapodik
    for (const aStudent of absentaStudents) {
      if (!matchedAbsentaIds.has(aStudent.id)) {
        const { resolvedKelas, academicRegistration } = resolveAcademicMeta(aStudent);
        const aTgl = aStudent.tanggal_lahir ? new Date(aStudent.tanggal_lahir).toISOString().split('T')[0] : null;
        resultList.push({
          id: aStudent.id,
          nisn: aStudent.nisn || '',
          nik: aStudent.nik || null,
          nis: aStudent.nis || null,
          nama: aStudent.nama_siswa,
          jenis_kelamin: aStudent.jenis_kelamin,
          tempat_lahir: aStudent.tempat_lahir,
          tanggal_lahir: aTgl,
          rombel: resolvedKelas?.nama_kelas || null,
          status: 'ABSENTA_ONLY',
          diffs: [],
          biodataCompleteness: evaluateSiswaBiodataCompleteness(aStudent),
          academicRegistration,
          absentaRaw: {
            ...aStudent,
            SiswaAkademik: resolvedKelas
              ? [{ kelas: resolvedKelas, status: 'AKTIF' }, ...(aStudent.SiswaAkademik || [])]
              : [],
          },
        });
      }
    }

    // 5b. Enrich informasi Wali Kelas (nama & no_hp) untuk semua baris siswa (termasuk DAPODIK_ONLY via normalisasi rombel)
    try {
      const walasAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          kelas_id: { not: null },
          Position: { code: { in: ['WALIKELAS', 'WALI_KELAS', 'WALAS'] } },
          ...(activeTp
            ? {
                OR: [
                  { tahun_pelajaran_id: activeTp.id },
                  { tahun_pelajaran_id: null },
                ],
              }
            : {}),
        },
        select: {
          kelas_id: true,
          user_id: true,
          tahun_pelajaran_id: true,
          User: { select: { id: true, full_name: true } },
          Kelas: { select: { id: true, nama_kelas: true } },
        },
        orderBy: [{ created_at: 'desc' }],
      });

      const walasUserIds = Array.from(
        new Set(walasAssignments.map((w) => w.user_id).filter(Boolean))
      );
      const walasGuruRows = walasUserIds.length > 0
        ? await prisma.guru.findMany({
            where: { tenant_id: tenantId, user_id: { in: walasUserIds } },
            select: { user_id: true, nama_guru: true, no_hp: true },
          })
        : [];
      const guruByUserId = new Map(
        walasGuruRows.filter((g) => g.user_id).map((g) => [g.user_id!, g])
      );

      // Prioritaskan assignment pada activeTp.id dibanding tahun_pelajaran_id null
      const sortedAssignments = [...walasAssignments].sort((a, b) => {
        const aExact = activeTp && a.tahun_pelajaran_id === activeTp.id ? 1 : 0;
        const bExact = activeTp && b.tahun_pelajaran_id === activeTp.id ? 1 : 0;
        return bExact - aExact;
      });

      const walasByKelasId = new Map<string, StudentWaliKelasInfo>();
      const walasByNormKelas = new Map<string, StudentWaliKelasInfo>();

      for (const wa of sortedAssignments) {
        if (!wa.kelas_id) continue;
        const guru = guruByUserId.get(wa.user_id);
        const info: StudentWaliKelasInfo = {
          nama: guru?.nama_guru || wa.User?.full_name || 'Wali Kelas',
          no_hp: guru?.no_hp ? String(guru.no_hp).trim() : null,
          kelas_nama: wa.Kelas?.nama_kelas || null,
        };
        if (!walasByKelasId.has(wa.kelas_id)) {
          walasByKelasId.set(wa.kelas_id, info);
        }
        if (wa.Kelas?.nama_kelas) {
          const normKey = DapodikService.normalizeClassEquivalent(wa.Kelas.nama_kelas).replace(/\s+/g, '');
          if (normKey && !walasByNormKelas.has(normKey)) {
            walasByNormKelas.set(normKey, info);
          }
        }
      }

      for (const row of resultList) {
        const absKelasId =
          row.absentaRaw?.SiswaAkademik?.[0]?.kelas?.id ||
          row.absentaRaw?.Kelas?.id ||
          row.absentaRaw?.kelas_id ||
          null;
        let resolvedWalas = absKelasId ? walasByKelasId.get(absKelasId) || null : null;
        if (!resolvedWalas) {
          const candidateRombel =
            row.status === 'DAPODIK_ONLY'
              ? row.dapodikRaw?.nama_rombel || row.rombel || row.absentaArchiveMatch?.last_kelas || ''
              : row.absentaRaw?.SiswaAkademik?.[0]?.kelas?.nama_kelas ||
                row.absentaRaw?.Kelas?.nama_kelas ||
                row.absentaArchiveMatch?.last_kelas ||
                row.rombel ||
                row.dapodikRaw?.nama_rombel ||
                '';
          if (candidateRombel) {
            const normKey = DapodikService.normalizeClassEquivalent(candidateRombel).replace(/\s+/g, '');
            resolvedWalas = walasByNormKelas.get(normKey) || null;
          }
        }
        row.waliKelas = resolvedWalas;
      }
    } catch (walasErr: any) {
      console.warn('[DapodikService] Gagal memuat informasi Wali Kelas:', walasErr?.message || walasErr);
    }

    // 6. Hitung Counter Ringkasan
    const summary = {
      totalDapodik: dapodikRows.length,
      totalAbsenta: absentaStudents.length,
      matchCount: resultList.filter((s) => s.status === 'MATCH').length,
      mismatchCount: resultList.filter((s) => s.status === 'MISMATCH').length,
      dapodikOnlyCount: resultList.filter((s) => s.status === 'DAPODIK_ONLY').length,
      absentaOnlyCount: resultList.filter((s) => s.status === 'ABSENTA_ONLY').length,
    };

    const stagingMeta = await DapodikService.getStagingMeta(tenantId);

    return {
      summary,
      academicContext: {
        tahunPelajaran: activeTp ? { id: activeTp.id, tahun: activeTp.tahun } : null,
        semester: activeSem ? { id: activeSem.id, nama_semester: activeSem.nama_semester } : null,
      },
      lastCheckAt: new Date().toISOString(),
      cacheInfo: {
        isFromCache,
        cachedAt: cachedAtDate.toISOString(),
        totalCached: dapodikRows.length,
        sourceMode: effectiveSourceMode,
        ...(fallbackReason ? { fallbackReason } : {}),
      },
      stagingMeta,
      students: resultList,
    };
  }

  /**
   * Menyinkronkan siswa yang dipilih:
   * - 'UPDATE': Perbarui field siswa di Absenta agar sesuai dengan Dapodik
   * - 'IMPORT': Daftarkan siswa baru dari Dapodik ke Absenta (termasuk pemetaan kelas & rekam akademik)
   */
  async syncStudents(
    tenantId: string,
    payload: {
      action: 'UPDATE_SELECTED' | 'IMPORT_SELECTED';
      tahun_pelajaran_id?: string;
      semester_id?: string;
      fields_to_update?: string[];
      students: {
        absentaId?: string;
        nisn?: string;
        nik?: string;
        nis?: string;
        nama: string;
        jenis_kelamin: string;
        tempat_lahir?: string;
        tanggal_lahir?: string;
        rombel?: string;
        kelas_id?: string;
        jurusan_id?: string;
        tahun_pelajaran_id?: string;
        semester_id?: string;
        // Opsional: Biodata Lanjutan & Kependudukan
        no_kk?: string;
        agama?: string;
        alamat?: string;
        dusun?: string;
        kelurahan?: string;
        kecamatan?: string;
        rt?: string;
        rw?: string;
        kode_pos?: string;
        lintang?: string;
        bujur?: string;
        transportasi?: string;
        no_hp?: string;
        email?: string;
        tinggi_badan?: number | string;
        berat_badan?: number | string;
        anak_ke?: number | string;
        sekolah_asal?: string;
        tanggal_masuk?: string;
        jenis_pendaftaran?: string;
        kebutuhan_khusus?: string;
        penerima_kps?: boolean | string | number;
        penerima_kip?: boolean | string | number;
        no_kip?: string;
        // Opsional: Orang Tua / Wali
        nama_ayah?: string;
        nama_ibu?: string;
        pekerjaan_ayah?: string;
        pendidikan_ayah?: string;
        penghasilan_ayah?: string;
        pekerjaan_ibu?: string;
        pendidikan_ibu?: string;
        penghasilan_ibu?: string;
        no_hp_ortu?: string;
        nama_wali?: string;
        pekerjaan_wali?: string;
        penghasilan_wali?: string;
      }[];
    },
    userContext?: { userId?: string; org?: any }
  ) {
    let updatedCount = 0;
    let importedCount = 0;
    let reactivatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const itemResults: Array<{
      nama: string;
      nisn?: string;
      status: 'UPDATED' | 'IMPORTED' | 'REACTIVATED' | 'SKIPPED' | 'FAILED';
      message: string;
    }> = [];

    // Ambil default periode akademik aktif jika tidak ditentukan
    let defaultTpId = payload.tahun_pelajaran_id;
    let defaultSemId = payload.semester_id;

    if (!defaultTpId || !defaultSemId) {
      const [activeTp, activeSem] = await Promise.all([
        !defaultTpId ? prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true } }) : null,
        !defaultSemId ? prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true } }) : null,
      ]);
      if (!defaultTpId && activeTp) defaultTpId = activeTp.id;
      if (!defaultSemId && activeSem) defaultSemId = activeSem.id;
    }

    for (const item of payload.students) {
      const targetTpId = item.tahun_pelajaran_id || defaultTpId || undefined;
      const targetSemId = item.semester_id || defaultSemId || undefined;

      if (payload.action === 'UPDATE_SELECTED' && item.absentaId) {
        // Tentukan daftar kolom yang diizinkan untuk diperbarui
        // Jika payload.fields_to_update tidak dikirimkan, gunakan default aman (biodata KECUALI kelas_id)
        const allowedFields = Array.isArray(payload.fields_to_update) && payload.fields_to_update.length > 0
          ? payload.fields_to_update.map((f) => f.toLowerCase().trim())
          : ['nama', 'nis', 'nisn', 'nik', 'jenis_kelamin', 'tempat_lahir', 'tanggal_lahir'];

        const updateData: any = {};

        if (allowedFields.includes('nama') && item.nama) {
          updateData.nama_siswa = item.nama;
        }
        if (allowedFields.includes('nis') && item.nis !== undefined) {
          updateData.nis = item.nis || null;
        }
        if (allowedFields.includes('nisn') && item.nisn !== undefined) {
          updateData.nisn = item.nisn || null;
        }
        if (allowedFields.includes('nik') && item.nik !== undefined) {
          updateData.nik = item.nik || null;
        }
        if (allowedFields.includes('jenis_kelamin') && item.jenis_kelamin) {
          updateData.jenis_kelamin = (item.jenis_kelamin || 'L').toUpperCase().startsWith('P') ? 'P' : 'L';
        }
        if (allowedFields.includes('tempat_lahir') && item.tempat_lahir !== undefined) {
          updateData.tempat_lahir = item.tempat_lahir || null;
        }
        if (allowedFields.includes('tanggal_lahir')) {
          if (item.tanggal_lahir) {
            const parsedDate = new Date(item.tanggal_lahir);
            if (!isNaN(parsedDate.getTime())) {
              updateData.tanggal_lahir = parsedDate;
            }
          } else {
            updateData.tanggal_lahir = null;
          }
        }

        // Biodata Lanjutan, Alamat, Bantuan, Registrasi & Orang Tua (opsional, hanya diperbarui jika dipilih DAN nilai Dapodik tidak kosong)
        const nonEmptyStr = (val?: unknown): string | null => {
          if (val === undefined || val === null) return null;
          const s = String(val).trim();
          return s !== '' && s !== '-' ? s : null;
        };
        const toPositiveInt = (val?: unknown): number | null => {
          if (val === undefined || val === null || val === '') return null;
          const n = Math.round(Number(val));
          return Number.isFinite(n) && n > 0 ? n : null;
        };
        const toBoolFlag = (val?: unknown): boolean | null => {
          if (val === undefined || val === null || val === '') return null;
          if (typeof val === 'boolean') return val;
          const s = String(val).trim().toLowerCase();
          if (['1', 'true', 'ya', 'yes'].includes(s)) return true;
          if (['0', 'false', 'tidak', 'no'].includes(s)) return false;
          return null;
        };

        if (allowedFields.includes('no_kk')) {
          const v = nonEmptyStr(item.no_kk);
          if (v) updateData.no_kk = v;
        }
        if (allowedFields.includes('agama')) {
          const v = nonEmptyStr(item.agama);
          if (v) updateData.agama = v;
        }
        if (allowedFields.includes('alamat')) {
          const v = nonEmptyStr(item.alamat);
          if (v) updateData.alamat = v;
        }
        if (allowedFields.includes('dusun')) {
          const v = nonEmptyStr(item.dusun);
          if (v) updateData.dusun = v;
        }
        if (allowedFields.includes('kelurahan')) {
          const v = nonEmptyStr(item.kelurahan);
          if (v) updateData.kelurahan = v;
        }
        if (allowedFields.includes('kecamatan')) {
          const v = nonEmptyStr(item.kecamatan);
          if (v) updateData.kecamatan = v;
        }
        if (allowedFields.includes('rt')) {
          const v = nonEmptyStr(item.rt);
          if (v) updateData.rt = v;
        }
        if (allowedFields.includes('rw')) {
          const v = nonEmptyStr(item.rw);
          if (v) updateData.rw = v;
        }
        if (allowedFields.includes('kode_pos')) {
          const v = nonEmptyStr(item.kode_pos);
          if (v) updateData.kode_pos = v;
        }
        if (allowedFields.includes('lintang')) {
          const v = nonEmptyStr(item.lintang);
          if (v) updateData.lintang = v;
        }
        if (allowedFields.includes('bujur')) {
          const v = nonEmptyStr(item.bujur);
          if (v) updateData.bujur = v;
        }
        if (allowedFields.includes('transportasi')) {
          const v = nonEmptyStr(item.transportasi);
          if (v) updateData.transportasi = v;
        }
        if (allowedFields.includes('no_hp')) {
          const v = nonEmptyStr(item.no_hp);
          if (v) updateData.no_hp = v;
        }
        if (allowedFields.includes('tinggi_badan')) {
          const v = toPositiveInt(item.tinggi_badan);
          if (v) updateData.tinggi_badan = v;
        }
        if (allowedFields.includes('berat_badan')) {
          const v = toPositiveInt(item.berat_badan);
          if (v) updateData.berat_badan = v;
        }
        if (allowedFields.includes('anak_ke')) {
          const v = toPositiveInt(item.anak_ke);
          if (v) updateData.anak_ke = v;
        }
        if (allowedFields.includes('sekolah_asal')) {
          const v = nonEmptyStr(item.sekolah_asal);
          if (v) updateData.sekolah_asal = v;
        }
        if (allowedFields.includes('tanggal_masuk')) {
          const v = nonEmptyStr(item.tanggal_masuk);
          if (v) {
            const parsedDate = new Date(v);
            if (!isNaN(parsedDate.getTime())) {
              updateData.tanggal_masuk = parsedDate;
            }
          }
        }
        if (allowedFields.includes('jenis_pendaftaran')) {
          const v = nonEmptyStr(item.jenis_pendaftaran);
          if (v) {
            updateData.jenis_pendaftaran = v.toLowerCase().includes('pindah') ? 'PINDAHAN' : 'BARU';
          }
        }
        if (allowedFields.includes('kebutuhan_khusus')) {
          const v = nonEmptyStr(item.kebutuhan_khusus);
          if (v) updateData.kebutuhan_khusus = v;
        }
        if (allowedFields.includes('penerima_kps')) {
          const v = toBoolFlag(item.penerima_kps);
          if (v !== null) updateData.penerima_kps = v;
        }
        if (allowedFields.includes('penerima_kip')) {
          const v = toBoolFlag(item.penerima_kip);
          if (v !== null) updateData.penerima_kip = v;
        }
        if (allowedFields.includes('no_kip')) {
          const v = nonEmptyStr(item.no_kip);
          if (v) updateData.no_kip = v;
        }

        if (allowedFields.includes('nama_ayah')) {
          const v = nonEmptyStr(item.nama_ayah);
          if (v) updateData.nama_ayah = v;
        }
        if (allowedFields.includes('nama_ibu')) {
          const v = nonEmptyStr(item.nama_ibu);
          if (v) updateData.nama_ibu = v;
        }
        if (allowedFields.includes('pekerjaan_ayah')) {
          const v = nonEmptyStr(item.pekerjaan_ayah);
          if (v) updateData.pekerjaan_ayah = v;
        }
        if (allowedFields.includes('pendidikan_ayah')) {
          const v = nonEmptyStr(item.pendidikan_ayah);
          if (v) updateData.pendidikan_ayah = v;
        }
        if (allowedFields.includes('penghasilan_ayah')) {
          const v = nonEmptyStr(item.penghasilan_ayah);
          if (v) updateData.penghasilan_ayah = v;
        }
        if (allowedFields.includes('pekerjaan_ibu')) {
          const v = nonEmptyStr(item.pekerjaan_ibu);
          if (v) updateData.pekerjaan_ibu = v;
        }
        if (allowedFields.includes('pendidikan_ibu')) {
          const v = nonEmptyStr(item.pendidikan_ibu);
          if (v) updateData.pendidikan_ibu = v;
        }
        if (allowedFields.includes('penghasilan_ibu')) {
          const v = nonEmptyStr(item.penghasilan_ibu);
          if (v) updateData.penghasilan_ibu = v;
        }
        if (allowedFields.includes('no_hp_ortu')) {
          const v = nonEmptyStr(item.no_hp_ortu);
          if (v) updateData.no_hp_ortu = v;
        }
        if (allowedFields.includes('nama_wali')) {
          const v = nonEmptyStr(item.nama_wali);
          if (v) updateData.nama_wali = v;
        }
        if (allowedFields.includes('pekerjaan_wali')) {
          const v = nonEmptyStr(item.pekerjaan_wali);
          if (v) updateData.pekerjaan_wali = v;
        }
        if (allowedFields.includes('penghasilan_wali')) {
          const v = nonEmptyStr(item.penghasilan_wali);
          if (v) updateData.penghasilan_wali = v;
        }

        // Email berada di tabel User (bukan Siswa); sinkronkan secara aman ke User.email jika siswa memiliki akun
        const emailToSync = allowedFields.includes('email') ? nonEmptyStr(item.email) : null;

        // Pengecekan Eksplisit Kelas: Hanya diperbarui jika kelas_id eksplisit disertakan dalam allowedFields
        let targetKelasId = item.kelas_id;
        if (allowedFields.includes('kelas_id')) {
          // Jika kelas_id kosong tetapi rombel Dapodik ada, resolve otomatis dari tabel Kelas
          if (!targetKelasId && item.rombel) {
            const cleanRombel = item.rombel.trim();
            let matchedKelas = await prisma.kelas.findFirst({
              where: {
                tenant_id: tenantId,
                nama_kelas: { equals: cleanRombel, mode: 'insensitive' },
              },
              select: { id: true },
            });

            // Fallback resolusi kelas halal / alias ekuivalen (KULINER=KUL, TP=TM, TKJ=TJKT)
            if (!matchedKelas) {
              const allTenantKelas = await prisma.kelas.findMany({
                where: { tenant_id: tenantId },
                select: { id: true, nama_kelas: true },
              });
              const foundEquivalent = allTenantKelas.find((k) => DapodikService.isClassEquivalent(cleanRombel, k.nama_kelas));
              if (foundEquivalent) {
                matchedKelas = { id: foundEquivalent.id };
              }
            }

            if (matchedKelas) {
              targetKelasId = matchedKelas.id;
            }
          }
        }

        const shouldUpdateKelas = allowedFields.includes('kelas_id') && Boolean(targetKelasId);
        if (shouldUpdateKelas && targetKelasId) {
          updateData.kelas_id = targetKelasId;
          if (targetTpId) updateData.tahun_pelajaran_id = targetTpId;
          if (targetSemId) updateData.semester_id = targetSemId;
        }

        if (Object.keys(updateData).length > 0) {
          await prisma.siswa.updateMany({
            where: {
              id: item.absentaId,
              tenant_id: tenantId,
            },
            data: updateData,
          });
        }

        // Sinkronisasi aman User.email jika diminta (menghindari error unique constraint atau unknown field di Siswa)
        if (emailToSync) {
          try {
            const siswaRecord = await prisma.siswa.findFirst({
              where: { id: item.absentaId, tenant_id: tenantId },
              select: { user_id: true },
            });
            if (siswaRecord?.user_id) {
              const existingEmailUser = await prisma.user.findFirst({
                where: { email: emailToSync, NOT: { id: siswaRecord.user_id } },
                select: { id: true },
              });
              if (!existingEmailUser) {
                await prisma.user.update({
                  where: { id: siswaRecord.user_id },
                  data: { email: emailToSync },
                });
              }
            }
          } catch (emailErr: any) {
            console.warn('[DapodikSync] Gagal menyinkronkan email akun siswa:', emailErr?.message || emailErr);
          }
        }

        // Jika kelas_id disertakan, sinkronkan juga rekam akademik aktif
        if (shouldUpdateKelas && targetKelasId && targetTpId && targetSemId) {
          try {
            await prisma.siswaAkademik.upsert({
              where: {
                siswa_id_tahun_pelajaran_id_semester_id: {
                  siswa_id: item.absentaId,
                  tahun_pelajaran_id: targetTpId,
                  semester_id: targetSemId,
                },
              },
              update: {
                kelas_id: targetKelasId,
                status: 'AKTIF',
              },
              create: {
                siswa_id: item.absentaId,
                kelas_id: targetKelasId,
                tahun_pelajaran_id: targetTpId,
                semester_id: targetSemId,
                status: 'AKTIF',
              },
            });
          } catch (academicErr: any) {
            console.error('[DapodikSync] Gagal update SiswaAkademik:', academicErr?.message || academicErr);
          }
        }

        updatedCount++;
        itemResults.push({
          nama: item.nama,
          nisn: item.nisn,
          status: 'UPDATED',
          message: 'Data siswa berhasil diperbarui dari Dapodik.',
        });
      } else if (payload.action === 'IMPORT_SELECTED') {
        try {
          const cleanNisn = item.nisn ? String(item.nisn).trim() : '';
          const cleanNis = item.nis ? String(item.nis).trim() : '';
          const cleanNik = item.nik ? String(item.nik).trim() : '';

          // ANTI-BUG: Hanya tambahkan kondisi non-kosong ke OR (jangan pernah push `{}` karena `{}` cocok dengan SEMUA baris!)
          const orConditions: any[] = [];
          if (cleanNisn) orConditions.push({ nisn: cleanNisn });
          if (cleanNis) orConditions.push({ nis: cleanNis });
          if (cleanNik) orConditions.push({ nik: cleanNik });

          const existing =
            orConditions.length > 0
              ? await prisma.siswa.findFirst({
                  where: {
                    tenant_id: tenantId,
                    OR: orConditions,
                  },
                })
              : null;

          // Resolve kelas_id & jurusan_id dari pemetaan kelas atau nama rombel halal
          let targetImportKelasId = item.kelas_id;
          let resolvedJurusanId = item.jurusan_id;

          if (!targetImportKelasId && item.rombel) {
            const allTenantKelas = await prisma.kelas.findMany({
              where: { tenant_id: tenantId },
              select: { id: true, nama_kelas: true, jurusan_id: true },
            });
            const foundEquivalent = allTenantKelas.find((k) =>
              DapodikService.isClassEquivalent(item.rombel, k.nama_kelas)
            );
            if (foundEquivalent) {
              targetImportKelasId = foundEquivalent.id;
              if (!resolvedJurusanId && foundEquivalent.jurusan_id) {
                resolvedJurusanId = foundEquivalent.jurusan_id;
              }
            }
          }

          if (!resolvedJurusanId && targetImportKelasId) {
            const kelasRecord = await prisma.kelas.findUnique({
              where: { id: targetImportKelasId },
              select: { jurusan_id: true },
            });
            if (kelasRecord?.jurusan_id) {
              resolvedJurusanId = kelasRecord.jurusan_id;
            }
          }

          if (existing) {
            // Siswa sudah ada di master Absenta (misal status CALON/TIDAK_AKTIF atau belum terdaftar di SiswaAkademik periode aktif)
            // Aktifkan kembali & daftarkan ke SiswaAkademik periode target agar langsung sinkron!
            const reactivateData: any = {
              status: targetImportKelasId ? 'AKTIF' : existing.status || 'CALON',
              ...(targetImportKelasId ? { kelas_id: targetImportKelasId } : {}),
              ...(resolvedJurusanId && !existing.jurusan_id ? { jurusan_id: resolvedJurusanId } : {}),
              ...(targetTpId ? { tahun_pelajaran_id: targetTpId } : {}),
              ...(targetSemId ? { semester_id: targetSemId } : {}),
              ...(cleanNisn && !existing.nisn ? { nisn: cleanNisn } : {}),
              ...(cleanNik && !existing.nik ? { nik: cleanNik } : {}),
            };

            await prisma.siswa.update({
              where: { id: existing.id },
              data: reactivateData,
            });

            if (targetImportKelasId && targetTpId && targetSemId) {
              await prisma.siswaAkademik.upsert({
                where: {
                  siswa_id_tahun_pelajaran_id_semester_id: {
                    siswa_id: existing.id,
                    tahun_pelajaran_id: targetTpId,
                    semester_id: targetSemId,
                  },
                },
                update: {
                  kelas_id: targetImportKelasId,
                  status: 'AKTIF',
                },
                create: {
                  siswa_id: existing.id,
                  kelas_id: targetImportKelasId,
                  tahun_pelajaran_id: targetTpId,
                  semester_id: targetSemId,
                  status: 'AKTIF',
                },
              });
            }

            reactivatedCount++;
            itemResults.push({
              nama: item.nama,
              nisn: cleanNisn || undefined,
              status: 'REACTIVATED',
              message: targetImportKelasId
                ? 'Siswa sudah ada di master Absenta; berhasil diaktifkan & didaftarkan ke kelas periode aktif.'
                : 'Siswa sudah ada di master Absenta; biodata identitas diperbarui.',
            });
          } else {
            try {
              // Gunakan createSiswaCommand agar akun User, SiswaAkademik, dan ActivityLog terbentuk sempurna
              await createSiswaCommand(
                {
                  nama_siswa: item.nama,
                  nis: cleanNis || undefined,
                  nisn: cleanNisn || undefined,
                  nik: cleanNik || undefined,
                  jenis_kelamin: (item.jenis_kelamin || 'L').toUpperCase().startsWith('P') ? 'P' : 'L',
                  tempat_lahir: item.tempat_lahir || undefined,
                  tanggal_lahir: item.tanggal_lahir ? new Date(item.tanggal_lahir) : undefined,
                  kelas_id: targetImportKelasId || undefined,
                  jurusan_id: resolvedJurusanId || undefined,
                  tahun_pelajaran_id: targetTpId,
                  semester_id: targetSemId,
                  status: targetImportKelasId ? 'AKTIF' : 'CALON',
                },
                {
                  tenantId,
                  org: userContext?.org || { tenant_wide: true },
                  userId: userContext?.userId,
                }
              );
              importedCount++;
              itemResults.push({
                nama: item.nama,
                nisn: cleanNisn || undefined,
                status: 'IMPORTED',
                message: targetImportKelasId
                  ? 'Berhasil diimpor, dibuatkan akun, dan didaftarkan ke SiswaAkademik.'
                  : 'Berhasil diimpor sebagai Calon Siswa (tanpa kelas).',
              });
            } catch (createErr: any) {
              console.error(`[DapodikSync] createSiswaCommand fallback for ${item.nama}:`, createErr?.message || createErr);
              // Fallback gracefully jika terdapat kondisi khusus
              const created = await prisma.siswa.create({
                data: {
                  tenant_id: tenantId,
                  nama_siswa: item.nama,
                  // Zero-Fallback: Jangan pernah mengisi NIS menggunakan NISN
                  nis: cleanNis || `NIS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                  nisn: cleanNisn || null,
                  nik: cleanNik || null,
                  jenis_kelamin: (item.jenis_kelamin || 'L').toUpperCase().startsWith('P') ? 'P' : 'L',
                  tempat_lahir: item.tempat_lahir || null,
                  tanggal_lahir: item.tanggal_lahir ? new Date(item.tanggal_lahir) : null,
                  kelas_id: targetImportKelasId || null,
                  jurusan_id: resolvedJurusanId || null,
                  tahun_pelajaran_id: targetTpId || null,
                  semester_id: targetSemId || null,
                  status: targetImportKelasId ? 'AKTIF' : 'CALON',
                },
              });

              if (targetImportKelasId && targetTpId && targetSemId) {
                await prisma.siswaAkademik.upsert({
                  where: {
                    siswa_id_tahun_pelajaran_id_semester_id: {
                      siswa_id: created.id,
                      tahun_pelajaran_id: targetTpId,
                      semester_id: targetSemId,
                    },
                  },
                  update: {
                    kelas_id: targetImportKelasId,
                    status: 'AKTIF',
                  },
                  create: {
                    siswa_id: created.id,
                    kelas_id: targetImportKelasId,
                    tahun_pelajaran_id: targetTpId,
                    semester_id: targetSemId,
                    status: 'AKTIF',
                  },
                });
              }
              importedCount++;
              itemResults.push({
                nama: item.nama,
                nisn: cleanNisn || undefined,
                status: 'IMPORTED',
                message: 'Berhasil diimpor ke database Absenta (mode fallback).',
              });
            }
          }
        } catch (itemErr: any) {
          failedCount++;
          console.error(`[DapodikSync] Gagal mengimpor ${item.nama}:`, itemErr?.message || itemErr);
          itemResults.push({
            nama: item.nama,
            nisn: item.nisn,
            status: 'FAILED',
            message: itemErr?.message || 'Terjadi kesalahan saat menyimpan data siswa.',
          });
        }
      }
    }

    await Promise.all([
      cacheInvalidationService.invalidateSiswaCache(tenantId),
      cacheInvalidationService.invalidateAcademicCache(tenantId),
    ]).catch((cacheErr: any) => {
      console.warn('[DapodikSync] Gagal menginvalidasi cache siswa/akademik:', cacheErr?.message || cacheErr);
    });

    const summaryParts: string[] = [];
    if (updatedCount > 0) summaryParts.push(`${updatedCount} diperbarui`);
    if (importedCount > 0) summaryParts.push(`${importedCount} diimpor baru`);
    if (reactivatedCount > 0) summaryParts.push(`${reactivatedCount} diaktifkan ke periode aktif`);
    if (skippedCount > 0) summaryParts.push(`${skippedCount} dilewati`);
    if (failedCount > 0) summaryParts.push(`${failedCount} gagal`);

    return {
      success: failedCount === 0 || importedCount + reactivatedCount + updatedCount > 0,
      message:
        summaryParts.length > 0
          ? `Sinkronisasi selesai: ${summaryParts.join(', ')}.`
          : 'Tidak ada perubahan data yang diproses.',
      updatedCount,
      importedCount,
      reactivatedCount,
      skippedCount,
      failedCount,
      results: itemResults,
    };
  }
}

export const dapodikService = new DapodikService();
