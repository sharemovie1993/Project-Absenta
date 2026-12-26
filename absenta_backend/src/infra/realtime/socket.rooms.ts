import { isSystemSuperAdmin } from '../../utils/rbac';
import { SocketMonitor } from './socket.monitor';
import { presenceService } from './presence.service';
import { prisma } from '../../utils/prisma';
import { getRedisConnection } from '@/queue/redis';

export type AttendanceFeedBuilder = (
  tenantId: string,
  userId: string,
  roleName: string,
  params: { tanggal?: string; kelas_id?: string; guru_id?: string; siswa_id?: string }
) => Promise<any>;

export type TenantDetailProvider = {
  getTenantMetrics: (tenantId: string) => Promise<any>;
  getRecentActivities: (tenantId: string, limit: number) => Promise<any>;
  getTenantLogs: (tenantId: string, params: { page: number; limit: number }) => Promise<any>;
  getAttendanceData: (tenantId: string, params: any) => Promise<any>;
  getTenantBilling: (tenantId: string) => Promise<any>;
  getTenantUsers: (tenantId: string, page: number, limit: number) => Promise<any>;
};

const MEETING_ROOM_TTL_SEC = 6 * 3600;
const MEETING_ROOM_KEY = (roomId: string) => `meeting:room:${roomId}`;
const MEETING_TENANT_ROOMS_KEY = (tenantId: string) => `meeting:tenant:${tenantId}:rooms`;

interface ActiveMeetingRoomState {
  roomId: string;
  tenantId: string;
  roomTitle: string;
  hostName: string;
  hostRole?: string;
  startedAt: string;
  participants: Record<string, any>;
}

// Local fallback when Redis is unavailable
const activeMeetingRoomsFallback = new Map<string, ActiveMeetingRoomState>();

async function loadMeetingRoom(roomId: string): Promise<ActiveMeetingRoomState | null> {
  try {
    const redis = getRedisConnection();
    if (redis) {
      const raw = await redis.get(MEETING_ROOM_KEY(roomId));
      if (raw) return JSON.parse(raw) as ActiveMeetingRoomState;
      return null;
    }
  } catch {
    // Fallback
  }
  return activeMeetingRoomsFallback.get(roomId) || null;
}

async function saveMeetingRoom(room: ActiveMeetingRoomState): Promise<void> {
  activeMeetingRoomsFallback.set(room.roomId, room);
  try {
    const redis = getRedisConnection();
    if (redis) {
      await redis.set(MEETING_ROOM_KEY(room.roomId), JSON.stringify(room), 'EX', MEETING_ROOM_TTL_SEC);
      if (room.tenantId) {
        await redis.sadd(MEETING_TENANT_ROOMS_KEY(room.tenantId), room.roomId);
        await redis.expire(MEETING_TENANT_ROOMS_KEY(room.tenantId), MEETING_ROOM_TTL_SEC);
      }
    }
  } catch {
    // Fallback
  }
}

async function deleteMeetingRoom(roomId: string, tenantId?: string): Promise<void> {
  activeMeetingRoomsFallback.delete(roomId);
  try {
    const redis = getRedisConnection();
    if (redis) {
      await redis.del(MEETING_ROOM_KEY(roomId));
      if (tenantId) {
        await redis.srem(MEETING_TENANT_ROOMS_KEY(tenantId), roomId);
      }
    }
  } catch {
    // Fallback
  }
}

async function getActiveMeetingsForTenant(tenantId: string) {
  const list: any[] = [];
  try {
    const redis = getRedisConnection();
    if (redis && tenantId) {
      const roomIds: string[] = await redis.smembers(MEETING_TENANT_ROOMS_KEY(tenantId));
      if (roomIds.length > 0) {
        const rawRooms = await redis.mget(...roomIds.map(MEETING_ROOM_KEY));
        for (let i = 0; i < roomIds.length; i++) {
          const raw = rawRooms[i];
          if (!raw) {
            await redis.srem(MEETING_TENANT_ROOMS_KEY(tenantId), roomIds[i]).catch(() => {});
            continue;
          }
          const room = JSON.parse(raw) as ActiveMeetingRoomState;
          const parts = Object.values(room.participants || {});
          list.push({
            roomId: room.roomId,
            roomTitle: room.roomTitle,
            hostName: room.hostName,
            hostRole: room.hostRole,
            startedAt: room.startedAt,
            participantCount: parts.length,
            participants: parts,
          });
        }
        return list;
      }
      return [];
    }
  } catch {
    // Fallback
  }
  activeMeetingRoomsFallback.forEach((room) => {
    if (!room.tenantId || room.tenantId === tenantId) {
      const parts = Object.values(room.participants || {});
      list.push({
        roomId: room.roomId,
        roomTitle: room.roomTitle,
        hostName: room.hostName,
        hostRole: room.hostRole,
        startedAt: room.startedAt,
        participantCount: parts.length,
        participants: parts,
      });
    }
  });
  return list;
}

// Rate limiter ringan per-user untuk mencegah spam panggilan / flooding FCM (maks 6 panggilan / 30 detik)
const callInitiateRateMap = new Map<string, { count: number; resetAt: number }>();
const CALL_RATE_WINDOW_MS = 30_000;
const CALL_RATE_MAX = 6;
const MAX_SIGNAL_PAYLOAD_BYTES = 65_536; // 64 KB guard untuk SDP/ICE

