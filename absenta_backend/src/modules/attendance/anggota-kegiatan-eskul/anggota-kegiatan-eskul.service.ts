import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { resolveUserEskulAccess } from '@/modules/academic/jenis-kegiatan-master/utils/eskul-access.helper';

const ESKUL_MEMBERS_TTL = 120; // 2 menit

async function invalidateEskulMembersCache(tenantId: string): Promise<void> {
  try {
    await cacheService.deletePattern(`eskul:${tenantId}:*`);
  } catch {
    // Abaikan kegagalan invalidasi cache
  }
}

// Cooldown 5 menit per tenant agar sinkronisasi biodata -> AnggotaKegiatanEskul tidak mengeksekusi
// ratusan query pada setiap request GET (menghemat >99% beban DB saat ratusan siswa membuka tab Ekskul).
const BIODATA_SYNC_TTL_MS = 5 * 60 * 1000;
const lastBiodataSyncByTenant = new Map<string, number>();

async function assertCanManageEskulMembers(tenantId: string, jenisKegiatanId: string, currentUser?: any) {
  if (!currentUser) return;
  const role = String(currentUser.roleName || currentUser.role?.name || currentUser.role || '').toUpperCase();
  const isPrivileged = [
    'ADMIN',
    'SUPERADMIN',
    'KEPALA_SEKOLAH',
    'KESISWAAN',
    'KURIKULUM',
    'WAKIL_KURIKULUM',
  ].includes(role);
  if (isPrivileged) return;

  const orgPositions: string[] = Array.isArray(currentUser.organizationalScope?.positions)
    ? currentUser.organizationalScope.positions.map((p: any) => String(p?.code || p || '').toUpperCase())
    : [];
  if (orgPositions.includes('KESISWAAN') || orgPositions.includes('KURIKULUM')) return;

  const userId = String(currentUser.id || currentUser.userId || currentUser.user_id || '').trim();
  const access = userId ? await resolveUserEskulAccess(tenantId, userId) : null;
  const hasAccess = Boolean(access && access.allEskulIds.includes(jenisKegiatanId));

  if (!hasAccess) {
    const err: any = new Error('Akses ditolak: Anda hanya dapat mengelola anggota pada ekstrakurikuler yang Anda bina atau latih.');
    err.statusCode = 403;
    throw err;
  }
}

