import axios from 'axios';
import { prisma } from '@/utils/prisma';
import { storageService } from '@/infra/storage/storage.service';
import { normalizePhone } from '@/utils/normalization';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { createGuruCommand } from '@/modules/academic/guru/services/commands/create-guru.command';
import type { StudentDiffItem, StudentReconciliationStatus } from './dapodik.service';

export interface ReconciledGtk {
  id: string; // Absenta Guru ID or Dapodik ptk_id
  absentaId?: string | null;
  nip: string | null;
  nuptk: string | null;
  nik: string | null;
  nama: string;
  jenis_kelamin: string;
  tempat_lahir?: string | null;
  tanggal_lahir?: string | null;
  status_kepegawaian?: string | null;
  jenis_ptk_dapodik?: string | null;
  jenis_ptk?: 'PENDIDIK' | 'TENAGA_KEPENDIDIKAN';
  jabatan?: string | null;
  tmt_guru?: string | null;
  agama?: string | null;
  no_hp?: string | null;
  email?: string | null;
  alamat?: string | null;
  pendidikan_terakhir?: string | null;
  pangkat_golongan?: string | null;
  nama_ibu_kandung?: string | null;
  status: StudentReconciliationStatus;
  diffs: StudentDiffItem[];
  matchedBy?: 'NIP' | 'NUPTK' | 'NIK' | 'NAMA' | null;
  dapodikRaw?: any;
  absentaRaw?: any;
}

export interface GtkStagingMeta {
  exists: boolean;
  savedAt: string | null;
  totalGtk: number;
  npsn: string | null;
  host: string | null;
  fileSizeBytes: number;
  storageDriver?: 's3' | 'local';
  storageKey?: string;
}

export interface GtkReconciliationReport {
  summary: {
    totalDapodik: number;
    totalAbsenta: number;
    matchCount: number;
    mismatchCount: number;
    dapodikOnlyCount: number;
    absentaOnlyCount: number;
  };
  lastCheckAt: string;
  cacheInfo: {
    isFromCache: boolean;
    cachedAt: string;
    totalCached: number;
    sourceMode: 'LIVE' | 'STAGING';
    fallbackReason?: string;
  };
  stagingMeta?: GtkStagingMeta;
  gtkList: ReconciledGtk[];
}

export interface SyncGtkPayload {
  action: 'UPDATE_SELECTED' | 'IMPORT_SELECTED';
  fields_to_update?: string[];
  gtkList: Array<{
    absentaId?: string;
    nama: string;
    nip?: string | null;
    nuptk?: string | null;
    nik?: string | null;
    jenis_kelamin?: string | null;
    tempat_lahir?: string | null;
    tanggal_lahir?: string | null;
    status_kepegawaian?: string | null;
    jenis_ptk?: string | null;
    jabatan?: string | null;
    tmt_guru?: string | null;
    agama?: string | null;
    no_hp?: string | null;
    email?: string | null;
    alamat?: string | null;
    pendidikan_terakhir?: string | null;
    pangkat_golongan?: string | null;
    nama_ibu_kandung?: string | null;
  }>;
}

const cleanDigits = (val?: string | null): string => String(val || '').replace(/\D/g, '');

const normalizeDateStr = (val?: string | Date | null): string | null => {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString().split('T')[0];
  }
  const s = String(val).trim();
  if (!s) return null;
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().split('T')[0];
};

const normalizeGender = (val?: string | null): string => {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'L' || s.startsWith('LAKI')) return 'L';
  if (s === 'P' || s.startsWith('PEREMPUAN') || s.startsWith('WANITA')) return 'P';
  return s;
};

/**
 * Normalisasi nama GTK untuk pencocokan: menghapus gelar depan/belakang umum di Indonesia
 * (mis. "Drs. Asep Suryana, S.Pd., M.Pd." -> "asep suryana") agar cocok dengan nama Dapodik.
 */
