import crypto from 'crypto';
import { prisma } from '@/utils/prisma';
import { STRUKTUR_CODES } from '@/config/organization-structure';
import { getRedisConnection } from '@/queue/redis';
import { waGatewayService } from '@/services/wa-gateway.service';

/**
 * Operasional Kotak Saran: antispam publik, notifikasi petugas, SLA & eskalasi,
 * serta snapshot periode akademik. Dipisah dari saran.service.ts agar tidak membengkak.
 * Seluruh fungsi di sini bersifat non-blocking terhadap alur utama pengiriman saran.
 */

export const SARAN_OPEN_STATUSES = ['BARU', 'DITELAAH', 'DIPROSES'] as const;

const MANAGER_ROLE_NAMES = [
  'ADMIN',
  'SUPERADMIN',
  'KEPALA_SEKOLAH',
  'KEPSEK',
  'HUMAS',
  'WAKA_HUMAS',
  'KESISWAAN',
  'WAKA_KESISWAAN',
];
const MANAGER_POSITION_CODES = [STRUKTUR_CODES.KEPALA_SEKOLAH, STRUKTUR_CODES.TU_HUMAS, 'HUMAS', 'WAKA_HUMAS'];

const UNIT_TO_POSITION_CODES: Record<string, string[]> = {
  KURIKULUM: [STRUKTUR_CODES.KURIKULUM, STRUKTUR_CODES.TU_KURIKULUM, 'WAKA_KURIKULUM'],
  SARPRAS: [STRUKTUR_CODES.SARPRAS, STRUKTUR_CODES.TU_SARPRAS, STRUKTUR_CODES.TOOLMAN, 'WAKA_SARPRAS'],
  BPBK: [STRUKTUR_CODES.BPBK, 'KOORDINATOR_BK'],
  BPBK_SRA: [STRUKTUR_CODES.BPBK, 'KOORDINATOR_BK'],
  BK: [STRUKTUR_CODES.BPBK, 'KOORDINATOR_BK'],
  KESISWAAN: [STRUKTUR_CODES.KESISWAAN, STRUKTUR_CODES.TU_KESISWAAN, STRUKTUR_CODES.KETUA_PEMBINA_TARUNA, 'WAKA_KESISWAAN'],
  GERBANG: [STRUKTUR_CODES.GERBANG, STRUKTUR_CODES.KESISWAAN],
  HUBIN: [STRUKTUR_CODES.HUBIN, STRUKTUR_CODES.TU_HUMAS, 'WAKA_HUBIN'],
  HUMAS: [STRUKTUR_CODES.TU_HUMAS, STRUKTUR_CODES.HUBIN, 'HUMAS', 'WAKA_HUMAS'],
  BKK: [STRUKTUR_CODES.BKK, STRUKTUR_CODES.HUBIN],
  KAPROG: [STRUKTUR_CODES.KAPROG, STRUKTUR_CODES.KABENG],
  TU_IT: [STRUKTUR_CODES.TU_IT],
  TU_PERPUSTAKAAN: [STRUKTUR_CODES.TU_PERPUSTAKAAN],
  TU: [STRUKTUR_CODES.TU_KEPALA, STRUKTUR_CODES.TU_PERSURATAN, STRUKTUR_CODES.TU_KEPEGAWAIAN, STRUKTUR_CODES.TU],
  TU_KEUANGAN: [STRUKTUR_CODES.TU_KEUANGAN, STRUKTUR_CODES.BENDAHARA_BOS, STRUKTUR_CODES.BENDAHARA_BOPD],
  TU_LAYANAN_KHUSUS: [STRUKTUR_CODES.TU_LAYANAN_KHUSUS, STRUKTUR_CODES.KOORDINATOR_EKOLOGI],
  KOPERASI: [STRUKTUR_CODES.KETUA_KOPERASI, STRUKTUR_CODES.MANAJER_TOKO_KOPERASI, STRUKTUR_CODES.BENDAHARA_KOPERASI],
  KEPALA_SEKOLAH: [STRUKTUR_CODES.KEPALA_SEKOLAH],
  KEPSEK: [STRUKTUR_CODES.KEPALA_SEKOLAH],
};

// ─── ANTISPAM PUBLIK ─────────────────────────────────────────────────────────

const MIN_FILL_MS = 2500;
const DUPLICATE_WINDOW_SEC = 600;
const BAD_WORDS = [
  'anjing',
  'bangsat',
  'bajingan',
  'kontol',
  'memek',
  'goblok',
  'tolol',
  'babi',
  'judi online',
  'slot gacor',
  'togel',
  'pinjol',
];

