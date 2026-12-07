import { prisma } from '@/utils/prisma';
import { SchoolPhaseService } from '@/modules/tenant/services/school-phase.service';

export const KAIH_HABITS = [
  { key: 'bangun_pagi', label: 'Bangun Pagi', shortLabel: 'Bangun Pagi' },
  { key: 'beribadah', label: 'Beribadah', shortLabel: 'Beribadah' },
  { key: 'berolahraga', label: 'Berolahraga', shortLabel: 'Olahraga' },
  { key: 'makan_sehat', label: 'Makan Sehat & Bergizi', shortLabel: 'Makan Sehat' },
  { key: 'gemar_belajar', label: 'Gemar Belajar', shortLabel: 'Belajar' },
  { key: 'bermasyarakat', label: 'Bermasyarakat', shortLabel: 'Bermasyarakat' },
  { key: 'tidur_cepat', label: 'Tidur Cepat', shortLabel: 'Tidur Cepat' },
] as const;

export type KaihHabitKey = (typeof KAIH_HABITS)[number]['key'];

export const KAIH_PREDIKAT_LABEL: Record<string, string> = {
  A: 'Sangat Baik (A)',
  B: 'Baik (B)',
  C: 'Cukup (C)',
  D: 'Perlu Bimbingan (D)',
};

function toDateOnlyUTC(dateStr?: string): Date {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return new Date(`${dateStr}T00:00:00.000Z`);
  }
  // Default: WIB (UTC+7) today
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowWib.getUTCDate()).padStart(2, '0');
  return new Date(`${y}-${m}-${d}T00:00:00.000Z`);
}

