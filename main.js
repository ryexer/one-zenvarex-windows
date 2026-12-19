"use strict";

const path = require("path");
const fs = require("fs");
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  Notification,
  shell,
  ipcMain,
  nativeImage,
  session,
  dialog
} = require("electron");

const APP_VERSION = app.getVersion() || "1.0.0";
const PARTITION = "persist:one-zenvarex";
const DEFAULT_CONFIG = {
  siteUrl: "https://zenvarex.com",
  minimizeToTray: true,
  desktopNotifications: true,
  pollIntervalSec: 60,
  zoomFactor: 1.0
};

let mainWindow = null;
let settingsWindow = null;
let tray = null;
let isQuitting = false;
let pollTimer = null;
let lastNotifId = 0;

// Ensure Windows Toast Notifications display proper App Name & Icon
if (process.platform === "win32") {
  app.setAppUserModelId("com.zenvarex.onezenvarex.desktop");
}

// Single-Instance Lock: focus existing window instead of spawning duplicates
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

function getConfigPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function getWindowStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function normalizeSiteUrl(raw) {
  let u = String(raw || "").trim();
  if (!u) return DEFAULT_CONFIG.siteUrl;
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return DEFAULT_CONFIG.siteUrl;
    }
    return parsed.origin;
  } catch (_) {
    return DEFAULT_CONFIG.siteUrl;
  }
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), "utf8");
    const parsed = JSON.parse(raw);
    return {
      siteUrl: normalizeSiteUrl(parsed.siteUrl || DEFAULT_CONFIG.siteUrl),
      minimizeToTray: parsed.minimizeToTray !== false,
      desktopNotifications: parsed.desktopNotifications !== false,
      pollIntervalSec: Math.max(30, Math.min(300, Number(parsed.pollIntervalSec || 60))),
      zoomFactor: Math.max(0.75, Math.min(1.5, Number(parsed.zoomFactor || 1.0)))
    };
  } catch (_) {
    return Object.assign({}, DEFAULT_CONFIG);
  }
}

function saveConfig(patch) {
  const cur = loadConfig();
  const next = Object.assign({}, cur, patch || {});
  next.siteUrl = normalizeSiteUrl(next.siteUrl);
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), "utf8");
  } catch (_) {}
  return next;
}

function loadWindowState() {
  try {
    const st = JSON.parse(fs.readFileSync(getWindowStatePath(), "utf8"));
    return {
      width: Math.max(900, Number(st.width || 1280)),
      height: Math.max(640, Number(st.height || 820)),
      x: typeof st.x === "number" ? st.x : undefined,
      y: typeof st.y === "number" ? st.y : undefined,
      isMaximized: !!st.isMaximized
    };
  } catch (_) {
    return { width: 1280, height: 820, isMaximized: false };
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMax = win.isMaximized();
    const b = isMax ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(
      getWindowStatePath(),
      JSON.stringify({ width: b.width, height: b.height, x: b.x, y: b.y, isMaximized: isMax }, null, 2),
      "utf8"
    );
  } catch (_) {}
}

function getAppHomeUrl(hashTab) {
  const cfg = loadConfig();
  const base = cfg.siteUrl.replace(/\/+$/, "") + "/?zx_cm_app=1";
  return hashTab ? (base + "#" + encodeURIComponent(hashTab)) : (base + "#home");
}

function getMasterScheduleUrl() {
  const cfg = loadConfig();
  return cfg.siteUrl.replace(/\/+$/, "") + "/wp-admin/admin.php?page=zenvarex-facilitators&tab=schedule&zx_from=app&zx_ret=home";
}

function getUserAgent(baseUa) {
  // Exact UA marker recognized by One Zenvarex LMS for Clean Zen UI Electron Mode
  const cleaned = String(baseUa || "").replace(/Electron\/[^\s]+\s*/g, "");
  return `${cleaned} OneZenvarexWindows/${APP_VERSION}`.trim();
}

function isSameOrigin(targetUrl, siteUrl) {
  try {
    const a = new URL(targetUrl);
    const b = new URL(siteUrl);
    return a.origin === b.origin;
  } catch (_) {
    return false;
  }
}

