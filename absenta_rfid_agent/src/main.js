const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const crypto = require('crypto');
const axios = require('axios');
const db = require('./db');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let isFlushing = false;
let heartbeatTimer = null;
let queueFlushTimer = null;
const syncStatusState = {
  state: 'IDLE', // IDLE | SYNCING | SYNCED | PENDING | ERROR
  pendingCount: 0,
  lastSyncAt: null,
  lastSyncedCount: 0,
  lastError: null,
};

// Pool koneksi paralel per device.id -> { mode, handle, reconnectTimer }
const activeConnections = new Map();
// Buffer stream binary per device.id (untuk TCP/Serial chunking)
const rxBuffers = new Map();
// Status runtime per device.id
const deviceStatuses = new Map();
// Deduplikasi EPC UHF
const recentTapMap = new Map();

const LEGACY_CONFIG_PATH = path.join(app.getPath('userData'), 'agent-config.json');
const LEGACY_QUEUE_PATH = path.join(app.getPath('userData'), 'offline-queue.json');
const SQLITE_DB_PATH = path.join(app.getPath('userData'), 'absenta-agent.sqlite');

const DEFAULT_DEVICE = () => ({
  id: crypto.randomUUID ? crypto.randomUUID() : `dev_${Date.now()}`,
  name: 'Gerbang Utama 1',
  deviceId: 'GATE-UHF-01',
  arah: 'AUTO',
  targetMode: 'GERBANG', // GERBANG | UNIFIED_KEGIATAN | KELAS
  readerMode: 'TCP_CLIENT',
  protocolMode: 'HW_VX6330K', // HW_VX6330K | ASCII | AUTO
  tcpHost: '192.168.1.201',
  tcpPort: 6000,
  serialPath: 'COM3',
  serialBaudRate: 115200,
  enabled: true,
});

const DEFAULT_CONFIG = {
  serverUrl: 'https://smkn1pld.absenta.id',
  cooldownSeconds: 15,
  crossAntennaDedup: true,
  heartbeatSeconds: 30,
  soundEnabled: true,
  rawHexInspector: false,
  minimizeToTray: false,
  devices: [DEFAULT_DEVICE()],
};

function loadConfig() {
  return db.getFullConfig(DEFAULT_CONFIG);
}

function saveConfig(cfg) {
  return db.saveFullConfig({
    ...DEFAULT_CONFIG,
    ...cfg,
    devices: Array.isArray(cfg.devices) ? cfg.devices : [DEFAULT_DEVICE()],
  });
}

function emitUi(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function emitSyncStatus(patch = {}) {
  Object.assign(syncStatusState, patch);
  syncStatusState.pendingCount = db.getPendingQueueCount();
  if (syncStatusState.pendingCount > 0 && syncStatusState.state === 'SYNCED') {
    syncStatusState.state = 'PENDING';
  }
  emitUi('agent:sync-status', { ...syncStatusState });
}

function broadcastDeviceStatuses() {
  const obj = {};
  for (const [id, st] of deviceStatuses.entries()) {
    obj[id] = st;
  }
  emitUi('agent:device-statuses', obj);
}

function setDeviceStatus(id, patch) {
  const prev = deviceStatuses.get(id) || { connected: false, detail: 'Nonaktif', registered: null };
  deviceStatuses.set(id, { ...prev, ...patch });
  broadcastDeviceStatuses();
}

function logEvent(level, message, meta = null) {
  emitUi('agent:log', {
    time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
    level,
    message,
    meta,
  });
}

/**
 * CRC-16 (Polynomial 0x8408, Preset 0xFFFF) standar UHF Reader seri HW-VX63xx / Chafon
 */
function calcVxCrc16(buf, length) {
  let crc = 0xffff;
  for (let i = 0; i < length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      if (crc & 0x0001) {
        crc = (crc >> 1) ^ 0x8408;
      } else {
        crc >>= 1;
      }
    }
  }
  return crc & 0xffff;
}

/**
 * Ekstrak frame binary HW-VX6330K v2 (Active / Auto-Running & Inventory Answer) + fallback ASCII
 */
