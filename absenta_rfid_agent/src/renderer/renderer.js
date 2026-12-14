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
  serialPath: document.getElementById('serialPath'),
  serialBaudRate: document.getElementById('serialBaudRate'),
  cooldownSeconds: document.getElementById('cooldownSeconds'),
  heartbeatSeconds: document.getElementById('heartbeatSeconds'),
  btnSave: document.getElementById('btnSave'),
  btnReconnect: document.getElementById('btnReconnect'),
  btnFlush: document.getElementById('btnFlush'),
  tapForm: document.getElementById('tapForm'),
  manualRfid: document.getElementById('manualRfid'),
  logList: document.getElementById('logList'),
  badgeReader: document.getElementById('badgeReader'),
  badgeServer: document.getElementById('badgeServer'),
  badgeQueue: document.getElementById('badgeQueue'),
};

function syncModeVisibility() {
  const mode = els.readerMode.value;
  els.tcpFields.classList.toggle('hidden', mode !== 'TCP_CLIENT' && mode !== 'TCP_SERVER');
  els.tcpHostWrap.classList.toggle('hidden', mode !== 'TCP_CLIENT');
  els.serialFields.classList.toggle('hidden', mode !== 'SERIAL');
}

function appendLog(entry) {
  const div = document.createElement('div');
  div.className = `log-item log-${entry.level || 'info'}`;
  div.textContent = `[${entry.time}] ${entry.message}`;
  els.logList.prepend(div);
  while (els.logList.children.length > 200) {
    els.logList.removeChild(els.logList.lastChild);
  }
}

async function init() {
  const cfg = await window.absentaAgent.getConfig();
  els.serverUrl.value = cfg.serverUrl || '';
  els.deviceId.value = cfg.deviceId || '';
  els.arah.value = cfg.arah || 'AUTO';
  els.readerMode.value = cfg.readerMode || 'TCP_CLIENT';
  els.tcpHost.value = cfg.tcpHost || '192.168.1.200';
  els.tcpPort.value = cfg.tcpPort || 6000;
  els.serialPath.value = cfg.serialPath || 'COM3';
  els.serialBaudRate.value = cfg.serialBaudRate || 115200;
  els.cooldownSeconds.value = cfg.cooldownSeconds || 15;
  els.heartbeatSeconds.value = cfg.heartbeatSeconds || 30;
  syncModeVisibility();

  const qCount = await window.absentaAgent.getQueueCount();
  els.badgeQueue.textContent = `Antrean Offline: ${qCount}`;
}

els.readerMode.addEventListener('change', syncModeVisibility);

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
  });
});

els.btnReconnect.addEventListener('click', () => window.absentaAgent.reconnect());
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
  els.badgeServer.textContent = st.online ? `Server: Online (${st.lastCheck})` : `Server: Offline (${st.lastCheck})`;
  els.badgeServer.className = `badge ${st.online ? 'ok' : 'err'}`;
});
window.absentaAgent.onQueueCount((count) => {
  els.badgeQueue.textContent = `Antrean Offline: ${count}`;
});

init();
