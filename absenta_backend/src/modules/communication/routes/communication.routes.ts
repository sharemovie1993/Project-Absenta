import { determineDataScope } from '@/middlewares/dataScope';
import { communicationService } from '../services/communication.service';
import { InternalThreadStatus } from '@prisma/client';

export async function communicationRoutes(fastify: any) {

  /**
   * 1. Ambil daftar percakapan aktif pengguna
   * GET /api/v1/communication
   */
  fastify.get('/', { preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;

        if (!tenantId || !userId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tidak valid.' };
        }

        const { type, category, status, search } = request.query || {};
        const threads = await communicationService.getMyThreads(tenantId, userId, {
          type,
          category,
          status,
          search
        });

        return { success: true, data: threads };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal mengambil daftar percakapan.' };
      }
    }
  });

  /**
   * 2. Ambil direktori kontak yang sah dihubungi (Terpandu Relasi Akademik)
   * GET /api/v1/communication/contacts
   */
  fastify.get('/contacts', { preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;

        if (!tenantId || !userId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tidak valid.' };
        }

        const contacts = await communicationService.getEligibleContacts(tenantId, userId);
        return { success: true, data: contacts };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal mengambil daftar kontak.' };
      }
    }
  });

  /**
   * 3. Ambil jumlah pesan belum dibaca (Unread Count)
   * GET /api/v1/communication/unread-count
   */
  fastify.get('/unread-count', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;

        if (!tenantId || !userId) {
          return { success: true, data: { unread_count: 0 } };
        }

        const count = await communicationService.getUnreadCount(tenantId, userId);
        return { success: true, data: { unread_count: count } };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal mengambil unread count.' };
      }
    }
  });

  /**
   * 3a. Ambil profil lengkap satu pengguna (dari Group Member Slide-Up -> Info)
   * GET /api/v1/communication/users/:userId/profile
   */
  fastify.get('/users/:userId/profile', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const { userId: targetUserId } = request.params;

        if (!tenantId || !targetUserId) {
          reply.status(400);
          return { success: false, message: 'Parameter permintaan tidak valid.' };
        }

        const data = await communicationService.getUserProfile(tenantId, targetUserId);
        return { success: true, data };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal mengambil profil pengguna.' };
      }
    }
  });

  /**
   * 4a. Ambil profil lengkap percakapan / grup / siswa / wali kelas & seluruh anggota
   * GET /api/v1/communication/:id/profile
   */
  fastify.get('/:id/profile', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;
        const { id: threadId } = request.params;

        if (!tenantId || !userId || !threadId) {
          reply.status(400);
          return { success: false, message: 'Parameter permintaan tidak valid.' };
        }

        const profile = await communicationService.getThreadProfile(tenantId, threadId, userId);
        return { success: true, data: profile };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal mengambil profil percakapan.' };
      }
    }
  });

  /**
   * 4. Ambil detail thread dan riwayat pesannya
   * GET /api/v1/communication/:id
   */
  fastify.get('/:id', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;
        const { id: threadId } = request.params;

        if (!tenantId || !userId || !threadId) {
          reply.status(400);
          return { success: false, message: 'Parameter permintaan tidak valid.' };
        }

        const detail = await communicationService.getThreadMessages(tenantId, threadId, userId);
        return { success: true, data: detail };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal mengambil detail pesan.' };
      }
    }
  });

  /**
   * 5. Buat percakapan baru / disposisi tugas baru
   * POST /api/v1/communication
   */
  fastify.post('/', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;
        const io = fastify.io || (fastify as any).ioApi;

        if (!tenantId || !userId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tidak valid.' };
        }

        const thread = await communicationService.createThread(tenantId, userId, request.body || {}, io);
        reply.status(201);
        return { success: true, message: 'Percakapan berhasil dibuat.', data: thread };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal membuat percakapan.' };
      }
    }
  });

  /**
   * 5b. Kirim Pesan Broadcast Massal ke Seluruh Pengguna / Guru / Siswa / Online
   * POST /api/v1/communication/broadcast
   */
  fastify.post('/broadcast', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;
        const io = fastify.io || (fastify as any).ioApi;

        if (!tenantId || !userId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tidak valid.' };
        }

        const result = await communicationService.createBroadcast(tenantId, userId, request.body || {}, io);
        reply.status(201);
        return {
          success: true,
          message: `Pesan broadcast berhasil dikirim ke ${result.recipientCount} penerima (${result.audienceLabel}).`,
          data: result,
        };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal mengirim pesan broadcast.' };
      }
    }
  });

  /**
   * 5c. Auto-Generate & Sinkronkan Grup Kelas + Grup Jabatan
   * POST /api/v1/communication/sync-groups
   */
  fastify.post('/sync-groups', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;

        if (!tenantId || !userId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tidak valid.' };
        }

        const stats = await communicationService.syncAutoGroups(tenantId, userId);
        return {
          success: true,
          message: `Sinkronisasi grup selesai: ${stats.kelasGroups} Grup Kelas & ${stats.jabatanGroups} Grup Jabatan siap digunakan.`,
          data: stats,
        };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal menyinkronkan grup otomatis.' };
      }
    }
  });

  /**
   * 6. Kirim pesan baru ke dalam thread
   * POST /api/v1/communication/:id/messages
   */
  fastify.post('/:id/messages', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;
        const { id: threadId } = request.params;
        const io = fastify.io || (fastify as any).ioApi;

        if (!tenantId || !userId || !threadId) {
          reply.status(400);
          return { success: false, message: 'Parameter permintaan tidak valid.' };
        }

        const message = await communicationService.sendMessage(tenantId, threadId, userId, request.body || {}, io);
        reply.status(201);
        return { success: true, message: 'Pesan berhasil terkirim.', data: message };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal mengirim pesan.' };
      }
    }
  });

  /**
   * 7. Update status thread / disposisi (Selesai, Ditutup, Aktif)
   * PATCH /api/v1/communication/:id/status
   */
  fastify.patch('/:id/status', {
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const userId = request.user?.id;
        const { id: threadId } = request.params;
        const { status } = request.body || {};
        const io = fastify.io || (fastify as any).ioApi;

        if (!tenantId || !userId || !threadId || !status) {
          reply.status(400);
          return { success: false, message: 'Parameter status tidak valid.' };
        }

        const updated = await communicationService.updateThreadStatus(
          tenantId, 
          threadId, 
          userId, 
          status as InternalThreadStatus, 
          io
        );
        return { success: true, message: 'Status berhasil diperbarui.', data: updated };
      } catch (err: any) {
        reply.status(400);
        return { success: false, message: err.message || 'Gagal memperbarui status.' };
      }
    }
  });

  /**
   * 8. Ambil Kredensial ICE Servers (STUN & Coturn Relay)
   * GET /api/v1/communication/ice-servers
   */
  fastify.get('/ice-servers', {
    handler: async (request: any, reply: any) => {
      try {
        const userId = request.user?.id || 'guest';
        const coturnDomain = process.env.COTURN_DOMAIN;
        const coturnSecret = process.env.COTURN_SECRET;
        const coturnPort = process.env.COTURN_PORT || '3478';
        const coturnTlsPort = process.env.COTURN_TLS_PORT || '5349';

        const iceServers: any[] = [
          { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }
        ];

        // Jika Coturn terkonfigurasi di server
        if (coturnDomain && coturnSecret) {
          const crypto = await import('crypto');
          const ttlSeconds = 86400; // 24 jam
          const timestamp = Math.floor(Date.now() / 1000) + ttlSeconds;
          const username = `${timestamp}:${userId}`;
          const credential = crypto.createHmac('sha1', coturnSecret).update(username).digest('base64');

          iceServers.push({
            urls: [
              `turn:${coturnDomain}:${coturnPort}?transport=udp`,
              `turn:${coturnDomain}:${coturnPort}?transport=tcp`,
              `turns:${coturnDomain}:${coturnTlsPort}?transport=tcp`
            ],
            username,
            credential
          });
        }

        return {
          success: true,
          data: {
            iceServers,
            coturnEnabled: Boolean(coturnDomain && coturnSecret)
          }
        };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal mengambil konfigurasi ICE.' };
      }
    }
  });

  /**
   * POST /api/v1/communication/livekit-token
   * Menerbitkan token akses LiveKit SFU (untuk rapat skala besar 100+ peserta dengan Adaptive Stream & Dynacast).
   * Mengembalikan { enabled: false } jika LiveKit Server belum dikonfigurasi agar client fallback aman ke P2P Mesh.
   */
  fastify.post('/livekit-token', {
    handler: async (request: any, reply: any) => {
      try {
        const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
        const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
        const configuredPublicUrl = (process.env.LIVEKIT_PUBLIC_URL || process.env.LIVEKIT_URL || '').trim();

        if (!apiKey || !apiSecret || !configuredPublicUrl) {
          return {
            success: true,
            data: { enabled: false }
          };
        }

        let publicUrl = configuredPublicUrl;
        if (publicUrl === 'auto') {
          const xfProto = String(request.headers['x-forwarded-proto'] || request.protocol || 'https')
            .split(',')[0]
            .trim()
            .toLowerCase();
          const host = String(request.headers['x-forwarded-host'] || request.headers.host || 'localhost');
          const wsProto = xfProto === 'https' ? 'wss' : 'ws';
          publicUrl = `${wsProto}://${host}/livekit`;
        }

        const user = request.user || {};
        const tenantId = String(user.tenantId || user.tenant_id || 'default');
        const rawRoomId = String(request.body?.roomId || 'default').replace(/\s+/g, '').toLowerCase();
        const livekitRoomName = `absenta_${tenantId}_${rawRoomId}`;
        const maxRoomsPerTenant = Number(process.env.MAX_CONCURRENT_MEETING_ROOMS_PER_TENANT || 3);
        const maxParticipantsPerRoom = Number(process.env.MAX_PARTICIPANTS_PER_ROOM || 150);

        // Mitigasi Multi-Tenant: pastikan satu tenant tidak membuka room/peserta melebihi kuota SFU
        try {
          const { getRedisConnection } = await import('@/queue/redis');
          const redis = getRedisConnection();
          if (redis && tenantId !== 'default') {
            const tenantRooms: string[] = await redis.smembers(`meeting:tenant:${tenantId}:rooms`);
            if (tenantRooms.length >= maxRoomsPerTenant && !tenantRooms.includes(rawRoomId)) {
              reply.status(429);
              return {
                success: false,
                message: `Batas ruang rapat aktif per sekolah tercapai (maks. ${maxRoomsPerTenant} ruang bersamaan).`
              };
            }
            const rawRoom = await redis.get(`meeting:room:${rawRoomId}`);
            if (rawRoom) {
              const parsed = JSON.parse(rawRoom);
              const count = Object.keys(parsed?.participants || {}).length;
              if (count >= maxParticipantsPerRoom) {
                reply.status(429);
                return {
                  success: false,
                  message: `Kapasitas ruang rapat penuh (maks. ${maxParticipantsPerRoom} peserta).`
                };
              }
            }
          }
        } catch {
          // Non-blocking bila Redis tidak tersedia
        }
        const participantIdentity = String(user.id || `guest_${Date.now()}`);
        const participantName = String(
          request.body?.participantName || user.full_name || user.name || 'Peserta'
        );
        const participantRole = String(request.body?.participantRole || user.roleName || 'GTK');

        const { AccessToken } = await import('livekit-server-sdk');
        const at = new AccessToken(apiKey, apiSecret, {
          identity: participantIdentity,
          name: participantName,
          metadata: JSON.stringify({ role: participantRole }),
          ttl: '6h'
        });

        at.addGrant({
          roomJoin: true,
          room: livekitRoomName,
          canPublish: true,
          canSubscribe: true,
          canPublishData: true
        });

        const token = await at.toJwt();
        return {
          success: true,
          data: {
            enabled: true,
            url: publicUrl,
            token,
            roomName: livekitRoomName
          }
        };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal menerbitkan token LiveKit SFU.' };
      }
    }
  });

  // ── Manajemen Meeting Sekolah (Terjadwal, Host Control, WA Invite, Notulen) ──

  /**
   * GET /api/v1/communication/meetings
   */
  fastify.get('/meetings', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tidak valid.' };
        }
        const { prisma } = await import('@/utils/prisma');
        const sessions = await prisma.meetingSession.findMany({
          where: { tenant_id: tenantId },
          orderBy: [{ scheduled_at: 'desc' }, { created_at: 'desc' }],
          take: 100,
          include: {
            _count: { select: { Messages: true } }
          }
        });

        let liveCounts: Record<string, number> = {};
        try {
          const { getRedisConnection } = await import('@/queue/redis');
          const redis = getRedisConnection();
          if (redis && sessions.length > 0) {
            const rawRooms = await redis.mget(...sessions.map((s) => `meeting:room:${s.room_id}`));
            sessions.forEach((s, idx) => {
              const raw = rawRooms[idx];
              if (raw) {
                const parsed = JSON.parse(raw);
                liveCounts[s.room_id] = Object.keys(parsed?.participants || {}).length;
              }
            });
          }
        } catch {}

        return {
          success: true,
          data: sessions.map((s) => ({
            ...s,
            message_count: s._count?.Messages || 0,
            live_participants: liveCounts[s.room_id] || 0
          }))
        };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal memuat daftar meeting.' };
      }
    }
  });

  /**
   * POST /api/v1/communication/meetings
   */
  fastify.post('/meetings', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const user = request.user || {};
        if (!tenantId || !user.id) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tidak valid.' };
        }

        const body = (request.body || {}) as {
          title?: string;
          agenda?: string;
          scheduled_at?: string | null;
          target_roles?: string[];
          notify_wa?: boolean;
        };

        const title = String(body.title || '').trim().slice(0, 150);
        if (title.length < 3) {
          reply.status(400);
          return { success: false, message: 'Judul rapat minimal 3 karakter.' };
        }

        const scheduledAt = body.scheduled_at ? new Date(body.scheduled_at) : null;
        if (scheduledAt && isNaN(scheduledAt.getTime())) {
          reply.status(400);
          return { success: false, message: 'Format jadwal rapat tidak valid.' };
        }

        const isFutureSchedule = scheduledAt && scheduledAt.getTime() > Date.now() + 60 * 1000;
        const roomId = `meet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const targetRoles = Array.isArray(body.target_roles) && body.target_roles.length > 0
          ? body.target_roles.map((r) => String(r).toUpperCase())
          : ['ALL'];

        const { prisma } = await import('@/utils/prisma');
        const created = await prisma.meetingSession.create({
          data: {
            tenant_id: tenantId,
            room_id: roomId,
            title,
            agenda: body.agenda ? String(body.agenda).trim().slice(0, 2000) : null,
            host_id: user.id,
            host_name: user.full_name || user.name || 'Host Rapat',
            status: isFutureSchedule ? 'SCHEDULED' : 'ACTIVE',
            scheduled_at: scheduledAt,
            target_roles: targetRoles,
            notify_wa: Boolean(body.notify_wa)
          }
        });

        // Kirim undangan WA secara non-blocking bila diminta
        if (body.notify_wa) {
          void (async () => {
            try {
              const { waGatewayService } = await import('@/services/wa-gateway.service');
              const [tenant, sekolah] = await Promise.all([
                prisma.tenant.findUnique({ where: { id: tenantId }, select: { subdomain: true, name: true } }),
                prisma.sekolah.findFirst({ where: { tenant_id: tenantId }, select: { nama: true } })
              ]);
              const schoolName = sekolah?.nama || tenant?.name || 'Sekolah';
              const link = tenant?.subdomain
                ? `https://${tenant.subdomain}.absenta.id/communication?meeting=${roomId}`
                : `/communication?meeting=${roomId}`;
              const waktuText = scheduledAt
                ? scheduledAt.toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' })
                : 'Sekarang (Rapat Langsung)';

              const useRoleFilter = !targetRoles.includes('ALL');
              const gurus = await prisma.guru.findMany({
                where: {
                  tenant_id: tenantId,
                  no_hp: { not: null },
                  User: {
                    status: 'ACTIVE',
                    ...(useRoleFilter
                      ? {
                          OrganizationalAssignments: {
                            some: {
                              is_active: true,
                              Position: { code: { in: targetRoles } }
                            }
                          }
                        }
                      : {})
                  }
                },
                select: { no_hp: true, nama_guru: true }
              });

              const msgLines = [
                `📢 *UNDANGAN RAPAT VIRTUAL — ${schoolName}*`,
                ``,
                `*Topik:* ${title}`,
                ...(created.agenda ? [`*Agenda:* ${created.agenda}`] : []),
                `*Waktu:* ${waktuText}`,
                `*Pemimpin Rapat:* ${created.host_name}`,
                ``,
                `Gabung melalui tautan berikut:`,
                link,
              ].join('\n');

              for (const g of gurus) {
                if (g.no_hp) {
                  await waGatewayService.sendMessageSoft(tenantId, g.no_hp, msgLines, 'meeting-invite');
                }
              }
            } catch {
              // Non-blocking
            }
          })();
        }

        return reply.status(201).send({ success: true, data: created, message: 'Rapat berhasil dibuat.' });
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal membuat rapat.' };
      }
    }
  });

  /**
   * PATCH /api/v1/communication/meetings/:id/status
   */
  fastify.patch('/meetings/:id/status', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const { id } = request.params as { id: string };
        const { status, notulen_text } = (request.body || {}) as { status?: string; notulen_text?: string };
        const cleanStatus = String(status || '').toUpperCase();
        if (!['SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED'].includes(cleanStatus)) {
          reply.status(400);
          return { success: false, message: 'Status rapat tidak valid.' };
        }

        const { prisma } = await import('@/utils/prisma');
        const existing = await prisma.meetingSession.findFirst({ where: { id, tenant_id: tenantId } });
        if (!existing) {
          reply.status(404);
          return { success: false, message: 'Rapat tidak ditemukan.' };
        }

        const updated = await prisma.meetingSession.update({
          where: { id },
          data: {
            status: cleanStatus,
            ...(cleanStatus === 'ACTIVE' ? { started_at: new Date() } : {}),
            ...(cleanStatus === 'COMPLETED' || cleanStatus === 'CANCELLED' ? { ended_at: new Date() } : {}),
            ...(notulen_text !== undefined ? { notulen_text } : {})
          }
        });

        if (cleanStatus === 'COMPLETED' || cleanStatus === 'CANCELLED') {
          try {
            const { getRedisConnection } = await import('@/queue/redis');
            const redis = getRedisConnection();
            if (redis) {
              await redis.del(`meeting:room:${existing.room_id}`);
              await redis.srem(`meeting:tenant:${tenantId}:rooms`, existing.room_id);
            }
          } catch {}
        }

        return { success: true, data: updated, message: `Status rapat diperbarui menjadi ${cleanStatus}.` };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal memperbarui status rapat.' };
      }
    }
  });

  /**
   * GET /api/v1/communication/meetings/:id/notulen
   */
  fastify.get('/meetings/:id/notulen', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const { id } = request.params as { id: string };
        const { prisma } = await import('@/utils/prisma');
        const session = await prisma.meetingSession.findFirst({
          where: { id, tenant_id: tenantId }
        });
        if (!session) {
          reply.status(404);
          return { success: false, message: 'Rapat tidak ditemukan.' };
        }
        const messages = await prisma.meetingMessage.findMany({
          where: { tenant_id: tenantId, room_id: session.room_id },
          orderBy: { created_at: 'asc' },
          take: 500
        });
        return { success: true, data: { session, messages } };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal mengambil notulen rapat.' };
      }
    }
  });

  /**
   * DELETE /api/v1/communication/meetings/:id
   */
  fastify.delete('/meetings/:id', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
        const { id } = request.params as { id: string };
        const { prisma } = await import('@/utils/prisma');
        const existing = await prisma.meetingSession.findFirst({ where: { id, tenant_id: tenantId } });
        if (!existing) {
          reply.status(404);
          return { success: false, message: 'Rapat tidak ditemukan.' };
        }
        await prisma.meetingSession.delete({ where: { id } });
        return { success: true, message: 'Data rapat berhasil dihapus.' };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err?.message || 'Gagal menghapus rapat.' };
      }
    }
  });
}
