import { prisma } from '../../../utils/prisma';

export class P5Service {
  // === PROJEK MASTER ===
  static async createProjek(
    tenantId: string,
    data: {
      judul: string;
      deskripsi?: string | null;
      tahun_pelajaran_id: string;
      semester_id: string;
      is_active?: boolean;
      target_tingkat_json?: string[] | null;
      tanggal_mulai?: string | null;
      tanggal_selesai?: string | null;
    }
  ) {
    return prisma.p5Projek.create({
      data: {
        tenant_id: tenantId,
        judul: data.judul,
        deskripsi: data.deskripsi,
        tahun_pelajaran_id: data.tahun_pelajaran_id,
        semester_id: data.semester_id,
        is_active: data.is_active ?? true,
        target_tingkat_json: (data.target_tingkat_json ?? []) as any,
        tanggal_mulai: data.tanggal_mulai ? new Date(`${data.tanggal_mulai}T00:00:00.000Z`) : null,
        tanggal_selesai: data.tanggal_selesai ? new Date(`${data.tanggal_selesai}T00:00:00.000Z`) : null,
      },
    });
  }

  static async updateProjek(
    tenantId: string,
    id: string,
    data: {
      judul?: string;
      deskripsi?: string | null;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      is_active?: boolean;
      target_tingkat_json?: string[] | null;
      tanggal_mulai?: string | null;
      tanggal_selesai?: string | null;
    }
  ) {
    const updatePayload: any = { ...data };
    if (data.tanggal_mulai !== undefined) {
      updatePayload.tanggal_mulai = data.tanggal_mulai ? new Date(`${data.tanggal_mulai}T00:00:00.000Z`) : null;
    }
    if (data.tanggal_selesai !== undefined) {
      updatePayload.tanggal_selesai = data.tanggal_selesai ? new Date(`${data.tanggal_selesai}T00:00:00.000Z`) : null;
    }
    return prisma.p5Projek.updateMany({
      where: { id, tenant_id: tenantId },
      data: updatePayload,
    });
  }

