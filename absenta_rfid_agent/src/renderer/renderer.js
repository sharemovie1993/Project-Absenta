let currentConfig = null;
let currentStatuses = {};

const els = {
  serverUrl: document.getElementById('serverUrl'),
  cooldownSeconds: document.getElementById('cooldownSeconds'),
  heartbeatSeconds: document.getElementById('heartbeatSeconds'),
  crossAntennaDedup: document.getElementById('crossAntennaDedup'),
  soundEnabled: document.getElementById('soundEnabled'),
  rawHexInspector: document.getElementById('rawHexInspector'),
  minimizeToTray: document.getElementById('minimizeToTray'),
  btnTestServer: document.getElementById('btnTestServer'),
  btnSaveGlobal: document.getElementById('btnSaveGlobal'),
  btnReconnectAll: document.getElementById('btnReconnectAll'),
  btnFlush: document.getElementById('btnFlush'),
  btnShowAddDevice: document.getElementById('btnShowAddDevice'),
  btnOpenRemoteReg: document.getElementById('btnOpenRemoteReg'),
  remoteRegModal: document.getElementById('remoteRegModal'),
  remoteRegForm: document.getElementById('remoteRegForm'),
  regEmail: document.getElementById('regEmail'),
  regPassword: document.getElementById('regPassword'),
  regStatusMsg: document.getElementById('regStatusMsg'),
  btnSubmitReg: document.getElementById('btnSubmitReg'),
  btnCancelReg: document.getElementById('btnCancelReg'),
  deviceList: document.getElementById('deviceList'),
  deviceCount: document.getElementById('deviceCount'),
  deviceForm: document.getElementById('deviceForm'),
  editDevInternalId: document.getElementById('editDevInternalId'),
  devName: document.getElementById('devName'),
  devId: document.getElementById('devId'),
  devMode: document.getElementById('devMode'),
  devTargetMode: document.getElementById('devTargetMode'),
  devKelasField: document.getElementById('devKelasField'),
  devKelasId: document.getElementById('devKelasId'),
  btnRefreshKelas: document.getElementById('btnRefreshKelas'),
  devProtocolField: document.getElementById('devProtocolField'),
  devProtocol: document.getElementById('devProtocol'),
  devArah: document.getElementById('devArah'),
  devTcpFields: document.getElementById('devTcpFields'),
  devTcpHostWrap: document.getElementById('devTcpHostWrap'),
  devTcpHost: document.getElementById('devTcpHost'),
  devTcpPort: document.getElementById('devTcpPort'),
  devSerialFields: document.getElementById('devSerialFields'),
  devSerialSelect: document.getElementById('devSerialSelect'),
  devSerialPath: document.getElementById('devSerialPath'),
  devBaudRate: document.getElementById('devBaudRate'),
  btnScanPorts: document.getElementById('btnScanPorts'),
  btnCancelDevice: document.getElementById('btnCancelDevice'),
  simDeviceSelect: document.getElementById('simDeviceSelect'),
  tapForm: document.getElementById('tapForm'),
  manualRfid: document.getElementById('manualRfid'),
  btnClearLog: document.getElementById('btnClearLog'),
  btnPosSatpam: document.getElementById('btnPosSatpam'),
  btnToggleTheme: document.getElementById('btnToggleTheme'),
  tenantLogoImg: document.getElementById('tenantLogoImg'),
  tenantLogoFallback: document.getElementById('tenantLogoFallback'),
  tenantNameText: document.getElementById('tenantNameText'),
  tenantHostText: document.getElementById('tenantHostText'),
  logList: document.getElementById('logList'),
  badgeServer: document.getElementById('badgeServer'),
  badgeSync: document.getElementById('badgeSync'),
  badgeQueue: document.getElementById('badgeQueue'),
  syncInfoBar: document.getElementById('syncInfoBar'),
  syncInfoText: document.getElementById('syncInfoText'),
  syncLastAt: document.getElementById('syncLastAt'),
  statDevices: document.getElementById('statDevices'),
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

function syncDeviceFormMode() {
  const mode = els.devMode.value;
  if (els.devProtocolField) {
    els.devProtocolField.classList.toggle('hidden', mode === 'HID_WEDGE');
  }
  if (els.devKelasField && els.devTargetMode) {
    els.devKelasField.classList.toggle('hidden', els.devTargetMode.value !== 'KELAS');
  }
  els.devTcpFields.classList.toggle('hidden', mode !== 'TCP_CLIENT' && mode !== 'TCP_SERVER');
  els.devTcpHostWrap.classList.toggle('hidden', mode !== 'TCP_CLIENT');
  els.devSerialFields.classList.toggle('hidden', mode !== 'SERIAL');
}

let cachedKelasList = [];

function renderKelasOptions(list, selectedId = '') {
  cachedKelasList = Array.isArray(list) ? list : [];
  if (!els.devKelasId) return;
  const currentVal = selectedId || els.devKelasId.value || '';
  els.devKelasId.innerHTML = '';
  const def = document.createElement('option');
  def.value = '';
  def.textContent = cachedKelasList.length
    ? '-- Pilih Kelas --'
    : '-- Klik Muat Kelas / Sinkron ke Server --';
  els.devKelasId.appendChild(def);
  cachedKelasList.forEach((k) => {
    const opt = document.createElement('option');
    opt.value = k.id;
    opt.textContent = k.nama_kelas;
    els.devKelasId.appendChild(opt);
  });
  if (currentVal && cachedKelasList.some((k) => k.id === currentVal)) {
    els.devKelasId.value = currentVal;
  }
}

async function refreshSerialPorts() {
  const ports = await window.absentaAgent.listSerialPorts();
  els.devSerialSelect.innerHTML = '';
  const def = document.createElement('option');
  def.value = '';
  def.textContent = ports.length ? '-- Pilih COM --' : 'Tidak ada COM';
  els.devSerialSelect.appendChild(def);
  ports.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.path;
    opt.textContent = p.friendlyName || p.path;
    els.devSerialSelect.appendChild(opt);
  });
}

