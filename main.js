"use strict";

const path = require("path");
const fs = require("fs");
const {
  app,
  BrowserWindow,
  WebContentsView,
  Menu,
  Tray,
  Notification,
  shell,
  ipcMain,
  nativeImage,
  session,
  dialog
} = require("electron");

const APP_VERSION = app.getVersion() || "1.0.5";
const PARTITION = "persist:one-zenvarex";
const TITLEBAR_HEIGHT = 36;

const DEFAULT_CONFIG = {
  siteUrl: "https://zenvarex.com",
  startPage: "app-home",       // "app-home" | "wp-home" | "master-schedule"
  launchMode: "maximized",     // "maximized" | "fullscreen" | "normal"
  minimizeToTray: true,
  desktopNotifications: true,
  pollIntervalSec: 60,
  zoomFactor: 1.0
};

let mainWindow = null;
let lmsView = null;
let settingsWindow = null;
let tray = null;
let isQuitting = false;
let pollTimer = null;
let lastNotifId = 0;

let shellState = {
  theme: "light",
  section: "Home",
  canGoBack: false,
  canGoForward: false,
  isFullscreen: false
};

if (process.platform === "win32") {
  app.setAppUserModelId("com.zenvarex.onezenvarex.desktop");
}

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
    const parsed = JSON.parse(fs.readFileSync(getConfigPath(), "utf8"));
    const sp = ["app-home", "wp-home", "master-schedule"].includes(parsed.startPage) ? parsed.startPage : DEFAULT_CONFIG.startPage;
    const lm = ["maximized", "fullscreen", "normal"].includes(parsed.launchMode) ? parsed.launchMode : DEFAULT_CONFIG.launchMode;
    return {
      siteUrl: normalizeSiteUrl(parsed.siteUrl || DEFAULT_CONFIG.siteUrl),
      startPage: sp,
      launchMode: lm,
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
      width: Math.max(960, Number(st.width || 1360)),
      height: Math.max(660, Number(st.height || 860)),
      x: typeof st.x === "number" ? st.x : undefined,
      y: typeof st.y === "number" ? st.y : undefined,
      isMaximized: st.isMaximized !== false
    };
  } catch (_) {
    return { width: 1360, height: 860, isMaximized: true };
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed() || win.isFullScreen()) return;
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

function getAppUrl(tab) {
  const cfg = loadConfig();
  const origin = cfg.siteUrl.replace(/\/+$/, "");
  if (tab === "wp-home") {
    return origin + "/wp-admin/admin.php?page=zenvarex-course-manager&zx_from=app";
  }
  if (tab === "master-schedule") {
    return origin + "/wp-admin/admin.php?page=zenvarex-facilitators&tab=schedule&zx_from=app&zx_ret=home";
  }
  const hash = tab ? encodeURIComponent(tab) : "home";
  return origin + "/?zx_cm_app=1#" + hash;
}

function getDefaultLaunchUrl() {
  const cfg = loadConfig();
  if (cfg.startPage === "wp-home") return getAppUrl("wp-home");
  if (cfg.startPage === "master-schedule") return getAppUrl("master-schedule");
  return getAppUrl("home");
}

function getUserAgent(baseUa) {
  const cleaned = String(baseUa || "").replace(/Electron\/[^\s]+\s*/g, "");
  return `${cleaned} OneZenvarexWindows/${APP_VERSION}`.trim();
}

function isSameOrigin(targetUrl, siteUrl) {
  try {
    return new URL(targetUrl).origin === new URL(siteUrl).origin;
  } catch (_) {
    return false;
  }
}

const ALLOWED_SSO_DOMAINS = [
  "wordpress.com",
  "wp.com",
  "jetpack.com",
  "gravatar.com",
  "accounts.google.com",
  "appleid.apple.com",
  "login.microsoftonline.com",
  "login.live.com"
];

