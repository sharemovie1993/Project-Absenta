import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { CACHE_TTL } from '@/constants/cache-keys';
import { getTenantTimezone, getTenantNowParts } from '@/utils/timezone.utils';
import { activityLogService } from '@/modules/activity/services/activity-log.service';

export interface ActiveDelegationSummary {
  id: string;
  guru_utama_id: string;
  guru_utama_nama: string;
  guru_pengganti_id: string;
  guru_pengganti_nama: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  alasan: string | null;
  kelas_count: number;
}

export interface EffectiveBkScope {
  mode: 'UNRESTRICTED' | 'SCOPED';
  effectiveKelasIds: string[] | null;
  ownKelasIds: string[];
  delegatedKelasIds: string[];
  activeDelegationsIn: ActiveDelegationSummary[];
  activeDelegationsOut: ActiveDelegationSummary[];
}

function toDateOnly(d: Date | string): string {
  if (typeof d === 'string') return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export class BpbkPlotingService {
  private static scopeCacheKey(tenantId: string, userId: string, todayStr: string): string {
    return `bpbk:bk-scope:v1:${tenantId}:${userId}:${todayStr}`;
  }

  static async invalidateScopeCache(tenantId: string): Promise<void> {
    try {
      await cacheService.deletePattern(`bpbk:bk-scope:v1:${tenantId}:*`);
    } catch {
      // Non-fatal cache invalidation
    }
  }

  private static async resolveTargetTp(tenantId: string, tahunPelajaranId?: string) {
    const tp = tahunPelajaranId
      ? await prisma.tahunPelajaran.findFirst({ where: { id: tahunPelajaranId, tenant_id: tenantId } })
      : await prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId },
          orderBy: [{ is_active: 'desc' }, { tahun: 'desc' }],
        });
    if (!tp) {
      throw new Error('Tahun pelajaran tidak ditemukan.');
    }
    return tp;
  }

  /**
   * Resolusi Cakupan Kelas Binaan BK Efektif untuk user yang sedang login:
   * - Admin / Superadmin / Kepsek / Koordinator BK / Kesiswaan -> UNRESTRICTED (seluruh siswa)
   * - Guru BK yang sudah diploting ke kelas binaan -> SCOPED ke (Kelas Binaan Sendiri U Kelas Delegasi Aktif Hari Ini)
   * - Guru BK yang belum memiliki ploting sama sekali & tanpa delegasi -> UNRESTRICTED (backward-compatible)
   */
  static async resolveEffectiveBkScope(
    tenantId: string,
    userId: string,
    capabilities: string[] = []
  ): Promise<EffectiveBkScope> {
    const tenantTz = await getTenantTimezone(tenantId);
    const todayStr = getTenantNowParts(tenantTz).dateStr;
    const cacheKey = this.scopeCacheKey(tenantId, userId, todayStr);

    return cacheService.getOrSet(
      cacheKey,
      async () => {
        const unrestricted: EffectiveBkScope = {
          mode: 'UNRESTRICTED',
          effectiveKelasIds: null,
          ownKelasIds: [],
          delegatedKelasIds: [],
          activeDelegationsIn: [],
          activeDelegationsOut: [],
        };

        if (!userId) return unrestricted;

        // 1. Cek apakah user adalah Admin / Superadmin / Kepsek / Koordinator BK
        if (
          capabilities.includes('system.platform.full_access') ||
          capabilities.includes('dashboard.view.kepsek')
        ) {
          return unrestricted;
        }

        const [userRecord, orgAssignments, guruRecord, activeTp] = await Promise.all([
          prisma.user.findUnique({
            where: { id: userId },
            select: { Role: { select: { name: true } } },
          }),
          prisma.organizationalAssignment.findMany({
            where: { tenant_id: tenantId, user_id: userId, is_active: true },
            select: { Position: { select: { code: true, name: true } } },
          }),
          prisma.guru.findFirst({
            where: { tenant_id: tenantId, user_id: userId },
            select: { id: true, nama_guru: true },
          }),
          prisma.tahunPelajaran.findFirst({
            where: { tenant_id: tenantId },
            orderBy: [{ is_active: 'desc' }, { tahun: 'desc' }],
            select: { id: true },
          }),
        ]);

        const roleName = String(userRecord?.Role?.name || '').toUpperCase();
        if (roleName === 'ADMIN' || roleName === 'SUPERADMIN' || roleName === 'KEPALA_SEKOLAH') {
          return unrestricted;
        }

        const isCoordinatorOrExecutive = orgAssignments.some((a) => {
          const code = String(a.Position?.code || '').toUpperCase();
          const name = String(a.Position?.name || '').toUpperCase();
          return (
            code === 'KEPALA_SEKOLAH' ||
            code === 'KOORDINATOR_BK' ||
            code === 'WAKA_KESISWAAN' ||
            code === 'KESISWAAN' ||
            name.includes('KOORDINATOR BK') ||
            name.includes('KOORDINATOR BP') ||
            name.includes('KEPALA SEKOLAH')
          );
        });

        if (isCoordinatorOrExecutive || !guruRecord || !activeTp) {
          return unrestricted;
        }

        const todayUtc = new Date(`${todayStr}T00:00:00.000Z`);

        // 2. Ambil seluruh ploting kelas di TP aktif & delegasi aktif hari ini yang melibatkan guru ini
        const [allPlotings, activeDelegations] = await Promise.all([
          prisma.bkPlotingKelas
            .findMany({
              where: { tenant_id: tenantId, tahun_pelajaran_id: activeTp.id },
              select: { guru_id: true, kelas_id: true },
            })
            .catch(() => []),
          prisma.bkDelegasi
            .findMany({
              where: {
                tenant_id: tenantId,
                tahun_pelajaran_id: activeTp.id,
                status: 'ACTIVE',
                tanggal_mulai: { lte: todayUtc },
                tanggal_selesai: { gte: todayUtc },
                OR: [{ guru_pengganti_id: guruRecord.id }, { guru_utama_id: guruRecord.id }],
              },
              include: {
                GuruUtama: { select: { id: true, nama_guru: true } },
                GuruPengganti: { select: { id: true, nama_guru: true } },
              },
            })
            .catch(() => []),
        ]);

        const plotingByGuru = new Map<string, string[]>();
        for (const p of allPlotings) {
          const arr = plotingByGuru.get(p.guru_id) || [];
          arr.push(p.kelas_id);
          plotingByGuru.set(p.guru_id, arr);
        }

        const ownKelasIds = plotingByGuru.get(guruRecord.id) || [];
        const delegatedSet = new Set<string>();
        const activeDelegationsIn: ActiveDelegationSummary[] = [];
        const activeDelegationsOut: ActiveDelegationSummary[] = [];

        for (const d of activeDelegations) {
          const explicitIds = Array.isArray(d.kelas_ids_json)
            ? (d.kelas_ids_json as unknown[]).map((x) => String(x)).filter(Boolean)
            : [];
          const targetIds = explicitIds.length > 0 ? explicitIds : (plotingByGuru.get(d.guru_utama_id) || []);

          const summary: ActiveDelegationSummary = {
            id: d.id,
            guru_utama_id: d.guru_utama_id,
            guru_utama_nama: d.GuruUtama?.nama_guru || 'Guru BK',
            guru_pengganti_id: d.guru_pengganti_id,
            guru_pengganti_nama: d.GuruPengganti?.nama_guru || 'Guru BK',
            tanggal_mulai: toDateOnly(d.tanggal_mulai),
            tanggal_selesai: toDateOnly(d.tanggal_selesai),
            alasan: d.alasan || null,
            kelas_count: targetIds.length,
          };

          if (d.guru_pengganti_id === guruRecord.id) {
            targetIds.forEach((kid) => delegatedSet.add(kid));
            activeDelegationsIn.push(summary);
          }
          if (d.guru_utama_id === guruRecord.id) {
            activeDelegationsOut.push(summary);
          }
        }

        const delegatedKelasIds = Array.from(delegatedSet);
        const effectiveKelasIds = Array.from(new Set([...ownKelasIds, ...delegatedKelasIds]));

        // Jika guru BK ini belum diploting sama sekali & tidak sedang menerima delegasi -> jangan blokir (UNRESTRICTED)
        if (effectiveKelasIds.length === 0) {
          return {
            ...unrestricted,
            activeDelegationsOut,
          };
        }

        return {
          mode: 'SCOPED',
          effectiveKelasIds,
          ownKelasIds,
          delegatedKelasIds,
          activeDelegationsIn,
          activeDelegationsOut,
        };
      },
      CACHE_TTL.DYNAMIC
    );
  }

  /**
   * Overview lengkap Ploting Guru BK ke Kelas Binaan + Delegasi Antar Guru BK
   */
  static async getOverview(
    tenantId: string,
    userId: string,
    capabilities: string[],
    query: { tahun_pelajaran_id?: string } = {}
  ) {
    const targetTp = await this.resolveTargetTp(tenantId, query.tahun_pelajaran_id);
    const tenantTz = await getTenantTimezone(tenantId);
    const todayStr = getTenantNowParts(tenantTz).dateStr;

    const [allKelas, allPlotings, allDelegations, allPositions, bkOrgUsers, studentCounts, myScope] = await Promise.all([
      prisma.kelas.findMany({
        where: { tenant_id: tenantId, is_active: true },
        orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
        select: {
          id: true,
          nama_kelas: true,
          tingkat: true,
          Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
        },
      }),
      prisma.bkPlotingKelas
        .findMany({
          where: { tenant_id: tenantId, tahun_pelajaran_id: targetTp.id },
          include: {
            Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
          },
        })
        .catch(() => []),
      prisma.bkDelegasi
        .findMany({
          where: { tenant_id: tenantId, tahun_pelajaran_id: targetTp.id },
          orderBy: [{ created_at: 'desc' }],
          include: {
            GuruUtama: { select: { id: true, nama_guru: true, nip: true, foto: true } },
            GuruPengganti: { select: { id: true, nama_guru: true, nip: true, foto: true } },
          },
        })
        .catch(() => []),
      prisma.organizationalPosition.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, code: true, name: true },
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          OR: [{ tahun_pelajaran_id: targetTp.id }, { tahun_pelajaran_id: null }],
        },
        include: {
          Position: { select: { id: true, code: true, name: true } },
          User: {
            select: {
              id: true,
              full_name: true,
              Guru: { select: { id: true, nama_guru: true, nip: true, foto: true } },
            },
          },
        },
      }),
      prisma.siswa.groupBy({
        by: ['kelas_id'],
        where: { tenant_id: tenantId, status: 'AKTIF', kelas_id: { not: null } },
        _count: { id: true },
      }),
      this.resolveEffectiveBkScope(tenantId, userId, capabilities),
    ]);

    const siswaCountByKelas = new Map<string, number>();
    for (const row of studentCounts) {
      if (row.kelas_id) siswaCountByKelas.set(row.kelas_id, row._count.id);
    }

    // Kumpulkan seluruh position_id di lingkungan BP/BK
    const isBkPosMeta = (code?: string | null, name?: string | null) => {
      const c = String(code || '').toUpperCase();
      const n = String(name || '').toUpperCase();
      return (
        /^(BPBK|BK|GURU_BK|KOORDINATOR_BK|STAF_BK|KONSELOR|KONSELING)/.test(c) ||
        c.includes('BPBK') ||
        n.includes('KONSELING') ||
        n.includes('BP/BK') ||
        n.includes('BPBK')
      );
    };

    const bkPositionIds = new Set<string>();
    for (const pos of allPositions) {
      if (isBkPosMeta(pos.code, pos.name)) {
        bkPositionIds.add(pos.id);
      }
    }

    // Ekstrak daftar guru eksklusif dari OrganizationalAssignment lingkungan BP/BK
    const bkGuruMap = new Map<
      string,
      { id: string; nama_guru: string; nip: string | null; foto: string | null; jabatan_bk: string; is_bk_structural: boolean }
    >();

    for (const oa of bkOrgUsers) {
      const isBkMember =
        bkPositionIds.has(oa.position_id) ||
        isBkPosMeta(oa.Position?.code, oa.Position?.name);
      if (!isBkMember) continue;

      const guru = oa.User?.Guru;
      if (!guru?.id) continue;

      const jabatanLabel = oa.custom_title
        ? `${oa.Position?.name || 'BP/BK'} • ${oa.custom_title}`
        : oa.is_leader
          ? (oa.Position?.name || 'Koordinator BP/BK')
          : 'Guru BK / Konselor';
      if (!bkGuruMap.has(guru.id)) {
        bkGuruMap.set(guru.id, {
          id: guru.id,
          nama_guru: guru.nama_guru || oa.User?.full_name || 'Guru BK',
          nip: guru.nip || null,
          foto: guru.foto || null,
          jabatan_bk: jabatanLabel,
          is_bk_structural: true,
        });
      }
    }

    // Pastikan guru yang sudah terlanjur terploting juga tetap muncul di daftar
    for (const pl of allPlotings) {
      if (pl.Guru?.id && !bkGuruMap.has(pl.Guru.id)) {
        bkGuruMap.set(pl.Guru.id, {
          id: pl.Guru.id,
          nama_guru: pl.Guru.nama_guru,
          nip: pl.Guru.nip || null,
          foto: pl.Guru.foto || null,
          jabatan_bk: 'Guru BK',
          is_bk_structural: false,
        });
      }
    }

    const plotingByKelas = new Map(allPlotings.map((p) => [p.kelas_id, p]));
    const kelasNameById = new Map(allKelas.map((k) => [k.id, k.nama_kelas]));

    // Daftar kelas beserta status plotingnya
    const classes = allKelas.map((k) => {
      const pl = plotingByKelas.get(k.id) || null;
      return {
        id: k.id,
        nama_kelas: k.nama_kelas,
        tingkat: k.tingkat,
        jurusan_nama: k.Jurusan?.singkatan || k.Jurusan?.kode || k.Jurusan?.nama || null,
        siswa_count: siswaCountByKelas.get(k.id) || 0,
        ploting: pl
          ? {
              id: pl.id,
              guru_id: pl.guru_id,
              guru_nama: pl.Guru?.nama_guru || 'Guru BK',
              guru_nip: pl.Guru?.nip || null,
              guru_foto: pl.Guru?.foto || null,
              catatan: pl.catatan || null,
            }
          : null,
      };
    });

    const kelasByGuru = new Map<string, Array<{ id: string; nama_kelas: string; siswa_count: number }>>();
    for (const c of classes) {
      if (c.ploting?.guru_id) {
        const arr = kelasByGuru.get(c.ploting.guru_id) || [];
        arr.push({ id: c.id, nama_kelas: c.nama_kelas, siswa_count: c.siswa_count });
        kelasByGuru.set(c.ploting.guru_id, arr);
      }
    }

    const bkTeachers = Array.from(bkGuruMap.values())
      .sort((a, b) => a.nama_guru.localeCompare(b.nama_guru, 'id'))
      .map((g) => {
        const assigned = kelasByGuru.get(g.id) || [];
        return {
          ...g,
          kelas_binaan: assigned,
          kelas_count: assigned.length,
          siswa_count: assigned.reduce((acc, item) => acc + item.siswa_count, 0),
        };
      });

    const delegations = allDelegations.map((d) => {
      const startStr = toDateOnly(d.tanggal_mulai);
      const endStr = toDateOnly(d.tanggal_selesai);
      let effectiveStatus: 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'REVOKED' = 'ACTIVE';
      if (d.status === 'REVOKED') {
        effectiveStatus = 'REVOKED';
      } else if (todayStr < startStr) {
        effectiveStatus = 'SCHEDULED';
      } else if (todayStr > endStr) {
        effectiveStatus = 'EXPIRED';
      }

      const explicitIds = Array.isArray(d.kelas_ids_json)
        ? (d.kelas_ids_json as unknown[]).map((x) => String(x)).filter(Boolean)
        : [];
      const fallbackKelas = kelasByGuru.get(d.guru_utama_id) || [];
      const resolvedKelasNames =
        explicitIds.length > 0
          ? explicitIds.map((id) => kelasNameById.get(id) || id)
          : fallbackKelas.map((k) => k.nama_kelas);

      return {
        id: d.id,
        guru_utama: d.GuruUtama,
        guru_pengganti: d.GuruPengganti,
        kelas_ids: explicitIds,
        is_all_classes: explicitIds.length === 0,
        resolved_kelas_names: resolvedKelasNames,
        tanggal_mulai: startStr,
        tanggal_selesai: endStr,
        alasan: d.alasan || null,
        status: d.status,
        effective_status: effectiveStatus,
        created_at: d.created_at,
      };
    });

    const plottedCount = classes.filter((c) => Boolean(c.ploting)).length;

    return {
      tahun_pelajaran: targetTp,
      today: todayStr,
      stats: {
        total_kelas: classes.length,
        plotted_kelas: plottedCount,
        unplotted_kelas: classes.length - plottedCount,
        total_bk_teachers: bkTeachers.length,
        active_delegations: delegations.filter((d) => d.effective_status === 'ACTIVE').length,
      },
      bk_teachers: bkTeachers,
      all_teachers: bkTeachers.map((g) => ({
        id: g.id,
        nama_guru: g.nama_guru,
        nip: g.nip || null,
        foto: g.foto || null,
      })),
      classes,
      delegations,
      my_scope: myScope,
    };
  }

  /**
   * Simpan ploting Guru BK ke 1 atau banyak kelas binaan secara atomik
   */
  static async assignClasses(
    tenantId: string,
    payload: {
      tahun_pelajaran_id?: string;
      guru_id: string;
      kelas_ids: string[];
      replace_for_guru?: boolean;
      catatan?: string | null;
    },
    userId?: string
  ) {
    if (!payload.guru_id) {
      throw new Error('Guru BK wajib dipilih.');
    }
    const targetTp = await this.resolveTargetTp(tenantId, payload.tahun_pelajaran_id);
    const uniqueKelasIds = Array.from(new Set((payload.kelas_ids || []).filter(Boolean)));

    await prisma.$transaction(async (tx) => {
      if (payload.replace_for_guru) {
        await tx.bkPlotingKelas.deleteMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: targetTp.id,
            guru_id: payload.guru_id,
            ...(uniqueKelasIds.length > 0 ? { kelas_id: { notIn: uniqueKelasIds } } : {}),
          },
        });
      }

      for (const kelasId of uniqueKelasIds) {
        await tx.bkPlotingKelas.upsert({
          where: {
            tenant_id_tahun_pelajaran_id_kelas_id: {
              tenant_id: tenantId,
              tahun_pelajaran_id: targetTp.id,
              kelas_id: kelasId,
            },
          },
          update: {
            guru_id: payload.guru_id,
            catatan: payload.catatan?.trim() || null,
          },
          create: {
            tenant_id: tenantId,
            tahun_pelajaran_id: targetTp.id,
            guru_id: payload.guru_id,
            kelas_id: kelasId,
            catatan: payload.catatan?.trim() || null,
            created_by: userId || null,
          },
        });
      }
    });

    await this.invalidateScopeCache(tenantId);

    activityLogService.logEvent({
      event_type: 'BK_PLOTING_UPDATE',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkPlotingKelas',
      entity_id: payload.guru_id,
      metadata: {
        tahun_pelajaran_id: targetTp.id,
        guru_id: payload.guru_id,
        kelas_ids: uniqueKelasIds,
      },
    });

    return {
      tahun_pelajaran_id: targetTp.id,
      guru_id: payload.guru_id,
      assigned_count: uniqueKelasIds.length,
    };
  }

  static async unassignClass(tenantId: string, kelasId: string, tahunPelajaranId?: string) {
    const targetTp = await this.resolveTargetTp(tenantId, tahunPelajaranId);
    await prisma.bkPlotingKelas.deleteMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: targetTp.id,
        kelas_id: kelasId,
      },
    });
    await this.invalidateScopeCache(tenantId);
    return { deleted: true };
  }

  /**
   * Buat delegasi penanganan siswa antar Guru BK (mis. saat Guru BK utama sedang cuti)
   */
  static async createDelegasi(
    tenantId: string,
    payload: {
      tahun_pelajaran_id?: string;
      guru_utama_id: string;
      guru_pengganti_id: string;
      kelas_ids?: string[] | null;
      tanggal_mulai: string;
      tanggal_selesai: string;
      alasan?: string | null;
    },
    userId?: string
  ) {
    if (!payload.guru_utama_id || !payload.guru_pengganti_id) {
      throw new Error('Guru BK Utama dan Guru BK Pengganti wajib dipilih.');
    }
    if (payload.guru_utama_id === payload.guru_pengganti_id) {
      throw new Error('Guru BK Pengganti tidak boleh sama dengan Guru BK Utama.');
    }

    const start = new Date(`${payload.tanggal_mulai.slice(0, 10)}T00:00:00.000Z`);
    const end = new Date(`${payload.tanggal_selesai.slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      throw new Error('Rentang tanggal delegasi tidak valid.');
    }

    const targetTp = await this.resolveTargetTp(tenantId, payload.tahun_pelajaran_id);
    const cleanKelasIds = Array.isArray(payload.kelas_ids)
      ? Array.from(new Set(payload.kelas_ids.filter(Boolean)))
      : [];

    const created = await prisma.bkDelegasi.create({
      data: {
        tenant_id: tenantId,
        tahun_pelajaran_id: targetTp.id,
        guru_utama_id: payload.guru_utama_id,
        guru_pengganti_id: payload.guru_pengganti_id,
        kelas_ids_json: cleanKelasIds.length > 0 ? cleanKelasIds : undefined,
        tanggal_mulai: start,
        tanggal_selesai: end,
        alasan: payload.alasan?.trim() || null,
        status: 'ACTIVE',
        created_by: userId || null,
      },
      include: {
        GuruUtama: { select: { id: true, nama_guru: true } },
        GuruPengganti: { select: { id: true, nama_guru: true } },
      },
    });

    await this.invalidateScopeCache(tenantId);

    activityLogService.logEvent({
      event_type: 'BK_DELEGASI_CREATE',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkDelegasi',
      entity_id: created.id,
      metadata: {
        guru_utama_id: created.guru_utama_id,
        guru_pengganti_id: created.guru_pengganti_id,
        tanggal_mulai: payload.tanggal_mulai,
        tanggal_selesai: payload.tanggal_selesai,
        kelas_ids: cleanKelasIds,
      },
    });

    return created;
  }

  static async revokeDelegasi(tenantId: string, id: string, userId?: string) {
    const existing = await prisma.bkDelegasi.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      throw new Error('Data delegasi BK tidak ditemukan.');
    }

    const updated = await prisma.bkDelegasi.update({
      where: { id },
      data: {
        status: 'REVOKED',
        revoked_by: userId || null,
        revoked_at: new Date(),
      },
    });

    await this.invalidateScopeCache(tenantId);

    activityLogService.logEvent({
      event_type: 'BK_DELEGASI_REVOKE',
      tenant_id: tenantId,
      user_id: userId || null,
      entity: 'BkDelegasi',
      entity_id: id,
      metadata: { status: 'REVOKED' },
    });

    return updated;
  }
}
