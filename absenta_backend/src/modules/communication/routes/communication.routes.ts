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
}
