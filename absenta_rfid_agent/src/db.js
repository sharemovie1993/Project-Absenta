const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

let SQL = null;
let db = null;
let dbFilePath = '';

function persistDbAtomic() {
  if (!db || !dbFilePath) return;
  const data = db.export();
  const buf = Buffer.from(data);
  const tmpPath = `${dbFilePath}.tmp`;
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, dbFilePath);
}

async function initDatabase(targetDbPath, legacyQueueJsonPath, legacyConfigJsonPath, defaultConfig, defaultDeviceFactory) {
  dbFilePath = targetDbPath;
  const dir = path.dirname(dbFilePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  SQL = await initSqlJs();

  if (fs.existsSync(dbFilePath)) {
    const fileBuf = fs.readFileSync(dbFilePath);
    db = new SQL.Database(fileBuf);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      device_id TEXT NOT NULL,
      arah TEXT DEFAULT 'AUTO',
      target_mode TEXT DEFAULT 'GERBANG',
      kelas_id TEXT,
      reader_mode TEXT DEFAULT 'TCP_CLIENT',
      protocol_mode TEXT DEFAULT 'HW_VX6330K',
      tcp_host TEXT,
      tcp_port INTEGER DEFAULT 6000,
      serial_path TEXT,
      serial_baud_rate INTEGER DEFAULT 115200,
      enabled INTEGER DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tap_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      device_name TEXT,
      rfid TEXT NOT NULL,
      arah TEXT DEFAULT 'AUTO',
      waktu_tap TEXT NOT NULL,
      retry_count INTEGER DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tap_queue_created ON tap_queue(id);

    CREATE TABLE IF NOT EXISTS card_cache (
      rfid TEXT PRIMARY KEY,
      person_name TEXT NOT NULL,
      person_role TEXT,
      kelas_jabatan TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tap_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      device_name TEXT,
      rfid TEXT NOT NULL,
      person_name TEXT,
      arah TEXT,
      waktu_tap TEXT NOT NULL,
      sync_status TEXT NOT NULL,
      message TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tap_history_date ON tap_history(created_at);
  `);

  try {
    db.run(`ALTER TABLE devices ADD COLUMN kelas_id TEXT`);
  } catch {}

  // Migrasi satu kali dari agent-config.json lama ke SQLite app_settings & devices
  const existingSettingsCnt = db.exec(`SELECT COUNT(*) FROM app_settings`)?.[0]?.values?.[0]?.[0] || 0;
  if (existingSettingsCnt === 0) {
    let initialCfg = { ...defaultConfig, devices: [defaultDeviceFactory()] };
    if (legacyConfigJsonPath && fs.existsSync(legacyConfigJsonPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(legacyConfigJsonPath, 'utf8'));
        if (Array.isArray(raw.devices) && raw.devices.length > 0) {
          initialCfg = { ...defaultConfig, ...raw };
        } else {
          initialCfg = {
            ...defaultConfig,
            ...raw,
            devices: [
              {
                ...defaultDeviceFactory(),
                id: 'dev_migrated_1',
                name: raw.deviceId || 'Gerbang Utama 1',
                deviceId: raw.deviceId || 'GATE-UHF-01',
                arah: raw.arah || 'AUTO',
                readerMode: raw.readerMode || 'TCP_CLIENT',
                tcpHost: raw.tcpHost || '192.168.1.200',
                tcpPort: Number(raw.tcpPort || 6000),
                serialPath: raw.serialPath || 'COM3',
                serialBaudRate: Number(raw.serialBaudRate || 115200),
                enabled: true,
              },
            ],
          };
        }
        fs.renameSync(legacyConfigJsonPath, `${legacyConfigJsonPath}.migrated.bak`);
      } catch {}
    }
    saveFullConfigInternal(initialCfg, false);
  }

  // Migrasi satu kali antrean lama dari offline-queue.json (jika ada)
  if (legacyQueueJsonPath && fs.existsSync(legacyQueueJsonPath)) {
    try {
      const legacyArr = JSON.parse(fs.readFileSync(legacyQueueJsonPath, 'utf8'));
      if (Array.isArray(legacyArr) && legacyArr.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO tap_queue (device_id, device_name, rfid, arah, waktu_tap, created_at) VALUES (?, ?, ?, ?, ?, ?)`
        );
        const nowIso = new Date().toISOString();
        for (const item of legacyArr) {
          if (item?.rfid) {
            stmt.run([
              item.deviceId || 'GATE-UHF-01',
              item.deviceName || item.deviceId || 'Gerbang',
              String(item.rfid).trim().toUpperCase(),
              item.arah || 'AUTO',
              item.waktu_tap || nowIso,
              nowIso,
            ]);
          }
        }
        stmt.free();
      }
      fs.renameSync(legacyQueueJsonPath, `${legacyQueueJsonPath}.migrated.bak`);
    } catch {}
  }

  persistDbAtomic();
  return db;
}