function processReaderChunk(device, chunk) {
  const cfg = loadConfig();
  if (cfg.rawHexInspector) {
    logEvent('info', `[RAW HEX • ${device.name}] (${chunk.length}B): ${chunk.toString('hex').toUpperCase()}`);
  }

  const proto = device.protocolMode || 'HW_VX6330K';
  if (proto === 'ASCII') {
    const epcs = extractEpcCandidates(chunk);
    epcs.forEach((epc) => handleEpcDetected(epc, device, `${device.readerMode}/ASCII`));
    return;
  }

  const prev = rxBuffers.get(device.id) || Buffer.alloc(0);
  let buf = Buffer.concat([prev, chunk]);
  if (buf.length > 8192) buf = buf.subarray(buf.length - 4096);

  const foundEpcs = [];

  // 1. Parse HW-VX63xx binary frames: [Len][Adr][Cmd][Status][...Data...][CRC_L][CRC_H]
  let offset = 0;
  while (offset + 5 <= buf.length) {
    const len = buf[offset];
    // Frame UHF VX valid: panjang 6..120 byte
    if (len >= 5 && len <= 120 && offset + len + 1 <= buf.length) {
      const frame = buf.subarray(offset, offset + len + 1);
      const expectedCrc = calcVxCrc16(frame, len - 1);
      const packetCrc = frame[len - 1] | (frame[len] << 8);

      if (expectedCrc === packetCrc) {
        const cmd = frame[2];
        const status = frame[3];
        // Active / Auto-Running (0xEE / 0x01 / 0x0F) dengan status tag terdeteksi
        if ((cmd === 0xee || cmd === 0x01 || cmd === 0x0f) && (status === 0x00 || status === 0x01 || status === 0x02 || status === 0x03)) {
          // Format A: [Len][Adr][Cmd][Status][Ant][Num=1][EpcLen][EPC...][RSSI?][CRC2]
          // Format B: [Len][Adr][Cmd][Status][Num=1][EpcLen][EPC...][CRC2]
          const candidates = [
            { epcLenIdx: 6, epcStartIdx: 7 },
            { epcLenIdx: 5, epcStartIdx: 6 },
            { epcLenIdx: 4, epcStartIdx: 5 },
          ];
          for (const c of candidates) {
            if (c.epcLenIdx < len - 1) {
              const epcLen = frame[c.epcLenIdx];
              if (epcLen >= 4 && epcLen <= 32 && c.epcStartIdx + epcLen <= len - 1) {
                const epcHex = frame.subarray(c.epcStartIdx, c.epcStartIdx + epcLen).toString('hex').toUpperCase();
                foundEpcs.push(epcHex);
                break;
              }
            }
          }
        }
        offset += len + 1;
        continue;
      }
    }

    // Cek juga frame Magic 0xBB ... 0x7E (EPC C1G2 umum)
    if (buf[offset] === 0xbb && offset + 8 <= buf.length) {
      const endIdx = buf.indexOf(0x7e, offset + 5);
      if (endIdx > offset + 8 && endIdx - offset <= 64) {
        // [BB][02][22][PL_H][PL_L][RSSI][PC_H][PC_L][EPC...][CRC][7E]
        const pl = (buf[offset + 3] << 8) | buf[offset + 4];
        const epcStart = offset + 8;
        const epcEnd = endIdx - 1;
        if (pl >= 6 && epcEnd > epcStart) {
          foundEpcs.push(buf.subarray(epcStart, epcEnd).toString('hex').toUpperCase());
        }
        offset = endIdx + 1;
        continue;
      }
    }

    offset++;
  }

  // Simpan sisa buffer yang belum lengkap (maks 128 byte terakhir)
  const remaining = offset < buf.length ? buf.subarray(Math.max(offset, buf.length - 128)) : Buffer.alloc(0);
  rxBuffers.set(device.id, remaining);

  if (foundEpcs.length > 0) {
    [...new Set(foundEpcs)].forEach((epc) => handleEpcDetected(epc, device, `${device.readerMode}/VX-BIN`));
    rxBuffers.set(device.id, Buffer.alloc(0));
    return;
  }

  // 2. Fallback ASCII/CSV/JSON jika reader disetel ke mode teks ASCII
  if (proto === 'HW_VX6330K' || proto === 'AUTO') {
    const str = chunk.toString('utf8');
    if (/^[\x20-\x7E\r\n,;:{}"'\-]+$/.test(str)) {
      const epcs = extractEpcCandidates(str);
      if (epcs.length > 0) {
        rxBuffers.set(device.id, Buffer.alloc(0));
        epcs.forEach((epc) => handleEpcDetected(epc, device, `${device.readerMode}/ASCII`));
      }
    }
  }
}

function extractEpcCandidates(rawBufferOrString) {
  const str = Buffer.isBuffer(rawBufferOrString)
    ? rawBufferOrString.toString('utf8')
    : String(rawBufferOrString || '');

  const lines = str
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const epcs = [];
  for (const line of lines) {
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line);
        const val = obj.epc || obj.rfid || obj.uid || obj.tag || obj.nisn || obj.nis || obj.siswa_id || obj.kode || obj.qr || obj.id;
        if (val) epcs.push(String(val).trim().toUpperCase());
        continue;
      } catch {}
    }
    const stripped = line.replace(/^(ABSENTA|QR|SISWA|GURU)[:\-]/i, '');
    const clean = stripped.replace(/[^\w\-:]/g, '').trim().toUpperCase();
    if (clean.length >= 4) {
      epcs.push(clean);
    }
  }

  if (epcs.length === 0 && Buffer.isBuffer(rawBufferOrString) && rawBufferOrString.length >= 6) {
    const hex = rawBufferOrString.toString('hex').toUpperCase();
    if (hex.length >= 8 && hex.length <= 64) {
      epcs.push(hex);
    }
  }

  return [...new Set(epcs)];
}