function renderDevices() {
  const devices = currentConfig?.devices || [];
  const prevSimId = els.simDeviceSelect.value || localStorage.getItem('absenta_sim_device_id') || '';
  els.deviceCount.textContent = devices.length;
  els.deviceList.innerHTML = '';
  els.simDeviceSelect.innerHTML = '';

  let connectedCount = 0;
  let enabledCount = 0;

  devices.forEach((dev) => {
    const st = currentStatuses[dev.id] || { connected: false, detail: 'Menunggu...' };
    if (dev.enabled !== false) enabledCount++;
    if (st.connected) connectedCount++;

    const opt = document.createElement('option');
    opt.value = dev.id;
    opt.textContent = `${dev.name} (${dev.deviceId})`;
    els.simDeviceSelect.appendChild(opt);

    const row = document.createElement('div');
    row.className = `dev-item ${dev.enabled === false ? 'disabled' : ''}`;

    const info = document.createElement('div');
    info.style.minWidth = '0';
    const endpointDesc =
      dev.readerMode === 'TCP_CLIENT'
        ? `${dev.tcpHost}:${dev.tcpPort}`
        : dev.readerMode === 'TCP_SERVER'
          ? `Server :${dev.tcpPort}`
          : dev.readerMode === 'SERIAL'
            ? `${dev.serialPath} @ ${dev.serialBaudRate}`
            : 'HID / QR Keyboard (USB)';

    const kelasObj = dev.targetMode === 'KELAS' && dev.kelasId
      ? cachedKelasList.find((k) => k.id === dev.kelasId)
      : null;
    const modeLabel = kelasObj
      ? `KELAS (${kelasObj.nama_kelas})`
      : dev.targetMode === 'KELAS' && dev.kelasId
        ? `KELAS (${dev.kelasId.slice(0, 8)}...)`
        : (dev.targetMode || 'GERBANG');

    info.innerHTML = `
      <div class="dev-title">
        <span class="dot ${st.connected ? 'ok' : dev.enabled === false ? '' : 'err'}"></span>
        <span>${dev.name}</span>
      </div>
      <div class="dev-sub">${dev.deviceId} • ${modeLabel} • ${dev.arah} • ${endpointDesc}</div>
      <div class="dev-sub" style="color:${st.connected ? '#34d399' : '#fbbf24'}">${st.detail || 'Terputus'}</div>
    `;

    const actions = document.createElement('div');
    actions.className = 'dev-actions';

    const btnEdit = document.createElement('button');
    btnEdit.className = 'btn btn-outline btn-sm';
    btnEdit.textContent = 'Edit';
    btnEdit.onclick = () => openDeviceForm(dev);

    const btnRec = document.createElement('button');
    btnRec.className = 'btn btn-outline btn-sm';
    btnRec.textContent = '↻';
    btnRec.title = 'Reconnect';
    btnRec.onclick = () => window.absentaAgent.reconnectDevice(dev.id);

    const btnToggle = document.createElement('button');
    btnToggle.className = `btn btn-sm ${dev.enabled === false ? 'btn-success' : 'btn-outline'}`;
    btnToggle.textContent = dev.enabled === false ? 'On' : 'Off';
    btnToggle.onclick = async () => {
      currentConfig = await window.absentaAgent.toggleDevice(dev.id);
      renderDevices();
    };

    const btnDel = document.createElement('button');
    btnDel.className = 'btn btn-danger btn-sm';
    btnDel.textContent = '✕';
    btnDel.title = 'Klik 2x untuk hapus reader';
    let confirmPending = false;
    btnDel.onclick = async () => {
      if (!confirmPending) {
        confirmPending = true;
        btnDel.textContent = 'Yakin?';
        setTimeout(() => {
          confirmPending = false;
          if (btnDel.isConnected) btnDel.textContent = '✕';
        }, 3000);
        return;
      }
      currentConfig = await window.absentaAgent.deleteDevice(dev.id);
      renderDevices();
    };

    actions.append(btnEdit, btnRec, btnToggle, btnDel);
    row.append(info, actions);
    els.deviceList.appendChild(row);
  });

  els.statDevices.textContent = `${connectedCount} / ${enabledCount}`;
  if (prevSimId && [...els.simDeviceSelect.options].some((o) => o.value === prevSimId)) {
    els.simDeviceSelect.value = prevSimId;
  }
}

