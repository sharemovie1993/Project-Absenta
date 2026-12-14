const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('absentaAgent', {
  getConfig: () => ipcRenderer.invoke('agent:get-config'),
  getStats: () => ipcRenderer.invoke('agent:get-stats'),
  saveConfig: (cfg) => ipcRenderer.invoke('agent:save-config', cfg),
  testServer: () => ipcRenderer.invoke('agent:test-server'),
  reconnect: () => ipcRenderer.invoke('agent:reconnect'),
  disconnect: () => ipcRenderer.invoke('agent:disconnect'),
  simulateTap: (rfid) => ipcRenderer.invoke('agent:simulate-tap', rfid),
  flushQueue: () => ipcRenderer.invoke('agent:flush-queue'),
  getQueueCount: () => ipcRenderer.invoke('agent:get-queue-count'),
  listSerialPorts: () => ipcRenderer.invoke('agent:list-serial-ports'),
  onLog: (cb) => ipcRenderer.on('agent:log', (_, data) => cb(data)),
  onReaderStatus: (cb) => ipcRenderer.on('agent:reader-status', (_, data) => cb(data)),
  onServerStatus: (cb) => ipcRenderer.on('agent:server-status', (_, data) => cb(data)),
  onTapResult: (cb) => ipcRenderer.on('agent:tap-result', (_, data) => cb(data)),
  onQueueCount: (cb) => ipcRenderer.on('agent:queue-count', (_, count) => cb(count)),
  onStats: (cb) => ipcRenderer.on('agent:stats', (_, stats) => cb(stats)),
});