async function sendTapToServer(rfid, serverUrl, device, options = {}) {
  const cleanUrl = String(serverUrl || '').replace(/\/+$/, '');
  const endpoint = `${cleanUrl}/api/attendance/devices/tap`;
  const payload = {
    device_id: device.deviceId,
    rfid,
    arah: options.arah || device.arah || 'AUTO',
    waktu_tap: options.waktu_tap || new Date().toISOString(),
    is_offline_sync: Boolean(options.is_offline_sync),
    version: 'electron-uhf-2.0.0',
  };

  const res = await axios.post(endpoint, payload, { timeout: 8000 });
  return res.data;
}

async function handleEpcDetected(rawEpc, device, source = 'READER') {
  const config = loadConfig();
  const rfid = String(rawEpc || '').trim().toUpperCase();
  if (!rfid || !device?.deviceId) {
    logEvent('error', `❌ Tap diabaikan: RFID="${rfid}" atau Device ID kosong.`);
    return;
  }

  const cooldownMs = Math.max(1, Number(config.cooldownSeconds || 15)) * 1000;
  const dedupKey = config.crossAntennaDedup ? rfid : `${device.deviceId}:${rfid}`;
  const now = Date.now();
  const lastSeen = recentTapMap.get(dedupKey) || 0;

  if (now - lastSeen < cooldownMs) {
    const rem = Math.ceil((cooldownMs - (now - lastSeen)) / 1000);
    logEvent('warn', `⏳ [${device.name}] Anti-dobel aktif (${rem}s): ${rfid}`);
    return;
  }
  recentTapMap.set(dedupKey, now);

  if (recentTapMap.size > 4000) {
    for (const [k, ts] of recentTapMap.entries()) {
      if (now - ts > cooldownMs * 2) recentTapMap.delete(k);
    }
  }

  logEvent('info', `[${device.name} • ${device.deviceId}] (${source}) Kartu terbaca: ${rfid}`);
  const waktuTapIso = new Date().toISOString();

  try {
    const res = await sendTapToServer(rfid, config.serverUrl, device, { waktu_tap: waktuTapIso });
    const tapObj = res?.data?.data || res?.data;
    const tapData = tapObj?.data || tapObj;
    const msg = tapObj?.message || res?.data?.message || res?.message || 'Tap tercatat';
    const personName =
      res?.data?.metadata?.nama ||
      tapData?.metadata?.nama ||
      tapData?.Siswa?.nama_siswa ||
      tapData?.Guru?.nama_guru ||
      tapData?.nama_siswa ||
      tapData?.nama_guru ||
      msg;
    const personClass =
      res?.data?.metadata?.kelas ||
      tapData?.metadata?.kelas ||
      tapData?.Siswa?.Kelas?.nama_kelas ||
      tapData?.kelas_nama_snapshot ||
      tapData?.kelas ||
      '';
    const arah = tapData?.arah || tapObj?.arah || res?.data?.arah || device.arah || 'MASUK';

    // Simpan ke cache kartu SQLite lokal agar jika nanti offline nama tetap tampil
    if (personName && personName !== msg) {
      db.upsertCardCache(rfid, personName, tapData?.guru_id ? 'GURU' : 'SISWA', null);
    }
    db.recordTapHistory({
      deviceId: device.deviceId,
      deviceName: device.name,
      rfid,
      personName,
      arah,
      waktu_tap: waktuTapIso,
      syncStatus: 'SYNCED',
      message: msg,
    });

    emitUi('agent:stats', db.getTodayStats());
    logEvent('success', `✅ [${device.name}] ${rfid} -> ${personName} (${arah})`);
    emitUi('agent:tap-result', {
      ok: true,
      queued: false,
      rfid,
      deviceName: device.name,
      deviceId: device.deviceId,
      name: personName,
      kelas: personClass,
      arah,
      message: msg,
      time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      soundEnabled: config.soundEnabled !== false,
    });
  } catch (err) {
    const errMsg = err?.response?.data?.message || err.message || 'Gagal kirim ke server';

    if (!err?.response || err.response.status >= 500) {
      db.enqueueTap({
        deviceId: device.deviceId,
        deviceName: device.name,
        rfid,
        arah: device.arah || 'AUTO',
        waktu_tap: waktuTapIso,
        lastError: errMsg,
      });
      const cached = db.lookupCardCache(rfid);
      const displayName = cached?.person_name || `Kartu ${rfid}`;
      db.recordTapHistory({
        deviceId: device.deviceId,
        deviceName: device.name,
        rfid,
        personName: displayName,
        arah: device.arah || 'AUTO',
        waktu_tap: waktuTapIso,
        syncStatus: 'OFFLINE_QUEUED',
        message: 'Disimpan di SQLite lokal (menunggu koneksi server)',
      });
      const qCount = db.getPendingQueueCount();
      emitUi('agent:queue-count', qCount);
      emitUi('agent:stats', db.getTodayStats());
      emitSyncStatus({ state: 'PENDING', lastError: errMsg });
      logEvent('warn', `💾 [${device.name}] Offline — disimpan ke SQLite (${qCount} antrean): ${displayName} (${rfid})`);
      emitUi('agent:tap-result', {
        ok: true,
        queued: true,
        rfid,
        deviceName: device.name,
        deviceId: device.deviceId,
        name: displayName,
        arah: 'OFFLINE',
        message: 'Disimpan ke antrean SQLite (akan dikirim otomatis saat online)',
        time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
        soundEnabled: config.soundEnabled !== false,
      });
    } else {
      db.recordTapHistory({
        deviceId: device.deviceId,
        deviceName: device.name,
        rfid,
        personName: 'Tap Ditolak',
        arah: '-',
        waktu_tap: waktuTapIso,
        syncStatus: 'REJECTED',
        message: errMsg,
      });
      emitUi('agent:stats', db.getTodayStats());
      logEvent('error', `❌ [${device.name}] ${rfid}: ${errMsg}`);
      emitUi('agent:tap-result', {
        ok: false,
        queued: false,
        rfid,
        deviceName: device.name,
        deviceId: device.deviceId,
        name: 'Tap Ditolak / Gagal',
        arah: '-',
        message: errMsg,
        time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
        soundEnabled: config.soundEnabled !== false,
      });
    }
  }
}

