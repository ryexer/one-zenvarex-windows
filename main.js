"use strict";

const {
  app,
  BrowserWindow,
  WebContentsView,
  Menu,
  Tray,
  Notification,
  nativeImage,
  nativeTheme,
  shell,
  ipcMain,
  session,
  net
} = require("electron");
const path = require("path");
const fs = require("fs");

const PRIMARY_HOST = "zenvarex.com";
const TOPBAR_HEIGHT = 44;
const SIDEBAR_EXPANDED = 226;
const SIDEBAR_COLLAPSED = 64;
const MAX_WARM_TABS = 6;

const ROUTES = {
  home: "https://zenvarex.com/wp-admin/admin.php?page=one-zenvarex-lms",
  registrations: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-registrations",
  attendance: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-attendance",
  materials: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-materials",
  exams: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-exams",
  chat: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-chat",
  coaching: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-coaching",
  certificates: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-certificates",
  courses: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-courses",
  analytics: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-analytics",
  surveys: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-surveys",
  corporate: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-corporate",
  vouchers: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-vouchers",
  sms: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-sms",
  newsletter: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-newsletter",
  "master-schedule": "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-facilitators&tab=schedule",
  facilitators: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-facilitators",
  "vera-studio": "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-chat&zx_tab=ai_kb",
  automations: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-automations",
  "theme-studio": "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-theme-studio",
  backup: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-backup",
  security: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-security",
  app: "https://zenvarex.com/?zx_cm_app=1#home",
  plugins: "https://zenvarex.com/wp-admin/plugins.php",
  verify: "https://zenvarex.com/verify/"
};

const ROUTE_TITLES = {
  home: "Home — Action Inbox",
  registrations: "Registrations & Proofs",
  attendance: "Attendance & Schedules",
  materials: "Training Materials",
  exams: "Assessments & Capstones",
  chat: "Learner Live Chat",
  coaching: "1-on-1 Coaching",
  certificates: "Certificates & Badges",
  courses: "Courses & Batches",
  analytics: "Analytics & Intelligence Hub",
  surveys: "Surveys & CSAT",
  corporate: "Corporate Portals",
  vouchers: "Promos & Vouchers",
  sms: "SMS Blast (Semaphore)",
  newsletter: "Newsletter & Campaigns",
  "master-schedule": "Facilitator Master Schedule",
  facilitators: "Facilitators & Team",
  "vera-studio": "AI Knowledge (Vera Studio)",
  automations: "Automations & Lifecycle",
  "theme-studio": "Zen UI Theme Studio",
  backup: "Smart Backup & Vault",
  security: "One Security & MFA",
  app: "One Zenvarex App",
  plugins: "WordPress Plugins"
};

const PAGE_TO_ROUTE = {
  "one-zenvarex-lms": "home",
  "zenvarex-course-manager": "home",
  "zenvarex-registrations": "registrations",
  "zenvarex-attendance": "attendance",
  "zenvarex-materials": "materials",
  "zenvarex-exams": "exams",
  "zenvarex-chat": "chat",
  "zenvarex-coaching": "coaching",
  "zenvarex-certificates": "certificates",
  "zenvarex-courses": "courses",
  "zenvarex-analytics": "analytics",
  "zenvarex-surveys": "surveys",
  "zenvarex-corporate": "corporate",
  "zenvarex-vouchers": "vouchers",
  "zenvarex-sms": "sms",
  "zenvarex-newsletter": "newsletter",
  "zenvarex-facilitators": "facilitators",
  "zenvarex-vera-studio": "vera-studio",
  "zenvarex-automations": "automations",
  "zenvarex-theme-studio": "theme-studio",
  "zenvarex-backup": "backup",
  "zenvarex-security": "security"
};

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

