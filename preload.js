"use strict";

const { contextBridge, ipcRenderer, webUtils } = require("electron");

function extractFileMeta(fileList) {
  const out = [];
  const arr = Array.isArray(fileList) ? fileList : Array.from(fileList || []);
  for (const f of arr.slice(0, 5)) {
    if (!f) continue;
    let filePath = "";
    try {
      if (webUtils && typeof webUtils.getPathForFile === "function") {
        filePath = String(webUtils.getPathForFile(f) || "");
      }
    } catch (_) {}
    out.push({
      name: String(f.name || "file"),
      size: Number(f.size || 0),
      type: String(f.type || ""),
      path: filePath
    });
  }
  return out;
}

const curPath = (window.location && window.location.pathname) ? String(window.location.pathname).toLowerCase() : "";

if (window.location && window.location.protocol === "file:" && curPath.endsWith("/quick-vera.html")) {
  contextBridge.exposeInMainWorld("ONE_ZENVAREX_QUICK_VERA", {
    platform: process.platform,
    ready: () => ipcRenderer.send("zx-qv-ready"),
    close: () => ipcRenderer.send("zx-qv-close"),
    togglePin: () => ipcRenderer.send("zx-qv-toggle-pin"),
    runAction: (payload) => ipcRenderer.send("zx-qv-run", payload || {}),
    triageFiles: (files) => {
      const meta = extractFileMeta(files);
      if (meta.length) ipcRenderer.send("zx-triage-files", meta);
    },
    clearFiles: () => ipcRenderer.send("zx-qv-clear-files"),
    proofread: (text, mode) => ipcRenderer.invoke("zx-qv-proofread", { text: String(text || ""), mode: mode === "polish" ? "polish" : "grammar" }),
    onInit: (cb) => {
      ipcRenderer.removeAllListeners("zx-qv-init");
      ipcRenderer.on("zx-qv-init", (_ev, data) => cb(data));
    }
  });
} else if (window.location && window.location.protocol === "file:" && curPath.endsWith("/split-menu.html")) {
  contextBridge.exposeInMainWorld("ONE_ZENVAREX_SPLIT_MENU", {
    ready: () => ipcRenderer.send("zx-split-menu-ready"),
    select: (routeKey) => ipcRenderer.send("zx-split-menu-select", routeKey),
    close: () => ipcRenderer.send("zx-split-menu-close"),
    onState: (cb) => {
      ipcRenderer.removeAllListeners("zx-split-menu-state");
      ipcRenderer.on("zx-split-menu-state", (_ev, data) => cb(data));
    }
  });
} else if (window.location && window.location.protocol === "file:" && curPath.endsWith("/notif-panel.html")) {
  contextBridge.exposeInMainWorld("ONE_ZENVAREX_NOTIF_PANEL", {
    ready: () => ipcRenderer.send("zx-notif-panel-ready"),
    close: () => ipcRenderer.send("zx-notif-panel-close"),
    refresh: () => ipcRenderer.send("zx-notif-panel-refresh"),
    openItem: (item) => ipcRenderer.send("zx-notif-panel-open-item", item || {}),
    markAllRead: () => ipcRenderer.send("zx-notif-panel-mark-read"),
    toggleMute: () => ipcRenderer.send("zx-notif-panel-toggle-mute"),
    openSettings: () => ipcRenderer.send("zx-notif-panel-open-settings"),
    onState: (cb) => {
      ipcRenderer.removeAllListeners("zx-notif-panel-state");
      ipcRenderer.on("zx-notif-panel-state", (_ev, data) => cb(data));
    }
  });
} else if (window.location && window.location.protocol === "file:") {
  contextBridge.exposeInMainWorld("ONE_ZENVAREX_DESKTOP", {
    platform: process.platform,
    navigate: (routeKey) => ipcRenderer.send("zx-open-route", routeKey),
    warmRoute: (routeKey) => ipcRenderer.send("zx-warm-route", routeKey),
    goBack: () => ipcRenderer.send("zx-nav-action", "back"),
    goForward: () => ipcRenderer.send("zx-nav-action", "forward"),
    reload: (hard) => ipcRenderer.send("zx-nav-action", hard ? "hard-reload" : "reload"),
    openVera: () => ipcRenderer.send("zx-nav-action", "open-vera"),
    openQuickVera: () => ipcRenderer.send("zx-open-quick-vera"),
    openPopoutChat: () => ipcRenderer.send("zx-shell-popout-chat"),
    detachPopoutChat: () => ipcRenderer.send("zx-shell-detach-chat"),
    testChatAlert: () => ipcRenderer.send("zx-test-chat-alert"),
    setShortcutCapture: (active) => ipcRenderer.send("zx-shortcut-capture", !!active),
    updateShortcut: (payload) => ipcRenderer.send("zx-update-shortcut", payload || {}),
    toggleFullscreen: () => ipcRenderer.send("zx-nav-action", "fullscreen"),
    zoom: (dir) => ipcRenderer.send("zx-zoom", dir),
    toggleSidebar: () => ipcRenderer.send("zx-toggle-sidebar"),
    toggleWpChrome: () => ipcRenderer.send("zx-toggle-wp-chrome"),
    retryOnline: () => ipcRenderer.send("zx-retry-online"),
    requestOfflineSnapshot: () => ipcRenderer.send("zx-request-offline-snapshot"),
    clearOfflineSnapshot: () => ipcRenderer.send("zx-clear-offline-snapshot"),
    triageFiles: (files) => {
      const meta = extractFileMeta(files);
      if (meta.length) ipcRenderer.send("zx-triage-files", meta);
    },
    showDownloadedFile: (filePath) => ipcRenderer.send("zx-show-file", filePath),
    toggleSettings: (forceOpen) => ipcRenderer.send("zx-toggle-settings", typeof forceOpen === "boolean" ? forceOpen : null),
    toggleShortcuts: (forceOpen) => ipcRenderer.send("zx-toggle-shortcuts", typeof forceOpen === "boolean" ? forceOpen : null),
    startTour: () => ipcRenderer.send("zx-tour-start"),
    finishTour: (completed) => ipcRenderer.send("zx-tour-finish", completed !== false),
    tourSpeak: (text, lang) => ipcRenderer.invoke("zx-tour-tts", { text: String(text || ""), lang: lang === "tl" ? "tl" : "en" }),
    tourAsk: (payload) => ipcRenderer.invoke("zx-tour-ask", payload || {}),
    toggleWorldClock: (forceOpen) => ipcRenderer.send("zx-toggle-world-clock", typeof forceOpen === "boolean" ? forceOpen : null),
    toggleTheme: (useSystem) => ipcRenderer.send("zx-toggle-theme", !!useSystem),
    setThemeMode: (mode) => ipcRenderer.send("zx-set-theme-mode", String(mode || "light")),
    splitAction: (payload) => ipcRenderer.send("zx-split-action", payload || {}),
    switchProfile: (profileId) => ipcRenderer.send("zx-switch-profile", profileId),
    hibernateTabs: () => ipcRenderer.send("zx-hibernate-tabs"),
    refreshDiagnostics: () => ipcRenderer.send("zx-refresh-diagnostics"),
    exportSupportLog: () => ipcRenderer.send("zx-export-support-log"),
    openSidebarMenu: (routeKey) => ipcRenderer.send("zx-sidebar-menu", routeKey),
    findInPage: (payload) => ipcRenderer.send("zx-find-in-page", payload || {}),
    closeFind: () => ipcRenderer.send("zx-find-close"),
    updateSettings: (patch) => ipcRenderer.send("zx-update-settings", patch || {}),
    resetSettings: () => ipcRenderer.send("zx-reset-settings"),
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
    },
    onSettingsTab: (cb) => {
      ipcRenderer.removeAllListeners("zx-set-settings-tab");
      ipcRenderer.on("zx-set-settings-tab", (_ev, tabKey) => cb(tabKey));
    },
    onOfflineSnapshot: (cb) => {
      ipcRenderer.removeAllListeners("zx-offline-snapshot");
      ipcRenderer.on("zx-offline-snapshot", (_ev, data) => cb(data));
    },
    onTourData: (cb) => {
      ipcRenderer.removeAllListeners("zx-tour-data");
      ipcRenderer.on("zx-tour-data", (_ev, data) => cb(data));
    },
    onPlayChime: (cb) => {
      ipcRenderer.removeAllListeners("zx-play-chime");
      ipcRenderer.on("zx-play-chime", (_ev, data) => cb(data));
    },
    toggleNotifPanel: (anchor) => ipcRenderer.send("zx-notif-panel-toggle", anchor || null),
    toggleFocusMute: () => ipcRenderer.send("zx-toggle-focus-mute"),
    openAlertTarget: () => ipcRenderer.send("zx-chat-alert-open-target"),
    dismissChatAlert: () => ipcRenderer.send("zx-chat-alert-dismiss"),
    setChatAlertHover: (hovered) => ipcRenderer.send("zx-chat-alert-hover", !!hovered),
    onChatAlert: (cb) => {
      ipcRenderer.removeAllListeners("zx-chat-alert-strip");
      ipcRenderer.on("zx-chat-alert-strip", (_ev, data) => cb(data));
    }
  });
} else {
  // Minimal read-only desktop flag + live Brand theme, Vera drawer & encrypted Home snapshot sync for LMS pages
  contextBridge.exposeInMainWorld("OneZenvarexDesktop", {
    isDesktop: true,
    platform: process.platform,
    openPopoutChat: (opts) => {
      try { ipcRenderer.send("zx-open-popout-chat", opts && typeof opts === "object" ? opts : {}); } catch (_) {}
    },
    closeChatDrawer: () => {
      try { ipcRenderer.send("zx-chat-drawer-close"); } catch (_) {}
    },
    dockChatDrawer: () => {
      try { ipcRenderer.send("zx-chat-drawer-dock"); } catch (_) {}
    },
    notifyChat: (opts) => {
      try { ipcRenderer.send("zx-chat-notify", opts && typeof opts === "object" ? opts : {}); } catch (_) {}
    },
    setUnreadCount: (count) => {
      try { ipcRenderer.send("zx-chat-unread", Number(count || 0)); } catch (_) {}
    }
  });

  const BRAND_TOKEN_KEYS = [
    "--zx-g-primary",
    "--zx-g-primary-rgb",
    "--zx-g-primary-dark",
    "--zx-g-soft-bg",
    "--zx-g-soft-hover",
    "--zx-g-soft-txt",
    "--zx-g-soft-bdr",
    "--zx-g-dark-soft-bg",
    "--zx-g-dark-txt",
    "--zx-g-dark-border"
  ];
  const reportTheme = () => {
    try {
      const el = document.documentElement;
      if (!el) return;
      const t = el.getAttribute("data-zx-theme");
      const m = el.getAttribute("data-zx-theme-mode");
      const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
      const brandTokens = {};
      let tokCount = 0;
      if (cs) {
        for (const k of BRAND_TOKEN_KEYS) {
          const val = String(cs.getPropertyValue(k) || "").trim();
          if (val && val.length <= 64) {
            brandTokens[k] = val;
            tokCount++;
          }
        }
      }
      if (t === "dark" || t === "light" || tokCount > 0) {
        ipcRenderer.send("zx-theme-sync", {
          theme: (t === "dark" || t === "light") ? t : "",
          mode: (m === "light" || m === "dark" || m === "system") ? m : (t === "dark" || t === "light" ? t : ""),
          brandTokens: tokCount > 0 ? brandTokens : null
        });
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

  const captureHomeSnapshot = () => {
    try {
      if (!document.getElementById("zx-home-root")) return;
      const queues = Array.from(document.querySelectorAll(".zx-home-qcard")).slice(0, 4).map((el) => ({
        title: (el.querySelector(".zx-home-qtitle")?.textContent || "").trim().slice(0, 60),
        count: parseInt((el.querySelector(".zx-home-qval")?.textContent || "0").trim(), 10) || 0,
        sub: (el.querySelector(".zx-home-qsub")?.textContent || "").trim().slice(0, 120)
      }));
      let pulse = (document.querySelector(".zx-home-hero-pulse-txt, .zx-home-vera-txt")?.textContent || "").trim().slice(0, 220);
      if (!pulse) {
        const activeQ = queues.filter((q) => q.count > 0).map((q) => q.count + " " + q.title);
        pulse = activeQ.length ? ("Needs attention: " + activeQ.join(" · ")) : "All queues clear.";
      }
      const timeline = Array.from(document.querySelectorAll(".zx-home-tl-row")).slice(0, 6).map((el) => ({
        title: (el.querySelector(".zx-home-tl-txt strong")?.textContent || "").trim().slice(0, 90),
        sub: (el.querySelector(".zx-home-tl-txt span")?.textContent || "").trim().slice(0, 120),
        badge: (el.querySelector(".zx-home-qpill")?.textContent || "").trim().slice(0, 40)
      }));
      const cohorts = Array.from(document.querySelectorAll(".zx-home-coh")).slice(0, 6).map((el) => ({
        name: ((el.querySelector(".zx-home-coh-name strong")?.textContent || "") + " " + (el.querySelector(".zx-home-coh-batch")?.textContent || "")).trim().slice(0, 70),
        stat: (el.querySelector(".zx-home-coh-stat")?.textContent || "").trim().slice(0, 40),
        chips: Array.from(el.querySelectorAll(".zx-home-wchip, .zx-home-pend-pill")).map((c) => (c.textContent || "").trim()).filter(Boolean).join(" · ").slice(0, 90)
      }));
      ipcRenderer.send("zx-home-snapshot", { veraPulse: pulse, queues, timeline, cohorts });
    } catch (_) {}
  };

  window.addEventListener("DOMContentLoaded", () => {
    reportTheme();
    watchVeraDrawers();
    try {
      const obs = new MutationObserver(reportTheme);
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-zx-theme", "data-zx-theme-mode"] });
    } catch (_) {}
  });
  window.addEventListener("load", () => {
    reportTheme();
    setTimeout(reportTheme, 420);
    watchVeraDrawers();
    setTimeout(captureHomeSnapshot, 350);
  });
}