function openDeviceForm(dev = null) {
  els.deviceForm.classList.remove('hidden');
  if (dev) {
    els.editDevInternalId.value = dev.id;
    els.devName.value = dev.name || '';
    els.devId.value = dev.deviceId || '';
    els.devMode.value = dev.readerMode || 'TCP_CLIENT';
    els.devTargetMode.value = dev.targetMode || 'GERBANG';
    renderKelasOptions(cachedKelasList, dev.kelasId || '');
    els.devProtocol.value = dev.protocolMode || 'HW_VX6330K';
    els.devArah.value = dev.arah || 'AUTO';
    els.devTcpHost.value = dev.tcpHost || '192.168.1.201';
    els.devTcpPort.value = dev.tcpPort || 6000;
    els.devSerialPath.value = dev.serialPath || 'COM3';
    els.devBaudRate.value = String(dev.serialBaudRate || 115200);
  } else {
    const nextNum = (currentConfig?.devices?.length || 0) + 1;
    els.editDevInternalId.value = '';
    els.devName.value = `Gerbang ${nextNum}`;
    els.devId.value = `GATE-UHF-0${nextNum}`;
    els.devMode.value = 'TCP_CLIENT';
    els.devTargetMode.value = 'GERBANG';
    renderKelasOptions(cachedKelasList, '');
    els.devProtocol.value = 'HW_VX6330K';
    els.devArah.value = 'AUTO';
    els.devTcpHost.value = `192.168.1.${200 + nextNum}`;
    els.devTcpPort.value = 6000;
    els.devSerialPath.value = 'COM3';
    els.devBaudRate.value = '115200';
  }
  syncDeviceFormMode();
  els.devName.disabled = false;
  els.devId.disabled = false;
  els.deviceForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  setTimeout(() => {
    els.devName.focus();
  }, 50);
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

function renderSyncStatus(st) {
  if (!st) return;
  const pending = Number(st.pendingCount || 0);
  els.syncLastAt.textContent = st.lastSyncAt ? `Terakhir: ${st.lastSyncAt}` : 'Terakhir: -';

  if (st.state === 'SYNCING') {
    els.badgeSync.textContent = `Sync Pusat: Mengirim (${pending})...`;
    els.badgeSync.className = 'badge warn';
    els.syncInfoBar.style.borderColor = '#f59e0b';
    els.syncInfoText.textContent = `⏳ Sedang menyinkronkan ${pending} data antrean SQLite ke server pusat...`;
  } else if (st.state === 'ERROR') {
    els.badgeSync.textContent = `Sync Pusat: Tertunda (${pending})`;
    els.badgeSync.className = 'badge err';
    els.syncInfoBar.style.borderColor = '#f43f5e';
    els.syncInfoText.textContent = `⚠️ Gagal sync (${pending} tertunda): ${st.lastError || 'Server pusat offline'}`;
  } else if (pending > 0 || st.state === 'PENDING') {
    els.badgeSync.textContent = `Sync Pusat: Menunggu (${pending})`;
    els.badgeSync.className = 'badge warn';
    els.syncInfoBar.style.borderColor = '#f59e0b';
    els.syncInfoText.textContent = `💾 Ada ${pending} tap tersimpan di SQLite menunggu dikirim ke server pusat.`;
  } else {
    els.badgeSync.textContent = 'Sync Pusat: Tersinkron';
    els.badgeSync.className = 'badge ok';
    els.syncInfoBar.style.borderColor = '#10b981';
    els.syncInfoText.textContent = st.lastSyncedCount > 0
      ? `✅ Tersinkronisasi ke server pusat (${st.lastSyncedCount} tap terakhir terkirim).`
      : '✅ Seluruh data tersinkronisasi dengan server pusat (0 antrean).';
  }
}

async function init() {
  const [cfg, stats, qCount, statuses, syncSt] = await Promise.all([
    window.absentaAgent.getConfig(),
    window.absentaAgent.getStats(),
    window.absentaAgent.getQueueCount(),
    window.absentaAgent.getDeviceStatuses(),
    window.absentaAgent.getSyncStatus(),
  ]);

  currentConfig = cfg;
  currentStatuses = statuses || {};

  els.serverUrl.value = cfg.serverUrl || '';
  els.cooldownSeconds.value = cfg.cooldownSeconds || 15;
  els.heartbeatSeconds.value = cfg.heartbeatSeconds || 30;
  els.crossAntennaDedup.checked = cfg.crossAntennaDedup !== false;
  els.soundEnabled.checked = cfg.soundEnabled !== false;
  els.rawHexInspector.checked = Boolean(cfg.rawHexInspector);
  els.minimizeToTray.checked = Boolean(cfg.minimizeToTray);

  els.statTotal.textContent = stats.total || 0;
  els.statSuccess.textContent = stats.success || 0;
  els.statFail.textContent = stats.fail || 0;
  els.statQueue.textContent = qCount;
  els.badgeQueue.textContent = `Antrean Offline: ${qCount}`;

  renderDevices();
  refreshSerialPorts();
  renderSyncStatus(syncSt);
}

els.btnShowAddDevice.addEventListener('click', () => openDeviceForm(null));
els.btnOpenRemoteReg.addEventListener('click', () => {
  els.regStatusMsg.textContent = '';
  els.regEmail.disabled = false;
  els.regPassword.disabled = false;
  els.regEmail.readOnly = false;
  els.regPassword.readOnly = false;
  els.regPassword.value = '';
  els.remoteRegModal.classList.remove('hidden');
  els.remoteRegModal.style.display = 'flex';
  setTimeout(() => {
    els.regEmail.focus();
  }, 50);
});
els.btnCancelReg.addEventListener('click', () => {
  els.remoteRegModal.style.display = 'none';
});
els.remoteRegForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.btnSubmitReg.disabled = true;
  els.btnSubmitReg.textContent = 'Mendaftarkan...';
  els.regStatusMsg.style.color = '#93c5fd';
  els.regStatusMsg.textContent = 'Menghubungi server Absenta...';
  const res = await window.absentaAgent.registerDevicesRemote({
    email: els.regEmail.value.trim(),
    password: els.regPassword.value,
  });
  els.btnSubmitReg.disabled = false;
  els.btnSubmitReg.textContent = 'Daftarkan Sekarang';
  els.regStatusMsg.style.color = res.ok ? '#34d399' : '#fb7185';
  els.regStatusMsg.textContent = res.message || '';
  if (res.ok) {
    setTimeout(() => {
      els.remoteRegModal.style.display = 'none';
    }, 1200);
  }
});
els.btnCancelDevice.addEventListener('click', () => els.deviceForm.classList.add('hidden'));
els.devMode.addEventListener('change', () => {
  syncDeviceFormMode();
  if (els.devMode.value === 'SERIAL') refreshSerialPorts();
});
els.devSerialSelect.addEventListener('change', () => {
  if (els.devSerialSelect.value) els.devSerialPath.value = els.devSerialSelect.value;
});
els.btnScanPorts.addEventListener('click', refreshSerialPorts);

