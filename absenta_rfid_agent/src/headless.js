const path = require('path');
const fs = require('fs');
const net = require('net');
const crypto = require('crypto');
const axios = require('axios');
const db = require('./db');

let SerialPort = null;
try {
  ({ SerialPort } = require('serialport'));
} catch {
  // serialport optional on pure TCP/IP Linux servers
}

const DATA_DIR = process.env.AGENT_DATA_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const SQLITE_DB_PATH = process.env.AGENT_DB_PATH || path.join(DATA_DIR, 'absenta-agent.sqlite');
const LEGACY_CONFIG_PATH = path.join(DATA_DIR, 'agent-config.json');
const LEGACY_QUEUE_PATH = path.join(DATA_DIR, 'offline-queue.json');
const HEADLESS_ENV_CONFIG = path.join(DATA_DIR, 'headless-devices.json');

const activeConnections = new Map();
const rxBuffers = new Map();
const recentTapMap = new Map();
let isFlushing = false;

const DEFAULT_DEVICE = () => ({
  id: crypto.randomUUID ? crypto.randomUUID() : `dev_${Date.now()}`,
  name: 'Gerbang Utama 1',
  deviceId: 'GATE-UHF-01',
  arah: 'AUTO',
  targetMode: 'GERBANG',
  kelasId: '',
  readerMode: 'TCP_CLIENT',
  protocolMode: 'HW_VX6330K',
  tcpHost: '192.168.1.201',
  tcpPort: 6000,
  serialPath: '/dev/ttyUSB0',
  serialBaudRate: 115200,
  enabled: true,
});

const DEFAULT_CONFIG = {
  serverUrl: process.env.ABSENTA_SERVER_URL || 'https://smkn1pld.absenta.id',
  cooldownSeconds: Number(process.env.AGENT_COOLDOWN_SEC || 15),
  crossAntennaDedup: true,
  heartbeatSeconds: Number(process.env.AGENT_HEARTBEAT_SEC || 30),
  soundEnabled: false,
  rawHexInspector: process.env.AGENT_RAW_HEX === '1',
  minimizeToTray: false,
  devices: [DEFAULT_DEVICE()],
};

function logEvent(level, message) {
  const ts = new Date().toISOString();
  const line = `[${ts}] [${String(level || 'info').toUpperCase()}] ${message}`;
  if (level === 'error') console.error(line);
  else console.log(line);
}

function loadConfig() {
  return db.getFullConfig(DEFAULT_CONFIG);
}

function calcVxCrc16(buf, length) {
  let crc = 0xffff;
  for (let i = 0; i < length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      if (crc & 0x0001) crc = (crc >> 1) ^ 0x8408;
      else crc >>= 1;
    }
  }
  return crc & 0xffff;
}

function extractEpcCandidates(rawBufferOrString) {
  const str = Buffer.isBuffer(rawBufferOrString)
    ? rawBufferOrString.toString('utf8')
    : String(rawBufferOrString || '');
  const lines = str.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean);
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
    if (clean.length >= 4) epcs.push(clean);
  }
  if (epcs.length === 0 && Buffer.isBuffer(rawBufferOrString) && rawBufferOrString.length >= 6) {
    const hex = rawBufferOrString.toString('hex').toUpperCase();
    if (hex.length >= 8 && hex.length <= 64) epcs.push(hex);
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
    version: 'headless-uhf-2.0.0',
  };
  const res = await axios.post(endpoint, payload, { timeout: 8000 });
  return res.data;
}

async function handleEpcDetected(rawEpc, device, source = 'READER') {
  const config = loadConfig();
  const rfid = String(rawEpc || '').trim().toUpperCase();
  if (!rfid || !device?.deviceId) return;

  const cooldownMs = Math.max(1, Number(config.cooldownSeconds || 15)) * 1000;
  const dedupKey = config.crossAntennaDedup ? rfid : `${device.deviceId}:${rfid}`;
  const now = Date.now();
  const lastSeen = recentTapMap.get(dedupKey) || 0;
  if (now - lastSeen < cooldownMs) return;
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
    const arah = tapData?.arah || tapObj?.arah || res?.data?.arah || device.arah || 'MASUK';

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
    logEvent('success', `✅ [${device.name}] ${rfid} -> ${personName} (${arah})`);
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
      const qCount = db.getPendingQueueCount();
      logEvent('warn', `💾 [${device.name}] Offline — antrean SQLite (${qCount}): ${rfid}`);
    } else {
      logEvent('error', `❌ [${device.name}] ${rfid}: ${errMsg}`);
    }
  }
}