const normalizeGtkNameForMatch = (raw?: string | null): string => {
  if (!raw) return '';
  let s = String(raw).toLowerCase();
  // Hapus gelar belakang setelah koma (mis. ", s.pd., m.pd.")
  s = s.replace(/,.*$/g, '');
  // Hapus gelar depan umum
  s = s.replace(/\b(prof|dr|drs|dra|ir|h|hj|kh|ust|ustadz|ns|apt)\b\.?/gi, ' ');
  // Hapus gelar belakang tanpa koma
  s = s.replace(/\b(s\.?\s?pd\.?i?|s\.?\s?t|s\.?\s?kom|s\.?\s?ag|s\.?\s?e|s\.?\s?si|s\.?\s?sos|s\.?\s?h|s\.?\s?psi|m\.?\s?pd\.?i?|m\.?\s?m|m\.?\s?si|m\.?\s?t|m\.?\s?kom|a\.?\s?md\.?\s?t?|gr)\b\.?/gi, ' ');
  return s.replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
};

const classifyJenisPtk = (dapodikJenis?: string | null): 'PENDIDIK' | 'TENAGA_KEPENDIDIKAN' => {
  const s = String(dapodikJenis || '').trim().toLowerCase();
  if (!s || /(guru|kepala\s*sekolah|pendidik|tutor|instruktur|pamong)/i.test(s)) {
    return 'PENDIDIK';
  }
  return 'TENAGA_KEPENDIDIKAN';
};

export class DapodikGtkService {
  private static gtkCache = new Map<
    string,
    { fetchedAt: Date; rows: any[]; npsn: string; host: string }
  >();

  private static getStagingKey(tenantId: string): string {
    const safeTenant = tenantId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return `storage/dapodik/staging_gtk_${safeTenant}.json`;
  }

  static async saveStagingSnapshot(
    tenantId: string,
    rows: any[],
    npsn: string,
    host: string
  ): Promise<void> {
    try {
      const key = this.getStagingKey(tenantId);
      const payload = {
        tenantId,
        savedAt: new Date().toISOString(),
        npsn,
        host,
        totalGtk: rows.length,
        rows,
      };
      await storageService.uploadBuffer(key, Buffer.from(JSON.stringify(payload), 'utf-8'), {
        contentType: 'application/json',
      });
    } catch (err) {
      console.error('[DapodikGtkService] Gagal menyimpan staging snapshot GTK:', err);
    }
  }

  static async loadStagingSnapshot(
    tenantId: string
  ): Promise<{ savedAt: Date; rows: any[]; npsn: string; host: string; fileSizeBytes: number } | null> {
    try {
      const key = this.getStagingKey(tenantId);
      if (!(await storageService.exists(key))) return null;
      const buf = await storageService.readFileBuffer(key);
      const parsed = JSON.parse(buf.toString('utf-8'));
      if (!parsed || !Array.isArray(parsed.rows)) return null;
      return {
        savedAt: new Date(parsed.savedAt || Date.now()),
        rows: parsed.rows,
        npsn: parsed.npsn || '',
        host: parsed.host || '',
        fileSizeBytes: buf.byteLength,
      };
    } catch {
      return null;
    }
  }

  static async getStagingMeta(tenantId: string): Promise<GtkStagingMeta> {
    const key = this.getStagingKey(tenantId);
    const snap = await this.loadStagingSnapshot(tenantId);
    if (!snap) {
      return {
        exists: false,
        savedAt: null,
        totalGtk: 0,
        npsn: null,
        host: null,
        fileSizeBytes: 0,
        storageDriver: storageService.getDriverName(),
        storageKey: key,
      };
    }
    return {
      exists: true,
      savedAt: snap.savedAt.toISOString(),
      totalGtk: snap.rows.length,
      npsn: snap.npsn,
      host: snap.host,
      fileSizeBytes: snap.fileSizeBytes,
      storageDriver: storageService.getDriverName(),
      storageKey: key,
    };
  }

  static async clearStagingSnapshot(tenantId: string): Promise<void> {
    this.gtkCache.delete(tenantId);
    try {
      const key = this.getStagingKey(tenantId);
      if (await storageService.exists(key)) {
        await storageService.delete(key);
      }
    } catch {
      // ignore
    }
  }