function isAllowedAuthUrl(targetUrl) {
  try {
    const u = new URL(targetUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    for (const domain of ALLOWED_SSO_DOMAINS) {
      if (host === domain || host.endsWith("." + domain)) return true;
    }
    if (host === "github.com" && /^\/(login|session|sessions)(\/|$)/i.test(u.pathname)) {
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

function shouldOpenExternally(targetUrl, siteUrl) {
  if (!targetUrl) return true;
  if (/^(mailto:|tel:|sms:|whatsapp:|zoommtg:)/i.test(targetUrl)) return true;
  if (!/^https?:\/\//i.test(targetUrl)) return false;
  if (isSameOrigin(targetUrl, siteUrl)) return false;
  if (isAllowedAuthUrl(targetUrl)) return false;
  return true;
}

function getIconPath() {
  const ico = path.join(__dirname, "..", "build", "icon.ico");
  const png = path.join(__dirname, "..", "assets", "icon-512.png");
  if (process.platform === "win32" && fs.existsSync(ico)) return ico;
  return png;
}

function cleanPageTitle(rawTitle, currentUrl) {
  try {
    const host = new URL(currentUrl || "").hostname.toLowerCase();
    if (host === "wordpress.com" || host.endsWith(".wordpress.com") || host === "jetpack.com" || host.endsWith(".jetpack.com")) {
      return "WordPress.com Sign In";
    }
    if (host === "accounts.google.com" || host === "appleid.apple.com") {
      return "SSO Sign In";
    }
  } catch (_) {}
  let t = String(rawTitle || "").trim();
  // Strip WordPress admin suffixes like "‹ ZENVAREX — WordPress" or "— ZENVAREX"
  t = t.replace(/\s*[‹<|]\s*[^‹<|]*WordPress\s*$/i, "");
  t = t.replace(/\s*[—–-]\s*WordPress\s*$/i, "");
  t = t.replace(/\s*[—–-]\s*ZENVAREX\s*$/i, "");
  t = t.replace(/^One\s+Zenvarex\s*[·—–-]*\s*/i, "");
  t = t.trim();

  if (!t || /^one zenvarex$/i.test(t)) {
    try {
      const u = new URL(currentUrl || "");
      const hash = (u.hash || "").replace(/^#/, "").toLowerCase();
      const map = {
        home: "Home",
        registrations: "Registrations",
        attendance: "Attendance",
        materials: "Materials",
        exams: "Assessments",
        chat: "Live Chat",
        coaching: "Coaching",
        certificates: "Certificates",
        courses: "Courses"
      };
      if (map[hash]) return map[hash];
      if (u.searchParams.get("tab") === "schedule") return "Master Schedule";
    } catch (_) {}
    return "Home";
  }
  return t;
}

function broadcastShellState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const label = shellState.section && shellState.section !== "One Zenvarex"
      ? `One Zenvarex — ${shellState.section}`
      : "One Zenvarex";
    mainWindow.setTitle(label);
    if (mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send("zx:shell-state", shellState);
    }
  }
}

function applyTitleBarTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  shellState.theme = next;
  if (mainWindow && !mainWindow.isDestroyed() && process.platform === "win32") {
    try {
      mainWindow.setTitleBarOverlay({
        color: next === "dark" ? "#122330" : "#ffffff",
        symbolColor: next === "dark" ? "#e2e8f0" : "#334155",
        height: TITLEBAR_HEIGHT
      });
    } catch (_) {}
  }
  broadcastShellState();
}

function syncLmsViewBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || !lmsView) return;
  const [w, h] = mainWindow.getContentSize();
  const fsActive = mainWindow.isFullScreen();
  shellState.isFullscreen = fsActive;
  const topOffset = fsActive ? 0 : TITLEBAR_HEIGHT;
  lmsView.setBounds({
    x: 0,
    y: topOffset,
    width: Math.max(0, w),
    height: Math.max(0, h - topOffset)
  });
}

function syncNavFlags() {
  if (!lmsView || !lmsView.webContents || lmsView.webContents.isDestroyed()) return;
  const nh = lmsView.webContents.navigationHistory;
  shellState.canGoBack = nh ? nh.canGoBack() : lmsView.webContents.canGoBack();
  shellState.canGoForward = nh ? nh.canGoForward() : lmsView.webContents.canGoForward();
  broadcastShellState();
}

function showAndFocusMain() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (lmsView && lmsView.webContents && !lmsView.webContents.isDestroyed()) {
    lmsView.webContents.focus();
  }
}

function navigateToTab(tab) {
  showAndFocusMain();
  if (!lmsView || !lmsView.webContents || lmsView.webContents.isDestroyed()) return;
  const target = tab === "default" ? getDefaultLaunchUrl() : getAppUrl(tab);
  lmsView.webContents.loadURL(target);
}

