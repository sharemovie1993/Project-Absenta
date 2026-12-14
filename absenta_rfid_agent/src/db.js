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

async function initDatabase(targetDbPath, legacyQueueJsonPath) {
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

  // Migrasi otomatis antrean lama dari offline-queue.json (jika ada)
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

module.exports = {
  initDatabase,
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
