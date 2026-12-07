const { app, BrowserWindow, WebContentsView, Menu, shell, ipcMain, session } = require("electron");
const path = require("path");
const fs = require("fs");

const PRIMARY_HOST = "zenvarex.com";
const TOPBAR_HEIGHT = 44;
const SIDEBAR_EXPANDED = 226;
const SIDEBAR_COLLAPSED = 64;

const ROUTES = {
  registrations: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-registrations",
  attendance: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-attendance",
  materials: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-materials",
  exams: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-exams",
  coaching: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-coaching",
  certificates: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-certificates",
  sms: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-sms",
  settings: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-course-manager",
  backup: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-backup",
  app: "https://zenvarex.com/?zx_cm_app=1",
  plugins: "https://zenvarex.com/wp-admin/plugins.php",
  verify: "https://zenvarex.com/verify/"
};

const ROUTE_TITLES = {
  registrations: "Registrations Dashboard",
  attendance: "Attendance Tracker",
  materials: "Training Materials Manager",
  exams: "Exams & Tier 2 Projects",
  coaching: "Coaching Scheduler",
  certificates: "Certificates & Digital Badges",
  sms: "SMS & Quick-Text (Semaphore)",
  settings: "Course Settings",
  backup: "Backup, Restore & Data Vault",
  app: "One Zenvarex Card View",
  plugins: "WordPress Plugins"
};

const CLEAN_DESKTOP_CSS = `
  :root {
    --masterbar-height: 0px !important;
    --wp-admin--admin-bar--height: 0px !important;
    --sidebar-width: 0px !important;
  }
  html, html.wp-toolbar, html.wp-toolbar body.wp-admin {
    padding-top: 0 !important;
    margin-top: 0 !important;
  }
  html, body, #wpwrap, #wpcontent, #wpbody, #wpbody-content {
    box-sizing: border-box !important;
    max-width: 100% !important;
  }
  html body.wp-admin, html body.wp-admin.wp-core-ui {
    background: #eef3f8 !important;
    overflow-x: hidden !important;
  }
  html body.wp-admin #wpadminbar,
  html.wp-toolbar body.wp-admin #wpadminbar,
  html body.wp-admin #wpwrap #adminmenumain,
  html body.wp-admin #wpwrap #adminmenuback,
  html body.wp-admin #wpwrap #adminmenuwrap,
  html body.wp-admin #wpwrap #adminmenu,
  html body.wp-admin #wpwrap #wpfooter,
  html body.wp-admin.is-nav-unification #wpwrap #adminmenumain,
  html body.wp-admin.is-nav-unification #wpwrap #adminmenuwrap,
  html body.wp-admin.is-nav-unification #wpadminbar,
  html body.wp-admin .update-nag,
  html body.wp-admin .notice-warning.is-dismissible,
  html body.wp-admin #screen-meta-links,
  html body.wp-admin #screen-meta {
    display: none !important;
    visibility: hidden !important;
    width: 0 !important;
    height: 0 !important;
    min-width: 0 !important;
    max-width: 0 !important;
    overflow: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
  html body.wp-admin #wpwrap #wpcontent,
  html body.wp-admin.wp-core-ui #wpwrap #wpcontent,
  html body.wp-admin.is-nav-unification #wpwrap #wpcontent,
  html body.wp-admin.folded #wpwrap #wpcontent,
  html body.wp-admin #wpwrap #wpfooter {
    margin-left: 0 !important;
    padding-left: 0 !important;
    padding-top: 0 !important;
  }
  html body.wp-admin #wpwrap #wpbody {
    padding-top: 0 !important;
    margin-top: 0 !important;
  }
  html body.wp-admin #wpwrap #wpbody-content {
    width: 100% !important;
    padding: 12px 20px 32px !important;
    float: none !important;
  }
  .zx-cm-wrap, .zx-cm-admin-page, .zx-cm-settings-page {
    width: 100% !important;
    max-width: 1440px !important;
    margin: 4px auto 28px !important;
    box-sizing: border-box !important;
  }
  .zx-cm-kpi-grid > *, .zx-cm-belt-switcher > * { min-width: 0 !important; }
  .zx-cm-header-actions a[href*="page=zenvarex-"],
  .zx-cm-header-actions a[href*="zx_cm_app=1"],
  .zx-cm-header-actions .zx-cm-hdr-nav-drop {
    display: none !important;
  }
  ::-webkit-scrollbar { width: 9px; height: 9px; }
  ::-webkit-scrollbar-track { background: #eef3f8; }
  ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; border: 2px solid #eef3f8; }
  ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
`;