export interface SaranAntispamInput {
  honeypot?: unknown;
  elapsedMs?: unknown;
}

export type SaranAntispamVerdict =
  | { action: 'ALLOW'; flagged: boolean; reason: string | null }
  | { action: 'SILENT_DROP' }
  | { action: 'REJECT'; message: string };

/**
 * Evaluasi antispam. Hanya diterapkan pada pengiriman publik (tanpa login).
 * - Honeypot terisi → dibuang diam-diam (bot tidak diberi sinyal).
 * - Pengisian terlalu cepat → ditolak.
 * - Konten duplikat dari sumber yang sama dalam 10 menit → ditolak.
 * - Banyak tautan / kata kasar / judi → diterima namun ditandai untuk moderasi.
 */
export async function evaluateAntispam(params: {
  isPublic: boolean;
  isi: string;
  sourceKey: string;
  input: SaranAntispamInput;
}): Promise<SaranAntispamVerdict> {
  const { isPublic, isi, sourceKey, input } = params;
  const reasons: string[] = [];

  if (isPublic) {
    if (typeof input.honeypot === 'string' && input.honeypot.trim().length > 0) {
      return { action: 'SILENT_DROP' };
    }
    const elapsed = Number(input.elapsedMs);
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < MIN_FILL_MS) {
      return { action: 'REJECT', message: 'Formulir terkirim terlalu cepat. Silakan periksa isian lalu kirim kembali.' };
    }

    try {
      const redis = getRedisConnection() as any;
      if (redis?.set) {
        const hash = crypto.createHash('sha256').update(`${sourceKey}|${isi.toLowerCase()}`).digest('hex').slice(0, 32);
        const key = `saran:dup:${hash}`;
        const res = await redis.set(key, '1', 'EX', DUPLICATE_WINDOW_SEC, 'NX');
        if (res === null) {
          return { action: 'REJECT', message: 'Saran yang sama baru saja Anda kirim. Mohon tunggu beberapa menit.' };
        }
      }
    } catch {
      // Redis tidak tersedia → lewati pengecekan duplikat
    }
  }

  const lower = isi.toLowerCase();
  const urlCount = (lower.match(/https?:\/\/|www\./g) || []).length;
  if (urlCount >= 2) reasons.push('Banyak tautan');
  const hitWord = BAD_WORDS.find((w) => lower.includes(w));
  if (hitWord) reasons.push(`Kata terlarang: ${hitWord}`);

  return {
    action: 'ALLOW',
    flagged: reasons.length > 0,
    reason: reasons.length > 0 ? reasons.join('; ').slice(0, 200) : null,
  };
}

// ─── PERIODE AKADEMIK (OPSIONAL) ─────────────────────────────────────────────

export async function resolveActivePeriode(tenantId: string): Promise<{
  tahun_pelajaran_id: string | null;
  tahun_pelajaran: string | null;
  semester_id: string | null;
  semester_nama: string | null;
}> {
  try {
    const sem = await prisma.semester.findFirst({
      where: { tenant_id: tenantId, is_active: true },
      include: { TahunPelajaran: { select: { id: true, tahun: true } } },
    });
    if (sem) {
      return {
        tahun_pelajaran_id: sem.TahunPelajaran?.id ?? sem.tahun_pelajaran_id,
        tahun_pelajaran: sem.TahunPelajaran?.tahun ?? null,
        semester_id: sem.id,
        semester_nama: sem.nama_semester,
      };
    }
    const tp = await prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true } });
    return {
      tahun_pelajaran_id: tp?.id ?? null,
      tahun_pelajaran: tp?.tahun ?? null,
      semester_id: null,
      semester_nama: null,
    };
  } catch {
    return { tahun_pelajaran_id: null, tahun_pelajaran: null, semester_id: null, semester_nama: null };
  }
}

// ─── PENERIMA NOTIFIKASI ─────────────────────────────────────────────────────

function digitsOf(raw?: string | null): string | null {
  const d = String(raw || '').replace(/[^0-9]/g, '');
  return d.length >= 9 ? d : null;
}

async function resolvePhones(tenantId: string, userIds: string[]): Promise<Array<{ userId: string; phone: string }>> {
  if (userIds.length === 0) return [];
  const users = await prisma.user.findMany({
    where: { tenant_id: tenantId, id: { in: userIds }, status: 'ACTIVE' },
    select: { id: true, no_hp: true, Guru: { select: { no_hp: true } } },
  });
  const out: Array<{ userId: string; phone: string }> = [];
  for (const u of users) {
    const phone = digitsOf(u.no_hp) || digitsOf(u.Guru?.no_hp);
    if (phone) out.push({ userId: u.id, phone });
  }
  return out;
}

