import { prisma } from '@/utils/prisma';
import { AcademicPlenoStatus, PlenoDecisionType, PlenoTriageZone } from '@prisma/client';
import { RapatService } from '@/modules/academic/rapat/services/rapat.service';
import {
  CreateSessionDTO,
  UpdateSessionDTO,
  TapAttendanceDTO,
  DecideStudentDTO,
  CreateMinuteDTO,
  StudentDossier360,
} from '../types/pleno.types';

const rapatSummarySelect = {
  id: true,
  tenant_id: true,
  tahun_pelajaran_id: true,
  semester_id: true,
  nomor_surat: true,
  judul_rapat: true,
  kategori_rapat: true,
  target_peserta: true,
  tanggal_rapat: true,
  jam_mulai: true,
  jam_selesai: true,
  tempat: true,
  qr_token: true,
  status: true,
};

export class AcademicPlenoService {
  private mapPlenoStatusToRapatStatus(status: AcademicPlenoStatus): 'DIJADWALKAN' | 'BERLANGSUNG' | 'SELESAI' {
    if (status === AcademicPlenoStatus.IN_PROGRESS) return 'BERLANGSUNG';
    if (status === AcademicPlenoStatus.FINALIZED) return 'SELESAI';
    return 'DIJADWALKAN';
  }

  private async syncFromLinkedRapat(tenant_id: string, sessionId: string, rapatId: string): Promise<number> {
    const presentPeserta = await prisma.rapatPeserta.findMany({
      where: {
        rapat_id: rapatId,
        tenant_id,
        is_hadir: true,
        peserta_id: { not: null },
      },
      select: { peserta_id: true, waktu_hadir: true },
    });

    if (presentPeserta.length === 0) return 0;

    const guruIds = Array.from(
      new Set(presentPeserta.map((p) => p.peserta_id).filter((id): id is string => Boolean(id)))
    );
    const gurus = await prisma.guru.findMany({
      where: { id: { in: guruIds }, tenant_id },
      select: { id: true, user_id: true },
    });

    const userIds = Array.from(
      new Set(gurus.map((g) => g.user_id).filter((uid): uid is string => Boolean(uid)))
    );
    if (userIds.length === 0) return 0;

    await prisma.academicPlenoAttendance.createMany({
      data: userIds.map((uid) => ({
        session_id: sessionId,
        user_id: uid,
        role_in_meeting: 'GURU_MAPEL',
        is_present: true,
        attended_at: new Date(),
      })),
      skipDuplicates: true,
    });

    const updated = await prisma.academicPlenoAttendance.updateMany({
      where: {
        session_id: sessionId,
        user_id: { in: userIds },
        is_present: false,
      },
      data: {
        is_present: true,
        attended_at: new Date(),
      },
    });

    return updated.count;
  }

  private async pushPlenoPresentToRapat(tenant_id: string, sessionId: string, rapatId: string) {
    const presentUsers = await prisma.academicPlenoAttendance.findMany({
      where: { session_id: sessionId, is_present: true },
      select: { user_id: true, attended_at: true },
    });
    if (presentUsers.length === 0) return;

    const gurus = await prisma.guru.findMany({
      where: {
        tenant_id,
        user_id: { in: presentUsers.map((p) => p.user_id) },
      },
      select: { id: true, user_id: true },
    });

    const guruIds = gurus.map((g) => g.id);
    if (guruIds.length === 0) return;

    await prisma.rapatPeserta.updateMany({
      where: {
        rapat_id: rapatId,
        tenant_id,
        peserta_id: { in: guruIds },
        is_hadir: false,
      },
      data: {
        is_hadir: true,
        waktu_hadir: new Date(),
        metode_kehadiran: 'MANUAL_PANITIA',
      },
    });
  }

