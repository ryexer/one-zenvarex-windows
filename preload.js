const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ONE_ZENVAREX_DESKTOP", {
  platform: process.platform,
  retryOnline: () => ipcRenderer.send("zx-retry-online"),
  openUrl: (key) => ipcRenderer.send("zx-open-route", key)
});
