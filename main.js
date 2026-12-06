const { app, BrowserWindow, WebContentsView, Menu, shell, ipcMain, dialog, session } = require("electron");
const path = require("path");
const fs = require("fs");

const PRIMARY_HOST = "zenvarex.com";
const TOPBAR_HEIGHT = 44;
const SIDEBAR_EXPANDED = 226;
const SIDEBAR_COLLAPSED = 64;

const ROUTES = {
  registrations: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-registrations",
  materials: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-materials",
  certificates: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-certificates",
  settings: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-course-manager",
  app: "https://zenvarex.com/?zx_cm_app=1",
  plugins: "https://zenvarex.com/wp-admin/plugins.php",
  verify: "https://zenvarex.com/verify/"
};

const ROUTE_TITLES = {
  registrations: "Registrations Dashboard",
  materials: "Training Materials Manager",
  certificates: "Certificates & Digital Badges",
  settings: "Course Settings",
  app: "One Zenvarex Card View",
  plugins: "WordPress Plugins"
};

// Injected onto ZENVAREX plugin pages when Clean App Mode is active
const CLEAN_DESKTOP_CSS = `
  html.wp-toolbar { padding-top: 0 !important; }
  #wpadminbar, #adminmenumain, #adminmenuback, #adminmenuwrap, #wpfooter,
  .update-nag, .notice-warning.is-dismissible, #screen-meta-links {
    display: none !important;
  }
  #wpcontent, #wpfooter { margin-left: 0 !important; padding-left: 0 !important; }
  #wpbody { padding-top: 0 !important; }
  #wpbody-content { padding: 14px 24px 36px !important; float: none !important; }
  body.wp-admin { background: #eef3f8 !important; }
  .zx-cm-wrap, .zx-cm-admin-page, .zx-cm-settings-page {
    max-width: 1440px !important;
    margin: 6px auto 30px !important;
  }
  .zx-cm-header-actions a[href*="page=zenvarex-"],
  .zx-cm-header-actions a[href*="zx_cm_app=1"] {
    display: none !important;
  }
  ::-webkit-scrollbar { width: 9px; height: 9px; }
  ::-webkit-scrollbar-track { background: #eef3f8; }
  ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; border: 2px solid #eef3f8; }
  ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
`;

let mainWindow = null;
let contentView = null;
let lastTargetUrl = ROUTES.registrations;
let isLoading = false;
let insertedCssKey = null;

let appState = {
  width: 1380,
  height: 880,
  isMaximized: false,
  sidebarCollapsed: false,
  cleanAppMode: true
};

function getStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function loadAppState() {
  try {
    const raw = fs.readFileSync(getStatePath(), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      if (typeof parsed.width === "number") appState.width = Math.max(1024, parsed.width);
      if (typeof parsed.height === "number") appState.height = Math.max(660, parsed.height);
      if (typeof parsed.x === "number") appState.x = parsed.x;
      if (typeof parsed.y === "number") appState.y = parsed.y;
      if (typeof parsed.isMaximized === "boolean") appState.isMaximized = parsed.isMaximized;
      if (typeof parsed.sidebarCollapsed === "boolean") appState.sidebarCollapsed = parsed.sidebarCollapsed;
      if (typeof parsed.cleanAppMode === "boolean") appState.cleanAppMode = parsed.cleanAppMode;
    }
  } catch (_) {}
}

function saveAppState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const isMaximized = mainWindow.isMaximized();
    const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    const payload = {
      x: bounds.x,
      y: bounds.y,
      width: Math.max(1024, bounds.width),
      height: Math.max(660, bounds.height),
      isMaximized,
      sidebarCollapsed: !!appState.sidebarCollapsed,
      cleanAppMode: !!appState.cleanAppMode
    };
    fs.writeFileSync(getStatePath(), JSON.stringify(payload, null, 2), "utf8");
  } catch (_) {}
}

function isInAppUrl(urlString) {
  try {
    const u = new URL(urlString);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    return (
      h === PRIMARY_HOST ||
      h.endsWith("." + PRIMARY_HOST) ||
      h === "wordpress.com" ||
      h.endsWith(".wordpress.com") ||
      h === "public-api.wordpress.com"
    );
  } catch (_) {
    return false;
  }
}

