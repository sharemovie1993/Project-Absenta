import crypto from 'crypto';
import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { STRUKTUR_CODES } from '@/config/organization-structure';

const SARAN_CACHE_TTL = 120; // 2 menit
const SARAN_PETUGAS_CACHE_TTL = 300; // 5 menit

export async function invalidateSaranCache(tenantId: string): Promise<void> {
  try {
    await Promise.all([
      cacheService.deletePattern(`saran:${tenantId}:*`),
      cacheService.deletePattern(`pkks:${tenantId}:*`),
      cacheService.deletePattern(`pub:*:${tenantId}*`),
    ]);
  } catch {
    // Abaikan kegagalan invalidasi cache agar mutasi tetap berhasil
  }
}
import { getRedisConnection } from '@/queue/redis';
import { waGatewayService } from '@/services/wa-gateway.service';
import { evaluateAntispam, notifyDisposisiSaran, notifyPetugasSaranBaru, resolveActivePeriode } from './saran-ops.service';
import {
  PKKS_D3_MAP,
  PKKS_D3_SUB_INDIKATORS,
  type PkksSubIndikatorCode,
} from '@/modules/pkks/constants/pkks-d3-indicators';

/**
 * Kotak Saran Digital (PKKS) — dinamis & dapat dikelola admin.
 * SSOT seluruh aturan: audiens, anonimitas, periode buka/tutup, form dinamis,
 * routing kategori → petugas, dan akses inbox.
 */

export const SARAN_AUDIENS = ['PUBLIK', 'SISWA', 'GURU', 'TENDIK', 'ORTU', 'ALUMNI'] as const;
export const SARAN_STATUS = ['BARU', 'DITELAAH', 'DIPROSES', 'SELESAI', 'DITOLAK'] as const;
export const SARAN_PRIORITAS = ['RENDAH', 'NORMAL', 'TINGGI'] as const;
export const SARAN_MODE_ANONIM = ['WAJIB_ANONIM', 'OPSIONAL', 'WAJIB_IDENTITAS'] as const;
export const SARAN_FIELD_TYPES = ['TEXT', 'TEXTAREA', 'SELECT', 'RADIO', 'CHECKBOX', 'RATING', 'NUMBER'] as const;

export type SaranAudiens = (typeof SARAN_AUDIENS)[number];
export type SaranFieldType = (typeof SARAN_FIELD_TYPES)[number];

export interface SaranFormOptionItem {
  kode: string;
  teks: string;
  gambar_url?: string | null;
}

export interface SaranFormField {
  key: string;
  label: string;
  description?: string | null;
  gambar_url?: string | null;
  type: SaranFieldType;
  required?: boolean;
  options?: string[];
  option_items?: SaranFormOptionItem[];
  scale_min_label?: string | null;
  scale_max_label?: string | null;
  placeholder?: string | null;
}

export class SaranError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface SaranActor {
  userId?: string;
  roleName?: string;
  nama?: string;
}

const MANAGER_ROLES = new Set([
  'ADMIN',
  'SUPERADMIN',
  'KEPALA_SEKOLAH',
  'KEPSEK',
  'HUMAS',
  'WAKA_HUMAS',
  STRUKTUR_CODES.TU_HUMAS,
]);

const MANAGER_POSITION_CODES: string[] = [
  STRUKTUR_CODES.KEPALA_SEKOLAH,
  STRUKTUR_CODES.TU_HUMAS,
  'HUMAS',
  'WAKA_HUMAS',
];

const POSITION_TO_UNIT_TUJUAN: Record<string, string[]> = {
  [STRUKTUR_CODES.KEPALA_SEKOLAH]: ['KEPALA_SEKOLAH', 'KEPSEK'],
  [STRUKTUR_CODES.KURIKULUM]: ['KURIKULUM'],
  [STRUKTUR_CODES.TU_KURIKULUM]: ['KURIKULUM'],
  WAKA_KURIKULUM: ['KURIKULUM'],
  [STRUKTUR_CODES.SARPRAS]: ['SARPRAS'],
  [STRUKTUR_CODES.TU_SARPRAS]: ['SARPRAS'],
  [STRUKTUR_CODES.TOOLMAN]: ['SARPRAS'],
  WAKA_SARPRAS: ['SARPRAS'],
  [STRUKTUR_CODES.BPBK]: ['BPBK', 'BPBK_SRA', 'BK'],
  KOORDINATOR_BK: ['BPBK', 'BPBK_SRA', 'BK'],
  [STRUKTUR_CODES.KESISWAAN]: ['KESISWAAN', 'GERBANG'],
  [STRUKTUR_CODES.TU_KESISWAAN]: ['KESISWAAN', 'TU'],
  [STRUKTUR_CODES.PEMBINA_ESKUL]: ['KESISWAAN'],
  [STRUKTUR_CODES.KETUA_PEMBINA_TARUNA]: ['KESISWAAN'],
  [STRUKTUR_CODES.PEMBINA_TARUNA]: ['KESISWAAN'],
  WAKA_KESISWAAN: ['KESISWAAN', 'GERBANG'],
  [STRUKTUR_CODES.GERBANG]: ['GERBANG', 'KESISWAAN'],
  [STRUKTUR_CODES.HUBIN]: ['HUBIN', 'HUMAS', 'BKK'],
  [STRUKTUR_CODES.TU_HUMAS]: ['HUBIN', 'HUMAS'],
  WAKA_HUBIN: ['HUBIN', 'HUMAS', 'BKK'],
  [STRUKTUR_CODES.BKK]: ['BKK', 'HUBIN'],
  [STRUKTUR_CODES.KAPROG]: ['KAPROG', 'KABENG'],
  [STRUKTUR_CODES.KABENG]: ['KAPROG', 'KABENG'],
  [STRUKTUR_CODES.TU_IT]: ['TU_IT'],
  [STRUKTUR_CODES.TU_PERPUSTAKAAN]: ['TU_PERPUSTAKAAN'],
  [STRUKTUR_CODES.TU]: ['TU'],
  [STRUKTUR_CODES.TU_KEPALA]: ['TU', 'TU_KEUANGAN', 'TU_PERPUSTAKAAN', 'TU_IT', 'TU_LAYANAN_KHUSUS'],
  [STRUKTUR_CODES.TU_PERSURATAN]: ['TU'],
  [STRUKTUR_CODES.TU_KEPEGAWAIAN]: ['TU'],
  [STRUKTUR_CODES.TU_KEUANGAN]: ['TU_KEUANGAN', 'TU'],
  [STRUKTUR_CODES.BENDAHARA_BOS]: ['TU_KEUANGAN'],
  [STRUKTUR_CODES.BENDAHARA_BOPD]: ['TU_KEUANGAN'],
  [STRUKTUR_CODES.TU_LAYANAN_KHUSUS]: ['TU_LAYANAN_KHUSUS', 'SARPRAS'],
  [STRUKTUR_CODES.KOORDINATOR_EKOLOGI]: ['TU_LAYANAN_KHUSUS', 'SARPRAS'],
  [STRUKTUR_CODES.PEMBINA_EKOLOGI]: ['TU_LAYANAN_KHUSUS', 'SARPRAS'],
  [STRUKTUR_CODES.KETUA_KOPERASI]: ['KOPERASI'],
  [STRUKTUR_CODES.BENDAHARA_KOPERASI]: ['KOPERASI'],
  [STRUKTUR_CODES.SEKRETARIS_KOPERASI]: ['KOPERASI'],
  [STRUKTUR_CODES.MANAJER_TOKO_KOPERASI]: ['KOPERASI'],
  [STRUKTUR_CODES.PENGAWAS_KOPERASI]: ['KOPERASI'],
  KOPERASI: ['KOPERASI'],
};