// Dark-Mode-Safe Clean Desktop Mode CSS (strips WP Admin chrome without clobbering Zen UI dark surfaces)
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
  html:not([data-zx-theme="dark"]) body.wp-admin,
  html:not([data-zx-theme="dark"]) body.wp-admin.wp-core-ui {
    background: var(--zx-surface-canvas, #f4f7fa) !important;
    overflow-x: hidden !important;
  }
  html[data-zx-theme="dark"] body.wp-admin,
  html[data-zx-theme="dark"] body.wp-admin.wp-core-ui {
    background: #0c1b24 !important;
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
    padding: 14px 18px 40px 18px !important;
    float: none !important;
    box-sizing: border-box !important;
  }
  .wrap.zx-cm-wrap, .zx-cm-wrap, .zx-cm-admin-page, .zx-cm-settings-page, .zx-home-wrap, .zx-sban-admin-wrap {
    width: 100% !important;
    max-width: min(1600px, 100%) !important;
    margin: 4px auto 28px auto !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
    box-sizing: border-box !important;
  }
  .zx-cm-kpi-grid > *, .zx-cm-belt-switcher > * { min-width: 0 !important; }
  .zx-cm-header-actions a[href*="page=one-zenvarex-lms"],
  .zx-cm-header-actions a[href*="page=zenvarex-"],
  .zx-cm-header-actions a[href*="zx_cm_app=1"],
  .zx-cm-header-actions .zx-cm-hdr-nav-drop {
    display: none !important;
  }
  ::-webkit-scrollbar { width: 9px; height: 9px; }
  html:not([data-zx-theme="dark"]) ::-webkit-scrollbar-track { background: #f4f7fa; }
  html:not([data-zx-theme="dark"]) ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; border: 2px solid #f4f7fa; }
  html:not([data-zx-theme="dark"]) ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
  html[data-zx-theme="dark"] ::-webkit-scrollbar-track { background: #0c1b24; }
  html[data-zx-theme="dark"] ::-webkit-scrollbar-thumb { background: #264054; border-radius: 999px; border: 2px solid #0c1b24; }
  html[data-zx-theme="dark"] ::-webkit-scrollbar-thumb:hover { background: #385c77; }
`;

let mainWindow = null;
let tray = null;
let isQuitting = false;
let activeTab = "home";
let baseUserAgent = "";
let pollTimer = null;
let lastPollAt = 0;
let hasAuthenticatedSession = false;
let hasPrewarmedCore = false;
let prewarmTimers = [];
let lastNotifId = 0;

// Lazy LRU-capped tab pool (max MAX_WARM_TABS views kept warm in RAM)
const tabPool = new Map();

let liveBadges = {
  home: 0,
  registrations: 0,
  chat: 0,
  exams: 0,
  coaching: 0
};

let appState = {
  width: 1380,
  height: 880,
  isMaximized: true,
  sidebarCollapsed: false,
  cleanAppMode: true,
  startupRoute: "home",          // "home" (Executive Home) | "app" (One Zenvarex App Card View)
  desktopNotifications: true,
  minimizeToTray: false,
  theme: "light",
  zoomFactor: 1.0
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
      if (parsed.startupRoute === "home" || parsed.startupRoute === "app") appState.startupRoute = parsed.startupRoute;
      if (typeof parsed.desktopNotifications === "boolean") appState.desktopNotifications = parsed.desktopNotifications;
      if (typeof parsed.minimizeToTray === "boolean") appState.minimizeToTray = parsed.minimizeToTray;
      if (parsed.theme === "dark" || parsed.theme === "light") appState.theme = parsed.theme;
      if (typeof parsed.zoomFactor === "number" && isFinite(parsed.zoomFactor)) appState.zoomFactor = Math.max(0.7, Math.min(1.5, Math.round(parsed.zoomFactor * 100) / 100));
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
      cleanAppMode: !!appState.cleanAppMode,
      startupRoute: appState.startupRoute === "app" ? "app" : "home",
      desktopNotifications: appState.desktopNotifications !== false,
      minimizeToTray: !!appState.minimizeToTray,
      theme: appState.theme === "dark" ? "dark" : "light",
      zoomFactor: appState.zoomFactor || 1.0
    };
    fs.writeFileSync(getStatePath(), JSON.stringify(payload, null, 2), "utf8");
  } catch (_) {}
}

function getEffectiveUserAgent() {
  const cleaned = String(baseUserAgent || "").replace(/Electron\/[^\s]+\s*/g, "").trim();
  return appState.cleanAppMode
    ? `${cleaned} OneZenvarexWindows/${app.getVersion()}`.trim()
    : cleaned;
}

function isAllowedAuthUrl(urlString) {
  try {
    const u = new URL(urlString);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    for (const domain of ALLOWED_SSO_DOMAINS) {
      if (h === domain || h.endsWith("." + domain)) return true;
    }
    if (h === "github.com" && /^\/(login|session|sessions)(\/|$)/i.test(u.pathname)) {
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

function isPrimarySiteUrl(urlString) {
  try {
    const u = new URL(urlString);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    return h === PRIMARY_HOST || h.endsWith("." + PRIMARY_HOST);
  } catch (_) {
    return false;
  }
}

function isInAppUrl(urlString) {
  return isPrimarySiteUrl(urlString) || isAllowedAuthUrl(urlString);
}

function isZenvarexAdminUrl(urlString) {
  if (!urlString) return false;
  try {
    const u = new URL(urlString);
    const page = u.searchParams.get("page") || "";
    return Object.prototype.hasOwnProperty.call(PAGE_TO_ROUTE, page);
  } catch (_) {
    return false;
  }
}

function detectRouteKey(urlString) {
  if (!urlString) return "";
  try {
    const u = new URL(urlString);
    if (!isPrimarySiteUrl(urlString)) return "";
    const page = u.searchParams.get("page") || "";
    if (page === "zenvarex-facilitators" && u.searchParams.get("tab") === "schedule") {
      return "master-schedule";
    }
    if (page === "zenvarex-chat" && (u.searchParams.get("zx_tab") === "ai_kb" || u.searchParams.get("zx_ai_sub"))) {
      return "vera-studio";
    }
    if (Object.prototype.hasOwnProperty.call(PAGE_TO_ROUTE, page)) {
      return PAGE_TO_ROUTE[page];
    }
    if (u.searchParams.get("zx_cm_app") === "1") return "app";
    if (u.pathname.includes("plugins.php") || u.pathname.includes("plugin-install.php")) return "plugins";
  } catch (_) {}
  return "";
}

function hasExtraQueryParams(urlString, targetKey) {
  try {
    const u = new URL(urlString);
    const keys = Array.from(u.searchParams.keys()).filter((k) => k !== "zx_from" && k !== "zx_ret");
    if (targetKey === "master-schedule") {
      return keys.some((k) => k !== "page" && k !== "tab");
    }
    if (targetKey === "vera-studio") {
      return keys.some((k) => k !== "page" && k !== "zx_tab") || !!(u.hash && u.hash.length > 1);
    }
    if (targetKey === "app") {
      return keys.some((k) => k !== "zx_cm_app") || (u.hash && u.hash !== "#home");
    }
    return keys.some((k) => k !== "page");
  } catch (_) {
    return false;
  }
}

function getContentRect() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { x: SIDEBAR_EXPANDED, y: TOPBAR_HEIGHT, width: 1000, height: 700 };
  }
  const [cw, ch] = mainWindow.getContentSize();
  if (mainWindow.isFullScreen()) {
    return { x: 0, y: 0, width: Math.max(200, cw), height: Math.max(200, ch) };
  }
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
  else if (isAllowedAuthUrl(curUrl)) title = "WordPress.com / SSO Sign In";
  else if (curUrl.startsWith("file://") && curUrl.includes("offline.html")) title = "Offline";

  const warmTabs = [];
  for (const [k, e] of tabPool.entries()) {
    if (e && e.ready) warmTabs.push(k);
  }

  mainWindow.webContents.send("zx-shell-state", {
    version: app.getVersion(),
    sidebarCollapsed: !!appState.sidebarCollapsed,
    cleanAppMode: !!appState.cleanAppMode,
    isFullscreen: mainWindow.isFullScreen(),
    theme: appState.theme,
    activeRoute: activeTab,
    warmTabs,
    badges: liveBadges,
    title,
    isLoading: entry ? (!entry.ready || !!entry.loading) : true,
    canGoBack: canWcGoBack(wc),
    canGoForward: canWcGoForward(wc)
  });
}

async function syncDesktopCssForEntry(entry, force) {
  if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  const curUrl = wc.getURL() || "";
  const shouldInject = !!(appState.cleanAppMode && isZenvarexAdminUrl(curUrl));

  if (!force && shouldInject && entry.cssKey && entry.cssInjectedUrl === curUrl) {
    return;
  }

  if (entry.cssKey) {
    try { await wc.removeInsertedCSS(entry.cssKey); } catch (_) {}
    entry.cssKey = null;
    entry.cssInjectedUrl = "";
  }

  if (shouldInject) {
    try {
      entry.cssKey = await wc.insertCSS(CLEAN_DESKTOP_CSS, { cssOrigin: "author" });
      entry.cssInjectedUrl = curUrl;
    } catch (_) {}
  }
}

function pruneWarmTabsIfNeeded() {
  if (tabPool.size <= MAX_WARM_TABS) return;
  const candidates = [];
  for (const [key, entry] of tabPool.entries()) {
    if (key === activeTab || key === "home") continue;
    candidates.push({ key, entry });
  }
  candidates.sort((a, b) => (a.entry.lastUsed || 0) - (b.entry.lastUsed || 0));

  while (tabPool.size > MAX_WARM_TABS && candidates.length > 0) {
    const victim = candidates.shift();
    if (!victim) break;
    try {
      if (victim.entry.revealTimer) clearTimeout(victim.entry.revealTimer);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.contentView.removeChildView(victim.entry.view);
      }
      if (!victim.entry.view.webContents.isDestroyed()) {
        victim.entry.view.webContents.close();
      }
    } catch (_) {}
    tabPool.delete(victim.key);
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

function canWcGoBack(wc) {
  if (!wc || wc.isDestroyed()) return false;
  return wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack();
}

function canWcGoForward(wc) {
  if (!wc || wc.isDestroyed()) return false;
  return wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward();
}

function wcGoBack(wc) {
  if (!canWcGoBack(wc)) return;
  if (wc.navigationHistory) wc.navigationHistory.goBack();
  else wc.goBack();
}

function wcGoForward(wc) {
  if (!canWcGoForward(wc)) return;
  if (wc.navigationHistory) wc.navigationHistory.goForward();
  else wc.goForward();
}

function resolveThemeFromMode(mode) {
  const m = String(mode || "").toLowerCase();
  if (m === "dark") return "dark";
  if (m === "system") return nativeTheme.shouldUseDarkColors ? "dark" : "light";
  return "light";
}

function applyShellTheme(next) {
  const resolved = next === "dark" ? "dark" : "light";
  if (appState.theme === resolved) return;
  appState.theme = resolved;
  const bg = resolved === "dark" ? "#0c1b24" : "#f4f7fa";
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.setBackgroundColor(bg); } catch (_) {}
  }
  for (const entry of tabPool.values()) {
    if (entry && entry.view) {
      try { entry.view.setBackgroundColor(bg); } catch (_) {}
    }
  }
  pushShellState();
  saveAppState();
}

async function syncThemeFromCookies() {
  try {
    const list = await session.defaultSession.cookies.get({
      url: `https://${PRIMARY_HOST}`,
      name: "zx_theme_mode"
    });
    if (list && list.length > 0 && list[0].value) {
      applyShellTheme(resolveThemeFromMode(list[0].value));
    }
  } catch (_) {}
}

function applyGlobalZoom(nextFactor) {
  const clamped = Math.max(0.7, Math.min(1.5, Math.round(Number(nextFactor || 1.0) * 100) / 100));
  appState.zoomFactor = clamped;
  for (const entry of tabPool.values()) {
    if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
      try { entry.view.webContents.setZoomFactor(clamped); } catch (_) {}
    }
  }
  saveAppState();
}