async function flushOfflineQueue(isManual = false) {
  if (isFlushing) return 0;
  const totalPending = db.getPendingQueueCount();
  if (totalPending === 0) {
    emitUi('agent:queue-count', 0);
    emitSyncStatus({
      state: 'SYNCED',
      lastSyncAt: syncStatusState.lastSyncAt || new Date().toLocaleTimeString('id-ID', { hour12: false }),
      lastError: null,
    });
    if (isManual) {
      logEvent('info', '✅ Semua data SQLite sudah tersinkronisasi ke server pusat (0 antrean).');
    }
    return 0;
  }

  isFlushing = true;
  let sentCount = 0;
  let lastNetErr = null;
  emitSyncStatus({ state: 'SYNCING', lastError: null });

  try {
    const config = loadConfig();
    // Proses per batch 100 agar aman untuk antrean ribuan tap berhari-hari
    while (true) {
      const batch = db.getPendingQueue(100);
      if (batch.length === 0) break;

      let batchHadNetworkError = false;
      for (const item of batch) {
        try {
          await sendTapToServer(
            item.rfid,
            config.serverUrl,
            { deviceId: item.device_id, arah: item.arah || 'AUTO' },
            { waktu_tap: item.waktu_tap, is_offline_sync: true, arah: item.arah }
          );
          db.removeQueueItem(item.id);
          sentCount++;
        } catch (err) {
          if (!err?.response || err.response.status >= 500) {
            lastNetErr = err.message || 'Server pusat tidak terjangkau';
            db.markQueueRetry(item.id, lastNetErr);
            batchHadNetworkError = true;
            break;
          } else {
            // Error validasi permanen (4xx), hapus dari antrean agar tidak macet selamanya
            db.removeQueueItem(item.id);
            logEvent('error', `⚠️ Antrean ${item.rfid} ditolak server (${err?.response?.data?.message || err.message}), dihapus dari antrean.`);
          }
        }
      }

      if (batchHadNetworkError) break;
    }

    const remainingCount = db.getPendingQueueCount();
    emitUi('agent:queue-count', remainingCount);
    if (remainingCount === 0) {
      emitSyncStatus({
        state: 'SYNCED',
        lastSyncAt: new Date().toLocaleTimeString('id-ID', { hour12: false }),
        lastSyncedCount: sentCount,
        lastError: null,
      });
    } else {
      emitSyncStatus({
        state: lastNetErr ? 'ERROR' : 'PENDING',
        lastError: lastNetErr,
        ...(sentCount > 0
          ? { lastSyncAt: new Date().toLocaleTimeString('id-ID', { hour12: false }), lastSyncedCount: sentCount }
          : {}),
      });
    }
    if (sentCount > 0) {
      logEvent('success', `🔄 Sinkronisasi SQLite: ${sentCount} tap offline berhasil dikirim (sisa ${remainingCount}).`);
    } else if (isManual && lastNetErr) {
      logEvent('error', `❌ Sync manual gagal: ${lastNetErr}`);
    }
    return sentCount;
  } finally {
    isFlushing = false;
  }
}

async function fetchAndEmitTenantInfo(serverUrl) {
  const cleanUrl = String(serverUrl || '').replace(/\/+$/, '');
  if (!cleanUrl) return null;
  let host = cleanUrl;
  try { host = new URL(cleanUrl).host; } catch {}
  try {
    const res = await axios.get(`${cleanUrl}/api/auth/tenant-info`, { timeout: 5000 });
    const d = res?.data?.data || res?.data || {};
    let logoUrl = d.logo_url || '';
    if (logoUrl && logoUrl.startsWith('/')) {
      logoUrl = `${cleanUrl}${logoUrl}`;
    }
    const info = {
      name: d.name || host,
      logoUrl,
      host,
    };
    emitUi('agent:tenant-info', info);
    return info;
  } catch {
    const fallback = { name: host, logoUrl: '', host };
    emitUi('agent:tenant-info', fallback);
    return fallback;
  }
}