let mainWindow = null;
let activeTab = "registrations";
let baseUserAgent = "";

// Lazy on-click tab pool: views are ONLY created when the user opens a tab, then kept warm for instant return switching
const tabPool = new Map();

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
      if (typeof parsed.width === "number") appState.width = Math.max(960, parsed.width);
      if (typeof parsed.height === "number") appState.height = Math.max(640, parsed.height);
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
      width: Math.max(960, bounds.width),
      height: Math.max(640, bounds.height),
      isMaximized,
      sidebarCollapsed: !!appState.sidebarCollapsed,
      cleanAppMode: !!appState.cleanAppMode
    };
    fs.writeFileSync(getStatePath(), JSON.stringify(payload, null, 2), "utf8");
  } catch (_) {}
}

function getEffectiveUserAgent() {
  return appState.cleanAppMode
    ? baseUserAgent + " OneZenvarexWindows/" + app.getVersion()
    : baseUserAgent;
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
    urlString.includes("page=zenvarex-attendance") ||
    urlString.includes("page=zenvarex-materials") ||
    urlString.includes("page=zenvarex-exams") ||
    urlString.includes("page=zenvarex-coaching") ||
    urlString.includes("page=zenvarex-certificates") ||
    urlString.includes("page=zenvarex-sms") ||
    urlString.includes("page=zenvarex-course-manager") ||
    urlString.includes("page=zenvarex-backup")
  );
}

function detectRouteKey(urlString) {
  if (!urlString) return "";
  if (urlString.includes("page=zenvarex-registrations")) return "registrations";
  if (urlString.includes("page=zenvarex-attendance")) return "attendance";
  if (urlString.includes("page=zenvarex-materials")) return "materials";
  if (urlString.includes("page=zenvarex-exams")) return "exams";
  if (urlString.includes("page=zenvarex-coaching")) return "coaching";
  if (urlString.includes("page=zenvarex-certificates")) return "certificates";
  if (urlString.includes("page=zenvarex-sms")) return "sms";
  if (urlString.includes("page=zenvarex-course-manager")) return "settings";
  if (urlString.includes("page=zenvarex-backup")) return "backup";
  if (urlString.includes("zx_cm_app=1")) return "app";
  if (urlString.includes("plugins.php") || urlString.includes("plugin-install.php")) return "plugins";
  return "";
}

function isSimpleTabSwitchUrl(urlString, targetKey) {
  try {
    const u = new URL(urlString);
    if (targetKey === "app") return u.searchParams.get("zx_cm_app") === "1";
    const allowedPages = {
      registrations: "zenvarex-registrations",
      attendance: "zenvarex-attendance",
      materials: "zenvarex-materials",
      exams: "zenvarex-exams",
      coaching: "zenvarex-coaching",
      certificates: "zenvarex-certificates",
      sms: "zenvarex-sms",
      settings: "zenvarex-course-manager",
      backup: "zenvarex-backup"
    };
    if (!allowedPages[targetKey]) return false;
    const keys = Array.from(u.searchParams.keys());
    return keys.length === 1 && keys[0] === "page" && u.searchParams.get("page") === allowedPages[targetKey];
  } catch (_) {
    return false;
  }
}

function getContentRect() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { x: SIDEBAR_EXPANDED, y: TOPBAR_HEIGHT, width: 1000, height: 700 };
  }
  const [cw, ch] = mainWindow.getContentSize();
  const sideW = appState.sidebarCollapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED;
  return {
    x: sideW,
    y: TOPBAR_HEIGHT,
    width: Math.max(200, cw - sideW),
    height: Math.max(200, ch - TOPBAR_HEIGHT)
  };
}

function updateAllViewBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const rect = getContentRect();
  for (const [key, entry] of tabPool.entries()) {
    if (!entry || !entry.view) continue;
    entry.view.setBounds(rect);
    const shouldShow = (key === activeTab && entry.ready);
    entry.view.setVisible(shouldShow);
  }
}

function getActiveEntry() {
  return tabPool.get(activeTab) || null;
}