els.deviceForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  currentConfig = await window.absentaAgent.upsertDevice({
    id: els.editDevInternalId.value || undefined,
    name: els.devName.value.trim(),
    deviceId: els.devId.value.trim(),
    readerMode: els.devMode.value,
    targetMode: els.devTargetMode.value,
    kelasId: els.devTargetMode.value === 'KELAS' ? (els.devKelasId?.value || '') : '',
    protocolMode: els.devProtocol.value,
    arah: els.devArah.value,
    tcpHost: els.devTcpHost.value.trim(),
    tcpPort: Number(els.devTcpPort.value || 6000),
    serialPath: els.devSerialPath.value.trim(),
    serialBaudRate: Number(els.devBaudRate.value || 115200),
    enabled: true,
  });
  els.deviceForm.classList.add('hidden');
  renderDevices();
});

els.btnSaveGlobal.addEventListener('click', async () => {
  currentConfig = await window.absentaAgent.saveGlobalConfig({
    serverUrl: els.serverUrl.value.trim(),
    cooldownSeconds: Number(els.cooldownSeconds.value || 15),
    heartbeatSeconds: Number(els.heartbeatSeconds.value || 30),
    crossAntennaDedup: els.crossAntennaDedup.checked,
    soundEnabled: els.soundEnabled.checked,
    rawHexInspector: els.rawHexInspector.checked,
    minimizeToTray: els.minimizeToTray.checked,
  });
});