async function sendAllHeartbeats(manualTest = false) {
  const config = loadConfig();
  const cleanUrl = String(config.serverUrl || '').replace(/\/+$/, '');
  const enabledDevices = (config.devices || []).filter((d) => d.enabled !== false && d.deviceId);

  if (!cleanUrl || enabledDevices.length === 0) {
    emitUi('agent:server-status', { online: false, lastCheck: new Date().toLocaleTimeString('id-ID', { hour12: false }) });
    return { ok: false };
  }

  let anyOnline = false;
  let unregistered = 0;

  await Promise.all(
    enabledDevices.map(async (dev) => {
      try {
        const res = await axios.post(
          `${cleanUrl}/api/attendance/devices/heartbeat`,
          { device_id: dev.deviceId, version: 'electron-uhf-2.0.0' },
          { timeout: 5000 }
        );
        anyOnline = true;
        const registered = Boolean(res?.data?.data);
        if (!registered) unregistered++;
        setDeviceStatus(dev.id, { registered });
      } catch {
        setDeviceStatus(dev.id, { registered: false });
      }
    })
  );

  const statusObj = {
    online: anyOnline,
    unregistered,
    totalEnabled: enabledDevices.length,
    lastCheck: new Date().toLocaleTimeString('id-ID', { hour12: false }),
  };
  emitUi('agent:server-status', statusObj);
  fetchAndEmitTenantInfo(cleanUrl).catch(() => {});

  if (manualTest) {
    if (!anyOnline) {
      logEvent('error', `🌐 Gagal terhubung ke server ${cleanUrl}`);
    } else if (unregistered > 0) {
      logEvent('warn', `🌐 Server Online, namun ${unregistered} dari ${enabledDevices.length} Device ID belum terdaftar di Absenta.`);
    } else {
      logEvent('success', `🌐 Server Online! Semua (${enabledDevices.length}) Device ID tervalidasi.`);
    }
  }

  return statusObj;
}

function stopDeviceConnection(id) {
  const entry = activeConnections.get(id);
  if (!entry) return;
  if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);

  try {
    if (entry.mode === 'TCP_CLIENT' && entry.handle) {
      entry.handle.removeAllListeners();
      entry.handle.destroy();
    } else if (entry.mode === 'TCP_SERVER' && entry.handle) {
      entry.handle.close();
    } else if (entry.mode === 'SERIAL' && entry.handle?.isOpen) {
      entry.handle.close();
    }
  } catch {}

  activeConnections.delete(id);
  setDeviceStatus(id, { connected: false, detail: 'Terputus' });
}

function stopAllConnections() {
  for (const id of Array.from(activeConnections.keys())) {
    stopDeviceConnection(id);
  }
}