function pushShellState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const entry = getActiveEntry();
  const wc = entry && entry.view && !entry.view.webContents.isDestroyed() ? entry.view.webContents : null;
  const curUrl = wc ? (wc.getURL() || entry.lastUrl || "") : (ROUTES[activeTab] || "");

  let title = ROUTE_TITLES[activeTab] || (wc ? wc.getTitle() : "") || "One Zenvarex";
  if (curUrl.includes("wp-login.php")) title = "Sign In — One Zenvarex";
  else if (curUrl.startsWith("file://") && curUrl.includes("offline.html")) title = "Offline";

  const warmTabs = [];
  for (const [k, e] of tabPool.entries()) {
    if (e && e.ready) warmTabs.push(k);
  }

  mainWindow.webContents.send("zx-shell-state", {
    version: app.getVersion(),
    sidebarCollapsed: !!appState.sidebarCollapsed,
    cleanAppMode: !!appState.cleanAppMode,
    activeRoute: activeTab,
    warmTabs,
    title,
    isLoading: entry ? (!entry.ready || !!entry.loading) : true,
    canGoBack: wc ? (wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack()) : false,
    canGoForward: wc ? (wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward()) : false
  });
}

async function syncDesktopCssForEntry(entry) {
  if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  const curUrl = wc.getURL() || "";

  if (entry.cssKey) {
    try { await wc.removeInsertedCSS(entry.cssKey); } catch (_) {}
    entry.cssKey = null;
  }

  if (appState.cleanAppMode && isZenvarexAdminUrl(curUrl)) {
    try {
      entry.cssKey = await wc.insertCSS(CLEAN_DESKTOP_CSS, { cssOrigin: "user" });
    } catch (_) {}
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
      if (key === "2") { event.preventDefault(); handleRouteKey("attendance"); return; }
      if (key === "3") { event.preventDefault(); handleRouteKey("materials"); return; }
      if (key === "4") { event.preventDefault(); handleRouteKey("exams"); return; }
      if (key === "5") { event.preventDefault(); handleRouteKey("coaching"); return; }
      if (key === "6") { event.preventDefault(); handleRouteKey("certificates"); return; }
      if (key === "7") { event.preventDefault(); handleRouteKey("sms"); return; }
      if (key === "8") { event.preventDefault(); handleRouteKey("settings"); return; }
      if (key === "9") { event.preventDefault(); handleRouteKey("backup"); return; }
      if (key === "b") {
        event.preventDefault();
        appState.sidebarCollapsed = !appState.sidebarCollapsed;
        updateAllViewBounds();
        pushShellState();
        saveAppState();
        return;
      }
      if (key === "r") {
        event.preventDefault();
        reloadActiveTab(false);
        return;
      }
      if (key === "p") {
        event.preventDefault();
        const e = getActiveEntry();
        if (e && !e.view.webContents.isDestroyed()) e.view.webContents.print({ printBackground: true });
        return;
      }
      if (key === "=" || key === "+") {
        event.preventDefault();
        const e = getActiveEntry();
        if (e && !e.view.webContents.isDestroyed()) {
          e.view.webContents.setZoomFactor(Math.min(1.5, e.view.webContents.getZoomFactor() + 0.1));
        }
        return;
      }
      if (key === "-") {
        event.preventDefault();
        const e = getActiveEntry();
        if (e && !e.view.webContents.isDestroyed()) {
          e.view.webContents.setZoomFactor(Math.max(0.7, e.view.webContents.getZoomFactor() - 0.1));
        }
        return;
      }
      if (key === "0") {
        event.preventDefault();
        const e = getActiveEntry();
        if (e && !e.view.webContents.isDestroyed()) e.view.webContents.setZoomFactor(1.0);
        return;
      }
    }

    if (ctrl && shift && key === "r") {
      event.preventDefault();
      reloadActiveTab(true);
      return;
    }

    if (key === "f5") {
      event.preventDefault();
      reloadActiveTab(false);
      return;
    }

    const e = getActiveEntry();
    const activeWc = e && !e.view.webContents.isDestroyed() ? e.view.webContents : null;
    if (alt && key === "arrowleft" && activeWc && activeWc.canGoBack()) {
      event.preventDefault();
      activeWc.goBack();
      return;
    }
    if (alt && key === "arrowright" && activeWc && activeWc.canGoForward()) {
      event.preventDefault();
      activeWc.goForward();
    }
  });
}

function armRevealGuard(tabKey) {
  const entry = tabPool.get(tabKey);
  if (!entry) return;
  entry.ready = false;
  if (entry.revealTimer) clearTimeout(entry.revealTimer);
  entry.revealTimer = setTimeout(() => {
    if (!entry.ready) revealTabIfActive(tabKey);
  }, 5500);
  if (activeTab === tabKey) {
    updateAllViewBounds();
    pushShellState();
  }
}

function reloadActiveTab(hard) {
  const entry = getActiveEntry();
  if (!entry || entry.view.webContents.isDestroyed()) return;
  armRevealGuard(activeTab);
  if (hard) entry.view.webContents.reloadIgnoringCache();
  else entry.view.webContents.reload();
}