  private parseDapodikPayload(raw: any, httpStatus: number): any {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) throw new Error(`Dapodik mengembalikan respons kosong (HTTP ${httpStatus}).`);
      try {
        return JSON.parse(trimmed);
      } catch {
        throw new Error(`Respons WebService Dapodik bukan JSON valid (HTTP ${httpStatus}).`);
      }
    }
    return raw;
  }

  private async fetchLiveGtkRows(
    tenantId: string,
    cleanHost: string,
    cleanNpsn: string,
    cleanToken: string
  ): Promise<{ rows: any[]; fetchedAt: Date }> {
    const gtkUrl = `${cleanHost}/WebService/getGtk?npsn=${cleanNpsn}`;
    const response = await axios.get(gtkUrl, {
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        Accept: 'application/json',
      },
      timeout: 20000,
    });

    const parsed = this.parseDapodikPayload(response.data, response.status);
    let rows: any[];
    if (parsed && Array.isArray(parsed.rows)) {
      rows = parsed.rows;
    } else if (Array.isArray(parsed)) {
      rows = parsed;
    } else if (parsed && Array.isArray(parsed.data)) {
      rows = parsed.data;
    } else {
      throw new Error(
        'Web Service Dapodik tidak mengembalikan daftar GTK (/WebService/getGtk tidak memuat array rows/data).'
      );
    }

    const fetchedAt = new Date();
    if (rows.length > 0) {
      DapodikGtkService.gtkCache.set(tenantId, {
        fetchedAt,
        rows,
        npsn: cleanNpsn,
        host: cleanHost,
      });
      await DapodikGtkService.saveStagingSnapshot(tenantId, rows, cleanNpsn, cleanHost);
    }

    return { rows, fetchedAt };
  }

  async compareGtk(
    tenantId: string,
    forceRefresh = false,
    sourceMode: 'LIVE' | 'STAGING' = 'STAGING'
  ): Promise<GtkReconciliationReport> {
    const config = await prisma.dapodikConfig.findUnique({ where: { tenant_id: tenantId } });
    if (!config || !config.dapodik_host || !config.npsn || !config.api_token) {
      throw new Error('Integrasi Dapodik belum dikonfigurasi. Simpan Host, NPSN, dan Token terlebih dahulu.');
    }

    const cleanHost = config.dapodik_host.trim().replace(/\/+$/, '');
    const cleanNpsn = config.npsn.trim();
    const cleanToken = config.api_token.trim();

    let dapodikRows: any[] = [];
    let isFromCache = false;
    let cachedAt = new Date();
    let effectiveMode: 'LIVE' | 'STAGING' = sourceMode;
    let fallbackReason: string | undefined;

    if (sourceMode === 'STAGING' && !forceRefresh) {
      const mem = DapodikGtkService.gtkCache.get(tenantId);
      if (mem && mem.rows.length > 0 && mem.npsn === cleanNpsn) {
        dapodikRows = mem.rows;
        isFromCache = true;
        cachedAt = mem.fetchedAt;
      } else {
        const snap = await DapodikGtkService.loadStagingSnapshot(tenantId);
        if (snap && snap.rows.length > 0) {
          dapodikRows = snap.rows;
          isFromCache = true;
          cachedAt = snap.savedAt;
          DapodikGtkService.gtkCache.set(tenantId, {
            fetchedAt: snap.savedAt,
            rows: snap.rows,
            npsn: snap.npsn || cleanNpsn,
            host: snap.host || cleanHost,
          });
        } else {
          const live = await this.fetchLiveGtkRows(tenantId, cleanHost, cleanNpsn, cleanToken);
          dapodikRows = live.rows;
          cachedAt = live.fetchedAt;
          effectiveMode = 'LIVE';
        }
      }
    } else {
      try {
        const live = await this.fetchLiveGtkRows(tenantId, cleanHost, cleanNpsn, cleanToken);
        dapodikRows = live.rows;
        cachedAt = live.fetchedAt;
        effectiveMode = 'LIVE';
      } catch (err: any) {
        if (forceRefresh) throw err;
        const snap = await DapodikGtkService.loadStagingSnapshot(tenantId);
        if (snap && snap.rows.length > 0) {
          dapodikRows = snap.rows;
          isFromCache = true;
          cachedAt = snap.savedAt;
          effectiveMode = 'STAGING';
          fallbackReason = err?.message || 'Koneksi Dapodik tidak terjangkau, menggunakan snapshot Staging.';
        } else {
          throw err;
        }
      }
    }

    // Ambil seluruh data Guru & Staf Absenta di tenant ini
    const absentaGurus: any[] = await prisma.guru.findMany({
      where: { tenant_id: tenantId },
      include: {
        User: { select: { email: true } },
      },
      orderBy: { nama_guru: 'asc' },
    });

    // Index pencarian cepat Absenta Guru (NIP -> NUPTK -> NIK -> Normalized Name)
    const byNip = new Map<string, any>();
    const byNuptk = new Map<string, any>();
    const byNik = new Map<string, any>();
    const byName = new Map<string, any>();

    for (const g of absentaGurus) {
      const dNip = cleanDigits(g.nip);
      if (dNip.length >= 10) byNip.set(dNip, g);
      const dNuptk = cleanDigits(g.nuptk);
      if (dNuptk.length >= 10) byNuptk.set(dNuptk, g);
      const dNik = cleanDigits(g.nik);
      if (dNik.length >= 12) byNik.set(dNik, g);
      const nName = normalizeGtkNameForMatch(g.nama_guru);
      if (nName && !byName.has(nName)) byName.set(nName, g);
    }

    const matchedAbsentaIds = new Set<string>();
    const gtkList: ReconciledGtk[] = [];
    let matchCount = 0;
    let mismatchCount = 0;
    let dapodikOnlyCount = 0;

    for (const row of dapodikRows) {
      const dNama = String(row.nama || '').trim();
      if (!dNama) continue;

      const dNip = cleanDigits(row.nip) || null;
      const dNuptk = cleanDigits(row.nuptk) || null;
      const dNik = cleanDigits(row.nik) || null;
      const dGender = normalizeGender(row.jenis_kelamin);
      const dTempatLahir = String(row.tempat_lahir || '').trim() || null;
      const dTglLahir = normalizeDateStr(row.tanggal_lahir);
      const dStatusKepeg = String(row.status_kepegawaian_id_str || row.status_kepegawaian || '').trim() || null;
      const dJenisPtkStr = String(row.jenis_ptk_id_str || row.jenis_ptk || '').trim() || null;
      const dJenisPtk = classifyJenisPtk(dJenisPtkStr);
      const dJabatan = String(row.jabatan_ptk_id_str || row.jabatan_ptk || dJenisPtkStr || '').trim() || null;
      const dTmtGuru = normalizeDateStr(row.tanggal_surat_tugas || row.tmt_pengangkatan);
      const dAgama = String(row.agama_id_str || row.agama || '').trim() || null;
      const dNoHp = String(row.no_hp || row.nomor_telepon_seluler || row.no_telepon_rumah || '').trim() || null;
      const dEmail = String(row.email || '').trim().toLowerCase() || null;
      const dAlamat = String(row.alamat_jalan || row.alamat || '').trim() || null;
      const dPendidikan = String(row.pendidikan_terakhir || '').trim() || null;
      const dPangkat = String(row.pangkat_golongan_terakhir || row.pangkat_golongan || '').trim() || null;
      const dNamaIbu = String(row.nama_ibu_kandung || '').trim() || null;

      let matched: any;
      let matchedBy: ReconciledGtk['matchedBy'] = null;

      if (dNip && dNip.length >= 10 && byNip.has(dNip)) {
        matched = byNip.get(dNip);
        matchedBy = 'NIP';
      } else if (dNuptk && dNuptk.length >= 10 && byNuptk.has(dNuptk)) {
        matched = byNuptk.get(dNuptk);
        matchedBy = 'NUPTK';
      } else if (dNik && dNik.length >= 12 && byNik.has(dNik)) {
        matched = byNik.get(dNik);
        matchedBy = 'NIK';
      } else {
        const normName = normalizeGtkNameForMatch(dNama);
        if (normName && byName.has(normName)) {
          matched = byName.get(normName);
          matchedBy = 'NAMA';
        }
      }

      if (!matched) {
        dapodikOnlyCount++;
        gtkList.push({
          id: String(row.ptk_id || dNip || dNuptk || dNik || dNama),
          nip: dNip,
          nuptk: dNuptk,
          nik: dNik,
          nama: dNama,
          jenis_kelamin: dGender || 'L',
          tempat_lahir: dTempatLahir,
          tanggal_lahir: dTglLahir,
          status_kepegawaian: dStatusKepeg,
          jenis_ptk_dapodik: dJenisPtkStr,
          jenis_ptk: dJenisPtk,
          jabatan: dJabatan,
          tmt_guru: dTmtGuru,
          agama: dAgama,
          no_hp: dNoHp,
          email: dEmail,
          alamat: dAlamat,
          pendidikan_terakhir: dPendidikan,
          pangkat_golongan: dPangkat,
          nama_ibu_kandung: dNamaIbu,
          status: 'DAPODIK_ONLY',
          diffs: [],
          matchedBy: null,
          dapodikRaw: row,
        });
        continue;
      }

      matchedAbsentaIds.add(matched.id);

      const diffs: StudentDiffItem[] = [];
      const aNip = cleanDigits(matched.nip);
      const aNuptk = cleanDigits(matched.nuptk);
      const aNik = cleanDigits(matched.nik);
      const aGender = normalizeGender(matched.jenis_kelamin);
      const aTglLahir = normalizeDateStr(matched.tanggal_lahir);
      const aTempatLahir = (matched.tempat_lahir || '').trim();
      const aStatusKepeg = (matched.status_kepegawaian || '').trim();
      const aAgama = (matched.agama || '').trim();
      const aJenisPtk = matched.jenis_ptk === 'TENAGA_KEPENDIDIKAN' ? 'TENAGA_KEPENDIDIKAN' : 'PENDIDIK';
      const aJabatan = (matched.jabatan || '').trim();
      const aPendidikan = (matched.pendidikan_terakhir || '').trim();
      const aPangkat = (matched.pangkat_golongan || '').trim();
      const aTmtGuru = normalizeDateStr(matched.tmt_guru);

      if (dNip && dNip !== aNip) {
        diffs.push({ field: 'nip', label: 'NIP', dapodikValue: dNip, absentaValue: matched.nip || null });
      }
      if (dNuptk && dNuptk !== aNuptk) {
        diffs.push({ field: 'nuptk', label: 'NUPTK', dapodikValue: dNuptk, absentaValue: matched.nuptk || null });
      }
      if (dNik && dNik !== aNik) {
        diffs.push({ field: 'nik', label: 'NIK', dapodikValue: dNik, absentaValue: matched.nik || null });
      }
      if (dGender && dGender !== aGender) {
        diffs.push({ field: 'jenis_kelamin', label: 'Jenis Kelamin', dapodikValue: dGender, absentaValue: matched.jenis_kelamin || null });
      }
      if (dTglLahir && dTglLahir !== aTglLahir) {
        diffs.push({ field: 'tanggal_lahir', label: 'Tanggal Lahir', dapodikValue: dTglLahir, absentaValue: aTglLahir });
      }
      if (dTempatLahir && dTempatLahir.toLowerCase() !== aTempatLahir.toLowerCase()) {
        diffs.push({ field: 'tempat_lahir', label: 'Tempat Lahir', dapodikValue: dTempatLahir, absentaValue: matched.tempat_lahir || null });
      }
      if (dAgama && dAgama.toLowerCase() !== aAgama.toLowerCase()) {
        diffs.push({ field: 'agama', label: 'Agama', dapodikValue: dAgama, absentaValue: matched.agama || null });
      }
      if (dStatusKepeg && dStatusKepeg.toLowerCase() !== aStatusKepeg.toLowerCase()) {
        diffs.push({ field: 'status_kepegawaian', label: 'Status Kepegawaian', dapodikValue: dStatusKepeg, absentaValue: matched.status_kepegawaian || null });
      }
      if (dJenisPtkStr && dJenisPtk !== aJenisPtk) {
        diffs.push({ field: 'jenis_ptk', label: 'Jenis PTK', dapodikValue: dJenisPtk, absentaValue: aJenisPtk });
      }
      if (dJabatan && dJabatan.toLowerCase() !== aJabatan.toLowerCase()) {
        diffs.push({ field: 'jabatan', label: 'Jabatan PTK', dapodikValue: dJabatan, absentaValue: matched.jabatan || null });
      }
      if (dPendidikan && dPendidikan.toLowerCase() !== aPendidikan.toLowerCase()) {
        diffs.push({ field: 'pendidikan_terakhir', label: 'Pendidikan Terakhir', dapodikValue: dPendidikan, absentaValue: matched.pendidikan_terakhir || null });
      }
      if (dPangkat && dPangkat.toLowerCase() !== aPangkat.toLowerCase()) {
        diffs.push({ field: 'pangkat_golongan', label: 'Pangkat / Golongan', dapodikValue: dPangkat, absentaValue: matched.pangkat_golongan || null });
      }
      if (dTmtGuru && dTmtGuru !== aTmtGuru) {
        diffs.push({ field: 'tmt_guru', label: 'TMT Tugas', dapodikValue: dTmtGuru, absentaValue: matched.tmt_guru || null });
      }

      const status: StudentReconciliationStatus = diffs.length > 0 ? 'MISMATCH' : 'MATCH';
      if (status === 'MATCH') matchCount++;
      else mismatchCount++;

      gtkList.push({
        id: matched.id,
        absentaId: matched.id,
        nip: dNip || matched.nip || null,
        nuptk: dNuptk || matched.nuptk || null,
        nik: dNik || matched.nik || null,
        nama: matched.nama_guru,
        jenis_kelamin: dGender || aGender || 'L',
        tempat_lahir: dTempatLahir || matched.tempat_lahir || null,
        tanggal_lahir: dTglLahir || aTglLahir || null,
        status_kepegawaian: dStatusKepeg || matched.status_kepegawaian || null,
        jenis_ptk_dapodik: dJenisPtkStr || matched.jabatan || null,
        jenis_ptk: dJenisPtk,
        jabatan: dJabatan || matched.jabatan || null,
        tmt_guru: dTmtGuru || aTmtGuru || null,
        agama: dAgama || matched.agama || null,
        no_hp: dNoHp || matched.no_hp || null,
        email: dEmail || matched.User?.email || null,
        alamat: dAlamat || matched.alamat || null,
        pendidikan_terakhir: dPendidikan || matched.pendidikan_terakhir || null,
        pangkat_golongan: dPangkat || matched.pangkat_golongan || null,
        nama_ibu_kandung: dNamaIbu || matched.nama_ibu_kandung || null,
        status,
        diffs,
        matchedBy,
        dapodikRaw: row,
        absentaRaw: {
          id: matched.id,
          nama_guru: matched.nama_guru,
          nip: matched.nip,
          nuptk: matched.nuptk,
          nik: matched.nik,
          jenis_kelamin: matched.jenis_kelamin,
          tempat_lahir: matched.tempat_lahir,
          tanggal_lahir: aTglLahir,
          status_kepegawaian: matched.status_kepegawaian,
          jenis_ptk: matched.jenis_ptk,
          jabatan: matched.jabatan,
          no_hp: matched.no_hp,
          email: matched.User?.email || null,
        },
      });
    }

    // GTK yang hanya ada di Absenta (belum/tidak ada di Dapodik)
    let absentaOnlyCount = 0;
    for (const g of absentaGurus) {
      if (matchedAbsentaIds.has(g.id)) continue;
      absentaOnlyCount++;
      gtkList.push({
        id: g.id,
        nip: g.nip || null,
        nuptk: g.nuptk || null,
        nik: g.nik || null,
        nama: g.nama_guru,
        jenis_kelamin: normalizeGender(g.jenis_kelamin) || 'L',
        tempat_lahir: g.tempat_lahir || null,
        tanggal_lahir: normalizeDateStr(g.tanggal_lahir),
        status_kepegawaian: g.status_kepegawaian || null,
        jenis_ptk_dapodik: g.jabatan || g.jenis_ptk || null,
        jenis_ptk: g.jenis_ptk === 'TENAGA_KEPENDIDIKAN' ? 'TENAGA_KEPENDIDIKAN' : 'PENDIDIK',
        agama: g.agama || null,
        no_hp: g.no_hp || null,
        email: g.User?.email || null,
        alamat: g.alamat || null,
        status: 'ABSENTA_ONLY',
        diffs: [],
        matchedBy: null,
        absentaRaw: {
          id: g.id,
          nama_guru: g.nama_guru,
          nip: g.nip,
          nuptk: g.nuptk,
          nik: g.nik,
          status_kepegawaian: g.status_kepegawaian,
          jenis_ptk: g.jenis_ptk,
          jabatan: g.jabatan,
        },
      });
    }

    const stagingMeta = await DapodikGtkService.getStagingMeta(tenantId);

    return {
      summary: {
        totalDapodik: dapodikRows.length,
        totalAbsenta: absentaGurus.length,
        matchCount,
        mismatchCount,
        dapodikOnlyCount,
        absentaOnlyCount,
      },
      lastCheckAt: new Date().toISOString(),
      cacheInfo: {
        isFromCache,
        cachedAt: cachedAt.toISOString(),
        totalCached: dapodikRows.length,
        sourceMode: effectiveMode,
        fallbackReason,
      },
      stagingMeta,
      gtkList,
    };
  }

  async syncGtk(
    tenantId: string,
    payload: SyncGtkPayload,
    actor?: { userId?: string; org?: any }
  ): Promise<{
    success: boolean;
    message: string;
    updatedCount: number;
    importedCount: number;
    errors: string[];
  }> {
    let updatedCount = 0;
    let importedCount = 0;
    const errors: string[] = [];

    const allowedFields =
      Array.isArray(payload.fields_to_update) && payload.fields_to_update.length > 0
        ? new Set(payload.fields_to_update)
        : null;

    const shouldUpdate = (field: string) => !allowedFields || allowedFields.has(field);

    for (const item of payload.gtkList || []) {
      try {
        if (payload.action === 'UPDATE_SELECTED') {
          if (!item.absentaId) {
            errors.push(`${item.nama}: ID Guru Absenta tidak ditemukan`);
            continue;
          }
          const existing = await prisma.guru.findFirst({
            where: { id: item.absentaId, tenant_id: tenantId },
          });
          if (!existing) {
            errors.push(`${item.nama}: Data guru tidak ditemukan di Absenta`);
            continue;
          }

          const updateData: Record<string, any> = {};
          if (shouldUpdate('nama') && item.nama) updateData.nama_guru = String(item.nama).trim();
          if (shouldUpdate('nip') && item.nip) updateData.nip = String(item.nip).trim();
          if (shouldUpdate('nuptk') && item.nuptk) updateData.nuptk = String(item.nuptk).trim();
          if (shouldUpdate('nik') && item.nik) updateData.nik = String(item.nik).trim();
          if (shouldUpdate('jenis_kelamin') && item.jenis_kelamin) {
            updateData.jenis_kelamin = normalizeGender(item.jenis_kelamin);
          }
          if (shouldUpdate('tempat_lahir') && item.tempat_lahir) {
            updateData.tempat_lahir = String(item.tempat_lahir).trim();
          }
          if (shouldUpdate('tanggal_lahir') && item.tanggal_lahir) {
            const d = new Date(item.tanggal_lahir);
            if (!Number.isNaN(d.getTime())) updateData.tanggal_lahir = d;
          }
          if (shouldUpdate('status_kepegawaian') && item.status_kepegawaian) {
            updateData.status_kepegawaian = String(item.status_kepegawaian).trim();
          }
          if (shouldUpdate('jenis_ptk') && item.jenis_ptk) {
            updateData.jenis_ptk = classifyJenisPtk(item.jenis_ptk);
          }
          if (shouldUpdate('jabatan') && item.jabatan) {
            updateData.jabatan = String(item.jabatan).trim();
          }
          if (shouldUpdate('tmt_guru') && item.tmt_guru) {
            updateData.tmt_guru = String(item.tmt_guru).trim();
          }
          if (shouldUpdate('agama') && item.agama) updateData.agama = String(item.agama).trim();
          if (shouldUpdate('no_hp') && item.no_hp) {
            updateData.no_hp = normalizePhone(String(item.no_hp));
          }
          if (shouldUpdate('alamat') && item.alamat) updateData.alamat = String(item.alamat).trim();
          if (shouldUpdate('pendidikan_terakhir') && item.pendidikan_terakhir) {
            updateData.pendidikan_terakhir = String(item.pendidikan_terakhir).trim();
          }
          if (shouldUpdate('pangkat_golongan') && item.pangkat_golongan) {
            updateData.pangkat_golongan = String(item.pangkat_golongan).trim();
          }
          if (shouldUpdate('nama_ibu_kandung') && item.nama_ibu_kandung) {
            updateData.nama_ibu_kandung = String(item.nama_ibu_kandung).trim();
          }

          if (Object.keys(updateData).length > 0) {
            await prisma.guru.update({
              where: { id: existing.id },
              data: updateData,
            });
            updatedCount++;
          }
        } else if (payload.action === 'IMPORT_SELECTED') {
          await createGuruCommand(
            {
              nama_guru: item.nama.trim(),
              nip: item.nip ? String(item.nip).trim() : undefined,
              nuptk: item.nuptk ? String(item.nuptk).trim() : undefined,
              nik: item.nik ? String(item.nik).trim() : undefined,
              jenis_kelamin: normalizeGender(item.jenis_kelamin) || 'L',
              tempat_lahir: item.tempat_lahir || undefined,
              tanggal_lahir: item.tanggal_lahir || undefined,
              status_kepegawaian: item.status_kepegawaian || undefined,
              jenis_ptk: classifyJenisPtk(item.jenis_ptk || item.jabatan),
              jabatan: item.jabatan || undefined,
              tmt_guru: item.tmt_guru || undefined,
              agama: item.agama || undefined,
              no_hp: item.no_hp || undefined,
              email: item.email || undefined,
              alamat: item.alamat || undefined,
              pendidikan_terakhir: item.pendidikan_terakhir || undefined,
              pangkat_golongan: item.pangkat_golongan || undefined,
              nama_ibu_kandung: item.nama_ibu_kandung || undefined,
            } as any,
            {
              tenantId,
              userId: actor?.userId || 'system',
              role: 'ADMIN',
              org: actor?.org,
            } as any
          );
          importedCount++;
        }
      } catch (err: any) {
        errors.push(`${item.nama}: ${err?.message || 'Gagal diproses'}`);
      }
    }

    if (updatedCount > 0 || importedCount > 0) {
      await cacheInvalidationService.invalidateAcademicCache(tenantId).catch(() => {});
    }

    const totalDone = updatedCount + importedCount;
    return {
      success: totalDone > 0 || errors.length === 0,
      message:
        payload.action === 'IMPORT_SELECTED'
          ? `Berhasil mengimpor ${importedCount} GTK baru dari Dapodik${errors.length > 0 ? ` (${errors.length} gagal)` : ''}.`
          : `Berhasil memutakhirkan ${updatedCount} data GTK dari Dapodik${errors.length > 0 ? ` (${errors.length} gagal)` : ''}.`,
      updatedCount,
      importedCount,
      errors,
    };
  }
}

export const dapodikGtkService = new DapodikGtkService();
