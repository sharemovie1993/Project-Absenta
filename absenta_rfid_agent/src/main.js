const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const axios = require('axios');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let tcpClient = null;
let tcpServer = null;
let serialPortInstance = null;
let heartbeatTimer = null;
let queueFlushTimer = null;

// Deduplikasi EPC UHF (UHF reader membaca kartu puluhan kali per detik)
const recentTapMap = new Map();
const dailyStats = { date: '', total: 0, success: 0, fail: 0 };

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
  soundEnabled: true,
  minimizeToTray: false,
};

function syncDailyDate() {
  const today = new Date().toISOString().slice(0, 10);
  if (dailyStats.date !== today) {
    dailyStats.date = today;
    dailyStats.total = 0;
    dailyStats.success = 0;
    dailyStats.fail = 0;
  }
}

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
  emitUi('agent:log', {
    time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
    level,
    message,
    meta,
  });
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
        const val = obj.epc || obj.rfid || obj.uid || obj.tag;
        if (val) epcs.push(String(val).trim().toUpperCase());
        continue;
      } catch {}
    }
    const clean = line.replace(/[^\w\-:]/g, '').trim().toUpperCase();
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
  syncDailyDate();
  const config = loadConfig();
  const rfid = String(rawEpc || '').trim().toUpperCase();
  if (!rfid) return;

  const cooldownMs = Math.max(1, Number(config.cooldownSeconds || 15)) * 1000;
  const now = Date.now();
  const lastSeen = recentTapMap.get(rfid) || 0;

  if (now - lastSeen < cooldownMs) {
    return;
  }
  recentTapMap.set(rfid, now);

  if (recentTapMap.size > 2000) {
    for (const [k, ts] of recentTapMap.entries()) {
      if (now - ts > cooldownMs * 2) recentTapMap.delete(k);
    }
  }

  logEvent('info', `[${source}] Kartu terbaca: ${rfid}`);
  dailyStats.total++;

  try {
    const res = await sendTapToServer(rfid, config);
    const tapData = res?.data?.data || res?.data;
    const msg = res?.data?.message || res?.message || 'Tap tercatat';
    const personName =
      res?.data?.metadata?.nama ||
      tapData?.Siswa?.nama_siswa ||
      tapData?.Guru?.nama_guru ||
      msg;
    const arah = tapData?.arah || res?.data?.arah || config.arah || 'MASUK';

    dailyStats.success++;
    emitUi('agent:stats', { ...dailyStats });
    logEvent('success', `✅ ${rfid} -> ${personName} (${arah})`);
    emitUi('agent:tap-result', {
      ok: true,
      rfid,
      name: personName,
      arah,
      message: msg,
      time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      soundEnabled: config.soundEnabled !== false,
    });
  } catch (err) {
    dailyStats.fail++;
    emitUi('agent:stats', { ...dailyStats });
    const errMsg = err?.response?.data?.message || err.message || 'Gagal kirim ke server';

    if (!err?.response || err.response.status >= 500) {
      const queue = loadQueue();
      queue.push({ rfid, waktu_tap: new Date().toISOString(), arah: config.arah || 'AUTO' });
      saveQueue(queue);
      emitUi('agent:queue-count', queue.length);
      logEvent('warn', `⚠️ Offline/Server error, masuk antrean (${queue.length}): ${rfid} (${errMsg})`);
    } else {
      logEvent('error', `❌ ${rfid}: ${errMsg}`);
    }
    emitUi('agent:tap-result', {
      ok: false,
      rfid,
      name: 'Tap Ditolak / Gagal',
      arah: '-',
      message: errMsg,
      time: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      soundEnabled: config.soundEnabled !== false,
    });
  }
}

async function flushOfflineQueue() {
  const queue = loadQueue();
  if (queue.length === 0) {
    emitUi('agent:queue-count', 0);
    return 0;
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
  return sentCount;
}

async function sendHeartbeat(manualTest = false) {
  const config = loadConfig();
  const cleanUrl = String(config.serverUrl || '').replace(/\/+$/, '');
  if (!cleanUrl || !config.deviceId) {
    return { ok: false, message: 'URL Server & Device ID wajib diisi' };
  }

  try {
    const res = await axios.post(
      `${cleanUrl}/api/attendance/devices/heartbeat`,
      {
        device_id: config.deviceId,
        version: 'electron-uhf-1.0.0',
      },
      { timeout: 5000 }
    );
    const registered = Boolean(res?.data?.data);
    const statusObj = {
      online: true,
      registered,
      deviceName: res?.data?.data?.name || config.deviceId,
      lastCheck: new Date().toLocaleTimeString('id-ID', { hour12: false }),
    };
    emitUi('agent:server-status', statusObj);
    if (manualTest) {
      logEvent(
        registered ? 'success' : 'warn',
        registered
          ? `🌐 Server terhubung! Perangkat terdaftar sebagai "${statusObj.deviceName}".`
          : `🌐 Server terhubung, namun Device ID "${config.deviceId}" belum terdaftar di Absenta.`
      );
    }
    return { ok: true, ...statusObj };
  } catch (err) {
    const statusObj = {
      online: false,
      registered: false,
      lastCheck: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      error: err?.response?.data?.message || err.message,
    };
    emitUi('agent:server-status', statusObj);
    if (manualTest) {
      logEvent('error', `🌐 Gagal terhubung ke server: ${statusObj.error}`);
    }
    return { ok: false, ...statusObj };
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
        detail: 'Modul serialport belum ter-compile',
      });
      logEvent('error', `Gagal membuka SerialPort: ${err.message}`);
    }
  }
}

function setupTray() {
  try {
    // 16x16 indigo dot icon SVG data URI for clean tray without external asset dependency
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="4" fill="#4f46e5"/><circle cx="8" cy="8" r="4" fill="#34d399"/></svg>`;
    const icon = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
    tray = new Tray(icon);
    tray.setToolTip('Absenta UHF RFID Gate Agent');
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
        label: 'Reconnect Reader',
        click: () => startReaderConnection(loadConfig()),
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
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    autoHideMenuBar: true,
    title: 'Absenta UHF RFID Gate Agent',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('close', (e) => {
    const cfg = loadConfig();
    if (!isQuitting && cfg.minimizeToTray && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

app.whenReady().then(() => {
  syncDailyDate();
  createWindow();
  setupTray();

  const cfg = loadConfig();
  setTimeout(() => {
    startReaderConnection(cfg);
    sendHeartbeat();
    flushOfflineQueue();
  }, 800);

  heartbeatTimer = setInterval(() => sendHeartbeat(false), Math.max(10, Number(cfg.heartbeatSeconds || 30)) * 1000);
  queueFlushTimer = setInterval(flushOfflineQueue, 15000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  stopReaderConnections();
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (queueFlushTimer) clearInterval(queueFlushTimer);
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.handle('agent:get-config', () => loadConfig());
ipcMain.handle('agent:get-stats', () => {
  syncDailyDate();
  return { ...dailyStats };
});
ipcMain.handle('agent:get-queue-count', () => loadQueue().length);
ipcMain.handle('agent:save-config', (_, newCfg) => {
  const saved = saveConfig(newCfg);
  startReaderConnection(saved);
  sendHeartbeat(true);
  return saved;
});
ipcMain.handle('agent:test-server', () => sendHeartbeat(true));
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