function toggleFullscreenMode() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
}

function setZoom(val) {
  const clamped = Math.max(0.75, Math.min(1.5, Math.round(val * 100) / 100));
  saveConfig({ zoomFactor: clamped });
  if (lmsView && lmsView.webContents && !lmsView.webContents.isDestroyed()) {
    lmsView.webContents.setZoomFactor(clamped);
  }
}

function adjustZoom(delta) {
  const cfg = loadConfig();
  setZoom((cfg.zoomFactor || 1.0) + delta);
}

function handleKeyboardShortcut(ev, input) {
  if (input.type !== "keyDown") return;
  const mod = process.platform === "darwin" ? input.meta : input.control;
  const key = String(input.key || "");

  if (key === "F11") {
    ev.preventDefault();
    toggleFullscreenMode();
  } else if (key === "Escape" && mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen()) {
    ev.preventDefault();
    mainWindow.setFullScreen(false);
  } else if (key === "F5" || (mod && key.toLowerCase() === "r")) {
    ev.preventDefault();
    if (lmsView && lmsView.webContents && !lmsView.webContents.isDestroyed()) {
      if (input.shift) lmsView.webContents.reloadIgnoringCache();
      else lmsView.webContents.reload();
    }
  } else if (mod && key === ",") {
    ev.preventDefault();
    openSettingsModal();
  } else if (mod && input.shift && key.toLowerCase() === "h") {
    ev.preventDefault();
    navigateToTab("home");
  } else if (mod && input.shift && key.toLowerCase() === "m") {
    ev.preventDefault();
    navigateToTab("master-schedule");
  } else if (input.alt && key === "ArrowLeft") {
    ev.preventDefault();
    if (lmsView && lmsView.webContents.canGoBack()) lmsView.webContents.goBack();
  } else if (input.alt && key === "ArrowRight") {
    ev.preventDefault();
    if (lmsView && lmsView.webContents.canGoForward()) lmsView.webContents.goForward();
  } else if (mod && (key === "=" || key === "+")) {
    ev.preventDefault();
    adjustZoom(0.1);
  } else if (mod && key === "-") {
    ev.preventDefault();
    adjustZoom(-0.1);
  } else if (mod && key === "0") {
    ev.preventDefault();
    setZoom(1.0);
  }
}