function isZenvarexAdminUrl(urlString) {
  if (!urlString) return false;
  return (
    urlString.includes("page=zenvarex-registrations") ||
    urlString.includes("page=zenvarex-materials") ||
    urlString.includes("page=zenvarex-certificates") ||
    urlString.includes("page=zenvarex-course-manager")
  );
}

function detectRouteKey(urlString) {
  if (!urlString) return "registrations";
  if (urlString.includes("page=zenvarex-registrations")) return "registrations";
  if (urlString.includes("page=zenvarex-materials")) return "materials";
  if (urlString.includes("page=zenvarex-certificates")) return "certificates";
  if (urlString.includes("page=zenvarex-course-manager")) return "settings";
  if (urlString.includes("zx_cm_app=1")) return "app";
  if (urlString.includes("plugins.php") || urlString.includes("plugin-install.php")) return "plugins";
  return "";
}

function updateContentBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || !contentView) return;
  const [cw, ch] = mainWindow.getContentSize();
  const sideW = appState.sidebarCollapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED;
  contentView.setBounds({
    x: sideW,
    y: TOPBAR_HEIGHT,
    width: Math.max(200, cw - sideW),
    height: Math.max(200, ch - TOPBAR_HEIGHT)
  });
}

function pushShellState() {
  if (!mainWindow || mainWindow.isDestroyed() || !contentView) return;
  const wc = contentView.webContents;
  const curUrl = wc.getURL() || lastTargetUrl;
  const activeRoute = detectRouteKey(curUrl);
  let title = ROUTE_TITLES[activeRoute] || wc.getTitle() || "One Zenvarex";
  if (curUrl.includes("wp-login.php")) title = "Sign In — One Zenvarex";
  if (curUrl.startsWith("file://") && curUrl.includes("offline.html")) title = "Offline";

  mainWindow.webContents.send("zx-shell-state", {
    version: app.getVersion(),
    sidebarCollapsed: !!appState.sidebarCollapsed,
    cleanAppMode: !!appState.cleanAppMode,
    activeRoute,
    title,
    isLoading,
    canGoBack: wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack(),
    canGoForward: wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward()
  });
}

async function syncDesktopCss() {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const wc = contentView.webContents;
  const curUrl = wc.getURL() || "";

  if (insertedCssKey) {
    try {
      await wc.removeInsertedCSS(insertedCssKey);
    } catch (_) {}
    insertedCssKey = null;
  }

  if (appState.cleanAppMode && isZenvarexAdminUrl(curUrl)) {
    try {
      insertedCssKey = await wc.insertCSS(CLEAN_DESKTOP_CSS);
    } catch (_) {}
  }
}

function navigateTo(url) {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  lastTargetUrl = url;
  contentView.webContents.loadURL(url).catch(() => {});
}

function handleRouteKey(key) {
  if (key === "verify") {
    shell.openExternal(ROUTES.verify);
    return;
  }
  if (ROUTES[key]) {
    navigateTo(ROUTES[key]);
  }
}