function startDeviceConnection(device) {
  stopDeviceConnection(device.id);
  if (device.enabled === false) {
    setDeviceStatus(device.id, { connected: false, detail: 'Dinonaktifkan' });
    return;
  }

  const mode = device.readerMode || 'TCP_CLIENT';

  if (mode === 'HID_WEDGE') {
    activeConnections.set(device.id, { mode, handle: null });
    setDeviceStatus(device.id, { connected: true, detail: 'HID Keyboard Siap' });
    logEvent('info', `[${device.name}] Mode HID Keyboard Wedge siap.`);
    return;
  }

  if (mode === 'TCP_CLIENT') {
    const host = device.tcpHost || '192.168.1.200';
    const port = Number(device.tcpPort || 6000);
    const client = new net.Socket();
    const record = { mode, handle: client, reconnectTimer: null };
    activeConnections.set(device.id, record);

    setDeviceStatus(device.id, { connected: false, detail: `Menghubungkan ${host}:${port}...` });

    client.connect(port, host, () => {
      setDeviceStatus(device.id, { connected: true, detail: `TCP ${host}:${port}` });
      logEvent('success', `[${device.name}] Terhubung ke UHF Reader ${host}:${port}`);
    });

    client.on('data', (chunk) => {
      processReaderChunk(device, chunk);
    });

    client.on('error', (err) => {
      setDeviceStatus(device.id, { connected: false, detail: `Error: ${err.message}` });
    });

    client.on('close', () => {
      // Auto-reconnect jika device masih aktif di pool
      if (activeConnections.get(device.id)?.handle === client) {
        setDeviceStatus(device.id, { connected: false, detail: `Putus (Retry 5d)...` });
        record.reconnectTimer = setTimeout(() => {
          const latestCfg = loadConfig();
          const latestDev = (latestCfg.devices || []).find((d) => d.id === device.id);
          if (latestDev && latestDev.enabled !== false) {
            startDeviceConnection(latestDev);
          }
        }, 5000);
      }
    });
    return;
  }

  if (mode === 'TCP_SERVER') {
    const port = Number(device.tcpPort || 6000);
    const server = net.createServer((socket) => {
      const remote = `${socket.remoteAddress}:${socket.remotePort}`;
      logEvent('info', `[${device.name}] Reader masuk dari ${remote}`);
      setDeviceStatus(device.id, { connected: true, detail: `TCP :${port} (${remote})` });
      socket.on('data', (chunk) => {
        processReaderChunk(device, chunk);
      });
    });

    activeConnections.set(device.id, { mode, handle: server });

    server.listen(port, '0.0.0.0', () => {
      setDeviceStatus(device.id, { connected: true, detail: `Listening :${port}` });
      logEvent('success', `[${device.name}] TCP Server listening di :${port}`);
    });

    server.on('error', (err) => {
      setDeviceStatus(device.id, { connected: false, detail: `Error :${port} (${err.message})` });
      logEvent('error', `[${device.name}] TCP Server error: ${err.message}`);
    });
    return;
  }

  if (mode === 'SERIAL') {
    try {
      const { SerialPort } = require('serialport');
      const portPath = device.serialPath || 'COM3';
      const baudRate = Number(device.serialBaudRate || 115200);
      const sp = new SerialPort({ path: portPath, baudRate });
      activeConnections.set(device.id, { mode, handle: sp });

      sp.on('open', () => {
        setDeviceStatus(device.id, { connected: true, detail: `${portPath} @ ${baudRate}` });
        logEvent('success', `[${device.name}] Serial ${portPath} terbuka.`);
      });
      sp.on('data', (chunk) => {
        processReaderChunk(device, chunk);
      });
      sp.on('error', (err) => {
        setDeviceStatus(device.id, { connected: false, detail: `Serial Error: ${err.message}` });
        logEvent('error', `[${device.name}] Serial error: ${err.message}`);
      });
    } catch (err) {
      setDeviceStatus(device.id, { connected: false, detail: 'SerialPort belum siap' });
      logEvent('error', `[${device.name}] Gagal membuka SerialPort: ${err.message}`);
    }
  }
}

function startAllConnections(config) {
  stopAllConnections();
  deviceStatuses.clear();
  (config.devices || []).forEach((dev) => startDeviceConnection(dev));
  broadcastDeviceStatuses();
}