function processReaderChunk(device, chunk) {
  const cfg = loadConfig();
  if (cfg.rawHexInspector) {
    logEvent('info', `[RAW HEX • ${device.name}] (${chunk.length}B): ${chunk.toString('hex').toUpperCase()}`);
  }

  const proto = device.protocolMode || 'HW_VX6330K';
  if (proto === 'ASCII') {
    extractEpcCandidates(chunk).forEach((epc) => handleEpcDetected(epc, device, `${device.readerMode}/ASCII`));
    return;
  }

  const prev = rxBuffers.get(device.id) || Buffer.alloc(0);
  let buf = Buffer.concat([prev, chunk]);
  if (buf.length > 8192) buf = buf.subarray(buf.length - 4096);

  const foundEpcs = [];
  let offset = 0;
  while (offset + 5 <= buf.length) {
    const len = buf[offset];
    if (len >= 5 && len <= 120 && offset + len + 1 <= buf.length) {
      const frame = buf.subarray(offset, offset + len + 1);
      const expectedCrc = calcVxCrc16(frame, len - 1);
      const packetCrc = frame[len - 1] | (frame[len] << 8);
      if (expectedCrc === packetCrc) {
        const cmd = frame[2];
        const status = frame[3];
        if ((cmd === 0xee || cmd === 0x01 || cmd === 0x0f) && (status === 0x00 || status === 0x01 || status === 0x02 || status === 0x03)) {
          const candidates = [
            { epcLenIdx: 6, epcStartIdx: 7 },
            { epcLenIdx: 5, epcStartIdx: 6 },
            { epcLenIdx: 4, epcStartIdx: 5 },
          ];
          for (const c of candidates) {
            if (c.epcLenIdx < len - 1) {
              const epcLen = frame[c.epcLenIdx];
              if (epcLen >= 4 && epcLen <= 32 && c.epcStartIdx + epcLen <= len - 1) {
                foundEpcs.push(frame.subarray(c.epcStartIdx, c.epcStartIdx + epcLen).toString('hex').toUpperCase());
                break;
              }
            }
          }
        }
        offset += len + 1;
        continue;
      }
    }
    if (buf[offset] === 0xbb && offset + 8 <= buf.length) {
      const endIdx = buf.indexOf(0x7e, offset + 5);
      if (endIdx > offset + 8 && endIdx - offset <= 64) {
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

  const remaining = offset < buf.length ? buf.subarray(Math.max(offset, buf.length - 128)) : Buffer.alloc(0);
  rxBuffers.set(device.id, remaining);

  if (foundEpcs.length > 0) {
    [...new Set(foundEpcs)].forEach((epc) => handleEpcDetected(epc, device, `${device.readerMode}/VX-BIN`));
    rxBuffers.set(device.id, Buffer.alloc(0));
    return;
  }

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

function connectDevice(device) {
  if (!device || device.enabled === false) return;
  const mode = device.readerMode || 'TCP_CLIENT';

  if (mode === 'HID_WEDGE') {
    logEvent('warn', `[${device.name}] Mode HID_WEDGE tidak tersedia di headless server (gunakan TCP_CLIENT/TCP_SERVER/SERIAL).`);
    return;
  }

  if (mode === 'TCP_CLIENT') {
    const host = device.tcpHost || '192.168.1.201';
    const port = Number(device.tcpPort || 6000);
    const sock = new net.Socket();
    sock.setKeepAlive(true, 10000);
    sock.connect(port, host, () => {
      logEvent('success', `🟢 [${device.name}] Terhubung ke ${host}:${port}`);
    });
    sock.on('data', (chunk) => processReaderChunk(device, chunk));
    sock.on('error', (err) => logEvent('error', `[${device.name}] TCP Error: ${err.message}`));
    sock.on('close', () => {
      const timer = setTimeout(() => connectDevice(device), 5000);
      activeConnections.set(device.id, { mode, handle: null, reconnectTimer: timer });
    });
    activeConnections.set(device.id, { mode, handle: sock, reconnectTimer: null });
  } else if (mode === 'TCP_SERVER') {
    const port = Number(device.tcpPort || 6000);
    const srv = net.createServer((clientSock) => {
      logEvent('success', `🟢 [${device.name}] Reader masuk dari ${clientSock.remoteAddress}`);
      clientSock.on('data', (chunk) => processReaderChunk(device, chunk));
    });
    srv.listen(port, '0.0.0.0', () => logEvent('info', `[${device.name}] TCP Server listening :${port}`));
    srv.on('error', (err) => logEvent('error', `[${device.name}] Server error: ${err.message}`));
    activeConnections.set(device.id, { mode, handle: srv, reconnectTimer: null });
  } else if (mode === 'SERIAL' && SerialPort) {
    const spPath = device.serialPath || '/dev/ttyUSB0';
    const baudRate = Number(device.serialBaudRate || 115200);
    const port = new SerialPort({ path: spPath, baudRate, autoOpen: true });
    port.on('open', () => logEvent('success', `🟢 [${device.name}] Serial terbuka (${spPath})`));
    port.on('data', (chunk) => processReaderChunk(device, chunk));
    port.on('error', (err) => logEvent('error', `[${device.name}] Serial error: ${err.message}`));
    activeConnections.set(device.id, { mode, handle: port, reconnectTimer: null });
  }
}

async function flushQueue() {
  if (isFlushing) return;
  const config = loadConfig();
  if (!config.serverUrl || db.getPendingQueueCount() === 0) return;
  isFlushing = true;
  let sentCount = 0;
  try {
    while (true) {
      const batch = db.getPendingQueue(25);
      if (batch.length === 0) break;
      let netErr = false;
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
            db.markQueueRetry(item.id, err.message);
            netErr = true;
            break;
          } else {
            db.removeQueueItem(item.id);
          }
        }
      }
      if (netErr) break;
    }
    if (sentCount > 0) logEvent('success', `🔄 Sync SQLite: ${sentCount} antrean terkirim.`);
  } finally {
    isFlushing = false;
  }
}

async function sendHeartbeats() {
  const config = loadConfig();
  const cleanUrl = String(config.serverUrl || '').replace(/\/+$/, '');
  const enabledDevices = (config.devices || []).filter((d) => d.enabled !== false && d.deviceId);
  if (!cleanUrl || enabledDevices.length === 0) return;
  await Promise.all(
    enabledDevices.map(async (dev) => {
      try {
        await axios.post(
          `${cleanUrl}/api/attendance/devices/heartbeat`,
          { device_id: dev.deviceId, version: 'headless-uhf-2.0.0' },
          { timeout: 5000 }
        );
      } catch {}
    })
  );
}

(async () => {
  await db.initDatabase(SQLITE_DB_PATH, LEGACY_QUEUE_PATH, LEGACY_CONFIG_PATH, DEFAULT_CONFIG, DEFAULT_DEVICE);

  if (fs.existsSync(HEADLESS_ENV_CONFIG)) {
    try {
      const ext = JSON.parse(fs.readFileSync(HEADLESS_ENV_CONFIG, 'utf8'));
      const cur = loadConfig();
      db.saveFullConfig({
        ...cur,
        ...(ext.serverUrl ? { serverUrl: ext.serverUrl } : {}),
        ...(Array.isArray(ext.devices) && ext.devices.length > 0 ? { devices: ext.devices } : {}),
      });
      logEvent('info', `Konfigurasi dimuat dari ${HEADLESS_ENV_CONFIG}`);
    } catch (e) {
      logEvent('warn', `Gagal membaca ${HEADLESS_ENV_CONFIG}: ${e.message}`);
    }
  }

  const cfg = loadConfig();
  logEvent('info', `🚀 Absenta RFID Agent (Headless) berjalan -> ${cfg.serverUrl} (${(cfg.devices || []).length} reader)`);
  (cfg.devices || []).forEach(connectDevice);
  sendHeartbeats();
  flushQueue();

  setInterval(sendHeartbeats, Math.max(10, Number(cfg.heartbeatSeconds || 30)) * 1000);
  setInterval(flushQueue, 20000);
})();