export async function resolvePetugasUserIds(
  tenantId: string,
  saran: { kotak_id: string; kategori_id: string | null; ditugaskan_ke: string | null; unit_tujuan?: string | null }
): Promise<string[]> {
  const ids = new Set<string>();
  if (saran.ditugaskan_ke) ids.add(saran.ditugaskan_ke);
  const petugas = await prisma.saranPetugas.findMany({
    where: {
      tenant_id: tenantId,
      kotak_id: saran.kotak_id,
      OR: [{ kategori_id: null }, ...(saran.kategori_id ? [{ kategori_id: saran.kategori_id }] : [])],
    },
    select: { user_id: true },
  });
  petugas.forEach((p) => ids.add(p.user_id));
  let resolvedUnit = saran.unit_tujuan || null;
  if (saran.kategori_id) {
    const kat = await prisma.saranKategori.findUnique({
      where: { id: saran.kategori_id },
      select: { petugas_user_id: true, unit_tujuan: true },
    });
    if (kat?.petugas_user_id) ids.add(kat.petugas_user_id);
    if (!resolvedUnit && kat?.unit_tujuan) resolvedUnit = kat.unit_tujuan;
  }
  if (resolvedUnit) {
    const posCodes = UNIT_TO_POSITION_CODES[resolvedUnit.toUpperCase().trim()];
    if (posCodes && posCodes.length > 0) {
      const byUnit = await prisma.organizationalAssignment
        .findMany({
          where: { tenant_id: tenantId, is_active: true, Position: { code: { in: posCodes } } },
          select: { user_id: true },
        })
        .catch(() => []);
      byUnit.forEach((a) => a.user_id && ids.add(a.user_id));
    }
  }
  return Array.from(ids);
}

export async function resolveManagerUserIds(tenantId: string): Promise<string[]> {
  const ids = new Set<string>();
  const byRole = await prisma.user
    .findMany({
      where: { tenant_id: tenantId, status: 'ACTIVE', Role: { name: { in: MANAGER_ROLE_NAMES } } },
      select: { id: true },
    })
    .catch(() => []);
  byRole.forEach((u) => ids.add(u.id));
  const byPos = await prisma.organizationalAssignment
    .findMany({
      where: { tenant_id: tenantId, is_active: true, Position: { code: { in: MANAGER_POSITION_CODES } } },
      select: { user_id: true },
    })
    .catch(() => []);
  byPos.forEach((a) => a.user_id && ids.add(a.user_id));
  return Array.from(ids);
}

async function sendWaToUsers(tenantId: string, userIds: string[], message: string): Promise<number> {
  const targets = await resolvePhones(tenantId, userIds);
  let sent = 0;
  for (const t of targets) {
    try {
      await waGatewayService.sendMessageSoft(tenantId, t.phone, message);
      sent++;
    } catch {
      // lanjut ke penerima berikutnya
    }
  }
  return sent;
}

// ─── NOTIFIKASI SAAT SARAN MASUK ─────────────────────────────────────────────

export async function notifyPetugasSaranBaru(tenantId: string, saranId: string): Promise<void> {
  try {
    const s = await prisma.saranMasuk.findUnique({
      where: { id: saranId },
      include: { Kotak: { select: { nama: true } }, Kategori: { select: { nama: true } } },
    });
    if (!s) return;
    const petugasIds = await resolvePetugasUserIds(tenantId, s);
    if (petugasIds.length === 0) return;

    const dueTxt = s.sla_due_at
      ? s.sla_due_at.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
      : '-';
    const msg =
      `*KOTAK SARAN - SARAN BARU*\n` +
      `Tiket: ${s.kode_tiket}\n` +
      `Kotak: ${s.Kotak.nama}${s.Kategori ? ` (${s.Kategori.nama})` : ''}\n` +
      `Prioritas: ${s.prioritas}${s.flag_moderasi ? '\n⚠️ Perlu dimoderasi' : ''}\n` +
      `Batas tindak lanjut (SLA): ${dueTxt}\n\n` +
      `Buka menu Kotak Saran > Kelola untuk menanggapi.`;
    const sent = await sendWaToUsers(tenantId, petugasIds, msg);
    if (sent > 0) {
      await prisma.saranMasuk.update({ where: { id: s.id }, data: { notif_petugas_at: new Date() } });
    }
  } catch {
    // Non-blocking
  }
}