  static async getProjek(
    tenantId: string,
    filter: { tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    return prisma.p5Projek.findMany({
      where: {
        tenant_id: tenantId,
        ...(filter.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
        ...(filter.semester_id ? { semester_id: filter.semester_id } : {}),
      },
      include: {
        TahunPelajaran: true,
        Semester: true,
        Fasilitator: {
          include: {
            Guru: { select: { id: true, nama_guru: true, nip: true } },
            Kelas: { include: { Kelas: { select: { id: true, nama_kelas: true, tingkat: true } } } },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });
  }

  static async deleteProjek(tenantId: string, id: string) {
    return prisma.p5Projek.deleteMany({
      where: { id, tenant_id: tenantId },
    });
  }

  // === FASILITATOR P5 TIM ===
  static async getMyProjects(
    tenantId: string,
    guruId: string,
    filter?: { tahun_pelajaran_id?: string; semester_id?: string }
  ) {
    const fasilitatorAssignments = await prisma.p5Fasilitator.findMany({
      where: {
        tenant_id: tenantId,
        guru_id: guruId,
        Projek: {
          ...(filter?.tahun_pelajaran_id ? { tahun_pelajaran_id: filter.tahun_pelajaran_id } : {}),
          ...(filter?.semester_id ? { semester_id: filter.semester_id } : {}),
        },
      },
      include: {
        Projek: {
          include: {
            TahunPelajaran: true,
            Semester: true,
          },
        },
        Kelas: {
          include: {
            Kelas: {
              select: {
                id: true,
                nama_kelas: true,
                tingkat: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    return fasilitatorAssignments.map((f) => ({
      fasilitator_id: f.id,
      guru_id: f.guru_id,
      projek: f.Projek,
      covered_classes: f.Kelas.map((k) => k.Kelas),
      covered_class_ids: f.Kelas.map((k) => k.kelas_id),
    }));
  }

  static async getFasilitator(tenantId: string, projekId: string) {
    return prisma.p5Fasilitator.findMany({
      where: {
        tenant_id: tenantId,
        projek_id: projekId,
      },
      include: {
        Guru: {
          select: {
            id: true,
            nama_guru: true,
            nip: true,
          },
        },
        Kelas: {
          include: {
            Kelas: {
              select: {
                id: true,
                nama_kelas: true,
                tingkat: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: 'asc' },
    });
  }

  static async upsertFasilitator(
    tenantId: string,
    projekId: string,
    data: {
      guru_id: string;
      kelas_ids: string[];
    }
  ) {
    return prisma.$transaction(async (tx) => {
      // 1. Upsert P5Fasilitator
      const fasilitator = await tx.p5Fasilitator.upsert({
        where: {
          projek_id_guru_id: {
            projek_id: projekId,
            guru_id: data.guru_id,
          },
        },
        update: {},
        create: {
          tenant_id: tenantId,
          projek_id: projekId,
          guru_id: data.guru_id,
        },
      });

      // 2. Delete existing class coverage
      await tx.p5FasilitatorKelas.deleteMany({
        where: { fasilitator_id: fasilitator.id },
      });

      // 3. Insert new class coverage
      if (data.kelas_ids && data.kelas_ids.length > 0) {
        await tx.p5FasilitatorKelas.createMany({
          data: data.kelas_ids.map((kId) => ({
            fasilitator_id: fasilitator.id,
            kelas_id: kId,
          })),
        });
      }

      // Return full updated record
      return tx.p5Fasilitator.findUnique({
        where: { id: fasilitator.id },
        include: {
          Guru: true,
          Kelas: { include: { Kelas: true } },
        },
      });
    });
  }

  static async removeFasilitator(tenantId: string, projekId: string, guruId: string) {
    return prisma.p5Fasilitator.deleteMany({
      where: {
        tenant_id: tenantId,
        projek_id: projekId,
        guru_id: guruId,
      },
    });
  }

  // === NILAI P5 ===
  static async upsertNilai(
    tenantId: string,
    data: {
      projek_id: string;
      siswa_id: string;
      siswa_akademik_id?: string | null;
      dimensi: string;
      sub_elemen: string;
      kualifikasi: string;
      catatan_proses?: string | null;
    }
  ) {
    let saId = data.siswa_akademik_id || null;
    if (!saId) {
      const projek = await prisma.p5Projek.findFirst({
        where: { id: data.projek_id, tenant_id: tenantId },
        select: { tahun_pelajaran_id: true, semester_id: true },
      });
      if (projek) {
        let sa = await prisma.siswaAkademik.findFirst({
          where: {
            siswa_id: data.siswa_id,
            tahun_pelajaran_id: projek.tahun_pelajaran_id,
            semester_id: projek.semester_id,
          },
          select: { id: true },
        });
        if (!sa) {
          const siswa = await prisma.siswa.findFirst({
            where: { id: data.siswa_id, tenant_id: tenantId },
            select: { id: true, kelas_id: true },
          });
          if (siswa?.kelas_id) {
            sa = await prisma.siswaAkademik.upsert({
              where: {
                siswa_id_tahun_pelajaran_id_semester_id: {
                  siswa_id: siswa.id,
                  tahun_pelajaran_id: projek.tahun_pelajaran_id,
                  semester_id: projek.semester_id,
                },
              },
              create: {
                siswa_id: siswa.id,
                kelas_id: siswa.kelas_id,
                tahun_pelajaran_id: projek.tahun_pelajaran_id,
                semester_id: projek.semester_id,
                status: 'AKTIF',
              },
              update: {},
              select: { id: true },
            });
          }
        }
        saId = sa?.id || null;
      }
    }

    return prisma.p5NilaiSiswa.upsert({
      where: {
        siswa_id_projek_id_dimensi_sub_elemen: {
          siswa_id: data.siswa_id,
          projek_id: data.projek_id,
          dimensi: data.dimensi,
          sub_elemen: data.sub_elemen,
        },
      },
      update: {
        kualifikasi: data.kualifikasi,
        catatan_proses: data.catatan_proses || null,
        ...(saId ? { siswa_akademik_id: saId } : {}),
      },
      create: {
        tenant_id: tenantId,
        projek_id: data.projek_id,
        siswa_id: data.siswa_id,
        siswa_akademik_id: saId,
        dimensi: data.dimensi,
        sub_elemen: data.sub_elemen,
        kualifikasi: data.kualifikasi,
        catatan_proses: data.catatan_proses || null,
      },
    });
  }

  static async upsertBulkNilai(
    tenantId: string,
    data: {
      projek_id: string;
      dimensi: string;
      sub_elemen: string;
      scores: Array<{
        siswa_id: string;
        siswa_akademik_id?: string | null;
        kualifikasi: string;
        catatan_proses?: string | null;
      }>;
    }
  ) {
    const projek = await prisma.p5Projek.findFirst({
      where: { id: data.projek_id, tenant_id: tenantId },
      select: { tahun_pelajaran_id: true, semester_id: true },
    });

    const saMap = new Map<string, string>();
    if (projek) {
      const uniqueSiswaIds = [...new Set(data.scores.map((s) => s.siswa_id))];
      const existingSas = await prisma.siswaAkademik.findMany({
        where: {
          siswa_id: { in: uniqueSiswaIds },
          tahun_pelajaran_id: projek.tahun_pelajaran_id,
          semester_id: projek.semester_id,
        },
        select: { id: true, siswa_id: true },
      });
      existingSas.forEach((sa) => saMap.set(sa.siswa_id, sa.id));

      const missingSiswaIds = uniqueSiswaIds.filter((id) => !saMap.has(id));
      if (missingSiswaIds.length > 0) {
        const students = await prisma.siswa.findMany({
          where: { id: { in: missingSiswaIds }, tenant_id: tenantId, kelas_id: { not: null } },
          select: { id: true, kelas_id: true },
        });
        for (const s of students) {
          if (s.kelas_id) {
            const createdSa = await prisma.siswaAkademik.upsert({
              where: {
                siswa_id_tahun_pelajaran_id_semester_id: {
                  siswa_id: s.id,
                  tahun_pelajaran_id: projek.tahun_pelajaran_id,
                  semester_id: projek.semester_id,
                },
              },
              create: {
                siswa_id: s.id,
                kelas_id: s.kelas_id,
                tahun_pelajaran_id: projek.tahun_pelajaran_id,
                semester_id: projek.semester_id,
                status: 'AKTIF',
              },
              update: {},
              select: { id: true },
            });
            saMap.set(s.id, createdSa.id);
          }
        }
      }
    }

    const operations = data.scores.map((s) => {
      const saId = s.siswa_akademik_id || saMap.get(s.siswa_id) || null;
      return prisma.p5NilaiSiswa.upsert({
        where: {
          siswa_id_projek_id_dimensi_sub_elemen: {
            siswa_id: s.siswa_id,
            projek_id: data.projek_id,
            dimensi: data.dimensi,
            sub_elemen: data.sub_elemen,
          },
        },
        update: {
          kualifikasi: s.kualifikasi,
          catatan_proses: s.catatan_proses || null,
          ...(saId ? { siswa_akademik_id: saId } : {}),
        },
        create: {
          tenant_id: tenantId,
          projek_id: data.projek_id,
          siswa_id: s.siswa_id,
          siswa_akademik_id: saId,
          dimensi: data.dimensi,
          sub_elemen: data.sub_elemen,
          kualifikasi: s.kualifikasi,
          catatan_proses: s.catatan_proses || null,
        },
      });
    });

    return prisma.$transaction(operations);
  }

  static async upsertMatrixNilai(
    tenantId: string,
    data: {
      projek_id: string;
      grades: Array<{
        siswa_id: string;
        siswa_akademik_id?: string | null;
        dimensi: string;
        sub_elemen: string;
        kualifikasi: string;
        catatan_proses?: string | null;
      }>;
    }
  ) {
    const projek = await prisma.p5Projek.findFirst({
      where: { id: data.projek_id, tenant_id: tenantId },
      select: { tahun_pelajaran_id: true, semester_id: true },
    });

    const saMap = new Map<string, string>();
    if (projek) {
      const uniqueSiswaIds = [...new Set(data.grades.map((g) => g.siswa_id))];
      const existingSas = await prisma.siswaAkademik.findMany({
        where: {
          siswa_id: { in: uniqueSiswaIds },
          tahun_pelajaran_id: projek.tahun_pelajaran_id,
          semester_id: projek.semester_id,
        },
        select: { id: true, siswa_id: true },
      });
      existingSas.forEach((sa) => saMap.set(sa.siswa_id, sa.id));

      const missingSiswaIds = uniqueSiswaIds.filter((id) => !saMap.has(id));
      if (missingSiswaIds.length > 0) {
        const students = await prisma.siswa.findMany({
          where: { id: { in: missingSiswaIds }, tenant_id: tenantId, kelas_id: { not: null } },
          select: { id: true, kelas_id: true },
        });
        for (const s of students) {
          if (s.kelas_id) {
            const createdSa = await prisma.siswaAkademik.upsert({
              where: {
                siswa_id_tahun_pelajaran_id_semester_id: {
                  siswa_id: s.id,
                  tahun_pelajaran_id: projek.tahun_pelajaran_id,
                  semester_id: projek.semester_id,
                },
              },
              create: {
                siswa_id: s.id,
                kelas_id: s.kelas_id,
                tahun_pelajaran_id: projek.tahun_pelajaran_id,
                semester_id: projek.semester_id,
                status: 'AKTIF',
              },
              update: {},
              select: { id: true },
            });
            saMap.set(s.id, createdSa.id);
          }
        }
      }
    }

    const operations = data.grades.map((g) => {
      const saId = g.siswa_akademik_id || saMap.get(g.siswa_id) || null;
      return prisma.p5NilaiSiswa.upsert({
        where: {
          siswa_id_projek_id_dimensi_sub_elemen: {
            siswa_id: g.siswa_id,
            projek_id: data.projek_id,
            dimensi: g.dimensi,
            sub_elemen: g.sub_elemen,
          },
        },
        update: {
          kualifikasi: g.kualifikasi,
          catatan_proses: g.catatan_proses || null,
          ...(saId ? { siswa_akademik_id: saId } : {}),
        },
        create: {
          tenant_id: tenantId,
          projek_id: data.projek_id,
          siswa_id: g.siswa_id,
          siswa_akademik_id: saId,
          dimensi: g.dimensi,
          sub_elemen: g.sub_elemen,
          kualifikasi: g.kualifikasi,
          catatan_proses: g.catatan_proses || null,
        },
      });
    });

    return prisma.$transaction(operations);
  }

  static async getNilai(
    tenantId: string,
    filter: {
      projek_id?: string;
      siswa_id?: string;
      dimensi?: string;
    }
  ) {
    const EXIT_STATUSES = ['PINDAH', 'KELUAR', 'DO', 'DROPOUT', 'MENGUNDURKAN_DIRI', 'NONAKTIF'];
    return prisma.p5NilaiSiswa.findMany({
      where: {
        tenant_id: tenantId,
        Siswa: { status: { notIn: EXIT_STATUSES } },
        OR: [
          { siswa_akademik_id: null },
          { SiswaAkademik: { status: { not: 'PINDAH' } } },
        ],
        ...(filter.projek_id ? { projek_id: filter.projek_id } : {}),
        ...(filter.siswa_id ? { siswa_id: filter.siswa_id } : {}),
        ...(filter.dimensi ? { dimensi: filter.dimensi } : {}),
      },
      include: {
        Siswa: {
          select: {
            nama_siswa: true,
            nis: true,
            Kelas: { select: { nama_kelas: true } },
          },
        },
        SiswaAkademik: {
          select: {
            id: true,
            kelas_id: true,
            kelas: { select: { nama_kelas: true, tingkat: true } },
          },
        },
        Projek: true,
      },
      orderBy: [
        { Siswa: { nama_siswa: 'asc' } },
        { dimensi: 'asc' },
      ],
    });
  }

  // === PORTAL SISWA P5 (END-TO-END DASHBOARD & JURNAL PROSES) ===
  static async getStudentP5Dashboard(tenantId: string, user: any) {
    const [activeTp, activeSem] = await Promise.all([
      prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, tahun: true } }),
      prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, nama_semester: true } }),
    ]);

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
      return {
        siswa: null,
        periode: { tahun_pelajaran_id: activeTp?.id || null, semester_id: activeSem?.id || null },
        projects: [],
      };
    }

    const sa = activeTp?.id
      ? await prisma.siswaAkademik.findFirst({
          where: { siswa_id: siswa.id, tahun_pelajaran_id: activeTp.id },
          select: { kelas_id: true, kelas: { select: { id: true, nama_kelas: true, tingkat: true } } },
        })
      : null;

    const effectiveKelasId = sa?.kelas_id || siswa.kelas_id || null;
    const effectiveKelas = sa?.kelas || siswa.Kelas || null;
    const studentTingkat = effectiveKelas?.tingkat != null ? String(effectiveKelas.tingkat) : '';

    // Ambil seluruh projek aktif pada periode aktif (atau terbaru jika belum ada periode aktif)
    const allProjects = await prisma.p5Projek.findMany({
      where: {
        tenant_id: tenantId,
        is_active: true,
        ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
        ...(activeSem?.id ? { semester_id: activeSem.id } : {}),
      },
      include: {
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true } },
        Fasilitator: {
          include: {
            Guru: { select: { id: true, nama_guru: true } },
            Kelas: { select: { kelas_id: true } },
          },
        },
        Nilai: {
          where: { siswa_id: siswa.id },
          orderBy: { dimensi: 'asc' },
        },
        Jurnal: {
          where: { siswa_id: siswa.id },
          orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
        },
      },
      orderBy: { created_at: 'desc' },
    });

    // Filter selektif: projek cocok jika target_tingkat_json kosong/mencakup tingkat siswa ATAU kelas siswa ter-plot ke fasilitator projek
    const eligibleProjects = allProjects.filter((p) => {
      const assignedToMyClass = effectiveKelasId
        ? p.Fasilitator.some((f) => f.Kelas.some((k) => k.kelas_id === effectiveKelasId))
        : false;
      const targetList = Array.isArray(p.target_tingkat_json)
        ? (p.target_tingkat_json as any[]).map((x) => String(x).trim()).filter(Boolean)
        : [];
      if (targetList.length > 0) {
        return (studentTingkat && targetList.includes(studentTingkat)) || assignedToMyClass;
      }
      // Jika tidak ada target_tingkat_json, tapi ada ploting kelas fasilitator, cek apakah ada ploting kelas sama sekali
      const hasAnyClassMapping = p.Fasilitator.some((f) => f.Kelas.length > 0);
      if (hasAnyClassMapping && effectiveKelasId) {
        return assignedToMyClass;
      }
      return true;
    });

    const formatYmd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

    return {
      siswa: {
        id: siswa.id,
        nis: siswa.nis,
        nama_siswa: siswa.nama_siswa,
        kelas_id: effectiveKelasId,
        nama_kelas: effectiveKelas?.nama_kelas || '-',
        tingkat: effectiveKelas?.tingkat ?? null,
      },
      periode: {
        tahun_pelajaran_id: activeTp?.id || null,
        tahun_ajaran: activeTp?.tahun || null,
        semester_id: activeSem?.id || null,
        nama_semester: activeSem?.nama_semester || null,
      },
      projects: eligibleProjects.map((p) => {
        const myFacilitators = p.Fasilitator
          .filter((f) => !effectiveKelasId || f.Kelas.length === 0 || f.Kelas.some((k) => k.kelas_id === effectiveKelasId))
          .map((f) => ({ id: f.Guru.id, nama_guru: f.Guru.nama_guru }));

        const completedPhases = Array.from(new Set(p.Jurnal.map((j) => j.tahap)));
        return {
          id: p.id,
          judul: p.judul,
          deskripsi: p.deskripsi,
          is_active: p.is_active,
          target_tingkat_json: p.target_tingkat_json || [],
          tanggal_mulai: formatYmd(p.tanggal_mulai),
          tanggal_selesai: formatYmd(p.tanggal_selesai),
          tahun_ajaran: p.TahunPelajaran?.tahun || null,
          nama_semester: p.Semester?.nama_semester || null,
          fasilitator: myFacilitators,
          completed_phases: completedPhases,
          jurnal: p.Jurnal.map((j) => ({
            ...j,
            tanggal: j.tanggal.toISOString().slice(0, 10),
          })),
          nilai: p.Nilai.map((n) => ({
            id: n.id,
            dimensi: n.dimensi,
            sub_elemen: n.sub_elemen,
            kualifikasi: n.kualifikasi,
            catatan_proses: n.catatan_proses,
          })),
        };
      }),
    };
  }

  static async createStudentJurnal(
    tenantId: string,
    user: any,
    payload: {
      projek_id: string;
      tanggal?: string;
      tahap: string;
      judul_aktivitas: string;
      deskripsi: string;
      refleksi_siswa?: string | null;
      foto_bukti_url?: string | null;
    }
  ) {
    const siswa = await prisma.siswa.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [
          ...(user?.siswa_id ? [{ id: user.siswa_id }] : []),
          ...(user?.id ? [{ user_id: user.id }] : []),
        ],
      },
      select: { id: true, kelas_id: true },
    });
    if (!siswa) {
      throw new Error('Data siswa tidak ditemukan.');
    }

    const projek = await prisma.p5Projek.findFirst({
      where: { id: payload.projek_id, tenant_id: tenantId, is_active: true },
      select: { id: true, tahun_pelajaran_id: true },
    });
    if (!projek) {
      throw new Error('Projek P5 tidak ditemukan atau sedang nonaktif.');
    }

    const sa = await prisma.siswaAkademik.findFirst({
      where: { siswa_id: siswa.id, tahun_pelajaran_id: projek.tahun_pelajaran_id },
      select: { kelas_id: true },
    });

    const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const defaultYmd = nowWib.toISOString().slice(0, 10);
    const tanggalDate = new Date(`${payload.tanggal || defaultYmd}T00:00:00.000Z`);

    const created = await prisma.p5JurnalSiswa.create({
      data: {
        tenant_id: tenantId,
        projek_id: projek.id,
        siswa_id: siswa.id,
        kelas_id: sa?.kelas_id || siswa.kelas_id || null,
        tanggal: tanggalDate,
        tahap: payload.tahap,
        judul_aktivitas: payload.judul_aktivitas.trim(),
        deskripsi: payload.deskripsi.trim(),
        refleksi_siswa: payload.refleksi_siswa?.trim() || null,
        foto_bukti_url: payload.foto_bukti_url || null,
        status_review: 'PENDING',
      },
    });

    return {
      ...created,
      tanggal: created.tanggal.toISOString().slice(0, 10),
    };
  }

  static async deleteStudentJurnal(tenantId: string, user: any, jurnalId: string) {
    const siswa = await prisma.siswa.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [
          ...(user?.siswa_id ? [{ id: user.siswa_id }] : []),
          ...(user?.id ? [{ user_id: user.id }] : []),
        ],
      },
      select: { id: true },
    });
    if (!siswa) {
      throw new Error('Data siswa tidak ditemukan.');
    }
    const existing = await prisma.p5JurnalSiswa.findFirst({
      where: { id: jurnalId, tenant_id: tenantId, siswa_id: siswa.id },
      select: { id: true, status_review: true },
    });
    if (!existing) {
      throw new Error('Jurnal P5 tidak ditemukan.');
    }
    if (existing.status_review === 'APPROVED') {
      throw new Error('Jurnal yang sudah disetujui fasilitator tidak dapat dihapus.');
    }
    await prisma.p5JurnalSiswa.delete({ where: { id: existing.id } });
    return { deleted: true };
  }

  // === REVIEW JURNAL P5 (FASILITATOR / WALI KELAS / KURIKULUM) ===
  static async getJurnalForReview(
    tenantId: string,
    user: any,
    filter: {
      tahun_pelajaran_id?: string;
      semester_id?: string;
      projek_id?: string;
      kelas_id?: string;
      tahap?: string;
      status_review?: string;
      search?: string;
    }
  ) {
    // Role Scoping: Admin / Kepsek / Kurikulum / Kesiswaan bebas pantau lintas kelas;
    // Guru biasa / Fasilitator / Wali Kelas hanya melihat jurnal dari projek/kelas binaannya.
    const role = String(user?.role || '').toUpperCase();
    const globalRoles = new Set([
      'SUPER_ADMIN',
      'SUPERADMIN',
      'ADMIN',
      'ADMIN_SEKOLAH',
      'KEPALA_SEKOLAH',
      'WAKA_KURIKULUM',
      'WAKA_KESISWAAN',
      'OPERATOR',
    ]);

    let scopeOrConditions: any[] | null = null;
    if (!globalRoles.has(role)) {
      const userId = user?.id;
      const [assignments, guru] = await Promise.all([
        userId
          ? prisma.organizationalAssignment.findMany({
              where: { tenant_id: tenantId, user_id: userId, is_active: true },
              select: { kelas_id: true, Position: { select: { code: true } } },
            })
          : Promise.resolve([]),
        prisma.guru.findFirst({
          where: {
            tenant_id: tenantId,
            OR: [
              ...(user?.guru_id ? [{ id: user.guru_id }] : []),
              ...(userId ? [{ user_id: userId }] : []),
            ],
          },
          select: { id: true },
        }),
      ]);

      const globalPositionCodes = new Set([
        'KEPALA_SEKOLAH',
        'WAKA_KURIKULUM',
        'WAKA_KESISWAAN',
        'KOORDINATOR_P5',
      ]);
      const hasGlobalPosition = assignments.some((a) =>
        globalPositionCodes.has(String(a.Position?.code || '').toUpperCase())
      );

      if (!hasGlobalPosition) {
        const walasKelasIds = assignments
          .map((a) => a.kelas_id)
          .filter((id): id is string => Boolean(id));

        const fasilitatorRows = guru
          ? await prisma.p5Fasilitator.findMany({
              where: { tenant_id: tenantId, guru_id: guru.id },
              include: { Kelas: { select: { kelas_id: true } } },
            })
          : [];

        scopeOrConditions = [];
        if (walasKelasIds.length > 0) {
          scopeOrConditions.push({ kelas_id: { in: walasKelasIds } });
        }
        for (const f of fasilitatorRows) {
          const coveredKelasIds = f.Kelas.map((k) => k.kelas_id);
          if (coveredKelasIds.length > 0) {
            scopeOrConditions.push({ projek_id: f.projek_id, kelas_id: { in: coveredKelasIds } });
          } else {
            scopeOrConditions.push({ projek_id: f.projek_id });
          }
        }

        if (scopeOrConditions.length === 0) {
          return {
            kpi: { total: 0, pending: 0, approved: 0, revision: 0, unique_students: 0 },
            items: [],
          };
        }
      }
    }

    const projekFilter: any = {};
    if (filter.tahun_pelajaran_id) projekFilter.tahun_pelajaran_id = filter.tahun_pelajaran_id;
    if (filter.semester_id) projekFilter.semester_id = filter.semester_id;

    const rows = await prisma.p5JurnalSiswa.findMany({
      where: {
        tenant_id: tenantId,
        ...(filter.projek_id ? { projek_id: filter.projek_id } : {}),
        ...(filter.kelas_id ? { kelas_id: filter.kelas_id } : {}),
        ...(filter.tahap ? { tahap: filter.tahap } : {}),
        ...(filter.status_review ? { status_review: filter.status_review } : {}),
        ...(Object.keys(projekFilter).length > 0 ? { Projek: projekFilter } : {}),
        ...(scopeOrConditions ? { OR: scopeOrConditions } : {}),
      },
      include: {
        Siswa: { select: { id: true, nis: true, nama_siswa: true } },
        Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
        Projek: { select: { id: true, judul: true, tahun_pelajaran_id: true, semester_id: true } },
      },
      orderBy: [{ created_at: 'desc' }],
      take: 200,
    });

    const filtered =
      filter.search && filter.search.trim()
        ? rows.filter((r) => {
            const q = filter.search!.trim().toLowerCase();
            return (
              r.Siswa?.nama_siswa?.toLowerCase().includes(q) ||
              r.Siswa?.nis?.toLowerCase().includes(q) ||
              r.judul_aktivitas.toLowerCase().includes(q) ||
              r.Kelas?.nama_kelas?.toLowerCase().includes(q)
            );
          })
        : rows;

    const kpi = {
      total: filtered.length,
      pending: filtered.filter((r) => r.status_review === 'PENDING').length,
      approved: filtered.filter((r) => r.status_review === 'APPROVED').length,
      revision: filtered.filter((r) => r.status_review === 'REVISION').length,
      unique_students: new Set(filtered.map((r) => r.siswa_id)).size,
    };

    return {
      kpi,
      items: filtered.map((r) => ({
        ...r,
        tanggal: r.tanggal.toISOString().slice(0, 10),
      })),
    };
  }

  static async reviewJurnal(
    tenantId: string,
    reviewerUserId: string,
    jurnalId: string,
    payload: { status_review: 'PENDING' | 'APPROVED' | 'REVISION'; catatan_fasilitator?: string | null }
  ) {
    const existing = await prisma.p5JurnalSiswa.findFirst({
      where: { id: jurnalId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!existing) {
      throw new Error('Jurnal P5 tidak ditemukan.');
    }

    const updated = await prisma.p5JurnalSiswa.update({
      where: { id: existing.id },
      data: {
        status_review: payload.status_review,
        catatan_fasilitator: payload.catatan_fasilitator?.trim() || null,
        reviewed_by_id: reviewerUserId,
        reviewed_at: new Date(),
      },
    });

    return {
      ...updated,
      tanggal: updated.tanggal.toISOString().slice(0, 10),
    };
  }
}