function revealTabIfActive(tabKey) {
  const entry = tabPool.get(tabKey);
  if (!entry) return;
  if (entry.revealTimer) {
    clearTimeout(entry.revealTimer);
    entry.revealTimer = null;
  }
  entry.ready = true;
  if (activeTab === tabKey) {
    updateAllViewBounds();
  }
  pushShellState();
}

function createTabView(tabKey) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  if (tabPool.has(tabKey)) return tabPool.get(tabKey);

  const iconPath = path.join(__dirname, "icon.ico");
  const targetUrl = ROUTES[tabKey] || ROUTES.registrations;

  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  view.setBackgroundColor("#eef3f8");
  view.setBounds(getContentRect());
  view.setVisible(false);
  mainWindow.contentView.addChildView(view);

  const entry = {
    key: tabKey,
    view,
    ready: false,
    hasLoadedOnce: false,
    loading: true,
    cssKey: null,
    lastUrl: targetUrl,
    revealTimer: null
  };
  tabPool.set(tabKey, entry);

  const wc = view.webContents;
  if (!baseUserAgent) baseUserAgent = wc.getUserAgent();
  wc.setUserAgent(getEffectiveUserAgent());
  attachShortcuts(wc);
  armRevealGuard(tabKey);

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
      { label: "Refresh Current Tab", click: () => reloadActiveTab(false) },
      { label: "Print / Save as PDF", click: () => wc.print({ printBackground: true }) }
    );
    Menu.buildFromTemplate(items).popup({ window: mainWindow });
  });

  wc.on("did-start-loading", () => {
    entry.loading = true;
    if (activeTab === tabKey) pushShellState();
  });

  wc.on("did-start-navigation", (_ev, url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace && appState.cleanAppMode && isZenvarexAdminUrl(url)) {
      armRevealGuard(tabKey);
    }
  });

  wc.on("dom-ready", async () => {
    entry.cssKey = null;
    await syncDesktopCssForEntry(entry);
    revealTabIfActive(tabKey);
  });

  wc.on("did-finish-load", async () => {
    entry.loading = false;
    const loadedUrl = wc.getURL() || "";
    if (loadedUrl.startsWith("http")) entry.hasLoadedOnce = true;
    await syncDesktopCssForEntry(entry);
    if (!entry.ready) revealTabIfActive(tabKey);
    else if (activeTab === tabKey) pushShellState();
  });

  wc.on("did-stop-loading", () => {
    entry.loading = false;
    if (activeTab === tabKey) pushShellState();
  });

  wc.on("did-navigate", (_ev, url) => {
    if (url && url.startsWith("http")) entry.lastUrl = url;
    if (activeTab === tabKey) pushShellState();
  });

  wc.on("did-navigate-in-page", () => {
    if (activeTab === tabKey) pushShellState();
  });

  wc.on("will-navigate", (event, url) => {
    if (url.startsWith("file://")) return;
    if (!isInAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
      return;
    }
    const destKey = detectRouteKey(url);
    if (destKey && destKey !== tabKey && isSimpleTabSwitchUrl(url, destKey)) {
      event.preventDefault();
      switchToTab(destKey);
      return;
    }
    entry.lastUrl = url;
  });

  wc.on("did-fail-load", (_event, errorCode, _desc, _url, isMainFrame) => {
    if (isMainFrame && errorCode !== -3 && !wc.isDestroyed()) {
      entry.loading = false;
      if (!entry.hasLoadedOnce) {
        wc.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
      }
      revealTabIfActive(tabKey);
    }
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (!url) return { action: "deny" };
    if (isInAppUrl(url) && (url.includes("zx_cert_print=") || url.includes("zx_print_cert=") || url.includes("zx_cm_hub") || url.includes("zx_cm_exam") || url.includes("zx_cm_coach") || url.includes("zx_cm_attend"))) {
      let popTitle = "One Zenvarex — Certificate Preview";
      if (url.includes("zx_cm_hub")) popTitle = "One Zenvarex — Cohort Resource Hub";
      else if (url.includes("zx_cm_exam_key")) popTitle = "One Zenvarex — Official Exam Answer Key";
      else if (url.includes("zx_cm_exam")) popTitle = "One Zenvarex — Tier 1 Exam & Project Portal";
      else if (url.includes("zx_cm_coach")) popTitle = "One Zenvarex — Coaching Booking Portal";
      else if (url.includes("zx_cm_attend")) popTitle = "One Zenvarex — Session Attendance Check-In";
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: popTitle,
          width: 1140,
          height: 820,
          backgroundColor: "#0c1b24",
          icon: iconPath,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
          }
        }
      };
    }
    if (isInAppUrl(url)) {
      const destKey = detectRouteKey(url);
      if (destKey && isSimpleTabSwitchUrl(url, destKey)) {
        switchToTab(destKey);
      } else {
        wc.loadURL(url).catch(() => {});
      }
      return { action: "deny" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  wc.loadURL(targetUrl).catch(() => {});
  return entry;
}

function switchToTab(tabKey) {
  if (!ROUTES[tabKey] || tabKey === "verify") return;
  activeTab = tabKey;

  if (!tabPool.has(tabKey)) {
    updateAllViewBounds();
    pushShellState();
    createTabView(tabKey);
    return;
  }

  updateAllViewBounds();
  pushShellState();
}

function handleRouteKey(key) {
  if (key === "verify") {
    shell.openExternal(ROUTES.verify);
    return;
  }
  if (ROUTES[key]) {
    switchToTab(key);
  }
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
    minWidth: 960,
    minHeight: 640,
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
  attachShortcuts(mainWindow.webContents);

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

  const refreshBounds = () => {
    updateAllViewBounds();
    setTimeout(updateAllViewBounds, 60);
  };
  mainWindow.on("resize", updateAllViewBounds);
  mainWindow.on("maximize", refreshBounds);
  mainWindow.on("unmaximize", refreshBounds);
  mainWindow.on("restore", refreshBounds);
  mainWindow.on("enter-full-screen", refreshBounds);
  mainWindow.on("leave-full-screen", refreshBounds);
  mainWindow.on("close", saveAppState);
  mainWindow.on("closed", () => {
    tabPool.clear();
    mainWindow = null;
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      updateAllViewBounds();
      setTimeout(updateAllViewBounds, 60);
    }
  });

  mainWindow.loadFile(path.join(__dirname, "shell.html")).then(() => {
    createTabView("registrations");
    pushShellState();
  });
}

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

