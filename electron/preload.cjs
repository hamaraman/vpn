const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vpnAPI', {
  getServers: () => ipcRenderer.invoke('vpn:get-servers'),
  getStatus: () => ipcRenderer.invoke('vpn:get-status'),
  connect: (server) => ipcRenderer.invoke('vpn:connect', server),
  disconnect: () => ipcRenderer.invoke('vpn:disconnect'),
  onSpeedUpdate: (callback) => {
    ipcRenderer.removeAllListeners('vpn:speed-update');
    ipcRenderer.on('vpn:speed-update', (event, value) => callback(value));
  },
  onLog: (callback) => {
    ipcRenderer.removeAllListeners('vpn:log');
    ipcRenderer.on('vpn:log', (event, value) => callback(value));
  },
  onStatusChanged: (callback) => {
    ipcRenderer.removeAllListeners('vpn:status-changed');
    ipcRenderer.on('vpn:status-changed', (event, value) => callback(value));
  }
});