function setupTray() {
  try {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="4" fill="#4f46e5"/><circle cx="8" cy="8" r="4" fill="#34d399"/></svg>`;
    const icon = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
    tray = new Tray(icon);
    tray.setToolTip('Absenta Multi-UHF RFID Gate Agent');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Buka Dashboard Agent',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'Reconnect Semua Reader',
        click: () => startAllConnections(loadConfig()),
      },
      {
        label: 'Kirim Antrean Offline',
        click: () => flushOfflineQueue(),
      },
      { type: 'separator' },
      {
        label: 'Keluar Aplikasi',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch {}
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 790,
    minWidth: 940,
    minHeight: 640,
    autoHideMenuBar: true,
    title: 'Absenta Multi-UHF RFID Gate Agent',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('close', (e) => {
    const cfg = loadConfig();
    if (!isQuitting && cfg.minimizeToTray && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

app.whenReady().then(async () => {
  await db.initDatabase(
    SQLITE_DB_PATH,
    LEGACY_QUEUE_PATH,
    LEGACY_CONFIG_PATH,
    DEFAULT_CONFIG,
    DEFAULT_DEVICE
  );
  createWindow();
  setupTray();

  const cfg = loadConfig();
  setTimeout(() => {
    startAllConnections(cfg);
    sendAllHeartbeats(false);
    flushOfflineQueue();
  }, 800);

  heartbeatTimer = setInterval(() => sendAllHeartbeats(false), Math.max(10, Number(cfg.heartbeatSeconds || 30)) * 1000);
  queueFlushTimer = setInterval(flushOfflineQueue, 15000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  stopAllConnections();
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (queueFlushTimer) clearInterval(queueFlushTimer);
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.handle('agent:get-config', () => loadConfig());
ipcMain.handle('agent:get-kelas-list', () => db.getKelasList());
ipcMain.handle('agent:get-tenant-info', () => fetchAndEmitTenantInfo(loadConfig().serverUrl));
ipcMain.handle('agent:get-stats', () => db.getTodayStats());
ipcMain.handle('agent:get-queue-count', () => db.getPendingQueueCount());
ipcMain.handle('agent:get-sync-status', () => ({
  ...syncStatusState,
  pendingCount: db.getPendingQueueCount(),
}));
ipcMain.handle('agent:get-device-statuses', () => {
  const obj = {};
  for (const [id, st] of deviceStatuses.entries()) obj[id] = st;
  return obj;
});

ipcMain.handle('agent:save-global-config', (_, patch) => {
  const cur = loadConfig();
  const saved = saveConfig({ ...cur, ...patch, devices: cur.devices });
  sendAllHeartbeats(true);
  return saved;
});

ipcMain.handle('agent:upsert-device', (_, devPayload) => {
  const cur = loadConfig();
  const list = [...(cur.devices || [])];
  const id = devPayload.id || (crypto.randomUUID ? crypto.randomUUID() : `dev_${Date.now()}`);
  const cleanDev = { ...DEFAULT_DEVICE(), ...devPayload, id };
  const idx = list.findIndex((d) => d.id === id);
  if (idx >= 0) {
    list[idx] = cleanDev;
  } else {
    list.push(cleanDev);
  }
  const saved = saveConfig({ ...cur, devices: list });
  startDeviceConnection(cleanDev);
  sendAllHeartbeats(false);
  return saved;
});

ipcMain.handle('agent:delete-device', (_, id) => {
  stopDeviceConnection(id);
  deviceStatuses.delete(id);
  const cur = loadConfig();
  const next = (cur.devices || []).filter((d) => d.id !== id);
  const saved = saveConfig({ ...cur, devices: next });
  broadcastDeviceStatuses();
  return saved;
});

ipcMain.handle('agent:toggle-device', (_, id) => {
  const cur = loadConfig();
  const list = (cur.devices || []).map((d) => (d.id === id ? { ...d, enabled: d.enabled === false } : d));
  const saved = saveConfig({ ...cur, devices: list });
  const target = list.find((d) => d.id === id);
  if (target) startDeviceConnection(target);
  return saved;
});

ipcMain.handle('agent:reconnect-device', (_, id) => {
  const cur = loadConfig();
  const target = (cur.devices || []).find((d) => d.id === id);
  if (target) startDeviceConnection(target);
  return true;
});

ipcMain.handle('agent:reconnect-all', () => {
  startAllConnections(loadConfig());
  return true;
});

ipcMain.handle('agent:disconnect-all', () => {
  stopAllConnections();
  return true;
});

ipcMain.handle('agent:test-server', () => sendAllHeartbeats(true));

let lastAuthSession = null;

async function fetchAndCacheKelas(cleanUrl, authHeaders) {
  try {
    const res = await axios.get(`${cleanUrl}/api/academic/kelas?limit=200`, {
      headers: authHeaders,
      timeout: 8000,
    });
    const rows = res?.data?.data || res?.data || [];
    const list = Array.isArray(rows)
      ? rows.map((k) => ({ id: k.id, nama_kelas: k.nama_kelas || k.name || k.id })).filter((k) => k.id)
      : [];
    list.sort((a, b) => String(a.nama_kelas).localeCompare(String(b.nama_kelas), 'id'));
    db.saveKelasList(list);
    emitUi('agent:kelas-list', list);
    return list;
  } catch {
    return db.getKelasList();
  }
}

ipcMain.handle('agent:fetch-kelas-remote', async (_, creds = {}) => {
  const cfg = loadConfig();
  const cleanUrl = String(cfg.serverUrl || '').replace(/\/+$/, '');
  if (!cleanUrl) return { ok: false, message: 'URL Server belum diisi.', list: db.getKelasList() };

  let authHeaders = null;
  if (creds?.email && creds?.password) {
    try {
      const loginRes = await axios.post(
        `${cleanUrl}/api/auth/login`,
        { email: String(creds.email).trim(), password: String(creds.password) },
        { timeout: 10000 }
      );
      const token = loginRes?.data?.data?.token || loginRes?.data?.token;
      const tenantId = loginRes?.data?.data?.user?.tenant_id;
      if (!token) return { ok: false, message: 'Token login tidak ditemukan.', list: db.getKelasList() };
      lastAuthSession = { token, tenantId, serverUrl: cleanUrl };
      authHeaders = { Authorization: `Bearer ${token}`, ...(tenantId ? { 'x-tenant-id': tenantId } : {}) };
    } catch (err) {
      return { ok: false, message: err?.response?.data?.message || err.message, list: db.getKelasList() };
    }
  } else if (lastAuthSession && lastAuthSession.serverUrl === cleanUrl) {
    authHeaders = {
      Authorization: `Bearer ${lastAuthSession.token}`,
      ...(lastAuthSession.tenantId ? { 'x-tenant-id': lastAuthSession.tenantId } : {}),
    };
  } else {
    return { ok: false, needAuth: true, message: 'Silakan login via Sinkron ke Server terlebih dahulu.', list: db.getKelasList() };
  }

  const list = await fetchAndCacheKelas(cleanUrl, authHeaders);
  return { ok: true, list, message: `Berhasil memuat ${list.length} kelas dari server.` };
});

ipcMain.handle('agent:register-devices-remote', async (_, { email, password, targetIds }) => {
  const cfg = loadConfig();
  const cleanUrl = String(cfg.serverUrl || '').replace(/\/+$/, '');
  if (!cleanUrl || !email || !password) {
    return { ok: false, message: 'URL Server, Email, dan Password Admin wajib diisi.' };
  }

  try {
    const loginRes = await axios.post(
      `${cleanUrl}/api/auth/login`,
      { email: String(email).trim(), password: String(password) },
      { timeout: 10000 }
    );

    const token = loginRes?.data?.data?.token || loginRes?.data?.token;
    const tenantId = loginRes?.data?.data?.user?.tenant_id;
    if (!token) {
      return { ok: false, message: 'Login berhasil namun token tidak ditemukan.' };
    }

    const allDevices = cfg.devices || [];
    const targets = Array.isArray(targetIds) && targetIds.length > 0
      ? allDevices.filter((d) => targetIds.includes(d.id))
      : allDevices.filter((d) => d.enabled !== false);

    if (targets.length === 0) {
      return { ok: false, message: 'Tidak ada perangkat aktif untuk disinkronkan.' };
    }

    const authHeaders = {
      Authorization: `Bearer ${token}`,
      ...(tenantId ? { 'x-tenant-id': tenantId } : {}),
    };
    lastAuthSession = { token, tenantId, serverUrl: cleanUrl };
    await fetchAndCacheKelas(cleanUrl, authHeaders);

    // Ambil daftar device existing di server agar device yang sudah ada tetap bisa di-update target_mode-nya
    let serverDeviceByCode = new Map();
    try {
      const listRes = await axios.get(`${cleanUrl}/api/attendance/devices?page=1&limit=200`, {
        headers: authHeaders,
        timeout: 8000,
      });
      const rows = listRes?.data?.data || [];
      rows.forEach((row) => {
        if (row?.device_id) serverDeviceByCode.set(String(row.device_id).trim(), row);
      });
    } catch {}

    let created = 0;
    let updated = 0;
    let failed = 0;

    for (const dev of targets) {
      const existingServerDev = serverDeviceByCode.get(String(dev.deviceId).trim());
      const resolvedTargetMode = dev.targetMode || 'GERBANG';
      const resolvedKelasId =
        resolvedTargetMode === 'KELAS'
          ? (dev.kelasId || existingServerDev?.kelas_id || null)
          : null;
      const payload = {
        device_id: dev.deviceId,
        name: dev.name || dev.deviceId,
        kelas_id: resolvedKelasId,
        target_mode: resolvedTargetMode,
        firmware_version: dev.protocolMode === 'HW_VX6330K' ? 'HW-VX6330K-v2' : 'electron-uhf-2.0.0',
      };

      try {
        if (existingServerDev?.id) {
          await axios.put(`${cleanUrl}/api/attendance/devices/${existingServerDev.id}`, payload, {
            headers: authHeaders,
            timeout: 8000,
          });
          updated++;
          logEvent('success', `🔄 Pemetaan "${dev.name}" (${dev.deviceId} -> ${payload.target_mode}) diperbarui di server.`);
        } else {
          await axios.post(`${cleanUrl}/api/attendance/devices`, payload, {
            headers: authHeaders,
            timeout: 8000,
          });
          created++;
          logEvent('success', `✅ Device "${dev.name}" (${dev.deviceId} -> ${payload.target_mode}) didaftarkan ke server.`);
        }
      } catch (err) {
        const msg = err?.response?.data?.message || err.message || '';
        failed++;
        logEvent('error', `❌ Gagal sinkron "${dev.deviceId}": ${msg}`);
      }
    }

    await sendAllHeartbeats(true);
    return {
      ok: failed === 0,
      created,
      updated,
      failed,
      message: `Sinkron selesai: ${created} baru, ${updated} pemetaan diperbarui${failed > 0 ? `, ${failed} gagal` : ''}.`,
    };
  } catch (err) {
    const msg = err?.response?.data?.message || err.message || 'Gagal login ke server Absenta.';
    logEvent('error', `❌ Registrasi Remote gagal: ${msg}`);
    return { ok: false, message: msg };
  }
});

ipcMain.handle('agent:simulate-tap', async (_, { rfid, deviceId }) => {
  const cfg = loadConfig();
  const dev =
    (cfg.devices || []).find((d) => d.id === deviceId || d.deviceId === deviceId) ||
    cfg.devices?.[0];
  if (!dev) {
    logEvent('error', `❌ Device "${deviceId || '-'}" tidak ditemukan di konfigurasi.`);
    return false;
  }
  const parsed = extractEpcCandidates(rfid);
  const code = parsed[0] || String(rfid || '').trim();
  if (!code) {
    logEvent('warn', `⚠️ Kode scan "${rfid}" terlalu pendek / tidak valid.`);
    return false;
  }
  await handleEpcDetected(code, dev, 'MANUAL/HID');
  return true;
});

ipcMain.handle('agent:flush-queue', async () => {
  await flushOfflineQueue(true);
  return {
    pendingCount: db.getPendingQueueCount(),
    syncStatus: { ...syncStatusState },
  };
});

ipcMain.handle('agent:list-serial-ports', async () => {
  try {
    const { SerialPort } = require('serialport');
    return await SerialPort.list();
  } catch {
    return [];
  }
});
