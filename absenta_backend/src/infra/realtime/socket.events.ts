import { createClient } from 'redis';
import { Server } from 'socket.io';
import { getRedisUrl } from '../../config/redis.config';
import { appLogger } from '../../utils/app-logger';

/**
 * Strategi multi-worker PM2:
 *
 * Setiap PM2 worker menjalankan setupSocketEvents(). Jika setiap worker subscribe
 * Redis Pub/Sub dan memanggil io.to(room).emit(), maka:
 *   - Client menerima N event duplikat (N = jumlah worker) karena @socket.io/redis-adapter
 *     sudah otomatis menyebarkan emit ke semua node.
 *   - Cache invalidation juga terpanggil N kali per mesin (overhead tidak perlu).
 *
 * Solusi: hanya worker dengan PM2_instance_id === '0' (atau non-PM2) yang:
 *   - Memanggil io.to(room).emit()   → Redis Adapter menyebar ke semua client di semua node
 *   - Memanggil invalidasi in-memory lokal
 *
 * Worker lain (id ≥ 1) TETAP perlu membersihkan cache in-memory lokalnya sendiri,
 * karena in-memory Map tidak di-share antar proses. Mereka melakukan hal itu via
 * handler mereka sendiri TANPA memanggil io.emit() (untuk hindari duplikasi emit).
 */
const PM2_ID = process.env.pm_id ?? process.env.PM2_INSTANCE_ID ?? null;
const IS_PRIMARY_SUBSCRIBER = PM2_ID === null || PM2_ID === '0';

export function setupSocketEvents(io: Server, _ioApi: Server) {
  const redisUrl = getRedisUrl();
  const sub = createClient({ url: redisUrl });

  sub.on('error', (err) => appLogger.error({ error: err.message }, 'ws_events.redis_sub_error'));

  sub.connect().then(() => {
    appLogger.info(
      { pm2_id: PM2_ID ?? 'standalone', is_primary: IS_PRIMARY_SUBSCRIBER },
      'ws_events.redis_subscriber_connected'
    );

    // ─────────────────────────────────────────────────────────────────────────
    // Session Attendance Updates
    // Hanya primary yang emit ke Socket.IO room (hindari duplikat ke client).
    // ─────────────────────────────────────────────────────────────────────────
    sub.subscribe('events:session_attendance_update', (message) => {
      try {
        const payload = JSON.parse(message);
        // payload: { tenant_id, sesi_id, record: { id, siswa_id, status, waktu_tap } }

        if (IS_PRIMARY_SUBSCRIBER && payload?.record?.siswa_id) {
          const eventData = {
            type: 'SESSION_UPDATE',
            data: payload.record,
            sesi_id: payload.sesi_id,
          };

          io.to(`siswa:${payload.record.siswa_id}`).emit('attendance_update', eventData);
          // tenant room jika dibutuhkan monitoring dashboard:
          // io.to(`tenant:${payload.tenant_id}`).emit('attendance_update', eventData);
        }
      } catch (e) {
        appLogger.error({ error: (e as any)?.message }, 'ws_events.session_update_error');
      }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // Parent Notifications
    // ─────────────────────────────────────────────────────────────────────────
    sub.subscribe('events:parent_notification', (message) => {
      try {
        const payload = JSON.parse(message);
        // payload: { recipient, title, message, type, related_id, tenant_id, log_id, created_at }

        if (IS_PRIMARY_SUBSCRIBER && payload.recipient) {
          const eventData = { type: 'NOTIFICATION', data: payload };
          io.to(`user:${payload.recipient}`).emit('notification', eventData);
          appLogger.info({ recipient: payload.recipient }, 'ws_events.notification_forwarded');
        }
      } catch (e) {
        appLogger.error({ error: (e as any)?.message }, 'ws_events.parent_notification_error');
      }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // Gate / Gerbang Tap Updates
    // ─────────────────────────────────────────────────────────────────────────
    sub.subscribe('events:gerbang_tap_update', (message) => {
      try {
        const payload = JSON.parse(message);
        // payload: { tenant_id, sesi_gerbang_id, siswa_id, arah, status, record_id, source }

        if (IS_PRIMARY_SUBSCRIBER && payload.tenant_id) {
          const tenantRoom = `tenant:${payload.tenant_id}`;

          io.to(tenantRoom).emit('gerbang_tap_update', payload);
          io.to(tenantRoom).emit('tenant_attendance_update', { type: 'GATE_TAP', ...payload });
          io.to(tenantRoom).emit('attendance_feed_update', { type: 'GATE_TAP', ...payload });

          if (payload.siswa_id) {
            io.to(`siswa:${payload.siswa_id}`).emit('attendance_update', {
              type: 'GATE_TAP',
              data: payload,
            });
          }
        }
      } catch (e) {
        appLogger.error({ error: (e as any)?.message }, 'ws_events.gerbang_tap_error');
      }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // HUBIN Updates
    // ─────────────────────────────────────────────────────────────────────────
    sub.subscribe('events:hubin_activity_update', (message) => {
      try {
        const payload = JSON.parse(message);
        if (IS_PRIMARY_SUBSCRIBER && payload.tenant_id) {
          io.to(`tenant:${payload.tenant_id}`).emit('hubin_activity_update', payload);
        }
      } catch (e) {
        appLogger.error({ error: (e as any)?.message }, 'ws_events.hubin_activity_error');
      }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // SARPRAS Updates
    // ─────────────────────────────────────────────────────────────────────────
    sub.subscribe('events:sarpras_dashboard_update', (message) => {
      try {
        const payload = JSON.parse(message);
        if (IS_PRIMARY_SUBSCRIBER && payload.tenant_id) {
          io.to(`tenant:${payload.tenant_id}`).emit('sarpras_dashboard_update', payload);
        }
      } catch (e) {
        appLogger.error({ error: (e as any)?.message }, 'ws_events.sarpras_update_error');
      }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // CBT State Updates
    //
    // Dua tanggung jawab terpisah:
    //   A) io.emit() → hanya primary (hindari duplikat ke client)
    //   B) Invalidasi in-memory cache lokal → SEMUA worker (setiap proses punya Map sendiri)
    //
    // Pemisahan ini memastikan:
    //   - Client hanya terima 1 event 'cbt_state_update' per perubahan
    //   - Semua worker PM2 punya cache yang bersih setelah ada perubahan
    // ─────────────────────────────────────────────────────────────────────────
    sub.subscribe('events:cbt_state_update', async (message) => {
      try {
        const payload = JSON.parse(message);
        if (!payload?.tenant_id) return;

        const { CbtTestEngineService } = await import('../../modules/cbt/services/cbt-test-engine.service');
        const { clearDashboardActionHubCache } = await import('../../modules/dashboard/services/sub/dashboard-action-hub.service');

        // [B] Semua worker: bersihkan in-memory cache lokal masing-masing
        CbtTestEngineService.invalidateClassExamsCache(payload.tenant_id);
        clearDashboardActionHubCache(payload.tenant_id);

        // [A] Hanya primary: emit Socket.IO event ke client
        // Redis Adapter otomatis forward ke semua node → semua client terima 1× event
        if (IS_PRIMARY_SUBSCRIBER) {
          io.to(`tenant:${payload.tenant_id}`).emit('cbt_state_update', payload);
          appLogger.info(
            { tenant_id: payload.tenant_id, reason: payload.reason },
            'ws_events.cbt_state_update_emitted'
          );
        }
      } catch (e) {
        appLogger.error({ error: (e as any)?.message }, 'ws_events.cbt_state_update_error');
      }
    });

  });
}
