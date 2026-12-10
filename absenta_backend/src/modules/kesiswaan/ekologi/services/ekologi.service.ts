import { prisma } from '@/utils/prisma';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { EkologiAspekPrlh } from '@prisma/client';

export const EKOLOGI_PRLH_LABELS: Record<EkologiAspekPrlh, string> = {
  KEBERSIHAN_SANITASI: 'Kebersihan, Sanitasi & Drainase',
  PENGELOLAAN_SAMPAH: 'Pengelolaan Sampah (3R)',
  PENANAMAN_TANAMAN: 'Penanaman & Pemeliharaan Tanaman',
  KONSERVASI_AIR: 'Konservasi Air',
  KONSERVASI_ENERGI: 'Konservasi Energi',
  INOVASI_AKSI: 'Inovasi & Aksi Lingkungan',
};

export const EKOLOGI_PREDIKAT_LABEL: Record<string, string> = {
  A: 'Sangat Baik (A)',
  B: 'Baik (B)',
  C: 'Cukup (C)',
  D: 'Perlu Bimbingan (D)',
};

export class EkologiServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, code = 'EKOLOGI_ERROR', statusCode = 400) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

function toDateOnlyUTC(dateStr?: string): Date {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return new Date(`${dateStr}T00:00:00.000Z`);
  }
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowWib.getUTCDate()).padStart(2, '0');
  return new Date(`${y}-${m}-${d}T00:00:00.000Z`);
}

export function computeEkologiPredikat(skorAkhir: number): 'A' | 'B' | 'C' | 'D' {
  if (skorAkhir >= 88) return 'A';
  if (skorAkhir >= 75) return 'B';
  if (skorAkhir >= 60) return 'C';
  return 'D';
}

function buildEkologiNarrative(params: {
  namaSiswa: string;
  predikat: 'A' | 'B' | 'C' | 'D';
  totalAksi: number;
  totalSampahKg: number;
  rataZona: number;
  topAspekLabels: string[];
}): string {
  const { namaSiswa, predikat, totalAksi, totalSampahKg, rataZona, topAspekLabels } = params;
  const nama = (namaSiswa || 'Peserta didik').trim();

  const introMap: Record<'A' | 'B' | 'C' | 'D', string> = {
    A: 'menunjukkan kepedulian ekologis yang sangat baik dan konsisten dalam menerapkan Perilaku Ramah Lingkungan Hidup (PRLH) serta karakter Gapura Panca Waluya',
    B: 'menunjukkan sikap peduli lingkungan yang baik dan aktif berpartisipasi dalam gerakan budaya lingkungan sekolah',
    C: 'mulai membiasakan perilaku peduli lingkungan dan kebersihan di satuan pendidikan',
    D: 'perlu bimbingan dan pendampingan lebih lanjut dalam pembiasaan kepedulian terhadap kebersihan serta kelestarian lingkungan sekolah',
  };

  let text = `${nama} ${introMap[predikat]}`;
  if (topAspekLabels.length > 0) {
    text += `, terutama pada aspek ${topAspekLabels.join(', ')}`;
  }

  const metrics: string[] = [];
  if (totalAksi > 0) metrics.push(`${totalAksi} aksi ekologi terverifikasi`);
  if (totalSampahKg > 0) metrics.push(`kontribusi 3R seberat ${Number(totalSampahKg.toFixed(1))} kg`);
  if (rataZona > 0) metrics.push(`rata-rata kebersihan zona ${Math.round(rataZona)}/100`);

  if (metrics.length > 0) {
    text += ` (${metrics.join(', ')})`;
  }
  text += '.';
  return text;
}

