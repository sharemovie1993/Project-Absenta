const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const axios = require('axios');
const db = require('./db');
const { renderHeadlessHtml } = require('./headless-ui');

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
const deviceStates = new Map();
const recentLogs = [];
const stats = { totalTaps: 0, successTaps: 0, failedTaps: 0 };
const serverStatus = { online: false, lastCheck: null };
let isFlushing = false;
const UI_PORT = Number(process.env.AGENT_UI_PORT || 3090);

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
  recentLogs.push(line);
  if (recentLogs.length > 200) recentLogs.shift();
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
    stats.totalTaps++;
    stats.successTaps++;
    logEvent('success', `✅ [${device.name}] ${rfid} -> ${personName} (${arah})`);
  } catch (err) {
    stats.totalTaps++;
    stats.failedTaps++;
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

function disconnectDevice(deviceId) {
  const entry = activeConnections.get(deviceId);
  if (!entry) return;
  if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
  try {
    if (entry.handle && typeof entry.handle.destroy === 'function') entry.handle.destroy();
    else if (entry.handle && typeof entry.handle.close === 'function') entry.handle.close();
  } catch {}
  activeConnections.delete(deviceId);
  deviceStates.set(deviceId, { connected: false, message: 'Terputus' });
}

function connectDevice(device) {
  if (!device || device.enabled === false) return;
  disconnectDevice(device.id);
  const mode = device.readerMode || 'TCP_CLIENT';

  if (mode === 'HID_WEDGE') {
    deviceStates.set(device.id, { connected: false, message: 'HID_WEDGE tidak didukung di headless' });
    logEvent('warn', `[${device.name}] Mode HID_WEDGE tidak tersedia di headless server (gunakan TCP_CLIENT/TCP_SERVER/SERIAL).`);
    return;
  }

  if (mode === 'TCP_CLIENT') {
    const host = device.tcpHost || '192.168.1.201';
    const port = Number(device.tcpPort || 6000);
    const sock = new net.Socket();
    sock.setKeepAlive(true, 10000);
    deviceStates.set(device.id, { connected: false, message: `Menghubungkan ke ${host}:${port}...` });
    sock.connect(port, host, () => {
      deviceStates.set(device.id, { connected: true, message: `Terhubung ke ${host}:${port}` });
      logEvent('success', `🟢 [${device.name}] Terhubung ke ${host}:${port}`);
    });
    sock.on('data', (chunk) => processReaderChunk(device, chunk));
    sock.on('error', (err) => {
      deviceStates.set(device.id, { connected: false, message: `TCP Error: ${err.message}` });
      logEvent('error', `[${device.name}] TCP Error: ${err.message}`);
    });
    sock.on('close', () => {
      deviceStates.set(device.id, { connected: false, message: 'Koneksi tertutup, reconnect 5s...' });
      const timer = setTimeout(() => connectDevice(device), 5000);
      activeConnections.set(device.id, { mode, handle: null, reconnectTimer: timer });
    });
    activeConnections.set(device.id, { mode, handle: sock, reconnectTimer: null });
  } else if (mode === 'TCP_SERVER') {
    const port = Number(device.tcpPort || 6000);
    const srv = net.createServer((clientSock) => {
      deviceStates.set(device.id, { connected: true, message: `Reader masuk dari ${clientSock.remoteAddress}` });
      logEvent('success', `🟢 [${device.name}] Reader masuk dari ${clientSock.remoteAddress}`);
      clientSock.on('data', (chunk) => processReaderChunk(device, chunk));
    });
    srv.listen(port, '0.0.0.0', () => {
      deviceStates.set(device.id, { connected: true, message: `Listening TCP :${port}` });
      logEvent('info', `[${device.name}] TCP Server listening :${port}`);
    });
    srv.on('error', (err) => {
      deviceStates.set(device.id, { connected: false, message: `Server Error: ${err.message}` });
      logEvent('error', `[${device.name}] Server error: ${err.message}`);
    });
    activeConnections.set(device.id, { mode, handle: srv, reconnectTimer: null });
  } else if (mode === 'SERIAL' && SerialPort) {
    const spPath = device.serialPath || '/dev/ttyUSB0';
    const baudRate = Number(device.serialBaudRate || 115200);
    const port = new SerialPort({ path: spPath, baudRate, autoOpen: true });
    port.on('open', () => {
      deviceStates.set(device.id, { connected: true, message: `Serial terbuka (${spPath})` });
      logEvent('success', `🟢 [${device.name}] Serial terbuka (${spPath})`);
    });
    port.on('data', (chunk) => processReaderChunk(device, chunk));
    port.on('error', (err) => {
      deviceStates.set(device.id, { connected: false, message: `Serial Error: ${err.message}` });
      logEvent('error', `[${device.name}] Serial error: ${err.message}`);
    });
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
  let anyOk = false;
  await Promise.all(
    enabledDevices.map(async (dev) => {
      try {
        await axios.post(
          `${cleanUrl}/api/attendance/devices/heartbeat`,
          { device_id: dev.deviceId, version: 'headless-uhf-2.0.0' },
          { timeout: 5000 }
        );
        anyOk = true;
      } catch {}
    })
  );
  serverStatus.online = anyOk;
  serverStatus.lastCheck = new Date().toISOString();
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
  });
}

