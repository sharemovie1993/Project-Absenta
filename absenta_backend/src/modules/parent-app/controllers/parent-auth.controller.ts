import { prisma } from '@/utils/prisma';
import { parentDataService } from '../services/parent-data.service';
import { systemConfigService } from '../../system-config/services/system-config.service';
import { gerbangService } from '@/modules/attendance/gerbang/services/gerbang.service';
import { RaporService } from '../../rapor/services/rapor.service';
import { P5Service } from '../../rapor/services/p5.service';
import { SchoolPhaseService } from '../../tenant/services/school-phase.service';
import { cacheService } from '@/utils/cache.service';
import { CACHE_TTL } from '@/constants/cache-keys';
import { getTenantTimezone, getTenantNowParts } from '@/utils/timezone.utils';

export class ParentAppController {
  private async isFeatureEnabled(tenantId: string, action: string): Promise<boolean> {
    if (process.env.PARENT_APP_DISABLED === 'true') {
      console.warn(
        `[ParentApp][FeatureDisabled] Global Parent App disabled | tenant=${tenantId} | action=${action}`
      );
      return false;
    }

    const normalized = action.toUpperCase().replace(/\./g, '_');
    const envKey = `PARENT_APP_DISABLE_${normalized}`;
    const flag = process.env[envKey];
    if (flag === 'true') {
      console.warn(
        `[ParentApp][FeatureDisabled] Action disabled via env flag ${envKey} | tenant=${tenantId} | action=${action}`
      );
      return false;
    }

    try {
      const config = await systemConfigService.getActive(tenantId);
      if (!config) {
        return true;
      }

      const cfg: any = config;

      if (cfg.parent_app_enabled === false) {
        console.warn(
          `[ParentApp][FeatureDisabled] Disabled by SystemConfig.parent_app_enabled=false | tenant=${tenantId} | action=${action}`
        );
        return false;
      }

      const fieldMap: Record<string, string> = {
        'external.parent.view.dashboard': 'parent_app_dashboard_enabled',
        'external.parent.view.attendance_history': 'parent_app_attendance_history_enabled',
        'external.parent.view.notifications': 'parent_app_notifications_enabled',
        'external.parent.view.monthly_recap': 'parent_app_monthly_recap_enabled',
        'external.parent.view.daily_tracking': 'parent_app_daily_tracking_enabled',
        'external.parent.report.absence': 'parent_app_report_absence_enabled',
      };

      const field = fieldMap[action];
      if (!field) {
        return true;
      }

      const value = cfg[field];
      if (value === false) {
        console.warn(
          `[ParentApp][FeatureDisabled] Disabled by SystemConfig.${field}=false | tenant=${tenantId} | action=${action}`
        );
        return false;
      }
    } catch (error) {
      console.error(
        '[ParentApp][FeatureCheckError] Error while resolving feature flags',
        { tenantId, action, error }
      );
    }

    return true;
  }

  private async logActivity(tenantId: string, action: string, entityId: string | null, metadata?: any) {
    try {
      await parentDataService.logParentAppActivity(tenantId, action, entityId, metadata);
    } catch (error) {
      console.error('Failed to log parent app activity:', error);
    }
  }