export async function notifyDisposisiSaran(tenantId: string, saranId: string): Promise<void> {
  try {
    const s = await prisma.saranMasuk.findUnique({
      where: { id: saranId },
      include: { Kotak: { select: { nama: true } }, Kategori: { select: { nama: true } } },
    });
    if (!s) return;
    const targets = new Set<string>();
    if (s.ditugaskan_ke) targets.add(s.ditugaskan_ke);
    if (s.unit_tujuan) {
      const posCodes = UNIT_TO_POSITION_CODES[s.unit_tujuan.toUpperCase().trim()];
      if (posCodes && posCodes.length > 0) {
        const byUnit = await prisma.organizationalAssignment
          .findMany({
            where: { tenant_id: tenantId, is_active: true, Position: { code: { in: posCodes } } },
            select: { user_id: true },
          })
          .catch(() => []);
        byUnit.forEach((a) => a.user_id && targets.add(a.user_id));
      }
    }
    if (targets.size === 0) return;
    const msg =
      `*DISPOSISI KOTAK SARAN*\n` +
      `Tiket: ${s.kode_tiket}\n` +
      `Judul: ${s.judul || s.Kotak.nama}\n` +
      `${s.unit_tujuan ? `Unit Tujuan: ${s.unit_tujuan}\n` : ''}` +
      `Prioritas: ${s.prioritas}\n\n` +
      `Silakan buka menu Kotak Saran untuk menindaklanjuti.`;
    await sendWaToUsers(tenantId, Array.from(targets), msg);
  } catch {
    // Non-blocking
  }
}

// ─── SWEEP SLA & ESKALASI (dipanggil job terjadwal) ──────────────────────────

const ESCALATION_GRACE_HOURS = 24;

export async function runSaranSlaSweep(): Promise<{ reminded: number; escalated: number }> {
  const now = new Date();
  let reminded = 0;
  let escalated = 0;

  // 1) Pengingat ke petugas untuk tiket yang melewati SLA
  const overdue = await prisma.saranMasuk.findMany({
    where: {
      status: { in: [...SARAN_OPEN_STATUSES] },
      sla_due_at: { lt: now },
      sla_reminded_at: null,
    },
    include: { Kotak: { select: { nama: true } } },
    take: 200,
  });

  for (const s of overdue) {
    try {
      const petugasIds = await resolvePetugasUserIds(s.tenant_id, s);
      const msg =
        `*PENGINGAT SLA KOTAK SARAN*\n` +
        `Tiket ${s.kode_tiket} (${s.Kotak.nama}) telah melewati batas tindak lanjut dan masih berstatus ${s.status}.\n` +
        `Mohon segera ditanggapi.`;
      if (petugasIds.length > 0) await sendWaToUsers(s.tenant_id, petugasIds, msg);
      await prisma.saranMasuk.update({ where: { id: s.id }, data: { sla_reminded_at: now } });
      reminded++;
    } catch {
      // lanjut
    }
  }

  // 2) Eskalasi ke pimpinan bila lewat SLA + masa tenggang dan belum ditangani
  const graceCut = new Date(now.getTime() - ESCALATION_GRACE_HOURS * 3600 * 1000);
  const toEscalate = await prisma.saranMasuk.findMany({
    where: {
      status: { in: [...SARAN_OPEN_STATUSES] },
      sla_due_at: { lt: graceCut },
      eskalasi_at: null,
    },
    include: { Kotak: { select: { nama: true } } },
    take: 200,
  });

  const managerCache = new Map<string, string[]>();
  for (const s of toEscalate) {
    try {
      let managers = managerCache.get(s.tenant_id);
      if (!managers) {
        managers = await resolveManagerUserIds(s.tenant_id);
        managerCache.set(s.tenant_id, managers);
      }
      const msg =
        `*ESKALASI KOTAK SARAN*\n` +
        `Tiket ${s.kode_tiket} (${s.Kotak.nama}) belum ditindaklanjuti lebih dari ${ESCALATION_GRACE_HOURS} jam setelah batas SLA.\n` +
        `Status: ${s.status}. Mohon arahan / percepatan penanganan.`;
      if (managers.length > 0) await sendWaToUsers(s.tenant_id, managers, msg);
      await prisma.saranMasuk.update({
        where: { id: s.id },
        data: { eskalasi_at: now, prioritas: s.prioritas === 'RENDAH' || s.prioritas === 'NORMAL' ? 'TINGGI' : s.prioritas },
      });
      escalated++;
    } catch {
      // lanjut
    }
  }

  return { reminded, escalated };
}