function startWebUiServer() {
  const srv = http.createServer(async (req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    const sendJson = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };

    if (req.method === 'GET' && reqPath === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(renderHeadlessHtml());
    }

    if (req.method === 'GET' && reqPath === '/api/serial-ports') {
      const results = [];
      const seen = new Set();

      const readUsbSysfsInfo = (devPath) => {
        try {
          const devName = path.basename(devPath);
          let dir = fs.realpathSync(`/sys/class/tty/${devName}/device`);
          for (let i = 0; i < 4; i++) {
            const vidFile = path.join(dir, 'idVendor');
            if (fs.existsSync(vidFile)) {
              const readTrim = (f) => {
                try { return fs.readFileSync(path.join(dir, f), 'utf8').trim(); } catch { return ''; }
              };
              return {
                manufacturer: readTrim('manufacturer'),
                product: readTrim('product'),
                vendorId: readTrim('idVendor').toUpperCase(),
                productId: readTrim('idProduct').toUpperCase(),
                serial: readTrim('serial'),
              };
            }
            const parent = path.dirname(dir);
            if (parent === dir) break;
            dir = parent;
          }
        } catch {}
        return null;
      };

      const formatIdentity = (info) => {
        if (!info) return '';
        const name = [info.manufacturer, info.product].filter(Boolean).join(' ');
        const ids = [
          info.vendorId ? `VID:${info.vendorId}` : '',
          info.productId ? `PID:${info.productId}` : '',
          info.serial ? `SN:${info.serial}` : '',
        ].filter(Boolean).join(' ');
        return [name, ids].filter(Boolean).join(' • ');
      };

      // 1. Persistent symlinks di Linux (/dev/serial/by-id) agar aman saat reboot/cabut-colok USB
      try {
        const byIdDir = '/dev/serial/by-id';
        if (fs.existsSync(byIdDir)) {
          for (const name of fs.readdirSync(byIdDir)) {
            const fullPath = path.join(byIdDir, name);
            let target = '';
            try { target = fs.realpathSync(fullPath); } catch {}
            const sysInfo = target ? readUsbSysfsInfo(target) : null;
            const idStr = formatIdentity(sysInfo);
            seen.add(fullPath);
            results.push({
              path: fullPath,
              label: `📌 ${idStr || name} (${target ? path.basename(target) + ', ' : ''}Stabil Reboot)`,
              type: 'by-id',
            });
          }
        }
      } catch {}

      // 2. Detail hardware via serialport.list() + sysfs (filter dummy /dev/ttyS* tanpa identitas)
      if (SerialPort && typeof SerialPort.list === 'function') {
        try {
          const list = await SerialPort.list();
          for (const p of list) {
            if (!p.path || seen.has(p.path)) continue;
            const isDummyTtyS = /^\/dev\/ttyS\d+$/.test(p.path) && !p.vendorId && !p.productId && !p.manufacturer && !p.pnpId;
            if (isDummyTtyS) continue;
            seen.add(p.path);
            const sysInfo = readUsbSysfsInfo(p.path);
            const idStr = formatIdentity({
              manufacturer: p.manufacturer || sysInfo?.manufacturer,
              product: sysInfo?.product || p.friendlyName,
              vendorId: (p.vendorId || sysInfo?.vendorId || '').toUpperCase(),
              productId: (p.productId || sysInfo?.productId || '').toUpperCase(),
              serial: p.serialNumber || sysInfo?.serial,
            });
            results.push({
              path: p.path,
              label: `🔌 ${p.path}${idStr ? ` — ${idStr}` : ''}`,
              type: 'hardware',
            });
          }
        } catch {}
      }

      // 3. Fallback scan /dev/ttyUSB*, /dev/ttyACM*, /dev/ttyAMA*
      try {
        for (const f of fs.readdirSync('/dev')) {
          if (/^tty(USB|ACM|AMA)\d+$/.test(f)) {
            const devPath = `/dev/${f}`;
            if (!seen.has(devPath)) {
              seen.add(devPath);
              const idStr = formatIdentity(readUsbSysfsInfo(devPath));
              results.push({ path: devPath, label: `🔌 ${devPath}${idStr ? ` — ${idStr}` : ''}`, type: 'dev' });
            }
          }
        }
      } catch {}

      return sendJson(200, { ports: results });
    }

    if (req.method === 'GET' && reqPath === '/api/state') {
      const cfg = loadConfig();
      const stObj = {};
      for (const [k, v] of deviceStates.entries()) stObj[k] = v;
      return sendJson(200, {
        config: cfg,
        stats,
        queueCount: db.getPendingQueueCount(),
        deviceStates: stObj,
        logs: recentLogs.slice(-150),
        serverStatus,
      });
    }

    if (req.method === 'POST' && reqPath === '/api/config') {
      const body = await readJsonBody(req);
      const cur = loadConfig();
      const updated = {
        ...cur,
        serverUrl: body.serverUrl !== undefined ? String(body.serverUrl).trim() : cur.serverUrl,
        cooldownSeconds: body.cooldownSeconds !== undefined ? Number(body.cooldownSeconds) : cur.cooldownSeconds,
        heartbeatSeconds: body.heartbeatSeconds !== undefined ? Number(body.heartbeatSeconds) : cur.heartbeatSeconds,
        crossAntennaDedup: body.crossAntennaDedup !== undefined ? !!body.crossAntennaDedup : cur.crossAntennaDedup,
        rawHexInspector: body.rawHexInspector !== undefined ? !!body.rawHexInspector : cur.rawHexInspector,
      };
      db.saveFullConfig(updated);
      logEvent('info', `Pengaturan global diperbarui (${updated.serverUrl}).`);
      await sendHeartbeats();
      return sendJson(200, { success: true });
    }

    if (req.method === 'POST' && reqPath === '/api/devices') {
      const body = await readJsonBody(req);
      const cur = loadConfig();
      const devId = body.id || (crypto.randomUUID ? crypto.randomUUID() : `dev_${Date.now()}`);
      const newDev = { ...DEFAULT_DEVICE(), ...body, id: devId };
      const devices = Array.isArray(cur.devices) ? [...cur.devices] : [];
      const idx = devices.findIndex((d) => d.id === devId);
      if (idx >= 0) devices[idx] = newDev;
      else devices.push(newDev);
      db.saveFullConfig({ ...cur, devices });
      connectDevice(newDev);
      logEvent('info', `Perangkat "${newDev.name}" (${newDev.deviceId}) disimpan.`);
      return sendJson(200, { success: true, device: newDev });
    }

    if (req.method === 'DELETE' && reqPath.startsWith('/api/devices/')) {
      const id = decodeURIComponent(reqPath.replace('/api/devices/', ''));
      disconnectDevice(id);
      const cur = loadConfig();
      const devices = (cur.devices || []).filter((d) => d.id !== id);
      db.saveFullConfig({ ...cur, devices });
      logEvent('info', `Perangkat ${id} dihapus.`);
      return sendJson(200, { success: true });
    }

    if (req.method === 'POST' && reqPath.startsWith('/api/devices/') && reqPath.endsWith('/reconnect')) {
      const id = decodeURIComponent(reqPath.replace('/api/devices/', '').replace('/reconnect', ''));
      const dev = (loadConfig().devices || []).find((d) => d.id === id);
      if (dev) connectDevice(dev);
      return sendJson(200, { success: true });
    }

    if (req.method === 'POST' && reqPath === '/api/reconnect-all') {
      const devs = loadConfig().devices || [];
      devs.forEach(connectDevice);
      return sendJson(200, { success: true });
    }

    if (req.method === 'POST' && reqPath === '/api/test-server') {
      await sendHeartbeats();
      logEvent(serverStatus.online ? 'success' : 'error', serverStatus.online ? '🌐 Server Absenta Online.' : '🔴 Server Absenta Offline / Timeout.');
      return sendJson(200, { success: serverStatus.online });
    }

    if (req.method === 'POST' && reqPath === '/api/flush') {
      await flushQueue();
      return sendJson(200, { success: true });
    }

    if (req.method === 'POST' && reqPath === '/api/tap') {
      const body = await readJsonBody(req);
      const devs = loadConfig().devices || [];
      const dev = devs.find((d) => d.id === body.deviceId) || devs[0];
      if (dev && body.code) await handleEpcDetected(String(body.code).trim(), dev, 'WEB-CONSOLE');
      return sendJson(200, { success: true });
    }

    sendJson(404, { error: 'Not Found' });
  });

  srv.listen(UI_PORT, '0.0.0.0', () => {
    logEvent('info', `🌐 Web UI Console aktif di http://0.0.0.0:${UI_PORT}`);
  });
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
  startWebUiServer();
  (cfg.devices || []).forEach(connectDevice);
  sendHeartbeats();
  flushQueue();

  setInterval(sendHeartbeats, Math.max(10, Number(cfg.heartbeatSeconds || 30)) * 1000);
  setInterval(flushQueue, 20000);
})();