  /**
   * 1. List Sessions
   */
  async listSessions(tenant_id: string, query: {
    tahun_pelajaran_id?: string;
    semester_id?: string;
    status?: AcademicPlenoStatus;
  }) {
    const where: any = { tenant_id };
    if (query.tahun_pelajaran_id) where.tahun_pelajaran_id = query.tahun_pelajaran_id;
    if (query.semester_id) where.semester_id = query.semester_id;
    if (query.status) where.status = query.status;

    const sessions = await prisma.academicPlenoSession.findMany({
      where,
      include: {
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true } },
        RapatMaster: { select: rapatSummarySelect },
        _count: {
          select: {
            attendances: true,
            rombels: true,
            decisions: true,
            minutes: true,
          },
        },
      },
      orderBy: { date: 'desc' },
    });

    return sessions;
  }

  /**
   * 2. Create Session (Batched & Transactional + Auto-Link Master Rapat)
   */
  async createSession(tenant_id: string, data: CreateSessionDTO, createdByUserId?: string) {
    // 0. Resolve or create linked Master Rapat
    let linkedRapatId: string | null = null;
    if (data.rapat_id) {
      const existingRapat = await prisma.rapatMaster.findFirst({
        where: { id: data.rapat_id, tenant_id },
        select: { id: true, PlenoSessions: { select: { id: true }, take: 1 } },
      });
      if (!existingRapat) {
        throw new Error('Data Master Rapat tidak ditemukan');
      }
      if (existingRapat.PlenoSessions.length > 0) {
        throw new Error('Rapat tersebut sudah terhubung ke sesi Sidang Pleno lain');
      }
      linkedRapatId = existingRapat.id;
    } else if (data.auto_create_rapat !== false) {
      const dateStr = String(data.date || new Date().toISOString().split('T')[0]).slice(0, 10);
      const createdRapat = await RapatService.createRapat(
        tenant_id,
        {
          judul_rapat: data.title,
          kategori_rapat: 'PLENO_KENAIKAN_KELULUSAN',
          target_peserta: 'SEMUA_GURU',
          deskripsi: data.description || 'Sidang Pleno Dewan Guru Kenaikan Kelas & Kelulusan',
          tanggal_rapat: dateStr,
          jam_mulai: data.start_time || '08:30',
          jam_selesai: data.end_time,
          tempat: data.location || 'Aula Utama Sekolah',
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
          status: 'DIJADWALKAN',
          autoPopulatePeserta: true,
        },
        createdByUserId
      );
      linkedRapatId = createdRapat.id;
    }

    // 1. Pre-fetch teachers, walikelas mapping, and active classes in parallel
    const [teachers, walikelasAssignments, activeClasses] = await Promise.all([
      prisma.user.findMany({
        where: {
          tenant_id,
          status: 'ACTIVE',
          Role: { name: { in: ['GURU', 'ADMIN', 'SUPERADMIN'] } },
        },
        select: {
          id: true,
          full_name: true,
          Role: { select: { name: true } },
        },
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id,
          is_active: true,
          Position: { code: 'WALIKELAS' },
          kelas_id: { not: null },
        },
        select: {
          kelas_id: true,
          user_id: true,
        },
      }),
      prisma.kelas.findMany({
        where: { tenant_id, is_active: true },
        select: { id: true },
        orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
      }),
    ]);

    const eligibleVoters = teachers.length > 0 ? teachers.length : 10;
    const quorumTarget =
      data.quorum_target && data.quorum_target > 0
        ? data.quorum_target
        : Math.ceil((eligibleVoters * 2) / 3);

    const walikelasMap = new Map<string, string>();
    for (const a of walikelasAssignments) {
      if (a.kelas_id) walikelasMap.set(a.kelas_id, a.user_id);
    }

    // 2. Create session + bulk populate rombels & attendance atomically
    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.academicPlenoSession.create({
        data: {
          tenant_id,
          tahun_pelajaran_id: data.tahun_pelajaran_id,
          semester_id: data.semester_id,
          title: data.title,
          date: new Date(data.date),
          start_time: data.start_time,
          end_time: data.end_time,
          location: data.location,
          description: data.description,
          total_eligible_voters: eligibleVoters,
          quorum_target: quorumTarget,
          leader_user_id: data.leader_user_id,
          secretary_user_id: data.secretary_user_id,
          rapat_id: linkedRapatId,
          status: AcademicPlenoStatus.DRAFT,
        },
      });

      if (activeClasses.length > 0) {
        await tx.academicPlenoRombel.createMany({
          data: activeClasses.map((cls) => ({
            session_id: created.id,
            kelas_id: cls.id,
            wali_kelas_user_id: walikelasMap.get(cls.id) || undefined,
            status: 'PENDING',
          })),
          skipDuplicates: true,
        });
      }

      if (teachers.length > 0) {
        await tx.academicPlenoAttendance.createMany({
          data: teachers.map((t) => {
            let role = 'GURU_MAPEL';
            if (t.id === data.leader_user_id) role = 'PIMPINAN_SIDANG';
            else if (t.id === data.secretary_user_id) role = 'NOTULIS';
            else if (t.Role?.name === 'ADMIN') role = 'ADMIN_SEKOLAH';

            return {
              session_id: created.id,
              user_id: t.id,
              role_in_meeting: role,
              is_present: false,
            };
          }),
          skipDuplicates: true,
        });
      }

      return created;
    });

    // If linked to an existing meeting, pull any existing attendance immediately
    if (linkedRapatId && data.rapat_id) {
      await this.syncFromLinkedRapat(tenant_id, session.id, linkedRapatId).catch(() => {});
    }

    // 3. Automatically compute initial triage across all rombels (batched)
    try {
      await this.calculateTriage(tenant_id, session.id);
    } catch (e: any) {
      console.warn('Auto-triage on session creation warning:', e.message);
    }

    return session;
  }

  /**
   * 3. Get Session Detail (Lightweight Read + Pulls Latest Rapat Presence If Linked)
   */
  async getSessionDetail(tenant_id: string, sessionId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      include: {
        TahunPelajaran: { select: { id: true, tahun: true } },
        Semester: { select: { id: true, nama_semester: true } },
        RapatMaster: { select: rapatSummarySelect },
        _count: {
          select: {
            attendances: true,
            rombels: true,
            decisions: true,
            minutes: true,
          },
        },
      },
    });

    if (!session) {
      throw new Error('Sesi sidang pleno tidak ditemukan');
    }

    if (session.rapat_id) {
      await this.syncFromLinkedRapat(tenant_id, sessionId, session.rapat_id).catch(() => {});
    }

    const [presentCount, leaderUser, secretaryUser, decisionsCount, triageSummary] = await Promise.all([
      prisma.academicPlenoAttendance.count({
        where: { session_id: sessionId, is_present: true },
      }),
      session.leader_user_id
        ? prisma.user.findUnique({
            where: { id: session.leader_user_id },
            select: { id: true, full_name: true, Guru: { select: { nip: true } } },
          })
        : Promise.resolve(null),
      session.secretary_user_id
        ? prisma.user.findUnique({
            where: { id: session.secretary_user_id },
            select: { id: true, full_name: true, Guru: { select: { nip: true } } },
          })
        : Promise.resolve(null),
      prisma.academicPlenoDecision.groupBy({
        by: ['keputusan_akhir'],
        where: { session_id: sessionId },
        _count: true,
      }),
      prisma.academicPlenoDecision.groupBy({
        by: ['triage_zone'],
        where: { session_id: sessionId },
        _count: true,
      }),
    ]);

    const leader = leaderUser
      ? { id: leaderUser.id, nama_lengkap: leaderUser.full_name, nip: leaderUser.Guru?.nip }
      : null;
    const secretary = secretaryUser
      ? { id: secretaryUser.id, nama_lengkap: secretaryUser.full_name, nip: secretaryUser.Guru?.nip }
      : null;

    const isQuorumReached = presentCount >= session.quorum_target;

    return {
      ...session,
      leader,
      secretary,
      present_count: presentCount,
      is_quorum_reached: isQuorumReached,
      decisions_breakdown: decisionsCount,
      triage_breakdown: triageSummary,
    };
  }

  /**
   * 4. Update Session
   */
  async updateSession(tenant_id: string, sessionId: string, data: UpdateSessionDTO) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
    });

    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');
    if (session.status === AcademicPlenoStatus.FINALIZED) {
      throw new Error('Sesi sidang pleno yang sudah difinalisasi tidak dapat diubah.');
    }

    const updated = await prisma.academicPlenoSession.update({
      where: { id: sessionId },
      data: {
        title: data.title,
        date: data.date ? new Date(data.date) : undefined,
        start_time: data.start_time,
        end_time: data.end_time,
        location: data.location,
        description: data.description,
        quorum_target: data.quorum_target,
        leader_user_id: data.leader_user_id,
        secretary_user_id: data.secretary_user_id,
        closing_notes: data.closing_notes,
      },
    });

    return updated;
  }

  /**
   * 4B. Delete Session (Non-Finalized Only, Cascading Cleanup)
   */
  async deleteSession(tenant_id: string, sessionId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true, title: true, status: true, rapat_id: true },
    });

    if (!session) {
      const err: any = new Error('Sesi sidang pleno tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    if (session.status === AcademicPlenoStatus.FINALIZED) {
      const err: any = new Error('Sesi sidang pleno yang sudah difinalisasi (BAP resmi) tidak dapat dihapus.');
      err.statusCode = 400;
      throw err;
    }

    await prisma.academicPlenoSession.delete({
      where: { id: sessionId },
    });

    // Clean up auto-created draft PLENO rapat only if nobody has attended yet
    if (session.rapat_id) {
      try {
        const linkedRapat = await prisma.rapatMaster.findFirst({
          where: { id: session.rapat_id, tenant_id },
          select: { id: true, kategori_rapat: true, status: true },
        });
        if (
          linkedRapat &&
          linkedRapat.kategori_rapat === 'PLENO_KENAIKAN_KELULUSAN' &&
          linkedRapat.status !== 'SELESAI'
        ) {
          const presentAttendees = await prisma.rapatPeserta.count({
            where: { rapat_id: linkedRapat.id, is_hadir: true },
          });
          if (presentAttendees === 0) {
            await prisma.rapatMaster.delete({ where: { id: linkedRapat.id } });
          }
        }
      } catch {
        // Ignore cleanup failure; session is already cleanly deleted
      }
    }

    return { deleted: true, id: sessionId, title: session.title };
  }

  /**
   * 4C. Link Existing Pleno Session to Master Rapat (1-Click QR Integration)
   */
  async linkRapat(
    tenant_id: string,
    sessionId: string,
    payload: { rapat_id?: string; auto_create?: boolean },
    userId?: string
  ) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
    });
    if (!session) {
      const err: any = new Error('Sesi sidang pleno tidak ditemukan');
      err.statusCode = 404;
      throw err;
    }

    if (session.rapat_id) {
      return this.getSessionDetail(tenant_id, sessionId);
    }

    let targetRapatId = '';
    if (payload.rapat_id) {
      const existingRapat = await prisma.rapatMaster.findFirst({
        where: { id: payload.rapat_id, tenant_id },
        select: { id: true, PlenoSessions: { select: { id: true }, take: 1 } },
      });
      if (!existingRapat) throw new Error('Data Master Rapat tidak ditemukan');
      if (existingRapat.PlenoSessions.length > 0) {
        throw new Error('Rapat tersebut sudah terhubung ke sesi Sidang Pleno lain');
      }
      targetRapatId = existingRapat.id;
    } else {
      const dateStr =
        session.date instanceof Date
          ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(session.date)
          : String(session.date).slice(0, 10);
      const createdRapat = await RapatService.createRapat(
        tenant_id,
        {
          nomor_surat: session.nomor_bap || undefined,
          judul_rapat: session.title,
          kategori_rapat: 'PLENO_KENAIKAN_KELULUSAN',
          target_peserta: 'SEMUA_GURU',
          deskripsi: session.description || 'Sidang Pleno Dewan Guru Kenaikan Kelas & Kelulusan',
          tanggal_rapat: dateStr,
          jam_mulai: session.start_time || '08:30',
          jam_selesai: session.end_time || undefined,
          tempat: session.location || 'Aula Utama Sekolah',
          tahun_pelajaran_id: session.tahun_pelajaran_id,
          semester_id: session.semester_id,
          status: this.mapPlenoStatusToRapatStatus(session.status),
          autoPopulatePeserta: true,
        },
        userId
      );
      targetRapatId = createdRapat.id;
    }

    await prisma.academicPlenoSession.update({
      where: { id: sessionId },
      data: { rapat_id: targetRapatId },
    });

    await Promise.all([
      this.syncFromLinkedRapat(tenant_id, sessionId, targetRapatId),
      this.pushPlenoPresentToRapat(tenant_id, sessionId, targetRapatId),
    ]);

    return this.getSessionDetail(tenant_id, sessionId);
  }

  /**
   * 5. Start Session
   */
  async startSession(tenant_id: string, sessionId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true, status: true, rapat_id: true },
    });

    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');
    if (session.status === AcademicPlenoStatus.FINALIZED) {
      throw new Error('Sesi sudah selesai dan difinalisasi.');
    }

    const updated = await prisma.academicPlenoSession.update({
      where: { id: sessionId },
      data: {
        status: AcademicPlenoStatus.IN_PROGRESS,
      },
    });

    if (session.rapat_id) {
      await prisma.rapatMaster
        .updateMany({
          where: { id: session.rapat_id, tenant_id, status: { not: 'SELESAI' } },
          data: { status: 'BERLANGSUNG' },
        })
        .catch(() => {});
    }

    return updated;
  }

  /**
   * 6. Pause Session
   */
  async pauseSession(tenant_id: string, sessionId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true, status: true, rapat_id: true },
    });

    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');
    if (session.status === AcademicPlenoStatus.FINALIZED) {
      throw new Error('Sesi sudah selesai dan difinalisasi.');
    }

    const updated = await prisma.academicPlenoSession.update({
      where: { id: sessionId },
      data: {
        status: AcademicPlenoStatus.PRE_TRIAGE,
      },
    });

    if (session.rapat_id) {
      await prisma.rapatMaster
        .updateMany({
          where: { id: session.rapat_id, tenant_id, status: 'BERLANGSUNG' },
          data: { status: 'DIJADWALKAN' },
        })
        .catch(() => {});
    }

    return updated;
  }

  /**
   * 7. Finalize Session (Generate BAP & Lock)
   */
  async finalizeSession(tenant_id: string, sessionId: string, userId: string, closingNotes?: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: {
        id: true,
        status: true,
        closing_notes: true,
        rapat_id: true,
      },
    });

    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');
    if (session.status === AcademicPlenoStatus.FINALIZED) {
      throw new Error('Sesi sidang pleno ini sudah difinalisasi sebelumnya.');
    }

    // Generate unique official BAP number
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const bapNumber = `BAP-PLENO/${year}/${month}/${randomSuffix}`;

    const finalized = await prisma.academicPlenoSession.update({
      where: { id: sessionId },
      data: {
        status: AcademicPlenoStatus.FINALIZED,
        nomor_bap: bapNumber,
        finalized_at: now,
        finalized_by: userId,
        closing_notes: closingNotes || session.closing_notes,
      },
    });

    if (session.rapat_id) {
      await prisma.rapatMaster
        .updateMany({
          where: { id: session.rapat_id, tenant_id },
          data: {
            status: 'SELESAI',
            nomor_surat: bapNumber,
            notulen_hasil: closingNotes || session.closing_notes || undefined,
          },
        })
        .catch(() => {});
    }

    return finalized;
  }

  /**
   * 8. Attendance Management (Two-Way Sync with Linked Master Rapat)
   */
  async listAttendance(tenant_id: string, sessionId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true, rapat_id: true },
    });
    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    if (session.rapat_id) {
      await this.syncFromLinkedRapat(tenant_id, sessionId, session.rapat_id).catch(() => {});
    }

    const attendances = await prisma.academicPlenoAttendance.findMany({
      where: { session_id: sessionId },
      include: {
        User: {
          select: {
            id: true,
            full_name: true,
            email: true,
            Role: { select: { name: true } },
            Guru: { select: { nip: true } },
          },
        },
      },
      orderBy: [
        { is_present: 'desc' },
        { User: { full_name: 'asc' } },
      ],
    });

    return attendances.map((a: any) => ({
      ...a,
      User: {
        id: a.User.id,
        nama_lengkap: a.User.full_name,
        email: a.User.email,
        nip: a.User.Guru?.nip || null,
        role: a.User.Role?.name || 'GURU',
      },
    }));
  }

  async tapAttendance(tenant_id: string, sessionId: string, data: TapAttendanceDTO, currentUserId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true, rapat_id: true },
    });
    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    const targetUserId = data.user_id || currentUserId;
    const isPresent = data.is_present !== undefined ? data.is_present : true;
    const now = new Date();

    const record = await prisma.academicPlenoAttendance.upsert({
      where: {
        session_id_user_id: {
          session_id: sessionId,
          user_id: targetUserId,
        },
      },
      update: {
        is_present: isPresent,
        attended_at: isPresent ? now : null,
        role_in_meeting: data.role_in_meeting || undefined,
        signature_url: data.signature_url || undefined,
        notes: data.notes || undefined,
      },
      create: {
        session_id: sessionId,
        user_id: targetUserId,
        is_present: isPresent,
        attended_at: isPresent ? now : null,
        role_in_meeting: data.role_in_meeting || 'GURU_MAPEL',
        signature_url: data.signature_url,
        notes: data.notes,
      },
    });

    if (session.rapat_id) {
      try {
        const guru = await prisma.guru.findFirst({
          where: { user_id: targetUserId, tenant_id },
          select: { id: true },
        });
        if (guru) {
          await prisma.rapatPeserta.updateMany({
            where: {
              rapat_id: session.rapat_id,
              tenant_id,
              peserta_id: guru.id,
            },
            data: {
              is_hadir: isPresent,
              waktu_hadir: isPresent ? now : null,
              metode_kehadiran: isPresent ? 'MANUAL_PANITIA' : 'BELUM_HADIR',
            },
          });
        }
      } catch {
        // Non-fatal sync
      }
    }

    return record;
  }

  async bulkInviteAttendance(tenant_id: string, sessionId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true },
    });
    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    const teachers = await prisma.user.findMany({
      where: {
        tenant_id,
        status: 'ACTIVE',
        Role: { name: { in: ['GURU', 'ADMIN', 'SUPERADMIN'] } },
      },
      select: { id: true },
    });

    if (teachers.length === 0) {
      return { total_teachers: 0, added: 0 };
    }

    const result = await prisma.academicPlenoAttendance.createMany({
      data: teachers.map((u) => ({
        session_id: sessionId,
        user_id: u.id,
        role_in_meeting: 'GURU_MAPEL',
        is_present: false,
      })),
      skipDuplicates: true,
    });

    return { total_teachers: teachers.length, added: result.count };
  }

  /**
   * 9. List Rombels (No N+1 fallback)
   */
  async listRombels(tenant_id: string, sessionId: string) {
    const [session, rombels, assignments] = await Promise.all([
      prisma.academicPlenoSession.findFirst({
        where: { id: sessionId, tenant_id },
        select: { id: true },
      }),
      prisma.academicPlenoRombel.findMany({
        where: { session_id: sessionId },
        include: {
          Kelas: {
            select: {
              id: true,
              nama_kelas: true,
              tingkat: true,
            },
          },
        },
        orderBy: [
          { Kelas: { tingkat: 'asc' } },
          { Kelas: { nama_kelas: 'asc' } },
        ],
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id,
          is_active: true,
          Position: { code: 'WALIKELAS' },
          kelas_id: { not: null },
        },
        include: {
          User: {
            select: { id: true, full_name: true, Guru: { select: { nip: true } } },
          },
        },
      }),
    ]);

    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    const walikelasMap = new Map<string, { id: string; nama_lengkap: string; nip?: string | null }>();
    for (const a of assignments) {
      if (a.kelas_id && a.User) {
        walikelasMap.set(a.kelas_id, {
          id: a.User.id,
          nama_lengkap: a.User.full_name,
          nip: a.User.Guru?.nip || null,
        });
      }
    }

    const missingWaliUserIds = Array.from(
      new Set(
        rombels
          .filter((r) => !walikelasMap.has(r.kelas_id) && r.wali_kelas_user_id)
          .map((r) => r.wali_kelas_user_id!)
      )
    );

    const fallbackUserMap = new Map<string, { id: string; nama_lengkap: string; nip?: string | null }>();
    if (missingWaliUserIds.length > 0) {
      const users = await prisma.user.findMany({
        where: { id: { in: missingWaliUserIds } },
        select: { id: true, full_name: true, Guru: { select: { nip: true } } },
      });
      for (const u of users) {
        fallbackUserMap.set(u.id, { id: u.id, nama_lengkap: u.full_name, nip: u.Guru?.nip || null });
      }
    }

    return rombels.map((r: any) => {
      const waliKelas =
        walikelasMap.get(r.kelas_id) ||
        (r.wali_kelas_user_id ? fallbackUserMap.get(r.wali_kelas_user_id) || null : null);
      return {
        ...r,
        wali_kelas: waliKelas,
      };
    });
  }

  /**
   * 10. Smart Auto-Triage Engine (Batched Bulk Query + Period Scoped)
   */
  async calculateTriage(tenant_id: string, sessionId: string, rombelId?: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true, tahun_pelajaran_id: true, semester_id: true },
    });
    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    const rombelFilter: any = { session_id: sessionId };
    if (rombelId) rombelFilter.id = rombelId;

    const rombels = await prisma.academicPlenoRombel.findMany({
      where: rombelFilter,
      include: { Kelas: true },
    });

    if (rombels.length === 0) return [];

    const kelasIds = Array.from(new Set(rombels.map((r) => r.kelas_id)));
    const students = await prisma.siswa.findMany({
      where: {
        tenant_id,
        kelas_id: { in: kelasIds },
        status: 'AKTIF',
      },
      select: {
        id: true,
        kelas_id: true,
      },
    });

    const studentsByKelas = new Map<string, string[]>();
    const allStudentIds: string[] = [];
    for (const s of students) {
      allStudentIds.push(s.id);
      if (s.kelas_id) {
        const arr = studentsByKelas.get(s.kelas_id) || [];
        arr.push(s.id);
        studentsByKelas.set(s.kelas_id, arr);
      }
    }

    const kktp = 75;
    const belowKktpMap = new Map<string, number>();
    const attendanceMap = new Map<string, { total: number; hadir: number; alpa: number }>();
    const poinMap = new Map<string, number>();
    const bkMap = new Map<string, number>();
    const existingDecisionIdMap = new Map<string, string>();

    if (allStudentIds.length > 0) {
      const [nilaiRows, absenGrouped, pelanggaranGrouped, bkGrouped, existingDecisions] = await Promise.all([
        prisma.nilaiSiswa.findMany({
          where: {
            tenant_id,
            siswa_id: { in: allStudentIds },
            tahun_pelajaran_id: session.tahun_pelajaran_id,
            semester_id: session.semester_id,
          },
          select: {
            siswa_id: true,
            nilai_rapor_final: true,
            nilai_akhir_sumatif: true,
            nilai: true,
          },
        }),
        prisma.absenSiswa.groupBy({
          by: ['siswa_id', 'status'],
          where: {
            tenant_id,
            siswa_id: { in: allStudentIds },
            SesiAbsensi: {
              tahun_pelajaran_id: session.tahun_pelajaran_id,
              semester_id: session.semester_id,
            },
          },
          _count: { _all: true },
        }),
        prisma.pelanggaranSiswa.groupBy({
          by: ['siswa_id'],
          where: {
            tenant_id,
            siswa_id: { in: allStudentIds },
            OR: [
              { tahun_pelajaran_id: session.tahun_pelajaran_id },
              {
                tahun_pelajaran_id: null,
                SiswaAkademik: { tahun_pelajaran_id: session.tahun_pelajaran_id },
              },
            ],
          },
          _sum: { poin: true },
        }),
        prisma.konselingSiswa.groupBy({
          by: ['siswa_id'],
          where: {
            tenant_id,
            siswa_id: { in: allStudentIds },
            status: 'PROSES',
            deleted_at: null,
          },
          _count: { _all: true },
        }),
        prisma.academicPlenoDecision.findMany({
          where: {
            session_id: sessionId,
            siswa_id: { in: allStudentIds },
          },
          select: { id: true, siswa_id: true },
        }),
      ]);

      for (const n of nilaiRows) {
        const finalScore = n.nilai_rapor_final ?? n.nilai_akhir_sumatif ?? n.nilai ?? 0;
        if (finalScore < kktp) {
          belowKktpMap.set(n.siswa_id, (belowKktpMap.get(n.siswa_id) || 0) + 1);
        }
      }

      for (const row of absenGrouped) {
        if (!row.siswa_id) continue;
        const cnt = Number(row._count?._all || 0);
        const curr = attendanceMap.get(row.siswa_id) || { total: 0, hadir: 0, alpa: 0 };
        curr.total += cnt;
        const st = String(row.status || '').toUpperCase();
        if (st === 'HADIR' || st === 'TERLAMBAT') curr.hadir += cnt;
        else if (st === 'ALPA' || st === 'A' || st === 'ALPHA') curr.alpa += cnt;
        attendanceMap.set(row.siswa_id, curr);
      }

      for (const p of pelanggaranGrouped) {
        poinMap.set(p.siswa_id, Number(p._sum?.poin || 0));
      }

      for (const b of bkGrouped) {
        bkMap.set(b.siswa_id, Number(b._count?._all || 0));
      }

      for (const d of existingDecisions) {
        existingDecisionIdMap.set(d.siswa_id, d.id);
      }
    }

    const toCreate: Array<{
      session_id: string;
      rombel_id: string;
      siswa_id: string;
      triage_zone: PlenoTriageZone;
      triage_reasons: string;
      rekomendasi_awal: PlenoDecisionType;
      keputusan_akhir: PlenoDecisionType;
      alasan_keputusan: string;
    }> = [];

    const toUpdate: Array<{
      id: string;
      data: {
        rombel_id: string;
        triage_zone: PlenoTriageZone;
        triage_reasons: string;
        rekomendasi_awal: PlenoDecisionType;
      };
    }> = [];

    const rombelUpdates: Array<{
      id: string;
      total_students: number;
      green_count: number;
      yellow_count: number;
      red_count: number;
    }> = [];

    for (const r of rombels) {
      const classStudentIds = studentsByKelas.get(r.kelas_id) || [];
      let greenCount = 0;
      let yellowCount = 0;
      let redCount = 0;

      for (const siswaId of classStudentIds) {
        const reasons: string[] = [];
        let zone: PlenoTriageZone = PlenoTriageZone.GREEN;
        let recommendation: PlenoDecisionType = PlenoDecisionType.NAIK;

        const belowKktpCount = belowKktpMap.get(siswaId) || 0;
        if (belowKktpCount >= 3) {
          reasons.push(`${belowKktpCount} mata pelajaran di bawah KKTP (${kktp})`);
        } else if (belowKktpCount > 0) {
          reasons.push(`${belowKktpCount} mata pelajaran belum tuntas KKTP`);
        }

        const att = attendanceMap.get(siswaId) || { total: 0, hadir: 0, alpa: 0 };
        const alpaPercent = att.total > 0 ? (att.alpa / att.total) * 100 : 0;
        const presencePercent = att.total > 0 ? (att.hadir / att.total) * 100 : 100;

        const isHanging = alpaPercent >= 40 || att.alpa >= 25;
        if (isHanging) {
          reasons.push(`⚠️ Indikasi Status Menggantung (Alpa ${att.alpa} hari / ${alpaPercent.toFixed(1)}% - Verifikasi Mutasi/DO)`);
        } else if (alpaPercent > 15 || att.alpa >= 10) {
          reasons.push(`Alpa tinggi: ${att.alpa} hari (${alpaPercent.toFixed(1)}%)`);
        } else if (presencePercent < 80) {
          reasons.push(`Kehadiran di bawah 80% (${presencePercent.toFixed(1)}%)`);
        }

        const totalPoin = poinMap.get(siswaId) || 0;
        if (totalPoin >= 50) {
          reasons.push(`Akumulasi poin pelanggaran berat: ${totalPoin} poin`);
        } else if (totalPoin >= 20) {
          reasons.push(`Akumulasi poin pelanggaran sedang: ${totalPoin} poin`);
        }

        const bkCases = bkMap.get(siswaId) || 0;
        if (bkCases > 0) {
          reasons.push(`${bkCases} kasus konseling BK masih aktif`);
        }

        if (alpaPercent > 15 || totalPoin >= 50 || belowKktpCount >= 3) {
          zone = PlenoTriageZone.RED;
          recommendation = PlenoDecisionType.TINGGAL_KELAS;
          redCount++;
        } else if (belowKktpCount > 0 || totalPoin >= 20 || presencePercent < 85 || bkCases > 0) {
          zone = PlenoTriageZone.YELLOW;
          recommendation = PlenoDecisionType.NAIK_BERSYARAT;
          yellowCount++;
        } else {
          zone = PlenoTriageZone.GREEN;
          recommendation = PlenoDecisionType.NAIK;
          greenCount++;
        }

        const triageReasonsText = reasons.join('; ');
        const existingId = existingDecisionIdMap.get(siswaId);
        if (existingId) {
          toUpdate.push({
            id: existingId,
            data: {
              rombel_id: r.id,
              triage_zone: zone,
              triage_reasons: triageReasonsText,
              rekomendasi_awal: recommendation,
            },
          });
        } else {
          toCreate.push({
            session_id: sessionId,
            rombel_id: r.id,
            siswa_id: siswaId,
            triage_zone: zone,
            triage_reasons: triageReasonsText,
            rekomendasi_awal: recommendation,
            keputusan_akhir: recommendation,
            alasan_keputusan: reasons.length > 0 ? triageReasonsText : 'Memenuhi seluruh kriteria ketuntasan',
          });
        }
      }

      rombelUpdates.push({
        id: r.id,
        total_students: classStudentIds.length,
        green_count: greenCount,
        yellow_count: yellowCount,
        red_count: redCount,
      });
    }

    if (toCreate.length > 0) {
      await prisma.academicPlenoDecision.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
    }

    const CHUNK_SIZE = 100;
    for (let i = 0; i < toUpdate.length; i += CHUNK_SIZE) {
      const chunk = toUpdate.slice(i, i + CHUNK_SIZE);
      await prisma.$transaction(
        chunk.map((item) =>
          prisma.academicPlenoDecision.update({
            where: { id: item.id },
            data: item.data,
          })
        )
      );
    }

    const triageResults = await prisma.$transaction(
      rombelUpdates.map((ru) =>
        prisma.academicPlenoRombel.update({
          where: { id: ru.id },
          data: {
            total_students: ru.total_students,
            green_count: ru.green_count,
            yellow_count: ru.yellow_count,
            red_count: ru.red_count,
            status: 'TRIAGED',
          },
        })
      )
    );

    return triageResults;
  }

  /**
   * 11. Get Rombel Candidates
   */
  async getRombelCandidates(tenant_id: string, sessionId: string, rombelId: string) {
    const rombel = await prisma.academicPlenoRombel.findFirst({
      where: { id: rombelId, session_id: sessionId },
      include: {
        Kelas: true,
        Session: { select: { tenant_id: true } },
      },
    });
    if (!rombel) throw new Error('Rombel pleno tidak ditemukan');

    let decisions = await prisma.academicPlenoDecision.findMany({
      where: {
        session_id: sessionId,
        rombel_id: rombelId,
      },
      include: {
        Siswa: {
          select: {
            id: true,
            nis: true,
            nama_siswa: true,
            jenis_kelamin: true,
            foto: true,
          },
        },
      },
      orderBy: [
        { triage_zone: 'desc' }, // RED, YELLOW, GREEN
        { Siswa: { nama_siswa: 'asc' } },
      ],
    });

    // Auto-calculate only if rombel is still PENDING (avoids write side-effect on 0-student classes)
    if (decisions.length === 0 && rombel.status === 'PENDING') {
      const tid = rombel.Session?.tenant_id || tenant_id;
      await this.calculateTriage(tid, sessionId, rombelId);
      decisions = await prisma.academicPlenoDecision.findMany({
        where: {
          session_id: sessionId,
          rombel_id: rombelId,
        },
        include: {
          Siswa: {
            select: {
              id: true,
              nis: true,
              nama_siswa: true,
              jenis_kelamin: true,
              foto: true,
            },
          },
        },
        orderBy: [
          { triage_zone: 'desc' },
          { Siswa: { nama_siswa: 'asc' } },
        ],
      });
    }

    return {
      rombel,
      candidates: decisions.map((d: any) => ({
        ...d,
        is_hanging_status:
          (d.triage_reasons || '').includes('Indikasi Status Menggantung') ||
          (d.triage_reasons || '').includes('Verifikasi Mutasi/DO'),
        Siswa: {
          ...d.Siswa,
          nama_lengkap: d.Siswa.nama_siswa,
        },
      })),
    };
  }

  /**
   * 12. Batch Approve Green (Aklamasi Zona Hijau)
   */
  async batchApproveGreen(_tenant_id: string, sessionId: string, rombelId: string, userId: string) {
    const rombel = await prisma.academicPlenoRombel.findFirst({
      where: { id: rombelId, session_id: sessionId },
    });
    if (!rombel) throw new Error('Rombel pleno tidak ditemukan');

    const result = await prisma.academicPlenoDecision.updateMany({
      where: {
        session_id: sessionId,
        rombel_id: rombelId,
        triage_zone: PlenoTriageZone.GREEN,
      },
      data: {
        keputusan_akhir: PlenoDecisionType.NAIK,
        alasan_keputusan: 'Aklamasi Sidang Pleno: Memenuhi kriteria ketuntasan KKTP dan kehadiran prima',
        decided_by_user_id: userId,
        decided_at: new Date(),
        voted_by_consensus: true,
      },
    });

    await prisma.academicPlenoRombel.update({
      where: { id: rombelId },
      data: {
        reviewed_at: new Date(),
        status: 'REVIEWED',
      },
    });

    return {
      success: true,
      approved_count: result.count,
    };
  }

  /**
   * 13. Student Dossier 360° (Parallel 9-Query Execution)
   */
  async getStudentDossier(tenant_id: string, sessionId: string, siswaId: string): Promise<StudentDossier360> {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: { id: true, tahun_pelajaran_id: true, semester_id: true },
    });
    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    const [
      siswa,
      decision,
      nilaiList,
      ekskulList,
      absenGrouped,
      violations,
      prestasiList,
      bkKonseling,
      homeVisits,
    ] = await Promise.all([
      prisma.siswa.findFirst({
        where: { id: siswaId, tenant_id },
        include: { Kelas: true },
      }),
      prisma.academicPlenoDecision.findFirst({
        where: { session_id: sessionId, siswa_id: siswaId },
      }),
      prisma.nilaiSiswa.findMany({
        where: {
          tenant_id,
          siswa_id: siswaId,
          tahun_pelajaran_id: session.tahun_pelajaran_id,
          semester_id: session.semester_id,
        },
        include: { Mapel: true },
      }),
      prisma.nilaiEskul.findMany({
        where: {
          tenant_id,
          siswa_id: siswaId,
          tahun_pelajaran_id: session.tahun_pelajaran_id,
          semester_id: session.semester_id,
        },
        include: { JenisKegiatanMaster: true },
      }),
      prisma.absenSiswa.groupBy({
        by: ['status', 'is_terlambat'],
        where: {
          tenant_id,
          siswa_id: siswaId,
          SesiAbsensi: {
            tahun_pelajaran_id: session.tahun_pelajaran_id,
            semester_id: session.semester_id,
          },
        },
        _count: { _all: true },
      }),
      prisma.pelanggaranSiswa.findMany({
        where: {
          tenant_id,
          siswa_id: siswaId,
          OR: [
            { tahun_pelajaran_id: session.tahun_pelajaran_id },
            {
              tahun_pelajaran_id: null,
              SiswaAkademik: { tahun_pelajaran_id: session.tahun_pelajaran_id },
            },
          ],
        },
        orderBy: { tanggal: 'desc' },
      }),
      prisma.prestasiSiswa.findMany({
        where: { tenant_id, siswa_id: siswaId },
        orderBy: { tanggal: 'desc' },
      }),
      prisma.konselingSiswa.findMany({
        where: { tenant_id, siswa_id: siswaId, deleted_at: null },
        orderBy: { tanggal: 'desc' },
      }),
      prisma.homeVisit.findMany({
        where: { tenant_id, siswa_id: siswaId },
        orderBy: { tanggal: 'desc' },
      }),
    ]);

    if (!siswa) throw new Error('Data siswa tidak ditemukan');

    const kktp = 75;
    let totalScore = 0;
    let tuntas = 0;
    let belumTuntas = 0;

    const formattedMapel = nilaiList.map((n: any) => {
      const score = n.nilai_rapor_final ?? n.nilai_akhir_sumatif ?? n.nilai ?? 0;
      totalScore += score;
      const isPass = score >= kktp;
      if (isPass) tuntas++;
      else belumTuntas++;

      return {
        mapel_id: n.mapel_id,
        nama_mapel: n.Mapel?.nama_mapel || 'Mata Pelajaran',
        kkm: kktp,
        nilai_akhir: score,
        is_tuntas: isPass,
        deskripsi: n.capaian_kompetensi,
      };
    });

    const rataRata = nilaiList.length > 0 ? totalScore / nilaiList.length : 0;

    const formattedEkskul = ekskulList.map((e: any) => ({
      nama_kegiatan: e.JenisKegiatanMaster?.nama_kegiatan || 'Ekstrakurikuler',
      predikat: e.predikat || 'B',
      keterangan: e.keterangan,
    }));

    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    let terlambat = 0;
    let totalHari = 0;

    for (const row of absenGrouped) {
      const cnt = Number(row._count?._all || 0);
      totalHari += cnt;
      const st = String(row.status || '').toUpperCase();
      if (st === 'HADIR' || st === 'TERLAMBAT') hadir += cnt;
      else if (st === 'SAKIT' || st === 'S') sakit += cnt;
      else if (st === 'IZIN' || st === 'I' || st === 'DISPEN') izin += cnt;
      else if (st === 'ALPA' || st === 'A' || st === 'ALPHA') alpa += cnt;
      if (row.is_terlambat) terlambat += cnt;
    }

    const persentaseKehadiran = totalHari > 0 ? (hadir / totalHari) * 100 : 100;

    const totalPoin = violations.reduce((acc: number, v: any) => acc + (v.poin || 0), 0);
    const formattedViolations = violations.map((v: any) => ({
      tanggal: v.tanggal,
      kategori: v.jenis_pelanggaran,
      deskripsi: v.keterangan || '-',
      poin: v.poin,
      sanksi: v.status,
    }));

    const formattedPrestasi = prestasiList.map((p: any) => ({
      tanggal: p.tanggal,
      nama_prestasi: p.nama_prestasi,
      tingkat: p.tingkat,
      peringkat: p.peringkat,
    }));

    const formattedBk = bkKonseling.map((b: any) => ({
      tanggal: b.tanggal,
      judul: b.masalah ? b.masalah.substring(0, 50) + (b.masalah.length > 50 ? '...' : '') : '-',
      status: b.status,
      tindakan_lanjut: b.solusi,
    }));

    const formattedHomeVisits = homeVisits.map((h: any) => ({
      tanggal: h.tanggal,
      tujuan: h.tujuan,
      hasil: h.hasil,
    }));

    return {
      siswa: {
        id: siswa.id,
        nis: siswa.nis,
        nisn: siswa.nisn,
        nama_lengkap: siswa.nama_siswa,
        jenis_kelamin: siswa.jenis_kelamin,
        kelas_nama: siswa.Kelas?.nama_kelas,
        foto: siswa.foto,
      },
      triage: {
        zone: decision?.triage_zone || PlenoTriageZone.GREEN,
        reasons: decision?.triage_reasons ? decision.triage_reasons.split('; ') : [],
        rekomendasi_awal: decision?.rekomendasi_awal || PlenoDecisionType.NAIK,
      },
      decision: decision
        ? {
            id: decision.id,
            keputusan_akhir: decision.keputusan_akhir,
            target_kelas_id: decision.target_kelas_id,
            alasan_keputusan: decision.alasan_keputusan,
            catatan_pendampingan: decision.catatan_pendampingan,
            is_disputed: decision.is_disputed,
            voted_by_consensus: decision.voted_by_consensus,
            voting_yes: decision.voting_yes,
            voting_no: decision.voting_no,
            decided_at: decision.decided_at,
            decided_by: decision.decided_by_user_id,
          }
        : null,
      akademik: {
        kktp_threshold: kktp,
        total_mapel: nilaiList.length,
        mapel_tuntas: tuntas,
        mapel_belum_tuntas: belumTuntas,
        rata_rata_nilai: Math.round(rataRata * 10) / 10,
        mata_pelajaran: formattedMapel,
        ekskul: formattedEkskul,
      },
      kehadiran: {
        total_hari_efektif: totalHari,
        persentase_kehadiran: Math.round(persentaseKehadiran * 10) / 10,
        hadir,
        sakit,
        izin,
        alpa,
        terlambat,
      },
      kesiswaan: {
        total_poin_pelanggaran: totalPoin,
        pelanggaran: formattedViolations,
        prestasi: formattedPrestasi,
      },
      bk: {
        total_kasus: bkKonseling.length,
        kasus: formattedBk,
        home_visit: formattedHomeVisits,
      },
    };
  }

  /**
   * 14. Decide Single Student (Transactional)
   */
  async decideStudent(
    tenant_id: string,
    sessionId: string,
    siswaId: string,
    data: DecideStudentDTO,
    userId: string
  ) {
    const [session, siswa, existing] = await Promise.all([
      prisma.academicPlenoSession.findFirst({
        where: { id: sessionId, tenant_id },
        select: { id: true, status: true },
      }),
      prisma.siswa.findFirst({
        where: { id: siswaId, tenant_id },
        select: { id: true, kelas_id: true },
      }),
      prisma.academicPlenoDecision.findFirst({
        where: { session_id: sessionId, siswa_id: siswaId },
      }),
    ]);

    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');
    if (session.status === AcademicPlenoStatus.FINALIZED) {
      throw new Error('Sesi sudah difinalisasi. Putusan terkunci.');
    }
    if (!siswa) throw new Error('Siswa tidak ditemukan');

    const mutasiData: any = {};
    if (data.mutasi_sekolah_tujuan !== undefined) mutasiData.mutasi_sekolah_tujuan = data.mutasi_sekolah_tujuan;
    if (data.mutasi_no_surat !== undefined) mutasiData.mutasi_no_surat = data.mutasi_no_surat;
    if (data.mutasi_tanggal !== undefined) {
      mutasiData.mutasi_tanggal = data.mutasi_tanggal ? new Date(data.mutasi_tanggal) : null;
    }

    return prisma.$transaction(async (tx) => {
      let record: any;
      let targetRombelId = '';

      if (existing) {
        targetRombelId = existing.rombel_id;
        record = await tx.academicPlenoDecision.update({
          where: { id: existing.id },
          data: {
            keputusan_akhir: data.keputusan_akhir,
            target_kelas_id: data.target_kelas_id,
            alasan_keputusan: data.alasan_keputusan,
            catatan_pendampingan: data.catatan_pendampingan,
            ...mutasiData,
            is_disputed: data.is_disputed !== undefined ? data.is_disputed : false,
            voted_by_consensus: data.voted_by_consensus !== undefined ? data.voted_by_consensus : true,
            voting_yes: data.voting_yes,
            voting_no: data.voting_no,
            decided_by_user_id: userId,
            decided_at: new Date(),
          },
        });
      } else {
        const rombel = await tx.academicPlenoRombel.findFirst({
          where: { session_id: sessionId, kelas_id: siswa.kelas_id || '' },
          select: { id: true },
        });
        targetRombelId = rombel?.id || '';

        record = await tx.academicPlenoDecision.create({
          data: {
            session_id: sessionId,
            rombel_id: rombel?.id || '',
            siswa_id: siswaId,
            triage_zone: PlenoTriageZone.YELLOW,
            rekomendasi_awal: data.keputusan_akhir,
            keputusan_akhir: data.keputusan_akhir,
            target_kelas_id: data.target_kelas_id,
            alasan_keputusan: data.alasan_keputusan,
            catatan_pendampingan: data.catatan_pendampingan,
            ...mutasiData,
            is_disputed: data.is_disputed || false,
            voted_by_consensus: data.voted_by_consensus !== undefined ? data.voted_by_consensus : true,
            voting_yes: data.voting_yes,
            voting_no: data.voting_no,
            decided_by_user_id: userId,
            decided_at: new Date(),
          },
        });
      }

      if (targetRombelId) {
        const counts = await tx.academicPlenoDecision.groupBy({
          by: ['keputusan_akhir'],
          where: { session_id: sessionId, rombel_id: targetRombelId },
          _count: true,
        });

        let green = 0, yellow = 0, red = 0, mutasi = 0;
        for (const c of counts) {
          if (c.keputusan_akhir === 'NAIK') green += c._count;
          else if (c.keputusan_akhir === 'NAIK_BERSYARAT') yellow += c._count;
          else if (c.keputusan_akhir === 'TINGGAL_KELAS') red += c._count;
          else if (['MUTASI', 'KELUAR', 'MENINGGAL'].includes(c.keputusan_akhir as string)) mutasi += c._count;
        }

        await tx.academicPlenoRombel.update({
          where: { id: targetRombelId },
          data: {
            green_count: green,
            yellow_count: yellow,
            red_count: red,
            mutasi_count: mutasi,
          },
        });
      }

      return record;
    });
  }

  /**
   * 15. Minutes of Meeting (Notulensi)
   */
  async listMinutes(tenant_id: string, sessionId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
    });
    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    return prisma.academicPlenoMinute.findMany({
      where: { session_id: sessionId },
      orderBy: { created_at: 'asc' },
    });
  }

  async createMinute(tenant_id: string, sessionId: string, data: CreateMinuteDTO, userId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
    });
    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');

    const author = await prisma.user.findUnique({
      where: { id: userId },
      select: { full_name: true },
    });

    const minute = await prisma.academicPlenoMinute.create({
      data: {
        session_id: sessionId,
        rombel_id: data.rombel_id,
        author_id: userId,
        speaker_name: data.speaker_name || author?.full_name || 'Notulis',
        speaker_role: data.speaker_role || 'Peserta Sidang',
        topic: data.topic,
        content: data.content,
        action_item: data.action_item,
      },
    });

    return minute;
  }

  /**
   * 16. Sync Finalized Decisions to Transition / Database Class Placement (Batched & Transactional)
   */
  async syncToTransition(tenant_id: string, sessionId: string, targetTahunPelajaranId: string) {
    const session = await prisma.academicPlenoSession.findFirst({
      where: { id: sessionId, tenant_id },
      select: {
        id: true,
        status: true,
        decisions: {
          select: {
            siswa_id: true,
            keputusan_akhir: true,
            target_kelas_id: true,
            mutasi_tanggal: true,
            alasan_keputusan: true,
          },
        },
      },
    });

    if (!session) throw new Error('Sesi sidang pleno tidak ditemukan');
    if (session.status !== AcademicPlenoStatus.FINALIZED) {
      throw new Error('Hanya sesi yang sudah difinalisasi yang dapat disinkronkan ke transisi kelas.');
    }

    let promotedCount = 0;
    let retainedCount = 0;
    let conditionalCount = 0;
    let mutatedCount = 0;

    const classMoves = new Map<string, string[]>();
    const mutasiUpdates: Array<{
      siswa_id: string;
      status: string;
      tanggal_keluar: Date;
      alasan_keluar: string;
    }> = [];

    for (const d of session.decisions) {
      if (d.keputusan_akhir === PlenoDecisionType.NAIK || d.keputusan_akhir === PlenoDecisionType.NAIK_BERSYARAT) {
        if (d.target_kelas_id) {
          const ids = classMoves.get(d.target_kelas_id) || [];
          ids.push(d.siswa_id);
          classMoves.set(d.target_kelas_id, ids);
        }
        if (d.keputusan_akhir === PlenoDecisionType.NAIK) promotedCount++;
        else conditionalCount++;
      } else if (d.keputusan_akhir === PlenoDecisionType.TINGGAL_KELAS) {
        retainedCount++;
      } else if (
        d.keputusan_akhir === PlenoDecisionType.MUTASI ||
        (d.keputusan_akhir as string) === 'KELUAR' ||
        (d.keputusan_akhir as string) === 'MENINGGAL'
      ) {
        const newStatus = (d.keputusan_akhir as string) === 'KELUAR' ? 'KELUAR' : 'PINDAH';
        mutasiUpdates.push({
          siswa_id: d.siswa_id,
          status: newStatus,
          tanggal_keluar: (d as any).mutasi_tanggal || new Date(),
          alasan_keluar: d.alasan_keputusan || 'Putusan Sidang Pleno Kenaikan Kelas',
        });
        mutatedCount++;
      }
    }

    await prisma.$transaction(
      async (tx) => {
        for (const [targetKelasId, studentIds] of classMoves.entries()) {
          await tx.siswa.updateMany({
            where: { id: { in: studentIds }, tenant_id },
            data: {
              kelas_id: targetKelasId,
              tahun_pelajaran_id: targetTahunPelajaranId,
            },
          });
        }

        for (const m of mutasiUpdates) {
          await tx.siswa.updateMany({
            where: { id: m.siswa_id, tenant_id },
            data: {
              status: m.status,
              tanggal_keluar: m.tanggal_keluar,
              alasan_keluar: m.alasan_keluar,
              kelas_id: null,
            },
          });
        }
      },
      { timeout: 30000 }
    );

    return {
      success: true,
      promoted_count: promotedCount,
      conditional_count: conditionalCount,
      retained_count: retainedCount,
      mutated_count: mutatedCount,
    };
  }

  /**
   * 17. Export BAP Data (Parallel)
   */
  async getBapData(tenant_id: string, sessionId: string) {
    const [session, tenant, attendances, rombels, minutes] = await Promise.all([
      this.getSessionDetail(tenant_id, sessionId),
      prisma.tenant.findUnique({
        where: { id: tenant_id },
        select: {
          name: true,
          logo_url: true,
          subdomain: true,
        },
      }),
      this.listAttendance(tenant_id, sessionId),
      this.listRombels(tenant_id, sessionId),
      this.listMinutes(tenant_id, sessionId),
    ]);

    return {
      school: tenant,
      session,
      attendances,
      rombels,
      minutes,
    };
  }
}

export const academicPlenoService = new AcademicPlenoService();
