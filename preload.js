"use strict";

const { contextBridge, ipcRenderer } = require("electron");

if (window.location && window.location.protocol === "file:") {
  contextBridge.exposeInMainWorld("ONE_ZENVAREX_DESKTOP", {
    platform: process.platform,
    navigate: (routeKey) => ipcRenderer.send("zx-open-route", routeKey),
    warmRoute: (routeKey) => ipcRenderer.send("zx-warm-route", routeKey),
    goBack: () => ipcRenderer.send("zx-nav-action", "back"),
    goForward: () => ipcRenderer.send("zx-nav-action", "forward"),
    reload: (hard) => ipcRenderer.send("zx-nav-action", hard ? "hard-reload" : "reload"),
    printPage: () => ipcRenderer.send("zx-nav-action", "print"),
    openExternalCurrent: () => ipcRenderer.send("zx-nav-action", "open-external"),
    openVera: () => ipcRenderer.send("zx-nav-action", "open-vera"),
    toggleFullscreen: () => ipcRenderer.send("zx-nav-action", "fullscreen"),
    zoom: (dir) => ipcRenderer.send("zx-zoom", dir),
    toggleSidebar: () => ipcRenderer.send("zx-toggle-sidebar"),
    toggleWpChrome: () => ipcRenderer.send("zx-toggle-wp-chrome"),
    retryOnline: () => ipcRenderer.send("zx-retry-online"),
    showDownloadedFile: (filePath) => ipcRenderer.send("zx-show-file", filePath),
    toggleSettings: (forceOpen) => ipcRenderer.send("zx-toggle-settings", typeof forceOpen === "boolean" ? forceOpen : null),
    toggleShortcuts: (forceOpen) => ipcRenderer.send("zx-toggle-shortcuts", typeof forceOpen === "boolean" ? forceOpen : null),
    openSidebarMenu: (routeKey) => ipcRenderer.send("zx-sidebar-menu", routeKey),
    findInPage: (payload) => ipcRenderer.send("zx-find-in-page", payload || {}),
    closeFind: () => ipcRenderer.send("zx-find-close"),
    updateSettings: (patch) => ipcRenderer.send("zx-update-settings", patch || {}),
    checkForUpdates: () => ipcRenderer.send("zx-check-updates"),
    installUpdate: () => ipcRenderer.send("zx-install-update"),
    clearCache: () => ipcRenderer.send("zx-clear-cache"),
    requestInitState: () => ipcRenderer.send("zx-shell-ready"),
    onStateUpdate: (cb) => {
      ipcRenderer.removeAllListeners("zx-shell-state");
      ipcRenderer.on("zx-shell-state", (_ev, data) => cb(data));
    },
    onDownloadDone: (cb) => {
      ipcRenderer.removeAllListeners("zx-download-done");
      ipcRenderer.on("zx-download-done", (_ev, data) => cb(data));
    },
    onFocusFilter: (cb) => {
      ipcRenderer.removeAllListeners("zx-focus-filter");
      ipcRenderer.on("zx-focus-filter", () => cb());
    },
    onFindState: (cb) => {
      ipcRenderer.removeAllListeners("zx-find-state");
      ipcRenderer.on("zx-find-state", (_ev, data) => cb(data));
    },
    onHudToast: (cb) => {
      ipcRenderer.removeAllListeners("zx-hud-toast");
      ipcRenderer.on("zx-hud-toast", (_ev, data) => cb(data));
    }
  });
} else {
  // Minimal read-only desktop flag + live Zen UI Light/Dark theme sync for LMS pages
  contextBridge.exposeInMainWorld("OneZenvarexDesktop", {
    isDesktop: true,
    platform: process.platform
  });

  const reportTheme = () => {
    try {
      const el = document.documentElement;
      if (!el) return;
      const t = el.getAttribute("data-zx-theme");
      if (t === "dark" || t === "light") {
        ipcRenderer.send("zx-theme-sync", t);
      }
    } catch (_) {}
  };

  let lastVeraOpen = null;
  const reportVeraState = () => {
    try {
      const ov1 = document.getElementById("zx-vcmd-ov");
      const ov2 = document.getElementById("zxm-ops-copilot-sheet");
      const isOpen = !!((ov1 && ov1.classList.contains("is-open")) || (ov2 && ov2.classList.contains("is-open")));
      if (isOpen !== lastVeraOpen) {
        lastVeraOpen = isOpen;
        ipcRenderer.send("zx-vera-state", isOpen);
      }
    } catch (_) {}
  };

  const watchVeraDrawers = () => {
    reportVeraState();
    try {
      const bindTarget = (el) => {
        if (!el || el.__zxdVeraObserved) return;
        el.__zxdVeraObserved = true;
        const vo = new MutationObserver(reportVeraState);
        vo.observe(el, { attributes: true, attributeFilter: ["class"] });
      };
      bindTarget(document.getElementById("zx-vcmd-ov"));
      bindTarget(document.getElementById("zxm-ops-copilot-sheet"));
      if (document.body && !document.body.__zxdVeraBodyObserved) {
        document.body.__zxdVeraBodyObserved = true;
        const bo = new MutationObserver(() => {
          bindTarget(document.getElementById("zx-vcmd-ov"));
          bindTarget(document.getElementById("zxm-ops-copilot-sheet"));
          reportVeraState();
        });
        bo.observe(document.body, { childList: true });
      }
    } catch (_) {}
  };

  window.addEventListener("DOMContentLoaded", () => {
    reportTheme();
    watchVeraDrawers();
    try {
      const obs = new MutationObserver(reportTheme);
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-zx-theme"] });
    } catch (_) {}
  });
  window.addEventListener("load", () => {
    reportTheme();
    watchVeraDrawers();
  });
}