function shouldOpenExternally(targetUrl, siteUrl) {
  if (!targetUrl) return true;
  if (/^(mailto:|tel:|sms:|whatsapp:|zoommtg:)/i.test(targetUrl)) return true;
  if (!/^https?:\/\//i.test(targetUrl)) return false;
  return !isSameOrigin(targetUrl, siteUrl);
}

function getIconPath() {
  const ico = path.join(__dirname, "..", "build", "icon.ico");
  const png = path.join(__dirname, "..", "assets", "icon-512.png");
  if (process.platform === "win32" && fs.existsSync(ico)) return ico;
  return png;
}

function showAndFocusMain() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function navigateToAppTab(tab) {
  showAndFocusMain();
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const target = tab === "master-schedule" ? getMasterScheduleUrl() : getAppHomeUrl(tab);
  mainWindow.loadURL(target);
}

function configureSession(ses) {
  // Allow mic/camera/notifications strictly for the configured LMS origin (Vera Voice & WebRTC Calls)
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const cfg = loadConfig();
    const url = webContents ? webContents.getURL() : "";
    const allowedPerms = ["notifications", "media", "microphone", "camera", "clipboard-read", "clipboard-sanitized-write"];
    if (allowedPerms.includes(permission) && isSameOrigin(url, cfg.siteUrl)) {
      return callback(true);
    }
    callback(false);
  });

  // Clean native download feedback for exported CSV/XLSX/PDF certificates
  ses.on("will-download", (_event, item) => {
    item.once("done", (_e, state) => {
      if (state === "completed") {
        const fileName = item.getFilename();
        const savePath = item.getSavePath();
        if (Notification.isSupported()) {
          const n = new Notification({
            title: "Download Complete — One Zenvarex",
            body: fileName,
            icon: getIconPath()
          });
          n.on("click", () => {
            if (savePath) shell.showItemInFolder(savePath);
          });
          n.show();
        }
      }
    });
  });
}