function configureSession(ses) {
  // Keep OneZenvarexWindows token on zenvarex.com, but send standard Chrome UA to Google OAuth
  ses.webRequest.onBeforeSendHeaders(
    { urls: ["https://accounts.google.com/*"] },
    (details, callback) => {
      if (details.requestHeaders && details.requestHeaders["User-Agent"]) {
        details.requestHeaders["User-Agent"] = String(details.requestHeaders["User-Agent"])
          .replace(/\s*OneZenvarexWindows\/[^\s]+/g, "")
          .trim();
      }
      callback({ requestHeaders: details.requestHeaders });
    }
  );

  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const cfg = loadConfig();
    const url = webContents ? webContents.getURL() : "";
    const allowed = ["notifications", "media", "microphone", "camera", "clipboard-read", "clipboard-sanitized-write"];
    if (allowed.includes(permission) && isSameOrigin(url, cfg.siteUrl)) {
      return callback(true);
    }
    callback(false);
  });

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

  const winOpts = {
    width: winState.width,
    height: winState.height,
    x: winState.x,
    y: winState.y,
    minWidth: 880,
    minHeight: 600,
    title: "One Zenvarex",
    icon: getIconPath(),
    backgroundColor: "#eef3f8",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload-shell.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  };

  if (process.platform === "win32") {
    winOpts.titleBarStyle = "hidden";
    winOpts.titleBarOverlay = {
      color: "#ffffff",
      symbolColor: "#334155",
      height: TITLEBAR_HEIGHT
    };
  } else if (process.platform === "darwin") {
    winOpts.titleBarStyle = "hiddenInset";
    winOpts.trafficLightPosition = { x: 12, y: 10 };
  }

  mainWindow = new BrowserWindow(winOpts);
  mainWindow.setMenuBarVisibility(false);

  // Load 36px Seamless Zen UI Title Bar inside mainWindow
  mainWindow.loadFile(path.join(__dirname, "titlebar.html"));

  // Create dedicated WebContentsView for the live LMS workspace
  lmsView = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, "preload-lms.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });
  mainWindow.contentView.addChildView(lmsView);

  const ua = getUserAgent(lmsView.webContents.getUserAgent());
  lmsView.webContents.setUserAgent(ua);

  // Keyboard shortcuts on both chrome and LMS webview
  mainWindow.webContents.on("before-input-event", handleKeyboardShortcut);
  lmsView.webContents.on("before-input-event", handleKeyboardShortcut);

  // Keep LMS view locked to exact content bounds on every window transition
  mainWindow.on("resize", syncLmsViewBounds);
  mainWindow.on("maximize", () => { syncLmsViewBounds(); saveWindowState(mainWindow); });
  mainWindow.on("unmaximize", () => { syncLmsViewBounds(); saveWindowState(mainWindow); });
  mainWindow.on("enter-full-screen", () => { syncLmsViewBounds(); broadcastShellState(); });
  mainWindow.on("leave-full-screen", () => { syncLmsViewBounds(); broadcastShellState(); });
  mainWindow.on("restore", syncLmsViewBounds);

  let saveTimer = null;
  const scheduleBoundsSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(mainWindow), 300);
  };
  mainWindow.on("move", scheduleBoundsSave);
  mainWindow.on("resize", scheduleBoundsSave);

  mainWindow.once("ready-to-show", () => {
    if (cfg.launchMode === "fullscreen") {
      mainWindow.setFullScreen(true);
    } else if (cfg.launchMode === "maximized" || winState.isMaximized) {
      mainWindow.maximize();
    }
    syncLmsViewBounds();
    lmsView.webContents.setZoomFactor(cfg.zoomFactor || 1.0);
    mainWindow.show();
    lmsView.webContents.focus();
  });

  // External link routing (Zoom, Meet, PayMongo, WhatsApp -> OS browser; WordPress.com/SSO stays in-app)
  lmsView.webContents.setWindowOpenHandler(({ url }) => {
    const curCfg = loadConfig();
    if (shouldOpenExternally(url, curCfg.siteUrl)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    const isAuthPopup = isAllowedAuthUrl(url);
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: isAuthPopup ? 540 : 1140,
        height: isAuthPopup ? 720 : 780,
        parent: isAuthPopup ? mainWindow : undefined,
        title: isAuthPopup ? "Sign In — One Zenvarex" : "One Zenvarex",
        icon: getIconPath(),
        autoHideMenuBar: true,
        webPreferences: {
          partition: PARTITION,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      }
    };
  });

  lmsView.webContents.on("will-navigate", (ev, url) => {
    if (url.startsWith("file://")) return;
    const curCfg = loadConfig();
    if (shouldOpenExternally(url, curCfg.siteUrl)) {
      ev.preventDefault();
      shell.openExternal(url);
    }
  });

  lmsView.webContents.on("page-title-updated", (_ev, title) => {
    shellState.section = cleanPageTitle(title, lmsView.webContents.getURL());
    broadcastShellState();
  });

  lmsView.webContents.on("did-navigate", (_ev, url) => {
    shellState.section = cleanPageTitle(lmsView.webContents.getTitle(), url);
    syncNavFlags();
  });

  lmsView.webContents.on("did-navigate-in-page", (_ev, url) => {
    shellState.section = cleanPageTitle(lmsView.webContents.getTitle(), url);
    syncNavFlags();
  });

  lmsView.webContents.on("did-fail-load", (_ev, errorCode, errorDesc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    const offlineFile = path.join(__dirname, "offline.html");
    lmsView.webContents.loadFile(offlineFile, {
      query: {
        code: String(errorCode),
        desc: String(errorDesc || "Connection failed"),
        url: String(validatedURL || getDefaultLaunchUrl())
      }
    });
  });

  mainWindow.on("close", (ev) => {
    saveWindowState(mainWindow);
    const curCfg = loadConfig();
    if (!isQuitting && curCfg.minimizeToTray && tray) {
      ev.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    lmsView = null;
    mainWindow = null;
  });

  lmsView.webContents.loadURL(getDefaultLaunchUrl());
}