els.btnTestServer.addEventListener('click', () => window.absentaAgent.testServer());
els.btnReconnectAll.addEventListener('click', () => window.absentaAgent.reconnectAll());
els.btnFlush.addEventListener('click', async () => {
  els.btnFlush.disabled = true;
  els.btnFlush.textContent = 'Syncing...';
  try {
    const res = await window.absentaAgent.flushQueue();
    if (res?.syncStatus) renderSyncStatus(res.syncStatus);
  } finally {
    els.btnFlush.disabled = false;
    els.btnFlush.textContent = '↻ Sync Manual';
  }
});
els.btnClearLog.addEventListener('click', () => (els.logList.innerHTML = ''));

let agentTheme = localStorage.getItem('absenta_agent_theme') || 'light';

function applyAgentTheme() {
  const isDark = agentTheme === 'dark';
  document.body.classList.toggle('theme-dark', isDark);
  if (els.btnToggleTheme) {
    els.btnToggleTheme.textContent = isDark ? '☀️ Mode Terang' : '🌙 Mode Gelap';
  }
}

if (els.btnToggleTheme) {
  els.btnToggleTheme.addEventListener('click', () => {
    agentTheme = agentTheme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('absenta_agent_theme', agentTheme);
    applyAgentTheme();
  });
}
applyAgentTheme();

function renderTenantInfo(info) {
  if (!info) return;
  try { localStorage.setItem('absenta_tenant_info', JSON.stringify(info)); } catch {}
  if (els.tenantNameText) {
    els.tenantNameText.textContent = info.name || info.host || 'Absenta Tenant';
  }
  if (els.tenantHostText) {
    els.tenantHostText.textContent = info.host ? `• ${info.host}` : '';
  }
  if (els.tenantLogoImg && els.tenantLogoFallback) {
    if (info.logoUrl) {
      els.tenantLogoImg.src = info.logoUrl;
      els.tenantLogoImg.onload = () => {
        els.tenantLogoImg.style.display = 'block';
        els.tenantLogoFallback.style.display = 'none';
      };
      els.tenantLogoImg.onerror = () => {
        els.tenantLogoImg.style.display = 'none';
        els.tenantLogoFallback.style.display = 'inline';
      };
    } else {
      els.tenantLogoImg.style.display = 'none';
      els.tenantLogoFallback.style.display = 'inline';
    }
  }
}