function enqueueTap({ deviceId, deviceName, rfid, arah, waktu_tap, lastError }) {
  if (!db) return;
  const nowIso = new Date().toISOString();
  db.run(
    `INSERT INTO tap_queue (device_id, device_name, rfid, arah, waktu_tap, last_error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [deviceId, deviceName || deviceId, rfid, arah || 'AUTO', waktu_tap || nowIso, lastError || null, nowIso]
  );
  persistDbAtomic();
}

function getPendingQueue(limit = 100) {
  if (!db) return [];
  const stmt = db.prepare(`SELECT * FROM tap_queue ORDER BY id ASC LIMIT ?`);
  stmt.bind([limit]);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function removeQueueItem(id) {
  if (!db) return;
  db.run(`DELETE FROM tap_queue WHERE id = ?`, [id]);
  persistDbAtomic();
}

function markQueueRetry(id, errorMessage) {
  if (!db) return;
  db.run(`UPDATE tap_queue SET retry_count = retry_count + 1, last_error = ? WHERE id = ?`, [
    String(errorMessage || '').slice(0, 250),
    id,
  ]);
  persistDbAtomic();
}

function getPendingQueueCount() {
  if (!db) return 0;
  const res = db.exec(`SELECT COUNT(*) AS cnt FROM tap_queue`);
  return res?.[0]?.values?.[0]?.[0] || 0;
}

function upsertCardCache(rfid, personName, personRole, kelasJabatan) {
  if (!db || !rfid || !personName) return;
  db.run(
    `INSERT INTO card_cache (rfid, person_name, person_role, kelas_jabatan, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(rfid) DO UPDATE SET
       person_name = excluded.person_name,
       person_role = excluded.person_role,
       kelas_jabatan = excluded.kelas_jabatan,
       updated_at = excluded.updated_at`,
    [String(rfid).toUpperCase(), personName, personRole || null, kelasJabatan || null, new Date().toISOString()]
  );
  persistDbAtomic();
}

function lookupCardCache(rfid) {
  if (!db || !rfid) return null;
  const stmt = db.prepare(`SELECT * FROM card_cache WHERE rfid = ? LIMIT 1`);
  stmt.bind([String(rfid).toUpperCase()]);
  const found = stmt.step() ? stmt.getAsObject() : null;
  stmt.free();
  return found;
}

function recordTapHistory({ deviceId, deviceName, rfid, personName, arah, waktu_tap, syncStatus, message }) {
  if (!db) return;
  db.run(
    `INSERT INTO tap_history (device_id, device_name, rfid, person_name, arah, waktu_tap, sync_status, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      deviceId,
      deviceName || deviceId,
      rfid,
      personName || null,
      arah || 'AUTO',
      waktu_tap || new Date().toISOString(),
      syncStatus,
      message || null,
      new Date().toISOString(),
    ]
  );
  persistDbAtomic();
}

function getTodayStats() {
  if (!db) return { total: 0, success: 0, fail: 0 };
  const todayPrefix = `${new Date().toISOString().slice(0, 10)}%`;
  const res = db.exec(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN sync_status IN ('SYNCED', 'OFFLINE_QUEUED') THEN 1 ELSE 0 END) AS success,
       SUM(CASE WHEN sync_status = 'REJECTED' THEN 1 ELSE 0 END) AS fail
     FROM tap_history
     WHERE created_at LIKE ?`,
    [todayPrefix]
  );
  const row = res?.[0]?.values?.[0];
  return {
    total: Number(row?.[0] || 0),
    success: Number(row?.[1] || 0),
    fail: Number(row?.[2] || 0),
  };
}

function saveFullConfigInternal(cfg, persist = true) {
  if (!db) return cfg;
  const nowIso = new Date().toISOString();
  const settingKeys = [
    'serverUrl',
    'cooldownSeconds',
    'crossAntennaDedup',
    'heartbeatSeconds',
    'soundEnabled',
    'rawHexInspector',
    'minimizeToTray',
  ];
  for (const k of settingKeys) {
    if (cfg[k] !== undefined) {
      db.run(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [k, String(cfg[k]), nowIso]
      );
    }
  }

  if (Array.isArray(cfg.devices)) {
    db.run(`DELETE FROM devices`);
    const stmt = db.prepare(
      `INSERT INTO devices (id, name, device_id, arah, target_mode, kelas_id, reader_mode, protocol_mode, tcp_host, tcp_port, serial_path, serial_baud_rate, enabled, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const d of cfg.devices) {
      stmt.run([
        d.id,
        d.name || d.deviceId || 'Reader',
        d.deviceId || 'GATE-UHF-01',
        d.arah || 'AUTO',
        d.targetMode || 'GERBANG',
        d.kelasId || null,
        d.readerMode || 'TCP_CLIENT',
        d.protocolMode || 'HW_VX6330K',
        d.tcpHost || '192.168.1.201',
        Number(d.tcpPort || 6000),
        d.serialPath || 'COM3',
        Number(d.serialBaudRate || 115200),
        d.enabled === false ? 0 : 1,
        nowIso,
      ]);
    }
    stmt.free();
  }

  if (persist) persistDbAtomic();
  return getFullConfig(cfg);
}

