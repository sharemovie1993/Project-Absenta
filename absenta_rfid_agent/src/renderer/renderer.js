const els = {
  serverUrl: document.getElementById('serverUrl'),
  deviceId: document.getElementById('deviceId'),
  arah: document.getElementById('arah'),
  readerMode: document.getElementById('readerMode'),
  tcpFields: document.getElementById('tcpFields'),
  tcpHostWrap: document.getElementById('tcpHostWrap'),
  tcpHost: document.getElementById('tcpHost'),
  tcpPort: document.getElementById('tcpPort'),
  serialFields: document.getElementById('serialFields'),
  serialPathSelect: document.getElementById('serialPathSelect'),
  serialPath: document.getElementById('serialPath'),
  serialBaudRate: document.getElementById('serialBaudRate'),
  cooldownSeconds: document.getElementById('cooldownSeconds'),
  heartbeatSeconds: document.getElementById('heartbeatSeconds'),
  soundEnabled: document.getElementById('soundEnabled'),
  minimizeToTray: document.getElementById('minimizeToTray'),
  btnScanPorts: document.getElementById('btnScanPorts'),
  btnTestServer: document.getElementById('btnTestServer'),
  btnSave: document.getElementById('btnSave'),
  btnReconnect: document.getElementById('btnReconnect'),
  btnDisconnect: document.getElementById('btnDisconnect'),
  btnFlush: document.getElementById('btnFlush'),
  btnClearLog: document.getElementById('btnClearLog'),
  tapForm: document.getElementById('tapForm'),
  manualRfid: document.getElementById('manualRfid'),
  logList: document.getElementById('logList'),
  badgeReader: document.getElementById('badgeReader'),
  badgeServer: document.getElementById('badgeServer'),
  badgeQueue: document.getElementById('badgeQueue'),
  statTotal: document.getElementById('statTotal'),
  statSuccess: document.getElementById('statSuccess'),
  statFail: document.getElementById('statFail'),
  statQueue: document.getElementById('statQueue'),
  lastTapBanner: document.getElementById('lastTapBanner'),
  lastTapName: document.getElementById('lastTapName'),
  lastTapMeta: document.getElementById('lastTapMeta'),
  lastTapPill: document.getElementById('lastTapPill'),
};

function playBeep(ok) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(ok ? 980 : 280, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (ok ? 0.14 : 0.28));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.15 : 0.3));
  } catch {}
}

function syncModeVisibility() {
  const mode = els.readerMode.value;
  els.tcpFields.classList.toggle('hidden', mode !== 'TCP_CLIENT' && mode !== 'TCP_SERVER');
  els.tcpHostWrap.classList.toggle('hidden', mode !== 'TCP_CLIENT');
  els.serialFields.classList.toggle('hidden', mode !== 'SERIAL');
}

async function refreshSerialPorts() {
  const ports = await window.absentaAgent.listSerialPorts();
  els.serialPathSelect.innerHTML = '';
  const def = document.createElement('option');
  def.value = '';
  def.textContent = ports.length ? '-- Pilih Port COM --' : 'Tidak ada COM terdeteksi';
  els.serialPathSelect.appendChild(def);

  ports.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.path;
    opt.textContent = p.friendlyName || `${p.path} ${p.manufacturer || ''}`.trim();
    if (p.path === els.serialPath.value) opt.selected = true;
    els.serialPathSelect.appendChild(opt);
  });
}

function appendLog(entry) {
  const div = document.createElement('div');
  div.className = `log-item log-${entry.level || 'info'}`;
  div.textContent = `[${entry.time}] ${entry.message}`;
  els.logList.prepend(div);
  while (els.logList.children.length > 250) {
    els.logList.removeChild(els.logList.lastChild);
  }
}

