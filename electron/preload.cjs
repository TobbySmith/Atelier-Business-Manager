const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atelierDesktop', {
  isElectron: true,
  isStandalone: true,
  platform: process.platform,
  getServerUrl: () => ipcRenderer.invoke('atelier:get-server-url'),
  setServerUrl: (url) => ipcRenderer.invoke('atelier:set-server-url', url),
  resetLocal: () => ipcRenderer.invoke('atelier:reset-local'),
  getSupabaseConfig: () => ipcRenderer.invoke('atelier:get-supabase-config'),
  testAndSaveSupabase: (payload) => ipcRenderer.invoke('atelier:test-and-save-supabase', payload),
  clearSupabaseConfig: () => ipcRenderer.invoke('atelier:clear-supabase-config'),
  openAdminWindow: () => ipcRenderer.invoke('atelier:open-admin'),
  navigateTarget: (mode) => ipcRenderer.invoke('atelier:navigate-target', mode),
  getUpdateState: () => ipcRenderer.invoke('atelier:get-update-state'),
  checkForUpdates: () => ipcRenderer.invoke('atelier:check-for-updates'),
  applyUpdateNow: () => ipcRenderer.invoke('atelier:apply-update-now'),
  printPreview: (suggestedName) => ipcRenderer.invoke('atelier:print-preview', suggestedName),
  savePdf: (suggestedName) => ipcRenderer.invoke('atelier:save-pdf', suggestedName),
  onUpdateState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('atelier:update-state', handler);
    return () => ipcRenderer.removeListener('atelier:update-state', handler);
  },
});
