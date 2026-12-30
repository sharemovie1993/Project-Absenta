import { z } from 'zod';
import { prisma } from '../../../utils/prisma';

const tenantLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  user_id: z.string().trim().max(100).optional(),
  action: z.string().trim().max(120).optional(),
  category: z.enum(['ALL', 'WRITE', 'AUTH', 'VIEW']).optional().default('ALL'),
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  search: z.string().trim().max(100).optional(),
});

const SENSITIVE_META_KEY_REGEX = /(password|passwd|pwd|token|secret|otp|cookie|authorization|api_?key|private_?key|credential)/i;

function sanitizeLogMetadata(input: unknown, depth = 0): any {
  if (input === null || input === undefined) return input;
  if (depth > 4) return '[TRUNCATED]';
  if (Array.isArray(input)) {
    return input.slice(0, 50).map((item) => sanitizeLogMetadata(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(input as Record<string, any>)) {
      if (SENSITIVE_META_KEY_REGEX.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeLogMetadata(v, depth + 1);
      }
    }
    return out;
  }
  return input;
}

interface TodaySummaryCacheEntry {
  expiresAt: number;
  data: {
    today_count: number;
    write_today_count: number;
    auth_today_count: number;
    view_today_count: number;
  };
}

const SUMMARY_CACHE_TTL_MS = 30 * 1000;
const todaySummaryCache = new Map<string, TodaySummaryCacheEntry>();

const summaryCacheCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of todaySummaryCache.entries()) {
    if (entry.expiresAt <= now) {
      todaySummaryCache.delete(key);
    }
  }
}, 60 * 1000);
if (typeof summaryCacheCleanupTimer.unref === 'function') {
  summaryCacheCleanupTimer.unref();
}

async function getTenantTodaySummaryCached(tenantId: string) {
  const nowMs = Date.now();
  const cached = todaySummaryCache.get(tenantId);
  if (cached && cached.expiresAt > nowMs) {
    return cached.data;
  }

  // Awal hari WIB (UTC+7) untuk ringkasan metrik hari ini menggunakan index (tenant_id, created_at)
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const wibNow = new Date(nowMs + wibOffsetMs);
  const startOfTodayWib = new Date(
    Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), wibNow.getUTCDate()) - wibOffsetMs
  );

  // Agregasi SQL groupBy action agar tidak menarik ribuan baris mentah ke memori Node.js
  const grouped = await prisma.activityLog.groupBy({
    by: ['action'],
    where: {
      tenant_id: tenantId,
      created_at: { gte: startOfTodayWib },
    },
    _count: { _all: true },
  });

  let todayCount = 0;
  let writeTodayCount = 0;
  let authTodayCount = 0;
  let viewTodayCount = 0;

  for (const row of grouped) {
    const act = row.action || '';
    const count = row._count._all || 0;
    todayCount += count;
    if (act.startsWith('VIEW_')) {
      viewTodayCount += count;
    } else if (
      act === 'USER_LOGIN' ||
      act === 'USER_LOGOUT' ||
      act.startsWith('AUTH_') ||
      act.includes('PASSWORD')
    ) {
      authTodayCount += count;
    } else {
      writeTodayCount += count;
    }
  }

  const data = {
    today_count: todayCount,
    write_today_count: writeTodayCount,
    auth_today_count: authTodayCount,
    view_today_count: viewTodayCount,
  };

  if (todaySummaryCache.size > 500) {
    todaySummaryCache.clear();
  }
  todaySummaryCache.set(tenantId, {
    expiresAt: nowMs + SUMMARY_CACHE_TTL_MS,
    data,
  });

  return data;
}