try {
  const cachedTenant = localStorage.getItem('absenta_tenant_info');
  if (cachedTenant) renderTenantInfo(JSON.parse(cachedTenant));
} catch {}

window.absentaAgent.onTenantInfo(renderTenantInfo);
if (window.absentaAgent.getTenantInfo) {
  window.absentaAgent.getTenantInfo().then(renderTenantInfo).catch(() => {});
}

let posSatpamMode = localStorage.getItem('absenta_pos_satpam_mode') === '1';

function updatePosSatpamUi() {
  if (!els.btnPosSatpam) return;
  els.btnPosSatpam.textContent = posSatpamMode ? '🛡️ Pos Satpam: ON' : '🛡️ Pos Satpam: OFF';
  els.btnPosSatpam.style.borderColor = posSatpamMode ? '#38bdf8' : '';
  els.btnPosSatpam.style.color = posSatpamMode ? '#38bdf8' : '';
  els.btnPosSatpam.style.background = posSatpamMode ? 'rgba(56, 189, 248, 0.14)' : '';
  if (els.lastTapName) {
    els.lastTapName.style.fontSize = posSatpamMode ? '22px' : '';
  }
}

function tryFocusScanInput() {
  if (!posSatpamMode || !els.manualRfid) return;
  const modalOpen = els.remoteRegModal && els.remoteRegModal.style.display === 'flex';
  if (modalOpen) return;
  const active = document.activeElement;
  const tag = active ? active.tagName : '';
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  els.manualRfid.focus();
}

if (els.btnPosSatpam) {
  els.btnPosSatpam.addEventListener('click', () => {
    posSatpamMode = !posSatpamMode;
    localStorage.setItem('absenta_pos_satpam_mode', posSatpamMode ? '1' : '0');
    updatePosSatpamUi();
    if (posSatpamMode && els.manualRfid) els.manualRfid.focus();
  });
}
updatePosSatpamUi();
setInterval(tryFocusScanInput, 1500);
document.addEventListener('click', (e) => {
  if (!posSatpamMode) return;
  const tag = e.target && e.target.tagName ? e.target.tagName : '';
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
    setTimeout(tryFocusScanInput, 50);
  }
});

if (els.simDeviceSelect) {
  els.simDeviceSelect.addEventListener('change', () => {
    localStorage.setItem('absenta_sim_device_id', els.simDeviceSelect.value);
    if (posSatpamMode && els.manualRfid) {
      els.manualRfid.focus();
    }
  });
}

if (els.devTargetMode) {
  els.devTargetMode.addEventListener('change', syncDeviceFormMode);
}
if (els.btnRefreshKelas) {
  els.btnRefreshKelas.addEventListener('click', async () => {
    els.btnRefreshKelas.disabled = true;
    els.btnRefreshKelas.textContent = 'Memuat...';
    try {
      const res = await window.absentaAgent.fetchKelasRemote();
      if (res?.list) renderKelasOptions(res.list, els.devKelasId?.value || '');
      if (res?.needAuth && els.remoteRegModal) {
        els.regStatusMsg.textContent = 'Login sekali di sini untuk mengambil daftar kelas & sinkron perangkat.';
        els.regStatusMsg.style.color = 'var(--log-warn)';
        els.remoteRegModal.style.display = 'flex';
        setTimeout(() => els.regEmail?.focus(), 60);
      }
    } finally {
      els.btnRefreshKelas.disabled = false;
      els.btnRefreshKelas.textContent = '🔄 Muat Kelas';
    }
  });
}
if (window.absentaAgent.getKelasList) {
  window.absentaAgent.getKelasList().then((list) => {
    renderKelasOptions(list);
    renderDevices();
  }).catch(() => {});
}
if (window.absentaAgent.onKelasList) {
  window.absentaAgent.onKelasList((list) => {
    renderKelasOptions(list);
    renderDevices();
  });
}

let isSubmittingTap = false;