async function init() {
  const [cfg, stats, qCount] = await Promise.all([
    window.absentaAgent.getConfig(),
    window.absentaAgent.getStats(),
    window.absentaAgent.getQueueCount(),
  ]);

  els.serverUrl.value = cfg.serverUrl || '';
  els.deviceId.value = cfg.deviceId || '';
  els.arah.value = cfg.arah || 'AUTO';
  els.readerMode.value = cfg.readerMode || 'TCP_CLIENT';
  els.tcpHost.value = cfg.tcpHost || '192.168.1.200';
  els.tcpPort.value = cfg.tcpPort || 6000;
  els.serialPath.value = cfg.serialPath || 'COM3';
  els.serialBaudRate.value = String(cfg.serialBaudRate || 115200);
  els.cooldownSeconds.value = cfg.cooldownSeconds || 15;
  els.heartbeatSeconds.value = cfg.heartbeatSeconds || 30;
  els.soundEnabled.checked = cfg.soundEnabled !== false;
  els.minimizeToTray.checked = Boolean(cfg.minimizeToTray);

  syncModeVisibility();
  refreshSerialPorts();

  els.statTotal.textContent = stats.total || 0;
  els.statSuccess.textContent = stats.success || 0;
  els.statFail.textContent = stats.fail || 0;
  els.statQueue.textContent = qCount;
  els.badgeQueue.textContent = `Antrean Offline: ${qCount}`;
}

els.readerMode.addEventListener('change', () => {
  syncModeVisibility();
  if (els.readerMode.value === 'SERIAL') refreshSerialPorts();
});
els.serialPathSelect.addEventListener('change', () => {
  if (els.serialPathSelect.value) els.serialPath.value = els.serialPathSelect.value;
});
els.btnScanPorts.addEventListener('click', refreshSerialPorts);
els.btnTestServer.addEventListener('click', () => window.absentaAgent.testServer());
els.btnClearLog.addEventListener('click', () => {
  els.logList.innerHTML = '';
});

els.btnSave.addEventListener('click', async () => {
  await window.absentaAgent.saveConfig({
    serverUrl: els.serverUrl.value.trim(),
    deviceId: els.deviceId.value.trim(),
    arah: els.arah.value,
    readerMode: els.readerMode.value,
    tcpHost: els.tcpHost.value.trim(),
    tcpPort: Number(els.tcpPort.value || 6000),
    serialPath: els.serialPath.value.trim(),
    serialBaudRate: Number(els.serialBaudRate.value || 115200),
    cooldownSeconds: Number(els.cooldownSeconds.value || 15),
    heartbeatSeconds: Number(els.heartbeatSeconds.value || 30),
    soundEnabled: els.soundEnabled.checked,
    minimizeToTray: els.minimizeToTray.checked,
  });
});

els.btnReconnect.addEventListener('click', () => window.absentaAgent.reconnect());
els.btnDisconnect.addEventListener('click', () => window.absentaAgent.disconnect());
els.btnFlush.addEventListener('click', () => window.absentaAgent.flushQueue());

els.tapForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const val = els.manualRfid.value.trim();
  if (!val) return;
  els.manualRfid.value = '';
  await window.absentaAgent.simulateTap(val);
  els.manualRfid.focus();
});

window.absentaAgent.onLog(appendLog);
window.absentaAgent.onReaderStatus((st) => {
  els.badgeReader.textContent = `Reader: ${st.detail}`;
  els.badgeReader.className = `badge ${st.connected ? 'ok' : 'err'}`;
});
window.absentaAgent.onServerStatus((st) => {
  if (!st.online) {
    els.badgeServer.textContent = `Server: Offline (${st.lastCheck})`;
    els.badgeServer.className = 'badge err';
  } else if (st.registered === false) {
    els.badgeServer.textContent = `Server: Online • ID Belum Terdaftar`;
    els.badgeServer.className = 'badge warn';
  } else {
    els.badgeServer.textContent = `Server: Online (${st.lastCheck})`;
    els.badgeServer.className = 'badge ok';
  }
});
window.absentaAgent.onQueueCount((count) => {
  els.badgeQueue.textContent = `Antrean Offline: ${count}`;
  els.statQueue.textContent = count;
});
window.absentaAgent.onStats((stats) => {
  els.statTotal.textContent = stats.total || 0;
  els.statSuccess.textContent = stats.success || 0;
  els.statFail.textContent = stats.fail || 0;
});
window.absentaAgent.onTapResult((res) => {
  els.lastTapBanner.className = `last-tap ${res.ok ? 'ok' : 'err'}`;
  els.lastTapName.textContent = res.name || res.rfid;
  els.lastTapMeta.textContent = `EPC: ${res.rfid} • ${res.time} • ${res.message}`;
  els.lastTapPill.textContent = res.ok ? (res.arah || 'HADIR') : 'GAGAL';
  if (res.soundEnabled !== false) playBeep(res.ok);
});

init();