async function resolveActorUnitTargets(tenantId: string, actor: SaranActor): Promise<string[]> {
  const units = new Set<string>();
  const r = normRole(actor.roleName);
  if (r.includes('KEPALA_SEKOLAH') || r === 'KEPSEK') {
    units.add('KEPALA_SEKOLAH');
    units.add('KEPSEK');
  }
  if (r.includes('KURIKULUM')) units.add('KURIKULUM');
  if (r.includes('SARPRAS') || r === 'TOOLMAN') units.add('SARPRAS');
  if (r.includes('BPBK') || r === 'BK' || r === 'GURU_BK') {
    units.add('BPBK');
    units.add('BPBK_SRA');
    units.add('BK');
  }
  if (r.includes('KESISWAAN') || r.includes('TARUNA') || r === 'PEMBINA_ESKUL') {
    units.add('KESISWAAN');
    units.add('GERBANG');
  }
  if (r === 'GERBANG') units.add('GERBANG');
  if (r.includes('HUBIN') || r.includes('HUMAS')) {
    units.add('HUBIN');
    units.add('HUMAS');
    units.add('BKK');
  }
  if (r.includes('BKK')) units.add('BKK');
  if (r.includes('KAPROG') || r.includes('KABENG')) {
    units.add('KAPROG');
    units.add('KABENG');
  }
  if (r.includes('KOPERASI')) units.add('KOPERASI');
  if (r.includes('PERPUSTAKAAN')) units.add('TU_PERPUSTAKAAN');
  if (r === 'TU_IT') units.add('TU_IT');
  if (r.includes('BENDAHARA') || r === 'TU_KEUANGAN') units.add('TU_KEUANGAN');
  if (r === 'TU' || r.startsWith('TU_') || r === 'TATA_USAHA') units.add('TU');

  if (actor.userId) {
    const assignments = await prisma.organizationalAssignment
      .findMany({
        where: { tenant_id: tenantId, user_id: actor.userId, is_active: true },
        include: { Position: { select: { code: true } } },
      })
      .catch(() => []);
    assignments.forEach((a) => {
      const code = String(a.Position?.code || '').toUpperCase();
      const mapped = POSITION_TO_UNIT_TUJUAN[code];
      if (mapped) mapped.forEach((u) => units.add(u));
    });
  }
  return Array.from(units);
}

function normRole(role?: string): string {
  return String(role || '').toUpperCase();
}

/** Pemetaan peran akun → audiens kotak. */
export function resolveAudiensFromRole(role?: string): SaranAudiens {
  const r = normRole(role);
  if (r === 'SISWA') return 'SISWA';
  if (r === 'ORANG_TUA' || r === 'WALI_MURID' || r === 'ORTU') return 'ORTU';
  if (r === 'ALUMNI') return 'ALUMNI';
  if (r.includes('GURU') || r === 'WALI_KELAS' || r === 'KAPROG' || r === 'KAPRODI') return 'GURU';
  return 'TENDIK';
}

export async function isSaranManager(tenantId: string, actor: SaranActor): Promise<boolean> {
  if (MANAGER_ROLES.has(normRole(actor.roleName))) return true;
  if (!actor.userId) return false;
  const assignment = await prisma.organizationalAssignment
    .findFirst({
      where: {
        tenant_id: tenantId,
        user_id: actor.userId,
        is_active: true,
        Position: { code: { in: MANAGER_POSITION_CODES } },
      },
      select: { id: true },
    })
    .catch(() => null);
  return Boolean(assignment);
}

function slugify(input: string): string {
  return (
    String(input || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70) || 'kotak'
  );
}

function sanitizeText(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, max);
}

const CHOICE_CODES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const CHOICE_FIELD_TYPES = new Set<SaranFieldType>(['SELECT', 'RADIO', 'CHECKBOX']);

function resolveOptionLabel(opt: SaranFormOptionItem): string {
  return opt.teks || `Opsi ${opt.kode}`;
}

export function sanitizeFormSchema(raw: unknown): SaranFormField[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SaranFormField[] = [];
  raw.forEach((item: any, qIdx: number) => {
    const gambarUrl = sanitizeText(item?.gambar_url, 500) || null;
    const rawLabel = sanitizeText(item?.label, 600);
    const label = rawLabel || (gambarUrl ? `Pertanyaan #${qIdx + 1}` : '');
    if (!label) return;

    let key = slugify(String(item?.key || label)).replace(/-/g, '_').slice(0, 40) || `q_${qIdx + 1}`;
    while (seen.has(key)) key = `${key}_x`;
    seen.add(key);

    const type: SaranFieldType = SARAN_FIELD_TYPES.includes(item?.type) ? item.type : 'TEXT';
    const description = sanitizeText(item?.description, 300) || null;
    const placeholder = sanitizeText(item?.placeholder, 160) || null;
    const scaleMinLabel = type === 'RATING' ? sanitizeText(item?.scale_min_label, 60) || null : null;
    const scaleMaxLabel = type === 'RATING' ? sanitizeText(item?.scale_max_label, 60) || null : null;

    let optionItems: SaranFormOptionItem[] | undefined = undefined;
    let options: string[] | undefined = undefined;

    if (CHOICE_FIELD_TYPES.has(type)) {
      if (Array.isArray(item?.option_items) && item.option_items.length > 0) {
        const cleanedItems: SaranFormOptionItem[] = [];
        item.option_items.slice(0, 10).forEach((opt: any) => {
          const teks = sanitizeText(opt?.teks, 200);
          const optGambar = sanitizeText(opt?.gambar_url, 500) || null;
          if (!teks && !optGambar) return;
          const kode = CHOICE_CODES[cleanedItems.length] || String(cleanedItems.length + 1);
          cleanedItems.push({ kode, teks, gambar_url: optGambar });
        });
        if (cleanedItems.length > 0) {
          optionItems = cleanedItems;
          options = cleanedItems.map(resolveOptionLabel);
        }
      } else if (Array.isArray(item?.options)) {
        const cleanedOpts = item.options
          .map((o: unknown) => sanitizeText(o, 200))
          .filter(Boolean)
          .slice(0, 30);
        if (cleanedOpts.length > 0) {
          options = cleanedOpts;
          optionItems = cleanedOpts.slice(0, 10).map((teks: string, idx: number) => ({
            kode: CHOICE_CODES[idx] || String(idx + 1),
            teks,
            gambar_url: null,
          }));
        }
      }
    }

    out.push({
      key,
      label,
      description,
      gambar_url: gambarUrl,
      type,
      required: Boolean(item?.required),
      options,
      option_items: optionItems,
      scale_min_label: scaleMinLabel,
      scale_max_label: scaleMaxLabel,
      placeholder,
    });
  });
  return out.slice(0, 40);
}

function buildAllowedOptionMap(f: SaranFormField): Map<string, string> {
  const map = new Map<string, string>();
  if (Array.isArray(f.option_items)) {
    f.option_items.forEach((opt) => {
      const canonical = resolveOptionLabel(opt);
      map.set(canonical, canonical);
      if (opt.kode) map.set(opt.kode, canonical);
      if (opt.teks) map.set(`${opt.kode}. ${opt.teks}`, canonical);
    });
  }
  if (Array.isArray(f.options)) {
    f.options.forEach((o) => {
      if (o) map.set(o, o);
    });
  }
  return map;
}

function validateJawaban(schema: SaranFormField[], jawaban: unknown): Record<string, string | number | string[]> {
  const src = (jawaban && typeof jawaban === 'object' ? jawaban : {}) as Record<string, unknown>;
  const result: Record<string, string | number | string[]> = {};
  for (const f of schema) {
    const raw = src[f.key];
    if (f.type === 'CHECKBOX') {
      const arrRaw = Array.isArray(raw)
        ? raw
        : typeof raw === 'string' && raw.trim()
          ? raw.split(',').map((s) => s.trim())
          : [];
      const cleaned = arrRaw.map((v) => sanitizeText(v, 200)).filter(Boolean);
      if (cleaned.length === 0) {
        if (f.required) throw new SaranError(`Pertanyaan "${f.label}" wajib dipilih minimal satu opsi.`);
        continue;
      }
      const allowedMap = buildAllowedOptionMap(f);
      if (allowedMap.size > 0) {
        const normalized: string[] = [];
        for (const v of cleaned) {
          const matched = allowedMap.get(v);
          if (!matched) throw new SaranError(`Pilihan pada "${f.label}" tidak valid.`);
          if (!normalized.includes(matched)) normalized.push(matched);
        }
        result[f.key] = normalized;
      } else {
        result[f.key] = Array.from(new Set(cleaned));
      }
      continue;
    }

    const empty = raw === undefined || raw === null || String(raw).trim() === '';
    if (empty) {
      if (f.required) throw new SaranError(`Kolom "${f.label}" wajib diisi.`);
      continue;
    }
    if (f.type === 'RATING') {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 5) throw new SaranError(`Kolom "${f.label}" harus bernilai 1–5.`);
      result[f.key] = n;
    } else if (f.type === 'NUMBER') {
      const n = Number(raw);
      if (Number.isNaN(n)) throw new SaranError(`Kolom "${f.label}" harus berupa angka.`);
      result[f.key] = n;
    } else if (f.type === 'SELECT' || f.type === 'RADIO') {
      const v = sanitizeText(raw, 200);
      const allowedMap = buildAllowedOptionMap(f);
      if (allowedMap.size > 0) {
        const matched = allowedMap.get(v);
        if (!matched) throw new SaranError(`Pilihan pada "${f.label}" tidak valid.`);
        result[f.key] = matched;
      } else {
        result[f.key] = v;
      }
    } else {
      result[f.key] = sanitizeText(raw, f.type === 'TEXTAREA' ? 2000 : 300);
    }
  }
  return result;
}

