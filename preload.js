"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("OneZenvarexDesktop", {
  isDesktop: true,
  platform: process.platform,
  getConfig: () => ipcRenderer.invoke("zx:get-config"),
  saveConfig: (patch) => ipcRenderer.invoke("zx:save-config", patch),
  reloadApp: () => ipcRenderer.invoke("zx:reload-app"),
  openExternal: (url) => ipcRenderer.invoke("zx:open-external", url),
  navigateTab: (tab) => ipcRenderer.invoke("zx:navigate-tab", tab),
  openSettings: () => ipcRenderer.invoke("zx:open-settings")
});