function formatDateYMD(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computePredikat(persentase: number): 'A' | 'B' | 'C' | 'D' {
  if (persentase >= 85) return 'A';
  if (persentase >= 70) return 'B';
  if (persentase >= 55) return 'C';
  return 'D';
}

export function buildAutoKaihNarrative(
  namaSiswa: string,
  habitRates: Record<KaihHabitKey, number>,
  totalHariIsi: number,
  predikat: 'A' | 'B' | 'C' | 'D'
): string {
  if (totalHariIsi === 0) {
    return '';
  }
  const ranked = KAIH_HABITS.map((h) => ({
    label: h.label.toLowerCase(),
    rate: habitRates[h.key] ?? 0,
  })).sort((a, b) => b.rate - a.rate);

  const strongest = ranked.slice(0, 3).filter((r) => r.rate >= 60).map((r) => r.label);
  const developing = ranked.slice(-2).filter((r) => r.rate < 70).map((r) => r.label);

  const firstName = (namaSiswa || 'Ananda').trim();
  const predikatPhrase: Record<'A' | 'B' | 'C' | 'D', string> = {
    A: 'sangat konsisten dalam menerapkan Gerakan 7 Kebiasaan Anak Indonesia Hebat',
    B: 'baik dan cukup konsisten dalam menerapkan Gerakan 7 Kebiasaan Anak Indonesia Hebat',
    C: 'mulai membiasakan diri dalam menerapkan Gerakan 7 Kebiasaan Anak Indonesia Hebat',
    D: 'perlu bimbingan dan pendampingan lebih lanjut dalam pembiasaan Gerakan 7 Kebiasaan Anak Indonesia Hebat',
  };

  let text = `${firstName} menunjukkan capaian yang ${predikatPhrase[predikat]}`;
  if (strongest.length > 0) {
    text += `, terutama pada pembiasaan ${strongest.join(', ')}`;
  }
  text += '.';
  if (developing.length > 0 && predikat !== 'A') {
    text += ` Perlu terus didorong konsistensinya pada pembiasaan ${developing.join(' dan ')}.`;
  }
  return text;
}

export interface KaihProgramConfig {
  is_active: boolean;
  program_label: string;
  start_date: string | null;
  end_date: string | null;
  require_photo: boolean;
  target_tingkat: string[]; // [] = semua tingkat, mis. ['10', '11'] = khusus tingkat X & XI
  is_within_schedule: boolean;
  is_eligible_for_student: boolean;
  effectively_open: boolean;
}

const KAIH_CONFIG_KEY = 'KAIH_PROGRAM_CONFIG';

class KaihService {
  async getProgramConfig(tenantId: string, user?: any): Promise<KaihProgramConfig> {
    const row = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: KAIH_CONFIG_KEY },
      orderBy: { updated_at: 'desc' },
    });

    let parsed: Partial<KaihProgramConfig> = {};
    if (row?.value) {
      try {
        parsed = JSON.parse(row.value);
      } catch {
        parsed = {};
      }
    }

    const is_active = Boolean(parsed.is_active ?? false);
    const program_label = (parsed.program_label || 'Gerakan 7 Kebiasaan Anak Indonesia Hebat').trim();
    const start_date = parsed.start_date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.start_date) ? parsed.start_date : null;
    const end_date = parsed.end_date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.end_date) ? parsed.end_date : null;
    const require_photo = Boolean(parsed.require_photo ?? false);
    const target_tingkat = Array.isArray(parsed.target_tingkat)
      ? Array.from(new Set(parsed.target_tingkat.map((t) => String(t).trim()).filter(Boolean)))
      : [];

    const todayStr = formatDateYMD(toDateOnlyUTC());
    const afterStart = !start_date || todayStr >= start_date;
    const beforeEnd = !end_date || todayStr <= end_date;
    const is_within_schedule = afterStart && beforeEnd;

    let is_eligible_for_student = true;
    const role = String(user?.role || '').toUpperCase();
    if (role === 'SISWA' && target_tingkat.length > 0) {
      try {
        const { tahun_pelajaran_id } = await this.resolveActivePeriod(tenantId);
        const siswa = await this.resolveSiswaForUser(tenantId, user, tahun_pelajaran_id);
        const studentTingkat = siswa.effectiveKelas?.tingkat != null ? String(siswa.effectiveKelas.tingkat) : '';
        is_eligible_for_student = Boolean(studentTingkat && target_tingkat.includes(studentTingkat));
      } catch {
        is_eligible_for_student = false;
      }
    }

    const effectively_open = is_active && is_within_schedule && is_eligible_for_student;

    return {
      is_active,
      program_label,
      start_date,
      end_date,
      require_photo,
      target_tingkat,
      is_within_schedule,
      is_eligible_for_student,
      effectively_open,
    };
  }

  async updateProgramConfig(
    tenantId: string,
    payload: {
      is_active: boolean;
      program_label?: string;
      start_date?: string | null;
      end_date?: string | null;
      require_photo?: boolean;
      target_tingkat?: string[];
    }
  ): Promise<KaihProgramConfig> {
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: KAIH_CONFIG_KEY },
    });
    let prevParsed: Partial<KaihProgramConfig> = {};
    if (existing?.value) {
      try {
        prevParsed = JSON.parse(existing.value);
      } catch {
        prevParsed = {};
      }
    }

    const cleanTargetTingkat =
      payload.target_tingkat !== undefined
        ? Array.from(new Set(payload.target_tingkat.map((t) => String(t).trim()).filter(Boolean)))
        : Array.isArray(prevParsed.target_tingkat)
        ? prevParsed.target_tingkat.map((t) => String(t))
        : [];

    const cleanValue = JSON.stringify({
      is_active: Boolean(payload.is_active),
      program_label: (payload.program_label || prevParsed.program_label || 'Gerakan 7 Kebiasaan Anak Indonesia Hebat').trim(),
      start_date: payload.start_date !== undefined ? payload.start_date || null : prevParsed.start_date || null,
      end_date: payload.end_date !== undefined ? payload.end_date || null : prevParsed.end_date || null,
      require_photo: payload.require_photo !== undefined ? Boolean(payload.require_photo) : Boolean(prevParsed.require_photo ?? false),
      target_tingkat: cleanTargetTingkat,
    });

    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value: cleanValue, description: 'Pengaturan Aktivasi & Periode Program 7 KAIH' },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: KAIH_CONFIG_KEY,
          value: cleanValue,
          description: 'Pengaturan Aktivasi & Periode Program 7 KAIH',
        },
      });
    }

    void SchoolPhaseService.invalidatePhaseCache(tenantId);

    return this.getProgramConfig(tenantId);
  }

  async resolveActivePeriod(tenantId: string, tpId?: string, semId?: string) {
    let tahun_pelajaran_id = tpId;
    let semester_id = semId;

    if (!tahun_pelajaran_id) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      if (!activeTp) {
        const latestTp = await prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId },
          orderBy: { created_at: 'desc' },
          select: { id: true },
        });
        tahun_pelajaran_id = latestTp?.id;
      } else {
        tahun_pelajaran_id = activeTp.id;
      }
    }

    if (!semester_id) {
      const activeSem = await prisma.semester.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      if (!activeSem) {
        const latestSem = await prisma.semester.findFirst({
          where: { tenant_id: tenantId },
          orderBy: { created_at: 'desc' },
          select: { id: true },
        });
        semester_id = latestSem?.id;
      } else {
        semester_id = activeSem.id;
      }
    }

    if (!tahun_pelajaran_id || !semester_id) {
      throw new Error('Periode Tahun Pelajaran atau Semester aktif belum dikonfigurasi.');
    }

    return { tahun_pelajaran_id, semester_id };
  }

  async resolveSiswaForUser(tenantId: string, user: any, tahunPelajaranId: string) {
    const siswa = await prisma.siswa.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [
          ...(user?.siswa_id ? [{ id: user.siswa_id }] : []),
          ...(user?.id ? [{ user_id: user.id }] : []),
        ],
      },
      select: {
        id: true,
        nis: true,
        nama_siswa: true,
        kelas_id: true,
        Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
      },
    });

    if (!siswa) {
      throw new Error('Data siswa untuk akun ini tidak ditemukan.');
    }

    // Cek penempatan kelas pada tahun pelajaran aktif (SiswaAkademik)
    const sa = await prisma.siswaAkademik.findFirst({
      where: {
        siswa_id: siswa.id,
        tahun_pelajaran_id: tahunPelajaranId,
      },
      select: {
        kelas_id: true,
        kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
      },
    });

    const effectiveKelasId = sa?.kelas_id || siswa.kelas_id || null;
    const effectiveKelas = sa?.kelas || siswa.Kelas || null;

    return {
      ...siswa,
      effectiveKelasId,
      effectiveKelas,
    };
  }

  private computeHabitRates(entries: any[]): Record<KaihHabitKey, number> {
    const total = entries.length || 1;
    const rates = {} as Record<KaihHabitKey, number>;
    for (const h of KAIH_HABITS) {
      const doneCount = entries.filter((e) => Boolean(e[h.key])).length;
      rates[h.key] = entries.length > 0 ? Math.round((doneCount / total) * 100) : 0;
    }
    return rates;
  }

  private computeStreak(entries: { tanggal: Date; skor_harian: number }[], referenceDate: Date): number {
    const filledDates = new Set(
      entries.filter((e) => e.skor_harian > 0).map((e) => formatDateYMD(e.tanggal))
    );
    let streak = 0;
    const cursor = new Date(referenceDate.getTime());
    // If today is not yet filled, start checking from yesterday so streak doesn't falsely show 0 mid-day
    if (!filledDates.has(formatDateYMD(cursor))) {
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    while (filledDates.has(formatDateYMD(cursor))) {
      streak++;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    return streak;
  }

  async recalculateSemesterRekap(
    tenantId: string,
    siswaId: string,
    kelasId: string | null,
    tahunPelajaranId: string,
    semesterId: string,
    forceRegenerateNarrative = false
  ) {
    const [siswa, entries, existing] = await Promise.all([
      prisma.siswa.findFirst({
        where: { id: siswaId, tenant_id: tenantId },
        select: { nama_siswa: true },
      }),
      prisma.kaihJurnalHarian.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: siswaId,
          tahun_pelajaran_id: tahunPelajaranId,
          semester_id: semesterId,
        },
        select: {
          skor_harian: true,
          bangun_pagi: true,
          beribadah: true,
          berolahraga: true,
          makan_sehat: true,
          gemar_belajar: true,
          bermasyarakat: true,
          tidur_cepat: true,
        },
      }),
      prisma.kaihRekapSemester.findUnique({
        where: {
          unique_kaih_rekap_semester: {
            tenant_id: tenantId,
            siswa_id: siswaId,
            tahun_pelajaran_id: tahunPelajaranId,
            semester_id: semesterId,
          },
        },
      }),
    ]);

    if (existing?.is_locked && !forceRegenerateNarrative) {
      return existing;
    }

    const totalHariIsi = entries.length;
    const sumSkor = entries.reduce((acc, e) => acc + (e.skor_harian || 0), 0);
    const rataSkor = totalHariIsi > 0 ? Number((sumSkor / totalHariIsi).toFixed(2)) : 0;
    const persentase = totalHariIsi > 0 ? Number(((rataSkor / 7) * 100).toFixed(1)) : 0;
    const predikat = computePredikat(persentase);
    const habitRates = this.computeHabitRates(entries);
    const autoNarasi = buildAutoKaihNarrative(
      siswa?.nama_siswa || 'Ananda',
      habitRates,
      totalHariIsi,
      predikat
    );

    const nextDeskripsi =
      forceRegenerateNarrative || !existing?.deskripsi_rapor
        ? autoNarasi
        : existing.deskripsi_rapor;

    return prisma.kaihRekapSemester.upsert({
      where: {
        unique_kaih_rekap_semester: {
          tenant_id: tenantId,
          siswa_id: siswaId,
          tahun_pelajaran_id: tahunPelajaranId,
          semester_id: semesterId,
        },
      },
      create: {
        tenant_id: tenantId,
        siswa_id: siswaId,
        kelas_id: kelasId,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        total_hari_isi: totalHariIsi,
        rata_skor: rataSkor,
        persentase_capaian: persentase,
        predikat,
        deskripsi_rapor: autoNarasi || null,
      },
      update: {
        kelas_id: kelasId || existing?.kelas_id || null,
        total_hari_isi: totalHariIsi,
        rata_skor: rataSkor,
        persentase_capaian: persentase,
        predikat,
        ...(forceRegenerateNarrative || !existing?.deskripsi_rapor
          ? { deskripsi_rapor: nextDeskripsi || null }
          : {}),
      },
    });
  }

  async getMyJournal(
    tenantId: string,
    user: any,
    params: { tanggal?: string; tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    const { tahun_pelajaran_id, semester_id } = await this.resolveActivePeriod(
      tenantId,
      params.tahun_pelajaran_id,
      params.semester_id
    );
    const siswa = await this.resolveSiswaForUser(tenantId, user, tahun_pelajaran_id);
    const targetDate = toDateOnlyUTC(params.tanggal);
    const todayDate = toDateOnlyUTC();

    const [entry, semesterEntries, rekap] = await Promise.all([
      prisma.kaihJurnalHarian.findUnique({
        where: {
          unique_kaih_jurnal_siswa_tanggal: {
            tenant_id: tenantId,
            siswa_id: siswa.id,
            tanggal: targetDate,
          },
        },
      }),
      prisma.kaihJurnalHarian.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: siswa.id,
          tahun_pelajaran_id,
          semester_id,
        },
        orderBy: { tanggal: 'desc' },
        take: 60,
      }),
      prisma.kaihRekapSemester.findUnique({
        where: {
          unique_kaih_rekap_semester: {
            tenant_id: tenantId,
            siswa_id: siswa.id,
            tahun_pelajaran_id,
            semester_id,
          },
        },
      }),
    ]);

    const habitRates = this.computeHabitRates(semesterEntries);
    const streak = this.computeStreak(semesterEntries, todayDate);
    const totalHariIsi = semesterEntries.length;
    const rataSkor =
      totalHariIsi > 0
        ? Number((semesterEntries.reduce((a, b) => a + b.skor_harian, 0) / totalHariIsi).toFixed(2))
        : 0;
    const persentase = totalHariIsi > 0 ? Number(((rataSkor / 7) * 100).toFixed(1)) : 0;
    const predikat = (rekap?.predikat as 'A' | 'B' | 'C' | 'D') || computePredikat(persentase);

    return {
      periode: { tahun_pelajaran_id, semester_id },
      siswa: {
        id: siswa.id,
        nis: siswa.nis,
        nama_siswa: siswa.nama_siswa,
        kelas: siswa.effectiveKelas?.nama_kelas || '-',
        tingkat: siswa.effectiveKelas?.tingkat || null,
      },
      tanggal: formatDateYMD(targetDate),
      today: formatDateYMD(todayDate),
      entry: entry
        ? { ...entry, tanggal: formatDateYMD(entry.tanggal) }
        : null,
      stats: {
        streak_hari: streak,
        total_hari_isi: totalHariIsi,
        rata_skor: rataSkor,
        persentase_capaian: persentase,
        predikat,
        predikat_label: KAIH_PREDIKAT_LABEL[predikat] || predikat,
        habit_rates: habitRates,
        verified_count: semesterEntries.filter((e) => e.verified_by_walas).length,
      },
      rekap_semester: rekap
        ? {
            predikat: rekap.predikat,
            deskripsi_rapor: rekap.deskripsi_rapor,
            catatan_wali: rekap.catatan_wali,
            is_locked: rekap.is_locked,
          }
        : null,
      history: semesterEntries.slice(0, 30).map((e) => ({
        id: e.id,
        tanggal: formatDateYMD(e.tanggal),
        skor_harian: e.skor_harian,
        bangun_pagi: e.bangun_pagi,
        beribadah: e.beribadah,
        berolahraga: e.berolahraga,
        makan_sehat: e.makan_sehat,
        gemar_belajar: e.gemar_belajar,
        bermasyarakat: e.bermasyarakat,
        tidur_cepat: e.tidur_cepat,
        verified_by_walas: e.verified_by_walas,
      })),
    };
  }

  async upsertMyJournal(
    tenantId: string,
    user: any,
    payload: {
      tanggal?: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      bangun_pagi: boolean;
      jam_bangun?: string | null;
      beribadah: boolean;
      catatan_ibadah?: string | null;
      berolahraga: boolean;
      catatan_olahraga?: string | null;
      makan_sehat: boolean;
      catatan_makan?: string | null;
      gemar_belajar: boolean;
      catatan_belajar?: string | null;
      bermasyarakat: boolean;
      catatan_masyarakat?: string | null;
      tidur_cepat: boolean;
      jam_tidur?: string | null;
      catatan_siswa?: string | null;
      foto_bukti_json?: Record<string, string> | null;
    }
  ) {
    const programConfig = await this.getProgramConfig(tenantId, user);
    if (!programConfig.is_active) {
      throw new Error('Program 7 KAIH sedang dinonaktifkan oleh sekolah.');
    }
    if (!programConfig.is_within_schedule) {
      throw new Error('Pengisian Jurnal 7 KAIH berada di luar rentang tanggal aktif program.');
    }
    if (!programConfig.is_eligible_for_student) {
      throw new Error('Program 7 KAIH saat ini tidak ditujukan untuk tingkat kelas Anda.');
    }

    const { tahun_pelajaran_id, semester_id } = await this.resolveActivePeriod(
      tenantId,
      payload.tahun_pelajaran_id,
      payload.semester_id
    );
    const siswa = await this.resolveSiswaForUser(tenantId, user, tahun_pelajaran_id);
    const targetDate = toDateOnlyUTC(payload.tanggal);
    const todayDate = toDateOnlyUTC();

    const diffDays = Math.round((todayDate.getTime() - targetDate.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays < 0) {
      throw new Error('Tidak dapat mengisi jurnal untuk tanggal yang akan datang.');
    }
    if (diffDays > 14) {
      throw new Error('Pengisian mundur dibatasi maksimal 14 hari terakhir.');
    }

    const skor_harian = [
      payload.bangun_pagi,
      payload.beribadah,
      payload.berolahraga,
      payload.makan_sehat,
      payload.gemar_belajar,
      payload.bermasyarakat,
      payload.tidur_cepat,
    ].filter(Boolean).length;

    if (programConfig.require_photo && skor_harian > 0) {
      const photoCount =
        payload.foto_bukti_json && typeof payload.foto_bukti_json === 'object'
          ? Object.values(payload.foto_bukti_json).filter(Boolean).length
          : 0;
      if (photoCount === 0) {
        throw new Error('Sekolah mewajibkan minimal 1 foto bukti kegiatan pada jurnal hari ini.');
      }
    }

    const saved = await prisma.kaihJurnalHarian.upsert({
      where: {
        unique_kaih_jurnal_siswa_tanggal: {
          tenant_id: tenantId,
          siswa_id: siswa.id,
          tanggal: targetDate,
        },
      },
      create: {
        tenant_id: tenantId,
        siswa_id: siswa.id,
        kelas_id: siswa.effectiveKelasId,
        tahun_pelajaran_id,
        semester_id,
        tanggal: targetDate,
        bangun_pagi: Boolean(payload.bangun_pagi),
        jam_bangun: payload.jam_bangun || null,
        beribadah: Boolean(payload.beribadah),
        catatan_ibadah: payload.catatan_ibadah || null,
        berolahraga: Boolean(payload.berolahraga),
        catatan_olahraga: payload.catatan_olahraga || null,
        makan_sehat: Boolean(payload.makan_sehat),
        catatan_makan: payload.catatan_makan || null,
        gemar_belajar: Boolean(payload.gemar_belajar),
        catatan_belajar: payload.catatan_belajar || null,
        bermasyarakat: Boolean(payload.bermasyarakat),
        catatan_masyarakat: payload.catatan_masyarakat || null,
        tidur_cepat: Boolean(payload.tidur_cepat),
        jam_tidur: payload.jam_tidur || null,
        skor_harian,
        catatan_siswa: payload.catatan_siswa || null,
        foto_bukti_json: (payload.foto_bukti_json ?? undefined) as any,
      },
      update: {
        kelas_id: siswa.effectiveKelasId,
        bangun_pagi: Boolean(payload.bangun_pagi),
        jam_bangun: payload.jam_bangun || null,
        beribadah: Boolean(payload.beribadah),
        catatan_ibadah: payload.catatan_ibadah || null,
        berolahraga: Boolean(payload.berolahraga),
        catatan_olahraga: payload.catatan_olahraga || null,
        makan_sehat: Boolean(payload.makan_sehat),
        catatan_makan: payload.catatan_makan || null,
        gemar_belajar: Boolean(payload.gemar_belajar),
        catatan_belajar: payload.catatan_belajar || null,
        bermasyarakat: Boolean(payload.bermasyarakat),
        catatan_masyarakat: payload.catatan_masyarakat || null,
        tidur_cepat: Boolean(payload.tidur_cepat),
        jam_tidur: payload.jam_tidur || null,
        skor_harian,
        catatan_siswa: payload.catatan_siswa || null,
        ...(payload.foto_bukti_json !== undefined
          ? { foto_bukti_json: (payload.foto_bukti_json ?? null) as any }
          : {}),
      },
    });

    await this.recalculateSemesterRekap(
      tenantId,
      siswa.id,
      siswa.effectiveKelasId,
      tahun_pelajaran_id,
      semester_id,
      false
    );

    return {
      ...saved,
      tanggal: formatDateYMD(saved.tanggal),
    };
  }

  private async resolveAllowedKelasIdsForUser(tenantId: string, user: any): Promise<string[] | null> {
    const role = String(user?.role || '').toUpperCase();
    const globalRoles = [
      'SUPER_ADMIN',
      'SUPERADMIN',
      'ADMIN',
      'ADMIN_SEKOLAH',
      'KEPALA_SEKOLAH',
      'WAKA_KESISWAAN',
      'WAKA_KURIKULUM',
      'KESISWAAN',
      'BK',
      'GURU_BK',
      'OPERATOR',
    ];
    if (globalRoles.includes(role)) {
      return null; // full tenant scope
    }

    // Check if user is a Guru / Wali Kelas
    const guru = await prisma.guru.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [
          ...(user?.guru_id ? [{ id: user.guru_id }] : []),
          ...(user?.id ? [{ user_id: user.id }] : []),
        ],
      },
      select: { id: true },
    });

    if (!guru) return [];

    // Check structural & homeroom assignments via OrganizationalAssignment
    const userId = user?.id;
    if (!userId) return [];

    const assignments = await prisma.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        user_id: userId,
        is_active: true,
      },
      select: {
        kelas_id: true,
        Position: { select: { code: true } },
      },
    });

    const globalCodes = new Set([
      'WAKA_KESISWAAN',
      'KEPALA_SEKOLAH',
      'WAKA_KURIKULUM',
      'KOORDINATOR_BK',
      'GURU_BK',
      'STAF_KESISWAAN',
    ]);
    if (assignments.some((a) => globalCodes.has(String(a.Position?.code || '').toUpperCase()))) {
      return null;
    }

    return Array.from(
      new Set(assignments.map((a) => a.kelas_id).filter((id): id is string => Boolean(id)))
    );
  }

  async getMonitoringSummary(
    tenantId: string,
    user: any,
    filters: {
      tahun_pelajaran_id?: string;
      semester_id?: string;
      kelas_id?: string;
      tingkat?: string;
      tanggal?: string;
      search?: string;
    }
  ) {
    const { tahun_pelajaran_id, semester_id } = await this.resolveActivePeriod(
      tenantId,
      filters.tahun_pelajaran_id,
      filters.semester_id
    );
    const targetDate = toDateOnlyUTC(filters.tanggal);

    const allowedKelasIds = await this.resolveAllowedKelasIdsForUser(tenantId, user);

    const kelasWhere: any = { tenant_id: tenantId };
    if (allowedKelasIds !== null) {
      if (allowedKelasIds.length === 0) {
        return {
          periode: { tahun_pelajaran_id, semester_id },
          tanggal: formatDateYMD(targetDate),
          kpi: {
            total_siswa: 0,
            sudah_isi_hari_ini: 0,
            persentase_hari_ini: 0,
            rata_skor_semester: 0,
            total_terverifikasi: 0,
            perlu_perhatian: 0,
          },
          habit_breakdown: KAIH_HABITS.map((h) => ({ ...h, persentase: 0 })),
          students: [],
        };
      }
      kelasWhere.id = filters.kelas_id && allowedKelasIds.includes(filters.kelas_id)
        ? filters.kelas_id
        : { in: allowedKelasIds };
    } else if (filters.kelas_id) {
      kelasWhere.id = filters.kelas_id;
    }

    if (filters.tingkat) {
      const parsedTingkat = Number(filters.tingkat);
      if (!Number.isNaN(parsedTingkat)) {
        kelasWhere.tingkat = parsedTingkat;
      }
    }

    const matchingClasses = await prisma.kelas.findMany({
      where: kelasWhere,
      select: { id: true, nama_kelas: true, tingkat: true },
    });
    const classIds = matchingClasses.map((c) => c.id);
    if (classIds.length === 0) {
      return {
        periode: { tahun_pelajaran_id, semester_id },
        tanggal: formatDateYMD(targetDate),
        kpi: {
          total_siswa: 0,
          sudah_isi_hari_ini: 0,
          persentase_hari_ini: 0,
          rata_skor_semester: 0,
          total_terverifikasi: 0,
          perlu_perhatian: 0,
        },
        habit_breakdown: KAIH_HABITS.map((h) => ({ ...h, persentase: 0 })),
        students: [],
      };
    }

    const classMap = new Map(matchingClasses.map((c) => [c.id, c]));

    // Fetch students via SiswaAkademik for the selected tahun_pelajaran_id (with fallback to siswa.kelas_id)
    const saList = await prisma.siswaAkademik.findMany({
      where: {
        tahun_pelajaran_id,
        kelas_id: { in: classIds },
        status: 'AKTIF',
        siswa: { tenant_id: tenantId },
      },
      include: {
        siswa: {
          select: { id: true, nis: true, nama_siswa: true },
        },
      },
      orderBy: [{ kelas: { nama_kelas: 'asc' } }, { siswa: { nama_siswa: 'asc' } }],
    });

    let studentRows = saList
      .filter((s) => s.siswa)
      .map((s) => ({
        siswa_id: s.siswa.id,
        nis: s.siswa.nis || '-',
        nama_siswa: s.siswa.nama_siswa,
        kelas_id: s.kelas_id,
        nama_kelas: classMap.get(s.kelas_id)?.nama_kelas || '-',
        tingkat: (classMap.get(s.kelas_id)?.tingkat ?? null) as number | null,
      }));

    if (studentRows.length === 0) {
      const directSiswa = await prisma.siswa.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: { in: classIds },
        },
        select: { id: true, nis: true, nama_siswa: true, kelas_id: true },
        orderBy: { nama_siswa: 'asc' },
      });
      studentRows = directSiswa.map((s) => ({
        siswa_id: s.id,
        nis: s.nis || '-',
        nama_siswa: s.nama_siswa,
        kelas_id: s.kelas_id || '',
        nama_kelas: (s.kelas_id ? classMap.get(s.kelas_id)?.nama_kelas : undefined) || '-',
        tingkat: (s.kelas_id ? classMap.get(s.kelas_id)?.tingkat ?? null : null) as number | null,
      }));
    }

    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      studentRows = studentRows.filter(
        (s) =>
          s.nama_siswa.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.nama_kelas.toLowerCase().includes(q)
      );
    }

    const studentIds = studentRows.map((s) => s.siswa_id);
    if (studentIds.length === 0) {
      return {
        periode: { tahun_pelajaran_id, semester_id },
        tanggal: formatDateYMD(targetDate),
        kpi: {
          total_siswa: 0,
          sudah_isi_hari_ini: 0,
          persentase_hari_ini: 0,
          rata_skor_semester: 0,
          total_terverifikasi: 0,
          perlu_perhatian: 0,
        },
        habit_breakdown: KAIH_HABITS.map((h) => ({ ...h, persentase: 0 })),
        students: [],
      };
    }

    const [todayEntries, semesterEntries, rekapList] = await Promise.all([
      prisma.kaihJurnalHarian.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: studentIds },
          tanggal: targetDate,
        },
      }),
      prisma.kaihJurnalHarian.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: studentIds },
          tahun_pelajaran_id,
          semester_id,
        },
        select: {
          siswa_id: true,
          skor_harian: true,
          verified_by_walas: true,
          bangun_pagi: true,
          beribadah: true,
          berolahraga: true,
          makan_sehat: true,
          gemar_belajar: true,
          bermasyarakat: true,
          tidur_cepat: true,
        },
      }),
      prisma.kaihRekapSemester.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: { in: studentIds },
          tahun_pelajaran_id,
          semester_id,
        },
      }),
    ]);

    const todayMap = new Map(todayEntries.map((e) => [e.siswa_id, e]));
    const rekapMap = new Map(rekapList.map((r) => [r.siswa_id, r]));

    // Aggregate semester entries per student
    const aggMap = new Map<string, { count: number; sumSkor: number; verified: number }>();
    for (const e of semesterEntries) {
      const cur = aggMap.get(e.siswa_id) || { count: 0, sumSkor: 0, verified: 0 };
      cur.count += 1;
      cur.sumSkor += e.skor_harian;
      if (e.verified_by_walas) cur.verified += 1;
      aggMap.set(e.siswa_id, cur);
    }

    const habitRatesGlobal = this.computeHabitRates(semesterEntries);
    const habit_breakdown = KAIH_HABITS.map((h) => ({
      ...h,
      persentase: habitRatesGlobal[h.key] ?? 0,
    }));

    let sudahIsiHariIni = 0;
    let totalVerifiedEntries = 0;
    let perluPerhatian = 0;
    let sumRataSkor = 0;
    let countWithEntries = 0;

    const students = studentRows.map((s) => {
      const todayRow = todayMap.get(s.siswa_id);
      const agg = aggMap.get(s.siswa_id) || { count: 0, sumSkor: 0, verified: 0 };
      const rekap = rekapMap.get(s.siswa_id);

      const rataSkor = agg.count > 0 ? Number((agg.sumSkor / agg.count).toFixed(2)) : 0;
      const persentase = agg.count > 0 ? Number(((rataSkor / 7) * 100).toFixed(1)) : 0;
      const predikat = (rekap?.predikat as 'A' | 'B' | 'C' | 'D') || (agg.count > 0 ? computePredikat(persentase) : '-');

      if (todayRow) sudahIsiHariIni++;
      totalVerifiedEntries += agg.verified;
      if (agg.count > 0) {
        sumRataSkor += rataSkor;
        countWithEntries++;
      }
      if (agg.count === 0 || persentase < 55) {
        perluPerhatian++;
      }

      return {
        siswa_id: s.siswa_id,
        nis: s.nis,
        nama_siswa: s.nama_siswa,
        kelas_id: s.kelas_id,
        nama_kelas: s.nama_kelas,
        tingkat: s.tingkat,
        isi_hari_ini: Boolean(todayRow),
        skor_hari_ini: todayRow?.skor_harian ?? null,
        today_jurnal_id: todayRow?.id ?? null,
        today_verified: todayRow?.verified_by_walas ?? false,
        today_photo_count:
          todayRow?.foto_bukti_json && typeof todayRow.foto_bukti_json === 'object'
            ? Object.values(todayRow.foto_bukti_json as Record<string, unknown>).filter(Boolean).length
            : 0,
        total_hari_isi: agg.count,
        verified_hari: agg.verified,
        rata_skor: rataSkor,
        persentase_capaian: persentase,
        predikat,
        deskripsi_rapor: rekap?.deskripsi_rapor || '',
        catatan_wali: rekap?.catatan_wali || '',
        is_locked: rekap?.is_locked ?? false,
      };
    });

    const totalSiswa = students.length;

    return {
      periode: { tahun_pelajaran_id, semester_id },
      tanggal: formatDateYMD(targetDate),
      kpi: {
        total_siswa: totalSiswa,
        sudah_isi_hari_ini: sudahIsiHariIni,
        persentase_hari_ini: totalSiswa > 0 ? Number(((sudahIsiHariIni / totalSiswa) * 100).toFixed(1)) : 0,
        rata_skor_semester: countWithEntries > 0 ? Number((sumRataSkor / countWithEntries).toFixed(2)) : 0,
        total_terverifikasi: totalVerifiedEntries,
        perlu_perhatian: perluPerhatian,
      },
      habit_breakdown,
      students,
    };
  }

  async getStudentDetail(
    tenantId: string,
    siswaId: string,
    params: { tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    const { tahun_pelajaran_id, semester_id } = await this.resolveActivePeriod(
      tenantId,
      params.tahun_pelajaran_id,
      params.semester_id
    );

    const [siswa, entries, rekap] = await Promise.all([
      prisma.siswa.findFirst({
        where: { id: siswaId, tenant_id: tenantId },
        select: {
          id: true,
          nis: true,
          nama_siswa: true,
          Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
        },
      }),
      prisma.kaihJurnalHarian.findMany({
        where: {
          tenant_id: tenantId,
          siswa_id: siswaId,
          tahun_pelajaran_id,
          semester_id,
        },
        orderBy: { tanggal: 'desc' },
        take: 45,
      }),
      prisma.kaihRekapSemester.findUnique({
        where: {
          unique_kaih_rekap_semester: {
            tenant_id: tenantId,
            siswa_id: siswaId,
            tahun_pelajaran_id,
            semester_id,
          },
        },
      }),
    ]);

    if (!siswa) {
      throw new Error('Data siswa tidak ditemukan.');
    }

    const habitRates = this.computeHabitRates(entries);
    const totalHariIsi = entries.length;
    const rataSkor =
      totalHariIsi > 0
        ? Number((entries.reduce((a, b) => a + b.skor_harian, 0) / totalHariIsi).toFixed(2))
        : 0;
    const persentase = totalHariIsi > 0 ? Number(((rataSkor / 7) * 100).toFixed(1)) : 0;
    const computedPredikat = computePredikat(persentase);

    return {
      periode: { tahun_pelajaran_id, semester_id },
      siswa,
      stats: {
        total_hari_isi: totalHariIsi,
        rata_skor: rataSkor,
        persentase_capaian: persentase,
        predikat: (rekap?.predikat as 'A' | 'B' | 'C' | 'D') || computedPredikat,
        habit_rates: habitRates,
      },
      rekap: rekap || {
        predikat: computedPredikat,
        deskripsi_rapor: buildAutoKaihNarrative(siswa.nama_siswa, habitRates, totalHariIsi, computedPredikat),
        catatan_wali: '',
        is_locked: false,
      },
      entries: entries.map((e) => ({
        ...e,
        tanggal: formatDateYMD(e.tanggal),
      })),
    };
  }

  async verifyEntries(
    tenantId: string,
    verifierUserId: string,
    payload: { jurnal_ids: string[]; verified: boolean; catatan_verifikasi?: string }
  ) {
    if (!payload.jurnal_ids || payload.jurnal_ids.length === 0) {
      return { updated: 0 };
    }
    const result = await prisma.kaihJurnalHarian.updateMany({
      where: {
        tenant_id: tenantId,
        id: { in: payload.jurnal_ids },
      },
      data: {
        verified_by_walas: payload.verified,
        verified_at: payload.verified ? new Date() : null,
        verified_by_id: payload.verified ? verifierUserId : null,
        ...(payload.catatan_verifikasi !== undefined
          ? { catatan_verifikasi: payload.catatan_verifikasi }
          : {}),
      },
    });
    return { updated: result.count };
  }

  async saveSemesterRekap(
    tenantId: string,
    actorUserId: string,
    payload: {
      siswa_id: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      predikat?: 'A' | 'B' | 'C' | 'D';
      deskripsi_rapor?: string;
      catatan_wali?: string;
      is_locked?: boolean;
    }
  ) {
    const { tahun_pelajaran_id, semester_id } = await this.resolveActivePeriod(
      tenantId,
      payload.tahun_pelajaran_id,
      payload.semester_id
    );

    const siswa = await prisma.siswa.findFirst({
      where: { id: payload.siswa_id, tenant_id: tenantId },
      select: { id: true, kelas_id: true },
    });
    if (!siswa) {
      throw new Error('Siswa tidak ditemukan.');
    }

    // Ensure base stats are fresh
    await this.recalculateSemesterRekap(
      tenantId,
      siswa.id,
      siswa.kelas_id,
      tahun_pelajaran_id,
      semester_id,
      false
    );

    return prisma.kaihRekapSemester.update({
      where: {
        unique_kaih_rekap_semester: {
          tenant_id: tenantId,
          siswa_id: siswa.id,
          tahun_pelajaran_id,
          semester_id,
        },
      },
      data: {
        ...(payload.predikat ? { predikat: payload.predikat } : {}),
        ...(payload.deskripsi_rapor !== undefined ? { deskripsi_rapor: payload.deskripsi_rapor } : {}),
        ...(payload.catatan_wali !== undefined ? { catatan_wali: payload.catatan_wali } : {}),
        ...(payload.is_locked !== undefined
          ? {
              is_locked: payload.is_locked,
              locked_at: payload.is_locked ? new Date() : null,
              locked_by: payload.is_locked ? actorUserId : null,
            }
          : {}),
      },
    });
  }

  async autoGenerateNarratives(
    tenantId: string,
    user: any,
    params: { kelas_id?: string; tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    const { tahun_pelajaran_id, semester_id } = await this.resolveActivePeriod(
      tenantId,
      params.tahun_pelajaran_id,
      params.semester_id
    );

    const summary = await this.getMonitoringSummary(tenantId, user, {
      tahun_pelajaran_id,
      semester_id,
      kelas_id: params.kelas_id,
    });

    let generatedCount = 0;
    for (const s of summary.students) {
      if (s.total_hari_isi > 0 && !s.is_locked) {
        await this.recalculateSemesterRekap(
          tenantId,
          s.siswa_id,
          s.kelas_id || null,
          tahun_pelajaran_id,
          semester_id,
          true
        );
        generatedCount++;
      }
    }

    return { generated: generatedCount, total_students: summary.students.length };
  }
}

export const kaihService = new KaihService();
