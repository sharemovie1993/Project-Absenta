import crypto from 'crypto';
import { prisma } from '@/utils/prisma';

const K_ANONYMITY_MIN_RESPONDENTS = 5;

const VALID_PEMAHAMAN = new Set(['PAHAM', 'CUKUP', 'BINGUNG']);
const VALID_RITME = new Set(['PAS', 'CEPAT', 'BUTUH_CONTOH']);
const VALID_SUASANA = new Set(['NYAMAN', 'CUKUP', 'TEGANG']);

// Filter kata kasar dasar agar saran tetap sopan & menjaga martabat guru
const PROFANITY_PATTERNS: RegExp[] = [
  /\b(anjing|anjir|anjay|bangsat|bajingan|bego|bodoh|goblok|tolol|kontol|memek|ngentot|jancok|jancuk|asu|kampret|brengsek|tai|taik|setan|iblis|bacot|fuck|shit|bitch|asshole)\b/gi,
];

function sanitizeSuggestion(raw?: string | null): string | null {
  if (!raw) return null;
  let cleaned = String(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  for (const re of PROFANITY_PATTERNS) {
    cleaned = cleaned.replace(re, '***');
  }
  return cleaned.slice(0, 300);
}

function computeRespondentHash(siswaId: string, promptId: string): string {
  const secret = process.env.JWT_SECRET || process.env.APP_SECRET || 'absenta-refleksi-anon-salt';
  return crypto
    .createHmac('sha256', secret)
    .update(`${siswaId}::${promptId}`)
    .digest('hex');
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export class RefleksiKelasService {
  /**
   * Guru membuka permintaan refleksi anonim (berlaku 24 jam) untuk 1 kelas & mapel.
   */
  static async createPrompt(
    tenantId: string,
    userId: string,
    payload: {
      kelas_id: string;
      mapel_id: string;
      topik?: string;
      guru_id?: string;
      duration_hours?: number;
    }
  ) {
    let guruId = payload.guru_id || '';
    if (!guruId && userId) {
      const guruRow = await prisma.guru.findFirst({
        where: { tenant_id: tenantId, user_id: userId },
        select: { id: true },
      });
      guruId = guruRow?.id || '';
    }
    if (!guruId) {
      throw new Error('Profil guru tidak ditemukan.');
    }
    if (!payload.kelas_id || !payload.mapel_id) {
      throw new Error('Kelas dan mata pelajaran wajib dipilih.');
    }

    const now = new Date();
    // Cek apakah sudah ada prompt OPEN yang masih aktif untuk kombinasi ini
    const existing = await prisma.refleksiKelasPrompt.findFirst({
      where: {
        tenant_id: tenantId,
        guru_id: guruId,
        kelas_id: payload.kelas_id,
        mapel_id: payload.mapel_id,
        status: 'OPEN',
        expires_at: { gt: now },
      },
      orderBy: { created_at: 'desc' },
    });

    if (existing) {
      return { prompt: existing, already_open: true };
    }

    const activeTp = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: tenantId, is_active: true },
      select: {
        id: true,
        Semester: { where: { is_active: true }, select: { id: true }, take: 1 },
      },
    });

    const hours = Math.max(2, Math.min(72, Number(payload.duration_hours) || 24));
    const expiresAt = new Date(now.getTime() + hours * 60 * 60 * 1000);
    const cleanTopik = payload.topik ? String(payload.topik).trim().slice(0, 200) : null;

    const prompt = await prisma.refleksiKelasPrompt.create({
      data: {
        tenant_id: tenantId,
        guru_id: guruId,
        kelas_id: payload.kelas_id,
        mapel_id: payload.mapel_id,
        tahun_pelajaran_id: activeTp?.id || null,
        semester_id: activeTp?.Semester?.[0]?.id || null,
        topik: cleanTopik,
        status: 'OPEN',
        expires_at: expiresAt,
      },
    });

    return { prompt, already_open: false };
  }

  /**
   * Ringkasan privat refleksi kelas untuk Guru Pengampu.
   * Menerapkan K-Anonymity (min 5 responden) & mengacak urutan saran anonim.
   */
  static async getTeacherSummary(
    tenantId: string,
    userId: string,
    query: { guru_id?: string } = {}
  ) {
    let guruId = query.guru_id || '';
    if (!guruId && userId) {
      const guruRow = await prisma.guru.findFirst({
        where: { tenant_id: tenantId, user_id: userId },
        select: { id: true },
      });
      guruId = guruRow?.id || '';
    }

    if (!guruId) {
      return { min_respondents: K_ANONYMITY_MIN_RESPONDENTS, prompts: [] };
    }

    const prompts = await prisma.refleksiKelasPrompt.findMany({
      where: { tenant_id: tenantId, guru_id: guruId },
      include: {
        Responses: {
          select: {
            pemahaman: true,
            ritme: true,
            suasana: true,
            saran_teks: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
      take: 15,
    });

    if (prompts.length === 0) {
      return { min_respondents: K_ANONYMITY_MIN_RESPONDENTS, prompts: [] };
    }

    const kelasIds = Array.from(new Set(prompts.map((p) => p.kelas_id)));
    const mapelIds = Array.from(new Set(prompts.map((p) => p.mapel_id)));

    const [kelasRows, mapelRows] = await Promise.all([
      prisma.kelas.findMany({
        where: { id: { in: kelasIds } },
        select: { id: true, nama_kelas: true },
      }),
      prisma.mapel.findMany({
        where: { id: { in: mapelIds } },
        select: { id: true, nama_mapel: true },
      }),
    ]);

    const kelasMap = new Map(kelasRows.map((k) => [k.id, k.nama_kelas]));
    const mapelMap = new Map(mapelRows.map((m) => [m.id, m.nama_mapel]));
    const nowMs = Date.now();

    const formatted = prompts.map((p) => {
      const total = p.Responses.length;
      const isUnlocked = total >= K_ANONYMITY_MIN_RESPONDENTS;
      const isActive = p.status === 'OPEN' && p.expires_at.getTime() > nowMs;

      if (!isUnlocked) {
        return {
          id: p.id,
          kelas_id: p.kelas_id,
          nama_kelas: kelasMap.get(p.kelas_id) || '-',
          mapel_id: p.mapel_id,
          nama_mapel: mapelMap.get(p.mapel_id) || '-',
          topik: p.topik,
          is_active: isActive,
          expires_at: p.expires_at.toISOString(),
          created_at: p.created_at.toISOString(),
          total_responses: total,
          is_unlocked: false,
          breakdown: null,
          saran_list: [] as string[],
        };
      }

      const countOf = (field: 'pemahaman' | 'ritme' | 'suasana', val: string) =>
        p.Responses.filter((r) => r[field] === val).length;
      const pctOf = (cnt: number) => round1((cnt / total) * 100);

      // Kumpulkan saran teks lalu acak urutan (deterministic-free shuffle) agar waktu kirim tidak bisa ditebak
      const saranList = p.Responses
        .map((r) => r.saran_teks)
        .filter((t): t is string => Boolean(t && t.trim().length > 0));
      for (let i = saranList.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [saranList[i], saranList[j]] = [saranList[j], saranList[i]];
      }

      return {
        id: p.id,
        kelas_id: p.kelas_id,
        nama_kelas: kelasMap.get(p.kelas_id) || '-',
        mapel_id: p.mapel_id,
        nama_mapel: mapelMap.get(p.mapel_id) || '-',
        topik: p.topik,
        is_active: isActive,
        expires_at: p.expires_at.toISOString(),
        created_at: p.created_at.toISOString(),
        total_responses: total,
        is_unlocked: true,
        breakdown: {
          pemahaman: {
            paham_pct: pctOf(countOf('pemahaman', 'PAHAM')),
            cukup_pct: pctOf(countOf('pemahaman', 'CUKUP')),
            bingung_pct: pctOf(countOf('pemahaman', 'BINGUNG')),
          },
          ritme: {
            pas_pct: pctOf(countOf('ritme', 'PAS')),
            cepat_pct: pctOf(countOf('ritme', 'CEPAT')),
            butuh_contoh_pct: pctOf(countOf('ritme', 'BUTUH_CONTOH')),
          },
          suasana: {
            nyaman_pct: pctOf(countOf('suasana', 'NYAMAN')),
            cukup_pct: pctOf(countOf('suasana', 'CUKUP')),
            tegang_pct: pctOf(countOf('suasana', 'TEGANG')),
          },
        },
        saran_list: saranList.slice(0, 20),
      };
    });

    return {
      min_respondents: K_ANONYMITY_MIN_RESPONDENTS,
      prompts: formatted,
    };
  }

  /**
   * Daftar refleksi aktif untuk Siswa yang BELUM diisi oleh siswa tersebut.
   */
  static async getStudentPendingPrompts(tenantId: string, userId: string) {
    const siswa = await prisma.siswa.findFirst({
      where: { tenant_id: tenantId, user_id: userId },
      select: { id: true, kelas_id: true },
    });

    if (!siswa?.kelas_id) {
      return [];
    }

    const now = new Date();
    const activePrompts = await prisma.refleksiKelasPrompt.findMany({
      where: {
        tenant_id: tenantId,
        kelas_id: siswa.kelas_id,
        status: 'OPEN',
        expires_at: { gt: now },
      },
      orderBy: { created_at: 'desc' },
      take: 10,
    });

    if (activePrompts.length === 0) return [];

    // Cek mana yang sudah diisi via respondent_hash
    const hashPairs = activePrompts.map((p) => ({
      promptId: p.id,
      hash: computeRespondentHash(siswa.id, p.id),
    }));

    const submitted = await prisma.refleksiKelasResponse.findMany({
      where: {
        prompt_id: { in: hashPairs.map((h) => h.promptId) },
        respondent_hash: { in: hashPairs.map((h) => h.hash) },
      },
      select: { prompt_id: true },
    });
    const submittedIds = new Set(submitted.map((s) => s.prompt_id));

    const pending = activePrompts.filter((p) => !submittedIds.has(p.id));
    if (pending.length === 0) return [];

    const mapelIds = Array.from(new Set(pending.map((p) => p.mapel_id)));
    const guruIds = Array.from(new Set(pending.map((p) => p.guru_id)));

    const [mapelRows, guruRows] = await Promise.all([
      prisma.mapel.findMany({ where: { id: { in: mapelIds } }, select: { id: true, nama_mapel: true } }),
      prisma.guru.findMany({ where: { id: { in: guruIds } }, select: { id: true, nama_guru: true } }),
    ]);

    const mapelMap = new Map(mapelRows.map((m) => [m.id, m.nama_mapel]));
    const guruMap = new Map(guruRows.map((g) => [g.id, g.nama_guru]));

    return pending.map((p) => ({
      id: p.id,
      mapel_id: p.mapel_id,
      nama_mapel: mapelMap.get(p.mapel_id) || 'Mata Pelajaran',
      nama_guru: guruMap.get(p.guru_id) || 'Guru Pengampu',
      topik: p.topik,
      expires_at: p.expires_at.toISOString(),
    }));
  }

  /**
   * Siswa mengirim refleksi anonim (tanpa menyimpan siswa_id).
   */
  static async submitStudentResponse(
    tenantId: string,
    userId: string,
    payload: {
      prompt_id: string;
      pemahaman: string;
      ritme: string;
      suasana: string;
      saran_teks?: string;
    }
  ) {
    const siswa = await prisma.siswa.findFirst({
      where: { tenant_id: tenantId, user_id: userId },
      select: { id: true, kelas_id: true },
    });
    if (!siswa?.kelas_id) {
      throw new Error('Profil siswa tidak ditemukan.');
    }

    const pemahaman = String(payload.pemahaman || '').toUpperCase();
    const ritme = String(payload.ritme || '').toUpperCase();
    const suasana = String(payload.suasana || '').toUpperCase();

    if (!VALID_PEMAHAMAN.has(pemahaman) || !VALID_RITME.has(ritme) || !VALID_SUASANA.has(suasana)) {
      throw new Error('Pilihan refleksi tidak valid.');
    }

    const prompt = await prisma.refleksiKelasPrompt.findFirst({
      where: {
        id: payload.prompt_id,
        tenant_id: tenantId,
        kelas_id: siswa.kelas_id,
        status: 'OPEN',
        expires_at: { gt: new Date() },
      },
    });

    if (!prompt) {
      throw new Error('Sesi refleksi kelas sudah ditutup atau tidak ditemukan.');
    }

    const respondentHash = computeRespondentHash(siswa.id, prompt.id);
    const existing = await prisma.refleksiKelasResponse.findUnique({
      where: {
        prompt_id_respondent_hash: {
          prompt_id: prompt.id,
          respondent_hash: respondentHash,
        },
      },
      select: { id: true },
    });

    if (existing) {
      return { already_submitted: true };
    }

    await prisma.refleksiKelasResponse.create({
      data: {
        tenant_id: tenantId,
        prompt_id: prompt.id,
        respondent_hash: respondentHash,
        pemahaman,
        ritme,
        suasana,
        saran_teks: sanitizeSuggestion(payload.saran_teks),
      },
    });

    return { already_submitted: false };
  }
}