function openSettingsModal() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 490,
    height: 465,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: mainWindow || undefined,
    modal: !!mainWindow,
    title: "Workspace Settings — One Zenvarex",
    icon: getIconPath(),
    backgroundColor: "#f8fafc",
    webPreferences: {
      preload: path.join(__dirname, "preload-shell.js"),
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
      { label: "Home (Action Inbox)", click: () => navigateToTab("home") },
      { label: "Registrations", click: () => navigateToTab("registrations") },
      { label: "Attendance", click: () => navigateToTab("attendance") },
      { label: "Courses", click: () => navigateToTab("courses") },
      { label: "Facilitator Master Schedule", click: () => navigateToTab("master-schedule") },
      { type: "separator" },
      { label: "Toggle Fullscreen (F11)", click: () => { showAndFocusMain(); toggleFullscreenMode(); } },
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
  // Keep macOS menu bar & standard edit shortcuts; Windows menu bar stays hidden
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null);
    return;
  }
  const template = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { label: "Workspace Settings…", accelerator: "Cmd+,", click: () => openSettingsModal() },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { label: "Quit One Zenvarex", accelerator: "Cmd+Q", click: () => { isQuitting = true; app.quit(); } }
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
        { label: "Toggle Fullscreen", accelerator: "Ctrl+Cmd+F", click: () => toggleFullscreenMode() },
        { label: "Reload", accelerator: "Cmd+R", click: () => lmsView && lmsView.webContents.reload() }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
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
      headers: { "User-Agent": getUserAgent("Mozilla/5.0 Chrome/130.0.0.0") }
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
      n.on("click", () => navigateToTab("registrations"));
      n.show();
    }
    if (latestId > lastNotifId) lastNotifId = latestId;
  } catch (_) {}
}

function restartNotificationPoller() {
  if (pollTimer) clearInterval(pollTimer);
  const cfg = loadConfig();
  if (!cfg.desktopNotifications) return;
  pollTimer = setInterval(pollLmsNotifications, cfg.pollIntervalSec * 1000);
}

// IPC Handlers
ipcMain.on("zx:lms-theme", (_ev, theme) => applyTitleBarTheme(theme));
ipcMain.handle("zx:get-config", () => loadConfig());
ipcMain.handle("zx:get-shell-state", () => shellState);
ipcMain.handle("zx:save-config", (_ev, patch) => {
  const prev = loadConfig();
  const next = saveConfig(patch);
  restartNotificationPoller();
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (prev.launchMode !== next.launchMode) {
      if (next.launchMode === "fullscreen") mainWindow.setFullScreen(true);
      else if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
    }
    if (lmsView && lmsView.webContents && !lmsView.webContents.isDestroyed()) {
      if (prev.siteUrl !== next.siteUrl || prev.startPage !== next.startPage) {
        lastNotifId = 0;
        lmsView.webContents.loadURL(getDefaultLaunchUrl());
      }
    }
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.close();
  }
  return next;
});
ipcMain.handle("zx:nav-back", () => {
  if (lmsView && lmsView.webContents && lmsView.webContents.canGoBack()) lmsView.webContents.goBack();
});
ipcMain.handle("zx:nav-forward", () => {
  if (lmsView && lmsView.webContents && lmsView.webContents.canGoForward()) lmsView.webContents.goForward();
});
ipcMain.handle("zx:reload-app", (_ev, hard) => {
  if (lmsView && lmsView.webContents && !lmsView.webContents.isDestroyed()) {
    if (hard) lmsView.webContents.reloadIgnoringCache();
    else lmsView.webContents.reload();
  }
});
ipcMain.handle("zx:navigate-tab", (_ev, tab) => navigateToTab(String(tab || "home")));
ipcMain.handle("zx:toggle-fullscreen", () => toggleFullscreenMode());
ipcMain.handle("zx:open-settings", () => openSettingsModal());
ipcMain.handle("zx:open-external", (_ev, url) => {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) shell.openExternal(url);
});

app.on("second-instance", () => showAndFocusMain());

app.whenReady().then(() => {
  buildAppMenu();
  createTray();
  createMainWindow();
  setTimeout(pollLmsNotifications, 12000);
  restartNotificationPoller();

  app.on("activate", () => showAndFocusMain());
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