export const anggotaKegiatanEskulService = {

  /**
   * Ambil daftar siswa akademik aktif untuk digunakan sebagai picker tambah anggota.
   * Filter berdasarkan tahun_pelajaran aktif saja.
   */
  async getSiswaAkademikList(tenantId: string, search?: string, kelasId?: string, tahunPelajaranId?: string) {
    let targetTpId = tahunPelajaranId || '';
    if (!targetTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      if (!activeTp) return [];
      targetTpId = activeTp.id;
    }

    const siswaFilter: any = { tenant_id: tenantId };
    if (search) {
      siswaFilter.OR = [
        { nama_siswa: { contains: search, mode: 'insensitive' } },
        { nis: { contains: search, mode: 'insensitive' } },
      ];
    }

    const rows = await prisma.siswaAkademik.findMany({
      where: {
        siswa: siswaFilter,
        tahun_pelajaran_id: targetTpId,
        status: 'AKTIF' as any,
        ...(kelasId ? { kelas_id: kelasId } : {}),
      },
      include: {
        siswa: { select: { id: true, nis: true, nama_siswa: true } },
        kelas: { select: { id: true, nama_kelas: true } }
      },
      orderBy: { siswa: { nama_siswa: 'asc' } },
      take: 200
    });

    return rows.map(r => ({
      siswa_akademik_id: r.id,
      siswa_id: r.siswa_id,
      nis: r.siswa.nis,
      nama_siswa: r.siswa.nama_siswa,
      kelas: r.kelas?.nama_kelas ?? '-',
      kelas_id: r.kelas_id,
    }));
  },


  /**
   * Auto-sync siswa biodata ekskul (ekskul_1 & ekskul_2) to AnggotaKegiatanEskul table
   * Dioptimasi dengan cooldown 5 menit per tenant + 1x bulk createMany(skipDuplicates) tanpa loop N+1.
   */
  async syncSiswaBiodataEskul(tenantId: string, force = false) {
    try {
      const now = Date.now();
      const lastSync = lastBiodataSyncByTenant.get(tenantId) || 0;
      if (!force && now - lastSync < BIODATA_SYNC_TTL_MS) {
        return;
      }
      lastBiodataSyncByTenant.set(tenantId, now);

      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      if (!activeTp) return;

      const eskulMasters = await prisma.jenisKegiatanMaster.findMany({
        where: { tenant_id: tenantId, aktif: true, tipe: 'ESKUL' },
        select: { id: true, nama: true },
      });
      if (eskulMasters.length === 0) return;

      const masterByLowerName = new Map(eskulMasters.map((m) => [m.nama.trim().toLowerCase(), m.id]));

      const students = await prisma.siswa.findMany({
        where: {
          tenant_id: tenantId,
          status: 'AKTIF',
          OR: [
            { ekskul_1: { not: null } },
            { ekskul_2: { not: null } },
          ]
        },
        select: {
          ekskul_1: true,
          ekskul_2: true,
          SiswaAkademik: {
            where: { status: 'AKTIF' },
            select: { id: true, tahun_pelajaran_id: true },
          }
        }
      });

      const toInsert: Array<{ tenant_id: string; jenis_kegiatan_id: string; siswa_akademik_id: string }> = [];
      const seenKeys = new Set<string>();

      for (const s of students) {
        const sa = s.SiswaAkademik.find(a => a.tahun_pelajaran_id === activeTp.id) || s.SiswaAkademik[0];
        if (!sa) continue;

        const targetEskulNames = [s.ekskul_1, s.ekskul_2]
          .filter((e): e is string => Boolean(e && e.trim().length > 0))
          .map(e => e.trim().toLowerCase());

        for (const targetName of targetEskulNames) {
          const matchedId = masterByLowerName.get(targetName);
          if (matchedId) {
            const key = `${matchedId}::${sa.id}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              toInsert.push({
                tenant_id: tenantId,
                jenis_kegiatan_id: matchedId,
                siswa_akademik_id: sa.id,
              });
            }
          }
        }
      }

      if (toInsert.length > 0) {
        await prisma.anggotaKegiatanEskul.createMany({
          data: toInsert,
          skipDuplicates: true,
        });
      }
    } catch (err: any) {
      lastBiodataSyncByTenant.delete(tenantId);
      console.warn('[AutoSync Eskul] Failed syncing biodata eskul:', err.message || err);
    }
  },

  async getMembers(tenantId: string, jenisKegiatanId: string, tahunPelajaranId?: string) {
    const cacheKey = `eskul:${tenantId}:members:${jenisKegiatanId}:${tahunPelajaranId || 'ALL'}`;
    try {
      const cached = await cacheService.get<any>(cacheKey);
      if (cached) return cached;
    } catch {
      // Lanjutkan ke query database
    }

    // Auto-sync any student biodata choices into AnggotaKegiatanEskul table
    await this.syncSiswaBiodataEskul(tenantId);

    const isAll = jenisKegiatanId === 'ALL';
    const members = await prisma.anggotaKegiatanEskul.findMany({
      where: {
        tenant_id: tenantId,
        ...(isAll ? {} : { jenis_kegiatan_id: jenisKegiatanId }),
        ...(tahunPelajaranId ? { SiswaAkademik: { tahun_pelajaran_id: tahunPelajaranId } } : {}),
      },
      include: {
        SiswaAkademik: {
          include: {
            siswa: {
              select: {
                id: true,
                nis: true,
                nama_siswa: true,
              }
            },
            kelas: {
              select: { id: true, nama_kelas: true }
            }
          }
        },
        JenisKegiatanMaster: {
          select: {
            id: true,
            nama: true,
          }
        }
      },
      orderBy: {
        SiswaAkademik: {
          siswa: { nama_siswa: 'asc' }
        }
      }
    });

    const result = members.map(m => ({
      id: m.id,
      siswa_id: m.SiswaAkademik.siswa_id,
      siswa_akademik_id: m.siswa_akademik_id,
      nis: m.SiswaAkademik.siswa.nis,
      nama_siswa: m.SiswaAkademik.siswa.nama_siswa,
      kelas: m.SiswaAkademik.kelas?.nama_kelas || '-',
      nama_kelas: m.SiswaAkademik.kelas?.nama_kelas || '-',
      kelas_id: m.SiswaAkademik.kelas_id,
      jenis_kegiatan_id: m.jenis_kegiatan_id,
      eskul_id: m.jenis_kegiatan_id,
      nama_kegiatan: m.JenisKegiatanMaster?.nama || '-',
      eskul_nama: m.JenisKegiatanMaster?.nama || '-',
      joined_at: m.created_at,
    }));

    try {
      await cacheService.set(cacheKey, result, ESKUL_MEMBERS_TTL);
    } catch {
      // Abaikan kegagalan penulisan cache
    }
    return result;
  },

  /**
   * Tambah anggota ke eskul (bulk) dengan sinkronisasi dua arah ke biodata siswa
   */
  async addMembers(tenantId: string, jenisKegiatanId: string, siswaAkademikIds: string[], currentUser?: any) {
    await assertCanManageEskulMembers(tenantId, jenisKegiatanId, currentUser);

    const master = await prisma.jenisKegiatanMaster.findFirst({
      where: { id: jenisKegiatanId, tenant_id: tenantId }
    });
    if (!master) {
      const err: any = new Error('Ekstrakurikuler tidak ditemukan.');
      err.statusCode = 404;
      throw err;
    }

    // Validasi tenant isolation pada daftar siswaAkademikIds sebelum insert
    const validSaRows = await prisma.siswaAkademik.findMany({
      where: {
        id: { in: siswaAkademikIds },
        siswa: { tenant_id: tenantId },
      },
      include: { siswa: true },
    });
    const saById = new Map(validSaRows.map((sa) => [sa.id, sa]));

    // Gunakan upsert untuk menghindari duplikat
    const results = await Promise.allSettled(
      Array.from(saById.keys()).map(async siswaAkademikId => {
        const res = await prisma.anggotaKegiatanEskul.upsert({
          where: {
            tenant_id_jenis_kegiatan_id_siswa_akademik_id: {
              tenant_id: tenantId,
              jenis_kegiatan_id: jenisKegiatanId,
              siswa_akademik_id: siswaAkademikId,
            }
          },
          create: {
            tenant_id: tenantId,
            jenis_kegiatan_id: jenisKegiatanId,
            siswa_akademik_id: siswaAkademikId,
          },
          update: {} // no-op
        });

        // Sinkronkan ke biodata Siswa.ekskul_1 / Siswa.ekskul_2
        try {
          const sa = saById.get(siswaAkademikId);
          if (sa && sa.siswa) {
            const currentSiswa = sa.siswa;
            const eskulName = master.nama;
            if (!currentSiswa.ekskul_1) {
              await prisma.siswa.update({
                where: { id: currentSiswa.id },
                data: { ekskul_1: eskulName }
              });
            } else if (!currentSiswa.ekskul_2 && currentSiswa.ekskul_1 !== eskulName) {
              await prisma.siswa.update({
                where: { id: currentSiswa.id },
                data: { ekskul_2: eskulName }
              });
            } else if (currentSiswa.ekskul_1 !== eskulName && currentSiswa.ekskul_2 !== eskulName) {
              await prisma.siswa.update({
                where: { id: currentSiswa.id },
                data: { ekskul_1: eskulName }
              });
            }
          }
        } catch (syncErr: any) {
          console.warn('[Sync-Add-Member] Failed updating student biodata:', syncErr.message || syncErr);
        }

        return res;
      })
    );

    const added = results.filter(r => r.status === 'fulfilled').length;
    await invalidateEskulMembersCache(tenantId);
    return { added, total: siswaAkademikIds.length };
  },

  /**
   * Hapus anggota dari eskul berdasarkan ID record dan sinkronkan ke biodata siswa
   */
  async removeMember(tenantId: string, anggotaId: string, currentUser?: any) {
    const existing = await prisma.anggotaKegiatanEskul.findFirst({
      where: { id: anggotaId, tenant_id: tenantId },
      include: {
        JenisKegiatanMaster: true,
        SiswaAkademik: {
          include: { siswa: true }
        }
      }
    });
    if (!existing) throw new Error('Data anggota tidak ditemukan.');

    await assertCanManageEskulMembers(tenantId, existing.jenis_kegiatan_id, currentUser);

    await prisma.anggotaKegiatanEskul.delete({ where: { id: anggotaId } });

    // Sinkronkan ke biodata Siswa: bersihkan eskul yang dihapus
    if (existing.SiswaAkademik?.siswa && existing.JenisKegiatanMaster) {
      try {
        const currentSiswa = existing.SiswaAkademik.siswa;
        const eskulName = existing.JenisKegiatanMaster.nama;
        const updateData: any = {};
        if (currentSiswa.ekskul_1 === eskulName) {
          updateData.ekskul_1 = currentSiswa.ekskul_2 || null;
          updateData.ekskul_2 = null;
        } else if (currentSiswa.ekskul_2 === eskulName) {
          updateData.ekskul_2 = null;
        }

        if (Object.keys(updateData).length > 0) {
          await prisma.siswa.update({
            where: { id: currentSiswa.id },
            data: updateData
          });
        }
      } catch (syncErr: any) {
        console.warn('[Sync-Remove-Member] Failed updating student biodata:', syncErr.message || syncErr);
      }
    }

    await invalidateEskulMembersCache(tenantId);
    return { success: true };
  },

  /**
   * Pindahkan satu atau banyak anggota dari eskul asal ke eskul tujuan secara atomik
   * sekaligus menyinkronkan pilihan ekskul pada biodata Siswa (ekskul_1 / ekskul_2).
   */
  async moveMembers(
    tenantId: string,
    anggotaIds: string[],
    targetJenisKegiatanId: string,
    currentUser?: any
  ) {
    const uniqueAnggotaIds = Array.from(new Set(anggotaIds.filter(Boolean)));
    if (uniqueAnggotaIds.length === 0) {
      const err: any = new Error('Minimal satu anggota harus dipilih.');
      err.statusCode = 400;
      throw err;
    }

    const targetMaster = await prisma.jenisKegiatanMaster.findFirst({
      where: { id: targetJenisKegiatanId, tenant_id: tenantId, aktif: true },
      select: { id: true, nama: true },
    });
    if (!targetMaster) {
      const err: any = new Error('Ekstrakurikuler tujuan tidak ditemukan atau tidak aktif.');
      err.statusCode = 404;
      throw err;
    }

    await assertCanManageEskulMembers(tenantId, targetJenisKegiatanId, currentUser);

    const sourceRows = await prisma.anggotaKegiatanEskul.findMany({
      where: { id: { in: uniqueAnggotaIds }, tenant_id: tenantId },
      include: {
        JenisKegiatanMaster: { select: { id: true, nama: true } },
        SiswaAkademik: { select: { id: true, siswa_id: true } },
      },
    });

    if (sourceRows.length === 0) {
      const err: any = new Error('Data anggota yang dipilih tidak ditemukan.');
      err.statusCode = 404;
      throw err;
    }

    const distinctSourceEskulIds = Array.from(new Set(sourceRows.map((r) => r.jenis_kegiatan_id)));
    for (const sourceId of distinctSourceEskulIds) {
      await assertCanManageEskulMembers(tenantId, sourceId, currentUser);
    }

    let movedCount = 0;
    let skippedCount = 0;

    await prisma.$transaction(async (tx) => {
      for (const row of sourceRows) {
        if (row.jenis_kegiatan_id === targetJenisKegiatanId) {
          skippedCount += 1;
          continue;
        }

        const alreadyInTarget = await tx.anggotaKegiatanEskul.findFirst({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: targetJenisKegiatanId,
            siswa_akademik_id: row.siswa_akademik_id,
          },
          select: { id: true },
        });

        if (alreadyInTarget) {
          await tx.anggotaKegiatanEskul.delete({ where: { id: row.id } });
        } else {
          await tx.anggotaKegiatanEskul.update({
            where: { id: row.id },
            data: { jenis_kegiatan_id: targetJenisKegiatanId },
          });
        }

        // Sinkronisasi dua arah pada biodata Siswa agar auto-sync tidak mengembalikan ke eskul lama
        const siswaId = row.SiswaAkademik?.siswa_id;
        if (siswaId) {
          const siswa = await tx.siswa.findUnique({
            where: { id: siswaId },
            select: { id: true, ekskul_1: true, ekskul_2: true },
          });
          if (siswa) {
            const sourceName = (row.JenisKegiatanMaster?.nama || '').trim().toLowerCase();
            const targetName = targetMaster.nama.trim();
            const targetLower = targetName.toLowerCase();
            const e1 = siswa.ekskul_1?.trim() || '';
            const e2 = siswa.ekskul_2?.trim() || '';

            const updateData: { ekskul_1?: string | null; ekskul_2?: string | null } = {};
            if (e1.toLowerCase() === sourceName) {
              updateData.ekskul_1 = targetName;
              if (e2.toLowerCase() === targetLower) {
                updateData.ekskul_2 = null;
              }
            } else if (e2.toLowerCase() === sourceName) {
              updateData.ekskul_2 = e1.toLowerCase() === targetLower ? null : targetName;
            } else if (!e1) {
              updateData.ekskul_1 = targetName;
            } else if (!e2 && e1.toLowerCase() !== targetLower) {
              updateData.ekskul_2 = targetName;
            }

            if (Object.keys(updateData).length > 0) {
              await tx.siswa.update({
                where: { id: siswa.id },
                data: updateData,
              });
            }
          }
        }

        movedCount += 1;
      }
    });

    await invalidateEskulMembersCache(tenantId);
    return {
      moved: movedCount,
      skipped: skippedCount,
      target_nama: targetMaster.nama,
    };
  },

  /**
   * Tarik anggota dari eskul lain (mis. Olahraga) masuk ke eskul binaan tujuan (mis. Futsal).
   * Cukup membutuhkan hak kelola Pembina/Pelatih pada eskul TUJUAN, dengan opsi MOVE (keluarkan dari eskul asal)
   * atau COPY (tetap tercatat di eskul asal).
   */
  async pullMembers(
    tenantId: string,
    targetJenisKegiatanId: string,
    sourceAnggotaIds: string[],
    mode: 'MOVE' | 'COPY' = 'MOVE',
    currentUser?: any
  ) {
    const uniqueSourceIds = Array.from(new Set(sourceAnggotaIds.filter(Boolean)));
    if (uniqueSourceIds.length === 0) {
      const err: any = new Error('Minimal satu siswa harus dipilih.');
      err.statusCode = 400;
      throw err;
    }

    const targetMaster = await prisma.jenisKegiatanMaster.findFirst({
      where: { id: targetJenisKegiatanId, tenant_id: tenantId, aktif: true },
      select: { id: true, nama: true },
    });
    if (!targetMaster) {
      const err: any = new Error('Ekstrakurikuler tujuan tidak ditemukan atau tidak aktif.');
      err.statusCode = 404;
      throw err;
    }

    // Cukup validasi bahwa pengguna berhak mengelola eskul TUJUAN
    await assertCanManageEskulMembers(tenantId, targetJenisKegiatanId, currentUser);

    const sourceRows = await prisma.anggotaKegiatanEskul.findMany({
      where: { id: { in: uniqueSourceIds }, tenant_id: tenantId },
      include: {
        JenisKegiatanMaster: { select: { id: true, nama: true } },
        SiswaAkademik: { select: { id: true, siswa_id: true } },
      },
    });

    if (sourceRows.length === 0) {
      const err: any = new Error('Data anggota sumber tidak ditemukan.');
      err.statusCode = 404;
      throw err;
    }

    let affectedCount = 0;
    let skippedCount = 0;

    await prisma.$transaction(async (tx) => {
      for (const row of sourceRows) {
        if (row.jenis_kegiatan_id === targetJenisKegiatanId) {
          skippedCount += 1;
          continue;
        }

        const alreadyInTarget = await tx.anggotaKegiatanEskul.findFirst({
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: targetJenisKegiatanId,
            siswa_akademik_id: row.siswa_akademik_id,
          },
          select: { id: true },
        });

        if (mode === 'MOVE') {
          if (alreadyInTarget) {
            await tx.anggotaKegiatanEskul.delete({ where: { id: row.id } });
          } else {
            await tx.anggotaKegiatanEskul.update({
              where: { id: row.id },
              data: { jenis_kegiatan_id: targetJenisKegiatanId },
            });
          }
        } else {
          if (!alreadyInTarget) {
            await tx.anggotaKegiatanEskul.create({
              data: {
                tenant_id: tenantId,
                jenis_kegiatan_id: targetJenisKegiatanId,
                siswa_akademik_id: row.siswa_akademik_id,
              },
            });
          } else {
            skippedCount += 1;
            continue;
          }
        }

        // Sinkronkan biodata Siswa agar konsisten dengan status terbaru
        const siswaId = row.SiswaAkademik?.siswa_id;
        if (siswaId) {
          const siswa = await tx.siswa.findUnique({
            where: { id: siswaId },
            select: { id: true, ekskul_1: true, ekskul_2: true },
          });
          if (siswa) {
            const sourceName = (row.JenisKegiatanMaster?.nama || '').trim().toLowerCase();
            const targetName = targetMaster.nama.trim();
            const targetLower = targetName.toLowerCase();
            const e1 = siswa.ekskul_1?.trim() || '';
            const e2 = siswa.ekskul_2?.trim() || '';

            const updateData: { ekskul_1?: string | null; ekskul_2?: string | null } = {};
            if (mode === 'MOVE') {
              if (e1.toLowerCase() === sourceName) {
                updateData.ekskul_1 = targetName;
                if (e2.toLowerCase() === targetLower) {
                  updateData.ekskul_2 = null;
                }
              } else if (e2.toLowerCase() === sourceName) {
                updateData.ekskul_2 = e1.toLowerCase() === targetLower ? null : targetName;
              } else if (!e1) {
                updateData.ekskul_1 = targetName;
              } else if (!e2 && e1.toLowerCase() !== targetLower) {
                updateData.ekskul_2 = targetName;
              }
            } else {
              if (!e1) {
                updateData.ekskul_1 = targetName;
              } else if (!e2 && e1.toLowerCase() !== targetLower) {
                updateData.ekskul_2 = targetName;
              }
            }

            if (Object.keys(updateData).length > 0) {
              await tx.siswa.update({
                where: { id: siswa.id },
                data: updateData,
              });
            }
          }
        }

        affectedCount += 1;
      }
    });

    await invalidateEskulMembersCache(tenantId);
    return {
      affected: affectedCount,
      skipped: skippedCount,
      mode,
      target_nama: targetMaster.nama,
    };
  },

  /**
   * Cek apakah siswa terdaftar sebagai anggota eskul (digunakan oleh sesi.service)
   */
  async getMemberSiswaAkademikIds(tenantId: string, jenisKegiatanId: string): Promise<string[]> {
    const rows = await prisma.anggotaKegiatanEskul.findMany({
      where: { tenant_id: tenantId, jenis_kegiatan_id: jenisKegiatanId },
      select: { siswa_akademik_id: true }
    });
    return rows.map(r => r.siswa_akademik_id);
  }
};