ipcMain.on("zx-shell-ready", () => {
  updateAllViewBounds();
  pushShellState();
});

ipcMain.on("zx-open-route", (_ev, key) => handleRouteKey(key));

ipcMain.on("zx-nav-action", (_ev, act) => {
  const entry = getActiveEntry();
  if (!entry || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  if (act === "back" && wc.canGoBack()) wc.goBack();
  else if (act === "forward" && wc.canGoForward()) wc.goForward();
  else if (act === "reload") reloadActiveTab(false);
  else if (act === "hard-reload") reloadActiveTab(true);
  else if (act === "print") wc.print({ printBackground: true });
  else if (act === "open-external") {
    const cur = wc.getURL();
    if (cur && cur.startsWith("http")) shell.openExternal(cur);
  }
});

ipcMain.on("zx-zoom", (_ev, dir) => {
  const entry = getActiveEntry();
  if (!entry || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  if (dir === "in") wc.setZoomFactor(Math.min(1.5, wc.getZoomFactor() + 0.1));
  else if (dir === "out") wc.setZoomFactor(Math.max(0.7, wc.getZoomFactor() - 0.1));
  else wc.setZoomFactor(1.0);
});

ipcMain.on("zx-toggle-sidebar", () => {
  appState.sidebarCollapsed = !appState.sidebarCollapsed;
  updateAllViewBounds();
  pushShellState();
  saveAppState();
});

ipcMain.on("zx-toggle-wp-chrome", async () => {
  appState.cleanAppMode = !appState.cleanAppMode;
  const ua = getEffectiveUserAgent();
  for (const [k, entry] of tabPool.entries()) {
    if (!entry || entry.view.webContents.isDestroyed()) continue;
    entry.view.webContents.setUserAgent(ua);
    await syncDesktopCssForEntry(entry);
    if (k === activeTab && isZenvarexAdminUrl(entry.view.webContents.getURL() || "")) {
      entry.view.webContents.reload();
    }
  }
  pushShellState();
  saveAppState();
});

ipcMain.on("zx-retry-online", () => {
  const entry = getActiveEntry();
  if (!entry || entry.view.webContents.isDestroyed()) return;
  const target = (entry.lastUrl && entry.lastUrl.startsWith("http")) ? entry.lastUrl : (ROUTES[activeTab] || ROUTES.registrations);
  armRevealGuard(activeTab);
  entry.view.webContents.loadURL(target).catch(() => {});
});

ipcMain.on("zx-show-file", (_ev, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  }
});
