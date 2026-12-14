const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const axios = require('axios');

let mainWindow = null;
let tcpClient = null;
let tcpServer = null;
let serialPortInstance = null;
let heartbeatTimer = null;
let queueFlushTimer = null;

// Deduplikasi EPC UHF (UHF reader membaca kartu puluhan kali per detik)
const recentTapMap = new Map();

const CONFIG_PATH = path.join(app.getPath('userData'), 'agent-config.json');
const QUEUE_PATH = path.join(app.getPath('userData'), 'offline-queue.json');

const DEFAULT_CONFIG = {
  serverUrl: 'https://smkn1pld.absenta.id',
  deviceId: 'GATE-UHF-01',
  arah: 'AUTO',
  readerMode: 'TCP_CLIENT', // TCP_CLIENT | TCP_SERVER | SERIAL | HID_WEDGE
  tcpHost: '192.168.1.200',
  tcpPort: 6000,
  serialPath: 'COM3',
  serialBaudRate: 115200,
  cooldownSeconds: 15,
  heartbeatSeconds: 30,
};

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) };
    }
  } catch {}
  return { ...DEFAULT_CONFIG };
}

function saveConfig(cfg) {
  const merged = { ...DEFAULT_CONFIG, ...cfg };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

function loadQueue() {
  try {
    if (fs.existsSync(QUEUE_PATH)) {
      const arr = JSON.parse(fs.readFileSync(QUEUE_PATH, 'utf8'));
      return Array.isArray(arr) ? arr : [];
    }
  } catch {}
  return [];
}

function saveQueue(arr) {
  try {
    fs.writeFileSync(QUEUE_PATH, JSON.stringify(arr, null, 2), 'utf8');
  } catch {}
}

function emitUi(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function logEvent(level, message, meta = null) {
  const entry = {
    time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
    level,
    message,
    meta,
  };
  emitUi('agent:log', entry);
}

/**
 * Normalisasi data mentah dari reader UHF (ASCII, CSV, JSON, atau frame hex EPC)
 */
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
    // Jika JSON payload dari middleware reader
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line);
        const val = obj.epc || obj.rfid || obj.uid || obj.tag;
        if (val) epcs.push(String(val).trim().toUpperCase());
        continue;
      } catch {}
    }
    // Bersihkan karakter kontrol non-printable
    const clean = line.replace(/[^\w\-:]/g, '').trim().toUpperCase();
    if (clean.length >= 4) {
      epcs.push(clean);
    }
  }

  // Fallback jika reader mengirim binary frame mentah (bukan ASCII)
  if (epcs.length === 0 && Buffer.isBuffer(rawBufferOrString) && rawBufferOrString.length >= 6) {
    const hex = rawBufferOrString.toString('hex').toUpperCase();
    // Format umum UHF Chafon / Hopeland / Impinj serial frame: ambil hex bersih jika panjang wajar
    if (hex.length >= 8 && hex.length <= 64) {
      epcs.push(hex);
    }
  }

  return [...new Set(epcs)];
}

async function sendTapToServer(rfid, config, options = {}) {
  const cleanUrl = String(config.serverUrl || '').replace(/\/+$/, '');
  const endpoint = `${cleanUrl}/api/attendance/devices/tap`;
  const payload = {
    device_id: config.deviceId,
    rfid,
    arah: config.arah || 'AUTO',
    waktu_tap: options.waktu_tap || new Date().toISOString(),
    is_offline_sync: Boolean(options.is_offline_sync),
    version: 'electron-uhf-1.0.0',
  };

  const res = await axios.post(endpoint, payload, { timeout: 8000 });
  return res.data;
}

