const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pokoAPI', {
  // Persistencia de estado
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),

  // Control de ventana flotante
  setPanelOpen: (isOpen) => ipcRenderer.invoke('window:set-panel-open', isOpen),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('window:set-ignore-mouse', ignore),
  dragStart: () => ipcRenderer.send('window:drag-start'),
  dragMove: () => ipcRenderer.send('window:drag-move'),
  dragEnd: () => ipcRenderer.send('window:drag-end'),
  minimizeToTray: () => ipcRenderer.send('window:hide'),
  bringPetToFront: () => ipcRenderer.send('window:bring-front'),
  quitApp: () => ipcRenderer.send('app:quit'),

  // Acciones estrictas sobre ventanas distractoras
  minimizeWindow: (hwnd) => ipcRenderer.send('monitor:minimize-window', hwnd),
  showStrictBlocker: (payload) => ipcRenderer.send('blocker:show', payload),
  hideStrictBlocker: () => ipcRenderer.send('blocker:hide'),
  sendBlockerDecision: (decision) => ipcRenderer.send('blocker:decision', decision),

  // Eventos desde el proceso principal
  onActiveWindow: (callback) => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on('monitor:active-window', listener);
    return () => ipcRenderer.removeListener('monitor:active-window', listener);
  },
  onTrayAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('tray:action', listener);
    return () => ipcRenderer.removeListener('tray:action', listener);
  },
  onBlockerData: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('blocker:data', listener);
    return () => ipcRenderer.removeListener('blocker:data', listener);
  },
  onBlockerDecision: (callback) => {
    const listener = (_event, decision) => callback(decision);
    ipcRenderer.on('blocker:decision-forward', listener);
    return () => ipcRenderer.removeListener('blocker:decision-forward', listener);
  },
  getPlatformInfo: () => ({
    platform: process.platform
  })
});
