"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("OneZenvarexShell", {
  platform: process.platform,
  getConfig: () => ipcRenderer.invoke("zx:get-config"),
  saveConfig: (patch) => ipcRenderer.invoke("zx:save-config", patch),
  getShellState: () => ipcRenderer.invoke("zx:get-shell-state"),
  goBack: () => ipcRenderer.invoke("zx:nav-back"),
  goForward: () => ipcRenderer.invoke("zx:nav-forward"),
  reload: (hard) => ipcRenderer.invoke("zx:reload-app", !!hard),
  goHome: () => ipcRenderer.invoke("zx:navigate-tab", "home"),
  goMasterSchedule: () => ipcRenderer.invoke("zx:navigate-tab", "master-schedule"),
  toggleFullscreen: () => ipcRenderer.invoke("zx:toggle-fullscreen"),
  openSettings: () => ipcRenderer.invoke("zx:open-settings"),
  openExternal: (url) => ipcRenderer.invoke("zx:open-external", url),
  onStateChange: (cb) => {
    if (typeof cb !== "function") return;
    ipcRenderer.on("zx:shell-state", (_ev, payload) => cb(payload));
  }
});
