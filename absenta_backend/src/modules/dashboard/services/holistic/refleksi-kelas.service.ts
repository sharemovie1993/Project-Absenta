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

  /**
   * Indeks Iklim Pembelajaran Agregat untuk Kepala Sekolah, Kurikulum & Kaprog.
   * 100% Privacy-Safe: TIDAK pernah mengembalikan nama guru, guru_id, maupun komentar teks mentah.
   */
  static async getSchoolClimateAggregate(
    tenantId: string,
    query: { scope?: string; jurusan_id?: string } = {}
  ) {
    const scope = String(query.scope || '1M').toUpperCase();
    const days = scope === '1W' ? 7 : scope === '1S' ? 180 : scope === '1Y' ? 365 : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const jurusanId = query.jurusan_id || undefined;

    // Jika filter jurusan aktif, ambil kelas_id milik jurusan tersebut
    let allowedKelasIds: string[] | undefined;
    if (jurusanId) {
      const kelasRows = await prisma.kelas.findMany({
        where: { tenant_id: tenantId, jurusan_id: jurusanId },
        select: { id: true },
      });
      allowedKelasIds = kelasRows.map((k) => k.id);
      if (allowedKelasIds.length === 0) {
        return {
          scope,
          min_respondents: K_ANONYMITY_MIN_RESPONDENTS,
          is_unlocked: false,
          total_responses: 0,
          total_prompts: 0,
          active_teachers_count: 0,
          total_teachers_count: 0,
          adoption_pct: 0,
          breakdown: null,
          by_jurusan: [],
          recommended_iht_focus: null,
        };
      }
    }

    const [prompts, totalTeachersCount, kelasMetaRows] = await Promise.all([
      prisma.refleksiKelasPrompt.findMany({
        where: {
          tenant_id: tenantId,
          created_at: { gte: since },
          ...(allowedKelasIds ? { kelas_id: { in: allowedKelasIds } } : {}),
        },
        select: {
          id: true,
          guru_id: true,
          kelas_id: true,
          Responses: {
            select: {
              pemahaman: true,
              ritme: true,
              suasana: true,
            },
          },
        },
      }),
      prisma.guru.count({
        where: { tenant_id: tenantId, jenis_ptk: 'PENDIDIK' },
      }),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, jurusan_id: true, Jurusan: { select: { nama: true } } },
      }),
    ]);

    const kelasJurusanMap = new Map(
      kelasMetaRows.map((k) => [
        k.id,
        { jurusan_id: k.jurusan_id || 'UMUM', jurusan_nama: k.Jurusan?.nama || 'Umum' },
      ])
    );

    const activeTeacherSet = new Set<string>();
    const allResponses: Array<{ pemahaman: string; ritme: string; suasana: string; jurusan_id: string; jurusan_nama: string }> = [];

    for (const p of prompts) {
      activeTeacherSet.add(p.guru_id);
      const jMeta = kelasJurusanMap.get(p.kelas_id) || { jurusan_id: 'UMUM', jurusan_nama: 'Umum' };
      for (const r of p.Responses) {
        allResponses.push({
          pemahaman: r.pemahaman,
          ritme: r.ritme,
          suasana: r.suasana,
          jurusan_id: jMeta.jurusan_id,
          jurusan_nama: jMeta.jurusan_nama,
        });
      }
    }

    const totalResponses = allResponses.length;
    const activeTeachersCount = activeTeacherSet.size;
    const adoptionPct = totalTeachersCount > 0 ? round1((activeTeachersCount / totalTeachersCount) * 100) : 0;
    const isUnlocked = totalResponses >= K_ANONYMITY_MIN_RESPONDENTS;

    if (!isUnlocked) {
      return {
        scope,
        min_respondents: K_ANONYMITY_MIN_RESPONDENTS,
        is_unlocked: false,
        total_responses: totalResponses,
        total_prompts: prompts.length,
        active_teachers_count: activeTeachersCount,
        total_teachers_count: totalTeachersCount,
        adoption_pct: adoptionPct,
        breakdown: null,
        by_jurusan: [],
        recommended_iht_focus: null,
      };
    }

    const pct = (cnt: number, tot: number) => (tot > 0 ? round1((cnt / tot) * 100) : 0);
    const countVal = (field: 'pemahaman' | 'ritme' | 'suasana', val: string) =>
      allResponses.filter((r) => r[field] === val).length;

    const breakdown = {
      pemahaman: {
        paham_pct: pct(countVal('pemahaman', 'PAHAM'), totalResponses),
        cukup_pct: pct(countVal('pemahaman', 'CUKUP'), totalResponses),
        bingung_pct: pct(countVal('pemahaman', 'BINGUNG'), totalResponses),
      },
      ritme: {
        pas_pct: pct(countVal('ritme', 'PAS'), totalResponses),
        cepat_pct: pct(countVal('ritme', 'CEPAT'), totalResponses),
        butuh_contoh_pct: pct(countVal('ritme', 'BUTUH_CONTOH'), totalResponses),
      },
      suasana: {
        nyaman_pct: pct(countVal('suasana', 'NYAMAN'), totalResponses),
        cukup_pct: pct(countVal('suasana', 'CUKUP'), totalResponses),
        tegang_pct: pct(countVal('suasana', 'TEGANG'), totalResponses),
      },
    };

    // Agregat per jurusan (hanya tampilkan jurusan dengan >= 5 responden agar K-Anonymity tetap terjaga)
    const jMap = new Map<
      string,
      { jurusan_id: string; jurusan_nama: string; total: number; paham: number; nyaman: number; butuh_contoh: number }
    >();
    for (const r of allResponses) {
      let row = jMap.get(r.jurusan_id);
      if (!row) {
        row = { jurusan_id: r.jurusan_id, jurusan_nama: r.jurusan_nama, total: 0, paham: 0, nyaman: 0, butuh_contoh: 0 };
        jMap.set(r.jurusan_id, row);
      }
      row.total += 1;
      if (r.pemahaman === 'PAHAM') row.paham += 1;
      if (r.suasana === 'NYAMAN') row.nyaman += 1;
      if (r.ritme === 'BUTUH_CONTOH') row.butuh_contoh += 1;
    }

    const byJurusan = Array.from(jMap.values())
      .filter((j) => j.total >= K_ANONYMITY_MIN_RESPONDENTS)
      .map((j) => ({
        jurusan_id: j.jurusan_id,
        jurusan_nama: j.jurusan_nama,
        total_responses: j.total,
        paham_pct: pct(j.paham, j.total),
        nyaman_pct: pct(j.nyaman, j.total),
        butuh_contoh_pct: pct(j.butuh_contoh, j.total),
      }))
      .sort((a, b) => b.paham_pct - a.paham_pct);

    let recommendedIhtFocus = 'Iklim pembelajaran kondusif — pertahankan budaya refleksi rutin.';
    if (breakdown.ritme.butuh_contoh_pct >= 25) {
      recommendedIhtFocus = 'Rekomendasi IHT: Penguatan metode praktik langsung & contoh kontekstual di kelas.';
    } else if (breakdown.suasana.tegang_pct >= 20) {
      recommendedIhtFocus = 'Rekomendasi IHT: Pembelajaran aktif, dialogis & pengelolaan kelas ramah siswa.';
    } else if (breakdown.pemahaman.bingung_pct >= 25 || breakdown.ritme.cepat_pct >= 25) {
      recommendedIhtFocus = 'Rekomendasi IHT: Pengaturan pacing materi & asesmen formatif cepat di tengah sesi.';
    }

    return {
      scope,
      min_respondents: K_ANONYMITY_MIN_RESPONDENTS,
      is_unlocked: true,
      total_responses: totalResponses,
      total_prompts: prompts.length,
      active_teachers_count: activeTeachersCount,
      total_teachers_count: totalTeachersCount,
      adoption_pct: adoptionPct,
      breakdown,
      by_jurusan: byJurusan,
      recommended_iht_focus: recommendedIhtFocus,
    };
  }
}