async function handleEpcDetected(rawEpc, source = 'READER') {
  const config = loadConfig();
  const rfid = String(rawEpc || '').trim().toUpperCase();
  if (!rfid) return;

  const cooldownMs = Math.max(1, Number(config.cooldownSeconds || 15)) * 1000;
  const now = Date.now();
  const lastSeen = recentTapMap.get(rfid) || 0;

  if (now - lastSeen < cooldownMs) {
    return; // Abaikan duplikasi pantulan gelombang UHF dalam masa cooldown
  }
  recentTapMap.set(rfid, now);

  // Bersihkan map jika terlalu besar
  if (recentTapMap.size > 2000) {
    for (const [k, ts] of recentTapMap.entries()) {
      if (now - ts > cooldownMs * 2) recentTapMap.delete(k);
    }
  }

  logEvent('info', `[${source}] Kartu terbaca: ${rfid}`);

  try {
    const res = await sendTapToServer(rfid, config);
    const msg = res?.data?.message || res?.message || 'Tap tercatat';
    logEvent('success', `✅ ${rfid} -> ${msg}`);
    emitUi('agent:tap-result', { ok: true, rfid, message: msg, data: res?.data });
  } catch (err) {
    const errMsg = err?.response?.data?.message || err.message || 'Gagal kirim ke server';
    // Jika error jaringan/server down, simpan ke offline queue; jika error validasi (400 kartu tidak dikenal), jangan antre
    if (!err?.response || err.response.status >= 500) {
      const queue = loadQueue();
      queue.push({ rfid, waktu_tap: new Date().toISOString(), arah: config.arah || 'AUTO' });
      saveQueue(queue);
      emitUi('agent:queue-count', queue.length);
      logEvent('warn', `⚠️ Offline/Server error, masuk antrean (${queue.length}): ${rfid} (${errMsg})`);
    } else {
      logEvent('error', `❌ ${rfid}: ${errMsg}`);
    }
    emitUi('agent:tap-result', { ok: false, rfid, message: errMsg });
  }
}

async function flushOfflineQueue() {
  const queue = loadQueue();
  if (queue.length === 0) {
    emitUi('agent:queue-count', 0);
    return;
  }

  const config = loadConfig();
  const remaining = [];
  let sentCount = 0;

  for (const item of queue) {
    try {
      await sendTapToServer(item.rfid, { ...config, arah: item.arah || config.arah }, {
        waktu_tap: item.waktu_tap,
        is_offline_sync: true,
      });
      sentCount++;
    } catch (err) {
      if (!err?.response || err.response.status >= 500) {
        remaining.push(item);
      }
    }
  }

  saveQueue(remaining);
  emitUi('agent:queue-count', remaining.length);
  if (sentCount > 0) {
    logEvent('success', `🔄 Sinkronisasi antrean offline: ${sentCount} tap berhasil dikirim.`);
  }
}

async function sendHeartbeat() {
  const config = loadConfig();
  const cleanUrl = String(config.serverUrl || '').replace(/\/+$/, '');
  if (!cleanUrl || !config.deviceId) return;

  try {
    await axios.post(
      `${cleanUrl}/api/attendance/devices/heartbeat`,
      {
        device_id: config.deviceId,
        version: 'electron-uhf-1.0.0',
      },
      { timeout: 5000 }
    );
    emitUi('agent:server-status', { online: true, lastCheck: new Date().toLocaleTimeString('id-ID') });
  } catch {
    emitUi('agent:server-status', { online: false, lastCheck: new Date().toLocaleTimeString('id-ID') });
  }
}

function stopReaderConnections() {
  if (tcpClient) {
    tcpClient.destroy();
    tcpClient = null;
  }
  if (tcpServer) {
    tcpServer.close();
    tcpServer = null;
  }
  if (serialPortInstance && serialPortInstance.isOpen) {
    try {
      serialPortInstance.close();
    } catch {}
    serialPortInstance = null;
  }
  emitUi('agent:reader-status', { connected: false, detail: 'Terputus' });
}