async function submitManualOrHidTap(triggerKey = 'Submit') {
  if (isSubmittingTap || !els.manualRfid) return;
  const rfid = els.manualRfid.value.trim();
  if (!rfid) {
    appendLog({ level: 'warn', time: new Date().toLocaleTimeString('id-ID', { hour12: false }), message: `[HID] ${triggerKey} ditekan tapi kolom scan kosong.` });
    return;
  }
  isSubmittingTap = true;
  els.manualRfid.value = '';
  appendLog({ level: 'info', time: new Date().toLocaleTimeString('id-ID', { hour12: false }), message: `[HID] Scan (${triggerKey}): "${rfid}" -> kirim ke ${els.simDeviceSelect.value}` });
  try {
    await window.absentaAgent.simulateTap({ rfid, deviceId: els.simDeviceSelect.value });
  } catch (err) {
    appendLog({ level: 'error', time: new Date().toLocaleTimeString('id-ID', { hour12: false }), message: `[HID ERROR] ${err?.message || err}` });
  } finally {
    isSubmittingTap = false;
    els.manualRfid.focus();
  }
}

els.tapForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  await submitManualOrHidTap('FormSubmit');
});

if (els.manualRfid) {
  els.manualRfid.addEventListener('keydown', async (e) => {
    const isCtrlTerminator = e.ctrlKey && (e.key === 'j' || e.key === 'J' || e.key === 'm' || e.key === 'M');
    if (e.key === 'Enter' || e.key === 'Tab' || isCtrlTerminator) {
      e.preventDefault();
      e.stopPropagation();
      await submitManualOrHidTap(e.ctrlKey ? `Ctrl+${e.key}` : e.key);
    }
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === 'Tab' || (e.ctrlKey && e.key !== 'Control')) {
    const activeId = document.activeElement?.id || document.activeElement?.tagName || 'none';
    if (activeId !== 'manualRfid') {
      appendLog({ level: 'warn', time: new Date().toLocaleTimeString('id-ID', { hour12: false }), message: `[HID/DIAG] Tombol ${e.ctrlKey ? 'Ctrl+' : ''}${e.key} diterima di luar kolom scan (fokus: ${activeId})` });
    }
  }
});

window.absentaAgent.onLog(appendLog);
window.absentaAgent.onDeviceStatuses((statuses) => {
  currentStatuses = statuses || {};
  renderDevices();
});
window.absentaAgent.onServerStatus((st) => {
  if (!st.online) {
    els.badgeServer.textContent = `Server: Offline (${st.lastCheck})`;
    els.badgeServer.className = 'badge err';
  } else if (st.unregistered > 0) {
    els.badgeServer.textContent = `Server: Online • ${st.unregistered} ID Belum Terdaftar`;
    els.badgeServer.className = 'badge warn';
  } else {
    els.badgeServer.textContent = `Server: Online (${st.lastCheck})`;
    els.badgeServer.className = 'badge ok';
  }
});
window.absentaAgent.onQueueCount((count) => {
  els.badgeQueue.textContent = `Antrean SQLite: ${count}`;
  els.statQueue.textContent = count;
});
window.absentaAgent.onSyncStatus(renderSyncStatus);
window.absentaAgent.onStats((stats) => {
  els.statTotal.textContent = stats.total || 0;
  els.statSuccess.textContent = stats.success || 0;
  els.statFail.textContent = stats.fail || 0;
});
window.absentaAgent.onTapResult((res) => {
  els.lastTapBanner.className = `last-tap ${res.queued ? 'warn' : res.ok ? 'ok' : 'err'}`;
  const classSuffix = res.kelas ? ` (${res.kelas})` : '';
  els.lastTapName.textContent = `${res.name || res.rfid}${classSuffix}`;
  els.lastTapMeta.textContent = `[${res.deviceName}] Kode: ${res.rfid} • ${res.time} • ${res.message}`;
  els.lastTapPill.textContent = res.queued ? 'OFFLINE SQLITE' : res.ok ? (res.arah || 'HADIR') : 'GAGAL';
  if (res.soundEnabled !== false) playBeep(res.ok);
  if (posSatpamMode && els.manualRfid) {
    setTimeout(() => els.manualRfid.focus(), 50);
  }
});

init();
