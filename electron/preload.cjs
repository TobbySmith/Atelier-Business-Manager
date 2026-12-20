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
});