function getUniqueDownloadPath(dir, filename) {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  let candidate = path.join(dir, filename);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base} (${n})${ext}`);
    n++;
  }
  return candidate;
}

function attachShortcuts(wc) {
  wc.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const ctrl = input.control || input.meta;
    const shift = input.shift;
    const alt = input.alt;
    const key = (input.key || "").toLowerCase();

    if (ctrl && !alt && !shift) {
      if (key === "1") { event.preventDefault(); handleRouteKey("registrations"); return; }
      if (key === "2") { event.preventDefault(); handleRouteKey("materials"); return; }
      if (key === "3") { event.preventDefault(); handleRouteKey("certificates"); return; }
      if (key === "4") { event.preventDefault(); handleRouteKey("settings"); return; }
      if (key === "5") { event.preventDefault(); handleRouteKey("app"); return; }
      if (key === "6") { event.preventDefault(); handleRouteKey("verify"); return; }
      if (key === "b") {
        event.preventDefault();
        appState.sidebarCollapsed = !appState.sidebarCollapsed;
        updateContentBounds();
        pushShellState();
        saveAppState();
        return;
      }
      if (key === "r") {
        event.preventDefault();
        if (contentView) contentView.webContents.reload();
        return;
      }
      if (key === "p") {
        event.preventDefault();
        if (contentView) contentView.webContents.print({ printBackground: true });
        return;
      }
      if (key === "=" || key === "+") {
        event.preventDefault();
        if (contentView) contentView.webContents.setZoomFactor(Math.min(1.5, contentView.webContents.getZoomFactor() + 0.1));
        return;
      }
      if (key === "-") {
        event.preventDefault();
        if (contentView) contentView.webContents.setZoomFactor(Math.max(0.7, contentView.webContents.getZoomFactor() - 0.1));
        return;
      }
      if (key === "0") {
        event.preventDefault();
        if (contentView) contentView.webContents.setZoomFactor(1.0);
        return;
      }
    }

    if (ctrl && shift && key === "r") {
      event.preventDefault();
      if (contentView) contentView.webContents.reloadIgnoringCache();
      return;
    }

    if (key === "f5") {
      event.preventDefault();
      if (contentView) contentView.webContents.reload();
      return;
    }

    if (alt && key === "arrowleft" && contentView && contentView.webContents.canGoBack()) {
      event.preventDefault();
      contentView.webContents.goBack();
      return;
    }

    if (alt && key === "arrowright" && contentView && contentView.webContents.canGoForward()) {
      event.preventDefault();
      contentView.webContents.goForward();
    }
  });
}

function createWindow() {
  loadAppState();
  const iconPath = path.join(__dirname, "icon.ico");

  mainWindow = new BrowserWindow({
    title: "One Zenvarex",
    width: appState.width,
    height: appState.height,
    x: typeof appState.x === "number" ? appState.x : undefined,
    y: typeof appState.y === "number" ? appState.y : undefined,
    minWidth: 1024,
    minHeight: 660,
    backgroundColor: "#0c1b24",
    icon: iconPath,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#11284b",
      symbolColor: "#e2e8f0",
      height: TOPBAR_HEIGHT
    },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (appState.isMaximized) {
    mainWindow.maximize();
  }

  Menu.setApplicationMenu(null);

  contentView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  mainWindow.contentView.addChildView(contentView);

  const wc = contentView.webContents;
  wc.setUserAgent(wc.getUserAgent() + " OneZenvarexWindows/" + app.getVersion());

  attachShortcuts(mainWindow.webContents);
  attachShortcuts(wc);

  // Native Windows Right-Click Context Menu
  wc.on("context-menu", (_event, params) => {
    const items = [];
    if (params.isEditable) {
      items.push({ role: "undo" }, { role: "redo" }, { type: "separator" });
      items.push({ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" });
    } else if (params.selectionText) {
      items.push({ role: "copy" });
    }
    if (params.linkURL) {
      if (items.length) items.push({ type: "separator" });
      items.push({
        label: "Open Link in Default Browser",
        click: () => shell.openExternal(params.linkURL)
      });
    }
    if (items.length) items.push({ type: "separator" });
    items.push(
      { label: "Reload", click: () => wc.reload() },
      { label: "Print / Save as PDF", click: () => wc.print({ printBackground: true }) }
    );
    Menu.buildFromTemplate(items).popup({ window: mainWindow });
  });

  // Loading & Navigation state syncing
  wc.on("did-start-loading", () => {
    isLoading = true;
    pushShellState();
  });

  wc.on("did-stop-loading", () => {
    isLoading = false;
    pushShellState();
  });

  wc.on("did-finish-load", () => {
    insertedCssKey = null;
    syncDesktopCss();
    pushShellState();
  });

  wc.on("did-navigate", (_ev, url) => {
    if (url && url.startsWith("http")) lastTargetUrl = url;
    pushShellState();
  });

  wc.on("did-navigate-in-page", () => {
    pushShellState();
  });

  wc.on("page-title-updated", () => {
    pushShellState();
  });

  wc.on("will-navigate", (event, url) => {
    if (url.startsWith("file://")) return;
    if (!isInAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    } else {
      lastTargetUrl = url;
    }
  });

  wc.on("did-fail-load", (_event, errorCode, _desc, _url, isMainFrame) => {
    if (isMainFrame && errorCode !== -3 && !wc.isDestroyed()) {
      isLoading = false;
      wc.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
      pushShellState();
    }
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (!url) return { action: "deny" };
    if (isInAppUrl(url) && (url.includes("zx_print_cert=") || url.includes("zx_cm_hub"))) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: "One Zenvarex — Print Preview",
          width: 1160,
          height: 840,
          backgroundColor: "#ffffff",
          icon: iconPath,
          autoHideMenuBar: false,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
          }
        }
      };
    }
    if (isInAppUrl(url)) {
      navigateTo(url);
      return { action: "deny" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Smart Windows Downloads with auto-deduplication & topbar notification pill
  session.defaultSession.on("will-download", (_event, item) => {
    const downloadsDir = app.getPath("downloads");
    const filename = item.getFilename();
    if (downloadsDir && filename) {
      const savePath = getUniqueDownloadPath(downloadsDir, filename);
      item.setSavePath(savePath);
      item.once("done", (_e, state) => {
        if (state === "completed" && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("zx-download-done", {
            filename: path.basename(savePath),
            savePath
          });
        }
      });
    }
  });

  // Keep WebContentsView bounds locked to client area across all resize/maximize events
  const refreshBounds = () => {
    updateContentBounds();
    setTimeout(updateContentBounds, 60);
  };
  mainWindow.on("resize", updateContentBounds);
  mainWindow.on("maximize", refreshBounds);
  mainWindow.on("unmaximize", refreshBounds);
  mainWindow.on("restore", refreshBounds);
  mainWindow.on("enter-full-screen", refreshBounds);
  mainWindow.on("leave-full-screen", refreshBounds);
  mainWindow.on("close", saveAppState);
  mainWindow.on("closed", () => {
    contentView = null;
    mainWindow = null;
  });

  mainWindow.once("ready-to-show", () => {
    updateContentBounds();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      setTimeout(updateContentBounds, 50);
    }
  });

  mainWindow.loadFile(path.join(__dirname, "shell.html")).then(() => {
    updateContentBounds();
    wc.loadURL(ROUTES.registrations).catch(() => {});
  });
}

// Single-instance lock
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId("com.zenvarex.onezenvarex");
    createWindow();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

// IPC Handlers
ipcMain.on("zx-shell-ready", () => {
  updateContentBounds();
  pushShellState();
});

ipcMain.on("zx-open-route", (_ev, key) => handleRouteKey(key));

ipcMain.on("zx-nav-action", (_ev, act) => {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const wc = contentView.webContents;
  if (act === "back" && wc.canGoBack()) wc.goBack();
  else if (act === "forward" && wc.canGoForward()) wc.goForward();
  else if (act === "reload") wc.reload();
  else if (act === "hard-reload") wc.reloadIgnoringCache();
  else if (act === "print") wc.print({ printBackground: true });
  else if (act === "open-external") {
    const cur = wc.getURL();
    if (cur && cur.startsWith("http")) shell.openExternal(cur);
  }
});

ipcMain.on("zx-zoom", (_ev, dir) => {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const wc = contentView.webContents;
  if (dir === "in") wc.setZoomFactor(Math.min(1.5, wc.getZoomFactor() + 0.1));
  else if (dir === "out") wc.setZoomFactor(Math.max(0.7, wc.getZoomFactor() - 0.1));
  else wc.setZoomFactor(1.0);
});

ipcMain.on("zx-toggle-sidebar", () => {
  appState.sidebarCollapsed = !appState.sidebarCollapsed;
  updateContentBounds();
  pushShellState();
  saveAppState();
});

ipcMain.on("zx-toggle-wp-chrome", () => {
  appState.cleanAppMode = !appState.cleanAppMode;
  syncDesktopCss();
  pushShellState();
  saveAppState();
});

ipcMain.on("zx-retry-online", () => {
  navigateTo(lastTargetUrl || ROUTES.registrations);
});

ipcMain.on("zx-show-file", (_ev, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  }
});