function pickAudiens(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw.map((a) => String(a).toUpperCase()) : [];
  const valid = list.filter((a) => (SARAN_AUDIENS as readonly string[]).includes(a));
  return valid.length > 0 ? Array.from(new Set(valid)) : ['PUBLIK'];
}

function parseDate(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

function kotakData(payload: any) {
  const mode = SARAN_MODE_ANONIM.includes(payload?.mode_anonim) ? payload.mode_anonim : 'OPSIONAL';
  return {
    nama: sanitizeText(payload?.nama, 150),
    deskripsi: sanitizeText(payload?.deskripsi, 1000) || null,
    ikon: sanitizeText(payload?.ikon, 40) || null,
    warna: sanitizeText(payload?.warna, 20) || null,
    is_active: payload?.is_active === undefined ? true : Boolean(payload.is_active),
    buka_pada: parseDate(payload?.buka_pada),
    tutup_pada: parseDate(payload?.tutup_pada),
    audiens: pickAudiens(payload?.audiens),
    mode_anonim: mode,
    izinkan_lampiran: Boolean(payload?.izinkan_lampiran),
    form_schema: sanitizeFormSchema(payload?.form_schema) as any,
    boleh_tayang_portal: Boolean(payload?.boleh_tayang_portal),
    batas_kirim_per_hari: Math.min(100, Math.max(1, Number(payload?.batas_kirim_per_hari) || 5)),
    notif_wa: Boolean(payload?.notif_wa),
    template_notif: sanitizeText(payload?.template_notif, 800) || null,
    sla_jam: Math.min(720, Math.max(1, Number(payload?.sla_jam) || 72)),
    ikat_periode: Boolean(payload?.ikat_periode),
    periode_label: sanitizeText(payload?.periode_label, 80) || null,
    urutan: Number(payload?.urutan) || 0,
  };
}

function isKotakOpen(k: { is_active: boolean; buka_pada: Date | null; tutup_pada: Date | null }, now = new Date()) {
  if (!k.is_active) return false;
  if (k.buka_pada && now < k.buka_pada) return false;
  if (k.tutup_pada && now > k.tutup_pada) return false;
  return true;
}

async function generateKode(): Promise<string> {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  for (let i = 0; i < 8; i++) {
    const code = `SRN-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const exists = await prisma.saranMasuk.findUnique({ where: { kode_tiket: code }, select: { id: true } });
    if (!exists) return code;
  }
  throw new SaranError('Gagal membuat nomor tiket. Coba lagi.', 500);
}

async function uniqueSlug(tenantId: string, base: string, ignoreId?: string): Promise<string> {
  let slug = slugify(base);
  let n = 1;
  for (;;) {
    const found = await prisma.saranKotak.findFirst({
      where: { tenant_id: tenantId, slug, ...(ignoreId ? { id: { not: ignoreId } } : {}) },
      select: { id: true },
    });
    if (!found) return slug;
    n += 1;
    slug = `${slugify(base).slice(0, 65)}-${n}`;
  }
}

async function overDailyLimit(kotakId: string, limit: number, key: string): Promise<boolean> {
  try {
    const redis = getRedisConnection() as any;
    if (!redis?.incr) return false;
    const day = new Date().toISOString().slice(0, 10);
    const redisKey = `saran:rl:${kotakId}:${day}:${crypto.createHash('sha256').update(key).digest('hex').slice(0, 24)}`;
    const count = await redis.incr(redisKey);
    if (count === 1) await redis.expire(redisKey, 86400);
    return count > limit;
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MANAJEMEN KOTAK (admin / pengelola)
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_KATEGORI = [
  // Grup 1: Pimpinan & Manajemen Sekolah
  { nama: 'Kebijakan Sekolah & Apresiasi Pimpinan', unit_tujuan: 'KEPALA_SEKOLAH' },
  { nama: 'Akademik & Pembelajaran', unit_tujuan: 'KURIKULUM' },
  { nama: 'Kesiswaan & Karakter', unit_tujuan: 'KESISWAAN' },
  { nama: 'Sarana & Prasarana', unit_tujuan: 'SARPRAS' },
  { nama: 'PKL, Kunjungan Industri & Dunia Kerja', unit_tujuan: 'HUBIN' },
  { nama: 'Layanan & Administrasi', unit_tujuan: 'TU' },
  // Grup 2: Unit Layanan, Jurusan & Operasional
  { nama: 'Bimbingan Konseling & Pengaduan (SRA)', unit_tujuan: 'BPBK_SRA' },
  { nama: 'Lowongan Kerja & Penelusuran Alumni (BKK)', unit_tujuan: 'BKK' },
  { nama: 'Bengkel, Lab & Praktik Kejuruan', unit_tujuan: 'KAPROG' },
  { nama: 'Jaringan WiFi, Lab Komputer & Ujian CBT', unit_tujuan: 'TU_IT' },
  { nama: 'Perpustakaan & Literasi Sekolah', unit_tujuan: 'TU_PERPUSTAKAAN' },
  { nama: 'Keuangan & Pembayaran Sekolah', unit_tujuan: 'TU_KEUANGAN' },
  { nama: 'Kantin, Koperasi & Kebersihan Lingkungan', unit_tujuan: 'KOPERASI' },
  { nama: 'Keamanan, Parkir & Tata Tertib Gerbang', unit_tujuan: 'GERBANG' },
  // Grup 3: Umum (Selalu Paling Bawah)
  { nama: 'Lainnya', unit_tujuan: 'HUMAS' },
];

const migratedTenants = new Set<string>();

async function migrateLegacySraReports(tenantId: string) {
  if (migratedTenants.has(tenantId)) return;
  migratedTenants.add(tenantId);
  try {
    const defaultKotak = await prisma.saranKotak.findFirst({
      where: { tenant_id: tenantId, slug: 'saran-umum' },
      select: { id: true },
    });
    if (!defaultKotak) return;
    const legacy = await prisma.bullyingReport.findMany({
      where: { tenant_id: tenantId, victim_name: { startsWith: '[SRA-' } },
      take: 500,
    });
    for (const r of legacy) {
      const m = /^\[(SRA-[A-Z0-9-]+)\]\s*(.*)$/i.exec(r.victim_name || '');
      if (!m) continue;
      const kode = m[1].toUpperCase();
      const sender = (m[2] || '').trim();
      const exists = await prisma.saranMasuk.findUnique({ where: { kode_tiket: kode }, select: { id: true } });
      if (exists) continue;
      const isAnon = /anonim/i.test(sender);
      await prisma.saranMasuk
        .create({
          data: {
            tenant_id: tenantId,
            kotak_id: defaultKotak.id,
            kode_tiket: kode,
            judul: (r.reporter_class || 'Aspirasi Publik').slice(0, 200),
            isi: r.details || '-',
            tipe_pengirim: 'UMUM',
            is_anonim: isAnon,
            nama_pengirim: isAnon ? null : sender.slice(0, 150) || null,
            status: r.status === 'SELESAI' ? 'SELESAI' : 'BARU',
            selesai_at: r.status === 'SELESAI' ? r.updated_at : null,
            created_at: r.incident_date,
          },
        })
        .catch(() => null);
    }
  } catch {
    // Non-blocking legacy bridge
  }
}

export async function ensureDefaultKotak(tenantId: string) {
  const count = await prisma.saranKotak.count({ where: { tenant_id: tenantId } });
  if (count === 0) {
    await prisma.saranKotak.create({
      data: {
        tenant_id: tenantId,
        slug: 'saran-umum',
        nama: 'Kotak Saran Umum',
        deskripsi: 'Sampaikan saran, kritik, dan aspirasi Anda untuk kemajuan sekolah.',
        ikon: 'MessageSquareHeart',
        warna: '#6366f1',
        audiens: ['PUBLIK'],
        mode_anonim: 'OPSIONAL',
        form_schema: [],
        Kategori: {
          create: DEFAULT_KATEGORI.map((k, i) => ({ tenant_id: tenantId, nama: k.nama, unit_tujuan: k.unit_tujuan, urutan: i })),
        },
      },
    });
  } else {
    // Sinkronkan kategori default yang belum ada pada kotak 'saran-umum' eksisting tanpa menimpa kategori kustom
    const defaultKotak = await prisma.saranKotak.findFirst({
      where: { tenant_id: tenantId, slug: 'saran-umum' },
      include: { Kategori: { select: { nama: true, urutan: true } } },
    });
    if (defaultKotak) {
      const existingNames = new Set(defaultKotak.Kategori.map((k) => k.nama.trim().toLowerCase()));
      const missing = DEFAULT_KATEGORI.filter((k) => !existingNames.has(k.nama.trim().toLowerCase()));
      if (missing.length > 0) {
        const baseUrutan = defaultKotak.Kategori.reduce((max, k) => Math.max(max, k.urutan), -1) + 1;
        await prisma.saranKategori.createMany({
          data: missing.map((k, idx) => ({
            tenant_id: tenantId,
            kotak_id: defaultKotak.id,
            nama: k.nama,
            unit_tujuan: k.unit_tujuan,
            urutan: k.nama.trim().toLowerCase() === 'lainnya' ? 999 : baseUrutan + idx,
          })),
        });
      }
      // Pastikan kategori "Lainnya" selalu berada di urutan paling bawah
      await prisma.saranKategori.updateMany({
        where: { tenant_id: tenantId, kotak_id: defaultKotak.id, nama: 'Lainnya', urutan: { lt: 999 } },
        data: { urutan: 999 },
      });
    }
  }
  await migrateLegacySraReports(tenantId);
}

export async function listPetugasOptions(tenantId: string) {
  const cacheKey = `saran:${tenantId}:petugas`;
  try {
    const cached = await cacheService.get<Array<{ id: string; nama: string; email: string; role: string }>>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  const users = await prisma.user.findMany({
    where: {
      tenant_id: tenantId,
      status: 'ACTIVE',
      Role: { name: { notIn: ['SISWA', 'ORANG_TUA', 'WALI_MURID', 'ALUMNI'] } },
    },
    select: {
      id: true,
      full_name: true,
      email: true,
      Role: { select: { name: true } },
    },
    orderBy: { full_name: 'asc' },
    take: 300,
  });
  const result = users.map((u) => ({
    id: u.id,
    nama: u.full_name || u.email,
    email: u.email,
    role: u.Role?.name || 'STAFF',
  }));
  try {
    await cacheService.set(cacheKey, result, SARAN_PETUGAS_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return result;
}

export async function hasInboxAccess(tenantId: string, actor: SaranActor): Promise<{ is_manager: boolean; can_access_inbox: boolean }> {
  const isManager = await isSaranManager(tenantId, actor);
  if (isManager) return { is_manager: true, can_access_inbox: true };
  if (!actor.userId) return { is_manager: false, can_access_inbox: false };
  const [pCount, kCount, dCount, unitTargets] = await Promise.all([
    prisma.saranPetugas.count({ where: { tenant_id: tenantId, user_id: actor.userId } }),
    prisma.saranKategori.count({ where: { tenant_id: tenantId, petugas_user_id: actor.userId } }),
    prisma.saranMasuk.count({ where: { tenant_id: tenantId, ditugaskan_ke: actor.userId } }),
    resolveActorUnitTargets(tenantId, actor),
  ]);
  return { is_manager: false, can_access_inbox: pCount + kCount + dCount + unitTargets.length > 0 };
}

export async function listKotak(tenantId: string) {
  const cacheKey = `saran:${tenantId}:kotak:list`;
  try {
    const cached = await cacheService.get<any>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  await ensureDefaultKotak(tenantId);
  const kotaks = await prisma.saranKotak.findMany({
    where: { tenant_id: tenantId },
    orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
    include: { _count: { select: { Masuk: true, Kategori: true } } },
  });
  const baru = await prisma.saranMasuk.groupBy({
    by: ['kotak_id'],
    where: { tenant_id: tenantId, status: 'BARU' },
    _count: { _all: true },
  });
  const baruMap = new Map(baru.map((b) => [b.kotak_id, b._count._all]));
  const result = kotaks.map((k) => ({
    ...k,
    total_masuk: k._count.Masuk,
    total_kategori: k._count.Kategori,
    total_baru: baruMap.get(k.id) ?? 0,
    sedang_buka: isKotakOpen(k),
  }));
  try {
    await cacheService.set(cacheKey, result, SARAN_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return result;
}

export async function getKotak(tenantId: string, id: string) {
  const k = await prisma.saranKotak.findFirst({
    where: { id, tenant_id: tenantId },
    include: {
      Kategori: { orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }] },
      Petugas: true,
    },
  });
  if (!k) throw new SaranError('Kotak saran tidak ditemukan.', 404);
  return k;
}

export async function createKotak(tenantId: string, actor: SaranActor, payload: any) {
  const data = kotakData(payload);
  if (!data.nama) throw new SaranError('Nama kotak wajib diisi.');
  const slug = await uniqueSlug(tenantId, payload?.slug || data.nama);
  const kategori = Array.isArray(payload?.kategori) ? payload.kategori : [];
  const created = await prisma.saranKotak.create({
    data: {
      ...data,
      tenant_id: tenantId,
      slug,
      created_by: actor.userId ?? null,
      Kategori: {
        create: kategori
          .map((k: any, i: number) => ({
            tenant_id: tenantId,
            nama: sanitizeText(k?.nama, 120),
            unit_tujuan: sanitizeText(k?.unit_tujuan, 80) || null,
            urutan: i,
          }))
          .filter((k: { nama: string }) => k.nama),
      },
    },
  });
  await invalidateSaranCache(tenantId);
  return created;
}

export async function updateKotak(tenantId: string, id: string, payload: any) {
  const existing = await getKotak(tenantId, id);
  const data = kotakData({ ...existing, ...payload });
  if (!data.nama) throw new SaranError('Nama kotak wajib diisi.');
  const slug = payload?.slug ? await uniqueSlug(tenantId, payload.slug, id) : existing.slug;
  const updated = await prisma.saranKotak.update({ where: { id }, data: { ...data, slug } });
  await invalidateSaranCache(tenantId);
  return updated;
}

export async function deleteKotak(tenantId: string, id: string) {
  await getKotak(tenantId, id);
  const masuk = await prisma.saranMasuk.count({ where: { kotak_id: id, tenant_id: tenantId } });
  if (masuk > 0) {
    await prisma.saranKotak.update({ where: { id }, data: { is_active: false } });
    await invalidateSaranCache(tenantId);
    return { archived: true, message: `Kotak memiliki ${masuk} saran, sehingga diarsipkan (dinonaktifkan), tidak dihapus.` };
  }
  await prisma.saranKotak.delete({ where: { id } });
  await invalidateSaranCache(tenantId);
  return { archived: false, message: 'Kotak saran dihapus.' };
}

export async function duplicateKotak(tenantId: string, actor: SaranActor, id: string) {
  const src = await getKotak(tenantId, id);
  const slug = await uniqueSlug(tenantId, `${src.slug}-salinan`);
  const created = await prisma.saranKotak.create({
    data: {
      tenant_id: tenantId,
      slug,
      nama: `${src.nama} (Salinan)`,
      deskripsi: src.deskripsi,
      ikon: src.ikon,
      warna: src.warna,
      is_active: false,
      audiens: src.audiens,
      mode_anonim: src.mode_anonim,
      izinkan_lampiran: src.izinkan_lampiran,
      form_schema: (src.form_schema ?? []) as any,
      boleh_tayang_portal: src.boleh_tayang_portal,
      batas_kirim_per_hari: src.batas_kirim_per_hari,
      notif_wa: src.notif_wa,
      template_notif: src.template_notif,
      sla_jam: src.sla_jam,
      ikat_periode: src.ikat_periode,
      periode_label: src.periode_label,
      created_by: actor.userId ?? null,
      Kategori: {
        create: src.Kategori.map((k) => ({
          tenant_id: tenantId,
          nama: k.nama,
          unit_tujuan: k.unit_tujuan,
          petugas_user_id: k.petugas_user_id,
          urutan: k.urutan,
          is_active: k.is_active,
        })),
      },
    },
  });
  await invalidateSaranCache(tenantId);
  return created;
}

export async function upsertKategori(tenantId: string, kotakId: string, payload: any) {
  await getKotak(tenantId, kotakId);
  const nama = sanitizeText(payload?.nama, 120);
  if (!nama) throw new SaranError('Nama kategori wajib diisi.');
  const data = {
    nama,
    unit_tujuan: sanitizeText(payload?.unit_tujuan, 80) || null,
    petugas_user_id: sanitizeText(payload?.petugas_user_id, 64) || null,
    urutan: Number(payload?.urutan) || 0,
    is_active: payload?.is_active === undefined ? true : Boolean(payload.is_active),
  };
  if (payload?.id) {
    const found = await prisma.saranKategori.findFirst({ where: { id: payload.id, kotak_id: kotakId, tenant_id: tenantId } });
    if (!found) throw new SaranError('Kategori tidak ditemukan.', 404);
    const updated = await prisma.saranKategori.update({ where: { id: payload.id }, data });
    await invalidateSaranCache(tenantId);
    return updated;
  }
  const created = await prisma.saranKategori.create({ data: { ...data, tenant_id: tenantId, kotak_id: kotakId } });
  await invalidateSaranCache(tenantId);
  return created;
}

export async function deleteKategori(tenantId: string, kotakId: string, kategoriId: string) {
  const found = await prisma.saranKategori.findFirst({ where: { id: kategoriId, kotak_id: kotakId, tenant_id: tenantId } });
  if (!found) throw new SaranError('Kategori tidak ditemukan.', 404);
  await prisma.saranKategori.delete({ where: { id: kategoriId } });
  await invalidateSaranCache(tenantId);
  return { deleted: true };
}

export async function setPetugas(tenantId: string, kotakId: string, list: Array<{ user_id: string; kategori_id?: string | null }>) {
  await getKotak(tenantId, kotakId);
  const rows = (Array.isArray(list) ? list : [])
    .map((p) => ({ user_id: sanitizeText(p?.user_id, 64), kategori_id: p?.kategori_id ? sanitizeText(p.kategori_id, 64) : null }))
    .filter((p) => p.user_id);
  await prisma.$transaction([
    prisma.saranPetugas.deleteMany({ where: { kotak_id: kotakId, tenant_id: tenantId } }),
    prisma.saranPetugas.createMany({
      data: rows.map((p) => ({ tenant_id: tenantId, kotak_id: kotakId, user_id: p.user_id, kategori_id: p.kategori_id })),
    }),
  ]);
  await invalidateSaranCache(tenantId);
  return { count: rows.length };
}

// ─────────────────────────────────────────────────────────────────────────────
// INBOX & TINDAK LANJUT
// ─────────────────────────────────────────────────────────────────────────────

async function buildInboxScope(tenantId: string, actor: SaranActor): Promise<any> {
  const base: any = { tenant_id: tenantId };
  if (await isSaranManager(tenantId, actor)) return base;
  if (!actor.userId) throw new SaranError('Anda tidak berhak mengakses inbox saran.', 403);
  const [tugas, kategoriTugas, unitTargets] = await Promise.all([
    prisma.saranPetugas.findMany({ where: { tenant_id: tenantId, user_id: actor.userId } }),
    prisma.saranKategori.findMany({
      where: { tenant_id: tenantId, petugas_user_id: actor.userId },
      select: { id: true },
    }),
    resolveActorUnitTargets(tenantId, actor),
  ]);
  if (tugas.length === 0 && kategoriTugas.length === 0 && unitTargets.length === 0) {
    throw new SaranError('Anda tidak berhak mengakses inbox saran.', 403);
  }
  const or: any[] = [];
  tugas.forEach((t) => {
    or.push(t.kategori_id ? { kotak_id: t.kotak_id, kategori_id: t.kategori_id } : { kotak_id: t.kotak_id });
  });
  if (kategoriTugas.length > 0) or.push({ kategori_id: { in: kategoriTugas.map((k) => k.id) } });
  if (unitTargets.length > 0) {
    or.push({ unit_tujuan: { in: unitTargets } });
    or.push({ Kategori: { unit_tujuan: { in: unitTargets } } });
  }
  or.push({ ditugaskan_ke: actor.userId });
  return { ...base, OR: or };
}

function applyInboxExtraFilters(
  where: any,
  q: { tahun_pelajaran?: string; semester_id?: string; moderasi?: string; overdue?: string; status?: string }
) {
  if (q.tahun_pelajaran) where.tahun_pelajaran = sanitizeText(q.tahun_pelajaran, 20);
  if (q.semester_id) where.semester_id = sanitizeText(q.semester_id, 64);
  if (q.moderasi === '1' || q.moderasi === 'true') where.flag_moderasi = true;
  if (q.overdue === '1' || q.overdue === 'true') {
    where.sla_due_at = { lt: new Date() };
    if (!q.status) where.status = { in: ['BARU', 'DITELAAH', 'DIPROSES'] };
  }
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // Cegah CSV/formula injection pada Excel
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Ekspor inbox saran ke CSV (UTF-8 BOM) sesuai cakupan akses & filter aktif. */
export async function exportSaranCsv(
  tenantId: string,
  actor: SaranActor,
  q: {
    kotak_id?: string;
    kategori_id?: string;
    status?: string;
    prioritas?: string;
    tahun_pelajaran?: string;
    semester_id?: string;
    moderasi?: string;
    overdue?: string;
  }
): Promise<{ filename: string; csv: string }> {
  const scope = await buildInboxScope(tenantId, actor);
  const where: any = { ...scope };
  applyInboxExtraFilters(where, q);
  if (q.kotak_id) where.kotak_id = q.kotak_id;
  if (q.kategori_id) where.kategori_id = q.kategori_id;
  if (q.status && (SARAN_STATUS as readonly string[]).includes(q.status)) where.status = q.status;
  if (q.prioritas && (SARAN_PRIORITAS as readonly string[]).includes(q.prioritas)) where.prioritas = q.prioritas;

  const rows = await prisma.saranMasuk.findMany({
    where,
    orderBy: { created_at: 'desc' },
    take: 5000,
    include: {
      Kotak: { select: { nama: true } },
      Kategori: { select: { nama: true } },
      Tanggapan: { where: { is_internal: false }, orderBy: { created_at: 'desc' }, take: 1 },
    },
  });

  const header = [
    'Nomor Tiket',
    'Tanggal Masuk',
    'Kotak',
    'Kategori',
    'Tahun Pelajaran',
    'Semester',
    'Pengirim',
    'Jenis Pengirim',
    'Anonim',
    'Judul',
    'Isi Saran',
    'Status',
    'Prioritas',
    'Batas SLA',
    'Selesai Pada',
    'Lewat SLA',
    'Perlu Moderasi',
    'Tanggapan Terakhir',
  ];
  const now = Date.now();
  const lines = rows.map((r) => {
    const open = ['BARU', 'DITELAAH', 'DIPROSES'].includes(r.status);
    const lewat = open && r.sla_due_at ? r.sla_due_at.getTime() < now : false;
    return [
      r.kode_tiket,
      r.created_at.toISOString(),
      r.Kotak?.nama,
      r.Kategori?.nama,
      r.tahun_pelajaran,
      r.semester_nama,
      r.is_anonim ? 'Anonim' : r.nama_pengirim,
      r.tipe_pengirim,
      r.is_anonim ? 'Ya' : 'Tidak',
      r.judul,
      r.isi,
      r.status,
      r.prioritas,
      r.sla_due_at ? r.sla_due_at.toISOString() : '',
      r.selesai_at ? r.selesai_at.toISOString() : '',
      lewat ? 'Ya' : 'Tidak',
      r.flag_moderasi ? `Ya: ${r.flag_alasan || ''}` : 'Tidak',
      r.Tanggapan[0]?.isi,
    ]
      .map(csvCell)
      .join(',');
  });

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `Rekap_Kotak_Saran_${stamp}.csv`,
    csv: `\uFEFF${[header.map(csvCell).join(','), ...lines].join('\r\n')}`,
  };
}

function applyUnitTujuanFilter(where: any, rawUnitTujuan?: string) {
  if (!rawUnitTujuan) return;
  const units = rawUnitTujuan
    .split(',')
    .map((u) => sanitizeText(u, 80).toUpperCase())
    .filter(Boolean);
  if (units.length === 0) return;
  where.AND = [
    ...(Array.isArray(where.AND) ? where.AND : []),
    { OR: [{ unit_tujuan: { in: units } }, { Kategori: { unit_tujuan: { in: units } } }] },
  ];
}

async function attachSenderPhotos<T extends { is_anonim: boolean; pengirim_user_id?: string | null }>(
  tenantId: string,
  items: T[]
): Promise<Array<T & { pengirim_foto: string | null }>> {
  const userIds = Array.from(
    new Set(
      items
        .filter((i) => !i.is_anonim && i.pengirim_user_id)
        .map((i) => String(i.pengirim_user_id))
    )
  );
  if (userIds.length === 0) {
    return items.map((i) => ({ ...i, pengirim_foto: null }));
  }
  const [gurus, siswas] = await Promise.all([
    prisma.guru.findMany({
      where: { tenant_id: tenantId, user_id: { in: userIds } },
      select: { user_id: true, foto: true },
    }),
    prisma.siswa.findMany({
      where: { tenant_id: tenantId, user_id: { in: userIds } },
      select: { user_id: true, foto: true },
    }),
  ]);
  const photoMap = new Map<string, string>();
  gurus.forEach((g) => { if (g.user_id && g.foto) photoMap.set(g.user_id, g.foto); });
  siswas.forEach((s) => { if (s.user_id && s.foto && !photoMap.has(s.user_id)) photoMap.set(s.user_id, s.foto); });
  return items.map((i) => ({
    ...i,
    pengirim_foto: !i.is_anonim && i.pengirim_user_id ? (photoMap.get(i.pengirim_user_id) ?? null) : null,
  }));
}

export async function listSaran(
  tenantId: string,
  actor: SaranActor,
  q: {
    kotak_id?: string;
    kategori_id?: string;
    unit_tujuan?: string;
    status?: string;
    prioritas?: string;
    search?: string;
    page?: number;
    limit?: number;
    tahun_pelajaran?: string;
    semester_id?: string;
    moderasi?: string;
    overdue?: string;
  }
) {
  const scope = await buildInboxScope(tenantId, actor);
  const where: any = { ...scope };
  applyInboxExtraFilters(where, q);
  applyUnitTujuanFilter(where, q.unit_tujuan);
  if (q.kotak_id) where.kotak_id = q.kotak_id;
  if (q.kategori_id) where.kategori_id = q.kategori_id;
  if (q.status && (SARAN_STATUS as readonly string[]).includes(q.status)) where.status = q.status;
  if (q.prioritas && (SARAN_PRIORITAS as readonly string[]).includes(q.prioritas)) where.prioritas = q.prioritas;
  if (q.search) {
    const s = sanitizeText(q.search, 80);
    const searchOr = [
      { kode_tiket: { contains: s, mode: 'insensitive' } },
      { isi: { contains: s, mode: 'insensitive' } },
      { judul: { contains: s, mode: 'insensitive' } },
    ];
    where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: searchOr }];
  }
  const page = Math.max(1, Number(q.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 20));
  const [rawItems, total] = await Promise.all([
    prisma.saranMasuk.findMany({
      where,
      orderBy: { created_at: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        Kotak: { select: { id: true, nama: true, slug: true, warna: true, form_schema: true } },
        Kategori: { select: { id: true, nama: true } },
        _count: { select: { Tanggapan: true } },
      },
    }),
    prisma.saranMasuk.count({ where }),
  ]);
  const items = await attachSenderPhotos(tenantId, rawItems);
  return { items, total, page, limit, total_pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getSaranDetail(tenantId: string, actor: SaranActor, id: string) {
  const scope = await buildInboxScope(tenantId, actor);
  const saran = await prisma.saranMasuk.findFirst({
    where: { id, ...scope },
    include: {
      Kotak: { select: { id: true, nama: true, slug: true, form_schema: true } },
      Kategori: { select: { id: true, nama: true } },
      Tanggapan: { orderBy: { created_at: 'asc' } },
    },
  });
  if (!saran) throw new SaranError('Saran tidak ditemukan.', 404);
  const [withPhoto] = await attachSenderPhotos(tenantId, [saran]);
  return withPhoto;
}

export async function updateSaran(tenantId: string, actor: SaranActor, id: string, payload: any) {
  const current = await getSaranDetail(tenantId, actor, id);
  const data: any = {};
  if (payload?.status !== undefined) {
    if (!(SARAN_STATUS as readonly string[]).includes(payload.status)) throw new SaranError('Status tidak valid.');
    data.status = payload.status;
    data.selesai_at = payload.status === 'SELESAI' ? new Date() : null;
  }
  if (payload?.prioritas !== undefined) {
    if (!(SARAN_PRIORITAS as readonly string[]).includes(payload.prioritas)) throw new SaranError('Prioritas tidak valid.');
    data.prioritas = payload.prioritas;
  }
  if (payload?.unit_tujuan !== undefined) data.unit_tujuan = sanitizeText(payload.unit_tujuan, 80) || null;
  if (payload?.ditugaskan_ke !== undefined) data.ditugaskan_ke = sanitizeText(payload.ditugaskan_ke, 64) || null;
  if (payload?.kategori_id !== undefined) data.kategori_id = payload.kategori_id || null;
  if (payload?.tayang_portal !== undefined) {
    const kotak = await prisma.saranKotak.findUnique({ where: { id: current.kotak_id } });
    if (payload.tayang_portal && !kotak?.boleh_tayang_portal) {
      throw new SaranError('Kotak ini tidak mengizinkan penayangan ke portal.');
    }
    if (payload.tayang_portal && current.status !== 'SELESAI' && data.status !== 'SELESAI') {
      throw new SaranError('Hanya saran berstatus SELESAI yang dapat ditayangkan.');
    }
    if (payload.tayang_portal && current.flag_moderasi && payload.flag_moderasi !== false) {
      throw new SaranError('Saran ini ditandai perlu moderasi. Setujui (bersihkan tanda) terlebih dahulu sebelum ditayangkan.');
    }
    data.tayang_portal = Boolean(payload.tayang_portal);
  }
  if (payload?.flag_moderasi === false) {
    data.flag_moderasi = false;
    data.flag_alasan = null;
  }
  const updated = await prisma.saranMasuk.update({ where: { id }, data });
  if (
    (data.unit_tujuan !== undefined && data.unit_tujuan !== current.unit_tujuan && data.unit_tujuan) ||
    (data.ditugaskan_ke !== undefined && data.ditugaskan_ke !== current.ditugaskan_ke && data.ditugaskan_ke)
  ) {
    void notifyDisposisiSaran(tenantId, updated.id);
  }
  if (data.status && data.status !== current.status) {
    void notifyPengirim(tenantId, updated.id, `Status saran Anda (${updated.kode_tiket}) kini: ${data.status}.`);
  }
  await invalidateSaranCache(tenantId);
  return updated;
}

export async function addTanggapan(tenantId: string, actor: SaranActor, id: string, payload: { isi: string; is_internal?: boolean }) {
  await getSaranDetail(tenantId, actor, id);
  const isi = sanitizeText(payload?.isi, 3000);
  if (!isi) throw new SaranError('Isi tanggapan wajib diisi.');
  const isInternal = Boolean(payload?.is_internal);
  const row = await prisma.saranTanggapan.create({
    data: {
      tenant_id: tenantId,
      saran_id: id,
      isi,
      is_internal: isInternal,
      oleh_user_id: actor.userId ?? null,
      oleh_nama: actor.nama ?? null,
    },
  });
  if (!isInternal) {
    void notifyPengirim(tenantId, id, `Ada tanggapan baru atas saran Anda: ${isi.slice(0, 160)}`);
  }
  await invalidateSaranCache(tenantId);
  return row;
}

export async function getStats(tenantId: string, actor: SaranActor, kotakId?: string, unitTujuan?: string) {
  const scope = await buildInboxScope(tenantId, actor);
  const where: any = { ...scope, ...(kotakId ? { kotak_id: kotakId } : {}) };
  applyUnitTujuanFilter(where, unitTujuan);
  const [total, byStatus, byKategori, byKotak, selesai, jawabanRows] = await Promise.all([
    prisma.saranMasuk.count({ where }),
    prisma.saranMasuk.groupBy({ by: ['status'], where, _count: { _all: true } }),
    prisma.saranMasuk.groupBy({ by: ['kategori_id'], where, _count: { _all: true } }),
    prisma.saranMasuk.groupBy({ by: ['kotak_id'], where, _count: { _all: true } }),
    prisma.saranMasuk.findMany({ where: { ...where, status: 'SELESAI', selesai_at: { not: null } }, select: { created_at: true, selesai_at: true }, take: 2000 }),
    prisma.saranMasuk.findMany({
      where: { ...where, jawaban: { not: undefined } },
      select: { kotak_id: true, jawaban: true },
      take: 2000,
    }),
  ]);
  const kategoriNama = await prisma.saranKategori.findMany({ where: { tenant_id: tenantId }, select: { id: true, nama: true } });
  const kotakMeta = await prisma.saranKotak.findMany({ where: { tenant_id: tenantId }, select: { id: true, nama: true, form_schema: true } });
  const kMap = new Map(kategoriNama.map((k) => [k.id, k.nama]));
  const ktMap = new Map(kotakMeta.map((k) => [k.id, k.nama]));
  const schemaByKotak = new Map<string, Map<string, { label: string; type: string }>>();
  kotakMeta.forEach((k) => {
    const fMap = new Map<string, { label: string; type: string }>();
    const list = Array.isArray(k.form_schema) ? (k.form_schema as unknown as SaranFormField[]) : [];
    list.forEach((f) => {
      if (f?.key) fMap.set(f.key, { label: f.label || f.key, type: f.type });
    });
    schemaByKotak.set(k.id, fMap);
  });

  const ratingAcc = new Map<string, { key: string; label: string; sum: number; count: number }>();
  const choiceAcc = new Map<
    string,
    { key: string; label: string; type: string; respondents: number; counts: Map<string, number> }
  >();

  jawabanRows.forEach((row) => {
    if (!row.jawaban || typeof row.jawaban !== 'object' || Array.isArray(row.jawaban)) return;
    const fMap = schemaByKotak.get(row.kotak_id);
    const ans = row.jawaban as Record<string, unknown>;
    Object.entries(ans).forEach(([fieldKey, val]) => {
      const meta = fMap?.get(fieldKey);
      if (!meta) return;
      const bucketId = kotakId ? fieldKey : `${row.kotak_id}:${fieldKey}`;

      if (meta.type === 'RATING') {
        const num = Number(val);
        if (!Number.isFinite(num) || num < 1 || num > 5) return;
        const existing = ratingAcc.get(bucketId) || {
          key: fieldKey,
          label: meta.label,
          sum: 0,
          count: 0,
        };
        existing.sum += num;
        existing.count += 1;
        ratingAcc.set(bucketId, existing);
        return;
      }

      if (meta.type === 'RADIO' || meta.type === 'SELECT' || meta.type === 'CHECKBOX') {
        const values = Array.isArray(val)
          ? val.map((v) => String(v || '').trim()).filter(Boolean)
          : String(val ?? '').trim()
            ? [String(val).trim()]
            : [];
        if (values.length === 0) return;
        const bucket = choiceAcc.get(bucketId) || {
          key: fieldKey,
          label: meta.label,
          type: meta.type,
          respondents: 0,
          counts: new Map<string, number>(),
        };
        bucket.respondents += 1;
        values.forEach((v) => {
          bucket.counts.set(v, (bucket.counts.get(v) || 0) + 1);
        });
        choiceAcc.set(bucketId, bucket);
      }
    });
  });

  const rataRatingPerField = Array.from(ratingAcc.values()).map((r) => ({
    key: r.key,
    label: r.label,
    rata_rata: Math.round((r.sum / r.count) * 100) / 100,
    jumlah_responden: r.count,
  }));
  const distribusiPilihanPerField = Array.from(choiceAcc.values()).map((c) => ({
    key: c.key,
    label: c.label,
    type: c.type,
    jumlah_responden: c.respondents,
    opsi: Array.from(c.counts.entries())
      .map(([nilai, jumlah]) => ({
        nilai,
        jumlah,
        persen: c.respondents > 0 ? Math.round((jumlah / c.respondents) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.jumlah - a.jumlah),
  }));
  const totalRatingSum = Array.from(ratingAcc.values()).reduce((acc, r) => acc + r.sum, 0);
  const totalRatingCount = Array.from(ratingAcc.values()).reduce((acc, r) => acc + r.count, 0);
  const indeksRataRata =
    totalRatingCount > 0 ? Math.round((totalRatingSum / totalRatingCount) * 100) / 100 : null;

  const totalJam = selesai.reduce((acc, s) => acc + ((s.selesai_at as Date).getTime() - s.created_at.getTime()) / 36e5, 0);
  const selesaiCount = byStatus.find((s) => s.status === 'SELESAI')?._count._all ?? 0;
  return {
    total,
    selesai: selesaiCount,
    persen_selesai: total > 0 ? Math.round((selesaiCount / total) * 1000) / 10 : 0,
    rata_rata_jam_tindak_lanjut: selesai.length > 0 ? Math.round((totalJam / selesai.length) * 10) / 10 : null,
    indeks_rata_rata: indeksRataRata,
    rata_rating_per_field: rataRatingPerField,
    distribusi_pilihan_per_field: distribusiPilihanPerField,
    per_status: byStatus.map((s) => ({ status: s.status, jumlah: s._count._all })),
    per_kategori: byKategori
      .map((k) => ({ kategori: k.kategori_id ? kMap.get(k.kategori_id) || 'Tanpa kategori' : 'Tanpa kategori', jumlah: k._count._all }))
      .sort((a, b) => b.jumlah - a.jumlah),
    per_kotak: byKotak.map((k) => ({ kotak: ktMap.get(k.kotak_id) || '-', jumlah: k._count._all })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// PENGIRIMAN (warga login & publik)
// ─────────────────────────────────────────────────────────────────────────────

function publicKotakShape(k: any) {
  return {
    id: k.id,
    slug: k.slug,
    nama: k.nama,
    deskripsi: k.deskripsi,
    ikon: k.ikon,
    warna: k.warna,
    mode_anonim: k.mode_anonim,
    izinkan_lampiran: k.izinkan_lampiran,
    form_schema: k.form_schema ?? [],
    buka_pada: k.buka_pada,
    tutup_pada: k.tutup_pada,
    kategori: (k.Kategori || []).filter((c: any) => c.is_active).map((c: any) => ({ id: c.id, nama: c.nama, unit_tujuan: c.unit_tujuan ?? null })),
  };
}

export async function listKotakForAudiens(tenantId: string, audiens: SaranAudiens | 'PUBLIK') {
  const cacheKey = `saran:${tenantId}:audiens:${audiens}`;
  try {
    const cached = await cacheService.get<Array<ReturnType<typeof publicKotakShape>>>(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  await ensureDefaultKotak(tenantId);
  const now = new Date();
  const kotaks = await prisma.saranKotak.findMany({
    where: {
      tenant_id: tenantId,
      is_active: true,
      audiens: { hasSome: audiens === 'PUBLIK' ? ['PUBLIK'] : [audiens, 'PUBLIK'] },
      AND: [
        { OR: [{ buka_pada: null }, { buka_pada: { lte: now } }] },
        { OR: [{ tutup_pada: null }, { tutup_pada: { gte: now } }] },
      ],
    },
    orderBy: [{ urutan: 'asc' }, { created_at: 'asc' }],
    include: { Kategori: { orderBy: [{ urutan: 'asc' }] } },
  });
  const result = kotaks.map(publicKotakShape);
  try {
    await cacheService.set(cacheKey, result, SARAN_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return result;
}

export async function getKotakBySlugForAudiens(tenantId: string, slug: string, audiens: SaranAudiens | 'PUBLIK') {
  const k = await prisma.saranKotak.findFirst({
    where: { tenant_id: tenantId, slug },
    include: { Kategori: { orderBy: [{ urutan: 'asc' }] } },
  });
  if (!k || !isKotakOpen(k)) throw new SaranError('Kotak saran tidak tersedia atau sudah ditutup.', 404);
  const allowed = k.audiens.includes('PUBLIK') || k.audiens.includes(audiens);
  if (!allowed) throw new SaranError('Kotak saran ini tidak ditujukan untuk peran Anda.', 403);
  return k;
}

export interface SubmitInput {
  kategori_id?: string;
  judul?: string;
  isi?: string;
  jawaban?: Record<string, unknown>;
  is_anonim?: boolean;
  nama_pengirim?: string;
  kontak_pengirim?: string;
  lampiran_url?: string;
  /** Honeypot antispam: harus kosong (field tersembunyi di form publik). */
  website?: string;
  /** Lama pengisian form (ms) sejak form dibuka. */
  elapsed_ms?: number;
}

export async function submitSaran(
  tenantId: string,
  slug: string,
  audiens: SaranAudiens | 'PUBLIK',
  input: SubmitInput,
  actor: SaranActor & { ipKey?: string }
) {
  const kotak = await getKotakBySlugForAudiens(tenantId, slug, audiens);

  const isi = sanitizeText(input.isi, 4000);
  const schema = (Array.isArray(kotak.form_schema) ? kotak.form_schema : []) as unknown as SaranFormField[];
  const jawaban = validateJawaban(schema, input.jawaban);
  if (!isi && Object.keys(jawaban).length === 0) throw new SaranError('Isi saran wajib diisi.');

  let isAnonim = Boolean(input.is_anonim);
  if (kotak.mode_anonim === 'WAJIB_ANONIM') isAnonim = true;
  if (kotak.mode_anonim === 'WAJIB_IDENTITAS') {
    isAnonim = false;
    if (!actor.userId && !sanitizeText(input.nama_pengirim, 150)) {
      throw new SaranError('Kotak ini mewajibkan identitas pengirim (nama).');
    }
  }

  let kategoriId: string | null = null;
  let unitTujuan: string | null = null;
  let ditugaskan: string | null = null;
  if (input.kategori_id) {
    const kat = await prisma.saranKategori.findFirst({
      where: { id: input.kategori_id, kotak_id: kotak.id, tenant_id: tenantId, is_active: true },
    });
    if (!kat) throw new SaranError('Kategori tidak valid.');
    kategoriId = kat.id;
    unitTujuan = kat.unit_tujuan;
    ditugaskan = kat.petugas_user_id;
  }

  const limitKey = actor.userId ? `u:${actor.userId}` : `ip:${actor.ipKey || 'unknown'}`;
  if (await overDailyLimit(kotak.id, kotak.batas_kirim_per_hari, limitKey)) {
    throw new SaranError(`Batas pengiriman harian (${kotak.batas_kirim_per_hari}x) pada kotak ini telah tercapai.`, 429);
  }

  const lampiran = kotak.izinkan_lampiran ? sanitizeText(input.lampiran_url, 500) || null : null;

  // Antispam (honeypot, kecepatan isi, duplikat, moderasi konten)
  const isPublicSubmit = audiens === 'PUBLIK' && !actor.userId;
  const verdict = await evaluateAntispam({
    isPublic: isPublicSubmit,
    isi: `${isi} ${JSON.stringify(jawaban)}`.trim(),
    sourceKey: limitKey,
    input: { honeypot: input.website, elapsedMs: input.elapsed_ms },
  });
  if (verdict.action === 'SILENT_DROP') {
    return {
      kode_tiket: `SRN-${Date.now().toString(36).toUpperCase()}`,
      kotak: kotak.nama,
      status: 'BARU',
      is_anonim: isAnonim,
      pesan: 'Terima kasih. Saran Anda telah diterima.',
    };
  }
  if (verdict.action === 'REJECT') throw new SaranError(verdict.message, 429);

  const periode = kotak.ikat_periode ? await resolveActivePeriode(tenantId) : null;
  const slaDue = new Date(Date.now() + (kotak.sla_jam || 72) * 3600 * 1000);
  const kode = await generateKode();

  const created = await prisma.saranMasuk.create({
    data: {
      tenant_id: tenantId,
      kotak_id: kotak.id,
      kategori_id: kategoriId,
      kode_tiket: kode,
      judul: sanitizeText(input.judul, 200) || null,
      isi: isi || '(lihat jawaban formulir)',
      jawaban: Object.keys(jawaban).length > 0 ? (jawaban as any) : undefined,
      tipe_pengirim: audiens === 'PUBLIK' ? 'UMUM' : audiens,
      is_anonim: isAnonim,
      // Anonim penuh: identitas TIDAK disimpan sama sekali.
      pengirim_user_id: isAnonim ? null : actor.userId ?? null,
      nama_pengirim: isAnonim ? null : sanitizeText(input.nama_pengirim, 150) || actor.nama || null,
      kontak_pengirim: isAnonim ? null : sanitizeText(input.kontak_pengirim, 120) || null,
      lampiran_url: lampiran,
      unit_tujuan: unitTujuan,
      ditugaskan_ke: ditugaskan,
      sla_due_at: slaDue,
      flag_moderasi: verdict.flagged,
      flag_alasan: verdict.reason,
      tahun_pelajaran_id: periode?.tahun_pelajaran_id ?? null,
      tahun_pelajaran: periode?.tahun_pelajaran ?? null,
      semester_id: periode?.semester_id ?? null,
      semester_nama: periode?.semester_nama ?? null,
    },
  });

  void notifyPetugasSaranBaru(tenantId, created.id);
  await invalidateSaranCache(tenantId);

  return {
    kode_tiket: created.kode_tiket,
    kotak: kotak.nama,
    status: created.status,
    is_anonim: created.is_anonim,
    pesan: 'Terima kasih. Saran Anda telah diterima. Simpan nomor tiket untuk memantau tindak lanjutnya.',
  };
}

export async function mySaran(tenantId: string, userId: string) {
  return prisma.saranMasuk.findMany({
    where: { tenant_id: tenantId, pengirim_user_id: userId },
    orderBy: { created_at: 'desc' },
    take: 100,
    include: { Kotak: { select: { nama: true } }, Kategori: { select: { nama: true } } },
  });
}

export async function trackByKode(tenantId: string, kode: string) {
  const clean = String(kode || '').trim().toUpperCase();
  if (!clean) throw new SaranError('Masukkan nomor tiket.');
  const s = await prisma.saranMasuk.findFirst({
    where: { tenant_id: tenantId, kode_tiket: clean },
    include: {
      Kotak: { select: { nama: true } },
      Kategori: { select: { nama: true } },
      Tanggapan: { where: { is_internal: false }, orderBy: { created_at: 'asc' } },
    },
  });
  if (!s) return null;
  return {
    kode_tiket: s.kode_tiket,
    kotak: s.Kotak.nama,
    kategori: s.Kategori?.nama ?? null,
    status: s.status,
    tanggal: s.created_at,
    selesai_at: s.selesai_at,
    tanggapan: s.Tanggapan.map((t) => ({ isi: t.isi, oleh: t.oleh_nama || 'Pengelola', waktu: t.created_at })),
  };
}

export async function listPublished(tenantId: string, limit = 12) {
  const safeLimit = Math.min(50, limit);
  const cacheKey = `saran:${tenantId}:published:${safeLimit}`;
  try {
    const cached = await cacheService.get<
      Array<{ kode_tiket: string; kategori: string | null; saran: string; tindak_lanjut: string | null; selesai_at: Date | string | null }>
    >(cacheKey);
    if (cached) return cached;
  } catch {
    // Lanjutkan ke query database
  }

  const rows = await prisma.saranMasuk.findMany({
    where: { tenant_id: tenantId, tayang_portal: true, status: 'SELESAI', Kotak: { boleh_tayang_portal: true } },
    orderBy: { selesai_at: 'desc' },
    take: safeLimit,
    include: {
      Kategori: { select: { nama: true } },
      Tanggapan: { where: { is_internal: false }, orderBy: { created_at: 'desc' }, take: 1 },
    },
  });
  const result = rows.map((r) => ({
    kode_tiket: r.kode_tiket,
    kategori: r.Kategori?.nama ?? null,
    saran: r.isi.slice(0, 280),
    tindak_lanjut: r.Tanggapan[0]?.isi ?? null,
    selesai_at: r.selesai_at,
  }));
  try {
    await cacheService.set(cacheKey, result, SARAN_CACHE_TTL);
  } catch {
    // Abaikan kegagalan penulisan cache
  }
  return result;
}

async function notifyPengirim(tenantId: string, saranId: string, pesan: string) {
  try {
    const s = await prisma.saranMasuk.findUnique({ where: { id: saranId }, include: { Kotak: true } });
    if (!s || s.is_anonim || !s.Kotak.notif_wa || !s.kontak_pengirim) return;
    const digits = s.kontak_pengirim.replace(/[^0-9]/g, '');
    if (digits.length < 9) return;
    const prefix = s.Kotak.template_notif ? `${s.Kotak.template_notif}\n\n` : '';
    await waGatewayService.sendMessageSoft(tenantId, digits, `${prefix}${pesan}`);
  } catch {
    // Non-blocking
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PRESET SURVEI REFLEKSI 8 SUB-INDIKATOR D3 PKKS KEMENDIKDASMEN
// ─────────────────────────────────────────────────────────────────────────────

export async function listPkksSaranPresets(tenantId: string) {
  const existingKotaks = await prisma.saranKotak.findMany({
    where: {
      tenant_id: tenantId,
      slug: { startsWith: 'refleksi-pkks-' },
    },
    select: { id: true, slug: true, nama: true, is_active: true },
  });

  return PKKS_D3_SUB_INDIKATORS.map((ind) => {
    const matched = existingKotaks.find((k) => k.slug.startsWith(ind.preset_saran.slug_base));
    return {
      kode: ind.kode,
      nomor: ind.nomor,
      judul: ind.judul,
      deskripsi: ind.deskripsi,
      fokus_perilaku: ind.fokus_perilaku,
      preset_saran: ind.preset_saran,
      existing_kotak_id: matched?.id ?? null,
      existing_slug: matched?.slug ?? null,
      existing_active: matched?.is_active ?? false,
    };
  });
}

export async function instantiatePkksSaranPreset(
  tenantId: string,
  actor: SaranActor,
  code: string,
  opts?: { fase?: 'MIDLINE' | 'ENDLINE' | 'UMUM' }
) {
  const normalizedCode = String(code || '').toUpperCase().trim() as PkksSubIndikatorCode;
  const ind = PKKS_D3_MAP.get(normalizedCode);
  if (!ind) {
    throw new SaranError(`Preset indikator PKKS "${code}" tidak ditemukan.`, 404);
  }

  const fase = opts?.fase && ['MIDLINE', 'ENDLINE', 'UMUM'].includes(opts.fase) ? opts.fase : 'UMUM';
  const faseSuffix = fase === 'UMUM' ? '' : `-${fase.toLowerCase()}`;
  const targetSlug = `${ind.preset_saran.slug_base}${faseSuffix}`;
  const faseTitleBadge = fase === 'UMUM' ? '' : ` [${fase}]`;

  const existing = await prisma.saranKotak.findFirst({
    where: { tenant_id: tenantId, slug: targetSlug },
    include: { Kategori: true },
  });

  if (existing) {
    if (!existing.is_active) {
      const reactivated = await prisma.saranKotak.update({
        where: { id: existing.id },
        data: { is_active: true },
        include: { Kategori: true },
      });
      await invalidateSaranCache(tenantId);
      return reactivated;
    }
    return existing;
  }

  return createKotak(tenantId, actor, {
    slug: targetSlug,
    nama: `${ind.preset_saran.nama}${faseTitleBadge}`,
    deskripsi: ind.preset_saran.deskripsi,
    warna: ind.preset_saran.warna,
    ikat_periode: true,
    is_active: true,
    audiens: ind.preset_saran.audiens,
    mode_anonim: ind.preset_saran.mode_anonim,
    izinkan_lampiran: false,
    boleh_tayang_portal: false,
    form_schema: ind.preset_saran.form_schema,
    kategori: ind.preset_saran.kategori,
    urutan: 10 + ind.nomor,
  });
}