function createMainWindow() {
  const cfg = loadConfig();
  const winState = loadWindowState();
  const ses = session.fromPartition(PARTITION);
  configureSession(ses);

  mainWindow = new BrowserWindow({
    width: winState.width,
    height: winState.height,
    x: winState.x,
    y: winState.y,
    minWidth: 860,
    minHeight: 600,
    title: "One Zenvarex",
    icon: getIconPath(),
    backgroundColor: "#eef3f8",
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  const ua = getUserAgent(mainWindow.webContents.getUserAgent());
  mainWindow.webContents.setUserAgent(ua);

  if (winState.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once("ready-to-show", () => {
    mainWindow.webContents.setZoomFactor(cfg.zoomFactor || 1.0);
    mainWindow.show();
  });

  // Route external URLs (Zoom, Google Meet, PayMongo, WhatsApp) to native OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const curCfg = loadConfig();
    if (shouldOpenExternally(url, curCfg.siteUrl)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: 1120,
        height: 760,
        title: "One Zenvarex",
        icon: getIconPath(),
        webPreferences: {
          partition: PARTITION,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      }
    };
  });

  mainWindow.webContents.on("will-navigate", (ev, url) => {
    if (url.startsWith("file://")) return;
    const curCfg = loadConfig();
    if (shouldOpenExternally(url, curCfg.siteUrl)) {
      ev.preventDefault();
      shell.openExternal(url);
    }
  });

  // Zen UI Offline Fallback instead of Chromium white error screen
  mainWindow.webContents.on("did-fail-load", (_ev, errorCode, errorDesc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // Ignore ERR_ABORTED
    const offlineFile = path.join(__dirname, "offline.html");
    mainWindow.loadFile(offlineFile, {
      query: {
        code: String(errorCode),
        desc: String(errorDesc || "Connection failed"),
        url: String(validatedURL || getAppHomeUrl("home"))
      }
    });
  });

  // Persist bounds & support Close-to-Tray
  let saveTimer = null;
  const scheduleBoundsSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(mainWindow), 300);
  };
  mainWindow.on("resize", scheduleBoundsSave);
  mainWindow.on("move", scheduleBoundsSave);

  mainWindow.on("close", (ev) => {
    saveWindowState(mainWindow);
    const curCfg = loadConfig();
    if (!isQuitting && curCfg.minimizeToTray && tray) {
      ev.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadURL(getAppHomeUrl("home"));
}

function openSettingsModal() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 470,
    height: 410,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: mainWindow || undefined,
    modal: !!mainWindow,
    title: "Workspace Settings — One Zenvarex",
    icon: getIconPath(),
    backgroundColor: "#f8fafc",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.loadFile(path.join(__dirname, "settings.html"));
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
}

function createTray() {
  const trayIconPath = path.join(__dirname, "..", "assets", "tray-icon.png");
  const icon = nativeImage.createFromPath(trayIconPath);
  tray = new Tray(icon.isEmpty() ? getIconPath() : icon);
  tray.setToolTip("One Zenvarex LMS");

  const rebuildTrayMenu = () => {
    const cfg = loadConfig();
    const menu = Menu.buildFromTemplate([
      { label: "Open One Zenvarex", click: () => showAndFocusMain() },
      { type: "separator" },
      { label: "Home (Action Inbox)", click: () => navigateToAppTab("home") },
      { label: "Registrations", click: () => navigateToAppTab("registrations") },
      { label: "Attendance", click: () => navigateToAppTab("attendance") },
      { label: "Courses", click: () => navigateToAppTab("courses") },
      { label: "Facilitator Master Schedule", click: () => navigateToAppTab("master-schedule") },
      { type: "separator" },
      {
        label: "Desktop Notifications",
        type: "checkbox",
        checked: cfg.desktopNotifications,
        click: (mi) => {
          saveConfig({ desktopNotifications: mi.checked });
          restartNotificationPoller();
        }
      },
      {
        label: "Minimize to Tray on Close",
        type: "checkbox",
        checked: cfg.minimizeToTray,
        click: (mi) => saveConfig({ minimizeToTray: mi.checked })
      },
      { label: "Workspace Settings…", click: () => openSettingsModal() },
      { type: "separator" },
      {
        label: "Quit One Zenvarex",
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray.setContextMenu(menu);
  };

  rebuildTrayMenu();
  tray.on("double-click", () => showAndFocusMain());
  tray.on("click", () => {
    if (process.platform === "win32") showAndFocusMain();
  });
}

function buildAppMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { label: "Workspace Settings…", accelerator: "CmdOrCtrl+,", click: () => openSettingsModal() },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              {
                label: "Quit One Zenvarex",
                accelerator: "CmdOrCtrl+Q",
                click: () => {
                  isQuitting = true;
                  app.quit();
                }
              }
            ]
          }
        ]
      : []),
    {
      label: "Workspace",
      submenu: [
        { label: "Home (Action Inbox)", accelerator: "CmdOrCtrl+Shift+H", click: () => navigateToAppTab("home") },
        { label: "Registrations", click: () => navigateToAppTab("registrations") },
        { label: "Attendance", click: () => navigateToAppTab("attendance") },
        { label: "Materials", click: () => navigateToAppTab("materials") },
        { label: "Assessments", click: () => navigateToAppTab("exams") },
        { label: "Live Chat", click: () => navigateToAppTab("chat") },
        { label: "Courses", click: () => navigateToAppTab("courses") },
        { label: "Facilitator Master Schedule", accelerator: "CmdOrCtrl+Shift+M", click: () => navigateToAppTab("master-schedule") },
        { type: "separator" },
        { label: "Workspace Settings…", accelerator: "CmdOrCtrl+,", click: () => openSettingsModal() },
        ...(!isMac
          ? [
              { type: "separator" },
              {
                label: "Quit One Zenvarex",
                accelerator: "CmdOrCtrl+Q",
                click: () => {
                  isQuitting = true;
                  app.quit();
                }
              }
            ]
          : [])
      ]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" }
      ]
    },
    {
      label: "View",
      submenu: [
        {
          label: "Back",
          accelerator: "Alt+Left",
          click: () => {
            if (mainWindow && mainWindow.webContents.canGoBack()) mainWindow.webContents.goBack();
          }
        },
        {
          label: "Forward",
          accelerator: "Alt+Right",
          click: () => {
            if (mainWindow && mainWindow.webContents.canGoForward()) mainWindow.webContents.goForward();
          }
        },
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        {
          label: "Zoom In",
          accelerator: "CmdOrCtrl+=",
          click: () => adjustZoom(0.1)
        },
        {
          label: "Zoom Out",
          accelerator: "CmdOrCtrl+-",
          click: () => adjustZoom(-0.1)
        },
        {
          label: "Reset Zoom",
          accelerator: "CmdOrCtrl+0",
          click: () => setZoom(1.0)
        },
        { type: "separator" },
        { role: "togglefullscreen" }
      ]
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Open in Web Browser",
          click: () => shell.openExternal(getAppHomeUrl("home"))
        },
        {
          label: "Clear Cache & Reload",
          click: async () => {
            const ses = session.fromPartition(PARTITION);
            await ses.clearCache();
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.loadURL(getAppHomeUrl("home"));
            }
          }
        },
        { type: "separator" },
        {
          label: "About One Zenvarex Desktop",
          click: () => {
            const cfg = loadConfig();
            dialog.showMessageBox(mainWindow || undefined, {
              type: "info",
              title: "About One Zenvarex Desktop",
              message: `One Zenvarex Desktop v${APP_VERSION}`,
              detail: `Connected Workspace: ${cfg.siteUrl}\nUser-Agent Mode: OneZenvarexWindows/${APP_VERSION}\nEngine: Electron ${process.versions.electron} · Chromium ${process.versions.chrome}`
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setZoom(val) {
  const clamped = Math.max(0.75, Math.min(1.5, Math.round(val * 100) / 100));
  saveConfig({ zoomFactor: clamped });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.setZoomFactor(clamped);
  }
}

function adjustZoom(delta) {
  const cfg = loadConfig();
  setZoom((cfg.zoomFactor || 1.0) + delta);
}

// Authenticated Background Poller for Native OS Registration Notifications
async function pollLmsNotifications() {
  const cfg = loadConfig();
  if (!cfg.desktopNotifications) return;
  try {
    const ses = session.fromPartition(PARTITION);
    const pollUrl = `${cfg.siteUrl.replace(/\/+$/, "")}/?zx_cm_notif_poll=1&since_id=${lastNotifId}`;
    const res = await ses.fetch(pollUrl, {
      credentials: "include",
      headers: {
        "User-Agent": getUserAgent("Mozilla/5.0 Chrome/130.0.0.0")
      }
    });
    if (!res.ok) return;
    const json = await res.json();
    if (!json || !json.ok || !json.data) return;

    const latestId = Number(json.data.latest_id || 0);
    const items = Array.isArray(json.data.items) ? json.data.items : [];
    const pendingCount = Number(json.data.pending_count || 0);

    if (process.platform === "darwin" && app.dock) {
      app.dock.setBadge(pendingCount > 0 ? String(pendingCount) : "");
    }

    if (lastNotifId === 0) {
      lastNotifId = latestId;
      return;
    }
    if (latestId > lastNotifId && items.length > 0 && Notification.isSupported()) {
      const newest = items[0];
      const title = items.length === 1
        ? `New Registration — ${newest.full_name || "Learner"}`
        : `${items.length} New Registrations`;
      const body = items.length === 1
        ? `${newest.belt_label || "Course"} ${newest.batch || ""}`.trim()
        : `Latest: ${newest.full_name || "Learner"} (${newest.belt_label || "Course"})`;
      const n = new Notification({ title, body, icon: getIconPath() });
      n.on("click", () => navigateToAppTab("registrations"));
      n.show();
    }
    if (latestId > lastNotifId) lastNotifId = latestId;
  } catch (_) {
    // Silent retry on offline or unauthenticated state
  }
}

function restartNotificationPoller() {
  if (pollTimer) clearInterval(pollTimer);
  const cfg = loadConfig();
  if (!cfg.desktopNotifications) return;
  pollTimer = setInterval(pollLmsNotifications, cfg.pollIntervalSec * 1000);
}

// IPC Handlers
ipcMain.handle("zx:get-config", () => loadConfig());
ipcMain.handle("zx:save-config", (_ev, patch) => {
  const prev = loadConfig();
  const next = saveConfig(patch);
  restartNotificationPoller();
  if (mainWindow && !mainWindow.isDestroyed() && prev.siteUrl !== next.siteUrl) {
    lastNotifId = 0;
    mainWindow.loadURL(getAppHomeUrl("home"));
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.close();
  }
  return next;
});
ipcMain.handle("zx:reload-app", () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.loadURL(getAppHomeUrl("home"));
  }
});
ipcMain.handle("zx:open-external", (_ev, url) => {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) {
    shell.openExternal(url);
  }
});
ipcMain.handle("zx:navigate-tab", (_ev, tab) => navigateToAppTab(String(tab || "home")));
ipcMain.handle("zx:open-settings", () => openSettingsModal());

app.on("second-instance", () => showAndFocusMain());

app.whenReady().then(() => {
  buildAppMenu();
  createTray();
  createMainWindow();
  setTimeout(pollLmsNotifications, 12000);
  restartNotificationPoller();

  app.on("activate", () => {
    showAndFocusMain();
  });
});

app.on("before-quit", () => {
  isQuitting = true;
  if (pollTimer) clearInterval(pollTimer);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && isQuitting) {
    app.quit();
  }
});
