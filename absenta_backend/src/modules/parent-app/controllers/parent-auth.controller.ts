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
import {
  resolveAnalyticsWindow,
  computeAttendanceRate,
  calculateDelta,
  round1,
  type AttendanceStatusCounts,
} from '../../dashboard/services/holistic/holistic-analytics.engine';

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

  // GET /siswa/:id/poin-catatan
  async getPoinCatatan(request: any, reply: any) {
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
      const cacheKey = `parent:${tenantId}:poin-catatan:${siswaId}`;

      const payload = await cacheService.getOrSet(
        cacheKey,
        async () => {
          const targetSiswaId = String(siswaId);
          const [
            prestasiList,
            pelanggaranList,
            jenisPelanggaranList,
            pemanggilanList,
            homeVisitList,
            kasusBkList,
            prestasiAgg,
            pelanggaranAgg,
            pelanggaranAktifCount,
          ] = await Promise.all([
            prisma.prestasiSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: targetSiswaId },
              include: {
                Jenis: { select: { kategori: true, nama_prestasi: true } },
                Kelas: { select: { nama_kelas: true } },
              },
              orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
              take: 100,
            }),
            prisma.pelanggaranSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: targetSiswaId },
              include: {
                Kelas: { select: { nama_kelas: true } },
                TahunPelajaran: { select: { tahun: true } },
                Semester: { select: { nama_semester: true } },
              },
              orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
              take: 100,
            }),
            prisma.jenisPelanggaran.findMany({
              where: { tenant_id: tenantId },
              select: { nama_pelanggaran: true, kategori: true },
            }),
            prisma.pemanggilanOrangTua.findMany({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                deleted_at: null,
                OR: [{ ortu_notified: true }, { visibility: 'PUBLIC' }],
              },
              orderBy: [{ tanggal_pemanggilan: 'desc' }, { created_at: 'desc' }],
              take: 30,
            }),
            prisma.homeVisit.findMany({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                deleted_at: null,
                OR: [{ ortu_notified: true }, { visibility: 'PUBLIC' }],
              },
              orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
              take: 30,
            }),
            prisma.kasusBK.findMany({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                deleted_at: null,
                visibility: 'PUBLIC',
              },
              orderBy: [{ tanggal_kasus: 'desc' }, { created_at: 'desc' }],
              take: 30,
            }),
            prisma.prestasiSiswa.aggregate({
              where: { tenant_id: tenantId, siswa_id: targetSiswaId },
              _sum: { poin: true },
              _count: { _all: true },
            }),
            prisma.pelanggaranSiswa.aggregate({
              where: { tenant_id: tenantId, siswa_id: targetSiswaId },
              _sum: { poin: true },
              _count: { _all: true },
            }),
            prisma.pelanggaranSiswa.count({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                status: { not: 'SELESAI' },
              },
            }),
          ]);

          const jenisPelanggaranMap = new Map<string, string>();
          for (const jp of jenisPelanggaranList) {
            const key = String(jp.nama_pelanggaran || '').trim().toLowerCase();
            if (key && jp.kategori) {
              jenisPelanggaranMap.set(key, jp.kategori);
            }
          }

          const toDateStr = (d: Date | string | null | undefined): string => {
            if (!d) return '';
            const dt = new Date(d);
            return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
          };

          const items: any[] = [
            ...prestasiList.map((p) => {
              const poinVal = Math.abs(Number(p.poin || 0));
              return {
                id: `prestasi-${p.id}`,
                source_id: p.id,
                type: 'PRESTASI' as const,
                subtype: null,
                tanggal: toDateStr(p.tanggal),
                judul: p.nama_prestasi || p.Jenis?.nama_prestasi || 'Prestasi Siswa',
                kategori: p.Jenis?.kategori || 'Prestasi',
                keterangan: p.keterangan || null,
                poin: poinVal,
                poin_abs: poinVal,
                status: 'TERCATAT',
                meta: {
                  kelas: p.Kelas?.nama_kelas || null,
                },
                created_at: p.created_at.toISOString(),
              };
            }),
            ...pelanggaranList.map((v) => {
              const poinVal = Math.abs(Number(v.poin || 0));
              const lookupKey = String(v.jenis_pelanggaran || '').trim().toLowerCase();
              return {
                id: `pelanggaran-${v.id}`,
                source_id: v.id,
                type: 'PELANGGARAN' as const,
                subtype: null,
                tanggal: toDateStr(v.tanggal),
                judul: v.jenis_pelanggaran || 'Pelanggaran Tata Tertib',
                kategori: jenisPelanggaranMap.get(lookupKey) || 'Kedisiplinan',
                keterangan: v.keterangan || null,
                poin: -poinVal,
                poin_abs: poinVal,
                status: v.status || 'BARU',
                meta: {
                  kelas: v.Kelas?.nama_kelas || null,
                  tahun_pelajaran: v.TahunPelajaran?.tahun || null,
                  semester: v.Semester?.nama_semester || null,
                },
                created_at: v.created_at.toISOString(),
              };
            }),
            ...pemanggilanList.map((pm) => ({
              id: `pemanggilan-${pm.id}`,
              source_id: pm.id,
              type: 'CATATAN_BK' as const,
              subtype: 'PEMANGGILAN_ORTU' as const,
              tanggal: toDateStr(pm.tanggal_pemanggilan),
              judul: 'Pemanggilan Orang Tua / Wali',
              kategori: 'Bimbingan Konseling',
              keterangan: pm.alasan || null,
              poin: 0,
              poin_abs: 0,
              status: pm.status || 'DIKIRIM',
              meta: {
                tanggal_pertemuan: pm.tanggal_pertemuan ? toDateStr(pm.tanggal_pertemuan) : null,
                waktu_pertemuan: pm.waktu_pertemuan || null,
                tempat_pertemuan: pm.tempat_pertemuan || null,
                keterangan_pertemuan: pm.keterangan_pertemuan || null,
              },
              created_at: pm.created_at.toISOString(),
            })),
            ...homeVisitList.map((hv) => ({
              id: `homevisit-${hv.id}`,
              source_id: hv.id,
              type: 'CATATAN_BK' as const,
              subtype: 'HOME_VISIT' as const,
              tanggal: toDateStr(hv.tanggal),
              judul: 'Kunjungan Rumah (Home Visit)',
              kategori: 'Bimbingan Konseling',
              keterangan: hv.alasan || null,
              poin: 0,
              poin_abs: 0,
              status: hv.hasil ? 'SELESAI' : 'TERJADWAL',
              meta: {
                hasil: hv.hasil || null,
              },
              created_at: hv.created_at.toISOString(),
            })),
            ...kasusBkList.map((k) => ({
              id: `kasus-${k.id}`,
              source_id: k.id,
              type: 'CATATAN_BK' as const,
              subtype: 'KASUS_BK' as const,
              tanggal: toDateStr(k.tanggal_kasus),
              judul: k.judul || 'Catatan Pembinaan BK',
              kategori: k.kategori || 'Bimbingan Konseling',
              keterangan: k.keterangan || k.catatan_selesai || null,
              poin: 0,
              poin_abs: 0,
              status: k.status || 'PROSES',
              meta: {
                prioritas: k.prioritas || null,
              },
              created_at: k.created_at.toISOString(),
            })),
          ];

          items.sort((a, b) => {
            const dateCmp = String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
            if (dateCmp !== 0) return dateCmp;
            return String(b.created_at || '').localeCompare(String(a.created_at || ''));
          });

          const totalPoinPrestasi = Math.abs(Number(prestasiAgg._sum.poin || 0));
          const totalPoinPelanggaran = Math.abs(Number(pelanggaranAgg._sum.poin || 0));

          return {
            summary: {
              total_poin_prestasi: totalPoinPrestasi,
              total_poin_pelanggaran: totalPoinPelanggaran,
              saldo_poin: totalPoinPrestasi - totalPoinPelanggaran,
              jumlah_prestasi: prestasiAgg._count._all || 0,
              jumlah_pelanggaran: pelanggaranAgg._count._all || 0,
              jumlah_catatan_bk: pemanggilanList.length + homeVisitList.length + kasusBkList.length,
              pelanggaran_aktif: pelanggaranAktifCount || 0,
            },
            items,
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

  // GET /siswa/:id/holistic-summary
  async getHolisticSummary(request: any, reply: any) {
    try {
      const parent = request.parent;
      const { id: siswaId } = request.params;
      const rawScope = String(request.query?.scope || '1M').toUpperCase();
      const scope: '1M' | '1S' = rawScope === '1S' ? '1S' : '1M';

      const linkedEntry = parent.OrangTuaSiswa?.find(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!linkedEntry) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const tenantId = parent.tenant_id;
      const targetSiswaId = String(siswaId);
      const cacheKey = `parent:${tenantId}:holistic:${targetSiswaId}:${scope}`;

      const payload = await cacheService.getOrSet(
        cacheKey,
        async () => {
          const win = resolveAnalyticsWindow(scope);

          let kelasId: string | null = linkedEntry.Siswa?.kelas_id || null;
          const [siswaRow, activeTp, activeSem] = await Promise.all([
            !kelasId
              ? prisma.siswa.findFirst({
                  where: { id: targetSiswaId, tenant_id: tenantId },
                  select: { kelas_id: true },
                })
              : Promise.resolve(null),
            prisma.tahunPelajaran.findFirst({
              where: { tenant_id: tenantId, is_active: true },
              select: { id: true, tahun: true },
            }),
            prisma.semester.findFirst({
              where: { tenant_id: tenantId, is_active: true },
              select: { id: true, nama_semester: true },
            }),
          ]);
          if (!kelasId) {
            kelasId = siswaRow?.kelas_id || null;
          }

          const [
            curAbsen,
            prevAbsen,
            curGerbang,
            prevGerbang,
            prestasiAgg,
            pelanggaranAgg,
            kaihDaysCount,
            kaihRekap,
            activePkl,
            tugasTotal,
            tugasSelesaiRaw,
          ] = await Promise.all([
            prisma.absenSiswa.findMany({
              where: {
                tenant_id: tenantId,
                SiswaAkademik: { siswa_id: targetSiswaId },
                SesiAbsensi: { tanggal: { gte: win.startDate, lte: win.endDate } },
              },
              select: {
                status: true,
                is_terlambat: true,
                SesiAbsensi: { select: { jenis_kegiatan: true } },
              },
            }),
            prisma.absenSiswa.findMany({
              where: {
                tenant_id: tenantId,
                SiswaAkademik: { siswa_id: targetSiswaId },
                SesiAbsensi: { tanggal: { gte: win.prevStartDate, lte: win.prevEndDate } },
              },
              select: {
                status: true,
                SesiAbsensi: { select: { jenis_kegiatan: true } },
              },
            }),
            prisma.absenGerbangSiswa.findMany({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                arah: { in: ['GERBANG_DATANG', 'MASUK'] },
                waktu_tap: { gte: win.startDate, lte: win.endDate },
              },
              select: { status: true, is_terlambat: true },
            }),
            prisma.absenGerbangSiswa.findMany({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                arah: { in: ['GERBANG_DATANG', 'MASUK'] },
                waktu_tap: { gte: win.prevStartDate, lte: win.prevEndDate },
              },
              select: { status: true },
            }),
            prisma.prestasiSiswa.aggregate({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                tanggal: { gte: win.startDate, lte: win.endDate },
              },
              _sum: { poin: true },
              _count: { _all: true },
            }),
            prisma.pelanggaranSiswa.aggregate({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                tanggal: { gte: win.startDate, lte: win.endDate },
              },
              _sum: { poin: true },
              _count: { _all: true },
            }),
            prisma.kaihJurnalHarian.count({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                tanggal: { gte: win.startDate, lte: win.endDate },
              },
            }),
            prisma.kaihRekapSemester.findFirst({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                ...(activeTp ? { tahun_pelajaran_id: activeTp.id } : {}),
                ...(activeSem ? { semester_id: activeSem.id } : {}),
              },
              select: {
                persentase_capaian: true,
                predikat: true,
                total_hari_isi: true,
              },
            }),
            prisma.siswaPkl.findFirst({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                status: 'AKTIF',
              },
              include: {
                Mitra: { select: { nama: true } },
              },
              orderBy: { tanggal_mulai: 'desc' },
            }),
            kelasId
              ? prisma.classroomItem.count({
                  where: {
                    tenant_id: tenantId,
                    kelas_id: kelasId,
                    tipe: 'TUGAS',
                    wajib_kumpul: true,
                    status: 'PUBLISHED',
                    ...(activeTp ? { tahun_pelajaran_id: activeTp.id } : {}),
                    ...(activeSem ? { semester_id: activeSem.id } : {}),
                  },
                })
              : Promise.resolve(0),
            kelasId
              ? prisma.classroomSubmission.count({
                  where: {
                    tenant_id: tenantId,
                    siswa_id: targetSiswaId,
                    Item: {
                      kelas_id: kelasId,
                      tipe: 'TUGAS',
                      wajib_kumpul: true,
                      status: 'PUBLISHED',
                      ...(activeTp ? { tahun_pelajaran_id: activeTp.id } : {}),
                      ...(activeSem ? { semester_id: activeSem.id } : {}),
                    },
                  },
                })
              : Promise.resolve(0),
          ]);

          // Gate publikasi Rapor — jangan pernah bocorkan nilai bila UNPUBLISHED / HELD
          let raporStatus: 'PUBLISHED' | 'HELD' | 'UNPUBLISHED' = 'UNPUBLISHED';
          let raporAvgNilai: number | null = null;
          if (activeTp && activeSem) {
            const gate = await RaporService.resolveStudentParentPublishStatus(tenantId, {
              siswa_id: targetSiswaId,
              tahun_pelajaran_id: activeTp.id,
              semester_id: activeSem.id,
            }).catch(() => null);

            raporStatus = gate?.status || 'UNPUBLISHED';
            if (raporStatus === 'PUBLISHED') {
              const raporDetail = await RaporService.getRaporDetail(tenantId, {
                siswa_id: targetSiswaId,
                tahun_pelajaran_id: activeTp.id,
                semester_id: activeSem.id,
              }).catch(() => null);
              const akademikList: any[] = Array.isArray((raporDetail as any)?.nilai_akademik)
                ? (raporDetail as any).nilai_akademik
                : [];
              const numericScores = akademikList
                .map((m) => Number(m?.nilai_akhir ?? m?.nilai))
                .filter((v) => Number.isFinite(v) && v > 0);
              if (numericScores.length > 0) {
                const sum = numericScores.reduce((acc, v) => acc + v, 0);
                raporAvgNilai = round1(sum / numericScores.length);
              }
            }
          }

          const tallyStatuses = (rows: Array<{ status?: string | null }>): AttendanceStatusCounts => {
            const c: AttendanceStatusCounts = { hadir: 0, sakit: 0, izin: 0, alpa: 0, dispen: 0 };
            for (const row of rows) {
              const st = String(row.status || '').toUpperCase();
              if (st === 'HADIR') c.hadir += 1;
              else if (st === 'SAKIT') c.sakit += 1;
              else if (st === 'IZIN') c.izin += 1;
              else if (st === 'ALPA') c.alpa += 1;
              else if (st === 'DISPEN') c.dispen += 1;
            }
            return c;
          };

          const curKbmRows = curAbsen.filter((r) => r.SesiAbsensi?.jenis_kegiatan === 'KBM');
          const prevKbmRows = prevAbsen.filter((r) => r.SesiAbsensi?.jenis_kegiatan === 'KBM');

          const useKbmSource = curKbmRows.length > 0;
          const curPrimaryCounts = useKbmSource
            ? tallyStatuses(curKbmRows)
            : tallyStatuses(curGerbang);
          const prevPrimaryCounts = useKbmSource
            ? tallyStatuses(prevKbmRows)
            : tallyStatuses(prevGerbang);

          const currentPct = computeAttendanceRate(curPrimaryCounts);
          const prevPct = computeAttendanceRate(prevPrimaryCounts);
          const deltaPct = calculateDelta(currentPct, prevPct);

          const terlambatCount =
            curGerbang.length > 0
              ? curGerbang.filter((r) => r.is_terlambat).length
              : curAbsen.filter((r) => r.is_terlambat).length;

          const kehadiranStatusLabel =
            currentPct === null
              ? 'Belum Ada Data'
              : currentPct >= 95 && curPrimaryCounts.alpa === 0
              ? 'Sangat Baik'
              : currentPct >= 85 && curPrimaryCounts.alpa < 3
              ? 'Baik'
              : 'Perlu Perhatian';

          const poinPrestasi = Math.abs(Number(prestasiAgg._sum.poin || 0));
          const poinPelanggaran = Math.abs(Number(pelanggaranAgg._sum.poin || 0));
          const saldoPoin = poinPrestasi - poinPelanggaran;
          const jumlahPrestasi = prestasiAgg._count._all || 0;
          const jumlahPelanggaran = pelanggaranAgg._count._all || 0;

          const karakterStatusLabel =
            saldoPoin >= 0 && jumlahPelanggaran === 0
              ? 'Sangat Baik'
              : saldoPoin >= 0
              ? 'Baik'
              : 'Perlu Pendampingan';

          const tugasSelesai = Math.min(tugasTotal, tugasSelesaiRaw);
          const tugasBelum = Math.max(0, tugasTotal - tugasSelesai);
          const tugasPct = tugasTotal > 0 ? round1((tugasSelesai / tugasTotal) * 100) : null;

          let overallTone: 'POSITIVE' | 'STEADY' | 'ATTENTION' = 'STEADY';
          if (
            (currentPct !== null && currentPct < 85) ||
            curPrimaryCounts.alpa >= 3 ||
            saldoPoin < 0 ||
            terlambatCount >= 5
          ) {
            overallTone = 'ATTENTION';
          } else if (
            (currentPct === null || currentPct >= 93) &&
            curPrimaryCounts.alpa === 0 &&
            saldoPoin >= 0 &&
            jumlahPelanggaran === 0
          ) {
            overallTone = 'POSITIVE';
          }

          const overallBadge =
            overallTone === 'POSITIVE'
              ? 'Perkembangan Sangat Baik'
              : overallTone === 'ATTENTION'
              ? 'Butuh Dukungan Bersama'
              : 'Berjalan Baik';

          const overallSummary =
            overallTone === 'POSITIVE'
              ? `Perkembangan ananda pada ${win.label.toLowerCase()} berjalan sangat baik di kehadiran maupun kedisiplinan.`
              : overallTone === 'ATTENTION'
              ? `Ada beberapa aspek pada ${win.label.toLowerCase()} yang perlu didampingi bersama antara orang tua dan sekolah.`
              : `Aktivitas sekolah ananda pada ${win.label.toLowerCase()} berlangsung stabil dan positif.`;

          const recommendations: Array<{
            tone: 'positive' | 'tip' | 'attention';
            text: string;
            action_tab?: 'kehadiran' | 'catatan' | 'rapor' | 'chat';
            action_label?: string;
          }> = [];

          if (curPrimaryCounts.alpa >= 2) {
            recommendations.push({
              tone: 'attention',
              text: `Tercatat ${curPrimaryCounts.alpa} ketidakhadiran tanpa keterangan pada periode ini. Yuk diskusikan kendala ananda bersama Wali Kelas.`,
              action_tab: 'chat',
              action_label: 'Chat Wali Kelas',
            });
          }

          if (terlambatCount >= 3) {
            recommendations.push({
              tone: 'tip',
              text: `Ananda tercatat terlambat ${terlambatCount} kali pada periode ini. Mari bantu atur jadwal berangkat sedikit lebih awal.`,
              action_tab: 'kehadiran',
              action_label: 'Lihat Riwayat',
            });
          }

          if (jumlahPelanggaran > 0 && saldoPoin < 0) {
            recommendations.push({
              tone: 'attention',
              text: `Ada ${jumlahPelanggaran} catatan kedisiplinan yang perlu didampingi bersama di rumah dan sekolah.`,
              action_tab: 'catatan',
              action_label: 'Lihat Poin & Catatan',
            });
          }

          if (tugasBelum > 0) {
            recommendations.push({
              tone: 'tip',
              text: `Masih ada ${tugasBelum} tugas Classroom yang belum dikumpulkan dari total ${tugasTotal} tugas aktif.`,
            });
          }

          if (jumlahPrestasi > 0) {
            recommendations.push({
              tone: 'positive',
              text: `Luar biasa! Ananda meraih ${jumlahPrestasi} catatan prestasi (+${poinPrestasi} poin) pada periode ini. Terus beri apresiasi di rumah.`,
              action_tab: 'catatan',
              action_label: 'Lihat Prestasi',
            });
          }

          if (raporStatus === 'PUBLISHED') {
            recommendations.push({
              tone: 'positive',
              text: `e-Rapor periode ${activeTp?.tahun || ''} ${activeSem?.nama_semester || ''} sudah terbit dan dapat ditinjau bersama ananda.`,
              action_tab: 'rapor',
              action_label: 'Buka e-Rapor',
            });
          }

          if (recommendations.length === 0) {
            recommendations.push({
              tone: 'positive',
              text: 'Kehadiran dan kedisiplinan ananda terjaga dengan baik. Terima kasih atas sinergi pendampingan orang tua di rumah.',
            });
          }

          return {
            scope,
            period_label: win.label,
            overall_tone: overallTone,
            overall_badge: overallBadge,
            overall_summary: overallSummary,
            kehadiran: {
              persentase: currentPct,
              delta_pct: deltaPct,
              hadir: curPrimaryCounts.hadir,
              sakit: curPrimaryCounts.sakit,
              izin: curPrimaryCounts.izin,
              alpa: curPrimaryCounts.alpa,
              terlambat: terlambatCount,
              sumber: useKbmSource ? 'KBM' : 'GERBANG',
              status_label: kehadiranStatusLabel,
            },
            karakter: {
              poin_prestasi: poinPrestasi,
              poin_pelanggaran: poinPelanggaran,
              saldo_poin: saldoPoin,
              jumlah_prestasi: jumlahPrestasi,
              jumlah_pelanggaran: jumlahPelanggaran,
              kaih_hari_terisi: kaihDaysCount || 0,
              kaih_capaian_pct:
                kaihRekap?.persentase_capaian != null
                  ? round1(Number(kaihRekap.persentase_capaian))
                  : null,
              kaih_predikat: kaihRekap?.predikat || null,
              status_label: karakterStatusLabel,
            },
            pembelajaran: {
              tugas_total: tugasTotal,
              tugas_selesai: tugasSelesai,
              tugas_belum: tugasBelum,
              tugas_pct: tugasPct,
              rapor_status: raporStatus,
              rapor_avg_nilai: raporAvgNilai,
              rapor_periode_label:
                activeTp && activeSem ? `${activeTp.tahun} • ${activeSem.nama_semester}` : null,
              pkl_aktif: Boolean(activePkl),
              pkl_mitra: activePkl?.Mitra?.nama || null,
            },
            recommendations: recommendations.slice(0, 3),
          };
        },
        CACHE_TTL.DYNAMIC
      );

      return reply.send({
        success: true,
        data: payload,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // GET /siswa/:id/denah-rapor
  async getDenahRapor(request: any, reply: any) {
    try {
      const parent = request.parent;
      const { id: siswaId } = request.params;

      const isLinked = parent.OrangTuaSiswa?.some(
        (link: any) => link.Siswa?.id === siswaId && link.Siswa?.status === 'AKTIF'
      );

      if (!isLinked) {
        return reply.status(403).send({ success: false, message: 'Access denied for this student' });
      }

      const data = await parentDataService.getStudentDenahRapor(siswaId);
      return reply.send({
        success: true,
        data,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }
}

export const parentAppController = new ParentAppController();