function startReaderConnection(config) {
  stopReaderConnections();

  const mode = config.readerMode || 'TCP_CLIENT';

  if (mode === 'HID_WEDGE') {
    emitUi('agent:reader-status', { connected: true, detail: 'Mode Keyboard Wedge (HID) Siap' });
    logEvent('info', 'Mode Keyboard Wedge (HID) aktif. Arahkan kursor pada kotak scan.');
    return;
  }

  if (mode === 'TCP_CLIENT') {
    const host = config.tcpHost || '192.168.1.200';
    const port = Number(config.tcpPort || 6000);
    tcpClient = new net.Socket();

    tcpClient.connect(port, host, () => {
      emitUi('agent:reader-status', { connected: true, detail: `TCP Terhubung ke ${host}:${port}` });
      logEvent('success', `Terhubung ke UHF Reader TCP ${host}:${port}`);
    });

    tcpClient.on('data', (chunk) => {
      const epcs = extractEpcCandidates(chunk);
      epcs.forEach((epc) => handleEpcDetected(epc, 'TCP_CLIENT'));
    });

    tcpClient.on('error', (err) => {
      emitUi('agent:reader-status', { connected: false, detail: `Error TCP: ${err.message}` });
      logEvent('error', `Koneksi TCP Reader error: ${err.message}`);
    });

    tcpClient.on('close', () => {
      emitUi('agent:reader-status', { connected: false, detail: 'Koneksi TCP ditutup' });
    });
    return;
  }

  if (mode === 'TCP_SERVER') {
    const port = Number(config.tcpPort || 6000);
    tcpServer = net.createServer((socket) => {
      const remote = `${socket.remoteAddress}:${socket.remotePort}`;
      logEvent('info', `UHF Reader terhubung masuk dari ${remote}`);
      emitUi('agent:reader-status', { connected: true, detail: `TCP Server aktif (:${port}) • ${remote}` });
      socket.on('data', (chunk) => {
        const epcs = extractEpcCandidates(chunk);
        epcs.forEach((epc) => handleEpcDetected(epc, 'TCP_SERVER'));
      });
    });

    tcpServer.listen(port, '0.0.0.0', () => {
      emitUi('agent:reader-status', { connected: true, detail: `Menunggu Reader di Port :${port}` });
      logEvent('success', `TCP Server listening di 0.0.0.0:${port}`);
    });

    tcpServer.on('error', (err) => {
      emitUi('agent:reader-status', { connected: false, detail: `Error TCP Server: ${err.message}` });
      logEvent('error', `TCP Server error: ${err.message}`);
    });
    return;
  }

  if (mode === 'SERIAL') {
    try {
      const { SerialPort } = require('serialport');
      const portPath = config.serialPath || 'COM3';
      const baudRate = Number(config.serialBaudRate || 115200);

      serialPortInstance = new SerialPort({ path: portPath, baudRate });
      serialPortInstance.on('open', () => {
        emitUi('agent:reader-status', { connected: true, detail: `Serial ${portPath} @ ${baudRate}` });
        logEvent('success', `Port Serial ${portPath} (@${baudRate}) terbuka.`);
      });
      serialPortInstance.on('data', (chunk) => {
        const epcs = extractEpcCandidates(chunk);
        epcs.forEach((epc) => handleEpcDetected(epc, 'SERIAL'));
      });
      serialPortInstance.on('error', (err) => {
        emitUi('agent:reader-status', { connected: false, detail: `Serial Error: ${err.message}` });
        logEvent('error', `Serial port error: ${err.message}`);
      });
    } catch (err) {
      emitUi('agent:reader-status', {
        connected: false,
        detail: 'Modul serialport belum ter-compile (jalankan npm install)',
      });
      logEvent('error', `Gagal membuka SerialPort: ${err.message}`);
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 700,
    minWidth: 820,
    minHeight: 580,
    title: 'Absenta UHF RFID Gate Agent',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  const cfg = loadConfig();
  setTimeout(() => {
    startReaderConnection(cfg);
    sendHeartbeat();
    flushOfflineQueue();
  }, 800);

  heartbeatTimer = setInterval(sendHeartbeat, Math.max(10, Number(cfg.heartbeatSeconds || 30)) * 1000);
  queueFlushTimer = setInterval(flushOfflineQueue, 15000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopReaderConnections();
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (queueFlushTimer) clearInterval(queueFlushTimer);
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.handle('agent:get-config', () => loadConfig());
ipcMain.handle('agent:get-queue-count', () => loadQueue().length);
ipcMain.handle('agent:save-config', (_, newCfg) => {
  const saved = saveConfig(newCfg);
  startReaderConnection(saved);
  sendHeartbeat();
  return saved;
});
ipcMain.handle('agent:reconnect', () => {
  const cfg = loadConfig();
  startReaderConnection(cfg);
  return true;
});
ipcMain.handle('agent:disconnect', () => {
  stopReaderConnections();
  return true;
});
ipcMain.handle('agent:simulate-tap', async (_, rfid) => {
  await handleEpcDetected(rfid, 'MANUAL/HID');
  return true;
});
ipcMain.handle('agent:flush-queue', async () => {
  await flushOfflineQueue();
  return loadQueue().length;
});
ipcMain.handle('agent:list-serial-ports', async () => {
  try {
    const { SerialPort } = require('serialport');
    return await SerialPort.list();
  } catch {
    return [];
  }
});