class EkologiService {
  async resolveActivePeriod(tenantId: string, tpId?: string, semId?: string) {
    let tahun_pelajaran_id = tpId;
    let semester_id = semId;

    if (!tahun_pelajaran_id && semester_id) {
      const sem = await prisma.semester.findFirst({
        where: { id: semester_id, tenant_id: tenantId },
        select: { tahun_pelajaran_id: true },
      });
      if (sem) tahun_pelajaran_id = sem.tahun_pelajaran_id;
    }

    if (!tahun_pelajaran_id) {
      const activeTp =
        (await prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true },
        })) ||
        (await prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId },
          orderBy: { created_at: 'desc' },
          select: { id: true },
        }));
      tahun_pelajaran_id = activeTp?.id;
    }

    if (!semester_id && tahun_pelajaran_id) {
      const activeSem =
        (await prisma.semester.findFirst({
          where: { tenant_id: tenantId, tahun_pelajaran_id, is_active: true },
          select: { id: true },
        })) ||
        (await prisma.semester.findFirst({
          where: { tenant_id: tenantId, tahun_pelajaran_id },
          orderBy: { created_at: 'desc' },
          select: { id: true },
        }));
      semester_id = activeSem?.id;
    }

    if (!semester_id) {
      const fallbackSem = await prisma.semester.findFirst({
        where: { tenant_id: tenantId },
        orderBy: [{ is_active: 'desc' }, { created_at: 'desc' }],
        select: { id: true, tahun_pelajaran_id: true },
      });
      if (fallbackSem) {
        semester_id = fallbackSem.id;
        if (!tahun_pelajaran_id) tahun_pelajaran_id = fallbackSem.tahun_pelajaran_id;
      }
    }

    if (!tahun_pelajaran_id || !semester_id) {
      throw new EkologiServiceError('Periode Tahun Pelajaran atau Semester aktif belum tersedia.', 'ACADEMIC_PERIOD_MISSING', 400);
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
      throw new EkologiServiceError('Data siswa untuk akun ini tidak ditemukan.', 'SISWA_NOT_FOUND', 404);
    }

    const sa = await prisma.siswaAkademik.findFirst({
      where: { siswa_id: siswa.id, tahun_pelajaran_id: tahunPelajaranId },
      select: {
        kelas_id: true,
        kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
      },
    });

    const effectiveKelasId = sa?.kelas_id || siswa.kelas_id || null;
    const effectiveKelas = sa?.kelas || siswa.Kelas || null;

    return { ...siswa, effectiveKelasId, effectiveKelas };
  }

  private async getStudentsForKelas(tenantId: string, kelasId: string, tahunPelajaranId: string, semesterId: string) {
    const EXIT_STATUSES = ['PINDAH', 'KELUAR', 'DO', 'DROPOUT', 'MENGUNDURKAN_DIRI', 'NONAKTIF'];
    const akademik = await prisma.siswaAkademik.findMany({
      where: {
        kelas_id: kelasId,
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        status: { not: 'PINDAH' },
        siswa: { tenant_id: tenantId, status: { notIn: EXIT_STATUSES } },
      },
      include: { siswa: { select: { id: true, nama_siswa: true, nis: true } } },
    });

    const map = new Map<string, { id: string; nama_siswa: string; nis: string }>();
    for (const a of akademik) {
      if (a.siswa?.id) {
        map.set(a.siswa.id, { id: a.siswa.id, nama_siswa: a.siswa.nama_siswa, nis: a.siswa.nis });
      }
    }

    if (map.size === 0) {
      const directSiswa = await prisma.siswa.findMany({
        where: { tenant_id: tenantId, kelas_id: kelasId, status: 'AKTIF' },
        select: { id: true, nama_siswa: true, nis: true },
        orderBy: { nama_siswa: 'asc' },
      });
      for (const s of directSiswa) {
        map.set(s.id, s);
      }
    }

    return Array.from(map.values()).sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));
  }

  private async countStudentsForPeriod(
    tenantId: string,
    tahunPelajaranId: string,
    semesterId: string,
    kelasWhere: Record<string, any>
  ): Promise<number> {
    const EXIT_STATUSES = ['PINDAH', 'KELUAR', 'DO', 'DROPOUT', 'MENGUNDURKAN_DIRI', 'NONAKTIF'];
    const akademikCount = await prisma.siswaAkademik.count({
      where: {
        tahun_pelajaran_id: tahunPelajaranId,
        semester_id: semesterId,
        status: { not: 'PINDAH' },
        ...kelasWhere,
        siswa: { tenant_id: tenantId, status: { notIn: EXIT_STATUSES } },
      },
    });
    if (akademikCount > 0) return akademikCount;

    return prisma.siswa.count({
      where: { tenant_id: tenantId, status: 'AKTIF', ...kelasWhere },
    });
  }

  private async resolveSiswaKelasForPeriod(
    tenantId: string,
    siswaId: string,
    tahunPelajaranId: string,
    semesterId?: string
  ): Promise<string | null> {
    const sa = await prisma.siswaAkademik.findFirst({
      where: {
        siswa_id: siswaId,
        tahun_pelajaran_id: tahunPelajaranId,
        ...(semesterId ? { semester_id: semesterId } : {}),
        siswa: { tenant_id: tenantId },
      },
      select: { kelas_id: true },
    });
    if (sa?.kelas_id) return sa.kelas_id;

    const siswa = await prisma.siswa.findFirst({
      where: { id: siswaId, tenant_id: tenantId },
      select: { kelas_id: true },
    });
    return siswa?.kelas_id || null;
  }

  private async safeInvalidateEkologiCache(
    tenantId: string,
    options?: { kelasId?: string; includeRapor?: boolean }
  ) {
    try {
      await cacheInvalidationService.invalidateEkologiCache(tenantId, options);
      const { clearDashboardActionHubCache } = await import(
        '@/modules/dashboard/services/sub/dashboard-action-hub.service'
      );
      clearDashboardActionHubCache(tenantId);
    } catch {}
  }

  // ── 1. CONFIG ────────────────────────────────────────────────────────────────
  async getConfig(tenantId: string, tpId?: string, semId?: string) {
    const period = await this.resolveActivePeriod(tenantId, tpId, semId);
    const existing =
      (await prisma.ekologiConfig.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        },
      })) ||
      (await prisma.ekologiConfig.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: null,
        },
      }));

    return {
      id: existing?.id || null,
      tahun_pelajaran_id: period.tahun_pelajaran_id,
      semester_id: existing?.semester_id ?? period.semester_id,
      is_enabled: existing?.is_enabled ?? true,
      bobot_aksi: existing?.bobot_aksi ?? 35,
      bobot_zona: existing?.bobot_zona ?? 25,
      bobot_sampah: existing?.bobot_sampah ?? 20,
      bobot_tanaman: existing?.bobot_tanaman ?? 20,
      target_aksi_sem: existing?.target_aksi_sem ?? 12,
      target_sampah_kg: existing?.target_sampah_kg ?? 5,
      sk_tim_nomor: existing?.sk_tim_nomor ?? null,
      koordinator_guru_id: existing?.koordinator_guru_id ?? null,
    };
  }

  async upsertConfig(tenantId: string, payload: any) {
    const period = await this.resolveActivePeriod(tenantId, payload.tahun_pelajaran_id, payload.semester_id || undefined);
    const targetSemId = payload.semester_id === null ? null : (payload.semester_id || period.semester_id);

    const existing = await prisma.ekologiConfig.findFirst({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: targetSemId,
      },
    });

    const data = {
      is_enabled: Boolean(payload.is_enabled),
      bobot_aksi: payload.bobot_aksi,
      bobot_zona: payload.bobot_zona,
      bobot_sampah: payload.bobot_sampah,
      bobot_tanaman: payload.bobot_tanaman,
      target_aksi_sem: payload.target_aksi_sem ?? 12,
      target_sampah_kg: payload.target_sampah_kg ?? 5,
      sk_tim_nomor: payload.sk_tim_nomor ?? null,
      koordinator_guru_id: payload.koordinator_guru_id ?? null,
    };

    const result = existing
      ? await prisma.ekologiConfig.update({ where: { id: existing.id }, data })
      : await prisma.ekologiConfig.create({
          data: {
            tenant_id: tenantId,
            tahun_pelajaran_id: period.tahun_pelajaran_id,
            semester_id: targetSemId,
            ...data,
          },
        });

    await this.safeInvalidateEkologiCache(tenantId, { includeRapor: true });
    return result;
  }

  // Helper scope filter by kelas_id or jurusan_id
  private async resolveKelasScopeFilter(
    tenantId: string,
    kelasId?: string,
    jurusanId?: string
  ): Promise<{ kelasIds: string[] | null; kelasWhere: Record<string, any> }> {
    if (kelasId) {
      return { kelasIds: [kelasId], kelasWhere: { kelas_id: kelasId } };
    }
    if (!jurusanId) {
      return { kelasIds: null, kelasWhere: {} };
    }
    const rows = await prisma.kelas.findMany({
      where: { tenant_id: tenantId, jurusan_id: jurusanId, is_active: true },
      select: { id: true },
    });
    const ids = rows.map((r) => r.id);
    return {
      kelasIds: ids,
      kelasWhere: { kelas_id: { in: ids.length > 0 ? ids : ['__NONE__'] } },
    };
  }

  // ── 2. OVERVIEW & LEADERBOARD ───────────────────────────────────────────────
  async getOverview(tenantId: string, filters: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string }) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id, filters.semester_id);
    const scope = await this.resolveKelasScopeFilter(tenantId, filters.kelas_id, filters.jurusan_id);
    const kelasFilter = scope.kelasWhere;

    const [
      totalSiswaAktif,
      totalKader,
      sampahAgg,
      sampahByJenis,
      tanamanRows,
      aksiByStatus,
      aksiByPrlh,
      inspeksiRows,
      zonas,
      kelasList,
    ] = await Promise.all([
      this.countStudentsForPeriod(tenantId, period.tahun_pelajaran_id, period.semester_id, kelasFilter),
      prisma.ekologiKader.count({
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id, is_active: true, ...kelasFilter },
      }),
      prisma.ekologiBankSampahLog.aggregate({
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id, semester_id: period.semester_id, ...kelasFilter },
        _sum: { berat_kg: true, poin_ekologi: true, nilai_estimasi_rp: true },
        _count: { id: true },
      }),
      prisma.ekologiBankSampahLog.groupBy({
        by: ['jenis_sampah'],
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id, semester_id: period.semester_id, ...kelasFilter },
        _sum: { berat_kg: true },
        _count: { id: true },
      }),
      prisma.ekologiTanaman.findMany({
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id, ...kelasFilter },
        select: { jumlah: true, kondisi_terakhir: true },
      }),
      prisma.ekologiAksiLog.groupBy({
        by: ['status'],
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id, semester_id: period.semester_id, ...kelasFilter },
        _count: { id: true },
      }),
      prisma.ekologiAksiLog.groupBy({
        by: ['aspek_prlh'],
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
          status: 'VERIFIED',
          ...kelasFilter,
        },
        _count: { id: true },
      }),
      prisma.ekologiInspeksiZona.findMany({
        where: { tenant_id: tenantId, tahun_pelajaran_id: period.tahun_pelajaran_id, semester_id: period.semester_id, ...kelasFilter },
        select: { zona_id: true, kelas_id: true, skor_kebersihan: true, skor_sanitasi: true, skor_air: true, skor_energi: true, skor_total: true },
      }),
      prisma.ekologiZona.findMany({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_zona: true, kelas_id: true, jurusan_id: true },
      }),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_kelas: true },
      }),
    ]);

    const kelasNameMap = new Map(kelasList.map((k) => [k.id, k.nama_kelas]));
    const zonaMap = new Map(zonas.map((z) => [z.id, z]));

    const totalTanaman = tanamanRows.reduce((s, r) => s + (r.jumlah || 0), 0);
    const tanamanSehat = tanamanRows.filter((r) => r.kondisi_terakhir === 'SEHAT').reduce((s, r) => s + (r.jumlah || 0), 0);

    const statusCounts: Record<string, number> = { PENDING: 0, VERIFIED: 0, REJECTED: 0 };
    for (const row of aksiByStatus) {
      statusCounts[row.status] = typeof row._count === 'number' ? row._count : row._count?.id || 0;
    }

    const prlhMap = new Map<string, number>();
    for (const row of aksiByPrlh) {
      prlhMap.set(row.aspek_prlh, typeof row._count === 'number' ? row._count : row._count?.id || 0);
    }

    const rataSkorZona =
      inspeksiRows.length > 0
        ? Math.round((inspeksiRows.reduce((s, r) => s + r.skor_total, 0) / inspeksiRows.length) * 10) / 10
        : 0;

    // Leaderboard Green Class (rata skor per kelas/zona)
    const lbGroup = new Map<
      string,
      { key: string; label: string; kelas_id: string | null; count: number; total: number; keb: number; san: number; air: number; ene: number }
    >();
    for (const ins of inspeksiRows) {
      const z = zonaMap.get(ins.zona_id);
      const effectiveKelasId = ins.kelas_id || z?.kelas_id || null;
      const key = effectiveKelasId ? `K:${effectiveKelasId}` : `Z:${ins.zona_id}`;
      const label = effectiveKelasId ? kelasNameMap.get(effectiveKelasId) || z?.nama_zona || 'Kelas' : z?.nama_zona || 'Zona';
      const cur = lbGroup.get(key) || { key, label, kelas_id: effectiveKelasId, count: 0, total: 0, keb: 0, san: 0, air: 0, ene: 0 };
      cur.count += 1;
      cur.total += ins.skor_total;
      cur.keb += ins.skor_kebersihan;
      cur.san += ins.skor_sanitasi;
      cur.air += ins.skor_air;
      cur.ene += ins.skor_energi;
      lbGroup.set(key, cur);
    }

    const leaderboardGreenClass = Array.from(lbGroup.values())
      .map((item) => ({
        key: item.key,
        label: item.label,
        kelas_id: item.kelas_id,
        total_inspeksi: item.count,
        rata_skor: Math.round((item.total / item.count) * 10) / 10,
        rata_kebersihan: Math.round((item.keb / item.count) * 10) / 10,
        rata_sanitasi: Math.round((item.san / item.count) * 10) / 10,
        rata_air: Math.round((item.air / item.count) * 10) / 10,
        rata_energi: Math.round((item.ene / item.count) * 10) / 10,
      }))
      .sort((a, b) => b.rata_skor - a.rata_skor || a.label.localeCompare(b.label));

    const rasioKaderPersen = totalSiswaAktif > 0 ? Math.round((totalKader / totalSiswaAktif) * 1000) / 10 : 0;

    const scopedZonaCount =
      scope.kelasIds === null
        ? zonas.length
        : zonas.filter(
            (z) =>
              (z.kelas_id && scope.kelasIds!.includes(z.kelas_id)) ||
              (filters.jurusan_id && !filters.kelas_id && z.jurusan_id === filters.jurusan_id)
          ).length;

    return {
      period,
      kpi: {
        total_siswa_aktif: totalSiswaAktif,
        total_kader: totalKader,
        rasio_kader_persen: rasioKaderPersen,
        total_sampah_kg: Math.round(Number(sampahAgg._sum.berat_kg || 0) * 100) / 100,
        total_poin_sampah: Number(sampahAgg._sum.poin_ekologi || 0),
        total_nilai_sampah_rp: Number(sampahAgg._sum.nilai_estimasi_rp || 0),
        total_tanaman: totalTanaman,
        tanaman_sehat: tanamanSehat,
        total_aksi_verified: statusCounts.VERIFIED,
        total_aksi_pending: statusCounts.PENDING,
        total_aksi_rejected: statusCounts.REJECTED,
        rata_skor_zona: rataSkorZona,
        total_inspeksi: inspeksiRows.length,
        total_zona_aktif: scopedZonaCount,
      },
      breakdown_prlh: (Object.keys(EKOLOGI_PRLH_LABELS) as EkologiAspekPrlh[]).map((aspek) => ({
        aspek,
        label: EKOLOGI_PRLH_LABELS[aspek],
        jumlah_aksi: prlhMap.get(aspek) || 0,
      })),
      breakdown_sampah: sampahByJenis.map((s) => ({
        jenis_sampah: s.jenis_sampah,
        berat_kg: Math.round(Number(s._sum.berat_kg || 0) * 100) / 100,
        jumlah_transaksi: typeof s._count === 'number' ? s._count : s._count?.id || 0,
      })),
      leaderboard_green_class: leaderboardGreenClass,
    };
  }

  // ── 3. ZONA ─────────────────────────────────────────────────────────────────
  async listZonas(tenantId: string, filters?: string | { kelas_id?: string; jurusan_id?: string }) {
    const f = typeof filters === 'string' ? { kelas_id: filters } : filters || {};
    const scope = await this.resolveKelasScopeFilter(tenantId, f.kelas_id, f.jurusan_id);

    const zonaWhere: Record<string, any> =
      f.kelas_id
        ? { kelas_id: f.kelas_id }
        : f.jurusan_id && scope.kelasIds
        ? {
            OR: [
              { jurusan_id: f.jurusan_id },
              ...(scope.kelasIds.length > 0 ? [{ kelas_id: { in: scope.kelasIds } }] : []),
            ],
          }
        : {};

    const rows = await prisma.ekologiZona.findMany({
      where: {
        tenant_id: tenantId,
        is_active: true,
        ...zonaWhere,
      },
      include: {
        Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
        _count: { select: { Inspeksi: true, Tanaman: true } },
      },
      orderBy: [{ kategori_zona: 'asc' }, { nama_zona: 'asc' }],
    });

    const picGuruIds = Array.from(new Set(rows.map((r) => r.pic_guru_id).filter((x): x is string => Boolean(x))));
    const jurusanIds = Array.from(new Set(rows.map((r) => r.jurusan_id).filter((x): x is string => Boolean(x))));

    const [gurus, jurusans] = await Promise.all([
      picGuruIds.length > 0
        ? prisma.guru.findMany({ where: { id: { in: picGuruIds }, tenant_id: tenantId }, select: { id: true, nama_guru: true } })
        : Promise.resolve([]),
      jurusanIds.length > 0
        ? prisma.jurusan.findMany({ where: { id: { in: jurusanIds }, tenant_id: tenantId }, select: { id: true, nama: true, singkatan: true } })
        : Promise.resolve([]),
    ]);

    const guruNameMap = new Map(gurus.map((g) => [g.id, g.nama_guru]));
    const jurusanNameMap = new Map(jurusans.map((j) => [j.id, j.singkatan || j.nama]));

    return rows.map((r) => ({
      ...r,
      pic_guru_nama: r.pic_guru_id ? guruNameMap.get(r.pic_guru_id) || null : null,
      jurusan_nama: r.jurusan_id ? jurusanNameMap.get(r.jurusan_id) || null : null,
    }));
  }

  async createZona(tenantId: string, payload: any) {
    const created = await prisma.ekologiZona.create({
      data: {
        tenant_id: tenantId,
        nama_zona: payload.nama_zona,
        kategori_zona: payload.kategori_zona || 'KELAS',
        kelas_id: payload.kelas_id || null,
        jurusan_id: payload.jurusan_id || null,
        pic_guru_id: payload.pic_guru_id || null,
        is_active: true,
      },
      include: { Kelas: { select: { id: true, nama_kelas: true, tingkat: true } } },
    });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: payload.kelas_id || undefined });
    return created;
  }

  async autoGenerateZonasFromKelas(
    tenantId: string,
    options?: { include_bengkel?: boolean; include_sarpras?: boolean; include_umum_defaults?: boolean }
  ) {
    const includeBengkel = options?.include_bengkel ?? true;
    const includeSarpras = options?.include_sarpras ?? true;
    const includeUmumDefaults = options?.include_umum_defaults ?? true;

    const [activeKelas, jurusans, sarprasLocations, existingZonas, roleAssignments] = await Promise.all([
      prisma.kelas.findMany({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_kelas: true, jurusan_id: true },
        orderBy: { nama_kelas: 'asc' },
      }),
      prisma.jurusan.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, nama: true, singkatan: true, kode: true },
        orderBy: { nama: 'asc' },
      }),
      prisma.sarprasLocation.findMany({
        where: { tenant_id: tenantId, deleted_at: null, kelas_id: null },
        select: { id: true, nama: true, unit_id: true },
        orderBy: { nama: 'asc' },
      }),
      prisma.ekologiZona.findMany({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_zona: true, kategori_zona: true, kelas_id: true, jurusan_id: true },
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          Position: { code: { in: ['WALI_KELAS', 'KAPROG', 'KABENG'] } },
        },
        select: {
          kelas_id: true,
          unit_id: true,
          user_id: true,
          Position: { select: { code: true } },
        },
      }),
    ]);

    const assignmentUserIds = Array.from(new Set(roleAssignments.map((a) => a.user_id).filter(Boolean)));
    const guruRows =
      assignmentUserIds.length > 0
        ? await prisma.guru.findMany({
            where: { tenant_id: tenantId, user_id: { in: assignmentUserIds } },
            select: { id: true, user_id: true },
          })
        : [];
    const guruIdByUserId = new Map(guruRows.map((g) => [g.user_id, g.id]));

    const walasGuruByKelas = new Map<string, string>();
    const kabengGuruByJurusan = new Map<string, string>();
    const kaprogGuruByJurusan = new Map<string, string>();

    for (const a of roleAssignments) {
      const guruId = guruIdByUserId.get(a.user_id);
      if (!guruId) continue;
      const code = a.Position?.code;
      if (code === 'WALI_KELAS' && a.kelas_id && !walasGuruByKelas.has(a.kelas_id)) {
        walasGuruByKelas.set(a.kelas_id, guruId);
      } else if (code === 'KABENG' && a.unit_id && !kabengGuruByJurusan.has(a.unit_id)) {
        kabengGuruByJurusan.set(a.unit_id, guruId);
      } else if (code === 'KAPROG' && a.unit_id && !kaprogGuruByJurusan.has(a.unit_id)) {
        kaprogGuruByJurusan.set(a.unit_id, guruId);
      }
    }

    const existingKelasIds = new Set(existingZonas.map((z) => z.kelas_id).filter((x): x is string => Boolean(x)));
    const existingBengkelJurusanIds = new Set(
      existingZonas
        .filter((z) => z.kategori_zona === 'BENGKEL' && z.jurusan_id)
        .map((z) => z.jurusan_id as string)
    );
    const existingNamesLower = new Set(existingZonas.map((z) => z.nama_zona.trim().toLowerCase()));

    const toCreate: Array<{
      tenant_id: string;
      nama_zona: string;
      kategori_zona: string;
      kelas_id: string | null;
      jurusan_id: string | null;
      pic_guru_id: string | null;
      is_active: boolean;
    }> = [];

    const breakdown = { kelas: 0, bengkel: 0, sarpras: 0, standar_adiwiyata: 0 };

    // 1. Zona Kelas Aktif (+ Auto PIC Wali Kelas)
    for (const k of activeKelas) {
      if (existingKelasIds.has(k.id)) continue;
      const namaZona = `Ruang & Taman ${k.nama_kelas}`;
      if (existingNamesLower.has(namaZona.toLowerCase())) continue;
      existingNamesLower.add(namaZona.toLowerCase());
      existingKelasIds.add(k.id);
      toCreate.push({
        tenant_id: tenantId,
        nama_zona: namaZona,
        kategori_zona: 'KELAS',
        kelas_id: k.id,
        jurusan_id: k.jurusan_id || null,
        pic_guru_id: walasGuruByKelas.get(k.id) || null,
        is_active: true,
      });
      breakdown.kelas += 1;
    }

    // 2. Zona Bengkel / Lab Jurusan (+ Auto PIC Kabeng / Kaprog)
    if (includeBengkel) {
      for (const j of jurusans) {
        if (existingBengkelJurusanIds.has(j.id)) continue;
        const namaZona = `Bengkel / Lab ${j.singkatan || j.kode || j.nama}`.slice(0, 120);
        if (existingNamesLower.has(namaZona.toLowerCase())) continue;
        existingNamesLower.add(namaZona.toLowerCase());
        existingBengkelJurusanIds.add(j.id);
        toCreate.push({
          tenant_id: tenantId,
          nama_zona: namaZona,
          kategori_zona: 'BENGKEL',
          kelas_id: null,
          jurusan_id: j.id,
          pic_guru_id: kabengGuruByJurusan.get(j.id) || kaprogGuruByJurusan.get(j.id) || null,
          is_active: true,
        });
        breakdown.bengkel += 1;
      }
    }

    // 3. Zona Lokasi Fisik Sarpras Non-Kelas
    if (includeSarpras) {
      for (const loc of sarprasLocations) {
        const cleanNama = loc.nama.trim().slice(0, 120);
        if (!cleanNama || existingNamesLower.has(cleanNama.toLowerCase())) continue;
        let kategori = 'UMUM';
        if (/wc|toilet|mandi|sanitasi|wastafel|mushola|masjid|wudhu/i.test(cleanNama)) {
          kategori = 'SANITASI';
        } else if (/taman|kebun|greenhouse|lapangan|halaman|parkir/i.test(cleanNama)) {
          kategori = 'TAMAN';
        } else if (/bengkel|lab|workshop|studio|praktik|rps/i.test(cleanNama)) {
          kategori = 'BENGKEL';
        }
        existingNamesLower.add(cleanNama.toLowerCase());
        toCreate.push({
          tenant_id: tenantId,
          nama_zona: cleanNama,
          kategori_zona: kategori,
          kelas_id: null,
          jurusan_id: loc.unit_id || null,
          pic_guru_id: loc.unit_id ? (kabengGuruByJurusan.get(loc.unit_id) || kaprogGuruByJurusan.get(loc.unit_id) || null) : null,
          is_active: true,
        });
        breakdown.sarpras += 1;
      }
    }

    // 4. Zona Standar Inti Adiwiyata (GPBLHS)
    if (includeUmumDefaults) {
      const defaults: Array<{ nama: string; kategori: string }> = [
        { nama: 'Taman Depan & Ruang Terbuka Hijau Sekolah', kategori: 'TAMAN' },
        { nama: 'Area Sanitasi, WC Siswa & Tempat Cuci Tangan', kategori: 'SANITASI' },
        { nama: 'Bank Sampah 3R & Rumah Kompos Sekolah', kategori: 'UMUM' },
        { nama: 'Kantin Sehat & Area Bebas Plastik', kategori: 'UMUM' },
      ];
      for (const d of defaults) {
        if (existingNamesLower.has(d.nama.toLowerCase())) continue;
        existingNamesLower.add(d.nama.toLowerCase());
        toCreate.push({
          tenant_id: tenantId,
          nama_zona: d.nama,
          kategori_zona: d.kategori,
          kelas_id: null,
          jurusan_id: null,
          pic_guru_id: null,
          is_active: true,
        });
        breakdown.standar_adiwiyata += 1;
      }
    }

    if (toCreate.length > 0) {
      await prisma.ekologiZona.createMany({ data: toCreate });
      await this.safeInvalidateEkologiCache(tenantId);
    }

    return {
      created: toCreate.length,
      breakdown,
      total_active_kelas: activeKelas.length,
      total_active_zonas: existingZonas.length + toCreate.length,
    };
  }

  async updateZona(tenantId: string, id: string, payload: any) {
    const found = await prisma.ekologiZona.findFirst({ where: { id, tenant_id: tenantId } });
    if (!found) throw new EkologiServiceError('Zona ekologi tidak ditemukan.', 'ZONA_NOT_FOUND', 404);
    const updated = await prisma.ekologiZona.update({ where: { id }, data: payload });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: found.kelas_id || undefined });
    return updated;
  }

  async deleteZona(tenantId: string, id: string) {
    const found = await prisma.ekologiZona.findFirst({ where: { id, tenant_id: tenantId } });
    if (!found) throw new EkologiServiceError('Zona ekologi tidak ditemukan.', 'ZONA_NOT_FOUND', 404);
    const updated = await prisma.ekologiZona.update({ where: { id }, data: { is_active: false } });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: found.kelas_id || undefined });
    return updated;
  }

  // ── 4. KADER ADIWIYATA ──────────────────────────────────────────────────────
  async listKaders(tenantId: string, filters: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string }) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id, filters.semester_id);
    const scope = await this.resolveKelasScopeFilter(tenantId, filters.kelas_id, filters.jurusan_id);
    const [kaders, totalSiswaAktif] = await Promise.all([
      prisma.ekologiKader.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          is_active: true,
          ...scope.kelasWhere,
        },
        include: {
          Siswa: { select: { id: true, nama_siswa: true, nis: true, kelas_id: true } },
          Kelas: { select: { id: true, nama_kelas: true } },
        },
        orderBy: [{ created_at: 'desc' }],
      }),
      this.countStudentsForPeriod(tenantId, period.tahun_pelajaran_id, period.semester_id, scope.kelasWhere),
    ]);

    return {
      kaders,
      total_kader: kaders.length,
      total_siswa_aktif: totalSiswaAktif,
      rasio_persen: totalSiswaAktif > 0 ? Math.round((kaders.length / totalSiswaAktif) * 1000) / 10 : 0,
    };
  }

  async addKader(tenantId: string, payload: any) {
    const period = await this.resolveActivePeriod(tenantId, payload.tahun_pelajaran_id);
    const siswa = await prisma.siswa.findFirst({
      where: { id: payload.siswa_id, tenant_id: tenantId },
      select: { id: true, kelas_id: true },
    });
    if (!siswa) throw new EkologiServiceError('Siswa tidak ditemukan.', 'SISWA_NOT_FOUND', 404);

    const resolvedKelasId =
      payload.kelas_id ||
      (await this.resolveSiswaKelasForPeriod(tenantId, siswa.id, period.tahun_pelajaran_id, period.semester_id)) ||
      null;

    const saved = await prisma.ekologiKader.upsert({
      where: {
        unique_ekologi_kader_tp: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          siswa_id: payload.siswa_id,
        },
      },
      update: {
        kelas_id: resolvedKelasId,
        divisi: payload.divisi || 'UMUM',
        jabatan: payload.jabatan || 'ANGGOTA',
        is_active: true,
      },
      create: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        siswa_id: payload.siswa_id,
        kelas_id: resolvedKelasId,
        divisi: payload.divisi || 'UMUM',
        jabatan: payload.jabatan || 'ANGGOTA',
        is_active: true,
      },
      include: {
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
        Kelas: { select: { id: true, nama_kelas: true } },
      },
    });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: resolvedKelasId || undefined });
    return saved;
  }

  async removeKader(tenantId: string, id: string) {
    const found = await prisma.ekologiKader.findFirst({ where: { id, tenant_id: tenantId } });
    if (!found) throw new EkologiServiceError('Kader tidak ditemukan.', 'KADER_NOT_FOUND', 404);
    await prisma.ekologiKader.delete({ where: { id } });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: found.kelas_id || undefined });
    return { deleted: true };
  }

  // ── 5. INSPEKSI ZONA (GREEN CLASS) ──────────────────────────────────────────
  async listInspeksi(tenantId: string, filters: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string; zona_id?: string }) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id, filters.semester_id);
    const scope = await this.resolveKelasScopeFilter(tenantId, filters.kelas_id, filters.jurusan_id);
    return prisma.ekologiInspeksiZona.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        ...scope.kelasWhere,
        ...(filters.zona_id ? { zona_id: filters.zona_id } : {}),
      },
      include: {
        Zona: {
          select: {
            id: true,
            nama_zona: true,
            kategori_zona: true,
            Kelas: { select: { id: true, nama_kelas: true } },
          },
        },
      },
      orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
      take: 150,
    });
  }

  async upsertInspeksi(tenantId: string, userId: string, payload: any) {
    const period = await this.resolveActivePeriod(tenantId, payload.tahun_pelajaran_id, payload.semester_id);
    const zona = await prisma.ekologiZona.findFirst({
      where: { id: payload.zona_id, tenant_id: tenantId },
      select: { id: true, kelas_id: true },
    });
    if (!zona) throw new EkologiServiceError('Zona ekologi tidak ditemukan.', 'ZONA_NOT_FOUND', 404);

    const tanggal = toDateOnlyUTC(payload.tanggal);
    const skorTotal = payload.skor_kebersihan + payload.skor_sanitasi + payload.skor_air + payload.skor_energi;
    const resolvedKelasId = payload.kelas_id ?? zona.kelas_id ?? null;

    const saved = await prisma.ekologiInspeksiZona.upsert({
      where: {
        unique_ekologi_inspeksi_harian: {
          tenant_id: tenantId,
          zona_id: zona.id,
          tanggal,
        },
      },
      update: {
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        kelas_id: resolvedKelasId,
        skor_kebersihan: payload.skor_kebersihan,
        skor_sanitasi: payload.skor_sanitasi,
        skor_air: payload.skor_air,
        skor_energi: payload.skor_energi,
        skor_total: skorTotal,
        catatan: payload.catatan ?? null,
        foto_bukti_url: payload.foto_bukti_url ?? null,
        inspector_user_id: userId,
      },
      create: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        zona_id: zona.id,
        kelas_id: resolvedKelasId,
        tanggal,
        skor_kebersihan: payload.skor_kebersihan,
        skor_sanitasi: payload.skor_sanitasi,
        skor_air: payload.skor_air,
        skor_energi: payload.skor_energi,
        skor_total: skorTotal,
        catatan: payload.catatan ?? null,
        foto_bukti_url: payload.foto_bukti_url ?? null,
        inspector_user_id: userId,
      },
      include: {
        Zona: { select: { id: true, nama_zona: true, kategori_zona: true } },
      },
    });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: resolvedKelasId || undefined });
    return saved;
  }

  // ── 6. BANK SAMPAH 3R ───────────────────────────────────────────────────────
  async listBankSampah(tenantId: string, filters: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string; siswa_id?: string }) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id, filters.semester_id);
    const scope = await this.resolveKelasScopeFilter(tenantId, filters.kelas_id, filters.jurusan_id);
    return prisma.ekologiBankSampahLog.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        ...scope.kelasWhere,
        ...(filters.siswa_id ? { siswa_id: filters.siswa_id } : {}),
      },
      include: {
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
        Kelas: { select: { id: true, nama_kelas: true } },
      },
      orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
      take: 200,
    });
  }

  async createBankSampah(tenantId: string, userId: string, payload: any) {
    const period = await this.resolveActivePeriod(tenantId, payload.tahun_pelajaran_id, payload.semester_id);
    const poin = payload.poin_ekologi !== undefined ? payload.poin_ekologi : Math.max(1, Math.round(payload.berat_kg * 10));
    const created = await prisma.ekologiBankSampahLog.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        tanggal: toDateOnlyUTC(payload.tanggal),
        siswa_id: payload.siswa_id || null,
        kelas_id: payload.kelas_id,
        jenis_sampah: payload.jenis_sampah,
        metode_3r: payload.metode_3r || 'RECYCLE',
        berat_kg: payload.berat_kg,
        poin_ekologi: poin,
        nilai_estimasi_rp: payload.nilai_estimasi_rp ?? 0,
        keterangan: payload.keterangan ?? null,
        recorded_by_id: userId,
      },
      include: {
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
        Kelas: { select: { id: true, nama_kelas: true } },
      },
    });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: payload.kelas_id || undefined });
    return created;
  }

  async deleteBankSampah(tenantId: string, id: string) {
    const found = await prisma.ekologiBankSampahLog.findFirst({ where: { id, tenant_id: tenantId } });
    if (!found) throw new EkologiServiceError('Log bank sampah tidak ditemukan.', 'BANK_SAMPAH_NOT_FOUND', 404);
    await prisma.ekologiBankSampahLog.delete({ where: { id } });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: found.kelas_id || undefined });
    return { deleted: true };
  }

  // ── 7. POHON ASUH & KEBUN SEKOLAH ───────────────────────────────────────────
  async listTanaman(tenantId: string, filters: { tahun_pelajaran_id?: string; kelas_id?: string; jurusan_id?: string; siswa_id?: string; kondisi?: string }) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id);
    const scope = await this.resolveKelasScopeFilter(tenantId, filters.kelas_id, filters.jurusan_id);
    return prisma.ekologiTanaman.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        ...scope.kelasWhere,
        ...(filters.siswa_id ? { siswa_id: filters.siswa_id } : {}),
        ...(filters.kondisi ? { kondisi_terakhir: filters.kondisi } : {}),
      },
      include: {
        Zona: { select: { id: true, nama_zona: true } },
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
      },
      orderBy: [{ created_at: 'desc' }],
      take: 200,
    });
  }

  async createTanaman(tenantId: string, user: any, payload: any) {
    const period = await this.resolveActivePeriod(tenantId, payload.tahun_pelajaran_id);
    const role = String(user?.role || '').toUpperCase();
    let siswaId = payload.siswa_id || null;
    let kelasId = payload.kelas_id || null;

    if (role === 'SISWA') {
      const s = await this.resolveSiswaForUser(tenantId, user, period.tahun_pelajaran_id);
      siswaId = s.id;
      kelasId = kelasId || s.effectiveKelasId;
    }

    const created = await prisma.ekologiTanaman.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        zona_id: payload.zona_id || null,
        kelas_id: kelasId,
        siswa_id: siswaId,
        nama_tanaman: payload.nama_tanaman,
        jenis_tanaman: payload.jenis_tanaman || 'POHON_PELINDUNG',
        jumlah: payload.jumlah ?? 1,
        tanggal_tanam: toDateOnlyUTC(payload.tanggal_tanam),
        kondisi_terakhir: payload.kondisi_terakhir || 'SEHAT',
        last_checked_at: new Date(),
        foto_terakhir_url: payload.foto_terakhir_url ?? null,
      },
      include: {
        Zona: { select: { id: true, nama_zona: true } },
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
      },
    });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: kelasId || undefined });
    return created;
  }

  async updateTanaman(tenantId: string, user: any, id: string, payload: any) {
    const found = await prisma.ekologiTanaman.findFirst({ where: { id, tenant_id: tenantId } });
    if (!found) throw new EkologiServiceError('Data tanaman tidak ditemukan.', 'TANAMAN_NOT_FOUND', 404);

    const role = String(user?.role || '').toUpperCase();
    if (role === 'SISWA') {
      const period = await this.resolveActivePeriod(tenantId);
      const s = await this.resolveSiswaForUser(tenantId, user, period.tahun_pelajaran_id);
      if (found.siswa_id !== s.id) {
        throw new EkologiServiceError('Anda hanya dapat memperbarui pohon asuh milik sendiri.', 'FORBIDDEN', 403);
      }
    }

    const updated = await prisma.ekologiTanaman.update({
      where: { id },
      data: {
        ...(payload.nama_tanaman !== undefined ? { nama_tanaman: payload.nama_tanaman } : {}),
        ...(payload.jenis_tanaman !== undefined ? { jenis_tanaman: payload.jenis_tanaman } : {}),
        ...(payload.jumlah !== undefined ? { jumlah: payload.jumlah } : {}),
        ...(payload.zona_id !== undefined ? { zona_id: payload.zona_id } : {}),
        ...(payload.kondisi_terakhir !== undefined ? { kondisi_terakhir: payload.kondisi_terakhir, last_checked_at: new Date() } : {}),
        ...(payload.foto_terakhir_url !== undefined ? { foto_terakhir_url: payload.foto_terakhir_url } : {}),
      },
      include: {
        Zona: { select: { id: true, nama_zona: true } },
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
      },
    });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: found.kelas_id || undefined });
    return updated;
  }

  async deleteTanaman(tenantId: string, id: string) {
    const found = await prisma.ekologiTanaman.findFirst({ where: { id, tenant_id: tenantId } });
    if (!found) throw new EkologiServiceError('Data tanaman tidak ditemukan.', 'TANAMAN_NOT_FOUND', 404);
    await prisma.ekologiTanaman.delete({ where: { id } });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId: found.kelas_id || undefined });
    return { deleted: true };
  }

  // ── 8. JURNAL AKSI EKOLOGI & VERIFIKASI ─────────────────────────────────────
  async listAksi(
    tenantId: string,
    user: any,
    filters: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string; status?: string; aspek_prlh?: string; myOnly?: boolean }
  ) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id, filters.semester_id);
    const scope = await this.resolveKelasScopeFilter(tenantId, filters.kelas_id, filters.jurusan_id);
    const role = String(user?.role || '').toUpperCase();
    let siswaIdFilter: string | undefined;

    if (role === 'SISWA' || filters.myOnly) {
      const s = await this.resolveSiswaForUser(tenantId, user, period.tahun_pelajaran_id);
      siswaIdFilter = s.id;
    }

    return prisma.ekologiAksiLog.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        ...(siswaIdFilter ? { siswa_id: siswaIdFilter } : {}),
        ...(!siswaIdFilter ? scope.kelasWhere : {}),
        ...(filters.status ? { status: filters.status as any } : {}),
        ...(filters.aspek_prlh ? { aspek_prlh: filters.aspek_prlh as any } : {}),
      },
      include: {
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
        Kelas: { select: { id: true, nama_kelas: true } },
      },
      orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
      take: 250,
    });
  }

  async createAksi(tenantId: string, user: any, payload: any) {
    const period = await this.resolveActivePeriod(tenantId, payload.tahun_pelajaran_id, payload.semester_id);
    const role = String(user?.role || '').toUpperCase();

    let siswaId = payload.siswa_id;
    let kelasId = payload.kelas_id;

    if (role === 'SISWA' || !siswaId) {
      const s = await this.resolveSiswaForUser(tenantId, user, period.tahun_pelajaran_id);
      siswaId = s.id;
      kelasId = kelasId || s.effectiveKelasId || undefined;
    } else if (!kelasId) {
      kelasId =
        (await this.resolveSiswaKelasForPeriod(tenantId, siswaId, period.tahun_pelajaran_id, period.semester_id)) ||
        undefined;
    }

    if (!siswaId || !kelasId) {
      throw new EkologiServiceError('Data siswa atau kelas tidak lengkap.', 'SISWA_KELAS_REQUIRED', 400);
    }

    const isStaffAutoVerify = role !== 'SISWA' && role !== 'ORANG_TUA';
    const created = await prisma.ekologiAksiLog.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        siswa_id: siswaId,
        kelas_id: kelasId,
        tanggal: toDateOnlyUTC(payload.tanggal),
        aspek_prlh: payload.aspek_prlh,
        judul_aksi: payload.judul_aksi,
        deskripsi: payload.deskripsi ?? null,
        foto_sebelum_url: payload.foto_sebelum_url ?? null,
        foto_sesudah_url: payload.foto_sesudah_url ?? null,
        status: isStaffAutoVerify ? 'VERIFIED' : 'PENDING',
        poin: payload.poin ?? 10,
        verified_by_id: isStaffAutoVerify ? user?.id || null : null,
        verified_at: isStaffAutoVerify ? new Date() : null,
      },
      include: {
        Siswa: { select: { id: true, nama_siswa: true, nis: true } },
        Kelas: { select: { id: true, nama_kelas: true } },
      },
    });
    await this.safeInvalidateEkologiCache(tenantId, { kelasId });
    return created;
  }

  async verifyAksiBatch(tenantId: string, verifierUserId: string, payload: { ids: string[]; status: 'VERIFIED' | 'REJECTED'; catatan_verifikasi?: string | null; poin?: number }) {
    if (payload.status === 'REJECTED' && !payload.catatan_verifikasi?.trim()) {
      throw new EkologiServiceError('Alasan penolakan wajib diisi saat menolak aksi.', 'REJECT_REASON_REQUIRED', 400);
    }

    const updated = await prisma.ekologiAksiLog.updateMany({
      where: {
        tenant_id: tenantId,
        id: { in: payload.ids },
      },
      data: {
        status: payload.status,
        catatan_verifikasi: payload.catatan_verifikasi ?? null,
        ...(payload.poin !== undefined ? { poin: payload.poin } : {}),
        verified_by_id: verifierUserId || null,
        verified_at: new Date(),
      },
    });

    await this.safeInvalidateEkologiCache(tenantId);
    return { updated_count: updated.count, status: payload.status };
  }

  // ── 9. PORTAL SISWA RINGKAS ─────────────────────────────────────────────────
  async getMyPortal(tenantId: string, user: any) {
    const period = await this.resolveActivePeriod(tenantId);
    const config = await this.getConfig(tenantId, period.tahun_pelajaran_id, period.semester_id);
    const siswa = await this.resolveSiswaForUser(tenantId, user, period.tahun_pelajaran_id);

    const [kader, aksiLogs, bankSampahLogs, tanamanList, rekap] = await Promise.all([
      prisma.ekologiKader.findFirst({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          siswa_id: siswa.id,
          is_active: true,
        },
      }),
      prisma.ekologiAksiLog.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
          siswa_id: siswa.id,
        },
        orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
        take: 50,
      }),
      prisma.ekologiBankSampahLog.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
          siswa_id: siswa.id,
        },
        orderBy: [{ tanggal: 'desc' }],
        take: 50,
      }),
      prisma.ekologiTanaman.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          OR: [
            { siswa_id: siswa.id },
            ...(siswa.effectiveKelasId ? [{ kelas_id: siswa.effectiveKelasId }] : []),
          ],
        },
        include: { Zona: { select: { id: true, nama_zona: true } } },
        orderBy: [{ created_at: 'desc' }],
        take: 30,
      }),
      prisma.ekologiRekapSemester.findFirst({
        where: {
          tenant_id: tenantId,
          siswa_id: siswa.id,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        },
      }),
    ]);

    const verifiedAksi = aksiLogs.filter((a) => a.status === 'VERIFIED');
    const totalSampahKg = bankSampahLogs.reduce((s, r) => s + Number(r.berat_kg || 0), 0);
    const totalPoin =
      verifiedAksi.reduce((s, a) => s + (a.poin || 0), 0) +
      bankSampahLogs.reduce((s, r) => s + (r.poin_ekologi || 0), 0);

    return {
      config,
      period,
      siswa: {
        id: siswa.id,
        nama_siswa: siswa.nama_siswa,
        nis: siswa.nis,
        kelas_id: siswa.effectiveKelasId,
        nama_kelas: siswa.effectiveKelas?.nama_kelas || '-',
      },
      kader,
      summary: {
        total_aksi_verified: verifiedAksi.length,
        total_aksi_pending: aksiLogs.filter((a) => a.status === 'PENDING').length,
        total_sampah_kg: Math.round(totalSampahKg * 100) / 100,
        total_poin: totalPoin,
        total_tanaman: tanamanList.reduce((s, t) => s + (t.jumlah || 0), 0),
        rekap,
      },
      aksi_logs: aksiLogs,
      bank_sampah_logs: bankSampahLogs,
      tanaman_list: tanamanList,
    };
  }

  // ── 10. REKAP SEMESTER & AUTO-GENERATE RAPOR ───────────────────────────────
  private async computeClassMetrics(
    tenantId: string,
    kelasId: string,
    tahunPelajaranId: string,
    semesterId: string
  ) {
    const config = await this.getConfig(tenantId, tahunPelajaranId, semesterId);
    const students = await this.getStudentsForKelas(tenantId, kelasId, tahunPelajaranId, semesterId);
    const studentIds = students.map((s) => s.id);

    const [aksiLogs, sampahLogs, inspeksiRows, tanamanRows, existingRekaps] = await Promise.all([
      prisma.ekologiAksiLog.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tahunPelajaranId,
          semester_id: semesterId,
          siswa_id: { in: studentIds },
          status: 'VERIFIED',
        },
        select: { siswa_id: true, aspek_prlh: true },
      }),
      prisma.ekologiBankSampahLog.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tahunPelajaranId,
          semester_id: semesterId,
          kelas_id: kelasId,
        },
        select: { siswa_id: true, berat_kg: true },
      }),
      prisma.ekologiInspeksiZona.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tahunPelajaranId,
          semester_id: semesterId,
          kelas_id: kelasId,
        },
        select: { skor_total: true },
      }),
      prisma.ekologiTanaman.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tahunPelajaranId,
          OR: [{ kelas_id: kelasId }, { siswa_id: { in: studentIds } }],
        },
        select: { siswa_id: true, kondisi_terakhir: true },
      }),
      prisma.ekologiRekapSemester.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: tahunPelajaranId,
          semester_id: semesterId,
          siswa_id: { in: studentIds },
        },
      }),
    ]);

    const rataZonaKelas =
      inspeksiRows.length > 0
        ? Math.round((inspeksiRows.reduce((s, r) => s + r.skor_total, 0) / inspeksiRows.length) * 10) / 10
        : 0;

    const classCollectiveKg = sampahLogs.filter((l) => !l.siswa_id).reduce((s, l) => s + Number(l.berat_kg || 0), 0);
    const sharedCollectiveKg = students.length > 0 ? classCollectiveKg / students.length : 0;

    const classTanamanHealthy = tanamanRows.some((t) => !t.siswa_id && t.kondisi_terakhir === 'SEHAT');
    const classTanamanAny = tanamanRows.some((t) => !t.siswa_id);

    const rekapMap = new Map(existingRekaps.map((r) => [r.siswa_id, r]));

    const rows = students.map((student) => {
      const sAksi = aksiLogs.filter((a) => a.siswa_id === student.id);
      const totalAksiVerified = sAksi.length;

      const aspekCounts = new Map<EkologiAspekPrlh, number>();
      for (const a of sAksi) {
        aspekCounts.set(a.aspek_prlh, (aspekCounts.get(a.aspek_prlh) || 0) + 1);
      }
      const topAspekLabels = Array.from(aspekCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k]) => EKOLOGI_PRLH_LABELS[k]);

      const personalKg = sampahLogs
        .filter((l) => l.siswa_id === student.id)
        .reduce((s, l) => s + Number(l.berat_kg || 0), 0);
      const totalSampahKg = Math.round((personalKg + sharedCollectiveKg) * 100) / 100;

      const sTanaman = tanamanRows.filter((t) => t.siswa_id === student.id);
      const hasTanaman = sTanaman.length > 0 || classTanamanAny;
      const hasAnyActivity = totalAksiVerified > 0 || totalSampahKg > 0 || rataZonaKelas > 0 || hasTanaman;

      let skorTanaman = 50;
      if (sTanaman.some((t) => t.kondisi_terakhir === 'SEHAT') || classTanamanHealthy) {
        skorTanaman = 100;
      } else if (sTanaman.some((t) => t.kondisi_terakhir === 'PERLU_RAWAT') || classTanamanAny) {
        skorTanaman = 75;
      }

      const nilaiAksi = Math.min(100, (totalAksiVerified / Math.max(1, config.target_aksi_sem)) * 100);
      const nilaiZona = rataZonaKelas > 0 ? rataZonaKelas : 75;
      const nilaiSampah = Math.min(100, (totalSampahKg / Math.max(0.1, config.target_sampah_kg)) * 100);

      const skorAkhir = Math.round(
        (nilaiAksi * config.bobot_aksi +
          nilaiZona * config.bobot_zona +
          nilaiSampah * config.bobot_sampah +
          skorTanaman * config.bobot_tanaman) /
          100
      );

      const saved = rekapMap.get(student.id);
      const computedPredikat = computeEkologiPredikat(skorAkhir);
      const isUnevaluated = !saved && !hasAnyActivity;

      return {
        siswa_id: student.id,
        nama_siswa: student.nama_siswa,
        nis: student.nis,
        kelas_id: kelasId,
        total_aksi_verified: saved ? saved.total_aksi_verified : totalAksiVerified,
        total_sampah_kg: saved ? saved.total_sampah_kg : totalSampahKg,
        rata_skor_zona: saved ? saved.rata_skor_zona : rataZonaKelas,
        skor_tanaman: saved ? saved.skor_tanaman : (isUnevaluated ? 0 : skorTanaman),
        skor_akhir: saved ? saved.skor_akhir : (isUnevaluated ? 0 : skorAkhir),
        predikat: saved ? saved.predikat : (isUnevaluated ? '' : computedPredikat),
        deskripsi_rapor: saved?.deskripsi_rapor || '',
        is_locked: saved?.is_locked ?? false,
        _live: {
          total_aksi_verified: totalAksiVerified,
          total_sampah_kg: totalSampahKg,
          rata_skor_zona: rataZonaKelas,
          skor_tanaman: skorTanaman,
          skor_akhir: skorAkhir,
          predikat: computedPredikat,
          topAspekLabels,
        },
      };
    });

    return { config, rows };
  }

  async getRekap(tenantId: string, filters: { kelas_id?: string; tahun_pelajaran_id?: string; semester_id?: string }) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id, filters.semester_id);
    let kelasId = filters.kelas_id;
    if (!kelasId) {
      const firstKelas = await prisma.kelas.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        orderBy: { nama_kelas: 'asc' },
        select: { id: true },
      });
      kelasId = firstKelas?.id;
    }

    if (!kelasId) {
      return { period, kelas_id: null, rows: [] };
    }

    const { rows } = await this.computeClassMetrics(tenantId, kelasId, period.tahun_pelajaran_id, period.semester_id);
    return { period, kelas_id: kelasId, rows };
  }

  async autoGenerateRekap(tenantId: string, params: { kelas_id?: string; tahun_pelajaran_id?: string; semester_id?: string }) {
    const period = await this.resolveActivePeriod(tenantId, params.tahun_pelajaran_id, params.semester_id);
    const targetKelas = params.kelas_id
      ? [{ id: params.kelas_id }]
      : await prisma.kelas.findMany({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } });

    let generated = 0;
    let skippedLocked = 0;

    for (const k of targetKelas) {
      const { rows } = await this.computeClassMetrics(tenantId, k.id, period.tahun_pelajaran_id, period.semester_id);
      for (const r of rows) {
        if (r.is_locked) {
          skippedLocked += 1;
          continue;
        }
        const live = r._live;
        const narrative = buildEkologiNarrative({
          namaSiswa: r.nama_siswa,
          predikat: live.predikat,
          totalAksi: live.total_aksi_verified,
          totalSampahKg: live.total_sampah_kg,
          rataZona: live.rata_skor_zona,
          topAspekLabels: live.topAspekLabels,
        });

        await prisma.ekologiRekapSemester.upsert({
          where: {
            unique_ekologi_rekap_semester: {
              tenant_id: tenantId,
              siswa_id: r.siswa_id,
              tahun_pelajaran_id: period.tahun_pelajaran_id,
              semester_id: period.semester_id,
            },
          },
          update: {
            kelas_id: k.id,
            total_aksi_verified: live.total_aksi_verified,
            total_sampah_kg: live.total_sampah_kg,
            rata_skor_zona: live.rata_skor_zona,
            skor_tanaman: live.skor_tanaman,
            skor_akhir: live.skor_akhir,
            predikat: live.predikat,
            deskripsi_rapor: narrative,
          },
          create: {
            tenant_id: tenantId,
            siswa_id: r.siswa_id,
            kelas_id: k.id,
            tahun_pelajaran_id: period.tahun_pelajaran_id,
            semester_id: period.semester_id,
            total_aksi_verified: live.total_aksi_verified,
            total_sampah_kg: live.total_sampah_kg,
            rata_skor_zona: live.rata_skor_zona,
            skor_tanaman: live.skor_tanaman,
            skor_akhir: live.skor_akhir,
            predikat: live.predikat,
            deskripsi_rapor: narrative,
          },
        });
        generated += 1;
      }
    }

    if (generated > 0) {
      await this.safeInvalidateEkologiCache(tenantId, {
        kelasId: params.kelas_id,
        includeRapor: true,
      });
    }

    return { generated, skipped_locked: skippedLocked };
  }

  async saveSingleRekap(tenantId: string, payload: { siswa_id: string; kelas_id?: string | null; tahun_pelajaran_id?: string; semester_id?: string; predikat?: string; deskripsi_rapor?: string | null }) {
    const period = await this.resolveActivePeriod(tenantId, payload.tahun_pelajaran_id, payload.semester_id);
    const existing = await prisma.ekologiRekapSemester.findFirst({
      where: {
        tenant_id: tenantId,
        siswa_id: payload.siswa_id,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
      },
    });

    if (existing?.is_locked) {
      throw new EkologiServiceError('Rekap Ekologi semester ini sudah dikunci untuk pencetakan rapor.', 'EKOLOGI_REKAP_LOCKED', 409);
    }

    const resolvedKelasId =
      payload.kelas_id ||
      existing?.kelas_id ||
      (await this.resolveSiswaKelasForPeriod(tenantId, payload.siswa_id, period.tahun_pelajaran_id, period.semester_id));

    const saved = await prisma.ekologiRekapSemester.upsert({
      where: {
        unique_ekologi_rekap_semester: {
          tenant_id: tenantId,
          siswa_id: payload.siswa_id,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        },
      },
      update: {
        ...(payload.predikat !== undefined ? { predikat: payload.predikat } : {}),
        ...(payload.deskripsi_rapor !== undefined ? { deskripsi_rapor: payload.deskripsi_rapor } : {}),
      },
      create: {
        tenant_id: tenantId,
        siswa_id: payload.siswa_id,
        kelas_id: resolvedKelasId || null,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        predikat: payload.predikat || 'B',
        deskripsi_rapor: payload.deskripsi_rapor || '',
      },
    });
    await this.safeInvalidateEkologiCache(tenantId, {
      kelasId: resolvedKelasId || undefined,
      includeRapor: true,
    });
    return saved;
  }

  async toggleLockRekap(
    tenantId: string,
    params: { kelas_id?: string; siswa_id?: string; tahun_pelajaran_id?: string; semester_id?: string; is_locked: boolean },
    userId: string
  ) {
    const period = await this.resolveActivePeriod(tenantId, params.tahun_pelajaran_id, params.semester_id);

    if (params.is_locked && params.kelas_id) {
      // Pastikan seluruh siswa di kelas memiliki baris rekap sebelum dikunci
      const existingCount = await prisma.ekologiRekapSemester.count({
        where: {
          tenant_id: tenantId,
          kelas_id: params.kelas_id,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        },
      });
      if (existingCount === 0) {
        await this.autoGenerateRekap(tenantId, {
          kelas_id: params.kelas_id,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
        });
      }
    }

    const res = await prisma.ekologiRekapSemester.updateMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        ...(params.kelas_id ? { kelas_id: params.kelas_id } : {}),
        ...(params.siswa_id ? { siswa_id: params.siswa_id } : {}),
      },
      data: {
        is_locked: params.is_locked,
        locked_at: params.is_locked ? new Date() : null,
        locked_by: params.is_locked ? userId || null : null,
      },
    });

    await this.safeInvalidateEkologiCache(tenantId, {
      kelasId: params.kelas_id,
      includeRapor: true,
    });

    return { updated: res.count, is_locked: params.is_locked };
  }

  // ── 11. PORTFOLIO & EDS ADIWIYATA ───────────────────────────────────────────
  async getPortfolioReport(tenantId: string, filters: { tahun_pelajaran_id?: string; semester_id?: string; kelas_id?: string; jurusan_id?: string }) {
    const period = await this.resolveActivePeriod(tenantId, filters.tahun_pelajaran_id, filters.semester_id);
    const scope = await this.resolveKelasScopeFilter(tenantId, filters.kelas_id, filters.jurusan_id);
    const [config, overview, kadersData, tpRow, semRow, verifiedSamples] = await Promise.all([
      this.getConfig(tenantId, period.tahun_pelajaran_id, period.semester_id),
      this.getOverview(tenantId, {
        ...filters,
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
      }),
      this.listKaders(tenantId, {
        tahun_pelajaran_id: period.tahun_pelajaran_id,
        semester_id: period.semester_id,
        kelas_id: filters.kelas_id,
        jurusan_id: filters.jurusan_id,
      }),
      prisma.tahunPelajaran.findFirst({
        where: { id: period.tahun_pelajaran_id, tenant_id: tenantId },
        select: { tahun: true },
      }),
      prisma.semester.findFirst({
        where: { id: period.semester_id, tenant_id: tenantId },
        select: { nama_semester: true },
      }),
      prisma.ekologiAksiLog.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: period.tahun_pelajaran_id,
          semester_id: period.semester_id,
          status: 'VERIFIED',
          ...scope.kelasWhere,
        },
        include: {
          Siswa: { select: { nama_siswa: true } },
          Kelas: { select: { nama_kelas: true } },
        },
        orderBy: { tanggal: 'desc' },
        take: 12,
      }),
    ]);

    let koordinatorNama: string | null = null;
    if (config.koordinator_guru_id) {
      const guru = await prisma.guru.findFirst({
        where: { id: config.koordinator_guru_id, tenant_id: tenantId },
        select: { nama_guru: true },
      });
      koordinatorNama = guru?.nama_guru || null;
    }

    return {
      config,
      koordinator_nama: koordinatorNama,
      tahun_pelajaran: tpRow?.tahun || '',
      nama_semester: semRow?.nama_semester || '',
      overview,
      kaders: kadersData.kaders,
      verified_samples: verifiedSamples,
    };
  }

  // ── 12. STRUKTUR KEPANITIAAN TIM EKOLOGI (ORGANIZATIONAL ASSIGNMENT) ────────
  async getKepanitiaan(tenantId: string) {
    const [posKoordinator, posPembina] = await Promise.all([
      prisma.organizationalPosition.upsert({
        where: { tenant_id_code: { tenant_id: tenantId, code: 'KOORDINATOR_EKOLOGI' } },
        create: {
          tenant_id: tenantId,
          code: 'KOORDINATOR_EKOLOGI',
          name: 'Koordinator Ekologi & Adiwiyata',
          scope_type: 'global',
          unit_type: 'student',
          order: 52,
          is_active: true,
        },
        update: {},
      }),
      prisma.organizationalPosition.upsert({
        where: { tenant_id_code: { tenant_id: tenantId, code: 'PEMBINA_EKOLOGI' } },
        create: {
          tenant_id: tenantId,
          code: 'PEMBINA_EKOLOGI',
          name: 'Pembina Ekologi / Tim Adiwiyata',
          scope_type: 'global',
          unit_type: 'student',
          order: 53,
          is_active: true,
        },
        update: {},
      }),
    ]);

    const [panitiaAssigns, exOfficioAssigns] = await Promise.all([
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          position_id: { in: [posKoordinator.id, posPembina.id] },
        },
        include: {
          User: { include: { Guru: true } },
          Position: true,
        },
        orderBy: [{ is_leader: 'desc' }, { created_at: 'asc' }],
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          Position: { code: { in: ['KEPALA_SEKOLAH', 'KESISWAAN', 'SARPRAS'] } },
        },
        include: {
          User: { include: { Guru: true } },
          Position: true,
        },
      }),
    ]);

    const toPersonSummary = (a: (typeof exOfficioAssigns)[number] | undefined) => {
      if (!a) return null;
      const guru = a.User?.Guru;
      return {
        assignment_id: a.id,
        guru_id: guru?.id || null,
        user_id: a.user_id,
        nama: guru?.nama_guru || a.User?.email || 'Pejabat Sekolah',
        nip: guru?.nip || null,
        foto: guru?.foto || null,
        jabatan: a.custom_title || a.Position?.name || '',
      };
    };

    const kepsekAssign = exOfficioAssigns.find((a) => a.Position?.code === 'KEPALA_SEKOLAH');
    const kesiswaanAssign =
      exOfficioAssigns.find((a) => a.Position?.code === 'KESISWAAN' && (a.is_leader || !a.assignment_flag)) ||
      exOfficioAssigns.find((a) => a.Position?.code === 'KESISWAAN');
    const sarprasAssign =
      exOfficioAssigns.find((a) => a.Position?.code === 'SARPRAS' && (a.is_leader || !a.assignment_flag)) ||
      exOfficioAssigns.find((a) => a.Position?.code === 'SARPRAS');

    return {
      ex_officio: {
        penanggung_jawab: toPersonSummary(kepsekAssign),
        pengarah: toPersonSummary(kesiswaanAssign),
        mitra_sarpras: toPersonSummary(sarprasAssign),
      },
      panitia: panitiaAssigns.map((a) => {
        const guru = a.User?.Guru;
        return {
          id: a.id,
          user_id: a.user_id,
          guru_id: guru?.id || null,
          nama: guru?.nama_guru || a.User?.email || 'Guru',
          nip: guru?.nip || null,
          foto: guru?.foto || null,
          position_code: a.Position?.code || (a.is_leader ? 'KOORDINATOR_EKOLOGI' : 'PEMBINA_EKOLOGI'),
          position_name: a.Position?.name || '',
          is_leader: Boolean(a.is_leader || a.Position?.code === 'KOORDINATOR_EKOLOGI'),
          role_type: a.assignment_flag || (a.is_leader ? 'KOORDINATOR' : 'ANGGOTA_TIM'),
          custom_title: a.custom_title || a.Position?.name || 'Pembina Ekologi',
        };
      }),
      positions: [posKoordinator, posPembina],
    };
  }

  async assignPanitia(
    tenantId: string,
    payload: { guru_id: string; role_type: string; custom_title?: string }
  ) {
    const guru = await prisma.guru.findFirst({
      where: { id: payload.guru_id, tenant_id: tenantId },
      select: { id: true, user_id: true, nama_guru: true },
    });
    if (!guru?.user_id) {
      throw new EkologiServiceError('Data guru tidak ditemukan atau akun user belum terhubung.', 'GURU_NOT_FOUND', 404);
    }

    const isLeader = payload.role_type === 'KOORDINATOR';
    const [posKoordinator, posPembina] = await Promise.all([
      prisma.organizationalPosition.upsert({
        where: { tenant_id_code: { tenant_id: tenantId, code: 'KOORDINATOR_EKOLOGI' } },
        create: {
          tenant_id: tenantId,
          code: 'KOORDINATOR_EKOLOGI',
          name: 'Koordinator Ekologi & Adiwiyata',
          scope_type: 'global',
          unit_type: 'student',
          order: 52,
          is_active: true,
        },
        update: {},
      }),
      prisma.organizationalPosition.upsert({
        where: { tenant_id_code: { tenant_id: tenantId, code: 'PEMBINA_EKOLOGI' } },
        create: {
          tenant_id: tenantId,
          code: 'PEMBINA_EKOLOGI',
          name: 'Pembina Ekologi / Tim Adiwiyata',
          scope_type: 'global',
          unit_type: 'student',
          order: 53,
          is_active: true,
        },
        update: {},
      }),
    ]);

    const targetPosition = isLeader ? posKoordinator : posPembina;

    const titleMap: Record<string, string> = {
      KOORDINATOR: 'Koordinator Utama Ekologi & Adiwiyata',
      WAKIL_KOORDINATOR: 'Wakil Koordinator / Ketua Harian',
      SEKRETARIS: 'Sekretaris & Administrasi GPBLHS',
      BENDAHARA_BANK_SAMPAH: 'Bendahara & Pengelola Bank Sampah',
      POKJA_KEBERSIHAN: 'Koordinator Pokja Kebersihan, Sanitasi & Drainase',
      POKJA_SAMPAH_3R: 'Koordinator Pokja Pengelolaan Sampah 3R',
      POKJA_TANAMAN: 'Koordinator Pokja Penanaman & Kebun Asuh',
      POKJA_AIR_ENERGI: 'Koordinator Pokja Konservasi Air & Energi',
      POKJA_KAMPANYE: 'Koordinator Pokja Kampanye & Inovasi Lingkungan',
      ANGGOTA_TIM: 'Pembina Ekologi / Anggota Tim Adiwiyata',
    };

    const finalTitle = payload.custom_title?.trim() || titleMap[payload.role_type] || 'Pembina Ekologi / Tim Adiwiyata';

    const existing = await prisma.organizationalAssignment.findFirst({
      where: {
        tenant_id: tenantId,
        user_id: guru.user_id,
        position_id: { in: [posKoordinator.id, posPembina.id] },
      },
    });

    const assignment = existing
      ? await prisma.organizationalAssignment.update({
          where: { id: existing.id },
          data: {
            position_id: targetPosition.id,
            is_active: true,
            is_leader: isLeader,
            assignment_flag: payload.role_type,
            custom_title: finalTitle,
            updated_at: new Date(),
          },
        })
      : await prisma.organizationalAssignment.create({
          data: {
            tenant_id: tenantId,
            position_id: targetPosition.id,
            user_id: guru.user_id,
            is_active: true,
            is_leader: isLeader,
            assignment_flag: payload.role_type,
            custom_title: finalTitle,
          },
        });

    try {
      await cacheInvalidationService.invalidateStrukturTree(tenantId, [guru.user_id]);
      await cacheInvalidationService.invalidateEkologiCache(tenantId);
    } catch {}

    return {
      assignment,
      message: `${guru.nama_guru} ditetapkan sebagai ${finalTitle} (Dashboard Ekologi aktif otomatis).`,
    };
  }

  async removePanitia(tenantId: string, assignmentId: string) {
    const existing = await prisma.organizationalAssignment.findFirst({
      where: { id: assignmentId, tenant_id: tenantId },
      include: { Position: { select: { code: true } } },
    });
    if (!existing) {
      throw new EkologiServiceError('Penugasan panitia Ekologi tidak ditemukan.', 'PANITIA_NOT_FOUND', 404);
    }
    if (!['KOORDINATOR_EKOLOGI', 'PEMBINA_EKOLOGI'].includes(existing.Position?.code || '')) {
      throw new EkologiServiceError('Penugasan ini bukan bagian dari Tim Ekologi.', 'FORBIDDEN_POSITION', 403);
    }

    await prisma.organizationalAssignment.delete({ where: { id: existing.id } });
    try {
      if (existing.user_id) {
        await cacheInvalidationService.invalidateStrukturTree(tenantId, [existing.user_id]);
      }
      await cacheInvalidationService.invalidateEkologiCache(tenantId);
    } catch {}

    return { deleted: true, message: 'Anggota dikeluarkan dari Tim Kepanitiaan Ekologi.' };
  }
}

export const ekologiService = new EkologiService();