function isCallRateLimited(userId: string): boolean {
  const now = Date.now();
  const entry = callInitiateRateMap.get(userId);
  if (!entry || now > entry.resetAt) {
    callInitiateRateMap.set(userId, { count: 1, resetAt: now + CALL_RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > CALL_RATE_MAX;
}

export function registerWebRTCSignaling(socket: any, io: any, fastify: any, ioAlt?: any) {
  const user = socket.data.user || {};
  const tenantId = String(user.tenantId || '');

  // Helper broadcast ke room user di semua namespace Socket.IO (baik `/` maupun `/api`)
  const emitToUser = (targetUserId: string, event: string, payload: any) => {
    if (!targetUserId) return;
    const room = `user:${targetUserId}`;
    if (io) io.to(room).emit(event, payload);
    if (ioAlt && ioAlt !== io) ioAlt.to(room).emit(event, payload);
  };

  // 0. Kirim daftar meeting aktif saat diminta
  socket.on('meeting:get_active_list', async () => {
    const list = await getActiveMeetingsForTenant(tenantId);
    socket.emit('meeting:active_list_update', list);
  });

  // 1. Inisiasi Panggilan
  socket.on('call:initiate', async (data: {
    callId: string;
    targetUserId: string;
    threadId?: string;
    callType: 'AUDIO' | 'VIDEO';
    offer: any;
    callerName?: string;
    callerRole?: string;
    callerAvatar?: string;
  }) => {
    try {
      if (!data?.targetUserId || !data?.callId || !user?.id) return;

      // Guard 1: Cegah panggilan ke diri sendiri
      if (String(data.targetUserId) === String(user.id)) {
        socket.emit('call:rejected', { callId: data.callId, reason: 'Tidak dapat memanggil akun sendiri' });
        return;
      }

      // Guard 2: Rate-limit anti-spam panggilan & FCM flooding
      if (isCallRateLimited(String(user.id))) {
        socket.emit('call:rejected', { callId: data.callId, reason: 'Terlalu banyak percobaan panggilan. Tunggu sebentar.' });
        return;
      }

      // Guard 3: Validasi ukuran SDP offer (anti-DoS payload raksasa)
      const offerSize = data.offer ? JSON.stringify(data.offer).length : 0;
      if (offerSize > MAX_SIGNAL_PAYLOAD_BYTES) {
        socket.emit('call:rejected', { callId: data.callId, reason: 'Payload panggilan tidak valid' });
        return;
      }

      // Guard 4: Isolasi Multi-Tenant (kecuali SUPERADMIN) — pastikan target berada di sekolah yang sama
      if (tenantId && !isSystemSuperAdmin(user.roleName)) {
        const targetRow = await prisma.user.findUnique({
          where: { id: String(data.targetUserId) },
          select: { id: true, tenant_id: true, status: true },
        }).catch(() => null);
        const targetStatus = String(targetRow?.status || '').toUpperCase();
        if (!targetRow || targetStatus === 'INACTIVE' || targetStatus === 'SUSPENDED' || (targetRow.tenant_id && targetRow.tenant_id !== tenantId)) {
          socket.emit('call:rejected', { callId: data.callId, reason: 'Kontak tujuan tidak ditemukan atau tidak aktif' });
          return;
        }
      }

      const safeCallType: 'AUDIO' | 'VIDEO' = data.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO';
      const callerName = String(data.callerName || user.full_name || user.name || 'Penelepon').trim().slice(0, 80);
      const callerRole = String(data.callerRole || user.roleName || 'GTK').trim().slice(0, 40);

      const incomingPayload = {
        callId: String(data.callId).slice(0, 80),
        callerId: user.id,
        callerName,
        callerRole,
        callerAvatar: data.callerAvatar || user.avatar,
        callType: safeCallType,
        offer: data.offer,
        threadId: data.threadId,
        initiatedAt: Date.now(),
      };

      socket.data.activeCall = {
        callId: incomingPayload.callId,
        peerUserId: data.targetUserId,
        threadId: data.threadId,
        callType: safeCallType,
      };

      emitToUser(data.targetUserId, 'call:incoming', incomingPayload);

      // Simpan offer panggilan sementara di Redis (45 detik) + kirim FCM Data-Only High-Priority
      // agar HP Android penerima yang terkunci / app mati tetap berdering layar penuh & bisa langsung Angkat
      (async () => {
        try {
          const { cacheService } = await import('@/utils/cache.service');
          await cacheService.set(`call:pending:${data.targetUserId}`, incomingPayload, 45);
          const { fcmService } = await import('@/modules/notification/services/fcm.service');
          await fcmService.sendDataOnlyToUser(data.targetUserId, {
            type: 'INCOMING_CALL',
            callId: String(data.callId),
            callerId: String(user.id),
            callerName: String(callerName).slice(0, 80),
            callerRole: String(callerRole).slice(0, 40),
            callType: String(data.callType || 'AUDIO'),
            threadId: String(data.threadId || ''),
          });
        } catch {}
      })();

      console.log(`[WebRTC] Call initiated from ${user.id} to ${data.targetUserId} (callId=${data.callId}, type=${data.callType})`);
      fastify.log.info(`[WebRTC] Call initiated from ${user.id} to ${data.targetUserId} (type: ${data.callType})`);
    } catch (err: any) {
      fastify.log.error(`[WebRTC] Error initiating call: ${err.message}`);
    }
  });

  // 1b. Klaim panggilan masuk yang tertunda saat Android bangun dari Full-Screen Incoming Call
  socket.on('call:claim_pending', async (data?: { callId?: string; autoAccept?: boolean }) => {
    try {
      const { cacheService } = await import('@/utils/cache.service');
      const key = `call:pending:${user.id}`;
      const pending = await cacheService.get<any>(key);
      if (!pending) {
        console.log(`[WebRTC] call:claim_pending MISS for user=${user.id} callId=${data?.callId || ''}`);
        return;
      }
      if (data?.callId && pending.callId !== data.callId) return;
      // Jangan langsung hapus sebelum call:accepted agar retry tidak gagal; cukup kembalikan offer-nya
      console.log(`[WebRTC] call:claim_pending HIT for user=${user.id} callId=${pending.callId}`);
      socket.emit('call:incoming', {
        ...pending,
        autoAccept: Boolean(data?.autoAccept),
      });
    } catch {}
  });

  // 2. Jawaban Panggilan (Accepted)
  socket.on('call:accepted', (data: {
    callId: string;
    targetUserId: string;
    answer: any;
  }) => {
    if (!data?.targetUserId || !data?.answer) return;
    socket.data.activeCall = {
      callId: data.callId,
      peerUserId: data.targetUserId,
    };
    emitToUser(data.targetUserId, 'call:accepted', {
      callId: data.callId,
      answer: data.answer,
      calleeId: user.id
    });
    (async () => {
      try {
        const { cacheService } = await import('@/utils/cache.service');
        await cacheService.delete(`call:pending:${user.id}`).catch(() => {});
        // Otomatis tutup notifikasi heads-up / layar dering di HP penerima begitu panggilan diangkat
        const { fcmService } = await import('@/modules/notification/services/fcm.service');
        await fcmService.sendDataOnlyToUser(
          user.id,
          { type: 'CALL_CANCELLED', callId: String(data.callId || '') },
          15_000
        );
      } catch {}
    })();
    console.log(`[WebRTC] Call ${data.callId} accepted by ${user.id} -> forwarded to ${data.targetUserId}`);
    fastify.log.info(`[WebRTC] Call ${data.callId} accepted by ${user.id}`);
  });

  // 3. Panggilan Ditolak / Sibuk (Rejected)
  socket.on('call:rejected', (data: {
    callId: string;
    targetUserId: string;
    reason?: string;
  }) => {
    if (!data?.targetUserId) return;
    socket.data.activeCall = null;
    emitToUser(data.targetUserId, 'call:rejected', {
      callId: data.callId,
      reason: data.reason || 'Panggilan ditolak',
      byUserId: user.id
    });
    emitToUser(user.id, 'call:ended', {
      callId: data.callId,
      durationSeconds: 0,
      byUserId: user.id
    });
    (async () => {
      try {
        const { cacheService } = await import('@/utils/cache.service');
        await cacheService.delete(`call:pending:${user.id}`).catch(() => {});
        await cacheService.delete(`call:pending:${data.targetUserId}`).catch(() => {});
      } catch {}
    })();
    fastify.log.info(`[WebRTC] Call ${data.callId} rejected by ${user.id}`);
  });

  // 4. Pertukaran ICE Candidate (NAT / Firewall Traversal)
  socket.on('call:ice_candidate', (data: {
    callId: string;
    targetUserId: string;
    candidate: any;
  }) => {
    if (!data?.targetUserId || !data?.candidate) return;
    emitToUser(data.targetUserId, 'call:ice_candidate', {
      callId: data.callId,
      candidate: data.candidate,
      fromUserId: user.id
    });
  });

  // 4b. Sinkronisasi status kamera/mikrofon (agar saat 1 sisi matikan kamera, layar lawan langsung tampil avatar bukan freeze frame)
  socket.on('call:media_state', (data: {
    callId?: string;
    targetUserId: string;
    isAudioMuted?: boolean;
    isVideoDisabled?: boolean;
  }) => {
    if (!data?.targetUserId) return;
    emitToUser(data.targetUserId, 'call:media_state', {
      callId: data.callId || '',
      isAudioMuted: Boolean(data.isAudioMuted),
      isVideoDisabled: Boolean(data.isVideoDisabled),
      byUserId: user.id,
    });
  });

  // 5. Panggilan Selesai / Ditutup (Ended)
  socket.on('call:ended', async (data: {
    callId: string;
    targetUserId: string;
    durationSeconds?: number;
    threadId?: string;
    callType?: 'AUDIO' | 'VIDEO';
  }) => {
    const activeCallMeta = socket.data.activeCall;
    const resolvedTargetId = data?.targetUserId || activeCallMeta?.peerUserId;
    const resolvedCallId = data?.callId || activeCallMeta?.callId || '';
    socket.data.activeCall = null;

    if (!resolvedTargetId) return;
    const endPayload = {
      callId: resolvedCallId,
      durationSeconds: data?.durationSeconds || 0,
      byUserId: user.id,
    };
    // Kirim ke lawan bicara DAN semua tab/perangkat pengirim agar tidak ada sisi yang stale
    emitToUser(resolvedTargetId, 'call:ended', endPayload);
    emitToUser(user.id, 'call:ended', endPayload);
    console.log(`[WebRTC] Call ${resolvedCallId} ended by ${user.id} -> synced to ${resolvedTargetId}`);

    // Hentikan dering di HP Android penerima jika penelepon membatalkan sebelum diangkat
    (async () => {
      try {
        const { cacheService } = await import('@/utils/cache.service');
        await cacheService.delete(`call:pending:${user.id}`).catch(() => {});
        await cacheService.delete(`call:pending:${resolvedTargetId}`).catch(() => {});
        const { fcmService } = await import('@/modules/notification/services/fcm.service');
        await fcmService.sendDataOnlyToUser(
          resolvedTargetId,
          { type: 'CALL_CANCELLED', callId: String(resolvedCallId) },
          15_000
        );
      } catch {}
    })();

    // Logging ke Database Chat jika threadId ada
    if (data.threadId && user.tenantId) {
      try {
        const durationSec = data.durationSeconds || 0;
        const mins = Math.floor(durationSec / 60);
        const secs = durationSec % 60;
        const durStr = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        const icon = data.callType === 'VIDEO' ? '📹' : '📞';
        const typeStr = data.callType === 'VIDEO' ? 'Panggilan Video' : 'Panggilan Suara';

        await (prisma as any).internalMessage.create({
          data: {
            tenant_id: user.tenantId,
            thread_id: data.threadId,
            sender_id: user.id,
            content: `${icon} ${typeStr} Selesai (${durStr})`,
            is_system_event: true
          }
        });
      } catch (logErr: any) {
        fastify.log.warn(`[WebRTC] Failed to log call history: ${logErr.message}`);
      }
    }
    fastify.log.info(`[WebRTC] Call ${data.callId} ended by ${user.id} (duration: ${data.durationSeconds}s)`);
  });

  // 5b. Auto-akhiri panggilan di sisi lawan jika tab ditutup / aplikasi mati mendadak saat menelepon
  socket.on('disconnect', () => {
    const activeCallMeta = socket.data.activeCall;
    if (!activeCallMeta?.peerUserId) return;
    socket.data.activeCall = null;
    const { callId: droppedCallId, peerUserId } = activeCallMeta;

    setTimeout(async () => {
      try {
        const room = `user:${user.id}`;
        const socketsMain = io ? await io.in(room).fetchSockets().catch(() => []) : [];
        const socketsAlt = ioAlt && ioAlt !== io ? await ioAlt.in(room).fetchSockets().catch(() => []) : [];
        if (socketsMain.length + socketsAlt.length > 0) return;

        emitToUser(peerUserId, 'call:ended', {
          callId: droppedCallId || '',
          durationSeconds: 0,
          byUserId: user.id,
          reason: 'disconnect',
        });
        const { cacheService } = await import('@/utils/cache.service');
        await cacheService.delete(`call:pending:${peerUserId}`).catch(() => {});
        const { fcmService } = await import('@/modules/notification/services/fcm.service');
        await fcmService.sendDataOnlyToUser(
          peerUserId,
          { type: 'CALL_CANCELLED', callId: String(droppedCallId || '') },
          15_000
        );
        console.log(`[WebRTC] Auto-ended stale call ${droppedCallId} after ${user.id} disconnected -> notified ${peerUserId}`);
      } catch {}
    }, 3000);
  });

  // ── 6. Virtual Meeting Room Multi-Participant WebRTC Signaling ──
  socket.on('meeting:join', async (data: {
    roomId: string;
    roomTitle?: string;
    participantInfo?: { name: string; role?: string; avatar?: string };
  }) => {
    if (!data?.roomId) return;
    const cleanRoomId = data.roomId.replace(/\s+/g, '').toLowerCase();
    const meetingRoom = `meeting:${cleanRoomId}`;
    socket.join(meetingRoom);
    socket.data.activeMeetingRoomId = cleanRoomId;

    const participant = {
      userId: user.id,
      name: data.participantInfo?.name || user.full_name || user.name || 'Peserta',
      role: data.participantInfo?.role || user.roleName || 'GTK',
      avatar: data.participantInfo?.avatar || user.avatar
    };

    let room = await loadMeetingRoom(cleanRoomId);
    if (!room) {
      room = {
        roomId: cleanRoomId,
        tenantId,
        roomTitle: data.roomTitle || 'Rapat Koordinasi KBM',
        hostName: participant.name,
        hostRole: participant.role,
        startedAt: new Date().toISOString(),
        participants: {}
      };
    }

    // Send existing peers in this room back to the new participant
    const existingPeers = Object.values(room.participants || {}).filter((p: any) => p.userId !== user.id);
    socket.emit('meeting:room_state', { peers: existingPeers });

    // Store new participant in shared Redis state
    room.participants[user.id] = participant;
    await saveMeetingRoom(room);

    // Broadcast ke peserta lain di ruangan
    socket.to(meetingRoom).emit('meeting:peer_joined', participant);

    // Database persistence: Sync session and load history for late joiner
    if (tenantId) {
      prisma.meetingSession.findFirst({
        where: { tenant_id: tenantId, room_id: cleanRoomId }
      }).then(async (existingSession) => {
        if (!existingSession) {
          await prisma.meetingSession.create({
            data: {
              tenant_id: tenantId,
              room_id: cleanRoomId,
              title: data.roomTitle || 'Rapat Koordinasi KBM',
              host_id: user.id,
              host_name: participant.name,
              status: 'ACTIVE'
            }
          });
        }

        // Fetch previous chat history and send to joiner
        const msgs = await prisma.meetingMessage.findMany({
          where: { tenant_id: tenantId, room_id: cleanRoomId },
          orderBy: { created_at: 'asc' },
          take: 100
        });

        if (msgs && msgs.length > 0) {
          socket.emit('meeting:chat_history', msgs.map((m) => ({
            senderId: m.sender_id,
            sender: m.sender_name,
            role: m.sender_role || 'Peserta',
            text: m.message,
            time: new Date(m.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          })));
        }
      }).catch((err) => {
        fastify.log.warn(`[Meeting DB] Sync error: ${err.message}`);
      });
    }

    // Broadcast daftar meeting aktif ke seluruh tenant
    if (tenantId) {
      const list = await getActiveMeetingsForTenant(tenantId);
      io.to(`tenant:${tenantId}`).emit('meeting:active_list_update', list);
    }
    fastify.log.info(`[Meeting] User ${user.id} (${participant.name}) joined ${meetingRoom}. Total peers: ${Object.keys(room.participants).length}`);
  });

  socket.on('meeting:offer', (data: {
    targetUserId: string;
    roomId: string;
    offer: any;
  }) => {
    if (!data?.targetUserId || !data?.offer) return;
    io.to(`user:${data.targetUserId}`).emit('meeting:offer', {
      fromUserId: user.id,
      roomId: data.roomId,
      offer: data.offer,
      senderInfo: {
        name: user.full_name || user.name || 'Peserta',
        role: user.roleName || 'GTK',
        avatar: user.avatar
      }
    });
  });

  socket.on('meeting:answer', (data: {
    targetUserId: string;
    roomId: string;
    answer: any;
  }) => {
    if (!data?.targetUserId || !data?.answer) return;
    io.to(`user:${data.targetUserId}`).emit('meeting:answer', {
      fromUserId: user.id,
      roomId: data.roomId,
      answer: data.answer
    });
  });

  socket.on('meeting:ice_candidate', (data: {
    targetUserId: string;
    roomId: string;
    candidate: any;
  }) => {
    if (!data?.targetUserId || !data?.candidate) return;
    io.to(`user:${data.targetUserId}`).emit('meeting:ice_candidate', {
      fromUserId: user.id,
      roomId: data.roomId,
      candidate: data.candidate
    });
  });

  socket.on('meeting:chat', (data: {
    roomId: string;
    text: string;
    senderName?: string;
    senderRole?: string;
    time?: string;
  }) => {
    if (!data?.roomId || !data?.text) return;
    const cleanRoomId = data.roomId.replace(/\s+/g, '').toLowerCase();
    const senderName = data.senderName || user.full_name || user.name || (user as any).username || 'Peserta';
    const senderRole = data.senderRole || user.roleName || 'Peserta Rapat';
    const currentTime = data.time || new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    // Persist chat message to PostgreSQL database
    if (tenantId) {
      prisma.meetingMessage.create({
        data: {
          tenant_id: tenantId,
          room_id: cleanRoomId,
          sender_id: user.id,
          sender_name: senderName,
          sender_role: senderRole,
          message: data.text
        }
      }).catch((err) => {
        fastify.log.warn(`[Meeting DB] Message persist error: ${err.message}`);
      });
    }

    io.to(`meeting:${cleanRoomId}`).emit('meeting:chat', {
      senderId: user.id,
      sender: senderName,
      role: senderRole,
      text: data.text,
      time: currentTime
    });
  });

  socket.on('meeting:reaction', (data: { roomId: string; emoji: string }) => {
    if (!data?.roomId || !data?.emoji) return;
    const cleanRoomId = data.roomId.replace(/\s+/g, '').toLowerCase();
    io.to(`meeting:${cleanRoomId}`).emit('meeting:reaction', {
      emoji: data.emoji,
      userId: user.id,
      userName: user.full_name || user.name || 'Peserta'
    });
  });

  socket.on('meeting:raise_hand', (data: { roomId: string; isRaised: boolean }) => {
    if (!data?.roomId) return;
    const cleanRoomId = data.roomId.replace(/\s+/g, '').toLowerCase();
    io.to(`meeting:${cleanRoomId}`).emit('meeting:raise_hand', {
      userId: user.id,
      isRaised: data.isRaised
    });
  });

  socket.on('meeting:mute_all', (data: { roomId: string }) => {
    if (!data?.roomId) return;
    const cleanRoomId = data.roomId.replace(/\s+/g, '').toLowerCase();
    socket.to(`meeting:${cleanRoomId}`).emit('meeting:mute_all', {
      byUserId: user.id
    });
  });

  socket.on('meeting:save_notulen', async (payload: any) => {
    if (!payload?.roomId) return;
    const cleanRoomId = String(payload.roomId).replace(/\s+/g, '').toLowerCase();
    try {
      if (tenantId) {
        const existing = await prisma.meetingSession.findFirst({
          where: { tenant_id: tenantId, room_id: cleanRoomId }
        });
        if (existing) {
          await prisma.meetingSession.update({
            where: { id: existing.id },
            data: {
              status: 'COMPLETED',
              ended_at: new Date()
            }
          });
        } else {
          await prisma.meetingSession.create({
            data: {
              tenant_id: tenantId,
              room_id: cleanRoomId,
              title: payload.roomTitle || 'Rapat Koordinasi',
              host_id: user.id,
              host_name: payload.hostName || user.full_name || 'Host',
              status: 'COMPLETED',
              ended_at: new Date()
            }
          });
        }
      }
      socket.emit('meeting:notulen_saved', { success: true, roomId: cleanRoomId });
    } catch (err: any) {
      fastify.log.warn(`[Meeting Notulen DB] Failed to save: ${err.message}`);
      socket.emit('meeting:notulen_saved', { success: false, error: err.message });
    }
  });

  const leaveMeetingRoom = async (cleanRoomId: string) => {
    const meetingRoom = `meeting:${cleanRoomId}`;
    socket.leave(meetingRoom);
    if (socket.data.activeMeetingRoomId === cleanRoomId) {
      socket.data.activeMeetingRoomId = undefined;
    }

    const room = await loadMeetingRoom(cleanRoomId);
    if (room && room.participants && room.participants[user.id]) {
      delete room.participants[user.id];
      if (Object.keys(room.participants).length === 0) {
        await deleteMeetingRoom(cleanRoomId, room.tenantId || tenantId);
      } else {
        await saveMeetingRoom(room);
      }
    }

    socket.to(meetingRoom).emit('meeting:peer_left', { userId: user.id });

    // Update tenant active meeting list
    if (tenantId) {
      const list = await getActiveMeetingsForTenant(tenantId);
      io.to(`tenant:${tenantId}`).emit('meeting:active_list_update', list);
    }
    fastify.log.info(`[Meeting] User ${user.id} left ${meetingRoom}`);
  };

  socket.on('meeting:leave', async (data: { roomId: string }) => {
    if (!data?.roomId) return;
    const cleanRoomId = data.roomId.replace(/\s+/g, '').toLowerCase();
    await leaveMeetingRoom(cleanRoomId);
  });

  socket.on('disconnect', () => {
    if (socket.data.activeMeetingRoomId) {
      void leaveMeetingRoom(socket.data.activeMeetingRoomId);
    }
  });
}

export function setupSocketRooms(
  io: any,
  ioApi: any,
  fastify: any,
  opts?: { buildAttendanceFeed?: AttendanceFeedBuilder; tenantDetailProvider?: TenantDetailProvider }
) {
  const monitor = SocketMonitor.getInstance();

  io.on('connection', (socket: any) => {
    const transport = (socket.conn as any)?.transport?.name || '';
    const user = socket.data.user || {};
    const tenantId = String(user.tenantId || '');
    
    // Monitor & Limit Check
    try {
      if (tenantId) monitor.onConnect(socket, tenantId);
    } catch (err: any) {
      fastify.log.warn(`[WS] Connection rejected: ${err.message}`);
      socket.disconnect(true);
      return;
    }

    fastify.log.info(`[WS] Connected transport=${transport} userId=${String(user.id || '')} tenantId=${tenantId} roleName=${String(user.roleName || '')}`);
    if (user.roleName === 'PARENT') {
      socket.join(`tenant:${user.tenantId}`);
      socket.join(`role:${user.roleName}`);
      socket.join(`user:${user.id}`); // Direct parent notifications
      
      // Join rooms for all linked students
      if (user.activeStudents && Array.isArray(user.activeStudents)) {
        user.activeStudents.forEach((studentId: string) => {
           socket.join(`siswa:${studentId}`);
           console.log(`[WS] Parent ${user.id} joined siswa:${studentId}`);
        });
      }
    } else {
      // Regular User (Guru, Admin, Siswa)
      socket.join(`tenant:${user.tenantId}`);
      socket.join(`role:${user.roleName}`);
      socket.join(`user:${user.id}`);
    }

    // Register to Realtime Presence Engine
    if (user.id && tenantId) {
      presenceService.registerConnection(socket, user);
    }

    socket.on('presence:get_summary', () => {
      if (tenantId) {
        socket.emit('presence:summary', presenceService.getTenantSummary(tenantId));
      }
    });

    socket.on('presence:touch', () => {
      if (tenantId && user.id) {
        presenceService.touchUser(tenantId, String(user.id));
      }
    });

    let lastParams: { tanggal?: string; kelas_id?: string; guru_id?: string; siswa_id?: string } = {};
    const emitFeed = async () => {
      try {
        if (!opts?.buildAttendanceFeed) return;
        const feed = await opts.buildAttendanceFeed(String(user.tenantId), String(user.id), String(user.roleName), lastParams);
        socket.emit('attendance_feed_update', feed);
      } catch {}
    };

    socket.on('attendance_feed_subscribe', async (params: any) => {
      lastParams = params || {};
      (socket.data as any).lastFeedParams = lastParams;
      await emitFeed();
    });

    socket.on('join_tenant', async (tenantId: string) => {
      try {
        const isSysSA = isSystemSuperAdmin(user.roleName, user.tenantId);
        const targetTenant = isSysSA ? tenantId : user.tenantId;
        if (!targetTenant) return;
        const targetRoom = `tenant:${targetTenant}`;
    const rooms = Array.from(socket.rooms.values());
    rooms.forEach((r) => { const name = String(r); if (name.startsWith('tenant:')) socket.leave(name); });
        socket.join(targetRoom);
        (socket.data as any).joinedTenantId = targetTenant;
      } catch {}
    });

    socket.on('join_self', () => {
       if (user.id) {
         socket.join(`user:${user.id}`);
         fastify.log.info(`[WS] User ${user.id} joined self room manually`);
       }
    });

    // ── Lightweight Ping/Pong untuk pengukuran latensi real-time (seperti indikator ML) ──
    // Payload: timestamp (number) dari client, dikembalikan langsung tanpa proses apapun.
    // PRIMARY : ack callback — RTT paling akurat
    // FALLBACK: emit 's:pong' biasa — aman untuk proxy/nginx yang strip ack
    socket.on('c:ping', (t0: number, ack: (t: number) => void) => {
      if (typeof ack === 'function') ack(t0);
      // Selalu emit s:pong sebagai fallback agar klien yang tidak menerima ack tetap dapat pong
      socket.emit('s:pong', t0);
    });

    socket.on('infra_monitoring_subscribe', () => {
      const isSysSA = isSystemSuperAdmin(user.roleName, user.tenantId);
      if (!isSysSA) {
        fastify.log.warn(`[WS] Unauthorized infra monitoring subscribe attempt by userId=${user.id}`);
        return;
      }
      socket.join('infra:monitoring');
      fastify.log.info(`[WS] User ${user.id} joined infra:monitoring room`);
      // InfraMonitoringBroadcaster.getInstance().start(io);
    });

    socket.on('infra_monitoring_unsubscribe', () => {
      socket.leave('infra:monitoring');
      fastify.log.info(`[WS] User ${user.id} left infra:monitoring room`);
    });

    socket.on('tenant_update_request', async (payload: any) => {
      try {
        if (!opts?.tenantDetailProvider) return;
        const isSysSA = isSystemSuperAdmin(user.roleName, user.tenantId);
        const targetTenant = (isSysSA && payload?.tenantId) ? String(payload.tenantId) : String(user.tenantId || '');
        if (!targetTenant) return;
        const targetRoom = `tenant:${targetTenant}`;
        const type = String(payload?.type || 'all');
        const tasks: Array<Promise<void>> = [];
        const emitToRoom = (event: string, data: any) => { io.to(targetRoom).emit(event, data); };
        if (type === 'all' || type === 'metrics') {
          tasks.push(opts.tenantDetailProvider.getTenantMetrics(targetTenant).then((data) => emitToRoom('tenant_metrics_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'activities') {
          tasks.push(opts.tenantDetailProvider.getRecentActivities(targetTenant, 10).then((res: any) => emitToRoom('tenant_activities_update', Array.isArray(res?.data) ? res.data : res)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'logs') {
          tasks.push(opts.tenantDetailProvider.getTenantLogs(targetTenant, { page: 1, limit: 20 }).then((data) => emitToRoom('tenant_logs_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'attendance') {
          tasks.push(opts.tenantDetailProvider.getAttendanceData(targetTenant, { period: 'weekly' }).then((data) => emitToRoom('tenant_attendance_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'billing') {
          tasks.push(opts.tenantDetailProvider.getTenantBilling(targetTenant).then((data) => emitToRoom('tenant_billing_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'users') {
          tasks.push(opts.tenantDetailProvider.getTenantUsers(targetTenant, 1, 50).then((data) => emitToRoom('tenant_users_update', data)).catch(() => Promise.resolve()));
        }
        await Promise.all(tasks);
      } catch {}
    });

    socket.on('disconnect', (reason: any) => {
      monitor.onDisconnect(socket, tenantId);
      presenceService.unregisterConnection(socket.id, tenantId, user.id);
      fastify.log.warn(`[WS] Disconnected userId=${String(user.id || '')} tenantId=${String(user.tenantId || '')} reason=${String(reason || '')}`);
    });

    // ── WebRTC Production Calling Signaling ──
    registerWebRTCSignaling(socket, io, fastify, ioApi);
  });

  ioApi.on('connection', (socket: any) => {
    const transport = (socket.conn as any)?.transport?.name || '';
    const user = socket.data.user || {};
    const tenantId = String(user.tenantId || '');

    // Monitor & Limit Check
    try {
      if (tenantId) monitor.onConnect(socket, tenantId);
    } catch (err: any) {
      fastify.log.warn(`[WS] Connection rejected: ${err.message}`);
      socket.disconnect(true);
      return;
    }

    fastify.log.info(`[WS] Connected transport=${transport} userId=${String(user.id || '')} tenantId=${tenantId} roleName=${String(user.roleName || '')}`);
    if (user.roleName === 'PARENT') {
      socket.join(`tenant:${user.tenantId}`);
      socket.join(`role:${user.roleName}`);
      socket.join(`user:${user.id}`); // Direct parent notifications
      
      // Join rooms for all linked students
      if (user.activeStudents && Array.isArray(user.activeStudents)) {
        user.activeStudents.forEach((student: any) => {
           const studentId = typeof student === 'string' ? student : student?.siswa_id;
           if (!studentId) return;
           socket.join(`siswa:${studentId}`);
           console.log(`[WS] Parent ${user.id} joined siswa:${studentId}`);
        });
      }
    } else {
      // Regular User (Guru, Admin, Siswa)
      socket.join(`tenant:${user.tenantId}`);
      socket.join(`role:${user.roleName}`);
      socket.join(`user:${user.id}`);
    }

    // Register to Realtime Presence Engine
    if (user.id && tenantId) {
      presenceService.registerConnection(socket, user);
    }

    socket.on('presence:get_summary', () => {
      if (tenantId) {
        socket.emit('presence:summary', presenceService.getTenantSummary(tenantId));
      }
    });

    socket.on('presence:touch', () => {
      if (tenantId && user.id) {
        presenceService.touchUser(tenantId, String(user.id));
      }
    });

    let lastParams: { tanggal?: string; kelas_id?: string; guru_id?: string; siswa_id?: string } = {};

    const emitFeed = async () => {
      try {
        if (!opts?.buildAttendanceFeed) return;
        const feed = await opts.buildAttendanceFeed(String(user.tenantId), String(user.id), String(user.roleName), lastParams);
        socket.emit('attendance_feed_update', feed);
      } catch {}
    };

    socket.on('attendance_feed_subscribe', async (params: any) => {
      lastParams = params || {};
      (socket.data as any).lastFeedParams = lastParams;
      await emitFeed();
    });

    socket.on('join_tenant', async (tenantId: string) => {
      try {
        const isSysSA = isSystemSuperAdmin(user.roleName, user.tenantId);
        const targetTenant = isSysSA ? tenantId : user.tenantId;
        if (!targetTenant) return;
        const targetRoom = `tenant:${targetTenant}`;
    const rooms = Array.from(socket.rooms.values());
    rooms.forEach((r) => { const name = String(r); if (name.startsWith('tenant:')) socket.leave(name); });
        socket.join(targetRoom);
        (socket.data as any).joinedTenantId = targetTenant;
      } catch {}
    });

    socket.on('join_self', () => {
       if (user.id) {
         socket.join(`user:${user.id}`);
         fastify.log.info(`[WS] User ${user.id} joined self room manually`);
       }
    });

    // ── Lightweight Ping/Pong untuk pengukuran latensi real-time (seperti indikator ML) ──
    // Payload: timestamp (number) dari client, dikembalikan langsung tanpa proses apapun.
    // PRIMARY : ack callback — RTT paling akurat
    // FALLBACK: emit 's:pong' biasa — aman untuk proxy/nginx yang strip ack
    socket.on('c:ping', (t0: number, ack: (t: number) => void) => {
      if (typeof ack === 'function') ack(t0);
      // Selalu emit s:pong sebagai fallback agar klien yang tidak menerima ack tetap dapat pong
      socket.emit('s:pong', t0);
    });

    socket.on('infra_monitoring_subscribe', () => {
      const isSysSA = isSystemSuperAdmin(user.roleName, user.tenantId);
      if (!isSysSA) {
        fastify.log.warn(`[WS] Unauthorized infra monitoring subscribe attempt by userId=${user.id}`);
        return;
      }
      socket.join('infra:monitoring');
      fastify.log.info(`[WS] User ${user.id} joined infra:monitoring room`);
      // InfraMonitoringBroadcaster.getInstance().start(ioApi);
    });

    socket.on('infra_monitoring_unsubscribe', () => {
      socket.leave('infra:monitoring');
      fastify.log.info(`[WS] User ${user.id} left infra:monitoring room`);
    });

    // ── Easy Tunnel Live Telemetry WebSocket Subscription ──
    socket.on('easytunnel:subscribe', (payload?: { slug?: string }) => {
      socket.join('easytunnel:telemetry');
      fastify.log.info(`[WS] User ${user.id} joined easytunnel:telemetry room`);
      try {
        const { getStatsForSlug } = require('../../middlewares/accessSourceMiddleware');
        const targetSlug = payload?.slug || 'smkn1pld';
        const liveStats = getStatsForSlug(targetSlug);
        socket.emit('easytunnel:telemetry_update', {
          slug: targetSlug,
          timestamp: new Date().toISOString(),
          time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          lanMs: liveStats.localAvgMs || 2.4,
          vpnMs: liveStats.publicAvgMs || 28.1,
          localHits: liveStats.localHits || 0,
          publicHits: liveStats.publicHits || 0,
          isLiveSnapshot: true
        });
      } catch (err: any) {
        fastify.log.error(`[WS] Failed to send initial easytunnel telemetry: ${err.message}`);
      }
    });

    socket.on('easytunnel:unsubscribe', () => {
      socket.leave('easytunnel:telemetry');
      fastify.log.info(`[WS] User ${user.id} left easytunnel:telemetry room`);
    });

    socket.on('tenant_update_request', async (payload: any) => {
      try {
        if (!opts?.tenantDetailProvider) return;
        const isSysSA = isSystemSuperAdmin(user.roleName, user.tenantId);
        const targetTenant = (isSysSA && payload?.tenantId) ? String(payload.tenantId) : String(user.tenantId || '');
        if (!targetTenant) return;
        const targetRoom = `tenant:${targetTenant}`;
        const type = String(payload?.type || 'all');
        const tasks: Array<Promise<void>> = [];
        const emitToRoom = (event: string, data: any) => { ioApi.to(targetRoom).emit(event, data); };
        if (type === 'all' || type === 'metrics') {
          tasks.push(opts.tenantDetailProvider.getTenantMetrics(targetTenant).then((data) => emitToRoom('tenant_metrics_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'activities') {
          tasks.push(opts.tenantDetailProvider.getRecentActivities(targetTenant, 10).then((res: any) => emitToRoom('tenant_activities_update', Array.isArray(res?.data) ? res.data : res)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'logs') {
          tasks.push(opts.tenantDetailProvider.getTenantLogs(targetTenant, { page: 1, limit: 20 }).then((data) => emitToRoom('tenant_logs_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'attendance') {
          tasks.push(opts.tenantDetailProvider.getAttendanceData(targetTenant, { period: 'weekly' }).then((data) => emitToRoom('tenant_attendance_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'billing') {
          tasks.push(opts.tenantDetailProvider.getTenantBilling(targetTenant).then((data) => emitToRoom('tenant_billing_update', data)).catch(() => Promise.resolve()));
        }
        if (type === 'all' || type === 'users') {
          tasks.push(opts.tenantDetailProvider.getTenantUsers(targetTenant, 1, 50).then((data) => emitToRoom('tenant_users_update', data)).catch(() => Promise.resolve()));
        }
        await Promise.all(tasks);
      } catch {}
    });

    socket.on('disconnect', (reason: any) => {
      monitor.onDisconnect(socket, tenantId);
      presenceService.unregisterConnection(socket.id, tenantId, user.id);
      fastify.log.warn(`[WS] Disconnected userId=${String(user.id || '')} tenantId=${String(user.tenantId || '')} reason=${String(reason || '')}`);
    });

    // ── WebRTC Production Calling Signaling ──
    registerWebRTCSignaling(socket, ioApi, fastify, io);
  });

  // ── 2-Second Realtime Ticker for Easy Tunnel Telemetry ──
  if (!(globalThis as any).__easytunnelTicker) {
    (globalThis as any).__easytunnelTicker = setInterval(() => {
      try {
        const { getStatsForSlug } = require('../../middlewares/accessSourceMiddleware');
        const liveStats = getStatsForSlug('');
        const now = new Date();
        const payload = {
          timestamp: now.toISOString(),
          time: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          lanMs: liveStats.localAvgMs || 2.4,
          vpnMs: liveStats.publicAvgMs || 28.1,
          localHits: liveStats.localHits || 0,
          publicHits: liveStats.publicHits || 0,
          isHeartbeatTick: true
        };

        if (io) io.to('easytunnel:telemetry').emit('easytunnel:telemetry_update', payload);
        if (ioApi) ioApi.to('easytunnel:telemetry').emit('easytunnel:telemetry_update', payload);
      } catch {}
    }, 2000);
  }
}