  // POST /siswa/:id/lapor-absen
  async reportAbsence(request: any, reply: any) {
    try {
      const parent = request.parent;
      if (!(await this.isFeatureEnabled(parent.tenant_id, 'external.parent.report.absence'))) {
        return reply.status(403).send({
          success: false,
          message: 'Parent App feature is disabled for this tenant',
        });
      }
      const { id: siswaId } = request.params;
      let status = '';
      let keterangan: string | undefined = undefined;

      if (typeof request.isMultipart === 'function' && request.isMultipart()) {
        const parts = request.parts();
        for await (const part of parts) {
          if (part.type === 'file') {
            await part.toBuffer?.();
          } else {
            if (part.fieldname === 'status') status = String(part.value || '');
            if (part.fieldname === 'keterangan') keterangan = String(part.value || '');
          }
        }
      } else {
        const body = request.body || {};
        status = body.status;
        keterangan = body.keterangan;
      }

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      if (!['SAKIT', 'IZIN'].includes(status)) {
        return reply.status(400).send({
          success: false,
          message: 'Invalid status. Only SAKIT and IZIN are allowed for parent reporting.',
        });
      }

      const result = await gerbangService.markManualAbsence(
        String(parent.tenant_id),
        String(siswaId),
        String(status),
        String(parent.id),
        'PARENT_APP',
        keterangan,
      );

      // Create Permohonan Izin Siswa record for Wali Kelas Approval Panel
      try {
        const student = await prisma.siswa.findUnique({
          where: { id: siswaId },
          select: { id: true, user_id: true, nama_siswa: true, kelas_id: true },
        });

        let submitterUserId = student?.user_id;
        if (!submitterUserId) {
          const fallbackUser = await prisma.user.findFirst({
            where: { tenant_id: parent.tenant_id },
            select: { id: true },
          });
          submitterUserId = fallbackUser?.id;
        }

        if (submitterUserId) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          await prisma.permohonanIzinSiswa.create({
            data: {
              tenant_id: parent.tenant_id,
              siswa_id: siswaId,
              tipe_izin: status,
              tanggal_mulai: today,
              tanggal_selesai: today,
              alasan: keterangan || (status === 'SAKIT' ? 'Sakit' : 'Izin'),
              status: 'PENDING',
              diajukan_oleh: submitterUserId,
            },
          });

          // Otomatis kirim WhatsApp ke Wali Kelas jika nomor HP terdaftar
          if (student?.kelas_id) {
            try {
              const walasAssignment = await prisma.organizationalAssignment.findFirst({
                where: {
                  tenant_id: parent.tenant_id,
                  kelas_id: student.kelas_id,
                  is_active: true,
                  Position: { code: 'WALIKELAS' },
                },
                include: {
                  User: { include: { Guru: true } },
                  Kelas: true,
                },
              });

              const walasPhone = walasAssignment?.User?.Guru?.no_hp;
              const walasName = walasAssignment?.User?.Guru?.nama_guru || walasAssignment?.User?.full_name || 'Wali Kelas';
              const studentName = student.nama_siswa;
              const className = walasAssignment?.Kelas?.nama_kelas || '';

              if (walasPhone) {
                const { WhatsappService } = await import('@/modules/whatsapp/services/whatsapp.service');
                const waService = new WhatsappService();
                const waConfig = await prisma.whatsappConfig.findFirst({ where: { tenant_id: parent.tenant_id } });
                if (waConfig) {
                  const msg = `🔔 *Pemberitahuan Izin Siswa - Absenta*\n\nYth. Bpk/Ibu ${walasName},\nOrang tua dari siswa *${studentName}* (${className}) telah mengajukan permohonan *${status}* untuk hari ini.\n\n📝 *Keterangan:* ${keterangan || '-'}\n\nSilakan validasi melalui Portal Wali Kelas di Absenta saat senggang. Terima kasih.`;
                  await waService.sendMessage(waConfig, walasPhone, msg);
                }
              }
            } catch (waErr) {
              console.warn('[ParentApp] WhatsApp dispatch to Walas skipped/failed:', waErr);
            }
          }
        }
      } catch (izinErr) {
        console.error('[ParentApp] Failed to create permohonanIzinSiswa:', izinErr);
      }

      await this.logActivity(parent.tenant_id, 'external.parent.report.absence', siswaId, {
        source: 'PARENT_APP',
        parentId: parent.id,
        studentId: siswaId,
        status,
        hasNote: !!keterangan,
      });

      return reply.status(200).send(result);
    } catch (error: any) {
      console.error('PARENT REPORT ABSENCE ERROR:', error);
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /me
  async getDashboard(request: any, reply: any) {
    try {
      const parent = request.parent;
      if (!(await this.isFeatureEnabled(parent.tenant_id, 'external.parent.view.dashboard'))) {
        return reply.status(403).send({
          success: false,
          message: 'Parent App feature is disabled for this tenant',
        });
      }

      console.log('--- PARENT AUTH DEBUG START ---');
      console.log('Using parent from guard:', {
        parentId: parent.id,
        parentName: parent.nama,
        email: parent.email,
      });

      const dashboardData = await parentDataService.getDashboardData(parent.id);

      const children = Array.isArray(parent.OrangTuaSiswa)
        ? parent.OrangTuaSiswa.map((link: any) => link.Siswa?.id).filter(Boolean)
        : [];

      await this.logActivity(parent.tenant_id, 'external.parent.view.dashboard', parent.id, {
        source: 'PARENT_APP',
        parentId: parent.id,
        childrenCount: children.length,
        childrenIds: children,
      });

      return reply.send({
        success: true,
        data: dashboardData,
      });
    } catch (error: any) {
      console.error('PARENT AUTH ERROR:', error);
      console.error('ERROR MESSAGE:', error.message);

      return reply.status(401).send({
        success: false,
        message: error.message || 'Authentication failed',
      });
    }
  }

  // GET /siswa/:id/riwayat-kehadiran
  async getAttendanceHistory(request: any, reply: any) {
    try {
      const parent = request.parent;
      if (
        !(await this.isFeatureEnabled(
          parent.tenant_id,
          'external.parent.view.attendance_history'
        ))
      ) {
        return reply.status(403).send({
          success: false,
          message: 'Parent App feature is disabled for this tenant',
        });
      }

      const { id: siswaId } = request.params;
      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const { page, limit } = request.query;
      const pageNum = Number(page) || 1;
      const limitNum = Number(limit) || 20;
      const history = await parentDataService.getAttendanceHistory(siswaId, pageNum, limitNum);

      await this.logActivity(
        parent.tenant_id,
        'external.parent.view.attendance_history',
        siswaId,
        {
          source: 'PARENT_APP',
          parentId: parent.id,
          studentId: siswaId,
          page: pageNum,
          limit: limitNum,
        }
      );

      return reply.send({
        success: true,
        data: history,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/notifikasi
  async getNotifications(request: any, reply: any) {
    try {
      const parent = request.parent;
      if (!(await this.isFeatureEnabled(parent.tenant_id, 'external.parent.view.notifications'))) {
        return reply.status(403).send({
          success: false,
          message: 'Parent App feature is disabled for this tenant',
        });
      }

      const { id: siswaId } = request.params;
      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const { page, limit } = request.query;
      const pageNum = Number(page) || 1;
      const limitNum = Number(limit) || 20;
      const notifs = await parentDataService.getNotifications(siswaId, pageNum, limitNum);

      await this.logActivity(
        parent.tenant_id,
        'external.parent.view.notifications',
        siswaId,
        {
          source: 'PARENT_APP',
          parentId: parent.id,
          studentId: siswaId,
          page: pageNum,
          limit: limitNum,
        }
      );

      return reply.send({
        success: true,
        data: notifs,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/rekap-bulanan
  async getMonthlyRecap(request: any, reply: any) {
    try {
      const parent = request.parent;
      if (!(await this.isFeatureEnabled(parent.tenant_id, 'external.parent.view.monthly_recap'))) {
        return reply.status(403).send({
          success: false,
          message: 'Parent App feature is disabled for this tenant',
        });
      }

      const { id: siswaId } = request.params;
      const { bulan } = request.query;

      if (!bulan) {
        return reply
          .status(400)
          .send({ success: false, message: 'Parameter bulan (YYYY-MM) is required' });
      }

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const data = await parentDataService.getMonthlyRecap(siswaId, String(bulan));

      await this.logActivity(
        parent.tenant_id,
        'external.parent.view.monthly_recap',
        siswaId,
        {
          source: 'PARENT_APP',
          parentId: parent.id,
          studentId: siswaId,
          month: String(bulan),
        }
      );

      return reply.send({
        success: true,
        data,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/rekap-semester
  async getSemesterRecap(request: any, reply: any) {
    try {
      const parent = request.parent;
      if (!(await this.isFeatureEnabled(parent.tenant_id, 'external.parent.view.monthly_recap'))) {
        return reply.status(403).send({
          success: false,
          message: 'Parent App feature is disabled for this tenant',
        });
      }

      const { id: siswaId } = request.params;
      const { semester_id, bulan } = request.query || {};

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const data = await parentDataService.getSemesterRecap(siswaId, {
        semesterId: semester_id ? String(semester_id) : undefined,
        bulan: bulan ? String(bulan) : undefined,
      });

      await this.logActivity(
        parent.tenant_id,
        'external.parent.view.monthly_recap',
        siswaId,
        {
          source: 'PARENT_APP',
          scope: 'SEMESTER',
          parentId: parent.id,
          studentId: siswaId,
          semesterId: semester_id || null,
        }
      );

      return reply.send({
        success: true,
        data,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/tracking-harian
  async getDailyTracking(request: any, reply: any) {
    try {
      const parent = request.parent;
      if (!(await this.isFeatureEnabled(parent.tenant_id, 'external.parent.view.daily_tracking'))) {
        return reply.status(403).send({
          success: false,
          message: 'Parent App feature is disabled for this tenant',
        });
      }

      const { id: siswaId } = request.params;
      const { tanggal } = request.query;

      if (!tanggal) {
        return reply
          .status(400)
          .send({ success: false, message: 'Parameter tanggal (YYYY-MM-DD) is required' });
      }

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const data = await parentDataService.getDailyTracking(siswaId, String(tanggal));

      await this.logActivity(
        parent.tenant_id,
        'external.parent.view.daily_tracking',
        siswaId,
        {
          source: 'PARENT_APP',
          parentId: parent.id,
          studentId: siswaId,
          date: String(tanggal),
        }
      );

      return reply.send({
        success: true,
        data,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/rapor-periods
  async getRaporPeriods(request: any, reply: any) {
    try {
      const parent = request.parent;
      const { id: siswaId } = request.params;

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const tenantId = parent.tenant_id;
      const [yearsRaw, siswa, siswaAkademikRows, raporRows, publishConfigs] = await Promise.all([
        prisma.tahunPelajaran.findMany({
          where: { tenant_id: tenantId },
          include: {
            Semester: {
              orderBy: { created_at: 'asc' },
            },
          },
          orderBy: { tahun: 'desc' },
        }),
        prisma.siswa.findFirst({
          where: { id: siswaId, tenant_id: tenantId },
          select: { kelas_id: true },
        }),
        prisma.siswaAkademik.findMany({
          where: { siswa_id: siswaId, siswa: { tenant_id: tenantId } },
          select: { tahun_pelajaran_id: true, semester_id: true, kelas_id: true },
        }),
        prisma.raporSiswa.findMany({
          where: { siswa_id: siswaId, tenant_id: tenantId },
          select: { tahun_pelajaran_id: true, semester_id: true, kelas_id: true },
        }),
        prisma.config.findMany({
          where: {
            tenant_id: tenantId,
            key: { startsWith: 'RAPOR_PARENT_PUBLISH_' },
          },
          select: { key: true, value: true },
        }),
      ]);

      const saKelasMap = new Map<string, string>();
      siswaAkademikRows.forEach((sa) => {
        if (sa.kelas_id) {
          saKelasMap.set(`${sa.tahun_pelajaran_id}_${sa.semester_id}`, sa.kelas_id);
        }
      });

      const raporKelasMap = new Map<string, string>();
      raporRows.forEach((r) => {
        if (r.kelas_id) {
          raporKelasMap.set(`${r.tahun_pelajaran_id}_${r.semester_id}`, r.kelas_id);
        }
      });

      const configMap = new Map<string, string>();
      publishConfigs.forEach((c) => {
        configMap.set(c.key, c.value);
      });

      let activeTpId: string | null = null;
      let activeSemId: string | null = null;

      const years = yearsRaw.map((tp) => {
        if (tp.is_active && !activeTpId) {
          activeTpId = tp.id;
        }
        const semesters = (tp.Semester || []).map((sem) => {
          if (tp.is_active && sem.is_active && !activeSemId) {
            activeSemId = sem.id;
          }
          const periodKey = `${tp.id}_${sem.id}`;
          const kelasId = saKelasMap.get(periodKey) || raporKelasMap.get(periodKey) || siswa?.kelas_id || null;
          let publishStatus: 'PUBLISHED' | 'HELD' | 'UNPUBLISHED' = 'UNPUBLISHED';
          let publishedAt: string | null = null;

          if (kelasId) {
            const cfgKey = RaporService.getParentPublishKey(kelasId, tp.id, sem.id);
            const parsed = RaporService.parseParentPublishConfig(configMap.get(cfgKey));
            if (parsed.is_published) {
              publishStatus = parsed.held_student_ids.includes(siswaId) ? 'HELD' : 'PUBLISHED';
              publishedAt = parsed.published_at;
            }
          }

          return {
            id: sem.id,
            nama_semester: sem.nama_semester,
            is_active: sem.is_active,
            kelas_id: kelasId,
            publish_status: publishStatus,
            published_at: publishedAt,
          };
        });

        return {
          id: tp.id,
          tahun: tp.tahun,
          is_active: tp.is_active,
          semesters,
        };
      });

      if (!activeTpId && years.length > 0) {
        activeTpId = years[0].id;
      }
      if (!activeSemId && activeTpId) {
        const targetTp = years.find((y) => y.id === activeTpId);
        activeSemId = targetTp?.semesters.find((s) => s.is_active)?.id || targetTp?.semesters[0]?.id || null;
      }

      return reply.send({
        success: true,
        data: {
          active_tahun_pelajaran_id: activeTpId,
          active_semester_id: activeSemId,
          years,
        },
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/rapor
  async getRapor(request: any, reply: any) {
    try {
      const parent = request.parent;
      const { id: siswaId } = request.params;
      const { tahun_pelajaran_id, semester_id } = request.query;

      if (!tahun_pelajaran_id || !semester_id) {
        return reply.status(400).send({
          success: false,
          message: 'Parameter tahun_pelajaran_id dan semester_id wajib disertakan',
        });
      }

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const gate = await RaporService.resolveStudentParentPublishStatus(parent.tenant_id, {
        siswa_id: String(siswaId),
        tahun_pelajaran_id: String(tahun_pelajaran_id),
        semester_id: String(semester_id),
      });

      if (gate.status === 'UNPUBLISHED') {
        return reply.send({
          success: true,
          data: {
            published: false,
            status: 'UNPUBLISHED',
            message:
              'e-Rapor untuk periode ini belum dipublikasikan oleh Wali Kelas. Nilai akan tampil otomatis setelah proses verifikasi sekolah selesai.',
            published_at: null,
          },
        });
      }

      if (gate.status === 'HELD') {
        return reply.send({
          success: true,
          data: {
            published: false,
            status: 'HELD',
            message:
              gate.hold_reason ||
              'Hasil belajar anak Anda memerlukan konsultasi langsung terlebih dahulu. Mohon hubungi atau temui Wali Kelas.',
            published_at: gate.config.published_at,
          },
        });
      }

      const [result, sekolah, tenantInfo] = await Promise.all([
        RaporService.getRaporDetail(parent.tenant_id, {
          siswa_id: String(siswaId),
          tahun_pelajaran_id: String(tahun_pelajaran_id),
          semester_id: String(semester_id),
        }),
        prisma.sekolah.findFirst({
          where: { tenant_id: parent.tenant_id },
        }),
        prisma.tenant.findUnique({
          where: { id: parent.tenant_id },
          select: {
            id: true,
            name: true,
            subdomain: true,
            custom_domain: true,
            logo_url: true,
          },
        }),
      ]);

      const enrichedAkademik = Array.isArray((result as any)?.nilai_akademik)
        ? (result as any).nilai_akademik.map((m: any) => ({
            ...m,
            has_nilai: Array.isArray(m.nilai_components) && m.nilai_components.length > 0,
          }))
        : [];

      return reply.send({
        success: true,
        data: {
          ...result,
          nilai_akademik: enrichedAkademik,
          published: true,
          status: 'PUBLISHED',
          published_at: gate.config.published_at,
          published_by_name: gate.config.published_by_name,
          allow_pdf_download: gate.config.allow_pdf_download,
          sekolah,
          tenant_info: tenantInfo,
        },
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/p5
  async getP5(request: any, reply: any) {
    try {
      const parent = request.parent;
      const { id: siswaId } = request.params;

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const result = await P5Service.getNilai(parent.tenant_id, {
        siswa_id: siswaId,
      });

      return reply.send({
        success: true,
        data: result,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/school-phase
  async getSchoolPhase(request: any, reply: any) {
    try {
      const parent = request.parent;
      const { id: siswaId } = request.params;

      const linkedEntry = parent.OrangTuaSiswa?.find(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!linkedEntry) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const tenantId = parent.tenant_id;
      const tenantTz = await getTenantTimezone(tenantId);
      const todayDateKey = getTenantNowParts(tenantTz).dateStr;
      const parentCacheKey = `parent:${tenantId}:school-phase:${siswaId}:${todayDateKey}`;

      const payload = await cacheService.getOrSet(
        parentCacheKey,
        async () => {
          let kelasId: string | null = linkedEntry.Siswa?.kelas_id || null;
          if (!kelasId) {
            const siswaRow = await prisma.siswa.findFirst({
              where: { id: String(siswaId), tenant_id: tenantId },
              select: { kelas_id: true },
            });
            kelasId = siswaRow?.kelas_id || null;
          }

          const [phase, activePkl, activeTp, activeSem] = await Promise.all([
            SchoolPhaseService.getActivePhase(tenantId, { kelasId }),
            prisma.siswaPkl.findFirst({
              where: {
                tenant_id: tenantId,
                siswa_id: String(siswaId),
                status: 'AKTIF',
              },
              include: {
                Mitra: { select: { nama: true, alamat: true } },
              },
              orderBy: { tanggal_mulai: 'desc' },
            }),
            prisma.tahunPelajaran.findFirst({
              where: { tenant_id: tenantId, is_active: true },
              select: { id: true, tahun: true },
            }),
            prisma.semester.findFirst({
              where: { tenant_id: tenantId, is_active: true },
              select: { id: true, nama_semester: true },
            }),
          ]);

          let raporGate: Awaited<ReturnType<typeof RaporService.resolveStudentParentPublishStatus>> | null = null;
          if (activeTp && activeSem) {
            raporGate = await RaporService.resolveStudentParentPublishStatus(tenantId, {
              siswa_id: String(siswaId),
              tahun_pelajaran_id: activeTp.id,
              semester_id: activeSem.id,
            }).catch(() => null);
          }

          return {
            ...phase,
            student_pkl: {
              is_active: Boolean(activePkl),
              mitra_nama: activePkl?.Mitra?.nama || null,
              alamat_dudi: activePkl?.Mitra?.alamat || activePkl?.alamat_dudi || null,
            },
            active_rapor_status: {
              tahun_pelajaran: activeTp?.tahun || null,
              semester: activeSem?.nama_semester || null,
              status: raporGate?.status || 'UNPUBLISHED',
              published_at: raporGate?.config?.published_at || null,
              hold_reason: raporGate?.hold_reason || null,
            },
          };
        },
        CACHE_TTL.REAL_TIME
      );

      return reply.send({
        success: true,
        data: payload,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }
}

export const parentAppController = new ParentAppController();