function toggleFullscreen() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
}

function attachShortcuts(wc) {
  wc.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const ctrl = input.control || input.meta;
    const shift = input.shift;
    const alt = input.alt;
    const key = (input.key || "").toLowerCase();

    if (key === "f11") {
      event.preventDefault();
      toggleFullscreen();
      return;
    }

    if (key === "escape" && mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen()) {
      event.preventDefault();
      mainWindow.setFullScreen(false);
      return;
    }

    if (ctrl && !alt && !shift) {
      if (key === "1") { event.preventDefault(); handleRouteKey("home"); return; }
      if (key === "2") { event.preventDefault(); handleRouteKey("registrations"); return; }
      if (key === "3") { event.preventDefault(); handleRouteKey("attendance"); return; }
      if (key === "4") { event.preventDefault(); handleRouteKey("materials"); return; }
      if (key === "5") { event.preventDefault(); handleRouteKey("exams"); return; }
      if (key === "6") { event.preventDefault(); handleRouteKey("chat"); return; }
      if (key === "7") { event.preventDefault(); handleRouteKey("coaching"); return; }
      if (key === "8") { event.preventDefault(); handleRouteKey("certificates"); return; }
      if (key === "9") { event.preventDefault(); handleRouteKey("courses"); return; }
      if (key === "/") {
        event.preventDefault();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.focus();
          mainWindow.webContents.send("zx-focus-filter");
        }
        return;
      }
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
        applyGlobalZoom((appState.zoomFactor || 1.0) + 0.1);
        return;
      }
      if (key === "-") {
        event.preventDefault();
        applyGlobalZoom((appState.zoomFactor || 1.0) - 0.1);
        return;
      }
      if (key === "0") {
        event.preventDefault();
        applyGlobalZoom(1.0);
        return;
      }
    }

    if (ctrl && shift && !alt) {
      if (key === "r") {
        event.preventDefault();
        reloadActiveTab(true);
        return;
      }
      if (key === "h") {
        event.preventDefault();
        handleRouteKey("home");
        return;
      }
      if (key === "m") {
        event.preventDefault();
        handleRouteKey("master-schedule");
        return;
      }
      if (key === "a") {
        event.preventDefault();
        handleRouteKey("analytics");
        return;
      }
    }

    if (key === "f5") {
      event.preventDefault();
      reloadActiveTab(false);
      return;
    }

    const e = getActiveEntry();
    const activeWc = e && !e.view.webContents.isDestroyed() ? e.view.webContents : null;
    if (alt && key === "arrowleft" && canWcGoBack(activeWc)) {
      event.preventDefault();
      wcGoBack(activeWc);
      return;
    }
    if (alt && key === "arrowright" && canWcGoForward(activeWc)) {
      event.preventDefault();
      wcGoForward(activeWc);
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

function createTabView(tabKey, overrideUrl) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  if (tabPool.has(tabKey)) {
    const existing = tabPool.get(tabKey);
    existing.lastUsed = Date.now();
    if (overrideUrl && existing.view && !existing.view.webContents.isDestroyed()) {
      existing.lastUrl = overrideUrl;
      armRevealGuard(tabKey);
      existing.view.webContents.loadURL(overrideUrl).catch(() => {});
    }
    return existing;
  }

  const iconPath = path.join(__dirname, "icon.ico");
  const targetUrl = overrideUrl || ROUTES[tabKey] || ROUTES.home;

  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: true,
      v8CacheOptions: "bypassHeatCheck"
    }
  });

  view.setBackgroundColor(appState.theme === "dark" ? "#0c1b24" : "#f4f7fa");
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
    cssInjectedUrl: "",
    lastUrl: targetUrl,
    lastUsed: Date.now(),
    revealTimer: null
  };
  tabPool.set(tabKey, entry);
  pruneWarmTabsIfNeeded();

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
    entry.cssInjectedUrl = "";
    try { wc.setZoomFactor(appState.zoomFactor || 1.0); } catch (_) {}
    await syncDesktopCssForEntry(entry, true);
    revealTabIfActive(tabKey);
  });

  wc.on("did-finish-load", async () => {
    entry.loading = false;
    const loadedUrl = wc.getURL() || "";
    if (loadedUrl.startsWith("http")) entry.hasLoadedOnce = true;
    if (isZenvarexAdminUrl(loadedUrl) || (isPrimarySiteUrl(loadedUrl) && loadedUrl.includes("zx_cm_app=1"))) {
      hasAuthenticatedSession = true;
      scheduleCorePrewarm();
    }
    await syncDesktopCssForEntry(entry, false);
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
    if (destKey && destKey !== tabKey) {
      event.preventDefault();
      const customTarget = hasExtraQueryParams(url, destKey) ? url : null;
      switchToTab(destKey, customTarget);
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

    // Keep WordPress.com / Google / Apple / Microsoft OAuth popups inside shared session
    if (isAllowedAuthUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: "Sign In — One Zenvarex",
          width: 540,
          height: 720,
          parent: mainWindow || undefined,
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

    if (
      isPrimarySiteUrl(url) &&
      (url.includes("zx_cert_print=") ||
        url.includes("zx_print_cert=") ||
        url.includes("zx_cm_hub") ||
        url.includes("zx_cm_exam") ||
        url.includes("zx_cm_coach") ||
        url.includes("zx_cm_attend") ||
        url.includes("zx_pay_proof=") ||
        url.includes("zx_proof=") ||
        url.includes("zx_cm_sponsor=") ||
        url.includes("zx_enroll="))
    ) {
      let popTitle = "One Zenvarex — Preview";
      if (url.includes("zx_cm_hub")) popTitle = "One Zenvarex — Cohort Resource Hub";
      else if (url.includes("zx_cm_exam_key")) popTitle = "One Zenvarex — Official Exam Answer Key";
      else if (url.includes("zx_cm_exam")) popTitle = "One Zenvarex — Assessment Portal";
      else if (url.includes("zx_cm_coach")) popTitle = "One Zenvarex — Coaching Booking Portal";
      else if (url.includes("zx_cm_attend")) popTitle = "One Zenvarex — Session Attendance Check-In";
      else if (url.includes("zx_pay_proof=") || url.includes("zx_proof=")) popTitle = "One Zenvarex — Payment Proof Portal";
      else if (url.includes("zx_cm_sponsor=")) popTitle = "One Zenvarex — Corporate Sponsor Portal";
      else if (url.includes("zx_enroll=")) popTitle = "One Zenvarex — Direct Enrollment Checkout";
      else if (url.includes("zx_cert_print") || url.includes("zx_print_cert")) popTitle = "One Zenvarex — Certificate Preview";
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

    if (isPrimarySiteUrl(url)) {
      const destKey = detectRouteKey(url);
      if (destKey) {
        const customTarget = hasExtraQueryParams(url, destKey) ? url : null;
        switchToTab(destKey, customTarget);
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

function clearPrewarmTimers() {
  while (prewarmTimers.length > 0) {
    clearTimeout(prewarmTimers.pop());
  }
}

function warmTabInBackground(tabKey) {
  if (!hasAuthenticatedSession) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!tabKey || !ROUTES[tabKey] || tabKey === "verify" || tabKey === activeTab) return;
  if (tabPool.has(tabKey)) return;
  if (net && typeof net.isOnline === "function" && !net.isOnline()) return;
  createTabView(tabKey);
}

function scheduleCorePrewarm() {
  if (hasPrewarmedCore) return;
  hasPrewarmedCore = true;
  const targets = ["registrations", "attendance"];
  targets.forEach((key, idx) => {
    const t = setTimeout(() => {
      if (tabPool.size < MAX_WARM_TABS) {
        warmTabInBackground(key);
      }
    }, 2400 + idx * 2800);
    prewarmTimers.push(t);
  });
}

function switchToTab(tabKey, overrideUrl) {
  if (!ROUTES[tabKey] || tabKey === "verify") return;
  activeTab = tabKey;

  if (!tabPool.has(tabKey)) {
    updateAllViewBounds();
    pushShellState();
    createTabView(tabKey, overrideUrl);
    return;
  }

  const entry = tabPool.get(tabKey);
  entry.lastUsed = Date.now();
  if (overrideUrl && entry.view && !entry.view.webContents.isDestroyed()) {
    entry.lastUrl = overrideUrl;
    armRevealGuard(tabKey);
    entry.view.webContents.loadURL(overrideUrl).catch(() => {});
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

function showAndFocusMain() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function configureDefaultSession() {
  const ses = session.defaultSession;

  // Live Dark/Light/System theme sync between LMS pages and Electron shell (zero white flash on tab switch)
  syncThemeFromCookies();
  ses.cookies.on("changed", (_event, cookie, _cause, removed) => {
    if (cookie && cookie.name === "zx_theme_mode" && !removed && cookie.value) {
      applyShellTheme(resolveThemeFromMode(cookie.value));
    }
  });
  nativeTheme.on("updated", () => {
    syncThemeFromCookies();
  });

  // Strip custom OneZenvarexWindows UA token only on Google OAuth endpoints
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

  // Grant mic/camera/notifications/clipboard strictly to zenvarex.com (Vera Voice & WebRTC Live Calls)
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents ? webContents.getURL() : "";
    const allowed = ["notifications", "media", "microphone", "camera", "clipboard-read", "clipboard-sanitized-write"];
    if (allowed.includes(permission) && isPrimarySiteUrl(url)) {
      return callback(true);
    }
    callback(false);
  });

  ses.on("will-download", (_event, item) => {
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
}

// Authenticated Background Poller for Live Sidebar Badges & Native Windows Toast Alerts
async function pollLmsNotifications() {
  try {
    if (net && typeof net.isOnline === "function" && !net.isOnline()) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      const hidden = !mainWindow.isVisible() || mainWindow.isMinimized();
      if (hidden && appState.desktopNotifications === false) return;
    }
    lastPollAt = Date.now();
    const ses = session.defaultSession;
    const pollUrl = `https://${PRIMARY_HOST}/?zx_cm_notif_poll=1&since_id=${lastNotifId}`;
    const res = await ses.fetch(pollUrl, {
      credentials: "include",
      headers: {
        "User-Agent": getEffectiveUserAgent() || `Mozilla/5.0 OneZenvarexWindows/${app.getVersion()}`
      }
    });
    if (!res.ok) return;
    const json = await res.json();
    if (!json || !json.ok || !json.data) return;

    const d = json.data;
    const regPending = Math.max(Number(d.pending_count || 0), Number(d.proofs_pending || 0));
    const chatUnread = Number(d.chat_unread || 0);
    const examsPend = Number(d.projects_pending || 0);
    const coachPend = Number(d.coaching_pending || 0);
    liveBadges = {
      home: Math.max(Number(d.action_total || 0), regPending + chatUnread + examsPend + coachPend),
      registrations: regPending,
      chat: chatUnread,
      exams: examsPend,
      coaching: coachPend
    };
    pushShellState();

    const latestId = Number(d.latest_id || 0);
    const newCount = Number(d.new_count || 0);
    if (lastNotifId === 0) {
      lastNotifId = latestId;
      return;
    }

    if (appState.desktopNotifications && latestId > lastNotifId && newCount > 0 && Notification.isSupported()) {
      const n = new Notification({
        title: d.notif_title || `${newCount} New Registration(s)`,
        body: d.notif_body || "Click to review in One Zenvarex Registrations.",
        icon: path.join(__dirname, "icon.ico")
      });
      n.on("click", () => {
        showAndFocusMain();
        switchToTab("registrations", `${ROUTES.registrations}&status=pending`);
      });
      n.show();
    }

    if (latestId > lastNotifId) lastNotifId = latestId;
  } catch (_) {}
}

function restartNotificationPoller() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(pollLmsNotifications, 60000);
}

function createTray() {
  const pngPath = path.join(__dirname, "icon.png");
  const icoPath = path.join(__dirname, "icon.ico");
  const img = nativeImage.createFromPath(fs.existsSync(pngPath) ? pngPath : icoPath);
  tray = new Tray(img.isEmpty() ? icoPath : img);
  tray.setToolTip("One Zenvarex — Executive Desktop");

  const rebuildTray = () => {
    const menu = Menu.buildFromTemplate([
      { label: "Open One Zenvarex", click: () => showAndFocusMain() },
      { type: "separator" },
      { label: "Home (Action Inbox)", click: () => { showAndFocusMain(); handleRouteKey("home"); } },
      { label: "Registrations & Proofs", click: () => { showAndFocusMain(); handleRouteKey("registrations"); } },
      { label: "Live Chat", click: () => { showAndFocusMain(); handleRouteKey("chat"); } },
      { label: "Analytics", click: () => { showAndFocusMain(); handleRouteKey("analytics"); } },
      { label: "Master Schedule", click: () => { showAndFocusMain(); handleRouteKey("master-schedule"); } },
      { label: "One Zenvarex App (Card View)", click: () => { showAndFocusMain(); handleRouteKey("app"); } },
      { type: "separator" },
      {
        label: "Default Startup Page",
        submenu: [
          {
            label: "Home — Action Inbox (Recommended)",
            type: "radio",
            checked: appState.startupRoute !== "app",
            click: () => { appState.startupRoute = "home"; saveAppState(); rebuildTray(); }
          },
          {
            label: "One Zenvarex App (Card View)",
            type: "radio",
            checked: appState.startupRoute === "app",
            click: () => { appState.startupRoute = "app"; saveAppState(); rebuildTray(); }
          }
        ]
      },
      {
        label: "Desktop Registration Alerts",
        type: "checkbox",
        checked: appState.desktopNotifications !== false,
        click: (mi) => { appState.desktopNotifications = mi.checked; saveAppState(); }
      },
      {
        label: "Minimize to Tray on Close",
        type: "checkbox",
        checked: !!appState.minimizeToTray,
        click: (mi) => { appState.minimizeToTray = mi.checked; saveAppState(); }
      },
      { label: "Toggle Fullscreen (F11)", click: () => { showAndFocusMain(); toggleFullscreen(); } },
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

  rebuildTray();
  tray.on("click", () => showAndFocusMain());
  tray.on("double-click", () => showAndFocusMain());
}

function createWindow() {
  loadAppState();
  activeTab = appState.startupRoute === "app" ? "app" : "home";
  const iconPath = path.join(__dirname, "icon.ico");

  mainWindow = new BrowserWindow({
    title: "One Zenvarex",
    width: appState.width,
    height: appState.height,
    x: typeof appState.x === "number" ? appState.x : undefined,
    y: typeof appState.y === "number" ? appState.y : undefined,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: appState.theme === "dark" ? "#0c1b24" : "#f4f7fa",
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

  const refreshBounds = () => {
    updateAllViewBounds();
    pushShellState();
    setTimeout(updateAllViewBounds, 60);
  };
  mainWindow.on("resize", updateAllViewBounds);
  mainWindow.on("maximize", refreshBounds);
  mainWindow.on("unmaximize", refreshBounds);
  const refreshOnReturn = () => {
    refreshBounds();
    if (hasAuthenticatedSession && Date.now() - lastPollAt > 25000) {
      pollLmsNotifications();
    }
  };
  mainWindow.on("restore", refreshOnReturn);
  mainWindow.on("focus", () => {
    if (hasAuthenticatedSession && Date.now() - lastPollAt > 25000) {
      pollLmsNotifications();
    }
  });
  mainWindow.on("enter-full-screen", refreshBounds);
  mainWindow.on("leave-full-screen", refreshBounds);

  mainWindow.on("close", (ev) => {
    saveAppState();
    if (!isQuitting && appState.minimizeToTray && tray) {
      ev.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    clearPrewarmTimers();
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

  // Start initial active tab in parallel with shell.html for faster cold paint
  createTabView(activeTab);
  mainWindow.loadFile(path.join(__dirname, "shell.html")).then(() => {
    updateAllViewBounds();
    pushShellState();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => showAndFocusMain());

  app.whenReady().then(() => {
    if (process.platform === "win32") {
      app.setAppUserModelId("com.zenvarex.onezenvarex");
    }
    configureDefaultSession();
    try {
      session.defaultSession.preconnect({ url: `https://${PRIMARY_HOST}`, numSockets: 4 });
    } catch (_) {}
    createTray();
    createWindow();
    setTimeout(pollLmsNotifications, 5000);
    restartNotificationPoller();
  });

  app.on("before-quit", () => {
    isQuitting = true;
    clearPrewarmTimers();
    if (pollTimer) clearInterval(pollTimer);
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      if (isQuitting || !appState.minimizeToTray) app.quit();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

// IPC Handlers
ipcMain.on("zx-shell-ready", () => {
  updateAllViewBounds();
  pushShellState();
});

ipcMain.on("zx-open-route", (_ev, key) => handleRouteKey(key));
ipcMain.on("zx-warm-route", (_ev, key) => warmTabInBackground(key));

ipcMain.on("zx-nav-action", (_ev, act) => {
  if (act === "fullscreen") {
    toggleFullscreen();
    return;
  }
  const entry = getActiveEntry();
  if (!entry || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  if (act === "back" && canWcGoBack(wc)) wcGoBack(wc);
  else if (act === "forward" && canWcGoForward(wc)) wcGoForward(wc);
  else if (act === "reload") reloadActiveTab(false);
  else if (act === "hard-reload") reloadActiveTab(true);
  else if (act === "print") wc.print({ printBackground: true });
  else if (act === "open-external") {
    const cur = wc.getURL();
    if (cur && cur.startsWith("http")) shell.openExternal(cur);
  }
});

ipcMain.on("zx-zoom", (_ev, dir) => {
  if (dir === "in") applyGlobalZoom((appState.zoomFactor || 1.0) + 0.1);
  else if (dir === "out") applyGlobalZoom((appState.zoomFactor || 1.0) - 0.1);
  else applyGlobalZoom(1.0);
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
    await syncDesktopCssForEntry(entry, true);
    if (k === activeTab && isZenvarexAdminUrl(entry.view.webContents.getURL() || "")) {
      entry.view.webContents.reload();
    }
  }
  pushShellState();
  saveAppState();
});

ipcMain.on("zx-theme-sync", (_ev, theme) => {
  applyShellTheme(resolveThemeFromMode(theme));
});

ipcMain.on("zx-retry-online", () => {
  const entry = getActiveEntry();
  if (!entry || entry.view.webContents.isDestroyed()) return;
  const target = (entry.lastUrl && entry.lastUrl.startsWith("http")) ? entry.lastUrl : (ROUTES[activeTab] || ROUTES.home);
  armRevealGuard(activeTab);
  entry.view.webContents.loadURL(target).catch(() => {});
});

ipcMain.on("zx-show-file", (_ev, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  }
});