export class ActivityLogController {
  async getTenantLogs(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      if (!tenantId) {
        return reply.status(401).send({
          success: false,
          message: 'Unauthorized: Tenant ID required',
        });
      }

      const rawQuery = request.query || {};
      const parsed = tenantLogsQuerySchema.safeParse({
        page: rawQuery.page,
        limit: rawQuery.limit,
        user_id: rawQuery.user_id || undefined,
        action: rawQuery.action || undefined,
        category: rawQuery.category ? String(rawQuery.category).toUpperCase() : 'ALL',
        date_from: rawQuery.date_from || undefined,
        date_to: rawQuery.date_to || undefined,
        search: rawQuery.search || undefined,
      });

      if (!parsed.success) {
        return reply.status(400).send({
          success: false,
          message: 'Parameter filter log aktivitas tidak valid.',
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const { page, limit, user_id, action, category, date_from, date_to, search } = parsed.data;

      const andConditions: any[] = [{ tenant_id: tenantId }];

      if (user_id) {
        andConditions.push({ user_id });
      }

      if (action) {
        andConditions.push({ action });
      }

      if (category === 'VIEW') {
        andConditions.push({ action: { startsWith: 'VIEW_' } });
      } else if (category === 'AUTH') {
        andConditions.push({
          OR: [
            { action: { in: ['USER_LOGIN', 'USER_LOGOUT'] } },
            { action: { startsWith: 'AUTH_' } },
            { action: { contains: 'PASSWORD' } },
          ],
        });
      } else if (category === 'WRITE') {
        andConditions.push({
          NOT: {
            OR: [
              { action: { startsWith: 'VIEW_' } },
              { action: { in: ['USER_LOGIN', 'USER_LOGOUT'] } },
              { action: { startsWith: 'AUTH_' } },
              { action: { contains: 'PASSWORD' } },
            ],
          },
        });
      }

      if (date_from || date_to) {
        const createdAtFilter: any = {};
        if (date_from) {
          createdAtFilter.gte = new Date(date_from);
        }
        if (date_to) {
          const endDate = new Date(date_to);
          endDate.setHours(23, 59, 59, 999);
          createdAtFilter.lte = endDate;
        }
        andConditions.push({ created_at: createdAtFilter });
      }

      if (search) {
        const q = search;
        andConditions.push({
          OR: [
            { action: { contains: q, mode: 'insensitive' } },
            { entity: { contains: q, mode: 'insensitive' } },
            { metadata: { contains: q, mode: 'insensitive' } },
            { User: { is: { full_name: { contains: q, mode: 'insensitive' } } } },
            { User: { is: { email: { contains: q, mode: 'insensitive' } } } },
          ],
        });
      }

      const whereClause: any = andConditions.length === 1 ? andConditions[0] : { AND: andConditions };

      const offset = (page - 1) * limit;

      const [total, rawLogs, summary] = await Promise.all([
        prisma.activityLog.count({ where: whereClause }),
        prisma.activityLog.findMany({
          where: whereClause,
          orderBy: { created_at: 'desc' },
          skip: offset,
          take: limit,
          include: {
            User: {
              select: {
                id: true,
                full_name: true,
                email: true,
              },
            },
          },
        }),
        getTenantTodaySummaryCached(tenantId),
      ]);

      // Map raw activity logs to a premium Indonesian representation
      const logs = rawLogs.map((log: any) => {
        let description = 'Melakukan aktivitas sistem.';
        let meta: Record<string, any> = {};

        try {
          if (log.metadata) {
            meta = typeof log.metadata === 'string' ? JSON.parse(log.metadata) : log.metadata;
          }
        } catch (e) {
          console.error('Failed to parse log metadata:', e);
        }

        switch (log.action) {
          case 'USER_LOGIN':
            description = 'Berhasil masuk ke dalam aplikasi.';
            break;
          case 'USER_LOGOUT':
            description = 'Berhasil keluar dari aplikasi.';
            break;
          case 'USER_CREATED':
            description = `Membuat data pengguna baru dengan email ${meta.email || 'tidak diketahui'}.`;
            break;
          case 'USER_UPDATED':
            description = `Memperbarui informasi profil pengguna ${meta.email || ''}.`;
            break;
          case 'USER_DELETED':
            description = 'Menghapus data pengguna dari sistem.';
            break;
          case 'PROFILE_UPDATED':
            description = 'Memperbarui rincian informasi profil pribadi.';
            break;
          case 'UPGRADE_CLICKED':
            description = 'Mengklik tombol penawaran peningkatan paket aplikasi.';
            break;
          case 'REPORT_GENERATED':
            description = `Mengunduh laporan rekapitulasi data ${meta.report_type || 'sistem'}.`;
            break;
          case 'ATTENDANCE_MANUAL_INPUT':
            description = `Melakukan input/rekap absensi manual siswa ${meta.siswa_name || ''} dengan status ${meta.status || ''}.`;
            break;
          case 'ACADEMIC_STUDENT_SYNC': {
            const sem = meta.semester_name || '';
            const year = meta.tahun_pelajaran_name || '';
            const kls = meta.kelas_name ? ` untuk kelas ${meta.kelas_name}` : '';
            const countStr = meta.total_synced !== undefined ? `${meta.total_synced} siswa` : '';
            description = `Melakukan sinkronisasi data siswa akademik semester ${sem} ${year}${kls} (${countStr ? `berhasil menyelaraskan ${countStr}` : 'Berhasil'}).`;
            break;
          }
          case 'ACADEMIC_TRANSITION_EXECUTE': {
            const yearLama = meta.tahun_pelajaran_lama_name || '';
            const yearBaru = meta.tahun_pelajaran_baru_name || '';
            const count = meta.total_students_transitioned || 0;
            description = `Mengeksekusi proses kelulusan & kenaikan kelas dari tahun ajaran ${yearLama} ke ${yearBaru} (${count} siswa berhasil dipindahkan).`;
            break;
          }
          case 'ACADEMIC_STUDENT_CLASS_CHANGED': {
            const namaSiswa = meta.nama_siswa || 'Siswa';
            const oldKelas = meta.old_kelas_name || 'Tanpa Kelas';
            const newKelas = meta.new_kelas_name || 'Tanpa Kelas';
            description = `Mengubah kelas siswa ${namaSiswa} dari kelas ${oldKelas} menjadi kelas ${newKelas}.`;
            break;
          }
          case 'ACADEMIC_GURU_CREATED': {
            const nama = meta.nama_guru || 'Guru';
            const nip = meta.nip || '-';
            description = `Menambahkan data pendidik baru: ${nama} (NIP: ${nip}).`;
            break;
          }
          case 'ACADEMIC_GURU_UPDATED': {
            const nama = meta.nama_guru || 'Guru';
            const nip = meta.nip || '-';
            const changed = Array.isArray(meta.changed_fields) && meta.changed_fields.length > 0
              ? ` [Bidang diperbarui: ${meta.changed_fields.join(', ')}]`
              : '';
            description = `Memperbarui data guru ${nama} (NIP: ${nip})${changed}.`;
            break;
          }
          case 'ACADEMIC_GURU_DELETED': {
            const nama = meta.nama_guru || 'Guru';
            const nip = meta.nip || '-';
            description = `Menghapus data guru ${nama} (NIP: ${nip}) dari pangkalan data sekolah.`;
            break;
          }
          case 'ACADEMIC_GURU_PASSWORD_RESET': {
            const count = meta.count || 0;
            const mode = meta.mode || 'NIP';
            description = `Mereset kata sandi akun ${count} guru secara massal (Mode: ${mode}).`;
            break;
          }
          case 'ACADEMIC_GURU_IMPORTED': {
            const total = meta.total_imported || 0;
            description = `Berhasil mengimpor ${total} data guru dari berkas spreadsheet Excel.`;
            break;
          }
          case 'ACADEMIC_SISWA_CREATED': {
            const nama = meta.nama_siswa || 'Siswa';
            const nis = meta.nis || '-';
            description = `Mendaftarkan siswa baru: ${nama} (NIS: ${nis}).`;
            break;
          }
          case 'ACADEMIC_SISWA_UPDATED': {
            const nama = meta.nama_siswa || 'Siswa';
            const nis = meta.nis || '-';
            const changed = Array.isArray(meta.changed_fields) && meta.changed_fields.length > 0
              ? ` [Bidang diperbarui: ${meta.changed_fields.join(', ')}]`
              : '';
            description = `Memperbarui profil data siswa ${nama} (NIS: ${nis})${changed}.`;
            break;
          }
          case 'ACADEMIC_SISWA_DELETED': {
            const nama = meta.nama_siswa || 'Siswa';
            const nis = meta.nis || '-';
            description = `Menghapus data profil siswa ${nama} (NIS: ${nis}) dari sistem.`;
            break;
          }
          case 'ACADEMIC_SISWA_BULK_DELETED': {
            const total = meta.total_deleted || 0;
            description = `Menghapus ${total} data siswa secara massal dari pangkalan data.`;
            break;
          }
          case 'ACADEMIC_SISWA_STATUS_MUTATED': {
            const total = meta.total_students || 0;
            const targetStatus = meta.target_status || 'MUTASI';
            const alasan = meta.alasan ? ` (Alasan: ${meta.alasan})` : '';
            description = `Memutasikan status akademik ${total} siswa menjadi status ${targetStatus}${alasan}.`;
            break;
          }
          case 'ACADEMIC_SISWA_EXIT_COMPLETED': {
            const nama = meta.nama_siswa || 'Siswa';
            const nis = meta.nis || '-';
            const status = meta.status || 'KELUAR';
            description = `Mengeksekusi mutasi keluar resmi siswa ${nama} (NIS: ${nis}) dengan status ${status} beserta unggah dokumen bukti Dapodik.`;
            break;
          }
          case 'ACADEMIC_SISWA_PASSWORD_RESET': {
            const count = meta.count || 0;
            description = `Mereset kata sandi akun ${count} siswa secara massal.`;
            break;
          }
          case 'ACADEMIC_SISWA_IMPORTED': {
            const total = meta.total_imported || 0;
            description = `Berhasil mengimpor ${total} data siswa dari spreadsheet Dapodik/Excel.`;
            break;
          }
          case 'ACADEMIC_NILAI_BATCH_SAVED': {
            const kls = meta.kelas_name || 'Kelas';
            const mpl = meta.mapel_name || 'Mata Pelajaran';
            const count = meta.total_siswa || 0;
            description = `Menyimpan dan mengalkulasi batch nilai sumatif kelas ${kls} untuk mata pelajaran ${mpl} (${count} siswa).`;
            break;
          }
          case 'ACADEMIC_NILAI_BULK_SAVED': {
            const kls = meta.kelas_name || 'Kelas';
            const mpl = meta.mapel_name || 'Mata Pelajaran';
            const count = meta.total_siswa || 0;
            description = `Menyimpan rekapitulasi nilai massal kelas ${kls} untuk mata pelajaran ${mpl} (${count} siswa).`;
            break;
          }
          case 'ACADEMIC_NILAI_UPDATED': {
            const nama = meta.nama_siswa || 'Siswa';
            const mpl = meta.mapel_name || 'Mata Pelajaran';
            const n = meta.nilai !== undefined ? ` (Nilai: ${meta.nilai})` : '';
            description = `Memperbarui data nilai siswa ${nama} pada mata pelajaran ${mpl}${n}.`;
            break;
          }
          case 'ACADEMIC_NILAI_REMEDIAL_SAVED': {
            const nama = meta.nama_siswa || 'Siswa';
            const mpl = meta.mapel_name || 'Mata Pelajaran';
            const skor = meta.nilai_baru !== undefined ? meta.nilai_baru : '-';
            const cttn = meta.catatan ? ` [Catatan: ${meta.catatan}]` : '';
            description = `Menyimpan koreksi nilai remedial siswa ${nama} pada mata pelajaran ${mpl} menjadi ${skor}${cttn}.`;
            break;
          }
          case 'ACADEMIC_NILAI_IMPORTED': {
            const kls = meta.kelas_name || 'Kelas';
            const mpl = meta.mapel_name || 'Mata Pelajaran';
            const count = meta.success_count || 0;
            description = `Mengimpor ${count} data nilai siswa kelas ${kls} mata pelajaran ${mpl} dari berkas spreadsheet Excel.`;
            break;
          }
          case 'ACADEMIC_RAPOR_CATATAN_SAVED': {
            const nama = meta.nama_siswa || 'Siswa';
            const s = meta.sakit ?? 0;
            const i = meta.izin ?? 0;
            const a = meta.alpa ?? 0;
            const trans = meta.keputusan ? ` [Keputusan: ${meta.keputusan}]` : '';
            description = `Menyimpan catatan wali kelas & kehadiran rapor siswa ${nama} (Sakit: ${s}, Izin: ${i}, Alpa: ${a})${trans}.`;
            break;
          }
          default:
            description = `Melakukan aksi ${log.action} pada entitas ${log.entity || 'sistem'}.`;
            break;
        }

        const safeMeta = Object.keys(meta).length > 0 ? sanitizeLogMetadata(meta) : null;

        return {
          id: log.id,
          action: log.action,
          entity: log.entity,
          entity_id: log.entity_id,
          description,
          metadata: safeMeta,
          created_at: log.created_at,
          user: log.User
            ? {
                id: log.User.id,
                name: log.User.full_name,
                email: log.User.email,
              }
            : null,
        };
      });

      return reply.status(200).send({
        success: true,
        message: 'Logs fetched successfully',
        data: {
          logs,
          summary,
          pagination: {
            total,
            page,
            limit,
            total_pages: Math.ceil(total / limit),
          },
        },
      });
    } catch (error: any) {
      console.error('Failed to get activity logs:', error);
      return reply.status(500).send({
        success: false,
        message: error.message || 'Internal server error',
      });
    }
  }

  async getActiveUsers(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      if (!tenantId) {
        return reply.status(401).send({
          success: false,
          message: 'Unauthorized: Tenant ID required',
        });
      }

      const minutesAgo = 15;
      const sinceTime = new Date(Date.now() - minutesAgo * 60 * 1000);

      const recentLogs = await prisma.activityLog.findMany({
        where: {
          tenant_id: tenantId,
          created_at: { gte: sinceTime },
          user_id: { not: null },
        },
        orderBy: { created_at: 'desc' },
        include: {
          User: {
            select: {
              id: true,
              full_name: true,
              email: true,
              no_hp: true,
              Role: { select: { name: true } },
              Guru: { select: { no_hp: true } },
              Siswa: { select: { no_hp: true } },
            },
          },
        },
      });

      const activeUserMap = new Map<string, any>();
      for (const log of recentLogs) {
        if (log.user_id && !activeUserMap.has(log.user_id)) {
          const userPhone = log.User?.no_hp || log.User?.Guru?.no_hp || log.User?.Siswa?.no_hp || null;
          activeUserMap.set(log.user_id, {
            user_id: log.user_id,
            name: log.User?.full_name || 'Pengguna',
            email: log.User?.email || '',
            no_hp: userPhone,
            role: log.User?.Role?.name || 'Pengguna',
            last_action: log.action,
            last_activity: log.created_at,
          });
        }
      }

      const activeUsers = Array.from(activeUserMap.values());

      return reply.status(200).send({
        success: true,
        data: {
          count: activeUsers.length,
          users: activeUsers,
          window_minutes: minutesAgo,
        },
      });
    } catch (error: any) {
      console.error('Failed to get active users:', error);
      return reply.status(500).send({
        success: false,
        message: error.message || 'Internal server error',
      });
    }
  }

  async sendLogoutWarning(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      if (!tenantId) {
        return reply.status(401).send({
          success: false,
          message: 'Unauthorized: Tenant ID required',
        });
      }

      const { user_id, phone, name, is_bulk, target_users } = request.body || {};

      const { WhatsappService } = await import('../../whatsapp/services/whatsapp.service');
      const whatsappService = new WhatsappService();
      let config: any = await whatsappService.getConfig(tenantId);
      if (!config) {
        config = { tenant_id: tenantId, provider_name: 'LOCAL', is_active: true };
      }

      // Handle Bulk Broadcast
      if (is_bulk && Array.isArray(target_users) && target_users.length > 0) {
        let sentCount = 0;
        let failedCount = 0;

        for (const item of target_users) {
          const targetPhone = item.phone || item.no_hp;
          if (!targetPhone) {
            failedCount++;
            continue;
          }
          const targetName = item.name || 'Pengguna';
          const msg = `*PEMBERITAHUAN LOGOUT SISTEM ABSENTA*\n\nHalo *${targetName}*,\nMohon perhatian: Sistem akademik saat ini sedang dalam persiapan pemeliharaan / pemulihan data.\n\nMohon untuk segera menyimpan pekerjaan Anda dan melakukan *LOGOUT* dari aplikasi.\n\nTerima kasih atas kerja samanya! 🙏`;

          try {
            await whatsappService.sendMessage(config, targetPhone, msg);
            sentCount++;
          } catch (e) {
            console.error(`Failed sending WA logout notice to ${targetName} (${targetPhone}):`, e);
            failedCount++;
          }
        }

        return reply.status(200).send({
          success: true,
          message: `Berhasil mengautomasikan pengiriman WA Gateway ke ${sentCount} pengguna aktif (${failedCount} gagal/tanpa nomor).`,
          data: { sent_count: sentCount, failed_count: failedCount },
        });
      }

      // Single User Mode
      let targetPhone = phone;
      let targetName = name || 'Pengguna';

      if (user_id) {
        const targetUser = await prisma.user.findUnique({
          where: { id: user_id },
          select: {
            full_name: true,
            no_hp: true,
            Guru: { select: { no_hp: true } },
            Siswa: { select: { no_hp: true } },
          },
        });
        if (targetUser) {
          targetName = targetUser.full_name || targetName;
          targetPhone = targetPhone || targetUser.no_hp || targetUser.Guru?.no_hp || targetUser.Siswa?.no_hp;
        }
      }

      if (!targetPhone) {
        return reply.status(400).send({
          success: false,
          message: `Nomor telepon untuk ${targetName} tidak ditemukan di database.`,
        });
      }

      const message = `*PEMBERITAHUAN LOGOUT SISTEM ABSENTA*\n\nHalo *${targetName}*,\nMohon perhatian: Sistem akademik saat ini sedang dalam persiapan pemeliharaan / pemulihan data.\n\nMohon untuk segera menyimpan pekerjaan Anda dan melakukan *LOGOUT* dari aplikasi.\n\nTerima kasih atas kerja samanya! 🙏`;

      const result = await whatsappService.sendMessage(config, targetPhone, message);

      return reply.status(200).send({
        success: true,
        message: `Pesan WA peringatan logout berhasil terkirim via WA Gateway ke ${targetName} (${targetPhone})`,
        data: result,
      });
    } catch (error: any) {
      console.error('Failed to send WA logout warning:', error);
      let errMsg = error.message || 'Gagal mengirim pesan WA via Gateway';
      if (errMsg.includes('belum terhubung') || errMsg.toLowerCase().includes('closed') || errMsg.toLowerCase().includes('disconnect')) {
        errMsg = 'Koneksi WA Gateway terputus atau sedang menyambung ulang. Silakan coba klik Kirim WA sekali lagi, atau buka Konfigurasi WA untuk memverifikasi status WA Connected (Scan QR).';
      }
      return reply.status(400).send({
        success: false,
        message: errMsg,
      });
    }
  }
}

export const activityLogController = new ActivityLogController();