function getFullConfig(defaultConfig = {}) {
  if (!db) return { ...defaultConfig, devices: defaultConfig.devices || [] };
  const settingsMap = {};
  const sStmt = db.prepare(`SELECT key, value FROM app_settings`);
  while (sStmt.step()) {
    const row = sStmt.getAsObject();
    settingsMap[row.key] = row.value;
  }
  sStmt.free();

  const devices = [];
  const dStmt = db.prepare(`SELECT * FROM devices ORDER BY rowid ASC`);
  while (dStmt.step()) {
    const r = dStmt.getAsObject();
    devices.push({
      id: r.id,
      name: r.name,
      deviceId: r.device_id,
      arah: r.arah || 'AUTO',
      targetMode: r.target_mode || 'GERBANG',
      kelasId: r.kelas_id || '',
      readerMode: r.reader_mode || 'TCP_CLIENT',
      protocolMode: r.protocol_mode || 'HW_VX6330K',
      tcpHost: r.tcp_host || '192.168.1.201',
      tcpPort: Number(r.tcp_port || 6000),
      serialPath: r.serial_path || 'COM3',
      serialBaudRate: Number(r.serial_baud_rate || 115200),
      enabled: Number(r.enabled) !== 0,
    });
  }
  dStmt.free();

  return {
    serverUrl: settingsMap.serverUrl ?? defaultConfig.serverUrl ?? 'https://smkn1pld.absenta.id',
    cooldownSeconds: Number(settingsMap.cooldownSeconds ?? defaultConfig.cooldownSeconds ?? 15),
    crossAntennaDedup:
      settingsMap.crossAntennaDedup !== undefined
        ? settingsMap.crossAntennaDedup === 'true'
        : defaultConfig.crossAntennaDedup !== false,
    heartbeatSeconds: Number(settingsMap.heartbeatSeconds ?? defaultConfig.heartbeatSeconds ?? 30),
    soundEnabled:
      settingsMap.soundEnabled !== undefined
        ? settingsMap.soundEnabled === 'true'
        : defaultConfig.soundEnabled !== false,
    rawHexInspector:
      settingsMap.rawHexInspector !== undefined
        ? settingsMap.rawHexInspector === 'true'
        : Boolean(defaultConfig.rawHexInspector),
    minimizeToTray:
      settingsMap.minimizeToTray !== undefined
        ? settingsMap.minimizeToTray === 'true'
        : Boolean(defaultConfig.minimizeToTray),
    devices,
  };
}

function saveKelasList(list) {
  if (!db) return [];
  const clean = Array.isArray(list) ? list : [];
  const nowIso = new Date().toISOString();
  db.run(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    ['kelas_list_json', JSON.stringify(clean), nowIso]
  );
  persistDbAtomic();
  return clean;
}

function getKelasList() {
  if (!db) return [];
  try {
    const stmt = db.prepare(`SELECT value FROM app_settings WHERE key = 'kelas_list_json'`);
    let raw = '';
    if (stmt.step()) raw = stmt.getAsObject().value || '';
    stmt.free();
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

module.exports = {
  initDatabase,
  getFullConfig,
  saveFullConfig: (cfg) => saveFullConfigInternal(cfg, true),
  saveKelasList,
  getKelasList,
  enqueueTap,
  getPendingQueue,
  removeQueueItem,
  markQueueRetry,
  getPendingQueueCount,
  upsertCardCache,
  lookupCardCache,
  recordTapHistory,
  getTodayStats,
};
