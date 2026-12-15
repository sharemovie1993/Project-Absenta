// Built-in lightweight Web UI for Absenta RFID Agent (Headless Linux / Mini-PC)
// Zero external CDN dependencies — works 100% offline on school LAN.

function renderHeadlessHtml() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Absenta RFID Agent — Headless Web Console</title>
  <style>
    :root {
      --bg: #0f172a; --card: #1e293b; --card-alt: #0b1220; --border: rgba(148,163,184,0.2);
      --text: #f1f5f9; --muted: #94a3b8; --primary: #4f46e5; --primary-2: #6366f1;
      --green: #10b981; --red: #ef4444; --amber: #f59e0b;
    }
    body.light {
      --bg: #f1f5f9; --card: #ffffff; --card-alt: #f8fafc; --border: #cbd5e1;
      --text: #0f172a; --muted: #475569;
    }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
    body { margin: 0; background: var(--bg); color: var(--text); padding: 16px; }
    .container { max-width: 1220px; margin: 0 auto; }
    .topbar {
      background: linear-gradient(135deg, #312e81, #4f46e5); color: #fff;
      padding: 16px 20px; border-radius: 14px; display: flex; flex-wrap: wrap;
      justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px;
    }
    .topbar h1 { margin: 0; font-size: 18px; }
    .topbar p { margin: 2px 0 0; font-size: 12px; opacity: 0.85; }
    .badges { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .pill {
      padding: 5px 11px; border-radius: 999px; font-size: 12px; font-weight: 600;
      background: rgba(255,255,255,0.16); color: #fff; border: 1px solid rgba(255,255,255,0.22);
    }
    .pill.ok { background: rgba(16,185,129,0.25); border-color: rgba(16,185,129,0.5); }
    .pill.err { background: rgba(239,68,68,0.25); border-color: rgba(239,68,68,0.5); }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .stat-card {
      background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px;
    }
    .stat-label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
    .stat-val { font-size: 24px; font-weight: 700; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: 380px 1fr; gap: 16px; }
    @media (max-width: 920px) { .grid { grid-template-columns: 1fr; } }
    .panel {
      background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 16px; margin-bottom: 16px;
    }
    .panel-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 8px; }
    .panel-title { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
    label { display: block; font-size: 12px; font-weight: 600; margin: 10px 0 4px; color: var(--muted); }
    input, select {
      width: 100%; padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--card-alt); color: var(--text); font-size: 13px;
    }
    .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .btn {
      padding: 8px 13px; border-radius: 8px; border: 1px solid var(--border); cursor: pointer;
      font-size: 12px; font-weight: 600; background: var(--card-alt); color: var(--text);
    }
    .btn-primary { background: var(--primary); border-color: var(--primary-2); color: #fff; }
    .btn-green { background: #059669; border-color: #10b981; color: #fff; }
    .btn-red { background: #dc2626; border-color: #ef4444; color: #fff; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .dev-item {
      border: 1px solid var(--border); background: var(--card-alt); border-radius: 10px;
      padding: 11px 12px; margin-bottom: 10px;
    }
    .dev-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .dev-meta { font-size: 12px; color: var(--muted); margin-top: 4px; }
    .log-box {
      background: #020617; color: #cbd5e1; border: 1px solid var(--border); border-radius: 10px;
      padding: 12px; height: 390px; overflow-y: auto; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px; line-height: 1.55; white-space: pre-wrap;
    }
    .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; }
    .dot.on { background: var(--green); }
    .dot.off { background: var(--red); }
    .modal-bg {
      display: none; position: fixed; inset: 0; background: rgba(0,0,0,.7); z-index: 99;
      align-items: center; justify-content: center; padding: 16px;
    }
    .modal-bg.show { display: flex; }
    .modal-card {
      background: var(--card); border: 1px solid var(--border); border-radius: 14px;
      width: 100%; max-width: 480px; padding: 20px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="topbar">
      <div>
        <h1>📡 Absenta RFID Agent — Headless Web Console</h1>
        <p id="sub-info">Node.js PM2 Service • SQLite Offline Queue • Remote LAN Console</p>
      </div>
      <div class="badges">
        <button class="btn" onclick="toggleTheme()" id="btn-theme">☀️ Mode Terang</button>
        <span class="pill" id="badge-server">Server: Memeriksa...</span>
        <span class="pill" id="badge-queue">Antrean SQLite: 0</span>
      </div>
    </div>

    <div class="stats">
      <div class="stat-card"><div class="stat-label">Reader Terhubung</div><div class="stat-val" style="color:#818cf8" id="st-conn">0 / 0</div></div>
      <div class="stat-card"><div class="stat-label">Total Tap Sesi Ini</div><div class="stat-val" id="st-total">0</div></div>
      <div class="stat-card"><div class="stat-label">Tap Berhasil</div><div class="stat-val" style="color:var(--green)" id="st-ok">0</div></div>
      <div class="stat-card"><div class="stat-label">Tap Gagal</div><div class="stat-val" style="color:var(--red)" id="st-fail">0</div></div>
      <div class="stat-card"><div class="stat-label">Antrean Offline</div><div class="stat-val" style="color:var(--amber)" id="st-queue">0</div></div>
    </div>

    <div class="grid">
      <div>
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Pengaturan Server & Global</span>
            <button class="btn" onclick="testServer()">Test Server</button>
          </div>
          <label>URL Server Absenta</label>
          <input type="text" id="cfg-url" placeholder="https://simulasi.absenta.id">
          <div class="row2">
            <div><label>Cooldown (Detik)</label><input type="number" id="cfg-cooldown" value="15"></div>
            <div><label>Heartbeat (Detik)</label><input type="number" id="cfg-heartbeat" value="30"></div>
          </div>
          <div style="display:flex; gap:14px; margin-top:12px; font-size:12px; align-items:center;">
            <label style="margin:0; display:flex; gap:6px; align-items:center;"><input type="checkbox" id="cfg-dedup" style="width:auto"> Anti-Dobel</label>
            <label style="margin:0; display:flex; gap:6px; align-items:center;"><input type="checkbox" id="cfg-rawhex" style="width:auto"> Raw Hex Log</label>
          </div>
          <div style="display:flex; gap:8px; margin-top:14px;">
            <button class="btn btn-primary" style="flex:1" onclick="saveGlobalConfig()">💾 Simpan Pengaturan</button>
            <button class="btn" onclick="reconnectAll()">🔄 Reconnect Semua</button>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <span class="panel-title" id="dev-count-title">Daftar Perangkat UHF (0)</span>
            <button class="btn btn-primary" onclick="openDeviceModal()">+ Tambah</button>
          </div>
          <div id="device-list"></div>
        </div>
      </div>

      <div>
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Monitor & Simulasi Tap Manual</span>
            <div style="display:flex; gap:8px;">
              <button class="btn btn-green" onclick="flushQueue()">🔄 Sync Manual</button>
            </div>
          </div>
          <div style="display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
            <select id="tap-device" style="flex:1; min-width:170px;"></select>
            <input type="text" id="tap-code" placeholder="Ketik RFID / NIS / NISN lalu Kirim..." style="flex:2; min-width:200px;">
            <button class="btn btn-primary" onclick="sendManualTap()">Kirim Tap</button>
          </div>
          <div class="log-box" id="log-box">Memuat log...</div>
        </div>
      </div>
    </div>
  </div>

  <!-- Modal Tambah/Edit Device -->
  <div class="modal-bg" id="dev-modal">
    <div class="modal-card">
      <h3 style="margin:0 0 12px; font-size:16px;" id="dev-modal-title">Tambah Perangkat RFID</h3>
      <input type="hidden" id="m-id">
      <label>Nama Reader</label>
      <input type="text" id="m-name" placeholder="Gerbang Utama 1">
      <div class="row2">
        <div><label>Device ID (Sesuai Server)</label><input type="text" id="m-deviceId" placeholder="GATE-UHF-01"></div>
        <div><label>Arah</label>
          <select id="m-arah"><option value="AUTO">AUTO</option><option value="MASUK">MASUK</option><option value="PULANG">PULANG</option></select>
        </div>
      </div>
      <div class="row2">
        <div><label>Target Mode</label>
          <select id="m-targetMode">
            <option value="GERBANG">GERBANG</option>
            <option value="UNIFIED_KEGIATAN">UNIFIED_KEGIATAN</option>
            <option value="KELAS">KELAS</option>
          </select>
        </div>
        <div><label>Kelas ID (Jika Mode KELAS)</label><input type="text" id="m-kelasId" placeholder="Opsional"></div>
      </div>
      <div class="row2">
        <div><label>Mode Koneksi</label>
          <select id="m-readerMode" onchange="toggleModalFields()">
            <option value="TCP_CLIENT">TCP_CLIENT</option>
            <option value="TCP_SERVER">TCP_SERVER</option>
            <option value="SERIAL">SERIAL</option>
          </select>
        </div>
        <div><label>Protokol</label>
          <select id="m-protocolMode"><option value="HW_VX6330K">HW_VX6330K</option><option value="AUTO">AUTO</option></select>
        </div>
      </div>
      <div class="row2" id="m-tcp-row">
        <div><label>IP Reader (TCP_CLIENT)</label><input type="text" id="m-tcpHost" value="192.168.1.201"></div>
        <div><label>Port TCP</label><input type="number" id="m-tcpPort" value="6000"></div>
      </div>
      <div id="m-serial-row" style="display:none">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">
          <label style="margin:0;">Deteksi Port Serial Terpasang</label>
          <button type="button" class="btn" style="padding:4px 9px; font-size:11px;" onclick="scanSerialPorts()">🔍 Scan Port</button>
        </div>
        <select id="m-serial-select" onchange="onSelectSerialPort()" style="margin-top:4px;">
          <option value="">-- Klik Scan Port untuk mendeteksi USB/Serial --</option>
        </select>
        <div class="row2">
          <div><label>Serial Path</label><input type="text" id="m-serialPath" value="/dev/ttyUSB0"></div>
          <div><label>Baud Rate</label><input type="number" id="m-serialBaudRate" value="115200"></div>
        </div>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button class="btn" onclick="closeDeviceModal()">Batal</button>
        <button class="btn btn-primary" onclick="saveDevice()">Simpan & Hubungkan</button>
      </div>
    </div>
  </div>

  <script>
    let currentState = null;
    let configDirty = false;

    function toggleTheme() {
      const light = document.body.classList.toggle('light');
      localStorage.setItem('agent_theme', light ? 'light' : 'dark');
      document.getElementById('btn-theme').textContent = light ? '🌙 Mode Gelap' : '☀️ Mode Terang';
    }
    if (localStorage.getItem('agent_theme') === 'light') toggleTheme();

    async function api(url, opts = {}) {
      const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json' },
        ...opts
      });
      return res.json();
    }

    function toggleModalFields() {
      const mode = document.getElementById('m-readerMode').value;
      document.getElementById('m-tcp-row').style.display = mode === 'SERIAL' ? 'none' : 'grid';
      document.getElementById('m-serial-row').style.display = mode === 'SERIAL' ? 'block' : 'none';
      if (mode === 'SERIAL') scanSerialPorts();
    }

    async function scanSerialPorts() {
      const sel = document.getElementById('m-serial-select');
      if (!sel) return;
      sel.innerHTML = '<option value="">Memindai port serial...</option>';
      try {
        const res = await api('/api/serial-ports');
        const ports = res.ports || [];
        if (ports.length === 0) {
          sel.innerHTML = '<option value="">Belum ada USB Serial terdeteksi (pastikan USB sudah di-passthrough ke VM)</option>';
          return;
        }
        const curPath = document.getElementById('m-serialPath').value;
        sel.innerHTML = '<option value="">-- Pilih dari port terdeteksi (' + ports.length + ') --</option>' +
          ports.map((p) => \`<option value="\${p.path}" \${p.path === curPath ? 'selected' : ''}>\${p.label}</option>\`).join('');
      } catch {
        sel.innerHTML = '<option value="">Gagal memindai port serial</option>';
      }
    }

    function onSelectSerialPort() {
      const val = document.getElementById('m-serial-select').value;
      if (val) document.getElementById('m-serialPath').value = val;
    }

    function openDeviceModal(dev = null) {
      document.getElementById('dev-modal-title').textContent = dev ? 'Edit Perangkat RFID' : 'Tambah Perangkat RFID';
      document.getElementById('m-id').value = dev ? dev.id : '';
      document.getElementById('m-name').value = dev ? dev.name : '';
      document.getElementById('m-deviceId').value = dev ? dev.deviceId : '';
      document.getElementById('m-arah').value = dev ? (dev.arah || 'AUTO') : 'AUTO';
      document.getElementById('m-targetMode').value = dev ? (dev.targetMode || 'GERBANG') : 'GERBANG';
      document.getElementById('m-kelasId').value = dev ? (dev.kelasId || '') : '';
      document.getElementById('m-readerMode').value = dev ? (dev.readerMode || 'TCP_CLIENT') : 'TCP_CLIENT';
      document.getElementById('m-protocolMode').value = dev ? (dev.protocolMode || 'HW_VX6330K') : 'HW_VX6330K';
      document.getElementById('m-tcpHost').value = dev ? (dev.tcpHost || '192.168.1.201') : '192.168.1.201';
      document.getElementById('m-tcpPort').value = dev ? (dev.tcpPort || 6000) : 6000;
      document.getElementById('m-serialPath').value = dev ? (dev.serialPath || '/dev/ttyUSB0') : '/dev/ttyUSB0';
      document.getElementById('m-serialBaudRate').value = dev ? (dev.serialBaudRate || 115200) : 115200;
      toggleModalFields();
      document.getElementById('dev-modal').classList.add('show');
    }

    function closeDeviceModal() { document.getElementById('dev-modal').classList.remove('show'); }

    async function saveDevice() {
      const payload = {
        id: document.getElementById('m-id').value || undefined,
        name: document.getElementById('m-name').value.trim() || 'Reader UHF',
        deviceId: document.getElementById('m-deviceId').value.trim() || 'GATE-UHF-01',
        arah: document.getElementById('m-arah').value,
        targetMode: document.getElementById('m-targetMode').value,
        kelasId: document.getElementById('m-kelasId').value.trim(),
        readerMode: document.getElementById('m-readerMode').value,
        protocolMode: document.getElementById('m-protocolMode').value,
        tcpHost: document.getElementById('m-tcpHost').value.trim(),
        tcpPort: Number(document.getElementById('m-tcpPort').value || 6000),
        serialPath: document.getElementById('m-serialPath').value.trim(),
        serialBaudRate: Number(document.getElementById('m-serialBaudRate').value || 115200),
        enabled: true
      };
      await api('/api/devices', { method: 'POST', body: JSON.stringify(payload) });
      closeDeviceModal();
      refreshState(true);
    }

    async function deleteDevice(id) {
      if (!confirm('Hapus perangkat ini?')) return;
      await api('/api/devices/' + encodeURIComponent(id), { method: 'DELETE' });
      refreshState(true);
    }

    async function reconnectDevice(id) {
      await api('/api/devices/' + encodeURIComponent(id) + '/reconnect', { method: 'POST' });
      refreshState(true);
    }

    async function saveGlobalConfig() {
      await api('/api/config', {
        method: 'POST',
        body: JSON.stringify({
          serverUrl: document.getElementById('cfg-url').value.trim(),
          cooldownSeconds: Number(document.getElementById('cfg-cooldown').value || 15),
          heartbeatSeconds: Number(document.getElementById('cfg-heartbeat').value || 30),
          crossAntennaDedup: document.getElementById('cfg-dedup').checked,
          rawHexInspector: document.getElementById('cfg-rawhex').checked
        })
      });
      configDirty = false;
      refreshState(true);
    }

    async function reconnectAll() { await api('/api/reconnect-all', { method: 'POST' }); refreshState(true); }
    async function flushQueue() { await api('/api/flush', { method: 'POST' }); refreshState(true); }
    async function testServer() { await api('/api/test-server', { method: 'POST' }); refreshState(true); }

    async function sendManualTap() {
      const deviceId = document.getElementById('tap-device').value;
      const code = document.getElementById('tap-code').value.trim();
      if (!code) return;
      document.getElementById('tap-code').value = '';
      await api('/api/tap', { method: 'POST', body: JSON.stringify({ deviceId, code }) });
      refreshState(true);
    }

    ['cfg-url','cfg-cooldown','cfg-heartbeat','cfg-dedup','cfg-rawhex'].forEach((id) => {
      document.getElementById(id).addEventListener('input', () => { configDirty = true; });
    });
    document.getElementById('tap-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendManualTap(); });

    async function refreshState(forceCfg = false) {
      try {
        const data = await api('/api/state');
        currentState = data;
        const devs = data.config?.devices || [];
        const states = data.deviceStates || {};
        const connectedCount = devs.filter((d) => states[d.id]?.connected).length;

        document.getElementById('st-conn').textContent = connectedCount + ' / ' + devs.length;
        document.getElementById('st-total').textContent = data.stats?.totalTaps || 0;
        document.getElementById('st-ok').textContent = data.stats?.successTaps || 0;
        document.getElementById('st-fail').textContent = data.stats?.failedTaps || 0;
        document.getElementById('st-queue').textContent = data.queueCount || 0;
        document.getElementById('badge-queue').textContent = 'Antrean SQLite: ' + (data.queueCount || 0);

        const srvPill = document.getElementById('badge-server');
        srvPill.textContent = 'Server: ' + (data.serverStatus?.online ? 'Online' : 'Offline');
        srvPill.className = 'pill ' + (data.serverStatus?.online ? 'ok' : 'err');

        if (!configDirty || forceCfg) {
          document.getElementById('cfg-url').value = data.config?.serverUrl || '';
          document.getElementById('cfg-cooldown').value = data.config?.cooldownSeconds ?? 15;
          document.getElementById('cfg-heartbeat').value = data.config?.heartbeatSeconds ?? 30;
          document.getElementById('cfg-dedup').checked = data.config?.crossAntennaDedup !== false;
          document.getElementById('cfg-rawhex').checked = !!data.config?.rawHexInspector;
        }

        document.getElementById('dev-count-title').textContent = 'Daftar Perangkat UHF (' + devs.length + ')';
        const listEl = document.getElementById('device-list');
        listEl.innerHTML = devs.map((d) => {
          const st = states[d.id] || {};
          const connInfo = d.readerMode === 'SERIAL' ? d.serialPath : ((d.tcpHost || '0.0.0.0') + ':' + (d.tcpPort || 6000));
          return \`
            <div class="dev-item">
              <div class="dev-top">
                <div><span class="dot \${st.connected ? 'on' : 'off'}"></span><strong>\${d.name}</strong></div>
                <div style="display:flex; gap:6px;">
                  <button class="btn" onclick='openDeviceModal(\${JSON.stringify(d)})'>Edit</button>
                  <button class="btn" onclick="reconnectDevice('\${d.id}')">↻</button>
                  <button class="btn btn-red" onclick="deleteDevice('\${d.id}')">×</button>
                </div>
              </div>
              <div class="dev-meta">\${d.deviceId} • \${d.targetMode || 'GERBANG'} • \${d.readerMode} (\${connInfo})</div>
              <div class="dev-meta" style="color:\${st.connected ? 'var(--green)' : 'var(--amber)'}">\${st.message || (st.connected ? 'Terhubung' : 'Menunggu koneksi...')}</div>
            </div>
          \`;
        }).join('') || '<div style="font-size:12px;color:var(--muted)">Belum ada perangkat.</div>';

        const sel = document.getElementById('tap-device');
        const prevVal = sel.value;
        sel.innerHTML = devs.map((d) => \`<option value="\${d.id}">\${d.name} (\${d.deviceId})</option>\`).join('');
        if (prevVal && devs.some((d) => d.id === prevVal)) sel.value = prevVal;

        const logEl = document.getElementById('log-box');
        const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 40;
        logEl.textContent = (data.logs || []).join('\\n') || 'Belum ada aktivitas.';
        if (atBottom) logEl.scrollTop = logEl.scrollHeight;
      } catch (e) {}
    }

    refreshState(true);
    setInterval(() => refreshState(false), 1800);
  </script>
</body>
</html>`;
}

module.exports = { renderHeadlessHtml };
