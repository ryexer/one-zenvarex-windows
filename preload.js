const { contextBridge, ipcRenderer } = require("electron");

if (window.location && window.location.protocol === "file:") {
  contextBridge.exposeInMainWorld("ONE_ZENVAREX_DESKTOP", {
    platform: process.platform,
    navigate: (routeKey) => ipcRenderer.send("zx-open-route", routeKey),
    goBack: () => ipcRenderer.send("zx-nav-action", "back"),
    goForward: () => ipcRenderer.send("zx-nav-action", "forward"),
    reload: (hard) => ipcRenderer.send("zx-nav-action", hard ? "hard-reload" : "reload"),
    printPage: () => ipcRenderer.send("zx-nav-action", "print"),
    openExternalCurrent: () => ipcRenderer.send("zx-nav-action", "open-external"),
    zoom: (dir) => ipcRenderer.send("zx-zoom", dir),
    toggleSidebar: () => ipcRenderer.send("zx-toggle-sidebar"),
    toggleWpChrome: () => ipcRenderer.send("zx-toggle-wp-chrome"),
    retryOnline: () => ipcRenderer.send("zx-retry-online"),
    showDownloadedFile: (filePath) => ipcRenderer.send("zx-show-file", filePath),
    requestInitState: () => ipcRenderer.send("zx-shell-ready"),
    onStateUpdate: (cb) => {
      ipcRenderer.removeAllListeners("zx-shell-state");
      ipcRenderer.on("zx-shell-state", (_ev, data) => cb(data));
    },
    onDownloadDone: (cb) => {
      ipcRenderer.removeAllListeners("zx-download-done");
      ipcRenderer.on("zx-download-done", (_ev, data) => cb(data));
    }
  });
}
