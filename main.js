"use strict";

process.on("unhandledRejection", () => {});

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
  net,
  powerMonitor,
  globalShortcut,
  clipboard,
  safeStorage,
  screen,
  desktopCapturer,
  systemPreferences
} = require("electron");

// Allow synthesized Web Audio alert chimes to play reliably even when minimized, in system tray, or before a click
try { app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required"); } catch (_) {}
// v3.4.0: Global V8 bytecode caching across shell, Quick-Vera & tab WebContentsViews for instant cold/repeat starts
try { app.commandLine.appendSwitch("v8-cache-options", "code"); } catch (_) {}
try { app.commandLine.appendSwitch("high-dpi-support", "1"); } catch (_) {}
try { app.commandLine.appendSwitch("enable-gpu-rasterization"); } catch (_) {}
try { app.commandLine.appendSwitch("enable-zero-copy"); } catch (_) {}
// v3.6.7: Apply saved Display Color / HDR Profile early before Chromium GPU init
try {
  const _bootFs = require("fs");
  const _bootPath = require("path").join(app.getPath("userData"), "window-state.json");
  if (_bootFs.existsSync(_bootPath)) {
    const _bootState = JSON.parse(_bootFs.readFileSync(_bootPath, "utf8"));
    const _prof = _bootState && typeof _bootState.displayColorProfile === "string" ? _bootState.displayColorProfile : "auto";
    if (_prof === "srgb") {
      app.commandLine.appendSwitch("force-color-profile", "srgb");
    } else if (_prof === "p3") {
      app.commandLine.appendSwitch("force-color-profile", "display-p3-d65");
    } else if (_prof === "hdr") {
      // v3.6.8: Omit force-color-profile=scrgb-linear (which dims SDR whites to ~80 nits on Windows HDR)
      // and let Windows DWM HDR compositing preserve full brightness + wide-gamut P3 highlights.
      app.commandLine.appendSwitch("enable-features", "WindowsHdrCompositing");
    }
    const _gpuMode = _bootState && ["auto", "eco", "high"].includes(_bootState.gpuMode) ? _bootState.gpuMode : "auto";
    if (_gpuMode === "eco") {
      app.commandLine.appendSwitch("force_low_power_gpu");
    } else if (_gpuMode === "high") {
      app.commandLine.appendSwitch("force_high_performance_gpu");
      app.commandLine.appendSwitch("use-angle", "d3d11");
      app.commandLine.appendSwitch("enable-accelerated-2d-canvas");
      app.commandLine.appendSwitch("ignore-gpu-blocklist");
    }
  }
} catch (_) {}

// Lazy-loaded on demand after first paint so startup never blocks on electron-updater CJS tree
let autoUpdater = null;
let autoUpdaterLoaded = false;
let autoUpdaterInitialized = false;

function getAutoUpdater() {
  if (!autoUpdaterLoaded) {
    autoUpdaterLoaded = true;
    try {
      ({ autoUpdater } = require("electron-updater"));
    } catch (_) {
      autoUpdater = null;
    }
  }
  return autoUpdater;
}
const path = require("path");
const fs = require("fs");
let _osMod = null;
let _spawnFn = null;
let _cachedTotalRamGb = -1;
function getOsMod() {
  if (!_osMod) {
    try { _osMod = require("os"); } catch (_) { _osMod = {}; }
  }
  return _osMod;
}
function getOsRelease() {
  const m = getOsMod();
  return typeof m.release === "function" ? m.release() : "";
}
function getSystemRamGb() {
  if (_cachedTotalRamGb >= 0) return _cachedTotalRamGb;
  try {
    const m = getOsMod();
    const bytes = typeof m.totalmem === "function" ? Number(m.totalmem()) : 0;
    _cachedTotalRamGb = bytes > 0 ? Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10 : 8;
  } catch (_) {
    _cachedTotalRamGb = 8;
  }
  return _cachedTotalRamGb;
}
function getSpawn() {
  if (!_spawnFn) {
    _spawnFn = require("child_process").spawn;
  }
  return _spawnFn;
}

const PRIMARY_HOST = "zenvarex.com";
const TOPBAR_HEIGHT = 44;
const FIND_BAR_HEIGHT = 38;
const WORLD_CLOCK_BAR_HEIGHT = 46;
const CHAT_ALERT_BAR_HEIGHT = 44;
const SPLIT_HEADER_HEIGHT = 34;
const SPLIT_DIVIDER_WIDTH = 12;
const PROFILES = {
  primary: { id: "primary", label: "Primary (Admin)", shortLabel: "Admin", partition: "" },
  facilitator: { id: "facilitator", label: "Facilitator", shortLabel: "Facilitator", partition: "persist:zx-profile-facilitator" },
  staging: { id: "staging", label: "Secondary / Sandbox", shortLabel: "Sandbox", partition: "persist:zx-profile-staging" }
};
const DEEP_LINK_PROTOCOL = "onezenvarex";
const DEFAULT_WORLD_CLOCK_ZONES = ["Asia/Manila", "Asia/Tokyo", "Australia/Sydney", "Asia/Dubai", "Europe/London", "America/Los_Angeles"];
const ALLOWED_WORLD_CLOCK_ZONES = new Set([
  "Asia/Manila", "Asia/Tokyo", "Australia/Sydney",
  "Asia/Dubai", "Europe/London", "Europe/Berlin",
  "America/New_York", "America/Los_Angeles"
]);
const SAFE_DEEP_LINK_PARAMS = new Set([
  "status", "tab", "zx_tab", "reg_id", "belt", "batch", "search", "s", "view", "filter", "sub", "id", "thread"
]);
const SIDEBAR_EXPANDED = 226;
const SIDEBAR_COLLAPSED = 64;
const CORE_PREWARM_QUEUE = ["registrations", "attendance", "materials", "exams"];
function getMaxWarmTabs() {
  const gb = getSystemRamGb();
  if (gb >= 15.5) return 6;
  if (gb >= 11.5) return 5;
  return 4;
}
function getCorePrewarmTargetCount() {
  const gb = getSystemRamGb();
  if (gb >= 15.5) return 3;
  if (gb >= 11.5) return 2;
  return 2;
}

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
  "vera-studio": "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-vera-studio",
  automations: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-automations",
  "theme-studio": "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-theme-studio",
  vault: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-vault",
  backup: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-backup",
  security: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-security",
  app: "https://zenvarex.com/?zx_cm_app=1#home",
  plugins: "https://zenvarex.com/wp-admin/plugins.php",
  verify: "https://zenvarex.com/verify/"
};


// v3.4.0: Zero-WP-Admin Standalone Runner URLs (requires One Zenvarex LMS v18.13.26+; bypasses wp-admin/admin.php, load-styles.php, jQuery & Jetpack bloat!)
const FAST_MOD_ROUTES = {
  analytics: "https://zenvarex.com/?zx_cm_mod=analytics&zx_embed=1&zx_desktop=1",
  surveys: "https://zenvarex.com/?zx_cm_mod=surveys&zx_embed=1&zx_desktop=1",
  corporate: "https://zenvarex.com/?zx_cm_mod=corporate&zx_embed=1&zx_desktop=1",
  vouchers: "https://zenvarex.com/?zx_cm_mod=vouchers&zx_embed=1&zx_desktop=1",
  sms: "https://zenvarex.com/?zx_cm_mod=sms&zx_embed=1&zx_desktop=1",
  newsletter: "https://zenvarex.com/?zx_cm_mod=newsletter&zx_embed=1&zx_desktop=1",
  "master-schedule": "https://zenvarex.com/?zx_cm_mod=facilitators&tab=schedule&zx_embed=1&zx_desktop=1",
  facilitators: "https://zenvarex.com/?zx_cm_mod=facilitators&zx_embed=1&zx_desktop=1",
  "vera-studio": "https://zenvarex.com/?zx_cm_mod=vera_studio&zx_embed=1&zx_desktop=1",
  automations: "https://zenvarex.com/?zx_cm_mod=automations&zx_embed=1&zx_desktop=1",
  vault: "https://zenvarex.com/?zx_cm_mod=vault&zx_embed=1&zx_desktop=1",
  backup: "https://zenvarex.com/?zx_cm_mod=backup&zx_embed=1&zx_desktop=1",
  security: "https://zenvarex.com/?zx_cm_mod=security&zx_embed=1&zx_desktop=1"
};
const MOD_SLUG_TO_ROUTE = {
  analytics: "analytics",
  surveys: "surveys",
  corporate: "corporate",
  vouchers: "vouchers",
  sms: "sms",
  newsletter: "newsletter",
  facilitators: "facilitators",
  vera_studio: "vera-studio",
  automations: "automations",
  vault: "vault",
  backup: "backup",
  security: "security"
};
function isFastModUrl(urlString) {
  if (!urlString) return false;
  try {
    const u = new URL(urlString);
    return isPrimarySiteUrl(urlString) && !!u.searchParams.get("zx_cm_mod");
  } catch (_) {
    return false;
  }
}
function getRouteTargetUrl(tabKey, extraQuery) {
  const base = (appState && appState.cleanAppMode && FAST_MOD_ROUTES[tabKey])
    ? FAST_MOD_ROUTES[tabKey]
    : (ROUTES[tabKey] || ROUTES.home);
  if (!extraQuery || typeof extraQuery !== "object") return base;
  try {
    const u = new URL(base);
    Object.keys(extraQuery).forEach((k) => {
      if (extraQuery[k] !== undefined && extraQuery[k] !== null && extraQuery[k] !== "") {
        u.searchParams.set(k, String(extraQuery[k]));
      }
    });
    return u.toString();
  } catch (_) {
    return base;
  }
}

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
  corporate: "Partner Portals",
  vouchers: "Vouchers & Codes",
  sms: "SMS Blast (Semaphore)",
  newsletter: "Newsletter & Campaigns",
  "master-schedule": "Facilitator Master Schedule",
  facilitators: "Facilitators & Team",
  "vera-studio": "AI Knowledge (Vera Studio)",
  automations: "Automations & Lifecycle",
  "theme-studio": "Brand & Theme Studio",
  vault: "Files & Folders",
  backup: "Backup",
  security: "One Security & MFA",
  app: "App Card View",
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
  "zenvarex-vault": "vault",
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

// Dark-Mode-Safe Clean Desktop Mode CSS (strips WP Admin chrome without clobbering Brand dark surfaces)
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
  html:not(.zx-chat-split-companion) body.wp-admin #wpwrap #wpbody-content {
    width: 100% !important;
    padding: 14px 18px 40px 18px !important;
    float: none !important;
    box-sizing: border-box !important;
  }
  html:not(.zx-chat-split-companion) .wrap.zx-cm-wrap,
  html:not(.zx-chat-split-companion) .zx-cm-wrap,
  html:not(.zx-chat-split-companion) .zx-cm-admin-page,
  html:not(.zx-chat-split-companion) .zx-cm-settings-page,
  html:not(.zx-chat-split-companion) .zx-home-wrap,
  html:not(.zx-chat-split-companion) .zx-sban-admin-wrap {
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
  .zx-cm-header-actions .zx-cm-hdr-nav-drop,
  .zx-cm-header-actions .zx-cm-hdr-vera-btn,
  .zx-cm-header-actions .zx-cm-hdr-theme-btn,
  .zx-cm-hdr-theme-btn,
  #zx-cm-hdr-theme-btn,
  .zx-home-vchip.is-ask,
  .zx-home-tz-time {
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

const ELECTRON_HIDE_THEME_BTN_CSS = `
  #zx-cm-hdr-theme-btn,
  .zx-cm-header-actions .zx-cm-hdr-theme-btn,
  .zx-cm-hdr-theme-btn {
    display: none !important;
  }
`;

let mainWindow = null;
let quickVeraWindow = null;
let tray = null;
let isQuitting = false;
let activeTab = "home";
let previousTab = "";
let splitTab = "";
let lastSplitTab = "chat";
let splitDragActive = false;
let splitDragMode = "";
let splitResizeLiveShield = false;
let splitResizeLastRatio = 0.62;
let splitDragSeq = 0;
let focusedSplitPane = "left";
let findTargetTab = "";
const popOutWindows = new Set();
let popoutChatWindow = null;
const tabCrashHistory = new Map();
const seededDictionarySessions = new WeakSet();
const ZX_CUSTOM_DICTIONARY_WORDS = [
  "ZENVAREX", "Zenvarex", "DMAIC", "DMADV", "SIPOC", "FMEA", "Kaizen", "Kanban",
  "Heijunka", "Gemba", "Ishikawa", "Minitab", "PayMongo", "GCash", "Maya",
  "Taglish", "WebRTC", "PHT", "LMS", "KPI", "CSAT", "NPS", "COGS", "Capstone",
  "Facilitators", "Enrollees", "OneZenvarex"
];
let lmsAjaxNonceCache = { nonce: "", ajaxUrl: "", fetchedAt: 0, profileId: "" };
let veraProofreadBusy = false;

function clampSplitRatio(val) {
  const n = Number(val);
  if (!isFinite(n)) return 0.62;
  return Math.max(0.35, Math.min(0.75, Math.round(n * 100) / 100));
}
let idleTrimTimer = null;
let hibernatedCount = 0;
let lastTrimAt = 0;
let diagnosticsSnapshot = null;
const configuredSessions = new WeakSet();
const appStartedAt = Date.now();
let baseUserAgent = "";
let pollTimer = null;
let lastPollAt = 0;
let hasAuthenticatedSession = false;
let hasPrewarmedCore = false;
let prewarmTimers = [];
let updateTimer = null;
let lastNotifId = 0;
let lastProofId = 0;
let lastChatUnread = -1;
let chatAlertOpen = false;
let chatAlertTimer = null;
let chatAlertHovered = false;
let lastChatAlertSig = "";
let lastChatAlertAt = 0;
const notifiedUpcomingKeys = new Set();
let settingsOpen = false;
let shortcutsOpen = false;
let tourOpen = false;
let autoTourQueued = false;
let findBarOpen = false;
let worldClockOpen = false;
let protocolRegistered = false;
let pendingDeepLinkUrl = "";
let findQuery = "";
let pendingOpenVeraTab = "";
let pendingVeraPrompt = "";
let stagedFileTriage = null;
let quickVeraShownAt = 0;
let qvInitSeq = 0;
let safeStorageAvailableFlag = false;
let writingThemeCookieUntil = 0;
const allowedTriagePaths = new Set();
let offlineSnapshotMeta = { available: false, encrypted: false, savedAt: "" };
let cacheClearedAt = 0;
let trayRebuildFn = null;
const isPortableBuild = !!process.env.PORTABLE_EXECUTABLE_DIR;
const launchedHiddenArg = process.argv.includes("--hidden");
const RELEASES_PAGE_URL = "https://github.com/ryexer/one-zenvarex-windows/releases/latest";
const UPDATE_FEED_URL = "https://github.com/ryexer/one-zenvarex-windows/releases/latest/download/";
const RELEASES_API_URL = "https://api.github.com/repos/ryexer/one-zenvarex-windows/releases/latest";
const RELEASES_LIST_API_URL = "https://api.github.com/repos/ryexer/one-zenvarex-windows/releases?per_page=8";

let updateState = {
  status: "idle", // idle | checking | available | downloading | downloaded | up-to-date | error | unsupported
  version: "",
  percent: 0,
  transferred: 0,
  total: 0,
  bytesPerSecond: 0,
  error: "",
  note: "",
  downloadUrl: "",
  localInstallerPath: "",
  portable: isPortableBuild
};
let silentInstallLaunched = false;

// Lazy RAM-adaptive LRU-capped tab pool (6 / 8 / 10 views kept warm in RAM)
const tabPool = new Map();

let liveBadges = {
  home: 0,
  registrations: 0,
  chat: 0,
  exams: 0,
  coaching: 0
};


const SHORTCUT_DEFS = [
  // Global System-Wide Hotkeys
  { id: "globalSummon",     group: "global", label: "Global Quick-Summon",          desc: "Focus or hide One Zenvarex from any app",                    def: "CommandOrControl+Shift+Space", isGlobal: true },
  { id: "quickVera",        group: "global", label: "Floating Quick-Vera Launcher", desc: "Spotlight-style AI command & clipboard triage anywhere",      def: "CommandOrControl+Alt+V",       isGlobal: true },
  // Live Chat, Vera & Multitasking
  { id: "popoutChat",       group: "core",   label: "Toggle Live Chat Drawer",      desc: "Open 440px right-edge Live Chat drawer (1-click Pop Out inside)", def: "CommandOrControl+Shift+C" },
  { id: "toggleNotif",      group: "core",   label: "Toggle Notification Center",   desc: "Open live receipts, registrations, coaching & chat bell",      def: "CommandOrControl+Shift+N" },
  { id: "openVera",         group: "core",   label: "Open Vera Command AI",         desc: "Summon Vera drawer inside the active module",                def: "CommandOrControl+K" },
  { id: "toggleSplit",      group: "core",   label: "Toggle In-Window Split View",  desc: "Open or close side-by-side multitasking workspace",          def: "CommandOrControl+\\" },
  { id: "swapSplit",        group: "core",   label: "Swap Split View Panes",        desc: "Flip left and right modules in Split View",                  def: "CommandOrControl+Shift+S" },
  { id: "focusFilter",      group: "core",   label: "Filter Sidebar Modules",       desc: "Focus module quick-jump search across all sidebar modules",          def: "CommandOrControl+/" },
  { id: "findInPage",       group: "core",   label: "Find in Current Page",         desc: "Search rosters, tables, or logs in active pane",             def: "CommandOrControl+F" },
  // Quick Module Jumps
  { id: "goHome",           group: "nav",    label: "Home (Action Inbox)",          desc: "Jump directly to Home Action Inbox",                         def: "CommandOrControl+Shift+H" },
  { id: "goRegistrations",  group: "nav",    label: "Registrations & Proofs",       desc: "Jump directly to Training Registrations & Receipts",         def: "CommandOrControl+Shift+G" },
  { id: "goMasterSchedule", group: "nav",    label: "Master Schedule Radar",        desc: "Jump directly to upcoming classes & coaching calendar",      def: "CommandOrControl+Shift+M" },
  { id: "goAnalytics",      group: "nav",    label: "Core Analytics",               desc: "Jump directly to enrollment & revenue analytics",            def: "CommandOrControl+Shift+A" },
  { id: "goAutomations",    group: "nav",    label: "Automations & Cron Hub",       desc: "Jump directly to autonomous lifecycle & reminders",          def: "CommandOrControl+Shift+U" },
  { id: "goBackup",         group: "nav",    label: "Backup",         desc: "Jump directly to database snapshots & health",               def: "CommandOrControl+Shift+B" },
  { id: "goApp",            group: "nav",    label: "App Card View",                desc: "Jump directly to mobile-style executive card view",          def: "CommandOrControl+Shift+E" },
  // Window, Theme & Utilities
  { id: "worldClock",       group: "util",   label: "Global World Clock Strip",     desc: "Compare pinned international cohort timezones live",         def: "CommandOrControl+Shift+T" },
  { id: "toggleTheme",      group: "util",   label: "Switch Theme (Light / Dark)",  desc: "Syncs globally across shell, modules, Split View & Vera",    def: "CommandOrControl+Shift+L" },
  { id: "toggleSidebar",    group: "util",   label: "Collapse / Expand Sidebar",    desc: "Toggle compact icon-only left rail",                         def: "CommandOrControl+B" },
  { id: "openSettings",     group: "util",   label: "Desktop Settings",             desc: "Open startup, alerts, zoom & diagnostics settings",          def: "CommandOrControl+," },
  { id: "openShortcuts",    group: "util",   label: "Keyboard Shortcuts Panel",     desc: "View or customize all keyboard shortcuts",                   def: "CommandOrControl+Shift+/" },
  { id: "hardReload",       group: "util",   label: "Hard Reload Active Pane",      desc: "Bypass cache and reload active tab or split pane",           def: "CommandOrControl+Shift+R" }
];
const SHORTCUT_DEF_MAP = Object.fromEntries(SHORTCUT_DEFS.map((d) => [d.id, d]));
const RESERVED_SHORTCUTS = new Set([
  "CommandOrControl+C", "CommandOrControl+V", "CommandOrControl+X",
  "CommandOrControl+Z", "CommandOrControl+Y", "CommandOrControl+A",
  "CommandOrControl+W", "CommandOrControl+Q", "Alt+F4",
  "CommandOrControl+1", "CommandOrControl+2", "CommandOrControl+3",
  "CommandOrControl+4", "CommandOrControl+5", "CommandOrControl+6",
  "CommandOrControl+7", "CommandOrControl+8", "CommandOrControl+9",
  "CommandOrControl+R", "CommandOrControl+P", "F5", "F11"
]);
let shortcutCaptureActive = false;

function normalizeShortcutKeyToken(rawKey) {
  const k = String(rawKey || "").trim();
  if (!k) return "";
  const low = k.toLowerCase();
  if (low === " " || low === "space" || low === "spacebar") return "Space";
  if (low === "?" || low === "/") return "/";
  if (low === "\\") return "\\";
  if (low === ",") return ",";
  if (low === ".") return ".";
  if (low === ";") return ";";
  if (low === "[") return "[";
  if (low === "]") return "]";
  if (low === "-") return "-";
  if (low === "=") return "=";
  if (low === "`") return "`";
  if (/^f([2-9]|1[0-2])$/.test(low)) return low.toUpperCase();
  if (/^[a-z0-9]$/.test(low)) return low.toUpperCase();
  return "";
}

function normalizeShortcutAccelerator(acc) {
  if (typeof acc !== "string") return "";
  const parts = acc.split("+").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return "";
  let hasCmd = false, hasAlt = false, hasShift = false, mainKey = "";
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low === "commandorcontrol" || low === "ctrl" || low === "control" || low === "cmd" || low === "meta" || low === "cmdorctrl") {
      hasCmd = true;
    } else if (low === "alt" || low === "option") {
      hasAlt = true;
    } else if (low === "shift") {
      hasShift = true;
    } else {
      mainKey = normalizeShortcutKeyToken(p);
    }
  }
  if (!mainKey) return "";
  const isFn = /^F([2-9]|1[0-2])$/.test(mainKey);
  if (!isFn && !hasCmd && !hasAlt) return "";
  const out = [];
  if (hasCmd) out.push("CommandOrControl");
  if (hasAlt) out.push("Alt");
  if (hasShift) out.push("Shift");
  out.push(mainKey);
  return out.join("+");
}

function getEffectiveShortcutMap() {
  const custom = (appState.customShortcuts && typeof appState.customShortcuts === "object") ? appState.customShortcuts : {};
  const map = {};
  for (const def of SHORTCUT_DEFS) {
    const c = normalizeShortcutAccelerator(custom[def.id] || "");
    map[def.id] = c || def.def;
  }
  return map;
}

function formatShortcutForDisplay(acc) {
  const isMac = process.platform === "darwin";
  return String(acc || "")
    .replace(/CommandOrControl/g, isMac ? "⌘" : "Ctrl")
    .replace(/\bAlt\b/g, isMac ? "⌥" : "Alt")
    .replace(/\bShift\b/g, isMac ? "⇧" : "Shift");
}

function inputToAccelerator(input) {
  const isMac = process.platform === "darwin";
  const cmdOrCtrl = isMac ? (input.meta && !input.control) : (input.control && !input.meta);
  const alt = !!input.alt;
  const shift = !!input.shift;
  let raw = String(input.key || "");
  if (raw === " " || String(input.code || "").toLowerCase() === "space") raw = "Space";
  else if (String(input.code || "").toLowerCase() === "slash") raw = "/";
  else if (String(input.code || "").toLowerCase() === "backslash") raw = "\\";
  else if (String(input.code || "").toLowerCase() === "comma") raw = ",";
  const mainKey = normalizeShortcutKeyToken(raw);
  if (!mainKey) return "";
  const isFn = /^F([2-9]|1[0-2])$/.test(mainKey);
  if (!isFn && !cmdOrCtrl && !alt) return "";
  const out = [];
  if (cmdOrCtrl) out.push("CommandOrControl");
  if (alt) out.push("Alt");
  if (shift) out.push("Shift");
  out.push(mainKey);
  return out.join("+");
}

let appState = {
  width: 1380,
  height: 880,
  isMaximized: true,
  sidebarCollapsed: false,
  cleanAppMode: true,
  startupRoute: "home",          // "home" (Executive Home) | "app" (One Zenvarex App Card View)
  desktopNotifications: true,
  liveChatAlerts: true,
  classReminders: true,
  focusMute: false,
  seenNotifUids: {},
  customShortcuts: {},
  minimizeToTray: false,
  launchAtLogin: false,
  startMinimizedToTray: false,
  autoCheckUpdates: true,
  globalShortcutEnabled: true,
  quickVeraHotkeyEnabled: true,
  quickVeraPinned: true,
  tourCompleted: false,
  offlineSnapshotEnabled: true,
  primaryTimezone: "Asia/Manila",
  worldClockZones: DEFAULT_WORLD_CLOCK_ZONES.slice(),
  activeProfile: "primary",
  splitRatio: 0.62,
  splitTab: "",
  lastSplitTab: "chat",
  idleTabTrimEnabled: true,
  idleTabTrimMinutes: 15,
  updateChannel: "stable",
  theme: "light",
  themeMode: "light",
  brandTokens: {},
  zoomFactor: 1.0,
  autoFitZoom: true,
  monitorZoomMap: {},
  displayColorProfile: "auto",
  gpuMode: "auto"
};

function getStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

const ALLOWED_BRAND_TOKEN_KEYS = new Set([
  "--zx-g-primary", "--zx-g-primary-rgb", "--zx-g-primary-dark",
  "--zx-g-soft-bg", "--zx-g-soft-hover", "--zx-g-soft-txt", "--zx-g-soft-bdr",
  "--zx-g-dark-soft-bg", "--zx-g-dark-txt", "--zx-g-dark-border"
]);
function sanitizeBrandTokens(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  let cnt = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_BRAND_TOKEN_KEYS.has(k) || typeof v !== "string") continue;
    const val = v.trim();
    if (/^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3})$/.test(val)) {
      out[k] = val;
      cnt++;
    }
  }
  return cnt > 0 ? out : null;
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
      if (typeof parsed.liveChatAlerts === "boolean") appState.liveChatAlerts = parsed.liveChatAlerts;
      if (typeof parsed.classReminders === "boolean") appState.classReminders = parsed.classReminders;
      if (parsed.customShortcuts && typeof parsed.customShortcuts === "object") {
        const cleanSc = {};
        for (const [k, v] of Object.entries(parsed.customShortcuts)) {
          if (!SHORTCUT_DEF_MAP[k]) continue;
          const norm = normalizeShortcutAccelerator(v);
          if (norm && !RESERVED_SHORTCUTS.has(norm)) cleanSc[k] = norm;
        }
        appState.customShortcuts = cleanSc;
      }
      if (typeof parsed.minimizeToTray === "boolean") appState.minimizeToTray = parsed.minimizeToTray;
      if (typeof parsed.launchAtLogin === "boolean") appState.launchAtLogin = parsed.launchAtLogin;
      if (typeof parsed.startMinimizedToTray === "boolean") appState.startMinimizedToTray = parsed.startMinimizedToTray;
      if (typeof parsed.autoCheckUpdates === "boolean") appState.autoCheckUpdates = parsed.autoCheckUpdates;
      if (typeof parsed.globalShortcutEnabled === "boolean") appState.globalShortcutEnabled = parsed.globalShortcutEnabled;
      if (typeof parsed.quickVeraHotkeyEnabled === "boolean") appState.quickVeraHotkeyEnabled = parsed.quickVeraHotkeyEnabled;
      if (typeof parsed.quickVeraPinned === "boolean") appState.quickVeraPinned = parsed.quickVeraPinned;
      if (typeof parsed.tourCompleted === "boolean") appState.tourCompleted = parsed.tourCompleted;
      if (typeof parsed.offlineSnapshotEnabled === "boolean") appState.offlineSnapshotEnabled = parsed.offlineSnapshotEnabled;
      if (typeof parsed.primaryTimezone === "string" && (parsed.primaryTimezone === "auto" || ALLOWED_WORLD_CLOCK_ZONES.has(parsed.primaryTimezone))) appState.primaryTimezone = parsed.primaryTimezone;
      if (Array.isArray(parsed.worldClockZones)) {
        const validZ = parsed.worldClockZones.filter((z) => typeof z === "string" && ALLOWED_WORLD_CLOCK_ZONES.has(z));
        if (validZ.length > 0) appState.worldClockZones = Array.from(new Set(validZ)).slice(0, 8);
      }
      if (typeof parsed.activeProfile === "string" && Object.prototype.hasOwnProperty.call(PROFILES, parsed.activeProfile)) appState.activeProfile = parsed.activeProfile;
      if (typeof parsed.splitRatio === "number" && isFinite(parsed.splitRatio)) appState.splitRatio = clampSplitRatio(parsed.splitRatio);
      if (typeof parsed.lastSplitTab === "string" && ROUTES[parsed.lastSplitTab] && parsed.lastSplitTab !== "verify") {
        appState.lastSplitTab = parsed.lastSplitTab;
        lastSplitTab = parsed.lastSplitTab;
      }
      if (typeof parsed.splitTab === "string") {
        appState.splitTab = (parsed.splitTab && ROUTES[parsed.splitTab] && parsed.splitTab !== "verify") ? parsed.splitTab : "";
      }
      if (typeof parsed.idleTabTrimEnabled === "boolean") appState.idleTabTrimEnabled = parsed.idleTabTrimEnabled;
      if (typeof parsed.idleTabTrimMinutes === "number" && [15, 30, 60].includes(parsed.idleTabTrimMinutes)) appState.idleTabTrimMinutes = parsed.idleTabTrimMinutes;
      if (parsed.updateChannel === "stable" || parsed.updateChannel === "beta") appState.updateChannel = parsed.updateChannel;
      if (parsed.theme === "dark" || parsed.theme === "light") appState.theme = parsed.theme;
      if (parsed.themeMode === "light" || parsed.themeMode === "dark" || parsed.themeMode === "system") {
        appState.themeMode = parsed.themeMode;
      } else {
        appState.themeMode = appState.theme;
      }
      const loadedBT = sanitizeBrandTokens(parsed.brandTokens);
      if (loadedBT) appState.brandTokens = loadedBT;
      if (typeof parsed.focusMute === "boolean") appState.focusMute = parsed.focusMute;
      if (parsed.seenNotifUids && typeof parsed.seenNotifUids === "object" && !Array.isArray(parsed.seenNotifUids)) {
        const cleanSeen = {};
        for (const pk of Object.keys(PROFILES)) {
          if (Array.isArray(parsed.seenNotifUids[pk])) {
            cleanSeen[pk] = parsed.seenNotifUids[pk].filter((x) => typeof x === "string" && x.length <= 80).slice(-120);
          }
        }
        appState.seenNotifUids = cleanSeen;
      }
      if (typeof parsed.zoomFactor === "number" && isFinite(parsed.zoomFactor)) appState.zoomFactor = Math.max(0.7, Math.min(1.5, Math.round(parsed.zoomFactor * 100) / 100));
      if (typeof parsed.autoFitZoom === "boolean") {
        appState.autoFitZoom = parsed.autoFitZoom;
      } else if (typeof parsed.zoomFactor === "number" && Math.abs(parsed.zoomFactor - 1.0) >= 0.01) {
        appState.autoFitZoom = false;
      }
      if (parsed.monitorZoomMap && typeof parsed.monitorZoomMap === "object" && !Array.isArray(parsed.monitorZoomMap)) {
        const cleanMap = {};
        for (const mk of Object.keys(parsed.monitorZoomMap).slice(0, 12)) {
          const v = parsed.monitorZoomMap[mk];
          if (typeof v === "number" && isFinite(v)) cleanMap[mk] = Math.max(0.7, Math.min(1.5, Math.round(v * 100) / 100));
        }
        appState.monitorZoomMap = cleanMap;
      }
      if (["auto", "srgb", "p3", "hdr"].includes(parsed.displayColorProfile)) {
        appState.displayColorProfile = parsed.displayColorProfile;
      }
      if (["auto", "eco", "high"].includes(parsed.gpuMode)) {
        appState.gpuMode = parsed.gpuMode;
      }
    }
  } catch (_) {}
}

let saveStateTimer = null;

function flushAppStateToDisk(sync) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const isMaximized = mainWindow.isMaximized();
    const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    const data = JSON.stringify({
      x: bounds.x,
      y: bounds.y,
      width: Math.max(960, bounds.width),
      height: Math.max(640, bounds.height),
      isMaximized,
      sidebarCollapsed: !!appState.sidebarCollapsed,
      cleanAppMode: !!appState.cleanAppMode,
      startupRoute: appState.startupRoute === "app" ? "app" : "home",
      desktopNotifications: appState.desktopNotifications !== false,
      liveChatAlerts: appState.liveChatAlerts !== false,
      classReminders: appState.classReminders !== false,
      focusMute: !!appState.focusMute,
      seenNotifUids: appState.seenNotifUids || {},
      customShortcuts: appState.customShortcuts || {},
      minimizeToTray: !!appState.minimizeToTray,
      launchAtLogin: !!appState.launchAtLogin,
      startMinimizedToTray: !!appState.startMinimizedToTray,
      autoCheckUpdates: appState.autoCheckUpdates !== false,
      globalShortcutEnabled: appState.globalShortcutEnabled !== false,
      primaryTimezone: appState.primaryTimezone || "Asia/Manila",
      worldClockZones: Array.isArray(appState.worldClockZones) && appState.worldClockZones.length ? appState.worldClockZones : DEFAULT_WORLD_CLOCK_ZONES.slice(),
      activeProfile: Object.prototype.hasOwnProperty.call(PROFILES, appState.activeProfile) ? appState.activeProfile : "primary",
      splitRatio: appState.splitRatio || 0.62,
      splitTab: (splitTab && ROUTES[splitTab] && splitTab !== "verify") ? splitTab : "",
      lastSplitTab: (lastSplitTab && ROUTES[lastSplitTab] && lastSplitTab !== "verify") ? lastSplitTab : "chat",
      idleTabTrimEnabled: appState.idleTabTrimEnabled !== false,
      idleTabTrimMinutes: [15, 30, 60].includes(appState.idleTabTrimMinutes) ? appState.idleTabTrimMinutes : 30,
      quickVeraHotkeyEnabled: appState.quickVeraHotkeyEnabled !== false,
      quickVeraPinned: appState.quickVeraPinned !== false,
      tourCompleted: !!appState.tourCompleted,
      offlineSnapshotEnabled: appState.offlineSnapshotEnabled !== false,
      updateChannel: appState.updateChannel === "beta" ? "beta" : "stable",
      theme: appState.theme === "dark" ? "dark" : "light",
      themeMode: appState.themeMode || appState.theme || "light",
      brandTokens: appState.brandTokens || {},
      zoomFactor: appState.zoomFactor || 1.0,
      autoFitZoom: appState.autoFitZoom !== false,
      monitorZoomMap: appState.monitorZoomMap || {},
      displayColorProfile: ["auto", "srgb", "p3", "hdr"].includes(appState.displayColorProfile) ? appState.displayColorProfile : "auto",
      gpuMode: ["auto", "eco", "high"].includes(appState.gpuMode) ? appState.gpuMode : "auto"
    }, null, 2);
    const target = getStatePath();
    if (sync) {
      fs.writeFileSync(target, data, "utf8");
    } else {
      fs.promises.writeFile(target, data, "utf8").catch(() => {});
    }
  } catch (_) {}
}

function saveAppState(sync) {
  if (sync) {
    if (saveStateTimer) {
      clearTimeout(saveStateTimer);
      saveStateTimer = null;
    }
    flushAppStateToDisk(true);
    return;
  }
  if (saveStateTimer) clearTimeout(saveStateTimer);
  saveStateTimer = setTimeout(() => {
    saveStateTimer = null;
    flushAppStateToDisk(false);
  }, 240);
}

function getPlatformIconPath() {
  return path.join(__dirname, process.platform === "darwin" ? "icon.png" : "icon.ico");
}

function getEffectiveUserAgent() {
  const cleaned = String(baseUserAgent || "").replace(/Electron\/[^\s]+\s*/g, "").trim();
  return appState.cleanAppMode
    ? `${cleaned} OneZenvarexDesktop/${app.getVersion()} OneZenvarexWindows/${app.getVersion()}`.trim()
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
    const mod = u.searchParams.get("zx_cm_mod") || "";
    if (mod && Object.prototype.hasOwnProperty.call(MOD_SLUG_TO_ROUTE, mod)) return true;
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
    const mod = u.searchParams.get("zx_cm_mod") || "";
    if (mod === "facilitators" && u.searchParams.get("tab") === "schedule") {
      return "master-schedule";
    }
    if (mod && Object.prototype.hasOwnProperty.call(MOD_SLUG_TO_ROUTE, mod)) {
      return MOD_SLUG_TO_ROUTE[mod];
    }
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
    const keys = Array.from(u.searchParams.keys()).filter((k) => k !== "zx_from" && k !== "zx_ret" && k !== "zx_cm_mod" && k !== "zx_embed" && k !== "zx_desktop");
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
  const overlaysClear = !settingsOpen && !shortcutsOpen && !tourOpen;
  const clockH = (worldClockOpen && overlaysClear) ? WORLD_CLOCK_BAR_HEIGHT : 0;
  const findH = (findBarOpen && overlaysClear) ? FIND_BAR_HEIGHT : 0;
  const alertH = (chatAlertOpen && overlaysClear) ? CHAT_ALERT_BAR_HEIGHT : 0;
  const extraTop = clockH + findH + alertH;
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { x: SIDEBAR_EXPANDED, y: TOPBAR_HEIGHT + extraTop, width: 1000, height: 700 };
  }
  const [cw, ch] = mainWindow.getContentSize();
  if (mainWindow.isFullScreen()) {
    return { x: 0, y: extraTop, width: Math.max(200, cw), height: Math.max(200, ch - extraTop) };
  }
  const sideW = appState.sidebarCollapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED;
  const topY = TOPBAR_HEIGHT + extraTop;
  return {
    x: sideW,
    y: topY,
    width: Math.max(200, cw - sideW),
    height: Math.max(200, ch - topY)
  };
}

function computeSplitPaneGeometry(rect, ratioOverride) {
  const ratio = clampSplitRatio(ratioOverride !== undefined ? ratioOverride : (appState.splitRatio || 0.62));
  let leftW = Math.round(rect.width * ratio);
  if (rect.width >= 760) {
    const minPane = 360;
    const maxLeft = Math.max(minPane, rect.width - minPane - SPLIT_DIVIDER_WIDTH);
    leftW = Math.max(minPane, Math.min(maxLeft, leftW));
  } else {
    const minSmall = Math.max(200, Math.min(220, Math.floor((rect.width - SPLIT_DIVIDER_WIDTH) / 2)));
    const maxLeft = Math.max(minSmall, rect.width - minSmall - SPLIT_DIVIDER_WIDTH);
    leftW = Math.max(minSmall, Math.min(maxLeft, Math.round(rect.width * 0.5)));
  }
  const rightX = rect.x + leftW + SPLIT_DIVIDER_WIDTH;
  const rightW = Math.max(200, rect.width - leftW - SPLIT_DIVIDER_WIDTH);
  const rightY = rect.y + SPLIT_HEADER_HEIGHT;
  const rightH = Math.max(160, rect.height - SPLIT_HEADER_HEIGHT);
  return {
    ratio,
    leftW,
    rightW,
    rightX,
    rightY,
    rightH,
    dividerX: rect.x + leftW
  };
}

function computeSplitLayout(rect) {
  const active = !!(splitTab && splitTab !== activeTab && ROUTES[splitTab] && !settingsOpen && !shortcutsOpen && !tourOpen);
  if (!active) {
    return {
      active: false,
      leftRect: rect,
      rightRect: null,
      dividerX: 0,
      headerTop: rect.y,
      headerLeft: 0,
      headerWidth: 0,
      height: rect.height
    };
  }
  const geom = computeSplitPaneGeometry(rect);
  return {
    active: true,
    leftRect: { x: rect.x, y: rect.y, width: geom.leftW, height: rect.height },
    rightRect: { x: geom.rightX, y: geom.rightY, width: geom.rightW, height: geom.rightH },
    dividerX: geom.dividerX,
    headerTop: rect.y,
    headerLeft: geom.rightX,
    headerWidth: geom.rightW,
    height: rect.height
  };
}

function getSplitPaneRoleForKey(tabKey) {
  const splitActive = !!(splitTab && splitTab !== activeTab && ROUTES[splitTab] && !settingsOpen && !shortcutsOpen && !tourOpen);
  if (!splitActive) return "none";
  if (tabKey === splitTab) return "right";
  if (tabKey === activeTab) return "left";
  return "none";
}

function syncSplitPaneClass(entry, pane, force) {
  if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
  if (!force && entry.lastSplitPane === pane) return;
  entry.lastSplitPane = pane;
  const js = `(function(p){var d=document.documentElement;if(!d)return;d.classList.toggle("zx-in-split",p!=="none");d.classList.toggle("zx-split-left",p==="left");d.classList.toggle("zx-split-right",p==="right");d.setAttribute("data-zx-split-pane",p);try{window.dispatchEvent(new Event("resize"));}catch(_){}})(${JSON.stringify(pane)});`;
  entry.view.webContents.executeJavaScript(js, true).catch(() => {});
}

function invalidateThumbIfResized(entry, newW) {
  if (!entry || !entry.cachedThumb || !entry.thumbW) return;
  if (Math.abs(Number(entry.thumbW) - Number(newW || 0)) > 24) {
    entry.cachedThumb = "";
    entry.thumbAt = 0;
    entry.thumbW = 0;
    entry.thumbH = 0;
  }
}

function updateAllViewBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const rect = getContentRect();
  const layout = computeSplitLayout(rect);
  const hideForDrag = splitDragActive && !(splitDragMode === "resize" && splitResizeLiveShield);
  for (const [key, entry] of tabPool.entries()) {
    if (!entry || !entry.view) continue;
    const isLeft = (key === activeTab);
    const isRight = (layout.active && key === splitTab);
    if (isRight && layout.rightRect) {
      entry.view.setBounds(layout.rightRect);
      invalidateThumbIfResized(entry, layout.rightRect.width);
      entry.view.setVisible(!hideForDrag && !tourOpen && !!entry.ready);
      if (entry.ready) syncSplitPaneClass(entry, "right", false);
    } else if (isLeft) {
      entry.view.setBounds(layout.leftRect);
      invalidateThumbIfResized(entry, layout.leftRect.width);
      entry.view.setVisible(!hideForDrag && !settingsOpen && !shortcutsOpen && !tourOpen && !!entry.ready);
      if (entry.ready) syncSplitPaneClass(entry, layout.active ? "left" : "none", false);
    } else {
      entry.view.setBounds(rect);
      entry.view.setVisible(false);
      if (entry.ready) syncSplitPaneClass(entry, "none", false);
    }
  }
  if (!layout.active || splitDragActive) {
    hideSplitTip();
    if (splitMenuOpen) hideSplitMenu(false);
  }
  if (!layout.active || !splitDragActive || splitDragMode !== "resize") {
    hideSplitResizeOverlay();
  } else if (splitResizeLiveShield && splitResizeView) {
    try { splitResizeView.setBounds(rect); } catch (_) {}
  }
  if (notifPanelOpen && notifPanelView && !settingsOpen && !shortcutsOpen && !tourOpen) {
    repositionNotifPanel();
  }
  if (chatDrawerOpen && chatDrawerView && !settingsOpen && !shortcutsOpen && !tourOpen) {
    repositionChatDrawer();
  }
}

function getActiveEntry() {
  return tabPool.get(activeTab) || null;
}

function setFocusedSplitPane(pane) {
  const splitOpen = !!(splitTab && splitTab !== activeTab && ROUTES[splitTab]);
  const next = (pane === "right" && splitOpen) ? "right" : "left";
  if (focusedSplitPane !== next) {
    focusedSplitPane = next;
    pushShellState();
  }
}

function getFocusedTabKey() {
  if (focusedSplitPane === "right" && splitTab && splitTab !== activeTab && ROUTES[splitTab] && tabPool.has(splitTab)) {
    return splitTab;
  }
  return activeTab;
}


function canAutoRecoverCrash(crashKey) {
  const now = Date.now();
  const prev = (tabCrashHistory.get(crashKey) || []).filter((ts) => (now - ts) < 60000);
  if (prev.length >= 2) {
    tabCrashHistory.set(crashKey, prev);
    return false;
  }
  prev.push(now);
  tabCrashHistory.set(crashKey, prev);
  return true;
}

let shellStateQueued = false;
let lastPushedShellJson = "";

function pushShellState() {
  if (!mainWindow || mainWindow.isDestroyed() || shellStateQueued) return;
  shellStateQueued = true;
  queueMicrotask(() => {
    shellStateQueued = false;
    flushShellStateNow();
  });
}

function flushShellStateNow() {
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

  const payload = {
    version: app.getVersion(),
    sidebarCollapsed: !!appState.sidebarCollapsed,
    cleanAppMode: !!appState.cleanAppMode,
    isFullscreen: mainWindow.isFullScreen(),
    theme: appState.theme,
    themeMode: appState.themeMode || appState.theme || "light",
    brandTokens: appState.brandTokens || {},
    zoomFactor: appState.zoomFactor || 1.0,
    autoFitZoom: appState.autoFitZoom !== false,
    displayColorProfile: appState.displayColorProfile || "auto",
    gpuMode: ["auto", "eco", "high"].includes(appState.gpuMode) ? appState.gpuMode : "auto",
    activeGpuLabel: activeGpuLabel || "",
    displayInfo: getActiveDisplayTelemetry(),
    settingsOpen: !!settingsOpen,
    shortcutsOpen: !!shortcutsOpen,
    tourOpen: !!tourOpen,
    findBarOpen: !!findBarOpen,
    worldClockOpen: !!worldClockOpen,
    chatAlertOpen: !!chatAlertOpen,
    notifPanelOpen: !!notifPanelOpen,
    notifUnseenCount: getUnseenNotifCount(),
    notifTotalCount: getMergedNotifItems().length,
    focusMute: !!appState.focusMute,
    veraOpen: !!(!settingsOpen && !shortcutsOpen && entry && entry.veraOpen),
    chatDrawerOpen: !!chatDrawerOpen,
    popoutChatOpen: !!(popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.isVisible() && !popoutChatWindow.isMinimized()),
    settings: {
      startupRoute: appState.startupRoute === "app" ? "app" : "home",
      desktopNotifications: appState.desktopNotifications !== false,
      liveChatAlerts: appState.liveChatAlerts !== false,
      classReminders: appState.classReminders !== false,
      shortcuts: SHORTCUT_DEFS.map((d) => {
        const eff = getEffectiveShortcutMap()[d.id];
        return {
          id: d.id,
          group: d.group,
          label: d.label,
          desc: d.desc,
          def: d.def,
          accelerator: eff,
          display: formatShortcutForDisplay(eff),
          isCustom: eff !== d.def,
          isGlobal: !!d.isGlobal
        };
      }),
      minimizeToTray: !!appState.minimizeToTray,
      launchAtLogin: !!appState.launchAtLogin,
      startMinimizedToTray: !!appState.startMinimizedToTray,
      autoCheckUpdates: appState.autoCheckUpdates !== false,
      globalShortcutEnabled: appState.globalShortcutEnabled !== false,
      primaryTimezone: appState.primaryTimezone || "Asia/Manila",
      worldClockZones: Array.isArray(appState.worldClockZones) && appState.worldClockZones.length ? appState.worldClockZones : DEFAULT_WORLD_CLOCK_ZONES.slice(),
      activeProfile: Object.prototype.hasOwnProperty.call(PROFILES, appState.activeProfile) ? appState.activeProfile : "primary",
      splitRatio: appState.splitRatio || 0.62,
      idleTabTrimEnabled: appState.idleTabTrimEnabled !== false,
      idleTabTrimMinutes: [15, 30, 60].includes(appState.idleTabTrimMinutes) ? appState.idleTabTrimMinutes : 30,
      quickVeraHotkeyEnabled: appState.quickVeraHotkeyEnabled !== false,
      quickVeraPinned: appState.quickVeraPinned !== false,
      tourCompleted: !!appState.tourCompleted,
      offlineSnapshotEnabled: appState.offlineSnapshotEnabled !== false,
      safeStorageAvailable: safeStorageAvailableFlag,
      offlineSnapshotMeta,
      updateChannel: appState.updateChannel === "beta" ? "beta" : "stable",
      protocolRegistered: !!protocolRegistered,
      electronVersion: process.versions.electron || "",
      chromeVersion: process.versions.chrome || "",
      nodeVersion: process.versions.node || "",
      isPortable: isPortableBuild,
      isPackaged: !!app.isPackaged
    },
    profile: PROFILES[appState.activeProfile] || PROFILES.primary,
    split: (() => {
      const rect = getContentRect();
      const layout = computeSplitLayout(rect);
      const splitEntry = (layout.active && splitTab) ? tabPool.get(splitTab) : null;
      return {
        open: !!(splitTab && splitTab !== activeTab),
        visible: !!layout.active,
        menuOpen: !!(layout.active && splitMenuOpen),
        focusedPane: (layout.active && focusedSplitPane === "right") ? "right" : "left",
        routeKey: splitTab || "",
        title: splitTab ? (ROUTE_TITLES[splitTab] || splitTab) : "",
        activeTitle: ROUTE_TITLES[activeTab] || activeTab,
        ratio: clampSplitRatio(appState.splitRatio || 0.62),
        dividerX: layout.dividerX,
        headerTop: layout.headerTop,
        headerLeft: layout.headerLeft,
        headerWidth: layout.headerWidth,
        height: layout.height,
        leftRect: layout.leftRect,
        rightRect: layout.rightRect,
        leftLoading: entry ? (!entry.ready || !!entry.loading) : true,
        rightLoading: splitEntry ? (!splitEntry.ready || !!splitEntry.loading) : !!(layout.active && splitTab),
        contentLeft: rect.x,
        contentTop: rect.y,
        contentWidth: rect.width,
        contentHeight: rect.height
      };
    })(),
    diagnostics: diagnosticsSnapshot,
    update: updateState,
    cacheClearedAt,
    activeRoute: activeTab,
    warmTabs,
    badges: liveBadges,
    title,
    isLoading: (() => {
      const leftBusy = entry ? (!entry.ready || !!entry.loading) : true;
      const se = (splitTab && splitTab !== activeTab) ? tabPool.get(splitTab) : null;
      const rightBusy = se ? (!se.ready || !!se.loading) : false;
      return leftBusy || rightBusy;
    })(),
    canGoBack: canWcGoBack(wc),
    canGoForward: canWcGoForward(wc)
  };
  let serialized = "";
  try { serialized = JSON.stringify(payload); } catch (_) {}
  if (!serialized || serialized !== lastPushedShellJson) {
    if (serialized) lastPushedShellJson = serialized;
    mainWindow.webContents.send("zx-shell-state", payload);
  }
  if (splitMenuOpen) {
    pushSplitMenuState(false);
  }
  if (notifPanelOpen) {
    pushNotifPanelState(false);
  }
}

async function syncDesktopCssForEntry(entry, force) {
  if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  const curUrl = wc.getURL() || "";
  const isFastMod = isFastModUrl(curUrl);
  const isAdmin = isZenvarexAdminUrl(curUrl) && !isFastMod;
  const shouldInject = !!(appState.cleanAppMode && isAdmin);

  // Skip redundant concurrent/duplicate syncs for the exact same URL + mode
  if (!force && entry.cssInFlightUrl === curUrl && entry.cssInFlightClean === shouldInject) {
    return;
  }
  if (
    !force &&
    ((shouldInject && entry.cssKey && entry.cssInjectedUrl === curUrl) ||
      (!shouldInject && !entry.cssKey && (!isAdmin || (entry.themeHideCssKey && entry.themeHideUrl === curUrl))))
  ) {
    return;
  }

  entry.cssInFlightUrl = curUrl;
  entry.cssInFlightClean = shouldInject;
  try {
    if (shouldInject) {
      // CLEAN_DESKTOP_CSS already hides in-module theme buttons; remove standalone rule if switching from WP Full mode
      if (entry.themeHideCssKey) {
        try { await wc.removeInsertedCSS(entry.themeHideCssKey); } catch (_) {}
        entry.themeHideCssKey = null;
        entry.themeHideUrl = "";
      }
      if (force || !entry.cssKey || entry.cssInjectedUrl !== curUrl) {
        if (entry.cssKey) {
          try { await wc.removeInsertedCSS(entry.cssKey); } catch (_) {}
          entry.cssKey = null;
          entry.cssInjectedUrl = "";
        }
        try {
          entry.cssKey = await wc.insertCSS(CLEAN_DESKTOP_CSS, { cssOrigin: "author" });
          entry.cssInjectedUrl = curUrl;
        } catch (_) {}
      }
      return;
    }

    // WP Full mode or non-admin URL: remove clean desktop CSS if present
    if (entry.cssKey) {
      try { await wc.removeInsertedCSS(entry.cssKey); } catch (_) {}
      entry.cssKey = null;
      entry.cssInjectedUrl = "";
    }
    if (isAdmin && (force || !entry.themeHideCssKey || entry.themeHideUrl !== curUrl)) {
      if (entry.themeHideCssKey) {
        try { await wc.removeInsertedCSS(entry.themeHideCssKey); } catch (_) {}
        entry.themeHideCssKey = null;
        entry.themeHideUrl = "";
      }
      try {
        entry.themeHideCssKey = await wc.insertCSS(ELECTRON_HIDE_THEME_BTN_CSS, { cssOrigin: "author" });
        entry.themeHideUrl = curUrl;
      } catch (_) {}
    } else if (!isAdmin && entry.themeHideCssKey) {
      try { await wc.removeInsertedCSS(entry.themeHideCssKey); } catch (_) {}
      entry.themeHideCssKey = null;
      entry.themeHideUrl = "";
    }
  } finally {
    if (entry.cssInFlightUrl === curUrl && entry.cssInFlightClean === shouldInject) {
      entry.cssInFlightUrl = "";
    }
  }
}

function destroyTabEntry(key, entry) {
  if (!entry) return;
  try {
    if (entry.revealTimer) clearTimeout(entry.revealTimer);
    if (mainWindow && !mainWindow.isDestroyed() && entry.view) {
      mainWindow.contentView.removeChildView(entry.view);
    }
    if (entry.view && entry.view.webContents && !entry.view.webContents.isDestroyed()) {
      entry.view.webContents.close();
    }
  } catch (_) {}
  tabPool.delete(key);
}

function pruneWarmTabsIfNeeded() {
  const maxTabs = getMaxWarmTabs();
  if (tabPool.size <= maxTabs) return;
  const candidates = [];
  for (const [key, entry] of tabPool.entries()) {
    if (key === activeTab || key === splitTab || key === "home") continue;
    candidates.push({ key, entry });
  }
  candidates.sort((a, b) => (a.entry.lastUsed || 0) - (b.entry.lastUsed || 0));

  while (tabPool.size > maxTabs && candidates.length > 0) {
    const victim = candidates.shift();
    if (!victim) break;
    destroyTabEntry(victim.key, victim.entry);
  }
}

function trimIdleTabs(forceAllInactive) {
  if (!forceAllInactive && appState.idleTabTrimEnabled === false) return 0;
  const now = Date.now();
  const maxAgeMs = Math.max(5, Number(appState.idleTabTrimMinutes || 30)) * 60 * 1000;
  let trimmed = 0;
  for (const [key, entry] of Array.from(tabPool.entries())) {
    if (key === activeTab || key === splitTab) continue;
    if (!forceAllInactive && key === "home") continue;
    const idleMs = now - Number(entry.lastUsed || 0);
    if (forceAllInactive || idleMs >= maxAgeMs) {
      destroyTabEntry(key, entry);
      trimmed++;
    }
  }
  // Reclaim hidden Split View helper WebContentsViews after 10 minutes of non-use
  const helperIdleMs = 10 * 60 * 1000;
  if (splitTipView && !splitTipHovered && (forceAllInactive || (now - splitTipLastUsed >= helperIdleMs))) {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.contentView.removeChildView(splitTipView); } catch (_) {}
    try { splitTipView.webContents.close(); } catch (_) {}
    splitTipView = null;
    splitTipReady = false;
  }
  if (splitMenuView && !splitMenuOpen && (forceAllInactive || (now - splitMenuLastUsed >= helperIdleMs))) {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.contentView.removeChildView(splitMenuView); } catch (_) {}
    try { splitMenuView.webContents.close(); } catch (_) {}
    splitMenuView = null;
    splitMenuReady = false;
    splitMenuAnchor = null;
  }
  if (notifPanelView && !notifPanelOpen && (forceAllInactive || (now - notifPanelLastUsed >= helperIdleMs))) {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.contentView.removeChildView(notifPanelView); } catch (_) {}
    try { notifPanelView.webContents.close(); } catch (_) {}
    notifPanelView = null;
    notifPanelReady = false;
  }
  if (forceAllInactive && chatDrawerView && !chatDrawerOpen) {
    destroyChatDrawerView();
    trimmed++;
  }
  if (splitResizeView && !(splitDragActive && splitDragMode === "resize") && (forceAllInactive || (now - splitResizeLastUsed >= helperIdleMs))) {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.contentView.removeChildView(splitResizeView); } catch (_) {}
    try { splitResizeView.webContents.close(); } catch (_) {}
    splitResizeView = null;
    splitResizeReady = false;
  }
  if (trimmed > 0) {
    hibernatedCount += trimmed;
    lastTrimAt = now;
    collectDiagnostics();
    pushShellState();
  }
  return trimmed;
}

function restartIdleTabTrimmer() {
  if (idleTrimTimer) clearInterval(idleTrimTimer);
  idleTrimTimer = setInterval(() => {
    trimIdleTabs(false);
  }, 5 * 60 * 1000);
}

function getActiveProfileConfig() {
  return PROFILES[appState.activeProfile] || PROFILES.primary;
}

function getActiveSession() {
  const prof = getActiveProfileConfig();
  return prof.partition ? session.fromPartition(prof.partition) : session.defaultSession;
}

function collectDiagnostics() {
  let totalRamMb = 0;
  let processCount = 0;
  try {
    const metrics = app.getAppMetrics();
    processCount = Array.isArray(metrics) ? metrics.length : 0;
    for (const m of (metrics || [])) {
      const mem = m && m.memory ? m.memory : null;
      const kb = mem
        ? (typeof mem.privateBytes === "number" && mem.privateBytes > 0
            ? mem.privateBytes
            : (typeof mem.workingSetSize === "number" ? mem.workingSetSize : 0))
        : 0;
      totalRamMb += kb / 1024;
    }
  } catch (_) {}
  const warmTabsList = Array.from(tabPool.keys());
  const prof = getActiveProfileConfig();
  diagnosticsSnapshot = {
    collectedAt: new Date().toISOString(),
    totalRamMb: Math.round(totalRamMb),
    processCount,
    warmTabCount: tabPool.size,
    maxWarmTabs: getMaxWarmTabs(),
    warmTabs: warmTabsList,
    hibernatedCount,
    lastTrimAt,
    uptimeSec: Math.max(1, Math.round((Date.now() - appStartedAt) / 1000)),
    activeProfile: prof.id,
    activeProfileLabel: prof.label,
    splitActive: !!(splitTab && splitTab !== activeTab),
    splitRoute: splitTab || "",
    updateChannel: appState.updateChannel === "beta" ? "beta" : "stable",
    osPlatform: process.platform,
    osRelease: getOsRelease()
  };
  return diagnosticsSnapshot;
}

function exportSupportLog() {
  try {
    const diag = collectDiagnostics();
    const downloadsDir = app.getPath("downloads");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const savePath = getUniqueDownloadPath(downloadsDir, `one-zenvarex-diagnostics-${stamp}.json`);
    const report = {
      product: "One Zenvarex Desktop",
      version: app.getVersion(),
      exportedAt: new Date().toISOString(),
      privacyNote: "Sanitized diagnostic report — contains zero cookies, tokens, passwords, or learner records.",
      runtime: {
        electron: process.versions.electron || "",
        chromium: process.versions.chrome || "",
        node: process.versions.node || "",
        platform: process.platform,
        arch: process.arch,
        osRelease: diag.osRelease,
        isPackaged: !!app.isPackaged,
        isPortable: isPortableBuild
      },
      diagnostics: diag,
      settings: {
        cleanAppMode: !!appState.cleanAppMode,
        startupRoute: appState.startupRoute,
        activeProfile: diag.activeProfile,
        splitRatio: appState.splitRatio,
        idleTabTrimEnabled: appState.idleTabTrimEnabled !== false,
        idleTabTrimMinutes: appState.idleTabTrimMinutes,
        updateChannel: diag.updateChannel,
        primaryTimezone: appState.primaryTimezone,
        worldClockZones: appState.worldClockZones,
        zoomFactor: appState.zoomFactor,
        autoFitZoom: appState.autoFitZoom !== false,
        theme: appState.theme,
        autoCheckUpdates: appState.autoCheckUpdates !== false,
        protocolRegistered: !!protocolRegistered
      },
      updater: {
        status: updateState.status,
        version: updateState.version,
        channel: diag.updateChannel,
        error: updateState.error || ""
      }
    };
    fs.writeFileSync(savePath, JSON.stringify(report, null, 2) + "\n", "utf8");
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("zx-download-done", {
        filename: path.basename(savePath),
        savePath
      });
    }
    sendHudToast("Exported sanitized support log");
    shell.showItemInFolder(savePath);
  } catch (_) {
    sendHudToast("Could not export support log");
  }
}

async function capturePaneThumb(tabKey) {
  if (!tabKey || !tabPool.has(tabKey)) return null;
  const entry = tabPool.get(tabKey);
  if (!entry || !entry.ready || !entry.view || entry.view.webContents.isDestroyed()) return null;
  try {
    const b = entry.view.getBounds();
    const img = await entry.view.webContents.capturePage();
    if (!img || img.isEmpty()) return null;
    const sz = img.getSize();
    const maxW = 1280;
    const resized = sz.width > maxW ? img.resize({ width: maxW }) : img;
    const jpg = resized.toJPEG(68);
    if (!jpg || !jpg.length) return null;
    return {
      url: "data:image/jpeg;base64," + jpg.toString("base64"),
      w: b && b.width ? Math.round(b.width) : sz.width,
      h: b && b.height ? Math.round(b.height) : sz.height
    };
  } catch (_) {
    return null;
  }
}


async function captureTourBackdrop(tabKey) {
  if (!tabKey || !tabPool.has(tabKey)) return "";
  const entry = tabPool.get(tabKey);
  if (!entry || !entry.ready || !entry.view || entry.view.webContents.isDestroyed()) return "";
  try {
    const img = await entry.view.webContents.capturePage();
    if (!img || img.isEmpty()) return "";
    const sz = img.getSize();
    const maxW = 1600;
    const resized = sz.width > maxW ? img.resize({ width: maxW }) : img;
    const jpg = resized.toJPEG(82);
    return jpg && jpg.length ? ("data:image/jpeg;base64," + jpg.toString("base64")) : "";
  } catch (_) {
    return "";
  }
}

async function startSpotlightTour() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  showAndFocusMain();
  if (quickVeraWindow && !quickVeraWindow.isDestroyed() && quickVeraWindow.isVisible()) {
    quickVeraWindow.hide();
  }
  if (splitMenuOpen) hideSplitMenu(false);
  if (notifPanelOpen) hideNotifPanel(false, true);
  if (chatDrawerOpen) hideChatDrawer(false, true);
  if (splitDragActive) endSplitDrag(false);
  if (findBarOpen) closeFindBar(false);
  if (worldClockOpen) worldClockOpen = false;
  settingsOpen = false;
  shortcutsOpen = false;
  if (appState.sidebarCollapsed) {
    appState.sidebarCollapsed = false;
    saveAppState();
  }
  const snapUrl = await captureTourBackdrop(activeTab);
  tourOpen = true;
  updateAllViewBounds();
  pushShellState();
  try {
    mainWindow.webContents.send("zx-tour-data", {
      open: true,
      snapUrl,
      isMac: process.platform === "darwin"
    });
    mainWindow.webContents.focus();
  } catch (_) {}
}

function finishSpotlightTour(markDone) {
  const wasOpen = tourOpen;
  tourOpen = false;
  if (markDone !== false && !appState.tourCompleted) {
    appState.tourCompleted = true;
    saveAppState();
  }
  if (wasOpen) {
    updateAllViewBounds();
    pushShellState();
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("zx-tour-data", { open: false, snapUrl: "" });
      }
    } catch (_) {}
  }
}

let splitResizeView = null;
let splitResizeReady = false;
let splitResizeLastUsed = 0;

const SPLIT_RESIZE_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';"><style>
  *{box-sizing:border-box;user-select:none;-webkit-user-select:none;}
  html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:rgba(9,21,29,0.22);cursor:col-resize!important;font-family:"Segoe UI Variable","Segoe UI",-apple-system,BlinkMacSystemFont,sans-serif;-webkit-font-smoothing:antialiased;}
  #line{position:fixed;top:0;bottom:0;left:0;width:3px;background:#06bcd3;box-shadow:0 0 14px rgba(6,188,211,0.88);transform:translate3d(-100px,0,0);will-change:transform;pointer-events:none;}
  #pill{position:fixed;top:0;left:0;display:inline-flex;align-items:center;justify-content:center;padding:5px 11px;border-radius:999px;background:rgba(9,21,29,0.96);border:1px solid #06bcd3;color:#ecfeff;font-size:11.5px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;box-shadow:0 8px 22px rgba(0,0,0,0.42);transform:translate3d(-200px,-200px,0) translate(-50%,-50%);will-change:transform;pointer-events:none;}
</style></head><body><div id="line"></div><div id="pill"></div><script>
  window.__zxdUpdateResize = function(lx, ly, lbl) {
    var l = document.getElementById("line");
    var p = document.getElementById("pill");
    if (l) l.style.transform = "translate3d(" + Math.round(lx - 1) + "px,0,0)";
    if (p) {
      p.style.transform = "translate3d(" + Math.round(lx) + "px," + Math.round(ly) + "px,0) translate(-50%,-50%)";
      if (typeof lbl === "string") p.textContent = lbl;
    }
  };
</script></body></html>`;

function hideSplitResizeOverlay() {
  splitResizeLiveShield = false;
  if (splitResizeView) {
    try { splitResizeView.setVisible(false); } catch (_) {}
  }
}

function ensureSplitResizeView() {
  if (splitResizeView || !mainWindow || mainWindow.isDestroyed()) return splitResizeView;
  splitResizeLastUsed = Date.now();
  splitResizeView = new WebContentsView({
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, v8CacheOptions: "bypassHeatCheck" }
  });
  splitResizeView.setBackgroundColor("#00000000");
  splitResizeView.setVisible(false);
  splitResizeView.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  splitResizeView.webContents.on("will-navigate", (ev) => ev.preventDefault());
  splitResizeView.webContents.on("input-event", (_ev, input) => {
    if (!splitDragActive || splitDragMode !== "resize") return;
    if (input && input.type === "mouseUp") {
      const committed = clampSplitRatio(splitResizeLastRatio || appState.splitRatio || 0.62);
      endSplitDrag(true);
      handleSplitAction({ action: "ratio", ratio: committed });
    } else if (input && input.type === "keyDown" && input.key === "Escape") {
      endSplitDrag(true);
    }
  });
  splitResizeView.webContents.once("did-finish-load", () => {
    splitResizeReady = true;
  });
  mainWindow.contentView.addChildView(splitResizeView);
  splitResizeView.webContents.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(SPLIT_RESIZE_HTML)).catch(() => {});
  return splitResizeView;
}

function updateSplitResizeOverlay(dividerX, clientY, ratio, snapped) {
  if (!splitResizeView || !splitResizeReady || !splitResizeLiveShield) return;
  const rect = getContentRect();
  const r = clampSplitRatio(isFinite(Number(ratio)) ? Number(ratio) : (appState.splitRatio || 0.62));
  splitResizeLastRatio = r;
  const lp = Math.round(r * 100);
  const lbl = `${lp} / ${100 - lp}${snapped ? " · Snap" : ""}`;
  const rawDx = isFinite(Number(dividerX)) ? Number(dividerX) : computeSplitPaneGeometry(rect, r).dividerX;
  const lx = Math.max(0, Math.min(rect.width, (rawDx + Math.round(SPLIT_DIVIDER_WIDTH / 2)) - rect.x));
  const rawCy = isFinite(Number(clientY)) ? Number(clientY) : (rect.y + Math.round(rect.height / 2));
  const ly = Math.max(32, Math.min(rect.height - 32, rawCy - rect.y));
  splitResizeView.webContents.executeJavaScript(
    `window.__zxdUpdateResize && window.__zxdUpdateResize(${Math.round(lx)},${Math.round(ly)},${JSON.stringify(lbl)});`,
    true
  ).catch(() => {});
}

function endSplitDrag(notifyShell) {
  splitDragSeq++;
  const wasActive = splitDragActive;
  splitDragActive = false;
  splitDragMode = "";
  hideSplitResizeOverlay();
  if (wasActive) {
    updateAllViewBounds();
    if (notifyShell && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("zx-shell-state", { dragCancelOnly: true });
      pushShellState();
    }
  }
}

function refreshTabThumb(tabKey, minAgeMs) {
  if (!tabKey || !tabPool.has(tabKey) || splitDragActive) return;
  const entry = tabPool.get(tabKey);
  if (!entry || !entry.ready || !entry.view || entry.view.webContents.isDestroyed()) return;
  if (entry.thumbBusy) return;
  const cooldown = typeof minAgeMs === "number" ? minAgeMs : 60000;
  const curB = entry.view.getBounds();
  const sizeMismatch = entry.thumbW && curB && Math.abs(entry.thumbW - curB.width) > 24;
  if (entry.cachedThumb && !sizeMismatch && Date.now() - Number(entry.thumbAt || 0) < cooldown) return;
  entry.thumbBusy = true;
  capturePaneThumb(tabKey)
    .then((snap) => {
      if (snap && snap.url && tabPool.has(tabKey)) {
        const cur = tabPool.get(tabKey);
        if (cur) {
          cur.cachedThumb = snap.url;
          cur.thumbW = snap.w || 0;
          cur.thumbH = snap.h || 0;
          cur.thumbAt = Date.now();
        }
      }
    })
    .catch(() => {})
    .finally(() => {
      if (tabPool.has(tabKey)) {
        const cur = tabPool.get(tabKey);
        if (cur) cur.thumbBusy = false;
      }
    });
}

function startSplitDrag(mode, routeKey, initPayload) {
  if (!mainWindow || mainWindow.isDestroyed() || settingsOpen || shortcutsOpen || tourOpen) return;
  ++splitDragSeq;
  const normMode = mode === "resize" ? "resize" : "module";
  const leftKey = activeTab;
  const rightKey = (splitTab && splitTab !== activeTab && ROUTES[splitTab]) ? splitTab : "";
  const rect = getContentRect();
  const geom = computeSplitPaneGeometry(rect);
  const leftEntry = tabPool.get(leftKey);
  const rightEntry = rightKey ? tabPool.get(rightKey) : null;

  splitDragActive = true;
  splitDragMode = normMode;

  // v3.2.3: For divider resize, keep both live WebContentsViews razor-sharp at 1:1 scale behind a transparent drag-shield overlay
  if (normMode === "resize") {
    ensureSplitResizeView();
    if (splitResizeView && splitResizeReady && rightKey) {
      splitResizeLiveShield = true;
      splitResizeLastRatio = geom.ratio;
      splitResizeLastUsed = Date.now();
      updateAllViewBounds();
      try { mainWindow.contentView.addChildView(splitResizeView); } catch (_) {}
      splitResizeView.setBounds(rect);
      splitResizeView.setVisible(true);
      const initDx = (initPayload && isFinite(Number(initPayload.dividerX))) ? Number(initPayload.dividerX) : geom.dividerX;
      const initCy = (initPayload && isFinite(Number(initPayload.clientY))) ? Number(initPayload.clientY) : (rect.y + Math.round(rect.height / 2));
      const initRatio = (initPayload && isFinite(Number(initPayload.ratio))) ? Number(initPayload.ratio) : geom.ratio;
      updateSplitResizeOverlay(initDx, initCy, initRatio, !!(initPayload && initPayload.snapped));
      try {
        mainWindow.webContents.send("zx-shell-state", {
          dragPreviewOnly: {
            mode: "resize",
            liveOverlay: true,
            routeKey: "",
            leftImg: "",
            rightImg: "",
            leftImgW: 0,
            rightImgW: 0,
            leftTitle: ROUTE_TITLES[leftKey] || leftKey,
            rightTitle: rightKey ? (ROUTE_TITLES[rightKey] || rightKey) : "",
            ratio: geom.ratio,
            splitOpen: !!rightKey,
            leftWidth: geom.leftW,
            rightWidth: geom.rightW,
            dividerX: geom.dividerX,
            contentLeft: rect.x,
            contentTop: rect.y,
            contentWidth: rect.width,
            contentHeight: rect.height
          }
        });
      } catch (_) {}
      return;
    }
  }

  // Module drag-to-split (or resize fallback before overlay warms): hide native WebContentsViews with 1:1 non-zooming snapshots
  splitResizeLiveShield = false;
  updateAllViewBounds();
  try { mainWindow.webContents.focus(); } catch (_) {}
  try {
    mainWindow.webContents.send("zx-shell-state", {
      dragPreviewOnly: {
        mode: normMode,
        liveOverlay: false,
        routeKey: routeKey || "",
        leftImg: (leftEntry && leftEntry.cachedThumb) ? leftEntry.cachedThumb : "",
        rightImg: (rightEntry && rightEntry.cachedThumb) ? rightEntry.cachedThumb : "",
        leftImgW: (leftEntry && leftEntry.thumbW) ? leftEntry.thumbW : 0,
        rightImgW: (rightEntry && rightEntry.thumbW) ? rightEntry.thumbW : 0,
        leftTitle: ROUTE_TITLES[leftKey] || leftKey,
        rightTitle: rightKey ? (ROUTE_TITLES[rightKey] || rightKey) : "",
        ratio: geom.ratio,
        splitOpen: !!rightKey,
        leftWidth: geom.leftW,
        rightWidth: geom.rightW,
        dividerX: geom.dividerX,
        contentLeft: rect.x,
        contentTop: rect.y,
        contentWidth: rect.width,
        contentHeight: rect.height
      }
    });
  } catch (_) {}
}

let splitTipView = null;
let splitTipReady = false;
let splitTipHovered = false;
let splitTipHideTimer = null;
let splitTipLastUsed = 0;

const SPLIT_TIP_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><style>
  *{box-sizing:border-box;}
  html,body{margin:0;padding:0;width:100%;height:100%;background:transparent;overflow:hidden;font-family:"Segoe UI Variable","Segoe UI",-apple-system,BlinkMacSystemFont,sans-serif;-webkit-font-smoothing:antialiased;}
  .wrap{width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;pointer-events:none;}
  .pill{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:26px;padding:0 12px 0 10px;border-radius:999px;background:#0d1f2d;border:1px solid rgba(6,188,211,0.58);color:#f1f5f9;font-size:11.5px;font-weight:700;line-height:1;letter-spacing:0.01em;white-space:nowrap;box-shadow:0 4px 12px rgba(2,6,23,0.36);}
  .pill svg{display:block;width:13px;height:13px;stroke:#67e8f9;flex-shrink:0;}
  .pill span{display:inline-block;line-height:1;transform:translateY(-0.5px);}
</style></head><body><div class="wrap"><div class="pill"><svg viewBox="0 0 16 16" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5 1.5 8 5 11.5M11 4.5 14.5 8 11 11.5M2 8h12"/></svg><span>Drag to resize</span></div></div></body></html>`;

function hideSplitTip() {
  splitTipHovered = false;
  if (splitTipHideTimer) { clearTimeout(splitTipHideTimer); splitTipHideTimer = null; }
  if (splitTipView) {
    try { splitTipView.setVisible(false); } catch (_) {}
  }
}

function ensureSplitTipView() {
  if (splitTipView || !mainWindow || mainWindow.isDestroyed()) return splitTipView;
  splitTipLastUsed = Date.now();
  splitTipView = new WebContentsView({
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, v8CacheOptions: "bypassHeatCheck" }
  });
  splitTipView.setBackgroundColor("#00000000");
  splitTipView.setVisible(false);
  splitTipView.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  splitTipView.webContents.on("will-navigate", (ev) => ev.preventDefault());
  splitTipView.webContents.once("did-finish-load", () => {
    splitTipReady = true;
    if (splitTipHovered && !splitDragActive) showSplitTip();
  });
  mainWindow.contentView.addChildView(splitTipView);
  splitTipView.webContents.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(SPLIT_TIP_HTML)).catch(() => {});
  return splitTipView;
}

function showSplitTip() {
  if (!mainWindow || mainWindow.isDestroyed() || splitDragActive) return;
  const rect = getContentRect();
  const layout = computeSplitLayout(rect);
  if (!layout.active) { hideSplitTip(); return; }
  splitTipHovered = true;
  const view = ensureSplitTipView();
  if (!view || !splitTipReady) return;
  const tipW = 142;
  const tipH = 38;
  const rightSpace = rect.x + rect.width - (layout.dividerX + SPLIT_DIVIDER_WIDTH);
  const tipX = rightSpace >= tipW + 10
    ? layout.dividerX + SPLIT_DIVIDER_WIDTH + 4
    : Math.max(rect.x + 6, layout.dividerX - tipW - 4);
  const centerY = rect.y + SPLIT_HEADER_HEIGHT + Math.round((rect.height - SPLIT_HEADER_HEIGHT) / 2);
  const tipY = Math.max(rect.y + SPLIT_HEADER_HEIGHT + 8, Math.min(rect.y + rect.height - tipH - 8, centerY - Math.round(tipH / 2)));
  try { mainWindow.contentView.addChildView(view); } catch (_) {}
  view.setBounds({ x: tipX, y: tipY, width: tipW, height: tipH });
  splitTipLastUsed = Date.now();
  view.setVisible(true);
  if (splitTipHideTimer) clearTimeout(splitTipHideTimer);
  splitTipHideTimer = setTimeout(hideSplitTip, 3500);
}

let splitMenuView = null;
let splitMenuReady = false;
let splitMenuOpen = false;
let splitMenuAnchor = null;
let splitMenuLastUsed = 0;

function hideSplitMenu(notifyShell) {
  const wasOpen = splitMenuOpen;
  splitMenuOpen = false;
  if (splitMenuView) {
    try { splitMenuView.setVisible(false); } catch (_) {}
  }
  if (wasOpen && notifyShell !== false) {
    pushShellState();
  }
}

let notifPanelView = null;
let notifPanelReady = false;
let notifPanelOpen = false;
let notifPanelAnchor = null;
let notifPanelLastUsed = 0;
let notifOpenedAt = 0;
let notifHideTimer = null;
let chatDrawerView = null;
let chatDrawerReady = false;
let chatDrawerOpen = false;
let chatDrawerLastUsed = 0;
let chatDrawerHideTimer = null;
let liveNotifItems = [];
let livePendingRegs = [];
let livePendingRegTotal = 0;
let liveProofsPendingTotal = 0;
let liveUpcomingItems = [];
let activeAlertAction = { kind: "chat", regId: 0 };

function getActiveProfileKey() {
  return Object.prototype.hasOwnProperty.call(PROFILES, appState.activeProfile) ? appState.activeProfile : "primary";
}

function getSeenNotifSet() {
  const pk = getActiveProfileKey();
  const arr = (appState.seenNotifUids && Array.isArray(appState.seenNotifUids[pk])) ? appState.seenNotifUids[pk] : [];
  return new Set(arr);
}

function markNotifUidsSeen(uids) {
  if (!Array.isArray(uids) || !uids.length) return;
  const pk = getActiveProfileKey();
  if (!appState.seenNotifUids || typeof appState.seenNotifUids !== "object") appState.seenNotifUids = {};
  const existing = Array.isArray(appState.seenNotifUids[pk]) ? appState.seenNotifUids[pk].slice() : [];
  const seenSet = new Set(existing);
  let changed = false;
  for (const u of uids) {
    const s = String(u || "").trim().slice(0, 80);
    if (s && !seenSet.has(s)) {
      seenSet.add(s);
      existing.push(s);
      changed = true;
    }
  }
  if (changed) {
    appState.seenNotifUids[pk] = existing.slice(-120);
    saveAppState();
  }
}

function getMergedNotifItems() {
  const seen = getSeenNotifSet();
  const out = [];
  const proofRegIds = new Set();

  for (const up of (Array.isArray(liveUpcomingItems) ? liveUpcomingItems : [])) {
    if (!up || !up.key) continue;
    const uid = "soon-" + String(up.key);
    out.push({
      uid,
      type: "upcoming",
      target_id: 0,
      route: up.route === "coaching" ? "coaching" : "attendance",
      title: String(up.title || "Upcoming Session"),
      subtitle: String(up.subtitle || "Starting soon"),
      badge: up.starts_in_min ? ("In " + up.starts_in_min + "m") : "Soon",
      time_ago: "Upcoming",
      unseen: !seen.has(uid)
    });
  }

  for (const it of (Array.isArray(liveNotifItems) ? liveNotifItems : [])) {
    if (!it || !it.uid) continue;
    const uid = String(it.uid);
    const t = String(it.type || "registration");
    const tid = Number(it.target_id || 0);
    if (t === "proof" && tid > 0) proofRegIds.add(tid);
    out.push({
      uid,
      type: t,
      target_id: tid,
      title: String(it.title || "Notification"),
      subtitle: String(it.subtitle || ""),
      badge: String(it.badge || ""),
      time_ago: String(it.time_ago || ""),
      unseen: !seen.has(uid)
    });
  }

  // Include pending registrations from d.recent (deduped against learners who already have a pending receipt item)
  let addedPendingRegs = 0;
  for (const r of (Array.isArray(livePendingRegs) ? livePendingRegs : [])) {
    if (!r) continue;
    const rid = Number(r.id || 0);
    if (rid > 0 && proofRegIds.has(rid)) continue;
    const uid = "reg-" + (rid > 0 ? String(rid) : String(r.ref_code || addedPendingRegs));
    const who = String(r.full_name || r.ref_code || "Pending Learner");
    const coursePart = String(r.belt_label || r.belt || "Course") + (r.batch ? (" · " + r.batch) : "");
    const amtPart = r.amount_display ? (" · " + r.amount_display) : "";
    out.push({
      uid,
      type: "registration",
      target_id: rid,
      title: who,
      subtitle: "Pending Registration · " + coursePart + amtPart,
      badge: "Pending Review",
      time_ago: String(r.time_ago || ""),
      unseen: !seen.has(uid)
    });
    addedPendingRegs++;
  }

  // Fallback summary if pending_count > 0 but older pending rows fell outside the recent slice
  if (livePendingRegTotal > 0 && addedPendingRegs === 0 && proofRegIds.size === 0) {
    const uid = "reg-queue-" + livePendingRegTotal;
    out.push({
      uid,
      type: "registration",
      target_id: 0,
      title: livePendingRegTotal === 1 ? "1 Pending Registration" : (livePendingRegTotal + " Pending Registrations"),
      subtitle: "Awaiting payment verification or confirmation in Registrations.",
      badge: "Review",
      time_ago: "Active",
      unseen: !seen.has(uid)
    });
  }

  return out;
}

function getUnseenNotifCount() {
  return getMergedNotifItems().reduce((acc, it) => acc + (it.unseen ? 1 : 0), 0);
}

function hideNotifPanel(notifyShell, immediate) {
  const wasOpen = notifPanelOpen;
  notifPanelOpen = false;
  if (notifHideTimer) {
    clearTimeout(notifHideTimer);
    notifHideTimer = null;
  }
  if (notifPanelView) {
    if (immediate || !wasOpen || !notifPanelReady || notifPanelView.webContents.isDestroyed()) {
      try { notifPanelView.setVisible(false); } catch (_) {}
    } else {
      try { notifPanelView.webContents.send("zx-notif-panel-state", { closing: true }); } catch (_) {}
      const targetView = notifPanelView;
      notifHideTimer = setTimeout(() => {
        notifHideTimer = null;
        if (!notifPanelOpen && targetView) {
          try { targetView.setVisible(false); } catch (_) {}
        }
      }, 190);
    }
  }
  if (wasOpen && notifyShell !== false) {
    pushShellState();
  }
}

function pushNotifPanelState(justOpened) {
  if (!notifPanelView || !notifPanelReady) return;
  try {
    if (notifPanelView.webContents.isDestroyed()) return;
    const items = getMergedNotifItems();
    const unseenCount = items.reduce((acc, it) => acc + (it.unseen ? 1 : 0), 0);
    notifPanelLastUsed = Date.now();
    notifPanelView.webContents.send("zx-notif-panel-state", {
      theme: appState.theme === "dark" ? "dark" : "light",
      brandTokens: appState.brandTokens || {},
      items,
      unseenCount,
      focusMute: !!appState.focusMute,
      lastPollAt: lastPollAt || 0,
      counts: {
        regPending: Number(livePendingRegTotal || 0),
        proofsPending: Number(liveProofsPendingTotal || 0),
        chatUnread: Number(liveBadges.chat || 0),
        coachPending: Number(liveBadges.coaching || 0),
        projPending: Number(liveBadges.exams || 0)
      },
      justOpened: !!justOpened
    });
  } catch (_) {}
}

function ensureNotifPanelView() {
  if (notifPanelView || !mainWindow || mainWindow.isDestroyed()) return notifPanelView;
  notifPanelLastUsed = Date.now();
  notifPanelView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      v8CacheOptions: "bypassHeatCheck"
    }
  });
  notifPanelView.setBackgroundColor("#00000000");
  notifPanelView.setVisible(false);
  notifPanelView.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  notifPanelView.webContents.on("will-navigate", (ev) => ev.preventDefault());
  attachShortcuts(notifPanelView.webContents);
  notifPanelView.webContents.once("did-finish-load", () => {
    try { notifPanelView.webContents.setZoomFactor(appState.zoomFactor || 1.0); } catch (_) {}
    if (!notifPanelReady) {
      notifPanelReady = true;
      if (notifPanelOpen) openNotifPanel(notifPanelAnchor);
    }
  });
  mainWindow.contentView.addChildView(notifPanelView);
  notifPanelView.webContents.loadFile(path.join(__dirname, "notif-panel.html")).catch(() => {});
  return notifPanelView;
}

function computeNotifPanelBounds() {
  const [cw, ch] = mainWindow.getContentSize();
  const topY = mainWindow.isFullScreen() ? 0 : TOPBAR_HEIGHT;
  const contentRect = getContentRect();
  const zoom = appState.zoomFactor || 1.0;
  // v3.5.13: Exact 1:1 Vera (.zx-vcmd-drawer) dimensions (440px / 92vw scaled by zoom, zero left shadow gutter)
  const panelW = Math.min(cw, Math.min(Math.round(440 * zoom), Math.round(contentRect.width * 0.92)));
  const panelH = Math.max(320, ch - topY);
  const panelX = Math.max(0, cw - panelW);
  return { x: panelX, y: topY, width: panelW, height: panelH };
}

function repositionNotifPanel() {
  if (!notifPanelOpen || !notifPanelView || !mainWindow || mainWindow.isDestroyed()) return;
  if (settingsOpen || shortcutsOpen || tourOpen) return;
  try {
    mainWindow.contentView.addChildView(notifPanelView);
    notifPanelView.setBounds(computeNotifPanelBounds());
    notifPanelView.setVisible(true);
  } catch (_) {}
}

function setFocusMuteState(nextMuted, showToast) {
  appState.focusMute = !!nextMuted;
  broadcastChatAlertsToTabs(appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute);
  saveAppState();
  if (typeof trayRebuildFn === "function") trayRebuildFn();
  pushNotifPanelState(false);
  pushShellState();
  if (showToast !== false) {
    sendHudToast(appState.focusMute ? "Focus Mute ON — chimes & pop-ups silenced" : "Focus Mute OFF — live alerts resumed");
  }
}

function openNotifPanel(anchor) {
  if (!mainWindow || mainWindow.isDestroyed() || tourOpen) {
    hideNotifPanel(true);
    return;
  }
  if (settingsOpen || shortcutsOpen) {
    settingsOpen = false;
    shortcutsOpen = false;
    updateAllViewBounds();
  }
  hideSplitTip();
  hideSplitMenu(false);
  // Mutual exclusion across all 3 right-edge drawers (Notifications, Live Chat, Vera)
  if (chatDrawerOpen) hideChatDrawer(false, true);
  closeVeraInActiveTab();
  if (notifHideTimer) { clearTimeout(notifHideTimer); notifHideTimer = null; }
  if (anchor && typeof anchor === "object") notifPanelAnchor = anchor;
  notifPanelOpen = true;
  const view = ensureNotifPanelView();
  if (!view || !notifPanelReady) {
    pushShellState();
    return;
  }
  try { mainWindow.contentView.addChildView(view); } catch (_) {}
  view.setBounds(computeNotifPanelBounds());
  notifPanelLastUsed = Date.now();
  notifOpenedAt = Date.now();
  view.setVisible(true);
  pushNotifPanelState(true);
  try { view.webContents.focus(); } catch (_) {}
  pushShellState();
  if (hasAuthenticatedSession && Date.now() - lastPollAt > 8000) {
    pollLmsNotifications();
  }
}

function toggleNotifPanel(anchor) {
  if (notifPanelOpen) hideNotifPanel(true);
  else openNotifPanel(anchor || null);
}

function isTrustedNotifPanelEvent(ev) {
  try {
    if (!ev || !ev.sender || ev.sender.isDestroyed()) return false;
    if (!notifPanelView || !notifPanelView.webContents || notifPanelView.webContents.isDestroyed() || ev.sender !== notifPanelView.webContents) return false;
    const frameUrl = (ev.senderFrame && ev.senderFrame.url) ? String(ev.senderFrame.url) : String(ev.sender.getURL() || "");
    const pathname = getTrustedLocalFilePathname(frameUrl);
    return !!pathname && pathname.endsWith("/notif-panel.html");
  } catch (_) {
    return false;
  }
}

function closeVeraInActiveTab() {
  const closeJs = '(function(){if(typeof window.zxCloseVera==="function"){window.zxCloseVera(true);return;}var o1=document.getElementById("zx-vcmd-ov");if(o1){o1.classList.remove("is-open","is-closing");o1.setAttribute("aria-hidden","true");}var o2=document.getElementById("zxm-ops-copilot-sheet");if(o2)o2.classList.remove("is-open");})()';
  const targets = [getActiveEntry()];
  if (splitTab && splitTab !== activeTab && tabPool.has(splitTab)) {
    targets.push(tabPool.get(splitTab));
  }
  for (const entry of targets) {
    if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
      entry.veraOpen = false;
      try { entry.view.webContents.executeJavaScript(closeJs, false).catch(() => {}); } catch (_) {}
    }
  }
}

const CHAT_DRAWER_HEADER_HEIGHT = 60;

function buildChatDrawerCss() {
  return `
    html.zx-chat-popout.zx-chat-drawer-mode,
    html.zx-chat-popout.zx-chat-drawer-mode body {
      height: 100% !important;
      max-height: 100vh !important;
      overflow: hidden !important;
      margin: 0 !important;
      padding: 0 !important;
      background: transparent !important;
    }
    html.zx-chat-popout.zx-chat-drawer-mode body {
      padding-left: 0 !important;
      box-sizing: border-box !important;
    }
    html.zx-chat-popout.zx-chat-drawer-mode body.wp-admin #wpwrap {
      position: relative !important;
      height: 100vh !important;
      min-height: 0 !important;
      width: 100% !important;
      margin: 0 !important;
      padding-top: ${CHAT_DRAWER_HEADER_HEIGHT}px !important;
      box-sizing: border-box !important;
      border-radius: 16px 0 0 16px !important;
      border-left: 1px solid #dbe4ef !important;
      background: #f4f7fa !important;
      box-shadow: none !important;
      overflow: hidden !important;
      transform: translateX(100%);
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      will-change: transform;
    }
    html.zx-chat-popout.zx-chat-drawer-mode[data-zx-theme="dark"] body.wp-admin #wpwrap {
      background: #0c1b24 !important;
      border-left-color: rgba(148, 163, 184, 0.18) !important;
      box-shadow: none !important;
    }
    html.zx-chat-popout.zx-chat-drawer-mode.is-drawer-open body.wp-admin #wpwrap {
      transform: translateX(0) !important;
    }
    html.zx-chat-popout.zx-chat-drawer-mode.is-drawer-closing body.wp-admin #wpwrap {
      transform: translateX(100%) !important;
      transition: transform 0.18s cubic-bezier(0.4, 0, 1, 1) !important;
    }
    html.zx-chat-drawer-offline {
      background: transparent !important;
      overflow: hidden !important;
    }
    html.zx-chat-drawer-offline body {
      height: 100vh !important;
      overflow-y: auto !important;
      border-radius: 16px 0 0 16px !important;
      border-left: 1px solid #dbe4ef !important;
      box-shadow: none !important;
      transform: translateX(100%);
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      will-change: transform;
    }
    html.zx-chat-drawer-offline[data-zx-theme="dark"] body {
      border-left-color: rgba(148, 163, 184, 0.18) !important;
    }
    html.zx-chat-drawer-offline.is-drawer-open body {
      transform: translateX(0) !important;
    }
    html.zx-chat-drawer-offline.is-drawer-closing body {
      transform: translateX(100%) !important;
      transition: transform 0.18s cubic-bezier(0.4, 0, 1, 1) !important;
    }
    @media (prefers-reduced-motion: reduce) {
      html.zx-chat-popout.zx-chat-drawer-mode body.wp-admin #wpwrap,
      html.zx-chat-drawer-offline body { transition: none !important; }
    }
    html.zx-chat-popout.zx-chat-drawer-mode #wpcontent,
    html.zx-chat-popout.zx-chat-drawer-mode #wpbody,
    html.zx-chat-popout.zx-chat-drawer-mode #wpbody-content {
      height: 100% !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      box-sizing: border-box !important;
    }
    html.zx-chat-popout.zx-chat-drawer-mode .zx-chat-popout-wrap {
      height: calc(100vh - ${CHAT_DRAWER_HEADER_HEIGHT}px) !important;
      min-height: 0 !important;
      overflow: hidden !important;
      display: flex !important;
      flex-direction: column !important;
    }
    #zxd-chat-drawer-bar {
      position: absolute !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      height: ${CHAT_DRAWER_HEADER_HEIGHT}px !important;
      padding: 12px 15px 12px 16px !important;
      background: #ffffff !important;
      border-bottom: 1px solid #e2e8f0 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
      box-sizing: border-box !important;
      z-index: 2147483640 !important;
      user-select: none !important;
      font-family: "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif !important;
    }
    html[data-zx-theme="dark"] #zxd-chat-drawer-bar {
      background: #122330 !important;
      border-bottom-color: #21384a !important;
    }
    .zxd-cd-l { display: flex !important; align-items: center !important; gap: 10px !important; min-width: 0 !important; flex: 1 !important; }
    .zxd-cd-ico {
      width: 36px !important; height: 36px !important; min-width: 36px !important; border-radius: 11px !important;
      background: linear-gradient(145deg, var(--zx-g-soft-bg, #f0fbfe) 0%, #eef2ff 100%) !important;
      border: 1.5px solid rgba(var(--zx-g-primary-rgb, 21, 189, 211), 0.48) !important;
      box-shadow: 0 2px 8px rgba(12, 27, 36, 0.06) !important;
      color: var(--zx-g-soft-txt, #0369a1) !important;
      display: inline-flex !important; align-items: center !important; justify-content: center !important; flex-shrink: 0 !important;
    }
    html[data-zx-theme="dark"] .zxd-cd-ico {
      background: linear-gradient(145deg, #172a44 0%, #0b1626 100%) !important;
      border-color: #264060 !important;
      color: var(--zx-g-dark-txt, #67e8f9) !important;
    }
    .zxd-cd-txt { min-width: 0 !important; display: flex !important; flex-direction: column !important; gap: 1px !important; }
    .zxd-cd-trow { display: flex !important; align-items: center !important; gap: 7px !important; }
    .zxd-cd-title { font-size: 15px !important; font-weight: 800 !important; letter-spacing: -0.015em !important; color: #0c1b24 !important; line-height: 1.2 !important; }
    html[data-zx-theme="dark"] .zxd-cd-title { color: #f8fafc !important; }
    .zxd-cd-live {
      display: inline-flex !important; align-items: center !important; gap: 4.5px !important;
      height: 20px !important; padding: 0 7.5px !important; border-radius: 999px !important;
      background: #ecfdf5 !important; border: 1px solid #a7f3d0 !important; color: #047857 !important;
      font-size: 10.5px !important; font-weight: 800 !important; line-height: 1 !important;
    }
    .zxd-cd-live i { width: 6px !important; height: 6px !important; border-radius: 50% !important; background: #10b981 !important; display: inline-block !important; }
    html[data-zx-theme="dark"] .zxd-cd-live {
      background: rgba(16, 185, 129, 0.18) !important; border-color: rgba(52, 211, 153, 0.38) !important; color: #6ee7b7 !important;
    }
    .zxd-cd-sub { font-size: 11.4px !important; font-weight: 500 !important; color: #64748b !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
    html[data-zx-theme="dark"] .zxd-cd-sub { color: #94a3b8 !important; }
    .zxd-cd-r { display: inline-flex !important; align-items: center !important; gap: 7px !important; flex-shrink: 0 !important; }
    .zxd-cd-useg {
      display: inline-flex !important; align-items: center !important; height: 34px !important;
      border-radius: 10px !important; background: #f8fafc !important; border: 1px solid #dbe4ef !important; overflow: hidden !important;
    }
    html[data-zx-theme="dark"] .zxd-cd-useg { background: #162b3b !important; border-color: #2b475d !important; }
    .zxd-cd-ubtn {
      height: 32px !important; min-width: 33px !important; padding: 0 9px !important; border: none !important;
      border-right: 1px solid #e6edf5 !important; background: transparent !important; color: #334155 !important;
      font-family: inherit !important; font-size: 11.4px !important; font-weight: 700 !important;
      cursor: pointer !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 5px !important;
      transition: background-color 0.13s ease, color 0.13s ease !important;
    }
    .zxd-cd-ubtn.is-ico { padding: 0 !important; width: 33px !important; }
    .zxd-cd-ubtn:last-child { border-right: none !important; }
    .zxd-cd-ubtn:hover { background: var(--zx-g-soft-bg, #e6f9fc) !important; color: var(--zx-g-soft-txt, #0369a1) !important; }
    html[data-zx-theme="dark"] .zxd-cd-ubtn { border-right-color: #243c4f !important; color: #cbd5e1 !important; }
    html[data-zx-theme="dark"] .zxd-cd-ubtn:hover { background: var(--zx-g-dark-soft-bg, rgba(var(--zx-g-primary-rgb, 6, 188, 211), 0.2)) !important; color: var(--zx-g-dark-txt, #67e8f9) !important; }
    .zxd-cd-close {
      width: 34px !important; height: 34px !important; border-radius: 50% !important;
      border: 1px solid #dbe4ef !important; background: #f8fafc !important; color: #334155 !important;
      cursor: pointer !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; padding: 0 !important;
      transition: background-color 0.13s ease, border-color 0.13s ease, color 0.13s ease !important;
    }
    .zxd-cd-close:hover { background: #fff1f2 !important; border-color: #fda4af !important; color: #be123c !important; }
    html[data-zx-theme="dark"] .zxd-cd-close { background: #162b3b !important; border-color: #2b475d !important; color: #cbd5e1 !important; }
    html[data-zx-theme="dark"] .zxd-cd-close:hover { background: rgba(244, 63, 94, 0.18) !important; border-color: rgba(251, 113, 133, 0.45) !important; color: #fda4af !important; }
  `;
}

function injectChatDrawerHeaderScript(wc) {
  if (!wc || wc.isDestroyed()) return;
  const m = JSON.stringify(appState.themeMode || appState.theme || "light");
  const r = JSON.stringify(appState.theme === "dark" ? "dark" : "light");
  const ca = (appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute) ? "1" : "0";
  const isOpenNow = !!chatDrawerOpen;
  wc.executeJavaScript(`(function(){
    try {
      var de = document.documentElement;
      de.classList.add("zx-is-electron", "zx-chat-drawer-mode");
      de.setAttribute("data-zx-theme-mode", ${m});
      de.setAttribute("data-zx-theme", ${r});
      de.setAttribute("data-zx-chat-alerts", "${ca}");
      var wrap = document.getElementById("wpwrap") || document.body;
      if (wrap && !document.getElementById("zxd-chat-drawer-bar")) {
        var bar = document.createElement("header");
        bar.id = "zxd-chat-drawer-bar";
        bar.innerHTML =
          '<div class="zxd-cd-l">' +
            '<span class="zxd-cd-ico" aria-hidden="true">' +
              '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>' +
            '</span>' +
            '<div class="zxd-cd-txt">' +
              '<div class="zxd-cd-trow">' +
                '<span class="zxd-cd-title">Live Chat</span>' +
                '<span class="zxd-cd-live"><i aria-hidden="true"></i><span>Live</span></span>' +
              '</div>' +
              '<span class="zxd-cd-sub">Direct, Batch &amp; Team Chat</span>' +
            '</div>' +
          '</div>' +
          '<div class="zxd-cd-r">' +
            '<div class="zxd-cd-useg" role="group" aria-label="Live Chat drawer actions">' +
              '<button type="button" id="zxd-cd-reload" class="zxd-cd-ubtn is-ico" title="Refresh Live Chat" aria-label="Refresh Live Chat">' +
                '<svg width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>' +
              '</button>' +
              '<button type="button" id="zxd-cd-popout" class="zxd-cd-ubtn" title="Detach into standalone floating window" aria-label="Pop out Live Chat">' +
                '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>' +
                '<span>Pop Out</span>' +
              '</button>' +
            '</div>' +
            '<button type="button" id="zxd-cd-close" class="zxd-cd-close" title="Close Live Chat (Esc)" aria-label="Close Live Chat">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
            '</button>' +
          '</div>';
        wrap.insertBefore(bar, wrap.firstChild);
        var bRel = document.getElementById("zxd-cd-reload");
        var bPop = document.getElementById("zxd-cd-popout");
        var bCls = document.getElementById("zxd-cd-close");
        if (bRel) bRel.addEventListener("click", function(){ window.location.reload(); });
        if (bPop) bPop.addEventListener("click", function(){
          if (window.OneZenvarexDesktop && typeof window.OneZenvarexDesktop.openPopoutChat === "function") {
            window.OneZenvarexDesktop.openPopoutChat({ detach: true, url: window.location.href });
          }
        });
        if (bCls) bCls.addEventListener("click", function(){
          if (window.OneZenvarexDesktop && typeof window.OneZenvarexDesktop.closeChatDrawer === "function") {
            window.OneZenvarexDesktop.closeChatDrawer();
          }
        });
      }
      if (${isOpenNow}) {
        de.classList.remove("is-drawer-closing");
        void de.offsetWidth;
        requestAnimationFrame(function(){ de.classList.add("is-drawer-open"); });
      }
      window.dispatchEvent(new Event("resize"));
      setTimeout(function(){ window.dispatchEvent(new Event("resize")); }, 120);
    } catch (_) {}
  })()`, false).catch(() => {});
}

function ensureChatDrawerView(overrideUrl) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const targetUrl = (typeof overrideUrl === "string" && isPrimarySiteUrl(overrideUrl))
    ? overrideUrl
    : (ROUTES.chat + "&zx_popout=1");
  if (chatDrawerView) {
    if (typeof overrideUrl === "string" && isPrimarySiteUrl(overrideUrl) && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed()) {
      const curU = chatDrawerView.webContents.getURL() || "";
      if (curU !== targetUrl) {
        chatDrawerView.webContents.loadURL(targetUrl).catch(() => {});
      }
    }
    return chatDrawerView;
  }
  chatDrawerLastUsed = Date.now();
  chatDrawerView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      session: getActiveSession(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: true,
      v8CacheOptions: "bypassHeatCheck"
    }
  });
  chatDrawerView.setBackgroundColor("#00000000");
  chatDrawerView.setVisible(false);
  const wc = chatDrawerView.webContents;
  if (!baseUserAgent) baseUserAgent = wc.getUserAgent();
  wc.setUserAgent(getEffectiveUserAgent());
  attachShortcuts(wc);
  wc.on("context-menu", (_event, params) => {
    buildWebContentsContextMenu(wc, params, { win: mainWindow, tabKey: "chat" });
  });
  wc.on("will-navigate", (event, url) => {
    if (!url || url.startsWith("file://")) return;
    if (!isInAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });
  wc.on("did-fail-load", (_ev, errorCode, _desc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL && validatedURL.startsWith("file://")) return;
    wc.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
  });
  wc.setWindowOpenHandler(({ url: nextUrl }) => {
    if (!nextUrl) return { action: "deny" };
    if (isZenvarexAdminUrl(nextUrl) && nextUrl.includes("page=zenvarex-chat") && !nextUrl.includes("zx_popout=1")) {
      hideChatDrawer(false, true);
      showAndFocusMain();
      handleRouteKey("chat");
      return { action: "deny" };
    }
    if (/^https?:\/\//i.test(nextUrl)) {
      shell.openExternal(nextUrl).catch(() => {});
    }
    return { action: "deny" };
  });
  wc.on("dom-ready", () => {
    chatDrawerReady = true;
    try { wc.setZoomFactor(appState.zoomFactor || 1.0); } catch (_) {}
    const curUrl = wc.getURL() || "";
    const cssJobs = [];
    if (isZenvarexAdminUrl(curUrl)) {
      const baseCss = appState.cleanAppMode ? CLEAN_DESKTOP_CSS : ELECTRON_HIDE_THEME_BTN_CSS;
      cssJobs.push(wc.insertCSS(baseCss, { cssOrigin: "author" }).catch(() => {}));
    }
    cssJobs.push(wc.insertCSS(buildChatDrawerCss(), { cssOrigin: "author" }).catch(() => {}));
    Promise.all(cssJobs).then(() => {
      if (!chatDrawerView || wc.isDestroyed()) return;
      if (isPrimarySiteUrl(curUrl)) {
        injectChatDrawerHeaderScript(wc);
      } else {
        const openNow = !!chatDrawerOpen;
        wc.executeJavaScript(`(function(){try{var d=document.documentElement;d.classList.add("zx-chat-drawer-offline");d.classList.remove("is-drawer-open","is-drawer-closing");void d.offsetWidth;if(${openNow ? "true" : "false"}){requestAnimationFrame(function(){d.classList.add("is-drawer-open");});}}catch(_){}})()`, false).catch(() => {});
      }
    }).catch(() => {});
  });
  wc.on("render-process-gone", (_ev, details) => {
    if (isQuitting || !details || details.reason === "clean-exit" || !chatDrawerView || wc.isDestroyed()) return;
    if (canAutoRecoverCrash("drawer:chat")) {
      wc.loadURL(wc.getURL() || targetUrl).catch(() => {});
    }
  });
  mainWindow.contentView.addChildView(chatDrawerView);
  chatDrawerView.setBounds(computeNotifPanelBounds());
  wc.loadURL(targetUrl).catch(() => {});
  return chatDrawerView;
}

function repositionChatDrawer() {
  if (!chatDrawerOpen || !chatDrawerView || !mainWindow || mainWindow.isDestroyed()) return;
  if (settingsOpen || shortcutsOpen || tourOpen) return;
  try {
    mainWindow.contentView.addChildView(chatDrawerView);
    chatDrawerView.setBounds(computeNotifPanelBounds());
    chatDrawerView.setVisible(true);
  } catch (_) {}
}

function destroyChatDrawerView() {
  if (chatDrawerHideTimer) {
    clearTimeout(chatDrawerHideTimer);
    chatDrawerHideTimer = null;
  }
  chatDrawerOpen = false;
  if (chatDrawerView) {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.contentView.removeChildView(chatDrawerView); } catch (_) {}
    try { if (chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed()) chatDrawerView.webContents.close(); } catch (_) {}
    chatDrawerView = null;
  }
  chatDrawerReady = false;
}

function destroyPopoutChatWindow() {
  if (popoutChatWindow && !popoutChatWindow.isDestroyed()) {
    try { popOutWindows.delete(popoutChatWindow); } catch (_) {}
    try { popoutChatWindow.destroy(); } catch (_) {}
  }
  popoutChatWindow = null;
}

function hideChatDrawer(notifyShell, immediate) {
  const wasOpen = chatDrawerOpen;
  chatDrawerOpen = false;
  if (chatDrawerHideTimer) {
    clearTimeout(chatDrawerHideTimer);
    chatDrawerHideTimer = null;
  }
  if (chatDrawerView) {
    const targetView = chatDrawerView;
    const wc = targetView.webContents;
    if (wc && !wc.isDestroyed()) {
      try { wc.setBackgroundThrottling(true); } catch (_) {}
    }
    if (immediate || !wasOpen || !chatDrawerReady || !wc || wc.isDestroyed()) {
      try { targetView.setVisible(false); } catch (_) {}
      if (wc && !wc.isDestroyed()) {
        wc.executeJavaScript('try{document.documentElement.classList.remove("is-drawer-open","is-drawer-closing");}catch(_){}', false).catch(() => {});
      }
    } else {
      wc.executeJavaScript('try{var d=document.documentElement;d.classList.remove("is-drawer-open");d.classList.add("is-drawer-closing");}catch(_){}', false).catch(() => {});
      chatDrawerHideTimer = setTimeout(() => {
        chatDrawerHideTimer = null;
        if (!chatDrawerOpen && targetView) {
          try { targetView.setVisible(false); } catch (_) {}
        }
      }, 190);
    }
  }
  if (wasOpen && notifyShell !== false) {
    pushShellState();
  }
}

function openChatDrawer(opts) {
  const o = (opts && typeof opts === "object") ? opts : {};
  if (!mainWindow || mainWindow.isDestroyed() || tourOpen) {
    hideChatDrawer(true, true);
    return;
  }
  if (settingsOpen || shortcutsOpen) {
    settingsOpen = false;
    shortcutsOpen = false;
    updateAllViewBounds();
  }
  hideSplitTip();
  hideSplitMenu(false);
  if (notifPanelOpen) hideNotifPanel(false, true);
  closeVeraInActiveTab();
  // Enforce strict single-instance Live Chat across Drawer, Pop-Out, and Split View
  if (splitTab === "chat") {
    if (findBarOpen && findTargetTab === splitTab) closeFindBar(false);
    splitTab = "";
    appState.splitTab = "";
    focusedSplitPane = "left";
    updateAllViewBounds();
    saveAppState();
  }
  if (popoutChatWindow && !popoutChatWindow.isDestroyed()) {
    destroyPopoutChatWindow();
  }
  if (chatDrawerHideTimer) {
    clearTimeout(chatDrawerHideTimer);
    chatDrawerHideTimer = null;
  }
  let targetUrl = "";
  if (typeof o.url === "string" && isPrimarySiteUrl(o.url)) {
    targetUrl = o.url;
  } else if (o.mode || Number(o.regId || 0) > 0) {
    targetUrl = ROUTES.chat + "&zx_popout=1";
    if (o.mode && ["direct", "batches", "team"].includes(String(o.mode))) {
      targetUrl += "&zx_cmode=" + encodeURIComponent(String(o.mode));
    }
    if (Number(o.regId || 0) > 0) {
      targetUrl += "&reg_id=" + encodeURIComponent(String(Number(o.regId)));
    }
  }
  chatDrawerOpen = true;
  const view = ensureChatDrawerView(targetUrl || null);
  if (!view) {
    chatDrawerOpen = false;
    pushShellState();
    return;
  }
  try { mainWindow.contentView.addChildView(view); } catch (_) {}
  view.setBounds(computeNotifPanelBounds());
  chatDrawerLastUsed = Date.now();
  const wc = view.webContents;
  if (wc && !wc.isDestroyed()) {
    try { wc.setBackgroundThrottling(false); } catch (_) {}
  }
  if (chatDrawerReady && wc && !wc.isDestroyed()) {
    wc.executeJavaScript('(function(){try{var d=document.documentElement;d.classList.remove("is-drawer-open","is-drawer-closing");void d.offsetWidth;}catch(_){}})()', false)
      .catch(() => {})
      .finally(() => {
        if (!chatDrawerOpen || chatDrawerView !== view) return;
        try { view.setVisible(true); } catch (_) {}
        if (wc && !wc.isDestroyed()) {
          wc.executeJavaScript('(function(){try{var d=document.documentElement;requestAnimationFrame(function(){d.classList.add("is-drawer-open");});window.dispatchEvent(new Event("resize"));}catch(_){}})()', false).catch(() => {});
          try { wc.focus(); } catch (_) {}
        }
      });
  } else {
    view.setVisible(true);
    try { if (wc && !wc.isDestroyed()) wc.focus(); } catch (_) {}
  }
  pushShellState();
}

function prewarmChatDrawerInBackground() {
  if (!hasAuthenticatedSession || isQuitting || splitDragActive) return;
  if (chatDrawerView) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (net && typeof net.isOnline === "function" && !net.isOnline()) return;
  ensureChatDrawerView(null);
}

function resetTransientSplitUI(notifyShell) {
  hideSplitTip();
  const menuWasOpen = splitMenuOpen;
  hideSplitMenu(false);
  const notifWasOpen = notifPanelOpen;
  hideNotifPanel(false, true);
  const chatWasOpen = chatDrawerOpen;
  hideChatDrawer(false, true);
  const dragWasActive = splitDragActive;
  endSplitDrag(notifyShell !== false);
  if ((menuWasOpen || notifWasOpen || chatWasOpen) && !dragWasActive && notifyShell !== false) {
    pushShellState();
  }
}

function pushSplitMenuState(justOpened) {
  if (!splitMenuView || !splitMenuReady) return;
  try {
    if (splitMenuView.webContents.isDestroyed()) return;
    const warmTabs = [];
    for (const [k, e] of tabPool.entries()) {
      if (e && e.ready) warmTabs.push(k);
    }
    splitMenuView.webContents.send("zx-split-menu-state", {
      theme: appState.theme === "dark" ? "dark" : "light",
      activeRoute: activeTab,
      splitRoute: splitTab || "",
      warmTabs,
      badges: liveBadges,
      justOpened: !!justOpened
    });
  } catch (_) {}
}

function ensureSplitMenuView() {
  if (splitMenuView || !mainWindow || mainWindow.isDestroyed()) return splitMenuView;
  splitMenuLastUsed = Date.now();
  splitMenuView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      v8CacheOptions: "bypassHeatCheck"
    }
  });
  splitMenuView.setBackgroundColor("#00000000");
  splitMenuView.setVisible(false);
  splitMenuView.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  splitMenuView.webContents.on("will-navigate", (ev) => ev.preventDefault());
  splitMenuView.webContents.once("did-finish-load", () => {
    splitMenuReady = true;
    if (splitMenuOpen && !splitDragActive) {
      openSplitMenu(splitMenuAnchor);
    }
  });
  mainWindow.contentView.addChildView(splitMenuView);
  splitMenuView.webContents.loadFile(path.join(__dirname, "split-menu.html")).catch(() => {});
  return splitMenuView;
}

function openSplitMenu(anchor) {
  if (!mainWindow || mainWindow.isDestroyed() || splitDragActive || settingsOpen || shortcutsOpen) {
    hideSplitMenu(true);
    return;
  }
  const rect = getContentRect();
  const layout = computeSplitLayout(rect);
  if (!layout.active) {
    hideSplitMenu(true);
    return;
  }
  hideSplitTip();
  if (notifPanelOpen) hideNotifPanel(false, true);
  if (chatDrawerOpen) hideChatDrawer(false, true);
  closeVeraInActiveTab();
  splitMenuAnchor = anchor && typeof anchor === "object" ? anchor : splitMenuAnchor;
  splitMenuOpen = true;
  const view = ensureSplitMenuView();
  if (!view || !splitMenuReady) {
    pushShellState();
    return;
  }
  const [cw, ch] = mainWindow.getContentSize();
  const menuW = Math.min(314, Math.max(256, cw - 16));
  const anchorLeft = (splitMenuAnchor && isFinite(Number(splitMenuAnchor.left)))
    ? Math.round(Number(splitMenuAnchor.left)) - 8
    : (layout.headerLeft + 46);
  const topY = layout.headerTop + SPLIT_HEADER_HEIGHT - 2;
  const maxAvailH = Math.max(200, ch - topY - 10);
  const menuH = Math.min(462, maxAvailH);
  const menuX = Math.max(4, Math.min(cw - menuW - 4, anchorLeft));
  const menuY = Math.max(4, Math.min(ch - menuH - 4, topY));
  try { mainWindow.contentView.addChildView(view); } catch (_) {}
  view.setBounds({ x: menuX, y: menuY, width: menuW, height: menuH });
  splitMenuLastUsed = Date.now();
  view.setVisible(true);
  pushSplitMenuState(true);
  try { view.webContents.focus(); } catch (_) {}
  pushShellState();
}

function handleSplitAction(payload) {
  if (!payload || typeof payload !== "object") return;
  const act = String(payload.action || "toggle");
  const reqRoute = typeof payload.routeKey === "string" && ROUTES[payload.routeKey] && payload.routeKey !== "verify" ? payload.routeKey : "";

  if (act === "menu-toggle") {
    if (splitMenuOpen) hideSplitMenu(true);
    else openSplitMenu(payload.anchor || null);
    return;
  }
  if (act === "menu-close") {
    hideSplitMenu(true);
    return;
  }
  if (act === "prep-drag") {
    if (!splitDragActive && !settingsOpen && !shortcutsOpen && !tourOpen) {
      refreshTabThumb(activeTab, 60000);
      if (splitTab && splitTab !== activeTab) refreshTabThumb(splitTab, 60000);
    }
    return;
  }
  if (act === "hover-divider") {
    if (payload.hovering && !splitMenuOpen) {
      showSplitTip();
      ensureSplitResizeView();
    } else {
      hideSplitTip();
    }
    return;
  }
  if (act === "drag-start") {
    hideSplitTip();
    hideSplitMenu(true);
    if (notifPanelOpen) hideNotifPanel(false, true);
    if (chatDrawerOpen) hideChatDrawer(false, true);
    startSplitDrag(payload.mode, reqRoute, payload);
    return;
  }
  if (act === "drag-move") {
    if (splitDragActive && splitDragMode === "resize" && splitResizeLiveShield) {
      updateSplitResizeOverlay(payload.dividerX, payload.clientY, payload.ratio, !!payload.snapped);
    }
    return;
  }
  if (act === "drag-end") {
    hideSplitTip();
    hideSplitMenu(false);
    endSplitDrag(false);
    return;
  }
  if (act === "drop-left") {
    endSplitDrag(false);
    if (reqRoute) switchToTab(reqRoute);
    return;
  }
  if (act === "drop-right") {
    endSplitDrag(false);
    if (!reqRoute) return;
    if (reqRoute === activeTab) {
      if (splitTab && splitTab !== activeTab) {
        handleSplitAction({ action: "swap" });
      } else {
        sendHudToast("Already open in left pane — drag another module to split");
      }
      return;
    }
    handleSplitAction({ action: "open", routeKey: reqRoute });
    return;
  }

  splitDragActive = false;
  splitDragMode = "";
  splitDragSeq++;
  hideSplitResizeOverlay();
  hideSplitTip();
  hideSplitMenu(false);

  if (act === "close") {
    if (splitTab) {
      if (findBarOpen && findTargetTab === splitTab) closeFindBar(false);
      splitTab = "";
      appState.splitTab = "";
      focusedSplitPane = "left";
      updateAllViewBounds();
      pushShellState();
      saveAppState();
      sendHudToast("Closed Split View");
    }
    return;
  }

  if (act === "swap") {
    if (splitTab && splitTab !== activeTab) {
      const oldActive = activeTab;
      activeTab = splitTab;
      splitTab = oldActive;
      lastSplitTab = splitTab;
      appState.splitTab = splitTab;
      appState.lastSplitTab = lastSplitTab;
      focusedSplitPane = (focusedSplitPane === "right") ? "left" : "right";
      const le = tabPool.get(activeTab);
      const re = tabPool.get(splitTab);
      if (le) le.lastUsed = Date.now();
      if (re) re.lastUsed = Date.now();
      updateAllViewBounds();
      pushShellState();
      saveAppState();
      sendHudToast("Swapped Split View panes");
    }
    return;
  }

  if (act === "ratio") {
    const r = Number(payload.ratio);
    const nextRatio = isFinite(r)
      ? clampSplitRatio(r)
      : (appState.splitRatio >= 0.68 ? 0.50 : (appState.splitRatio <= 0.54 ? 0.62 : 0.70));
    appState.splitRatio = nextRatio;
    updateAllViewBounds();
    pushShellState();
    saveAppState();
    sendHudToast(`Split ratio ${Math.round(nextRatio * 100)} / ${Math.round((1 - nextRatio) * 100)}`);
    return;
  }

  if (act === "reload") {
    if (splitTab && tabPool.has(splitTab)) {
      reloadTabByKey(splitTab, !!payload.hard);
      sendHudToast(`Reloading ${ROUTE_TITLES[splitTab] || splitTab}...`);
    }
    return;
  }

  if (act === "toggle" && splitTab && !reqRoute) {
    if (findBarOpen && findTargetTab === splitTab) closeFindBar(false);
    splitTab = "";
    appState.splitTab = "";
    focusedSplitPane = "left";
    updateAllViewBounds();
    pushShellState();
    saveAppState();
    sendHudToast("Closed Split View");
    return;
  }

  if (act === "open" && reqRoute) {
    if (reqRoute === splitTab) {
      pushShellState();
      return;
    }
    if (reqRoute === activeTab && splitTab && splitTab !== activeTab) {
      handleSplitAction({ action: "swap" });
      return;
    }
  }

  let target = reqRoute || lastSplitTab || "chat";
  if (target === activeTab) {
    target = (activeTab === "chat") ? "registrations" : "chat";
  }
  if (!ROUTES[target] || target === "verify") target = "chat";
  if (chatDrawerOpen) hideChatDrawer(false, true);
  if (notifPanelOpen) hideNotifPanel(false, true);
  if (target === "chat" && popoutChatWindow && !popoutChatWindow.isDestroyed()) {
    destroyPopoutChatWindow();
  }
  closeVeraInActiveTab();
  settingsOpen = false;
  shortcutsOpen = false;
  splitTab = target;
  lastSplitTab = target;
  appState.splitTab = target;
  appState.lastSplitTab = target;
  focusedSplitPane = "right";

  ensureSplitResizeView();
  if (!tabPool.has(target)) {
    updateAllViewBounds();
    pushShellState();
    createTabView(target);
  } else {
    const se = tabPool.get(target);
    if (se) se.lastUsed = Date.now();
    updateAllViewBounds();
    pushShellState();
  }
  saveAppState();
  sendHudToast(`Split View: ${ROUTE_TITLES[target] || target}`);
}

function switchProfile(profileId) {
  if (!Object.prototype.hasOwnProperty.call(PROFILES, profileId)) return;
  if (appState.activeProfile === profileId) return;

  clearPrewarmTimers();
  resetTransientSplitUI(false);
  liveNotifItems = [];
  livePendingRegs = [];
  livePendingRegTotal = 0;
  liveProofsPendingTotal = 0;
  liveUpcomingItems = [];
  if (findBarOpen) closeFindBar(false);
  splitTab = "";
  appState.splitTab = "";
  focusedSplitPane = "left";
  settingsOpen = false;
  shortcutsOpen = false;

  destroyChatDrawerView();
  destroyPopoutChatWindow();
  for (const pop of Array.from(popOutWindows)) {
    try { if (pop && !pop.isDestroyed()) pop.destroy(); } catch (_) {}
  }
  popOutWindows.clear();
  tabCrashHistory.clear();
  lmsAjaxNonceCache = { nonce: "", ajaxUrl: "", fetchedAt: 0, profileId: "" };
  for (const [k, entry] of Array.from(tabPool.entries())) {
    destroyTabEntry(k, entry);
  }

  appState.activeProfile = profileId;
  hasAuthenticatedSession = false;
  hasPrewarmedCore = false;
  lastNotifId = 0;
  lastProofId = 0;
  lastChatUnread = -1;
  notifiedUpcomingKeys.clear();
  liveBadges = { home: 0, registrations: 0, chat: 0, exams: 0, coaching: 0 };
  updateTaskbarAndTrayBadges();

  const ses = getActiveSession();
  configureSession(ses);
  try {
    ses.preconnect({ url: `https://${PRIMARY_HOST}`, numSockets: 4 });
  } catch (_) {}

  activeTab = appState.startupRoute === "app" ? "app" : "home";
  createTabView(activeTab);
  if (typeof trayRebuildFn === "function") trayRebuildFn();
  readOfflineSnapshotAsync(profileId).then(() => pushShellState()).catch(() => {});
  collectDiagnostics();
  saveAppState();
  pushShellState();
  sendHudToast(`Workspace: ${getActiveProfileConfig().label}`);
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

function normalizeThemeMode(mode) {
  const m = String(mode || "").toLowerCase();
  if (m === "dark" || m === "system") return m;
  return "light";
}

function resolveThemeFromMode(mode) {
  const m = normalizeThemeMode(mode);
  if (m === "dark") return "dark";
  if (m === "system") return nativeTheme.shouldUseDarkColors ? "dark" : "light";
  return "light";
}


function broadcastChatAlertsToTabs(enabled) {
  const val = enabled ? "1" : "0";
  const js = `(function(){try{document.documentElement.setAttribute("data-zx-chat-alerts","${val}");}catch(_){}})()`;
  for (const [, entry] of tabPool.entries()) {
    if (!entry || !entry.view || entry.view.webContents.isDestroyed()) continue;
    const wc = entry.view.webContents;
    if (isPrimarySiteUrl(wc.getURL() || "")) {
      wc.executeJavaScript(js, false).catch(() => {});
    }
  }
  for (const pop of popOutWindows) {
    if (!pop || pop.isDestroyed() || pop.webContents.isDestroyed()) continue;
    if (isPrimarySiteUrl(pop.webContents.getURL() || "")) {
      pop.webContents.executeJavaScript(js, false).catch(() => {});
    }
  }
  if (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed()) {
    if (isPrimarySiteUrl(chatDrawerView.webContents.getURL() || "")) {
      chatDrawerView.webContents.executeJavaScript(js, false).catch(() => {});
    }
  }
}

function broadcastThemeToTabs(mode, resolved, skipWebContents) {
  const safeMode = JSON.stringify(mode);
  const safeResolved = JSON.stringify(resolved);
  const syncJs = `(function(){
    try {
      var m = ${safeMode}, r = ${safeResolved};
      document.documentElement.setAttribute("data-zx-theme-mode", m);
      document.documentElement.setAttribute("data-zx-theme", r);
      try { localStorage.setItem("zx_theme_mode", m); } catch (_) {}
      if (location.protocol === "https:" || location.protocol === "http:") {
        try { document.cookie = "zx_theme_mode=" + m + ";path=/;max-age=31536000;SameSite=Lax"; } catch (_) {}
      }
      document.querySelectorAll("[data-zx-set-theme]").forEach(function (b) {
        var on = (b.getAttribute("data-zx-set-theme") === m);
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      try { window.dispatchEvent(new CustomEvent("zx-theme-changed", { detail: { mode: m, theme: r } })); } catch (_) {}
    } catch (_) {}
  })()`;
  for (const entry of tabPool.values()) {
    if (!entry || !entry.view || !entry.view.webContents || entry.view.webContents.isDestroyed()) continue;
    if (skipWebContents && entry.view.webContents === skipWebContents) continue;
    try {
      const u = entry.view.webContents.getURL() || "";
      if (isPrimarySiteUrl(u) || (u.startsWith("file://") && u.includes("offline.html"))) {
        entry.view.webContents.executeJavaScript(syncJs, false).catch(() => {});
      }
    } catch (_) {}
  }
  for (const pop of popOutWindows) {
    if (!pop || pop.isDestroyed() || !pop.webContents || pop.webContents.isDestroyed()) continue;
    if (skipWebContents && pop.webContents === skipWebContents) continue;
    try {
      const u = pop.webContents.getURL() || "";
      if (isPrimarySiteUrl(u)) {
        pop.webContents.executeJavaScript(syncJs, false).catch(() => {});
      }
    } catch (_) {}
  }
  if (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed() && (!skipWebContents || chatDrawerView.webContents !== skipWebContents)) {
    try {
      if (isPrimarySiteUrl(chatDrawerView.webContents.getURL() || "")) {
        chatDrawerView.webContents.executeJavaScript(syncJs, false).catch(() => {});
      }
    } catch (_) {}
  }
}

function applyShellTheme(next, modeOverride) {
  const resolved = next === "dark" ? "dark" : "light";
  const nextMode = modeOverride ? normalizeThemeMode(modeOverride) : (appState.themeMode || resolved);
  const changed = (appState.theme !== resolved || appState.themeMode !== nextMode);
  appState.theme = resolved;
  appState.themeMode = nextMode;
  if (!changed) return;

  const bg = resolved === "dark" ? "#0c1b24" : "#f4f7fa";
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.setBackgroundColor(bg); } catch (_) {}
  }
  for (const entry of tabPool.values()) {
    if (entry && entry.view) {
      try { entry.view.setBackgroundColor(bg); } catch (_) {}
    }
  }
  for (const pop of popOutWindows) {
    if (pop && !pop.isDestroyed()) {
      try { pop.setBackgroundColor(bg); } catch (_) {}
    }
  }
  if (quickVeraWindow && !quickVeraWindow.isDestroyed() && quickVeraWindow.isVisible()) {
    sendQuickVeraInit(false);
  }
  if (splitMenuOpen) {
    pushSplitMenuState(false);
  }
  if (notifPanelOpen) {
    pushNotifPanelState(false);
  }
  pushShellState();
  saveAppState();
}

async function setAppThemeMode(mode, broadcastToTabs, showToast, skipWebContents) {
  const cleanMode = normalizeThemeMode(mode);
  const resolved = resolveThemeFromMode(cleanMode);

  try {
    writingThemeCookieUntil = Date.now() + 900;
    await getActiveSession().cookies.set({
      url: `https://${PRIMARY_HOST}/`,
      name: "zx_theme_mode",
      value: cleanMode,
      path: "/",
      sameSite: "lax",
      expirationDate: Math.floor(Date.now() / 1000) + 31536000
    });
  } catch (_) {}

  applyShellTheme(resolved, cleanMode);

  if (broadcastToTabs !== false) {
    broadcastThemeToTabs(cleanMode, resolved, skipWebContents || null);
  }

  if (showToast) {
    const label = cleanMode === "system"
      ? `Theme: System (${resolved === "dark" ? "Dark" : "Light"})`
      : (resolved === "dark" ? "Dark Mode" : "Light Mode");
    sendHudToast(label);
  }
}

function toggleAppTheme(useSystem) {
  if (useSystem) {
    setAppThemeMode("system", true, true);
    return;
  }
  const next = appState.theme === "dark" ? "light" : "dark";
  setAppThemeMode(next, true, true);
}

async function syncThemeFromCookies() {
  try {
    const list = await getActiveSession().cookies.get({
      url: `https://${PRIMARY_HOST}`,
      name: "zx_theme_mode"
    });
    if (list && list.length > 0 && list[0].value) {
      const m = normalizeThemeMode(list[0].value);
      const r = resolveThemeFromMode(m);
      applyShellTheme(r, m);
      return;
    }
    const fallbackMode = normalizeThemeMode(appState.themeMode || appState.theme || "light");
    setAppThemeMode(fallbackMode, false, false);
  } catch (_) {}
}


// Pure-JS 32x32 RGBA Taskbar Overlay Badge Renderer (zero native canvas dependencies)
const BADGE_DIGITS = {
  "0": ["01110","10001","10001","10001","10001","10001","01110"],
  "1": ["00100","01100","00100","00100","00100","00100","01110"],
  "2": ["01110","10001","00001","00110","01000","10000","11111"],
  "3": ["01110","10001","00001","00110","00001","10001","01110"],
  "4": ["00010","00110","01010","10010","11111","00010","00010"],
  "5": ["11111","10000","11110","00001","00001","10001","01110"],
  "6": ["01110","10000","11110","10001","10001","10001","01110"],
  "7": ["11111","00001","00010","00100","01000","01000","01000"],
  "8": ["01110","10001","10001","01110","10001","10001","01110"],
  "9": ["01110","10001","10001","01111","00001","00010","01100"],
  "+": ["00000","00100","00100","11111","00100","00100","00000"]
};

function createTaskbarBadgeImage(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n <= 0) return null;
  const size = 32;
  const buf = Buffer.alloc(size * size * 4, 0);
  const cx = 15.5, cy = 15.5, rOuter = 14.8, rInner = 13.0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= rOuter) {
        const idx = (y * size + x) * 4;
        if (dist > rInner) {
          // Crisp dark navy ring
          buf[idx] = 12; buf[idx + 1] = 27; buf[idx + 2] = 36; buf[idx + 3] = 255;
        } else {
          // Executive amber-rose alert fill (#e11d48 BGRA -> B=72, G=29, R=225)
          buf[idx] = 72; buf[idx + 1] = 29; buf[idx + 2] = 225; buf[idx + 3] = 255;
        }
      }
    }
  }

  const text = n > 99 ? "99+" : String(n);
  const scale = text.length >= 3 ? 1 : 2;
  const charW = 5 * scale;
  const charH = 7 * scale;
  const gap = scale === 2 ? 2 : 1;
  const totalW = text.length * charW + (text.length - 1) * gap;
  let ox = Math.floor((size - totalW) / 2);
  const oy = Math.floor((size - charH) / 2);

  for (const ch of text) {
    const grid = BADGE_DIGITS[ch];
    if (grid) {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (grid[r][c] === "1") {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                const px = ox + c * scale + sx;
                const py = oy + r * scale + sy;
                if (px >= 0 && px < size && py >= 0 && py < size) {
                  const idx = (py * size + px) * 4;
                  buf[idx] = 255; buf[idx + 1] = 255; buf[idx + 2] = 255; buf[idx + 3] = 255;
                }
              }
            }
          }
        }
      }
    }
    ox += charW + gap;
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function updateTaskbarAndTrayBadges() {
  const total = Number(liveBadges.home || 0);
  if (tray) {
    const parts = [];
    if (liveBadges.registrations > 0) parts.push(`${liveBadges.registrations} pending`);
    if (liveBadges.chat > 0) parts.push(`${liveBadges.chat} chat`);
    if (liveBadges.exams > 0) parts.push(`${liveBadges.exams} review`);
    if (liveBadges.coaching > 0) parts.push(`${liveBadges.coaching} coaching`);
    tray.setToolTip(parts.length ? `One Zenvarex — ${parts.join(" · ")}` : "One Zenvarex — All Queues Clear");
  }
  if (process.platform === "win32" && mainWindow && !mainWindow.isDestroyed()) {
    try {
      if (total > 0) {
        const img = createTaskbarBadgeImage(total);
        mainWindow.setOverlayIcon(img, `${total} action item${total === 1 ? "" : "s"} needing attention`);
      } else {
        mainWindow.setOverlayIcon(null, "");
      }
    } catch (_) {}
  } else if (process.platform === "darwin" && app.dock && typeof app.dock.setBadge === "function") {
    try {
      app.dock.setBadge(total > 0 ? (total > 99 ? "99+" : String(total)) : "");
    } catch (_) {}
  }
}

function applyLoginItemSettings() {
  if (!app.isPackaged) return;
  try {
    if (process.platform === "win32") {
      app.setLoginItemSettings({
        openAtLogin: !!appState.launchAtLogin,
        path: process.execPath,
        args: appState.startMinimizedToTray ? ["--hidden"] : []
      });
    } else if (process.platform === "darwin") {
      app.setLoginItemSettings({
        openAtLogin: !!appState.launchAtLogin,
        openAsHidden: !!appState.startMinimizedToTray
      });
    }
  } catch (_) {}
}

function configureWindowsJumpList() {
  if (process.platform !== "win32") return;
  try {
    const exe = process.execPath;
    app.setJumpList([
      {
        type: "tasks",
        items: [
          {
            type: "task",
            title: "Pending Registrations",
            description: "Jump straight to Pending Registrations & Proofs",
            program: exe,
            args: "--route=registrations",
            iconPath: exe,
            iconIndex: 0
          },
          {
            type: "task",
            title: "Learner Live Chat",
            description: "Open Learner Live Chat Inbox",
            program: exe,
            args: "--route=chat",
            iconPath: exe,
            iconIndex: 0
          },
          {
            type: "task",
            title: "Attendance & Schedules",
            description: "Open Attendance Tracker & Live Schedules",
            program: exe,
            args: "--route=attendance",
            iconPath: exe,
            iconIndex: 0
          },
          {
            type: "task",
            title: "Master Schedule Radar",
            description: "Open 7-Day Facilitator Master Schedule",
            program: exe,
            args: "--route=master-schedule",
            iconPath: exe,
            iconIndex: 0
          }
        ]
      }
    ]);
  } catch (_) {}
}

function getOfflineSnapshotPath(profileId) {
  const safeId = String(profileId || appState.activeProfile || "primary").replace(/[^a-z0-9_-]/gi, "");
  return path.join(app.getPath("userData"), `offline-snapshot-${safeId || "primary"}.bin`);
}

function copyTextToClipboard(text) {
  try {
    const res = clipboard.writeText(String(text || ""));
    if (res && typeof res.catch === "function") res.catch(() => {});
  } catch (_) {}
}

async function isSafeStorageReadyAsync() {
  try {
    if (!safeStorage) {
      safeStorageAvailableFlag = false;
      return false;
    }
    if (typeof safeStorage.isAsyncEncryptionAvailable === "function") {
      const ok = !!(await safeStorage.isAsyncEncryptionAvailable());
      safeStorageAvailableFlag = ok;
      return ok;
    }
    if (typeof safeStorage.isEncryptionAvailable === "function") {
      const ok = !!safeStorage.isEncryptionAvailable();
      safeStorageAvailableFlag = ok;
      return ok;
    }
  } catch (_) {}
  safeStorageAvailableFlag = false;
  return false;
}

async function readOfflineSnapshotAsync(profileId) {
  const filePath = getOfflineSnapshotPath(profileId);
  const encReady = await isSafeStorageReadyAsync();
  if (!fs.existsSync(filePath)) {
    offlineSnapshotMeta = { available: false, encrypted: encReady, savedAt: "" };
    return null;
  }
  try {
    const rawBuf = await fs.promises.readFile(filePath);
    let jsonStr = "";
    let wasEncrypted = false;
    if (rawBuf.length > 4 && rawBuf.subarray(0, 4).toString("ascii") === "ZXE1") {
      if (!encReady) return null;
      const cipherBuf = rawBuf.subarray(4);
      if (typeof safeStorage.decryptStringAsync === "function") {
        const decRes = await safeStorage.decryptStringAsync(cipherBuf);
        jsonStr = (decRes && typeof decRes === "object" && typeof decRes.result === "string")
          ? decRes.result
          : String(decRes || "");
      } else {
        jsonStr = safeStorage.decryptString(cipherBuf);
      }
      wasEncrypted = true;
    } else {
      jsonStr = rawBuf.toString("utf8");
    }
    const parsed = JSON.parse(jsonStr);
    if (parsed && typeof parsed === "object") {
      offlineSnapshotMeta = { available: true, encrypted: wasEncrypted, savedAt: String(parsed.savedAt || "") };
      return parsed;
    }
  } catch (_) {}
  return null;
}

async function mergeAndSaveOfflineSnapshot(patch) {
  if (appState.offlineSnapshotEnabled === false || !patch || typeof patch !== "object") return;
  try {
    const existing = (await readOfflineSnapshotAsync()) || {};
    const merged = Object.assign({}, existing, patch, {
      savedAt: new Date().toISOString(),
      profileId: getActiveProfileConfig().id,
      profileLabel: getActiveProfileConfig().label
    });
    const serialized = JSON.stringify(merged);
    const filePath = getOfflineSnapshotPath();
    const encReady = await isSafeStorageReadyAsync();
    if (encReady) {
      const enc = typeof safeStorage.encryptStringAsync === "function"
        ? await safeStorage.encryptStringAsync(serialized)
        : safeStorage.encryptString(serialized);
      const out = Buffer.concat([Buffer.from("ZXE1", "ascii"), enc]);
      await fs.promises.writeFile(filePath, out);
      offlineSnapshotMeta = { available: true, encrypted: true, savedAt: merged.savedAt };
    } else {
      await fs.promises.writeFile(filePath, serialized, "utf8");
      offlineSnapshotMeta = { available: true, encrypted: false, savedAt: merged.savedAt };
    }
  } catch (_) {}
}

function clearOfflineSnapshot() {
  try {
    const filePath = getOfflineSnapshotPath();
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
  offlineSnapshotMeta = { available: false, encrypted: safeStorageAvailableFlag, savedAt: "" };
  pushShellState();
  sendHudToast("Encrypted offline snapshot cleared");
}

async function analyzeClipboardForTriage() {
  try {
    const clipVal = await Promise.resolve(clipboard.readText());
    if (typeof clipVal !== "string") return null;
    const raw = clipVal.replace(/\r?\n+/g, " ").trim();
    if (!raw || raw.length < 3 || raw.length > 2000) return null;
    if (/^\[object\s+[A-Za-z]+\]$/.test(raw)) return null;

    const refMatch = raw.match(/\b((?:ZX|ZEN|REG|INV|ORD|REF)[-_][A-Z0-9-]{3,28})\b/i);
    if (refMatch) {
      const code = refMatch[1].toUpperCase();
      return {
        badge: "Clipboard · Registration Ref Detected",
        title: code,
        actions: [
          { label: "Lookup in Registrations", payload: { type: "search-reg", query: code } },
          { label: "Audit Ref in Vera", payload: { type: "vera", prompt: `Look up registration reference ${code}, summarize payment & receipt status, and suggest next action.` } },
          { label: "Draft Payment Follow-Up", payload: { type: "vera", prompt: `Draft a polite payment and receipt upload follow-up for registration ${code}.` } }
        ]
      };
    }

    const emailMatch = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (emailMatch) {
      const email = emailMatch[0];
      return {
        badge: "Clipboard · Learner Email Detected",
        title: email,
        actions: [
          { label: "Search Registrations", payload: { type: "search-reg", query: email } },
          { label: "Ask Vera for History", payload: { type: "vera", prompt: `Check enrollment, payment, attendance, and certificate status for learner email ${email}.` } },
          { label: "Open Live Chat", payload: { type: "route", routeKey: "chat" } }
        ]
      };
    }

    const phoneMatch = raw.match(/(?:\+?63|0)9\d{2}[-\s]?\d{3}[-\s]?\d{4}/);
    if (phoneMatch) {
      const phone = phoneMatch[0].trim();
      return {
        badge: "Clipboard · Mobile Number Detected",
        title: phone,
        actions: [
          { label: "Search Registrations", payload: { type: "search-reg", query: phone } },
          { label: "Open SMS Blast", payload: { type: "route", routeKey: "sms" } }
        ]
      };
    }

    if (!/^https?:\/\//i.test(raw) && raw.length <= 56 && /[A-Za-z]{2,}/.test(raw)) {
      const quickActs = [
        { label: "Search in Registrations", payload: { type: "search-reg", query: raw } },
        { label: "Ask Vera about Selection", payload: { type: "vera", prompt: `Look up "${raw}" across ZENVAREX registrations, cohorts, and recent learner activity.` } }
      ];
      if (raw.length >= 12 && /\s/.test(raw)) {
        quickActs.push({ label: "Fix Grammar (Vera · Free)", payload: { type: "proofread-clip", mode: "grammar", text: clipVal.trim().slice(0, 2000) } });
      }
      return {
        badge: "Clipboard · Quick Triage",
        title: raw,
        actions: quickActs
      };
    }

    const fullTrim = clipVal.trim();
    if (!/^https?:\/\//i.test(raw) && fullTrim.length >= 16 && fullTrim.length <= 2000 && /[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(raw)) {
      const preview = raw.length > 96 ? (raw.slice(0, 93) + "...") : raw;
      return {
        badge: "Clipboard · Draft Text Detected",
        title: preview,
        actions: [
          { label: "Fix Grammar (Vera · Free)", payload: { type: "proofread-clip", mode: "grammar", text: fullTrim } },
          { label: "Polish Tone (Vera · Free)", payload: { type: "proofread-clip", mode: "polish", text: fullTrim } }
        ]
      };
    }
  } catch (_) {}
  return null;
}

function buildFileTriageContext(files) {
  if (!Array.isArray(files) || !files.length) return null;
  const first = files[0];
  const name = String(first.name || "file").slice(0, 120);
  const ext = path.extname(name).toLowerCase();
  const sizeKb = Math.max(1, Math.round(Number(first.size || 0) / 1024));
  const extraCount = files.length > 1 ? ` (+${files.length - 1} more)` : "";
  const labelTitle = `${name}${extraCount} · ${sizeKb >= 1024 ? (sizeKb / 1024).toFixed(1) + " MB" : sizeKb + " KB"}`;
  const rawPath = typeof first.path === "string" ? first.path.trim() : "";
  const safePath = rawPath ? path.resolve(rawPath) : "";
  if (safePath) {
    if (allowedTriagePaths.size > 30) allowedTriagePaths.clear();
    allowedTriagePaths.add(safePath);
  }

  if ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".pdf"].includes(ext)) {
    const acts = [
      { label: "Open Pending Proofs", payload: { type: "route", routeKey: "registrations", overrideUrl: `${ROUTES.registrations}&status=pending` } },
      { label: "Open Files & Folders", payload: { type: "route", routeKey: "vault" } },
      { label: "Ask Vera: Payment Verification Guide", payload: { type: "vera", prompt: `I have a payment proof file named "${name}" (${sizeKb} KB). Show me our current pending payment proofs queue so I can match and verify this receipt.` } }
    ];
    if (ext === ".pdf") {
      acts.splice(2, 0, { label: "Index in AI Knowledge", payload: { type: "route", routeKey: "vera-studio" } });
    }
    if (safePath) acts.push({ label: "Show File in Explorer", payload: { type: "reveal-file", filePath: safePath } });
    return { badge: ext === ".pdf" ? "Dropped PDF / Document" : "Dropped Payment Proof / Image", title: labelTitle, actions: acts };
  }

  if ([".csv", ".xlsx", ".xls"].includes(ext)) {
    const acts = [
      { label: "Open Registrations", payload: { type: "route", routeKey: "registrations" } },
      { label: "Open Partner Portals", payload: { type: "route", routeKey: "corporate" } },
      { label: "Open Files & Folders", payload: { type: "route", routeKey: "vault" } },
      { label: "Ask Vera: Roster Triage", payload: { type: "vera", prompt: `I dropped a spreadsheet "${name}" (${sizeKb} KB). Summarize our active cohorts and current enrollment counts so I can reconcile this roster.` } }
    ];
    if (safePath) acts.push({ label: "Show File in Explorer", payload: { type: "reveal-file", filePath: safePath } });
    return { badge: "Dropped Roster / Spreadsheet", title: labelTitle, actions: acts };
  }

  if ([".mp3", ".m4a", ".wav", ".ogg", ".aac", ".mp4", ".mov", ".webm"].includes(ext)) {
    const acts = [
      { label: "Upload & Teach Vera (Files)", payload: { type: "route", routeKey: "vault" } },
      { label: "Open AI Knowledge", payload: { type: "route", routeKey: "vera-studio" } }
    ];
    if (safePath) acts.push({ label: "Show File in Explorer", payload: { type: "reveal-file", filePath: safePath } });
    return { badge: "Dropped Recording · Teach Vera", title: labelTitle, actions: acts };
  }

  const acts = [
    { label: "Open Files & Folders", payload: { type: "route", routeKey: "vault" } },
    { label: "Open Training Materials", payload: { type: "route", routeKey: "materials" } },
    { label: "Open AI Knowledge", payload: { type: "route", routeKey: "vera-studio" } }
  ];
  if (safePath) acts.push({ label: "Show File in Explorer", payload: { type: "reveal-file", filePath: safePath } });
  return { badge: "Dropped Training Asset", title: labelTitle, actions: acts };
}

function positionQuickVeraWindow(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const cursor = screen.getCursorScreenPoint();
    const disp = screen.getDisplayNearestPoint(cursor) || screen.getPrimaryDisplay();
    const wa = disp.workArea;
    const w = Math.min(684, Math.max(500, wa.width - 28));
    const h = Math.min(576, Math.max(450, wa.height - 48));
    const x = Math.round(wa.x + (wa.width - w) / 2);
    const y = Math.round(wa.y + Math.min(110, Math.max(36, wa.height * 0.12)));
    win.setBounds({ x, y, width: w, height: h });
  } catch (_) {}
}

async function sendQuickVeraInit(resetInput) {
  if (!quickVeraWindow || quickVeraWindow.isDestroyed()) return;
  const seq = ++qvInitSeq;
  const clipTriage = await analyzeClipboardForTriage();
  if (seq !== qvInitSeq || !quickVeraWindow || quickVeraWindow.isDestroyed()) return;
  try {
    quickVeraWindow.webContents.send("zx-qv-init", {
      theme: appState.theme === "light" ? "light" : "dark",
      profileLabel: getActiveProfileConfig().label,
      pinned: appState.quickVeraPinned !== false,
      badges: liveBadges,
      clipboardTriage: clipTriage,
      fileTriage: stagedFileTriage,
      resetInput: !!resetInput
    });
  } catch (_) {}
}

function createQuickVeraWindow() {
  if (quickVeraWindow && !quickVeraWindow.isDestroyed()) return quickVeraWindow;
  const qvFile = path.join(__dirname, "quick-vera.html");
  if (!fs.existsSync(qvFile)) return null;

  quickVeraWindow = new BrowserWindow({
    title: "Quick Vera",
    width: 684,
    height: 576,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      v8CacheOptions: "bypassHeatCheck"
    }
  });
  seedCustomSpellDictionary(quickVeraWindow.webContents.session);
  quickVeraWindow.webContents.on("context-menu", (_ev, params) => {
    buildWebContentsContextMenu(quickVeraWindow.webContents, params, { win: quickVeraWindow, isQuickVera: true });
  });
  quickVeraWindow.setAlwaysOnTop(true, "floating");
  // Stay open while pinned (default) so Quick-Vera never auto-exits when dragging files or referencing other apps
  quickVeraWindow.on("blur", () => {
    if (appState.quickVeraPinned !== false) return;
    if (Date.now() - quickVeraShownAt < 450) return;
    if (quickVeraWindow && !quickVeraWindow.isDestroyed() && quickVeraWindow.isVisible()) {
      quickVeraWindow.hide();
    }
  });
  quickVeraWindow.on("focus", () => {
    if (quickVeraWindow && !quickVeraWindow.isDestroyed() && quickVeraWindow.isVisible()) {
      sendQuickVeraInit(false);
    }
  });
  quickVeraWindow.on("close", (ev) => {
    if (!isQuitting && quickVeraWindow && !quickVeraWindow.isDestroyed()) {
      ev.preventDefault();
      quickVeraWindow.hide();
    }
  });
  quickVeraWindow.on("closed", () => {
    quickVeraWindow = null;
  });
  quickVeraWindow.loadFile(qvFile).catch(() => {});
  return quickVeraWindow;
}

function toggleQuickVeraWindow(forceShow, newFileTriage) {
  if (typeof newFileTriage !== "undefined") {
    stagedFileTriage = newFileTriage;
  }
  const win = createQuickVeraWindow();
  if (!win) {
    showAndFocusMain();
    openVeraInActiveTab();
    return;
  }
  if (!forceShow && win.isVisible()) {
    if (win.isFocused()) {
      win.hide();
    } else {
      quickVeraShownAt = Date.now();
      sendQuickVeraInit(false);
      win.show();
      win.focus();
    }
    return;
  }
  positionQuickVeraWindow(win);
  const revealQv = () => {
    if (win.isDestroyed()) return;
    quickVeraShownAt = Date.now();
    sendQuickVeraInit(true);
    win.show();
    win.focus();
  };
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", revealQv);
  } else {
    revealQv();
  }
}

function openVeraWithPrompt(promptTxt) {
  const cleanPrompt = String(promptTxt || "").trim();
  showAndFocusMain();
  if (settingsOpen || shortcutsOpen) {
    settingsOpen = false;
    shortcutsOpen = false;
    updateAllViewBounds();
    pushShellState();
  }
  const entry = getActiveEntry();
  const wc = entry && entry.view && !entry.view.webContents.isDestroyed() ? entry.view.webContents : null;
  const curUrl = wc ? (wc.getURL() || "") : "";
  const isLmsView = !!(isZenvarexAdminUrl(curUrl) || (isPrimarySiteUrl(curUrl) && curUrl.includes("zx_cm_app=1")));

  const jsPrompt = JSON.stringify(cleanPrompt);
  const runJs = `(function(){
    if (typeof window.zxOpenVera === "function") {
      window.zxOpenVera(${jsPrompt});
      return true;
    }
    var f = document.getElementById("zx-vcmd-fab") || document.getElementById("zxm-ops-ai-btn") || document.getElementById("zxm-vera-fab");
    if (f) { f.click(); return true; }
    return false;
  })()`;

  if (!wc || !isLmsView) {
    pendingOpenVeraTab = "home";
    pendingVeraPrompt = cleanPrompt;
    switchToTab("home");
    const homeEntry = tabPool.get("home");
    if (homeEntry && homeEntry.ready && homeEntry.view && !homeEntry.view.webContents.isDestroyed()) {
      pendingOpenVeraTab = "";
      pendingVeraPrompt = "";
      try { homeEntry.view.webContents.focus(); } catch (_) {}
      homeEntry.view.webContents.executeJavaScript(runJs, true)
        .then((ok) => { if (ok) { homeEntry.veraOpen = true; pushShellState(); } })
        .catch(() => {});
    }
    return;
  }

  try { wc.focus(); } catch (_) {}
  wc.executeJavaScript(runJs, true)
    .then((ok) => { if (ok) { entry.veraOpen = true; pushShellState(); } })
    .catch(() => {});
}

function executeQuickVeraAction(payload) {
  if (!payload || typeof payload !== "object") return;
  if (quickVeraWindow && !quickVeraWindow.isDestroyed()) {
    quickVeraWindow.hide();
  }
  const t = String(payload.type || "");
  if (t === "vera") {
    openVeraWithPrompt(payload.prompt || "");
    return;
  }
  if (t === "route" && typeof payload.routeKey === "string" && ROUTES[payload.routeKey]) {
    showAndFocusMain();
    if (payload.split) {
      handleSplitAction({ action: "open", routeKey: payload.routeKey });
    } else {
      switchToTab(payload.routeKey, typeof payload.overrideUrl === "string" ? payload.overrideUrl : undefined);
    }
    return;
  }
  if (t === "search-reg" && typeof payload.query === "string") {
    const q = payload.query.trim().slice(0, 120);
    if (!q) return;
    showAndFocusMain();
    const targetUrl = `${ROUTES.registrations}&s=${encodeURIComponent(q)}`;
    if (payload.split) {
      handleSplitAction({ action: "open", routeKey: "registrations" });
      const se = tabPool.get("registrations");
      if (se && se.view && !se.view.webContents.isDestroyed()) {
        se.view.webContents.loadURL(targetUrl).catch(() => {});
      }
    } else {
      switchToTab("registrations", targetUrl);
    }
    sendHudToast(`Searching Registrations: ${q}`);
    return;
  }
  if (t === "proofread-clip" && typeof payload.text === "string") {
    const mode = payload.mode === "polish" ? "polish" : "grammar";
    sendHudToast(mode === "polish" ? "Vera is polishing clipboard text (Free API)..." : "Vera is checking clipboard grammar (Free API)...");
    callVeraProofread(payload.text, mode).then((res) => {
      if (res && res.ok && res.text) {
        copyTextToClipboard(res.text);
        sendHudToast(res.changed ? "Copied Vera-corrected text to clipboard" : "No changes needed — clipboard text is clean");
      } else {
        sendHudToast((res && res.error) || "Vera proofread unavailable", "warn");
      }
    }).catch(() => {
      sendHudToast("Vera proofread failed", "warn");
    });
    return;
  }
  if (t === "reveal-file" && typeof payload.filePath === "string") {
    try {
      const resolved = path.resolve(payload.filePath);
      if (allowedTriagePaths.has(resolved) && fs.existsSync(resolved)) {
        shell.showItemInFolder(resolved);
      }
    } catch (_) {}
  }
}

function syncGlobalShortcut() {
  try { globalShortcut.unregisterAll(); } catch (_) {}
  const scMap = getEffectiveShortcutMap();
  const res = { globalSummon: true, quickVera: true };
  if (appState.globalShortcutEnabled !== false) {
    try {
      res.globalSummon = !!globalShortcut.register(scMap.globalSummon || "CommandOrControl+Shift+Space", () => {
        if (!mainWindow || mainWindow.isDestroyed()) {
          createWindow();
          return;
        }
        if (mainWindow.isVisible() && mainWindow.isFocused() && !mainWindow.isMinimized()) {
          if (appState.minimizeToTray && tray) mainWindow.hide();
          else mainWindow.minimize();
        } else {
          showAndFocusMain();
        }
      });
    } catch (_) { res.globalSummon = false; }
  }
  if (appState.quickVeraHotkeyEnabled !== false) {
    try {
      res.quickVera = !!globalShortcut.register(scMap.quickVera || "CommandOrControl+Alt+V", () => {
        toggleQuickVeraWindow(false);
      });
    } catch (_) { res.quickVera = false; }
  }
  return res;
}

function extractRouteFromArgv(argv) {
  if (!Array.isArray(argv)) return "";
  for (const arg of argv) {
    if (typeof arg === "string" && arg.startsWith("--route=")) {
      const k = arg.slice("--route=".length).trim();
      if (k && ROUTES[k] && k !== "verify") return k;
    }
  }
  return "";
}

function extractDeepLinkFromArgv(argv) {
  if (!Array.isArray(argv)) return "";
  const prefix = `${DEEP_LINK_PROTOCOL}://`;
  for (const arg of argv) {
    if (typeof arg === "string" && arg.toLowerCase().startsWith(prefix)) {
      return arg.trim();
    }
  }
  return "";
}

function parseDeepLinkUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.toLowerCase().startsWith(`${DEEP_LINK_PROTOCOL}://`)) return null;
  try {
    const u = new URL(trimmed);
    const hostPart = String(u.hostname || "").toLowerCase();
    const pathPart = String(u.pathname || "").replace(/^\/+|\/+$/g, "").toLowerCase();
    const target = hostPart || pathPart || "home";

    if (target === "tour" || target === "welcome") {
      return { action: "tour" };
    }
    if (target === "quick-vera" || target === "launcher") {
      return { action: "quick-vera" };
    }
    if (target === "vera" || target === "ask-vera") {
      return { action: "vera" };
    }
    if (target === "settings") {
      return { action: "settings" };
    }
    if (target === "world-clock" || target === "clock") {
      return { action: "world-clock" };
    }

    const routeKey = ROUTES[target] ? target : (ROUTES[pathPart] ? pathPart : "");
    if (!routeKey) return null;
    if (routeKey === "verify") {
      return { action: "external", url: ROUTES.verify };
    }

    const dest = new URL(ROUTES[routeKey]);
    let hasSafeQuery = false;
    for (const [k, v] of u.searchParams.entries()) {
      const key = String(k || "").toLowerCase();
      const val = String(v || "").trim();
      if (SAFE_DEEP_LINK_PARAMS.has(key) && val && /^[A-Za-z0-9_.:@ -]{1,120}$/.test(val)) {
        dest.searchParams.set(key, val);
        hasSafeQuery = true;
      }
    }
    return {
      action: "route",
      routeKey,
      overrideUrl: hasSafeQuery ? dest.toString() : ""
    };
  } catch (_) {
    return null;
  }
}

function handleDeepLink(rawUrl) {
  const parsed = parseDeepLinkUrl(rawUrl);
  if (!parsed) return false;
  showAndFocusMain();
  if (parsed.action === "tour") {
    startSpotlightTour();
    return true;
  }
  if (parsed.action === "quick-vera") {
    toggleQuickVeraWindow(true);
    return true;
  }
  if (parsed.action === "vera") {
    openVeraInActiveTab();
    return true;
  }
  if (parsed.action === "settings") {
    resetTransientSplitUI(true);
    shortcutsOpen = false;
    settingsOpen = true;
    collectDiagnostics();
    updateAllViewBounds();
    pushShellState();
    return true;
  }
  if (parsed.action === "world-clock") {
    toggleWorldClock(true);
    return true;
  }
  if (parsed.action === "external" && parsed.url) {
    shell.openExternal(parsed.url);
    return true;
  }
  if (parsed.action === "route" && parsed.routeKey) {
    switchToTab(parsed.routeKey, parsed.overrideUrl || undefined);
    sendHudToast(`Opened ${ROUTE_TITLES[parsed.routeKey] || parsed.routeKey}`);
    return true;
  }
  return false;
}

function registerProtocolClient() {
  try {
    if (process.defaultApp && process.argv.length >= 2) {
      protocolRegistered = app.setAsDefaultProtocolClient(DEEP_LINK_PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
    } else {
      protocolRegistered = app.setAsDefaultProtocolClient(DEEP_LINK_PROTOCOL);
    }
  } catch (_) {
    protocolRegistered = false;
  }
}

// Strict IPC senderFrame verification (blocks untrusted frames or external web pages from invoking privileged IPC)
function getTrustedLocalFilePathname(frameUrl) {
  try {
    if (!frameUrl || typeof frameUrl !== "string") return "";
    const parsed = new URL(frameUrl);
    if (parsed.protocol !== "file:") return "";
    return String(parsed.pathname || "").toLowerCase();
  } catch (_) {
    return "";
  }
}

function isTrustedShellEvent(ev, allowOfflinePage) {
  try {
    if (!ev || !ev.sender || ev.sender.isDestroyed()) return false;
    const frameUrl = (ev.senderFrame && ev.senderFrame.url) ? String(ev.senderFrame.url) : String(ev.sender.getURL() || "");
    const pathname = getTrustedLocalFilePathname(frameUrl);
    if (!pathname) return false;
    if (mainWindow && !mainWindow.isDestroyed() && ev.sender === mainWindow.webContents) {
      return pathname.endsWith("/shell.html");
    }
    if (allowOfflinePage && pathname.endsWith("/offline.html")) {
      if (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed() && chatDrawerView.webContents === ev.sender) {
        return true;
      }
      for (const entry of tabPool.values()) {
        if (entry && entry.view && !entry.view.webContents.isDestroyed() && entry.view.webContents === ev.sender) {
          return true;
        }
      }
    }
    return false;
  } catch (_) {
    return false;
  }
}

function isTrustedQuickVeraEvent(ev) {
  try {
    if (!ev || !ev.sender || ev.sender.isDestroyed()) return false;
    if (!quickVeraWindow || quickVeraWindow.isDestroyed() || ev.sender !== quickVeraWindow.webContents) return false;
    const frameUrl = (ev.senderFrame && ev.senderFrame.url) ? String(ev.senderFrame.url) : String(ev.sender.getURL() || "");
    const pathname = getTrustedLocalFilePathname(frameUrl);
    return !!pathname && pathname.endsWith("/quick-vera.html");
  } catch (_) {
    return false;
  }
}

function isTrustedSplitMenuEvent(ev) {
  try {
    if (!ev || !ev.sender || ev.sender.isDestroyed()) return false;
    if (!splitMenuView || !splitMenuView.webContents || splitMenuView.webContents.isDestroyed() || ev.sender !== splitMenuView.webContents) return false;
    const frameUrl = (ev.senderFrame && ev.senderFrame.url) ? String(ev.senderFrame.url) : String(ev.sender.getURL() || "");
    const pathname = getTrustedLocalFilePathname(frameUrl);
    return !!pathname && pathname.endsWith("/split-menu.html");
  } catch (_) {
    return false;
  }
}

function isTrustedLmsEvent(ev) {
  try {
    if (!ev || !ev.sender || ev.sender.isDestroyed()) return false;
    const frameUrl = (ev.senderFrame && ev.senderFrame.url) ? String(ev.senderFrame.url) : String(ev.sender.getURL() || "");
    if (!isPrimarySiteUrl(frameUrl)) return false;
    if (ev.senderFrame && ev.senderFrame.parent) return false;
    for (const entry of tabPool.values()) {
      if (entry && entry.view && !entry.view.webContents.isDestroyed() && entry.view.webContents === ev.sender) {
        return true;
      }
    }
    if (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed() && chatDrawerView.webContents === ev.sender) {
      return true;
    }
    for (const pop of popOutWindows) {
      if (pop && !pop.isDestroyed() && pop.webContents && !pop.webContents.isDestroyed() && pop.webContents === ev.sender) {
        return true;
      }
    }
    return false;
  } catch (_) {
    return false;
  }
}

function healAfterWake() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  setTimeout(() => {
    if (net && typeof net.isOnline === "function" && !net.isOnline()) return;
    for (const [k, entry] of tabPool.entries()) {
      if (!entry || !entry.view || entry.view.webContents.isDestroyed()) continue;
      const cur = entry.view.webContents.getURL() || "";
      if (cur.startsWith("file://") && cur.includes("offline.html")) {
        const target = (entry.lastUrl && entry.lastUrl.startsWith("http")) ? entry.lastUrl : (ROUTES[k] || ROUTES.home);
        if (k === activeTab) armRevealGuard(k);
        entry.view.webContents.loadURL(target).catch(() => {});
      }
    }
    if (hasAuthenticatedSession) {
      pollLmsNotifications();
    }
  }, 2500);
}

function setupPowerMonitor() {
  try {
    powerMonitor.on("resume", healAfterWake);
    powerMonitor.on("unlock-screen", healAfterWake);
  } catch (_) {}
}

function compareSemver(a, b) {
  const pa = String(a || "0").replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "0").replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function formatUpdaterError(err) {
  const raw = err && err.message ? String(err.message) : "";
  if (/404|Cannot find channel|latest\.yml/i.test(raw)) {
    const urlMatch = raw.match(/https?:\/\/[^\s"'\\]+/i);
    const badUrl = urlMatch ? ` (${urlMatch[0]})` : "";
    return `Missing latest.yml in GitHub Release${badUrl}. Update .github/workflows/build-windows.yml and re-run build.`;
  }
  if (/ERR_INTERNET_DISCONNECTED|ENOTFOUND|ETIMEDOUT|ECONNRESET|network/i.test(raw)) {
    return "Network error reaching GitHub Releases. Check your connection and try again.";
  }
  if (/ENOENT|app-update\.yml/i.test(raw)) {
    return "Updater manifest missing in this build. Install the latest Setup EXE from GitHub Releases.";
  }
  return raw ? raw.replace(/\\n/g, " ").replace(/\s+/g, " ").slice(0, 160) : "Update check failed.";
}

function setUpdateState(patch) {
  const prevStatus = updateState.status;
  const prevPctBucket = Math.floor((Number(updateState.percent) || 0) / 20);
  updateState = Object.assign({}, updateState, patch || {});
  pushShellState();
  const nextPctBucket = Math.floor((Number(updateState.percent) || 0) / 20);
  if (typeof trayRebuildFn === "function" && (updateState.status !== prevStatus || (updateState.status === "downloading" && nextPctBucket !== prevPctBucket))) {
    trayRebuildFn();
  }
}

let fallbackCheckInFlight = false;
let fallbackDownloadInFlight = false;
let lastProgressPushAt = 0;
let manualUpdateOrigin = ""; // "" | "tray" | "settings"
let manualUpdateTimer = null;

function clearManualUpdateGuard() {
  if (manualUpdateTimer) {
    clearTimeout(manualUpdateTimer);
    manualUpdateTimer = null;
  }
}

function openSettingsToTab(tabKey) {
  showAndFocusMain();
  resetTransientSplitUI(true);
  shortcutsOpen = false;
  settingsOpen = true;
  collectDiagnostics();
  updateAllViewBounds();
  pushShellState();
  if (tabKey && mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    try { mainWindow.webContents.send("zx-set-settings-tab", String(tabKey)); } catch (_) {}
  }
}

function notifyManualUpdateOutcome(kind, opts) {
  clearManualUpdateGuard();
  const origin = manualUpdateOrigin;
  manualUpdateOrigin = "";
  if (!origin) return;

  const o = (opts && typeof opts === "object") ? opts : {};
  const winVisible = !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized());
  const ver = o.version || updateState.version || app.getVersion();

  let toastMsg = "";
  let osTitle = "";
  let osBody = "";
  let clickAction = "settings";

  if (kind === "up-to-date") {
    toastMsg = `You're up to date · One Zenvarex v${app.getVersion()}`;
    osTitle = "One Zenvarex is Up to Date";
    osBody = `You're already running the latest version (v${app.getVersion()}).`;
  } else if (kind === "downloading") {
    toastMsg = `Update v${ver} found — downloading in background...`;
    osTitle = `Update Found · v${ver}`;
    osBody = "Downloading in background. Click to view progress in System & Updates.";
  } else if (kind === "available") {
    toastMsg = `Update v${ver} available on GitHub Releases`;
    osTitle = `Update Available · v${ver}`;
    osBody = o.note || "Click to open System & Updates and download.";
  } else if (kind === "downloaded") {
    toastMsg = `Update v${ver} ready — click Install & Restart`;
    osTitle = `One Zenvarex v${ver} Ready`;
    osBody = "Click to silently install the update and relaunch.";
    clickAction = "install";
  } else if (kind === "error") {
    const errTxt = String(o.error || "Could not check for updates right now.");
    toastMsg = errTxt;
    osTitle = "Update Check Failed";
    osBody = errTxt;
  }

  if (winVisible && toastMsg) {
    sendHudToast(toastMsg, kind === "error" ? "warn" : "info", 3400);
  }
  // Always pop a crisp native OS notification when triggered from the System Tray (or when window is hidden/minimized)
  if ((origin === "tray" || !winVisible) && osTitle && Notification.isSupported()) {
    try {
      const n = new Notification({
        title: osTitle,
        body: osBody,
        icon: getPlatformIconPath(),
        silent: false
      });
      n.on("click", () => {
        if (clickAction === "install") performSilentInstallNow(true);
        else openSettingsToTab("system");
      });
      n.show();
    } catch (_) {}
  }
}

function setUpdateTaskbarProgress(fraction) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    if (typeof fraction === "number" && isFinite(fraction) && fraction >= 0) {
      mainWindow.setProgressBar(Math.max(0.02, Math.min(1, fraction)));
    } else {
      mainWindow.setProgressBar(-1);
    }
  } catch (_) {}
}

function notifyUpdateReady(ver) {
  if (appState.desktopNotifications !== false && Notification.isSupported()) {
    const n = new Notification({
      title: `One Zenvarex v${ver || "Update"} Ready to Patch`,
      body: "Click to silently install the update and relaunch One Zenvarex.",
      icon: getPlatformIconPath()
    });
    n.on("click", () => performSilentInstallNow(true));
    n.show();
  }
}

function performSilentInstallNow(relaunchAfter) {
  if (silentInstallLaunched) return;
  setUpdateTaskbarProgress(-1);

  if (process.platform === "win32" && updateState.localInstallerPath && fs.existsSync(updateState.localInstallerPath)) {
    silentInstallLaunched = true;
    isQuitting = true;
    const args = relaunchAfter !== false ? ["/S", "--force-run"] : ["/S"];
    try {
      const child = getSpawn()(updateState.localInstallerPath, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: true
      });
      child.unref();
    } catch (_) {
      silentInstallLaunched = false;
      shell.openExternal(updateState.downloadUrl || RELEASES_PAGE_URL);
      return;
    }
    if (relaunchAfter !== false) {
      app.quit();
    }
    return;
  }

  const updater = getAutoUpdater();
  if (!isPortableBuild && updater && app.isPackaged && updateState.status === "downloaded") {
    silentInstallLaunched = true;
    isQuitting = true;
    try {
      // isSilent=true (/S zero-wizard silent patch), isForceRunAfter=true (auto-relaunch when finished)
      updater.quitAndInstall(true, relaunchAfter !== false);
    } catch (_) {
      silentInstallLaunched = false;
      shell.openExternal(updateState.downloadUrl || RELEASES_PAGE_URL);
    }
    return;
  }

  shell.openExternal(updateState.downloadUrl || RELEASES_PAGE_URL);
}

async function downloadFallbackInstallerInApp(downloadUrl, remoteVer) {
  if (fallbackDownloadInFlight || !downloadUrl || isPortableBuild) return;
  fallbackDownloadInFlight = true;
  const safeVer = String(remoteVer || "latest").replace(/[^0-9A-Za-z._-]/g, "");
  const destPath = path.join(app.getPath("temp"), `One-Zenvarex-Setup-${safeVer}.exe`);
  let outStream = null;
  try {
    setUpdateState({
      status: "downloading",
      version: remoteVer || "",
      percent: 0,
      transferred: 0,
      total: 0,
      bytesPerSecond: 0,
      error: "",
      note: "Downloading installer inside One Zenvarex...",
      downloadUrl,
      localInstallerPath: ""
    });
    setUpdateTaskbarProgress(0.02);

    const res = await session.defaultSession.fetch(downloadUrl, {
      headers: { "User-Agent": `OneZenvarexWindows/${app.getVersion()}` }
    });
    if (!res || !res.ok || !res.body) {
      throw new Error(`HTTP ${res ? res.status : "ERR"} downloading installer`);
    }

    const total = Number(res.headers.get("content-length") || 0);
    const reader = res.body.getReader();
    outStream = fs.createWriteStream(destPath);
    let transferred = 0;
    const startedAt = Date.now();
    lastProgressPushAt = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength) {
        transferred += value.byteLength;
        outStream.write(Buffer.from(value));
        const now = Date.now();
        if (now - lastProgressPushAt >= 150) {
          lastProgressPushAt = now;
          const elapsedSec = Math.max(0.2, (now - startedAt) / 1000);
          const bps = Math.round(transferred / elapsedSec);
          const pct = total > 0 ? Math.min(99, Math.round((transferred / total) * 100)) : 0;
          setUpdateTaskbarProgress(total > 0 ? transferred / total : 0.25);
          setUpdateState({
            status: "downloading",
            version: remoteVer || "",
            percent: pct,
            transferred,
            total,
            bytesPerSecond: bps,
            error: "",
            note: "Downloading inside One Zenvarex..."
          });
        }
      }
    }

    await new Promise((resolve, reject) => {
      outStream.on("finish", resolve);
      outStream.on("error", reject);
      outStream.end();
    });
    outStream = null;

    setUpdateTaskbarProgress(-1);
    setUpdateState({
      status: "downloaded",
      version: remoteVer || "",
      percent: 100,
      transferred: total || transferred,
      total: total || transferred,
      bytesPerSecond: 0,
      error: "",
      note: "Ready to silently patch on restart — or will auto-install next time you quit.",
      downloadUrl,
      localInstallerPath: destPath
    });
    sendHudToast(`Update v${remoteVer || ""} ready — click Install & Restart`);
    notifyUpdateReady(remoteVer);
  } catch (err) {
    if (outStream) {
      try { outStream.destroy(); } catch (_) {}
    }
    try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch (_) {}
    setUpdateTaskbarProgress(-1);
    setUpdateState({
      status: "available",
      version: remoteVer || "",
      percent: 0,
      transferred: 0,
      total: 0,
      bytesPerSecond: 0,
      error: "",
      note: "In-app download interrupted — click Download Update to retry.",
      downloadUrl,
      localInstallerPath: ""
    });
  } finally {
    fallbackDownloadInFlight = false;
  }
}

async function checkGitHubReleaseFallback(origErr) {
  if (fallbackCheckInFlight) return true;
  fallbackCheckInFlight = true;
  try {
    const apiEndpoint = appState.updateChannel === "beta" ? RELEASES_LIST_API_URL : RELEASES_API_URL;
    const res = await session.defaultSession.fetch(apiEndpoint, {
      headers: {
        "Accept": "application/vnd.github+json",
        "User-Agent": `OneZenvarexWindows/${app.getVersion()}`
      }
    });
    if (!res || !res.ok) return false;
    const rawJson = await res.json();
    const rel = Array.isArray(rawJson) ? (rawJson.find((r) => r && !r.draft && Array.isArray(r.assets) && r.assets.length > 0) || rawJson[0]) : rawJson;
    const assets = Array.isArray(rel && rel.assets) ? rel.assets : [];
    let chosen = null;
    let setupAsset = null;
    const isMac = process.platform === "darwin";
    const archTag = process.arch === "arm64" ? "arm64" : "x64";
    if (isMac) {
      const macArchDmg = assets.find((a) => a && typeof a.name === "string" && new RegExp(`^One-Zenvarex-macOS-${archTag}-(\\d+\\.\\d+\\.\\d+)\\.dmg$`, "i").test(a.name));
      const macAnyDmg = assets.find((a) => a && typeof a.name === "string" && /^One-Zenvarex-macOS-.*(\d+\.\d+\.\d+)\.dmg$/i.test(a.name));
      chosen = macArchDmg || macAnyDmg || null;
    } else {
      setupAsset = assets.find((a) => a && typeof a.name === "string" && /^One-Zenvarex-Setup-(\d+\.\d+\.\d+)\.exe$/i.test(a.name));
      const portAsset = assets.find((a) => a && typeof a.name === "string" && /^One-Zenvarex-Portable-(\d+\.\d+\.\d+)\.exe$/i.test(a.name));
      chosen = (isPortableBuild ? (portAsset || setupAsset) : (setupAsset || portAsset)) || null;
    }
    const manifestName = isMac ? "latest-mac.yml" : "latest.yml";
    const hasLatestYml = assets.some((a) => a && a.name === manifestName);

    if (chosen) {
      const m = chosen.name.match(/(\d+\.\d+\.\d+)/);
      const remoteVer = m ? m[1] : "";
      const dlUrl = chosen.browser_download_url || RELEASES_PAGE_URL;
      if (remoteVer && compareSemver(remoteVer, app.getVersion()) > 0) {
        if (!isMac && !isPortableBuild && setupAsset && setupAsset.browser_download_url) {
          notifyManualUpdateOutcome("downloading", { version: remoteVer });
          downloadFallbackInstallerInApp(setupAsset.browser_download_url, remoteVer);
        } else {
          const avNote = isMac ? `macOS (${archTag}) installer ready on GitHub Releases.` : "Portable build ready on GitHub Releases.";
          setUpdateState({
            status: "available",
            version: remoteVer,
            percent: 0,
            transferred: 0,
            total: 0,
            bytesPerSecond: 0,
            error: "",
            note: avNote,
            downloadUrl: dlUrl,
            localInstallerPath: ""
          });
          notifyManualUpdateOutcome("available", { version: remoteVer, note: avNote });
        }
        return true;
      }
      if (remoteVer) {
        setUpdateTaskbarProgress(-1);
        setUpdateState({
          status: "up-to-date",
          version: remoteVer,
          percent: 0,
          transferred: 0,
          total: 0,
          bytesPerSecond: 0,
          error: "",
          note: hasLatestYml ? "" : "Latest version installed",
          downloadUrl: "",
          localInstallerPath: ""
        });
        notifyManualUpdateOutcome("up-to-date", { version: remoteVer });
        return true;
      }
    }
    return false;
  } catch (_) {
    return false;
  } finally {
    fallbackCheckInFlight = false;
  }
}

function setupAutoUpdater() {
  if (autoUpdaterInitialized) return getAutoUpdater();
  const updater = getAutoUpdater();
  if (!updater || !app.isPackaged) {
    setUpdateState({ status: app.isPackaged ? "unsupported" : "idle", portable: isPortableBuild });
    return null;
  }
  autoUpdaterInitialized = true;
  try {
    updater.setFeedURL({
      provider: "generic",
      url: UPDATE_FEED_URL,
      useMultipleRangeRequest: false
    });
    updater.autoDownload = !isPortableBuild;
    updater.autoInstallOnAppQuit = !isPortableBuild;
    updater.allowPrerelease = (appState.updateChannel === "beta");
    updater.channel = (appState.updateChannel === "beta") ? "beta" : "latest";

    updater.on("checking-for-update", () => {
      setUpdateState({ status: "checking", error: "", note: "", downloadUrl: "", localInstallerPath: "", percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 });
    });
    updater.on("update-available", (info) => {
      const ver = (info && info.version) ? String(info.version) : "";
      if (!isPortableBuild) setUpdateTaskbarProgress(0.02);
      const avNote = isPortableBuild ? "Portable update available on GitHub Releases." : "Downloading update in background...";
      setUpdateState({
        status: isPortableBuild ? "available" : "downloading",
        version: ver,
        percent: 0,
        transferred: 0,
        total: 0,
        bytesPerSecond: 0,
        error: "",
        note: avNote,
        downloadUrl: "",
        localInstallerPath: ""
      });
      notifyManualUpdateOutcome(isPortableBuild ? "available" : "downloading", { version: ver, note: avNote });
    });
    updater.on("update-not-available", () => {
      setUpdateTaskbarProgress(-1);
      setUpdateState({ status: "up-to-date", error: "", note: "", downloadUrl: "", localInstallerPath: "", percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 });
      notifyManualUpdateOutcome("up-to-date");
    });
    updater.on("download-progress", (prog) => {
      const now = Date.now();
      const pct = prog && typeof prog.percent === "number" ? Math.max(0, Math.min(100, Math.round(prog.percent))) : 0;
      if (now - lastProgressPushAt < 140 && pct === updateState.percent && pct < 100) return;
      lastProgressPushAt = now;
      setUpdateTaskbarProgress(pct / 100);
      setUpdateState({
        status: "downloading",
        percent: pct,
        transferred: Number(prog && prog.transferred || 0),
        total: Number(prog && prog.total || 0),
        bytesPerSecond: Number(prog && prog.bytesPerSecond || 0),
        note: "Downloading inside One Zenvarex..."
      });
    });
    updater.on("update-downloaded", (info) => {
      const ver = (info && info.version) ? String(info.version) : updateState.version;
      setUpdateTaskbarProgress(-1);
      setUpdateState({
        status: "downloaded",
        version: ver,
        percent: 100,
        transferred: updateState.total || updateState.transferred,
        bytesPerSecond: 0,
        error: "",
        note: "Verified & staged — click Install & Restart to patch silently, or close app to apply later."
      });
      sendHudToast(`Update v${ver || ""} ready — click Install & Restart`);
      notifyUpdateReady(ver);
    });
    updater.on("error", async (err) => {
      const raw = err && err.message ? String(err.message) : "";
      if (/404|Cannot find channel|latest\.yml/i.test(raw)) {
        const handled = await checkGitHubReleaseFallback(err);
        if (handled) return;
      }
      const fErr = formatUpdaterError(err);
      setUpdateTaskbarProgress(-1);
      setUpdateState({ status: "error", error: fErr, note: "", downloadUrl: "", localInstallerPath: "", percent: 0, bytesPerSecond: 0 });
      notifyManualUpdateOutcome("error", { error: fErr });
    });
  } catch (_) {}
  return updater;
}

function checkForUpdatesNow(manual, origin) {
  const src = manual ? (origin || "settings") : "";
  if (updateState.status === "downloading" || fallbackDownloadInFlight) {
    if (manual) {
      manualUpdateOrigin = src;
      notifyManualUpdateOutcome("downloading", { version: updateState.version });
    }
    return;
  }
  if (updateState.status === "downloaded") {
    if (manual) {
      manualUpdateOrigin = src;
      notifyManualUpdateOutcome("downloaded", { version: updateState.version });
    }
    pushShellState();
    return;
  }
  if (!app.isPackaged) {
    if (manual) {
      const msg = "Auto-updater runs only in installed builds.";
      setUpdateState({ status: "error", error: msg });
      manualUpdateOrigin = src;
      notifyManualUpdateOutcome("error", { error: msg });
    }
    return;
  }
  if (net && typeof net.isOnline === "function" && !net.isOnline()) {
    if (manual) {
      const msg = "Offline — connect to the internet to check for updates.";
      setUpdateState({ status: "error", error: msg });
      manualUpdateOrigin = src;
      notifyManualUpdateOutcome("error", { error: msg });
    }
    return;
  }

  // Instant 0ms synchronous visual state before async network / electron-updater I/O
  if (manual) {
    manualUpdateOrigin = src;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
      sendHudToast("Checking for updates...", "info", 2200);
    }
  }
  setUpdateState({ status: "checking", error: "", note: "", downloadUrl: "", localInstallerPath: "", percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 });

  clearManualUpdateGuard();
  if (manual) {
    manualUpdateTimer = setTimeout(async () => {
      manualUpdateTimer = null;
      if (updateState.status === "checking") {
        const handled = await checkGitHubReleaseFallback(new Error("timeout"));
        if (!handled && updateState.status === "checking") {
          const msg = "Update server took too long to respond — please try again.";
          setUpdateState({ status: "error", error: msg });
          notifyManualUpdateOutcome("error", { error: msg });
        }
      }
    }, 12000);
  }

  const updater = setupAutoUpdater();
  if (!updater) {
    // Fast direct GitHub API fallback when electron-updater is unavailable
    checkGitHubReleaseFallback(new Error("updater-unavailable")).then((handled) => {
      if (!handled && manual) {
        const msg = "Auto-updater module unavailable in this build.";
        setUpdateState({ status: "error", error: msg });
        notifyManualUpdateOutcome("error", { error: msg });
      }
    });
    return;
  }
  try {
    updater.checkForUpdates().catch(async (err) => {
      const raw = err && err.message ? String(err.message) : "";
      if (/404|Cannot find channel|latest\.yml/i.test(raw)) {
        const handled = await checkGitHubReleaseFallback(err);
        if (handled) return;
      }
      if (manual) {
        const fErr = formatUpdaterError(err);
        setUpdateTaskbarProgress(-1);
        setUpdateState({ status: "error", error: fErr, note: "", downloadUrl: "", localInstallerPath: "" });
        notifyManualUpdateOutcome("error", { error: fErr });
      }
    });
  } catch (err) {
    if (manual) {
      const fErr = formatUpdaterError(err);
      setUpdateState({ status: "error", error: fErr });
      notifyManualUpdateOutcome("error", { error: fErr });
    }
  }
}

function sendHudToast(text, tone, durationMs) {
  if (!mainWindow || mainWindow.isDestroyed() || !text) return;
  try {
    mainWindow.webContents.send("zx-hud-toast", {
      text: String(text),
      tone: tone || "info",
      durationMs: typeof durationMs === "number" ? durationMs : 2400
    });
  } catch (_) {}
}

function openFindBar(targetTabKey) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  resetTransientSplitUI(true);
  if (settingsOpen || shortcutsOpen) {
    settingsOpen = false;
    shortcutsOpen = false;
  }
  const nextTarget = (targetTabKey && (targetTabKey === activeTab || targetTabKey === splitTab) && tabPool.has(targetTabKey))
    ? targetTabKey
    : getFocusedTabKey();
  if (findTargetTab && findTargetTab !== nextTarget) {
    const prevEntry = tabPool.get(findTargetTab);
    if (prevEntry && prevEntry.view && !prevEntry.view.webContents.isDestroyed()) {
      try { prevEntry.view.webContents.stopFindInPage("clearSelection"); } catch (_) {}
    }
  }
  findTargetTab = nextTarget;
  findBarOpen = true;
  updateAllViewBounds();
  pushShellState();
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  try { mainWindow.webContents.focus(); } catch (_) {}
  try {
  mainWindow.webContents.send("zx-find-state", {
    open: true,
    focus: true,
    query: findQuery,
    targetTitle: ROUTE_TITLES[findTargetTab] || ""
  });
  } catch (_) {}
}

function closeFindBar(refocusActive) {
  const keysToClear = Array.from(new Set([findTargetTab, activeTab, splitTab].filter(Boolean)));
  for (const k of keysToClear) {
    const e = tabPool.get(k);
    if (e && e.view && !e.view.webContents.isDestroyed()) {
      try { e.view.webContents.stopFindInPage("clearSelection"); } catch (_) {}
    }
  }
  const focusEntry = tabPool.get(findTargetTab || activeTab) || getActiveEntry();
  const wasOpen = findBarOpen;
  findBarOpen = false;
  findQuery = "";
  findTargetTab = "";
  if (wasOpen) {
    updateAllViewBounds();
    pushShellState();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("zx-find-state", { open: false, activeMatch: 0, totalMatches: 0, targetTitle: "" });
    }
    if (refocusActive && focusEntry && focusEntry.view && !focusEntry.view.webContents.isDestroyed()) {
      try { focusEntry.view.webContents.focus(); } catch (_) {}
    }
  }
}

function seedCustomSpellDictionary(ses) {
  if (!ses || seededDictionarySessions.has(ses)) return;
  seededDictionarySessions.add(ses);
  try {
    if (typeof ses.setSpellCheckerEnabled === "function") {
      ses.setSpellCheckerEnabled(true);
    }
    if (typeof ses.setSpellCheckerLanguages === "function") {
      const avail = Array.isArray(ses.availableSpellCheckerLanguages) ? ses.availableSpellCheckerLanguages : [];
      const cur = (typeof ses.getSpellCheckerLanguages === "function") ? (ses.getSpellCheckerLanguages() || []) : [];
      const hasEn = cur.some((l) => /^en(?:[-_]|$)/i.test(String(l || "")));
      if (!cur.length || !hasEn) {
        const enPick = avail.includes("en-US")
          ? "en-US"
          : (avail.includes("en-GB") ? "en-GB" : (avail.find((l) => /^en(?:[-_]|$)/i.test(String(l || ""))) || "en-US"));
        const nextLangs = Array.from(new Set(cur.concat([enPick]))).slice(0, 3);
        ses.setSpellCheckerLanguages(nextLangs);
      }
    }
  } catch (_) {}
  if (typeof ses.addWordToSpellCheckerDictionary !== "function") return;
  try {
    for (const w of ZX_CUSTOM_DICTIONARY_WORDS) {
      ses.addWordToSpellCheckerDictionary(w);
    }
  } catch (_) {}
}

async function fetchLmsAjaxNonce(forceRefresh) {
  const profId = appState.activeProfile || "primary";
  const now = Date.now();
  if (
    !forceRefresh &&
    lmsAjaxNonceCache.nonce &&
    lmsAjaxNonceCache.ajaxUrl &&
    lmsAjaxNonceCache.profileId === profId &&
    (now - lmsAjaxNonceCache.fetchedAt) < 90 * 60 * 1000
  ) {
    return { ok: true, nonce: lmsAjaxNonceCache.nonce, ajaxUrl: lmsAjaxNonceCache.ajaxUrl };
  }
  try {
    if (net && typeof net.isOnline === "function" && !net.isOnline()) {
      return { ok: false, error: "You appear to be offline — Vera proofread requires internet." };
    }
    const ses = getActiveSession();
    const res = await ses.fetch(`https://${PRIMARY_HOST}/?zx_cm_vera_nonce=1`, {
      credentials: "include",
      headers: {
        "X-ZX-Desktop-Client": "1",
        "User-Agent": getEffectiveUserAgent() || `Mozilla/5.0 OneZenvarexWindows/${app.getVersion()}`
      }
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: "Sign in to One Zenvarex first to use Vera proofreading." };
    }
    if (!res.ok) {
      return { ok: false, error: "Update LMS plugin to v18.10.65+ to enable Vera proofreading." };
    }
    const data = await res.json().catch(() => null);
    if (!data || !data.ok || !data.nonce || !data.ajax_url || !isPrimarySiteUrl(String(data.ajax_url))) {
      return { ok: false, error: "Could not authenticate Vera proofreading session." };
    }
    lmsAjaxNonceCache = {
      nonce: String(data.nonce),
      ajaxUrl: String(data.ajax_url),
      fetchedAt: Date.now(),
      profileId: profId
    };
    return { ok: true, nonce: lmsAjaxNonceCache.nonce, ajaxUrl: lmsAjaxNonceCache.ajaxUrl };
  } catch (_) {
    return { ok: false, error: "Could not reach Zenvarex LMS for Vera proofreading." };
  }
}

async function callVeraProofread(text, mode) {
  const cleanMode = mode === "polish" ? "polish" : "grammar";
  const raw = String(text || "").replace(/\r\n?/g, "\n").trim();
  if (raw.length < 2) {
    return { ok: false, error: "Select or type a phrase first." };
  }
  if (veraProofreadBusy) {
    return { ok: false, error: "Vera is already proofreading — please wait a second." };
  }
  veraProofreadBusy = true;
  try {
    const clipped = raw.slice(0, 2000);
    const ses = getActiveSession();
    const ua = getEffectiveUserAgent() || `Mozilla/5.0 OneZenvarexWindows/${app.getVersion()}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const auth = await fetchLmsAjaxNonce(attempt > 0);
      if (!auth.ok) return { ok: false, error: auth.error };
      const body = new URLSearchParams({
        action: "zx_cm_vera_proofread",
        nonce: auth.nonce,
        mode: cleanMode,
        text: clipped
      }).toString();
      const res = await ses.fetch(auth.ajaxUrl, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": ua
        },
        body
      });
      const txtBody = await res.text().catch(() => "");
      if ((res.status === 403 || txtBody === "-1" || txtBody === "0") && attempt === 0) {
        lmsAjaxNonceCache.nonce = "";
        continue;
      }
      let json = null;
      try { json = JSON.parse(txtBody); } catch (_) {}
      if (!json || typeof json !== "object") {
        return { ok: false, error: "Unexpected response from Vera proofread endpoint." };
      }
      if (!json.success || !json.data || typeof json.data.text !== "string") {
        const msg = (json.data && json.data.message) ? String(json.data.message) : "Vera proofread failed.";
        return { ok: false, error: msg };
      }
      return {
        ok: true,
        text: json.data.text,
        changed: !!json.data.changed,
        model: String(json.data.model || ""),
        tier: String(json.data.tier || "free")
      };
    }
    return { ok: false, error: "Session expired — reload tab and try again." };
  } catch (_) {
    return { ok: false, error: "Vera proofread request failed." };
  } finally {
    veraProofreadBusy = false;
  }
}


async function callVeraTourTts(text, lang) {
  const cleanTxt = String(text || "").replace(/\s+/g, " ").trim().slice(0, 460);
  const cleanLang = (String(lang || "").toLowerCase() === "tl") ? "tl" : "en";
  if (!cleanTxt) return { ok: false, error: "Empty narration text." };
  try {
    const ses = getActiveSession();
    const ua = getEffectiveUserAgent() || `Mozilla/5.0 OneZenvarexWindows/${app.getVersion()}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const auth = await fetchLmsAjaxNonce(attempt > 0);
      if (!auth.ok) return { ok: false, error: auth.error };
      const body = new URLSearchParams({
        action: "zx_cm_vera_tts",
        nonce: auth.nonce,
        text: cleanTxt,
        lang: cleanLang
      }).toString();
      const res = await ses.fetch(auth.ajaxUrl, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": ua
        },
        body
      });
      const txtBody = await res.text().catch(() => "");
      if ((res.status === 403 || txtBody === "-1" || txtBody === "0") && attempt === 0) {
        lmsAjaxNonceCache.nonce = "";
        continue;
      }
      let json = null;
      try { json = JSON.parse(txtBody); } catch (_) {}
      if (json && json.success && json.data && typeof json.data.audio_data_uri === "string" && json.data.audio_data_uri.startsWith("data:audio/")) {
        return { ok: true, audio_data_uri: json.data.audio_data_uri };
      }
      const msg = (json && json.data && json.data.message) ? String(json.data.message) : "Vera voice unavailable.";
      return { ok: false, error: msg };
    }
    return { ok: false, error: "Session expired." };
  } catch (_) {
    return { ok: false, error: "Network error synthesizing Vera voice." };
  }
}

async function callVeraTourAsk(payload) {
  const p = (payload && typeof payload === "object") ? payload : {};
  const stepTitle = String(p.stepTitle || "").trim().slice(0, 120);
  const stepDesc = String(p.stepDesc || "").trim().slice(0, 360);
  const question = String(p.question || "").replace(/\s+/g, " ").trim().slice(0, 260);
  const audioBase64 = typeof p.audioBase64 === "string" ? p.audioBase64.replace(/\s+/g, "").slice(0, 2200000) : "";
  const audioMime = typeof p.audioMime === "string" ? p.audioMime.trim().slice(0, 40) : "audio/wav";
  const lang = (String(p.lang || "").toLowerCase() === "tl") ? "tl" : "en";
  const wantTts = p.wantTts !== false;
  if (!question && !audioBase64) return { ok: false, error: "Type or speak a follow-up question for Vera first." };
  try {
    const ses = getActiveSession();
    const ua = getEffectiveUserAgent() || `Mozilla/5.0 OneZenvarexWindows/${app.getVersion()}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const auth = await fetchLmsAjaxNonce(attempt > 0);
      if (!auth.ok) return { ok: false, error: auth.error };
      const fields = {
        action: "zx_cm_mobile_tour_ask",
        nonce: auth.nonce,
        step_title: stepTitle,
        step_desc: stepDesc,
        question,
        lang,
        want_tts: wantTts ? "1" : "0"
      };
      if (audioBase64) {
        fields.audio_b64 = audioBase64;
        fields.audio_mime = audioMime || "audio/wav";
      }
      const body = new URLSearchParams(fields).toString();
      const res = await ses.fetch(auth.ajaxUrl, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": ua
        },
        body
      });
      const txtBody = await res.text().catch(() => "");
      if ((res.status === 403 || txtBody === "-1" || txtBody === "0") && attempt === 0) {
        lmsAjaxNonceCache.nonce = "";
        continue;
      }
      let json = null;
      try { json = JSON.parse(txtBody); } catch (_) {}
      if (json && json.success && json.data && typeof json.data.answer === "string" && json.data.answer.trim()) {
        return {
          ok: true,
          answer: json.data.answer.trim(),
          heard_transcript: typeof json.data.heard_transcript === "string" ? json.data.heard_transcript.trim() : "",
          lang: json.data.lang === "tl" ? "tl" : "en",
          audio_data_uri: (typeof json.data.audio_data_uri === "string" && json.data.audio_data_uri.startsWith("data:audio/")) ? json.data.audio_data_uri : ""
        };
      }
      let msg = (json && json.data && json.data.message) ? String(json.data.message) : "Vera could not answer right now. Please try again.";
      if (audioBase64 && /enter or speak a question/i.test(msg)) {
        msg = "Update One Zenvarex LMS to v18.14.14+ for voice questions, or type your question below.";
      }
      return { ok: false, error: msg };
    }
    return { ok: false, error: "Session expired — sign in and try again." };
  } catch (_) {
    return { ok: false, error: "Network error reaching Vera. Please try again." };
  }
}

async function runVeraProofreadOnWebContents(wc, params, mode) {
  if (!wc || wc.isDestroyed()) return;
  const cleanMode = mode === "polish" ? "polish" : "grammar";
  const isEditable = !!(params && params.isEditable);
  const selected = (params && typeof params.selectionText === "string") ? params.selectionText : "";
  const hasSelection = selected.trim().length >= 2;

  let targetText = hasSelection ? selected : "";
  let replaceWholeField = false;

  if (isEditable && !hasSelection) {
    try {
      const fieldInfo = await wc.executeJavaScript(`(function(){
        var el = document.activeElement;
        if (!el) return null;
        var tag = (el.tagName || "").toUpperCase();
        if (tag === "TEXTAREA" || (tag === "INPUT" && !/^(password|hidden|file|checkbox|radio|number|date|time|color)$/i.test(el.type || "text"))) {
          return { text: String(el.value || ""), kind: "input" };
        }
        if (el.isContentEditable) {
          return { text: String(el.innerText || ""), kind: "ce" };
        }
        return null;
      })()`, true);
      if (fieldInfo && typeof fieldInfo.text === "string" && fieldInfo.text.trim().length >= 2) {
        targetText = fieldInfo.text;
        replaceWholeField = true;
      }
    } catch (_) {}
  }

  if (!targetText || targetText.trim().length < 2) {
    sendHudToast("Highlight text or type in a reply box first");
    return;
  }

  sendHudToast(cleanMode === "polish" ? "Vera is polishing tone (Free API)..." : "Vera is checking grammar (Free API)...");
  const res = await callVeraProofread(targetText, cleanMode);
  if (!res || !res.ok || !res.text) {
    sendHudToast((res && res.error) || "Vera proofread unavailable", "warn");
    return;
  }

  if (!res.changed) {
    sendHudToast("Already clean — no grammar changes needed");
    return;
  }

  if (isEditable && !wc.isDestroyed()) {
    try {
      if (replaceWholeField) {
        await wc.executeJavaScript(`(function(){
          var el = document.activeElement;
          if (!el) return false;
          el.focus();
          if (typeof el.select === "function") { el.select(); return true; }
          if (el.isContentEditable) {
            var r = document.createRange();
            r.selectNodeContents(el);
            var s = window.getSelection();
            s.removeAllRanges();
            s.addRange(r);
            return true;
          }
          return false;
        })()`, true);
      }
      wc.focus();
      await wc.insertText(res.text);
      sendHudToast(cleanMode === "polish" ? "Polished with Vera · Ctrl+Z to undo" : "Grammar fixed by Vera · Ctrl+Z to undo");
      return;
    } catch (_) {}
  }

  copyTextToClipboard(res.text);
  sendHudToast("Copied Vera-corrected text to clipboard");
}

function buildWebContentsContextMenu(wc, params, opts) {
  if (!wc || wc.isDestroyed()) return;
  const o = opts || {};
  const targetWin = (o.win && !o.win.isDestroyed()) ? o.win : mainWindow;
  if (!targetWin || targetWin.isDestroyed()) return;
  const items = [];
  if (params && params.misspelledWord) {
    const sug = Array.isArray(params.dictionarySuggestions) ? params.dictionarySuggestions.slice(0, 5) : [];
    if (sug.length > 0) {
      for (const word of sug) {
        items.push({
          label: word,
          click: () => { try { if (!wc.isDestroyed()) wc.replaceMisspelling(word); } catch (_) {} }
        });
      }
    } else {
      items.push({ label: "No spelling suggestions", enabled: false });
    }
    items.push({
      label: `Add "${params.misspelledWord.slice(0, 32)}" to Dictionary`,
      click: () => { try { if (!wc.isDestroyed() && wc.session) wc.session.addWordToSpellCheckerDictionary(params.misspelledWord); } catch (_) {} }
    });
    items.push({ type: "separator" });
  }
  const hasSelText = !!(params && typeof params.selectionText === "string" && params.selectionText.trim().length >= 2);
  if ((params && params.isEditable) || hasSelText) {
    items.push(
      {
        label: "Fix Grammar & Spelling (Vera · Free)",
        enabled: !veraProofreadBusy,
        click: () => { runVeraProofreadOnWebContents(wc, params, "grammar").catch(() => {}); }
      },
      {
        label: "Polish Executive Tone (Vera · Free)",
        enabled: !veraProofreadBusy,
        click: () => { runVeraProofreadOnWebContents(wc, params, "polish").catch(() => {}); }
      },
      { type: "separator" }
    );
  }
  if (params && params.isEditable) {
    items.push({ role: "undo" }, { role: "redo" }, { type: "separator" });
    items.push({ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" });
  } else if (params && params.selectionText) {
    items.push({ role: "copy" });
  }
  if (params && params.linkURL && /^https?:\/\//i.test(params.linkURL)) {
    if (items.length) items.push({ type: "separator" });
    items.push(
      { label: "Open Link in Default Browser", click: () => shell.openExternal(params.linkURL) },
      { label: "Copy Link Address", click: () => { copyTextToClipboard(params.linkURL); sendHudToast("Copied link address"); } }
    );
  }
  if (!o.isQuickVera) {
    if (items.length) items.push({ type: "separator" });
    const refreshLabel = o.tabKey ? `Refresh ${ROUTE_TITLES[o.tabKey] || "Tab"}` : "Refresh Window";
    items.push(
      {
        label: refreshLabel,
        click: () => {
          if (o.tabKey) reloadTabByKey(o.tabKey, false);
          else if (!wc.isDestroyed()) wc.reload();
        }
      },
      { label: "Print / Save as PDF", click: () => { if (!wc.isDestroyed()) wc.print({ printBackground: true }); } }
    );
  }
  if (items.length) {
    Menu.buildFromTemplate(items).popup({ window: targetWin });
  }
}


function openPopoutChatWindow(opts) {
  const o = (opts && typeof opts === "object") ? opts : {};
  const silentWarm = !!o.silent;
  if (!silentWarm && chatDrawerView) destroyChatDrawerView();
  let targetUrl = ROUTES.chat + "&zx_popout=1";
  if (typeof o.url === "string" && isPrimarySiteUrl(o.url)) {
    targetUrl = o.url;
  } else {
    if (o.mode && ["direct", "batches", "team"].includes(String(o.mode))) {
      targetUrl += "&zx_cmode=" + encodeURIComponent(String(o.mode));
    }
    if (Number(o.regId || 0) > 0) {
      targetUrl += "&reg_id=" + encodeURIComponent(String(Number(o.regId)));
    }
  }
  if (popoutChatWindow && !popoutChatWindow.isDestroyed()) {
    if (silentWarm) return;
    try {
      if (popoutChatWindow.isMinimized()) popoutChatWindow.restore();
      popoutChatWindow.show();
      popoutChatWindow.focus();
      pushShellState();
      if (typeof o.url === "string" && isPrimarySiteUrl(o.url) && popoutChatWindow.webContents.getURL() !== targetUrl) {
        popoutChatWindow.loadURL(targetUrl).catch(() => {});
      } else {
        try { popoutChatWindow.webContents.executeJavaScript('window.dispatchEvent(new Event("resize"));', false).catch(() => {}); } catch (_) {}
      }
      return;
    } catch (_) {}
  }
  const iconPath = getPlatformIconPath();
  const isMac = process.platform === "darwin";
  const popOpts = {
    title: "Live Chat",
    width: 480,
    height: 760,
    minWidth: 380,
    minHeight: 540,
    show: !silentWarm,
    backgroundColor: appState.theme === "dark" ? "#0c1b24" : "#f4f7fa",
    icon: iconPath,
    titleBarStyle: isMac ? "hiddenInset" : "hidden",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      session: getActiveSession(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: false,
      v8CacheOptions: "bypassHeatCheck"
    }
  };
  if (isMac) {
    popOpts.trafficLightPosition = { x: 12, y: 14 };
  } else {
    popOpts.titleBarOverlay = {
      color: "#11284b",
      symbolColor: "#e2e8f0",
      height: TOPBAR_HEIGHT
    };
  }
  const pop = new BrowserWindow(popOpts);
  popoutChatWindow = pop;
  popOutWindows.add(pop);
  pushShellState();
  // Lock window title strictly to "Live Chat" (or "(N) Live Chat" when unread) — strips WordPress suffix
  pop.on("page-title-updated", (ev, rawTitle) => {
    ev.preventDefault();
    const mCnt = String(rawTitle || "").match(/^\((\d+\+?)\)\s*/);
    const cleanT = mCnt ? `(${mCnt[1]}) Live Chat` : "Live Chat";
    if (!pop.isDestroyed()) pop.setTitle(cleanT);
  });
  pop.on("show", () => pushShellState());
  pop.on("hide", () => pushShellState());
  pop.on("minimize", () => pushShellState());
  pop.on("restore", () => pushShellState());
  pop.on("focus", () => { try { pop.flashFrame(false); } catch (_) {} });
  // Hide-on-close keeps Pop-Out Chat warm in memory (< 20ms instant reopen & active minimized alerts!)
  pop.on("close", (ev) => {
    if (!isQuitting && pop && !pop.isDestroyed()) {
      ev.preventDefault();
      pop.hide();
      pushShellState();
    }
  });
  pop.on("closed", () => {
    popOutWindows.delete(pop);
    if (popoutChatWindow === pop) popoutChatWindow = null;
    pushShellState();
  });
  const wc = pop.webContents;
  if (!baseUserAgent) baseUserAgent = wc.getUserAgent();
  wc.setUserAgent(getEffectiveUserAgent());
  attachPopOutShortcuts(wc);
  wc.on("context-menu", (_event, params) => {
    buildWebContentsContextMenu(wc, params, { win: pop, tabKey: "" });
  });
  wc.on("will-navigate", (event, url) => {
    if (!url || url.startsWith("file://")) return;
    if (!isInAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });
  // Handle target="_blank" links cleanly (uploaded files, Zoom Huddles, Drive links -> OS browser)
  wc.setWindowOpenHandler(({ url: nextUrl }) => {
    if (!nextUrl) return { action: "deny" };
    if (isZenvarexAdminUrl(nextUrl) && nextUrl.includes("page=zenvarex-chat") && !nextUrl.includes("zx_popout=1")) {
      showAndFocusMain();
      handleRouteKey("chat");
      return { action: "deny" };
    }
    if (/^https?:\/\//i.test(nextUrl)) {
      shell.openExternal(nextUrl).catch(() => {});
    }
    return { action: "deny" };
  });
  wc.on("dom-ready", () => {
    try { wc.setZoomFactor(appState.zoomFactor || 1.0); } catch (_) {}
    const curUrl = wc.getURL() || "";
    const cssJobs = [];
    if (isZenvarexAdminUrl(curUrl)) {
      const css = appState.cleanAppMode ? CLEAN_DESKTOP_CSS : ELECTRON_HIDE_THEME_BTN_CSS;
      cssJobs.push(wc.insertCSS(css, { cssOrigin: "author" }).catch(() => {}));
    }
    const barPad = isMac ? "0 14px 0 76px" : "0 144px 0 12px";
    const popBarCss = `
      html.zx-chat-popout,
      html.zx-chat-popout body {
        height: 100% !important;
        max-height: 100vh !important;
        overflow: hidden !important;
        margin: 0 !important;
      }
      html body.wp-admin #wpwrap,
      html.zx-chat-popout body.wp-admin #wpwrap,
      body.zxm-popout-mode {
        padding-top: ${TOPBAR_HEIGHT}px !important;
        box-sizing: border-box !important;
      }
      html.zx-chat-popout body.wp-admin #wpwrap {
        height: 100vh !important;
        min-height: 0 !important;
        overflow: hidden !important;
      }
      #zxd-popout-bar {
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
        height: ${TOPBAR_HEIGHT}px !important;
        padding: ${barPad} !important;
        background: linear-gradient(90deg, #09151d 0%, #0e2136 55%, #11284b 100%) !important;
        border-bottom: 1px solid rgba(6, 188, 211, 0.24) !important;
        display: flex !important;
        align-items: center !important;
        gap: 9px !important;
        box-sizing: border-box !important;
        -webkit-app-region: drag !important;
        user-select: none !important;
        z-index: 2147483640 !important;
        font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Inter, sans-serif !important;
      }
      #zxd-popout-bar .zxd-pb-logo {
        width: 28px !important;
        height: 28px !important;
        border-radius: 50% !important;
        object-fit: contain !important;
        display: block !important;
        flex-shrink: 0 !important;
        box-shadow: 0 2px 6px rgba(0, 179, 206, 0.32) !important;
      }
      #zxd-popout-bar .zxd-pb-title {
        font-size: 13.5px !important;
        font-weight: 800 !important;
        letter-spacing: -0.01em !important;
        color: #ffffff !important;
        line-height: 1 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
      }
      #zxd-popout-bar .zxd-pb-dock {
        margin-left: auto !important;
        height: 26px !important;
        padding: 0 9px !important;
        border-radius: 7px !important;
        border: 1px solid rgba(103, 232, 249, 0.34) !important;
        background: rgba(6, 188, 211, 0.16) !important;
        color: #cffafe !important;
        font-family: inherit !important;
        font-size: 11px !important;
        font-weight: 700 !important;
        display: inline-flex !important;
        align-items: center !important;
        gap: 5px !important;
        cursor: pointer !important;
        -webkit-app-region: no-drag !important;
        transition: background-color 0.13s ease, border-color 0.13s ease, color 0.13s ease !important;
      }
      #zxd-popout-bar .zxd-pb-dock:hover {
        background: rgba(6, 188, 211, 0.3) !important;
        border-color: #67e8f9 !important;
        color: #ffffff !important;
      }
    `;
    cssJobs.push(wc.insertCSS(popBarCss, { cssOrigin: "author" }).catch(() => {}));
    Promise.all(cssJobs).then(() => {
      if (pop.isDestroyed() || wc.isDestroyed()) return;
      if (isPrimarySiteUrl(curUrl)) {
        let logoDataUrl = "";
        try {
          if (!openPopoutChatWindow._logoUri) {
            const pngBuf = fs.readFileSync(path.join(__dirname, "icon.png"));
            openPopoutChatWindow._logoUri = "data:image/png;base64," + pngBuf.toString("base64");
          }
          logoDataUrl = openPopoutChatWindow._logoUri;
        } catch (_) {}
        const m = JSON.stringify(appState.themeMode || appState.theme || "light");
        const r = JSON.stringify(appState.theme === "dark" ? "dark" : "light");
        const ca = (appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute) ? "1" : "0";
        const lUri = JSON.stringify(logoDataUrl);
        wc.executeJavaScript(`(function(){try{document.documentElement.classList.add("zx-is-electron");document.documentElement.setAttribute("data-zx-theme-mode",${m});document.documentElement.setAttribute("data-zx-theme",${r});document.documentElement.setAttribute("data-zx-chat-alerts","${ca}");if(!document.getElementById("zxd-popout-bar")&&document.body){var b=document.createElement("header");b.id="zxd-popout-bar";var img=document.createElement("img");img.className="zxd-pb-logo";img.alt="One Zenvarex";if(${lUri})img.src=${lUri};var t=document.createElement("span");t.className="zxd-pb-title";t.textContent="Live Chat";var d=document.createElement("button");d.type="button";d.className="zxd-pb-dock";d.title="Dock back into One Zenvarex right drawer";d.innerHTML='<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="15" y1="3" x2="15" y2="21"></line></svg><span>Dock</span>';d.addEventListener("click",function(){if(window.OneZenvarexDesktop&&typeof window.OneZenvarexDesktop.dockChatDrawer==="function")window.OneZenvarexDesktop.dockChatDrawer();});b.appendChild(img);b.appendChild(t);b.appendChild(d);document.body.insertBefore(b,document.body.firstChild);}window.dispatchEvent(new Event("resize"));setTimeout(function(){window.dispatchEvent(new Event("resize"));},120);}catch(_){}})()`, false).catch(() => {});
      }
    }).catch(() => {});
  });
  wc.on("render-process-gone", (_ev, details) => {
    if (isQuitting || !details || details.reason === "clean-exit" || pop.isDestroyed() || wc.isDestroyed()) return;
    if (canAutoRecoverCrash("pop:chat")) {
      wc.loadURL(wc.getURL() || targetUrl).catch(() => {});
    }
  });
  wc.loadURL(targetUrl).catch(() => {});
}

function popOutRouteWindow(routeKey) {
  const url = ROUTES[routeKey];
  if (!url || routeKey === "verify") return;
  const routeTitle = ROUTE_TITLES[routeKey] || "One Zenvarex";
  const title = routeTitle + " — One Zenvarex";
  const iconPath = getPlatformIconPath();
  const pop = new BrowserWindow({
    title,
    width: 1280,
    height: 820,
    minWidth: 820,
    minHeight: 560,
    backgroundColor: appState.theme === "dark" ? "#0c1b24" : "#f4f7fa",
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      session: getActiveSession(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      v8CacheOptions: "bypassHeatCheck"
    }
  });
  popOutWindows.add(pop);
  pop.on("closed", () => {
    popOutWindows.delete(pop);
  });
  const wc = pop.webContents;
  if (!baseUserAgent) baseUserAgent = wc.getUserAgent();
  wc.setUserAgent(getEffectiveUserAgent());
  attachPopOutShortcuts(wc);
  wc.on("context-menu", (_event, params) => {
    buildWebContentsContextMenu(wc, params, { win: pop, tabKey: "" });
  });
  wc.on("dom-ready", () => {
    try { wc.setZoomFactor(appState.zoomFactor || 1.0); } catch (_) {}
    const curUrl = wc.getURL() || "";
    if (isZenvarexAdminUrl(curUrl)) {
      const css = appState.cleanAppMode ? CLEAN_DESKTOP_CSS : ELECTRON_HIDE_THEME_BTN_CSS;
      wc.insertCSS(css, { cssOrigin: "author" }).catch(() => {});
    }
    if (isPrimarySiteUrl(curUrl)) {
      const m = JSON.stringify(appState.themeMode || appState.theme || "light");
      const r = JSON.stringify(appState.theme === "dark" ? "dark" : "light");
      const ca = (appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute) ? "1" : "0";
      wc.executeJavaScript(`(function(){try{document.documentElement.setAttribute("data-zx-theme-mode",${m});document.documentElement.setAttribute("data-zx-theme",${r});document.documentElement.setAttribute("data-zx-chat-alerts","${ca}");}catch(_){}})()`, false).catch(() => {});
    }
  });
  wc.on("render-process-gone", (_ev, details) => {
    if (isQuitting || !details || details.reason === "clean-exit" || pop.isDestroyed() || wc.isDestroyed()) return;
    if (canAutoRecoverCrash("pop:" + routeKey)) {
      const targetUrl = wc.getURL() || url;
      wc.loadURL(targetUrl).catch(() => {});
      sendHudToast(`Recovered ${routeTitle} window`);
    }
  });
  wc.setWindowOpenHandler(({ url: nextUrl }) => {
    if (!nextUrl) return { action: "deny" };
    if (isPrimarySiteUrl(nextUrl) || isAllowedAuthUrl(nextUrl)) {
      wc.loadURL(nextUrl).catch(() => {});
      return { action: "deny" };
    }
    if (/^https?:\/\//i.test(nextUrl)) shell.openExternal(nextUrl);
    return { action: "deny" };
  });
  wc.loadURL(url).catch(() => {});
  sendHudToast(`Popped out ${routeTitle}`);
}

function showSidebarContextMenu(routeKey) {
  if (!mainWindow || mainWindow.isDestroyed() || !routeKey || !ROUTES[routeKey]) return;
  const label = ROUTE_TITLES[routeKey] || routeKey;
  const url = ROUTES[routeKey];
  const isVerify = routeKey === "verify";
  const entry = tabPool.get(routeKey);
  const items = [];

  if (isVerify) {
    items.push(
      { label: "Open /verify/ Portal in Browser", click: () => shell.openExternal(url) },
      { label: "Copy Portal Link", click: () => { copyTextToClipboard(url); sendHudToast("Copied /verify/ link"); } }
    );
  } else {
    items.push({ label: `Open ${label}`, click: () => handleRouteKey(routeKey) });
    if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
      items.push({
        label: "Reload Tab",
        click: () => {
          if (activeTab === routeKey) {
            reloadActiveTab(false);
          } else {
            entry.view.webContents.reload();
            sendHudToast(`Reloading ${label}...`);
          }
        }
      });
    }
    items.push(
      { type: "separator" },
      { label: "Open in Split View (Ctrl+\\)", click: () => handleSplitAction({ action: "open", routeKey }) },
      { label: "Pop Out in New Window", click: () => popOutRouteWindow(routeKey) },
      { label: "Open in Default Browser", click: () => shell.openExternal(url) },
      { label: "Copy Module Link", click: () => { copyTextToClipboard(url); sendHudToast(`Copied ${label} link`); } },
      { label: "Copy App Deep Link (onezenvarex://)", click: () => { copyTextToClipboard(`${DEEP_LINK_PROTOCOL}://${routeKey}`); sendHudToast(`Copied onezenvarex://${routeKey}`); } }
    );
  }
  Menu.buildFromTemplate(items).popup({ window: mainWindow });
}

let activeGpuLabel = "";
function refreshActiveGpuInfo() {
  if (!app || typeof app.getGPUInfo !== "function") return;
  app.getGPUInfo("basic").then((info) => {
    try {
      const devs = info && Array.isArray(info.gpuDevice) ? info.gpuDevice : [];
      const active = devs.find((d) => d && d.active) || devs[0];
      let label = "";
      if (active) {
        const desc = String(active.description || active.deviceString || "").trim();
        if (desc) {
          label = desc;
        } else {
          const vid = Number(active.vendorId || 0);
          if (vid === 0x10de) label = "NVIDIA Dedicated GPU";
          else if (vid === 0x1002) label = "AMD Radeon GPU";
          else if (vid === 0x8086) label = "Intel Graphics";
          else label = "Hardware GPU";
        }
      }
      if (!label && info && info.auxAttributes && info.auxAttributes.glRenderer) {
        const m = String(info.auxAttributes.glRenderer).match(/(NVIDIA[^,)]+|AMD Radeon[^,)]+|Intel[^,)]+)/i);
        if (m) label = m[1].trim();
      }
      if (label && label !== activeGpuLabel) {
        activeGpuLabel = label;
        pushShellState();
      }
    } catch (_) {}
  }).catch(() => {});
}

function getActiveDisplayObj() {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      return screen.getDisplayMatching(mainWindow.getBounds());
    }
    return screen.getPrimaryDisplay();
  } catch (_) {
    return null;
  }
}

function getActiveDisplayKey() {
  const d = getActiveDisplayObj();
  if (!d || !d.size) return "default";
  return `${d.id || 0}:${d.size.width}x${d.size.height}@${d.scaleFactor || 1}`;
}

function getActiveDisplayTelemetry() {
  const d = getActiveDisplayObj();
  if (!d || !d.size) return { label: "Standard Display", isHdr: false, physW: 0, physH: 0, scalePct: 100, hz: 0 };
  const sf = Number(d.scaleFactor || 1);
  const physW = Math.round(d.size.width * sf);
  const physH = Math.round(d.size.height * sf);
  const scalePct = Math.round(sf * 100);
  const hz = Number(d.displayFrequency || 0);
  const dpc = Number(d.depthPerComponent || 8);
  const cs = String(d.colorSpace || "");
  const isHdr = dpc >= 10 || /hdr|scrgb|bt2020|p3/i.test(cs);
  const parts = [`${physW}×${physH}`, `${scalePct}% DPI`];
  if (hz > 0) parts.push(`${hz}Hz`);
  if (isHdr) parts.push("HDR/Wide Gamut");
  return { label: parts.join(" · "), isHdr, physW, physH, scalePct, hz };
}

function computeAutoFitZoom() {
  if (!mainWindow || mainWindow.isDestroyed()) return 1.0;
  const [cw, ch] = mainWindow.getContentSize();
  const topY = mainWindow.isFullScreen() ? 0 : TOPBAR_HEIGHT;
  const usableH = Math.max(0, ch - topY);
  const usableW = Math.max(0, cw);
  if (usableH < 720 || usableW < 1260) return 0.9;
  if (usableH < 810 || usableW < 1420) return 0.94;
  return 1.0;
}

function applyGlobalZoom(nextFactor, opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const clamped = Math.max(0.7, Math.min(1.5, Math.round(Number(nextFactor || 1.0) * 100) / 100));
  const prevZoom = appState.zoomFactor || 1.0;
  const prevAuto = appState.autoFitZoom !== false;
  if (o.fromAutoFit) {
    appState.autoFitZoom = true;
    if (Math.abs(clamped - prevZoom) < 0.001 && prevAuto === true && o.silent) {
      return;
    }
  } else {
    appState.autoFitZoom = false;
    if (!appState.monitorZoomMap || typeof appState.monitorZoomMap !== "object") appState.monitorZoomMap = {};
    appState.monitorZoomMap[getActiveDisplayKey()] = clamped;
  }
  appState.zoomFactor = clamped;
  for (const entry of tabPool.values()) {
    if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
      try { entry.view.webContents.setZoomFactor(clamped); } catch (_) {}
    }
  }
  for (const pop of popOutWindows) {
    if (pop && !pop.isDestroyed() && pop.webContents && !pop.webContents.isDestroyed()) {
      try { pop.webContents.setZoomFactor(clamped); } catch (_) {}
    }
  }
  if (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed()) {
    try { chatDrawerView.webContents.setZoomFactor(clamped); } catch (_) {}
  }
  if (notifPanelView && notifPanelView.webContents && !notifPanelView.webContents.isDestroyed()) {
    try { notifPanelView.webContents.setZoomFactor(clamped); } catch (_) {}
  }
  repositionNotifPanel();
  repositionChatDrawer();
  pushShellState();
  if (!o.silent) {
    const lbl = appState.autoFitZoom
      ? `Auto-Fit Zoom · ${Math.round(clamped * 100)}%`
      : `Zoom ${Math.round(clamped * 100)}%`;
    sendHudToast(lbl);
  }
  saveAppState();
}

let autoFitZoomTimer = null;
function scheduleAutoFitZoom(delayMs, silent) {
  if (appState.autoFitZoom === false) return;
  if (autoFitZoomTimer) clearTimeout(autoFitZoomTimer);
  autoFitZoomTimer = setTimeout(() => {
    autoFitZoomTimer = null;
    if (appState.autoFitZoom === false) return;
    applyGlobalZoom(computeAutoFitZoom(), { fromAutoFit: true, silent: silent !== false });
  }, Math.max(0, Number(delayMs || 0)));
}

const VERA_TOGGLE_JS = `(function(){
  var ov1 = document.getElementById("zx-vcmd-ov");
  if (ov1 && ov1.classList.contains("is-open")) {
    var c1 = document.getElementById("zx-vcmd-close-btn");
    if (c1) c1.click();
    else { ov1.classList.remove("is-open"); ov1.setAttribute("aria-hidden", "true"); }
    return false;
  }
  var ov2 = document.getElementById("zxm-ops-copilot-sheet");
  if (ov2 && ov2.classList.contains("is-open")) {
    var c2 = document.getElementById("zxm-ops-close");
    if (c2) c2.click();
    else ov2.classList.remove("is-open");
    return false;
  }
  if (typeof window.zxOpenVera === "function") {
    window.zxOpenVera();
    return true;
  }
  var f = document.getElementById("zx-vcmd-fab") || document.getElementById("zxm-ops-ai-btn") || document.getElementById("zxm-vera-fab");
  if (f) {
    f.click();
    return true;
  }
  return false;
})()`;

function openVeraInActiveTab() {
  if (notifPanelOpen) hideNotifPanel(false, true);
  if (chatDrawerOpen) hideChatDrawer(false, true);
  let layoutChanged = false;
  if (splitTab) {
    if (findBarOpen && findTargetTab === splitTab) closeFindBar(false);
    splitTab = "";
    appState.splitTab = "";
    focusedSplitPane = "left";
    layoutChanged = true;
    saveAppState();
  }
  if (settingsOpen || shortcutsOpen) {
    settingsOpen = false;
    shortcutsOpen = false;
    layoutChanged = true;
  }
  if (layoutChanged) {
    updateAllViewBounds();
    pushShellState();
  }
  const entry = getActiveEntry();
  const wc = entry && entry.view && !entry.view.webContents.isDestroyed() ? entry.view.webContents : null;
  const curUrl = wc ? (wc.getURL() || "") : "";
  const isLmsView = !!(isZenvarexAdminUrl(curUrl) || (isPrimarySiteUrl(curUrl) && curUrl.includes("zx_cm_app=1")));

  if (!wc || !isLmsView) {
    pendingOpenVeraTab = "home";
    switchToTab("home");
    const homeEntry = tabPool.get("home");
    if (homeEntry && homeEntry.ready && homeEntry.view && !homeEntry.view.webContents.isDestroyed()) {
      pendingOpenVeraTab = "";
      try { homeEntry.view.webContents.focus(); } catch (_) {}
      homeEntry.view.webContents.executeJavaScript(VERA_TOGGLE_JS, true)
        .then((isNowOpen) => {
          homeEntry.veraOpen = !!isNowOpen;
          if (activeTab === "home") pushShellState();
        })
        .catch(() => {});
    }
    return;
  }

  try { wc.focus(); } catch (_) {}
  wc.executeJavaScript(VERA_TOGGLE_JS, true)
    .then((isNowOpen) => {
      entry.veraOpen = !!isNowOpen;
      if (activeTab === entry.key) pushShellState();
    })
    .catch(() => {});
}

function toggleFullscreen() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
}

function attachPopOutShortcuts(wc) {
  wc.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const isMac = process.platform === "darwin";
    const cmdOrCtrl = isMac ? (input.meta && !input.control) : (input.control && !input.meta);
    const shift = !!input.shift;
    const alt = !!input.alt;
    const key = (input.key || "").toLowerCase();
    const code = (input.code || "").toLowerCase();

    // Allow holding zoom keys for continuous scaling
    if (cmdOrCtrl && !alt) {
      if (key === "+" || key === "=" || (shift && code === "equal") || code === "numpadadd") {
        event.preventDefault();
        try { wc.setZoomFactor(Math.min(1.5, Math.round(((wc.getZoomFactor() || 1.0) + 0.1) * 100) / 100)); } catch (_) {}
        return;
      }
      if (!shift && (key === "-" || code === "minus" || code === "numpadsubtract")) {
        event.preventDefault();
        try { wc.setZoomFactor(Math.max(0.7, Math.round(((wc.getZoomFactor() || 1.0) - 0.1) * 100) / 100)); } catch (_) {}
        return;
      }
      if (!shift && (key === "0" || code === "digit0" || code === "numpad0")) {
        event.preventDefault();
        try { wc.setZoomFactor(1.0); } catch (_) {}
        return;
      }
    }

    if (input.isAutoRepeat) return;

    if (key === "f5" || (cmdOrCtrl && !alt && !shift && key === "r")) {
      event.preventDefault();
      if (!wc.isDestroyed()) wc.reload();
      return;
    }
    if (cmdOrCtrl && shift && !alt && key === "r") {
      event.preventDefault();
      if (!wc.isDestroyed()) wc.reloadIgnoringCache();
      return;
    }
    if (cmdOrCtrl && !alt && !shift && key === "p") {
      event.preventDefault();
      if (!wc.isDestroyed()) wc.print({ printBackground: true });
      return;
    }
    if (alt && !cmdOrCtrl && !shift && key === "arrowleft" && canWcGoBack(wc)) {
      event.preventDefault();
      wcGoBack(wc);
      return;
    }
    if (alt && !cmdOrCtrl && !shift && key === "arrowright" && canWcGoForward(wc)) {
      event.preventDefault();
      wcGoForward(wc);
    }
  });
}

function attachShortcuts(wc, ownerTabKey) {
  const resolveShortcutTabKey = () => {
    if (ownerTabKey && (ownerTabKey === activeTab || ownerTabKey === splitTab) && tabPool.has(ownerTabKey)) {
      return ownerTabKey;
    }
    return getFocusedTabKey();
  };
  wc.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const isMac = process.platform === "darwin";
    const cmdOrCtrl = isMac ? (input.meta && !input.control) : (input.control && !input.meta);
    const shift = !!input.shift;
    const alt = !!input.alt;
    const key = (input.key || "").toLowerCase();
    const code = (input.code || "").toLowerCase();

    // Spotlight Tour modal lock: allow Esc (close) and standard text-edit shortcuts (Ctrl+C/V/X/A/Z/Y) in Follow-Up input
    if (tourOpen) {
      if (key === "escape" && !input.isAutoRepeat) {
        event.preventDefault();
        finishSpotlightTour(true);
        return;
      }
      const isTextEditKey = cmdOrCtrl && !alt && !shift && (key === "c" || key === "v" || key === "x" || key === "a" || key === "z" || key === "y");
      if (!isTextEditKey && (cmdOrCtrl || alt || key === "f1" || key === "f5" || key === "f11")) {
        event.preventDefault();
      }
      return;
    }

    // Zoom shortcuts (handled before !shift & auto-repeat guards so Ctrl++ / Ctrl+Shift+= works on all keyboards)
    if (cmdOrCtrl && !alt) {
      if (key === "+" || key === "=" || (shift && code === "equal") || code === "numpadadd") {
        event.preventDefault();
        applyGlobalZoom((appState.zoomFactor || 1.0) + 0.05);
        return;
      }
      if (!shift && (key === "-" || code === "minus" || code === "numpadsubtract")) {
        event.preventDefault();
        applyGlobalZoom((appState.zoomFactor || 1.0) - 0.05);
        return;
      }
      if (!shift && (key === "0" || code === "digit0" || code === "numpad0")) {
        event.preventDefault();
        applyGlobalZoom(1.0);
        return;
      }
    }

    // Prevent key-hold flicker on all toggle & navigation shortcuts
    if (input.isAutoRepeat) return;

    if (key === "f11") {
      event.preventDefault();
      toggleFullscreen();
      return;
    }

    if (key === "f1") {
      event.preventDefault();
      resetTransientSplitUI(true);
      settingsOpen = false;
      shortcutsOpen = !shortcutsOpen;
      updateAllViewBounds();
      pushShellState();
      return;
    }

    if (key === "escape") {
      if (notifPanelOpen) {
        event.preventDefault();
        hideNotifPanel(true);
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.focus(); } catch (_) {}
        return;
      }
      if (chatDrawerOpen) {
        event.preventDefault();
        hideChatDrawer(true);
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.focus(); } catch (_) {}
        return;
      }
      if (splitMenuOpen) {
        event.preventDefault();
        hideSplitMenu(true);
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.focus(); } catch (_) {}
        return;
      }
      if (splitDragActive) {
        event.preventDefault();
        endSplitDrag(true);
        return;
      }
      if (shortcutsOpen && !shortcutCaptureActive) {
        event.preventDefault();
        shortcutsOpen = false;
        updateAllViewBounds();
        pushShellState();
        return;
      }
      if (settingsOpen) {
        event.preventDefault();
        settingsOpen = false;
        updateAllViewBounds();
        pushShellState();
        return;
      }
      if (findBarOpen) {
        event.preventDefault();
        closeFindBar(true);
        return;
      }
      if (worldClockOpen) {
        event.preventDefault();
        worldClockOpen = false;
        updateAllViewBounds();
        pushShellState();
        return;
      }
      if (chatAlertOpen) {
        event.preventDefault();
        dismissChatAlertStrip();
        return;
      }
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen()) {
        event.preventDefault();
        mainWindow.setFullScreen(false);
        return;
      }
    }

    // Ctrl+Tab (previous tab) uses physical Control on both Windows & macOS
    if (input.control && !input.meta && !alt && !shift && key === "tab") {
      if (previousTab && ROUTES[previousTab] && previousTab !== activeTab) {
        event.preventDefault();
        switchToTab(previousTab);
        return;
      }
    }

    if (cmdOrCtrl && !alt && !shift) {
      if (key === "1") { event.preventDefault(); handleRouteKey("home"); return; }
      if (key === "2") { event.preventDefault(); handleRouteKey("registrations"); return; }
      if (key === "3") { event.preventDefault(); handleRouteKey("attendance"); return; }
      if (key === "4") { event.preventDefault(); handleRouteKey("materials"); return; }
      if (key === "5") { event.preventDefault(); handleRouteKey("exams"); return; }
      if (key === "6") { event.preventDefault(); handleRouteKey("coaching"); return; }
      if (key === "7") { event.preventDefault(); handleRouteKey("certificates"); return; }
      if (key === "8") { event.preventDefault(); handleRouteKey("facilitators"); return; }
      if (key === "9") { event.preventDefault(); handleRouteKey("courses"); return; }
      if (key === "r") {
        event.preventDefault();
        reloadTabByKey(resolveShortcutTabKey(), false);
        return;
      }
      if (key === "p") {
        event.preventDefault();
        const e = tabPool.get(resolveShortcutTabKey()) || getActiveEntry();
        if (e && !e.view.webContents.isDestroyed()) e.view.webContents.print({ printBackground: true });
        return;
      }
    }

    // Dynamic customizable shortcut dispatch (v3.2.9 — paused while recording a new shortcut in UI)
    if (!shortcutCaptureActive) {
      const pressedAcc = inputToAccelerator(input);
      if (pressedAcc) {
        const effMap = getEffectiveShortcutMap();
        let matchedId = "";
        for (const def of SHORTCUT_DEFS) {
          if (!def.isGlobal && effMap[def.id] === pressedAcc) {
            matchedId = def.id;
            break;
          }
        }
        if (matchedId) {
          event.preventDefault();
          if (matchedId === "popoutChat") { togglePopoutChatWindow(); return; }
          if (matchedId === "toggleNotif") { toggleNotifPanel(null); return; }
          if (matchedId === "openVera") { openVeraInActiveTab(); return; }
          if (matchedId === "toggleSplit") { handleSplitAction({ action: "toggle" }); return; }
          if (matchedId === "swapSplit") { handleSplitAction({ action: "swap" }); return; }
          if (matchedId === "focusFilter") {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.focus();
              mainWindow.webContents.send("zx-focus-filter");
            }
            return;
          }
          if (matchedId === "findInPage") { openFindBar(resolveShortcutTabKey()); return; }
          if (matchedId === "goHome") { handleRouteKey("home"); return; }
          if (matchedId === "goRegistrations") { handleRouteKey("registrations"); return; }
          if (matchedId === "goMasterSchedule") { handleRouteKey("master-schedule"); return; }
          if (matchedId === "goAnalytics") { handleRouteKey("analytics"); return; }
          if (matchedId === "goAutomations") { handleRouteKey("automations"); return; }
          if (matchedId === "goBackup") { handleRouteKey("backup"); return; }
          if (matchedId === "goApp") { handleRouteKey("app"); return; }
          if (matchedId === "worldClock") {
            toggleWorldClock();
            return;
          }
          if (matchedId === "toggleTheme") { toggleAppTheme(false); return; }
          if (matchedId === "toggleSidebar") {
            appState.sidebarCollapsed = !appState.sidebarCollapsed;
            updateAllViewBounds();
            pushShellState();
            saveAppState();
            return;
          }
          if (matchedId === "openSettings") {
            resetTransientSplitUI(true);
            shortcutsOpen = false;
            settingsOpen = !settingsOpen;
            if (settingsOpen) collectDiagnostics();
            updateAllViewBounds();
            pushShellState();
            return;
          }
          if (matchedId === "openShortcuts") {
            resetTransientSplitUI(true);
            settingsOpen = false;
            shortcutsOpen = !shortcutsOpen;
            updateAllViewBounds();
            pushShellState();
            return;
          }
          if (matchedId === "hardReload") { reloadTabByKey(resolveShortcutTabKey(), true); return; }
        }
      }
    }

    if (key === "f5") {
      event.preventDefault();
      reloadTabByKey(resolveShortcutTabKey(), false);
      return;
    }

    const e = tabPool.get(resolveShortcutTabKey()) || getActiveEntry();
    const activeWc = e && !e.view.webContents.isDestroyed() ? e.view.webContents : null;
    if (alt && !cmdOrCtrl && !shift && key === "arrowleft" && canWcGoBack(activeWc)) {
      event.preventDefault();
      wcGoBack(activeWc);
      return;
    }
    if (alt && !cmdOrCtrl && !shift && key === "arrowright" && canWcGoForward(activeWc)) {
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
  }, 3000);
  if (activeTab === tabKey || splitTab === tabKey) {
    updateAllViewBounds();
    pushShellState();
  }
}

function reloadTabByKey(tabKey, hard) {
  const targetKey = tabKey || activeTab;
  const entry = tabPool.get(targetKey);
  if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
  entry.loading = true;
  if (hard || !entry.hasLoadedOnce) {
    armRevealGuard(targetKey);
  } else {
    pushShellState();
  }
  if (hard) entry.view.webContents.reloadIgnoringCache();
  else entry.view.webContents.reload();
}

function reloadActiveTab(hard) {
  reloadTabByKey(activeTab, hard);
}

function revealTabIfActive(tabKey) {
  const entry = tabPool.get(tabKey);
  if (!entry) return;
  if (entry.revealTimer) {
    clearTimeout(entry.revealTimer);
    entry.revealTimer = null;
  }
  entry.ready = true;
  if (activeTab === tabKey || splitTab === tabKey) {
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

  const iconPath = getPlatformIconPath();
  const targetUrl = overrideUrl || getRouteTargetUrl(tabKey);

  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      session: getActiveSession(),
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
  if (splitTipView) {
    try { mainWindow.contentView.addChildView(splitTipView); } catch (_) {}
  }
  if (splitMenuView) {
    try { mainWindow.contentView.addChildView(splitMenuView); } catch (_) {}
  }
  if (splitResizeView) {
    try { mainWindow.contentView.addChildView(splitResizeView); } catch (_) {}
  }
  if (notifPanelView) {
    try { mainWindow.contentView.addChildView(notifPanelView); } catch (_) {}
  }
  if (chatDrawerView) {
    try { mainWindow.contentView.addChildView(chatDrawerView); } catch (_) {}
  }

  const entry = {
    key: tabKey,
    view,
    ready: false,
    hasLoadedOnce: false,
    loading: true,
    veraOpen: false,
    cssKey: null,
    cssInjectedUrl: "",
    themeHideCssKey: null,
    themeHideUrl: "",
    cssInFlightUrl: "",
    cssInFlightClean: false,
    cachedThumb: "",
    thumbW: 0,
    thumbH: 0,
    thumbAt: 0,
    thumbBusy: false,
    lastSplitPane: "",
    lastUrl: targetUrl,
    lastUsed: Date.now(),
    revealTimer: null
  };
  tabPool.set(tabKey, entry);
  pruneWarmTabsIfNeeded();

  const wc = view.webContents;
  if (!baseUserAgent) baseUserAgent = wc.getUserAgent();
  wc.setUserAgent(getEffectiveUserAgent());
  attachShortcuts(wc, tabKey);
  const markPaneFocused = () => {
    if (tabKey === splitTab && splitTab !== activeTab) setFocusedSplitPane("right");
    else if (tabKey === activeTab) setFocusedSplitPane("left");
  };
  wc.on("focus", () => {
    markPaneFocused();
    if (splitMenuOpen) hideSplitMenu(true);
  });
  wc.on("input-event", (_ev, input) => {
    if (input && input.type === "mouseDown") {
      markPaneFocused();
      if (splitMenuOpen) hideSplitMenu(true);
    }
  });
  armRevealGuard(tabKey);

  wc.on("context-menu", (_event, params) => {
    markPaneFocused();
    buildWebContentsContextMenu(wc, params, { win: mainWindow, tabKey });
  });

  wc.on("found-in-page", (_ev, result) => {
    const expectedKey = findTargetTab || activeTab;
    if (expectedKey === tabKey && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("zx-find-state", {
        open: findBarOpen,
        activeMatch: result ? Number(result.activeMatchOrdinal || 0) : 0,
        totalMatches: result ? Number(result.matches || 0) : 0,
        targetTitle: ROUTE_TITLES[expectedKey] || ""
      });
    }
  });

  wc.on("render-process-gone", (_ev, details) => {
    if (isQuitting || !details || details.reason === "clean-exit") return;
    if (tabPool.get(tabKey) !== entry) return;
    const savedUrl = (entry.lastUrl && /^https?:\/\//i.test(entry.lastUrl)) ? entry.lastUrl : undefined;
    destroyTabEntry(tabKey, entry);
    if (tabKey === activeTab || tabKey === splitTab) {
      const lbl = ROUTE_TITLES[tabKey] || tabKey;
      if (canAutoRecoverCrash(tabKey)) {
        createTabView(tabKey, savedUrl);
        updateAllViewBounds();
        pushShellState();
        sendHudToast(`Recovered ${lbl} after renderer restart`);
      } else {
        updateAllViewBounds();
        pushShellState();
        sendHudToast(`${lbl} stopped unexpectedly — click Reload to retry`);
      }
    }
  });

  wc.on("did-start-loading", () => {
    entry.loading = true;
    if (activeTab === tabKey || splitTab === tabKey) pushShellState();
  });

  wc.on("did-start-navigation", (_ev, url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) {
      entry.veraOpen = false;
      entry.loading = true;
      // Cold first-load: hold behind calm pane-exact skeleton until styled paint; warm tab: keep page visible with top progress bar
      if (!entry.hasLoadedOnce && appState.cleanAppMode && isZenvarexAdminUrl(url)) {
        armRevealGuard(tabKey);
      } else if (activeTab === tabKey || splitTab === tabKey) {
        pushShellState();
      }
    }
  });

  wc.on("dom-ready", () => {
    entry.cssKey = null;
    entry.cssInjectedUrl = "";
    entry.themeHideCssKey = null;
    entry.themeHideUrl = "";
    entry.lastSplitPane = "";
    try { wc.setZoomFactor(appState.zoomFactor || 1.0); } catch (_) {}
    syncSplitPaneClass(entry, getSplitPaneRoleForKey(tabKey), true);
    syncDesktopCssForEntry(entry, true)
      .catch(() => {})
      .finally(() => {
        if (!entry.ready) {
          if (entry.revealTimer) clearTimeout(entry.revealTimer);
          if (isFastModUrl(wc.getURL() || "")) {
            // Zero-WP-Admin standalone views have no WP chrome to hide — reveal immediately on dom-ready (0ms)!
            revealTabIfActive(tabKey);
          } else {
            // Tight 200ms ceiling for standard WP-Admin tabs so cold loads feel snappy without unstyled flashes
            entry.revealTimer = setTimeout(() => {
              if (!entry.ready) revealTabIfActive(tabKey);
            }, 200);
          }
        }
      });
  });

  wc.on("did-finish-load", async () => {
    entry.loading = false;
    const loadedUrl = wc.getURL() || "";
    if (loadedUrl.startsWith("http")) entry.hasLoadedOnce = true;
    if (isZenvarexAdminUrl(loadedUrl) || (isPrimarySiteUrl(loadedUrl) && loadedUrl.includes("zx_cm_app=1"))) {
      hasAuthenticatedSession = true;
      scheduleCorePrewarm();
      if (!appState.tourCompleted && !autoTourQueued && !tourOpen && !settingsOpen && !shortcutsOpen && tabKey === activeTab) {
        autoTourQueued = true;
        setTimeout(() => {
          if (!appState.tourCompleted && !tourOpen && mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
            startSpotlightTour();
          }
        }, 1200);
      }
    }
    await syncDesktopCssForEntry(entry, false);
    syncSplitPaneClass(entry, getSplitPaneRoleForKey(tabKey), true);
    if (!entry.ready) revealTabIfActive(tabKey);
    else if (activeTab === tabKey || splitTab === tabKey) pushShellState();
    // Thumbnails are captured lazily on sidebar/divider hover to avoid post-load GPU readback stalls
    if (pendingOpenVeraTab && pendingOpenVeraTab === tabKey && activeTab === tabKey) {
      const queuedPrompt = pendingVeraPrompt;
      pendingOpenVeraTab = "";
      pendingVeraPrompt = "";
      setTimeout(() => {
        if (queuedPrompt) openVeraWithPrompt(queuedPrompt);
        else openVeraInActiveTab();
      }, 150);
    }
  });

  wc.on("did-stop-loading", () => {
    entry.loading = false;
    if (activeTab === tabKey || splitTab === tabKey) pushShellState();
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
      let customTarget = null;
      if (hasExtraQueryParams(url, destKey)) {
        if (appState.cleanAppMode && FAST_MOD_ROUTES[destKey]) {
          try {
            const srcU = new URL(url);
            const extra = {};
            srcU.searchParams.forEach((v, k) => {
              if (k !== "page" && k !== "zx_from" && k !== "zx_ret" && k !== "zx_cm_mod" && k !== "zx_embed" && k !== "zx_desktop") extra[k] = v;
            });
            customTarget = getRouteTargetUrl(destKey, extra);
          } catch (_) {
            customTarget = url;
          }
        } else {
          customTarget = url;
        }
      }
      switchToTab(destKey, customTarget);
      return;
    }
    entry.lastUrl = url;
  });

  wc.on("did-fail-load", (_event, errorCode, _desc, validatedUrl, isMainFrame) => {
    if (isMainFrame && errorCode !== -3 && !wc.isDestroyed()) {
      entry.loading = false;
      const isOfflineErr = [-7, -21, -100, -101, -102, -105, -106, -109, -118, -137].includes(errorCode)
        || (net && typeof net.isOnline === "function" && !net.isOnline());
      if (validatedUrl && validatedUrl.startsWith("http")) {
        entry.lastUrl = validatedUrl;
      }
      if ((!entry.hasLoadedOnce || isOfflineErr) && !(validatedUrl && validatedUrl.startsWith("file://"))) {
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
          backgroundColor: appState.theme === "dark" ? "#0c1b24" : "#f4f7fa",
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
      else if (url.includes("zx_cm_sponsor=")) popTitle = "One Zenvarex — Partner Portal";
      else if (url.includes("zx_vault_share=") || url.includes("zx_vault_corp=")) popTitle = "One Zenvarex — Shared File";
      else if (url.includes("zx_enroll=")) popTitle = "One Zenvarex — Direct Enrollment Checkout";
      else if (url.includes("zx_cert_print") || url.includes("zx_print_cert")) popTitle = "One Zenvarex — Certificate Preview";
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: popTitle,
          width: 1140,
          height: 820,
          backgroundColor: appState.theme === "dark" ? "#0c1b24" : "#f4f7fa",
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

function hasAnyTabLoading() {
  for (const entry of tabPool.values()) {
    if (entry && entry.loading) return true;
  }
  return false;
}

function warmTabInBackground(tabKey, isAutoPrewarm) {
  if (!hasAuthenticatedSession || splitDragActive || isQuitting) return false;
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (!tabKey || !ROUTES[tabKey] || tabKey === "verify" || tabKey === activeTab || tabKey === splitTab) return false;
  if (tabPool.has(tabKey)) return false;
  if (net && typeof net.isOnline === "function" && !net.isOnline()) return false;
  // Never evict an already-warm tab during automatic background pre-warming
  if (isAutoPrewarm && tabPool.size >= getMaxWarmTabs()) return false;
  createTabView(tabKey);
  return true;
}

function scheduleCorePrewarm() {
  if (hasPrewarmedCore) return;
  if (!hasAuthenticatedSession || isQuitting) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  // If launched minimized to tray, defer pre-warming until the user actually opens the window
  if (!mainWindow.isVisible() || mainWindow.isMinimized()) return;
  hasPrewarmedCore = true;

  const limit = getCorePrewarmTargetCount();
  const targets = CORE_PREWARM_QUEUE
    .filter((k) => k !== activeTab && k !== splitTab && ROUTES[k] && !tabPool.has(k))
    .slice(0, limit);
  if (!targets.length) return;

  const runStep = (idx, retries) => {
    if (idx >= targets.length || isQuitting || !hasAuthenticatedSession) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (tabPool.size >= getMaxWarmTabs()) return;

    // Never compete with an active user-initiated navigation or Split View drag — back off smoothly
    if (splitDragActive || hasAnyTabLoading() || (net && typeof net.isOnline === "function" && !net.isOnline())) {
      if (retries < 3) {
        const retryT = setTimeout(() => runStep(idx, retries + 1), 4000);
        prewarmTimers.push(retryT);
      }
      return;
    }

    const key = targets[idx];
    const started = warmTabInBackground(key, true);
    const nextDelay = started ? 3200 : 900;
    if (idx + 1 < targets.length) {
      const nextT = setTimeout(() => runStep(idx + 1, 0), nextDelay);
      prewarmTimers.push(nextT);
    }
  };

  // Let initial active tab settle cleanly before warming the first daily module
  const firstT = setTimeout(() => runStep(0, 0), 2200);
  prewarmTimers.push(firstT);
  // Pre-warm hidden Pop-Out Live Chat window in background so clicking the topbar message icon opens in <20ms
  const popWarmT = setTimeout(() => {
    if (!hasAnyTabLoading()) prewarmChatDrawerInBackground();
    else {
      const retryPopT = setTimeout(() => prewarmChatDrawerInBackground(), 5000);
      prewarmTimers.push(retryPopT);
    }
  }, 5000);
  prewarmTimers.push(popWarmT);
}

function switchToTab(tabKey, overrideUrl) {
  if (!ROUTES[tabKey] || tabKey === "verify") return;
  splitDragActive = false;
  splitDragMode = "";
  splitDragSeq++;
  hideSplitResizeOverlay();
  hideSplitTip();
  hideSplitMenu(false);
  hideNotifPanel(false, true);
  hideChatDrawer(false, true);
  if (splitTab && tabKey === splitTab && tabKey !== activeTab) {
    const oldActive = activeTab;
    previousTab = oldActive;
    activeTab = tabKey;
    splitTab = oldActive;
    lastSplitTab = splitTab;
    appState.splitTab = splitTab;
    appState.lastSplitTab = lastSplitTab;
    focusedSplitPane = "left";
    saveAppState();
    if (findBarOpen) closeFindBar(false);
    settingsOpen = false;
    shortcutsOpen = false;
    const se = tabPool.get(activeTab);
    if (se) se.lastUsed = Date.now();
    if (overrideUrl && se && se.view && !se.view.webContents.isDestroyed()) {
      se.lastUrl = overrideUrl;
      armRevealGuard(activeTab);
      se.view.webContents.loadURL(overrideUrl).catch(() => {});
      return;
    }
    updateAllViewBounds();
    pushShellState();
    return;
  }
  if (tabKey !== activeTab) {
    previousTab = activeTab;
    if (findBarOpen) closeFindBar(false);
  }
  settingsOpen = false;
  shortcutsOpen = false;
  activeTab = tabKey;
  focusedSplitPane = "left";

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
  if (hasAuthenticatedSession && !hasPrewarmedCore) {
    scheduleCorePrewarm();
  }
}

let nativeThemeBound = false;

function configureSession(ses) {
  if (!ses) ses = getActiveSession();
  syncThemeFromCookies();
  if (!nativeThemeBound) {
    nativeThemeBound = true;
    nativeTheme.on("updated", () => {
      if (appState.themeMode === "system") {
        setAppThemeMode("system", true, false);
      } else {
        syncThemeFromCookies();
      }
    });
  }
  if (configuredSessions.has(ses)) return;
  configuredSessions.add(ses);
  seedCustomSpellDictionary(ses);

  // Live Dark/Light/System theme sync between LMS pages and Electron shell (zero white flash on tab switch)
  ses.cookies.on("changed", (_event, cookie, _cause, removed) => {
    if (ses !== getActiveSession()) return;
    if (Date.now() < writingThemeCookieUntil) return;
    if (cookie && cookie.name === "zx_theme_mode" && !removed && cookie.value) {
      const m = normalizeThemeMode(cookie.value);
      const r = resolveThemeFromMode(m);
      applyShellTheme(r, m);
      broadcastThemeToTabs(m, r, null);
      broadcastChatAlertsToTabs(appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute);
    }
  });

  // v3.4.0: Session-level network blocker for hidden WordPress.com / Jetpack / Emoji bloat in Clean App Mode
  // Saves 150-400ms on remaining WP-Admin tabs while strictly preserving OAuth, PayMongo, Zoom, Google Fonts & Zenvarex!
  ses.webRequest.onBeforeRequest(
    {
      urls: [
        "https://widgets.wp.com/*",
        "https://stats.wp.com/*",
        "https://pixel.wp.com/*",
        "https://s0.wp.com/wp-content/js/wpgroho.js*",
        "https://s0.wp.com/wp-content/mu-plugins/gravatar-hovercards/*",
        "https://public-api.wordpress.com/wpcom/v2/sites/*/admin-menu*",
        "https://public-api.wordpress.com/wpcom/v2/sites/*/jitm*",
        "https://zenvarex.com/wp-includes/js/wp-emoji-release.min.js*"
      ]
    },
    (_details, callback) => {
      if (appState && appState.cleanAppMode) {
        callback({ cancel: true });
      } else {
        callback({ cancel: false });
      }
    }
  );

  // Strip custom OneZenvarexDesktop & OneZenvarexWindows UA tokens on Google OAuth endpoints
  ses.webRequest.onBeforeSendHeaders(
    { urls: ["https://accounts.google.com/*"] },
    (details, callback) => {
      if (details.requestHeaders && details.requestHeaders["User-Agent"]) {
        details.requestHeaders["User-Agent"] = String(details.requestHeaders["User-Agent"])
          .replace(/\s*OneZenvarex(?:Desktop|Windows)\/[^\s]+/g, "")
          .trim();
      }
      callback({ requestHeaders: details.requestHeaders });
    }
  );

  // Grant mic/camera/notifications/clipboard strictly to zenvarex.com (Vera Voice & WebRTC Live Calls)
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const url = (details && details.requestingUrl) ? String(details.requestingUrl) : (webContents ? webContents.getURL() : "");
    const allowed = ["notifications", "media", "microphone", "camera", "display-capture", "clipboard-read", "clipboard-sanitized-write"];
    const isShellMic = !!(
      mainWindow &&
      !mainWindow.isDestroyed() &&
      webContents === mainWindow.webContents &&
      (permission === "media" || permission === "microphone") &&
      url.startsWith("file://") &&
      url.includes("shell.html")
    );
    if (!isShellMic && (!allowed.includes(permission) || !isPrimarySiteUrl(url))) {
      return callback(false);
    }
    if (process.platform === "darwin" && systemPreferences && typeof systemPreferences.askForMediaAccess === "function") {
      const wantsAudio = permission === "microphone" || (permission === "media" && (!details || !Array.isArray(details.mediaTypes) || details.mediaTypes.includes("audio")));
      const wantsVideo = permission === "camera" || (permission === "media" && (!details || !Array.isArray(details.mediaTypes) || details.mediaTypes.includes("video")));
      if (wantsAudio || wantsVideo) {
        (async () => {
          try {
            let ok = true;
            if (wantsAudio) {
              const st = systemPreferences.getMediaAccessStatus("microphone");
              if (st !== "granted") {
                const granted = await systemPreferences.askForMediaAccess("microphone");
                if (!granted) ok = false;
              }
            }
            if (wantsVideo) {
              const st = systemPreferences.getMediaAccessStatus("camera");
              if (st !== "granted") {
                const granted = await systemPreferences.askForMediaAccess("camera");
                if (!granted && !wantsAudio) ok = false;
              }
            }
            callback(ok);
          } catch (_) {
            callback(true);
          }
        })();
        return;
      }
    }
    callback(true);
  });

  // Native Desktop Screen & Window Share Picker for WebRTC getDisplayMedia() (strictly zenvarex.com)
  if (typeof ses.setDisplayMediaRequestHandler === "function") {
    ses.setDisplayMediaRequestHandler(
      async (request, callback) => {
        const frameUrl = (request && request.frame && request.frame.url) ? String(request.frame.url) : "";
        if (!isPrimarySiteUrl(frameUrl)) {
          callback({});
          return;
        }
        try {
          const rawSources = await desktopCapturer.getSources({
            types: ["screen", "window"],
            thumbnailSize: { width: 0, height: 0 }
          });
          const screens = [];
          const windows = [];
          for (const s of (rawSources || [])) {
            if (!s || !s.id) continue;
            const nm = String(s.name || "").trim();
            if (!nm || nm === "Quick Vera") continue;
            if (String(s.id).startsWith("screen:")) screens.push(s);
            else windows.push(s);
          }
          const allSources = screens.concat(windows);
          if (!allSources.length) {
            callback({});
            return;
          }
          const grantSource = (src) => {
            const resp = { video: src };
            if (request && request.audioRequested && process.platform === "win32") {
              resp.audio = "loopback";
            }
            callback(resp);
          };
          if (allSources.length === 1 || !mainWindow || mainWindow.isDestroyed()) {
            grantSource(allSources[0]);
            return;
          }
          let settled = false;
          const finish = (src) => {
            if (settled) return;
            settled = true;
            if (src) grantSource(src);
            else callback({});
          };
          const menuItems = [];
          if (screens.length) {
            menuItems.push({ label: "Share Entire Screen", enabled: false });
            screens.forEach((s, idx) => {
              const lbl = (s.name && s.name.length > 42) ? (s.name.slice(0, 41) + "…") : (s.name || `Screen ${idx + 1}`);
              menuItems.push({ label: `🖥  ${lbl}`, click: () => finish(s) });
            });
          }
          if (windows.length) {
            if (menuItems.length) menuItems.push({ type: "separator" });
            menuItems.push({ label: "Share Application Window", enabled: false });
            windows.slice(0, 12).forEach((w) => {
              const lbl = w.name.length > 48 ? (w.name.slice(0, 47) + "…") : w.name;
              menuItems.push({ label: `▢  ${lbl}`, click: () => finish(w) });
            });
          }
          menuItems.push({ type: "separator" }, { label: "Cancel Screen Share", click: () => finish(null) });
          const pickerMenu = Menu.buildFromTemplate(menuItems);
          pickerMenu.popup({
            window: mainWindow,
            callback: () => {
              setTimeout(() => finish(null), 60);
            }
          });
        } catch (_) {
          callback({});
        }
      },
      { useSystemPicker: true }
    );
  }

  ses.on("will-download", (_event, item) => {
    const downloadsDir = app.getPath("downloads");
    const filename = item.getFilename();
    if (downloadsDir && filename) {
      const savePath = getUniqueDownloadPath(downloadsDir, filename);
      item.setSavePath(savePath);
      item.on("updated", () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          const total = item.getTotalBytes();
          const recv = item.getReceivedBytes();
          if (total > 0) mainWindow.setProgressBar(Math.min(1, recv / total));
        }
      });
      item.once("done", (_e, state) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setProgressBar(-1);
          if (state === "completed") {
            mainWindow.webContents.send("zx-download-done", {
              filename: path.basename(savePath),
              savePath
            });
          }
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
    const ses = getActiveSession();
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
    mergeAndSaveOfflineSnapshot({
      counts: {
        registrations: regPending,
        chat: chatUnread,
        exams: examsPend,
        coaching: coachPend,
        total: liveBadges.home
      },
      latestProofWho: d.latest_proof_who ? String(d.latest_proof_who) : "",
      latestChatWho: d.latest_chat_who ? String(d.latest_chat_who) : "",
      latestChatPreview: d.latest_chat_preview ? String(d.latest_chat_preview).slice(0, 140) : "",
      upcomingSoon: Array.isArray(d.upcoming_soon) ? d.upcoming_soon.slice(0, 6).map((x) => ({
        title: String(x && x.title || "Upcoming Session").slice(0, 90),
        subtitle: String(x && x.subtitle || "").slice(0, 120),
        badge: x && x.starts_in_min ? `In ${x.starts_in_min}m` : ""
      })) : []
    });
    liveNotifItems = Array.isArray(d.activity_items) ? d.activity_items.slice(0, 32) : [];
    const recentAll = Array.isArray(d.recent) ? d.recent : [];
    livePendingRegs = recentAll
      .filter((r) => r && ["pending", "for_verification", "awaiting_payment"].includes(String(r.status || "").toLowerCase()))
      .slice(0, 12);
    livePendingRegTotal = Number(d.pending_count || 0);
    liveProofsPendingTotal = Number(d.proofs_pending || 0);
    liveUpcomingItems = Array.isArray(d.upcoming_soon) ? d.upcoming_soon.slice(0, 8) : [];
    updateTaskbarAndTrayBadges();
    pushShellState();
    if (notifPanelOpen) pushNotifPanelState(false);

    const canToast = !!(appState.desktopNotifications !== false && !appState.focusMute && Notification.isSupported());
    const iconIco = getPlatformIconPath();

    // 1) New Registration Toast + Focus Assist In-App Banner
    const latestId = Number(d.latest_id || 0);
    const newCount = Number(d.new_count || 0);
    if (lastNotifId === 0) {
      lastNotifId = latestId;
    } else if (latestId > lastNotifId && newCount > 0) {
      const regTargetUrl = (newCount === 1 && latestId > 0)
        ? `${ROUTES.registrations}&open_reg=${latestId}`
        : `${ROUTES.registrations}&status=pending`;
      const regTitle = d.notif_title || `${newCount} New Registration(s)`;
      const regBody = d.notif_body || "Click to review in One Zenvarex Registrations.";
      if (appState.desktopNotifications !== false && !appState.focusMute) {
        showChatAlertStrip({
          title: regTitle,
          body: regBody,
          kind: "reg",
          ctaLabel: "Review Reg →",
          regId: newCount === 1 ? latestId : 0,
          targetUrl: regTargetUrl
        });
      }
      if (canToast) {
        playDesktopChime("alert", false);
        const n = new Notification({
          title: regTitle,
          body: regBody,
          icon: iconIco,
          silent: true
        });
        n.on("click", () => {
          showAndFocusMain();
          switchToTab("registrations", regTargetUrl);
        });
        n.show();
      }
      lastNotifId = latestId;
    } else if (latestId > lastNotifId) {
      lastNotifId = latestId;
    }

    // 2) Newly Uploaded Payment Receipt Toast + Focus Assist In-App Banner
    const latestProof = Number(d.latest_proof_id || 0);
    if (lastProofId === 0) {
      lastProofId = latestProof;
    } else if (latestProof > lastProofId) {
      const who = d.latest_proof_who ? String(d.latest_proof_who) : "A learner";
      const matchProofItem = liveNotifItems.find((x) => x && x.type === "proof") || null;
      const proofRegId = matchProofItem ? Number(matchProofItem.target_id || 0) : 0;
      const proofSub = (matchProofItem && matchProofItem.subtitle)
        ? `${who} — ${matchProofItem.subtitle}`
        : `${who} uploaded a payment proof awaiting verification.`;
      const proofTargetUrl = proofRegId > 0
        ? `${ROUTES.registrations}&open_reg=${proofRegId}`
        : `${ROUTES.registrations}&status=pending`;

      if (appState.desktopNotifications !== false && !appState.focusMute) {
        showChatAlertStrip({
          title: "New Payment Receipt Uploaded",
          body: proofSub,
          kind: "proof",
          ctaLabel: "Review Proof →",
          regId: proofRegId,
          targetUrl: proofTargetUrl
        });
      }
      if (canToast) {
        playDesktopChime("alert", false);
        const n = new Notification({
          title: "New Payment Receipt Uploaded",
          body: proofSub,
          icon: iconIco,
          silent: true
        });
        n.on("click", () => {
          showAndFocusMain();
          switchToTab("registrations", proofTargetUrl);
        });
        n.show();
      }
      lastProofId = latestProof;
    }

    // 3) New Unread Learner Live Chat Message Toast
    if (lastChatUnread === -1) {
      lastChatUnread = chatUnread;
    } else if (canToast && appState.liveChatAlerts !== false && chatUnread > lastChatUnread) {
      const diff = chatUnread - lastChatUnread;
      const who = d.latest_chat_who ? String(d.latest_chat_who) : "Learner Live Chat";
      const prev = d.latest_chat_preview ? String(d.latest_chat_preview) : `${diff} new unread message${diff === 1 ? "" : "s"}.`;
      dispatchDesktopChatNotification({
        title: `Live Chat · ${who}`,
        body: prev,
        kind: "chat"
      });
      lastChatUnread = chatUnread;
    } else {
      lastChatUnread = chatUnread;
    }

    // 4) T-15 Minute Upcoming Live Class / 1-on-1 Coaching Reminders
    if (canToast && appState.classReminders !== false && Array.isArray(d.upcoming_soon)) {
      if (notifiedUpcomingKeys.size > 200) notifiedUpcomingKeys.clear();
      for (const item of d.upcoming_soon) {
        if (!item || !item.key || notifiedUpcomingKeys.has(item.key)) continue;
        notifiedUpcomingKeys.add(item.key);
        const mins = Math.max(1, Number(item.starts_in_min || 15));
        const targetRoute = item.route === "coaching" ? "coaching" : "attendance";
        playDesktopChime("reminder", false);
        const n = new Notification({
          title: `Starting in ${mins} min · ${item.title || "Upcoming Session"}`,
          body: item.subtitle || "Click to open session schedule in One Zenvarex.",
          icon: iconIco,
          silent: true
        });
        n.on("click", () => {
          showAndFocusMain();
          switchToTab(targetRoute);
        });
        n.show();
      }
    }
  } catch (_) {}
}

function restartNotificationPoller() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    clearInterval(pollTimer);
    pollTimer = null;
  }
  const scheduleNext = () => {
    if (isQuitting) return;
    const isHidden = !mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized();
    // v3.4.1: Adaptive 15s foreground / 30s tray alert cadence (4x faster Website Handoff notifications!)
    const nextMs = isHidden ? 30000 : 15000;
    pollTimer = setTimeout(() => {
      pollTimer = null;
      Promise.resolve(pollLmsNotifications()).finally(scheduleNext);
    }, nextMs);
  };
  scheduleNext();
}

function createTray() {
  const pngPath = path.join(__dirname, "icon.png");
  const icoPath = path.join(__dirname, "icon.ico");
  let trayIcon = icoPath;
  if (process.platform === "win32" && fs.existsSync(icoPath)) {
    // Native multi-DPI Windows ICO (16/24/32/48px circular RGBA frames) renders razor-sharp circular edges in the system tray.
    trayIcon = icoPath;
  } else {
    let img = nativeImage.createFromPath(fs.existsSync(pngPath) ? pngPath : icoPath);
    if (!img.isEmpty()) {
      if (process.platform === "darwin") img = img.resize({ width: 18, height: 18 });
      trayIcon = img;
    }
  }
  tray = new Tray(trayIcon);
  tray.setToolTip("One Zenvarex — Executive Desktop");
  const modLbl = process.platform === "darwin" ? "⌘" : "Ctrl+";

  const rebuildTray = () => {
    const scMap = getEffectiveShortcutMap();
    const qvLbl = formatShortcutForDisplay(scMap.quickVera || "CommandOrControl+Alt+V");
    const chatLbl = formatShortcutForDisplay(scMap.popoutChat || "CommandOrControl+Shift+C");
    const setLbl = formatShortcutForDisplay(scMap.openSettings || "CommandOrControl+,");

    let updTrayLbl = "Check for Updates";
    if (updateState.status === "checking") {
      updTrayLbl = "Checking for Updates...";
    } else if (updateState.status === "downloading") {
      updTrayLbl = `Downloading Update (${Math.round(Number(updateState.percent) || 0)}%)...`;
    } else if (updateState.status === "downloaded") {
      updTrayLbl = `Install Update & Restart${updateState.version ? ` (v${updateState.version})` : ""}`;
    } else if (updateState.status === "available") {
      updTrayLbl = `Update Available${updateState.version ? ` (v${updateState.version})` : ""}`;
    }

    const menu = Menu.buildFromTemplate([
      { label: "Open", click: () => showAndFocusMain() },
      { label: `Live Chat (${chatLbl})`, click: () => { showAndFocusMain(); if (popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.isVisible()) { popoutChatWindow.focus(); } else { openChatDrawer({}); } } },
      { label: `Quick Vera (${qvLbl})`, click: () => toggleQuickVeraWindow(true) },
      { type: "separator" },
      {
        label: "Workspace",
        submenu: Object.values(PROFILES).map((p) => ({
          label: p.label,
          type: "radio",
          checked: (appState.activeProfile || "primary") === p.id,
          click: () => { showAndFocusMain(); switchProfile(p.id); }
        }))
      },
      {
        label: "Desktop Alerts",
        type: "checkbox",
        checked: appState.desktopNotifications !== false,
        click: (mi) => {
          appState.desktopNotifications = mi.checked;
          broadcastChatAlertsToTabs(appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute);
          saveAppState();
          pushShellState();
        }
      },
      {
        label: "Focus Mute",
        type: "checkbox",
        checked: !!appState.focusMute,
        click: (mi) => {
          setFocusMuteState(mi.checked, true);
        }
      },
      {
        label: process.platform === "darwin" ? "Start at Login" : "Start with Windows",
        type: "checkbox",
        checked: !!appState.launchAtLogin,
        click: (mi) => { appState.launchAtLogin = mi.checked; applyLoginItemSettings(); saveAppState(); pushShellState(); }
      },
      {
        label: "Minimize to Tray",
        type: "checkbox",
        checked: !!appState.minimizeToTray,
        click: (mi) => { appState.minimizeToTray = mi.checked; saveAppState(); pushShellState(); }
      },
      { type: "separator" },
      {
        label: updTrayLbl,
        enabled: updateState.status !== "checking",
        click: () => {
          if (updateState.status === "downloaded") {
            performSilentInstallNow(true);
            return;
          }
          if (updateState.status === "available" && !isPortableBuild && updateState.downloadUrl && updateState.downloadUrl.endsWith(".exe")) {
            openSettingsToTab("system");
            downloadFallbackInstallerInApp(updateState.downloadUrl, updateState.version);
            return;
          }
          if (updateState.status === "downloading") {
            openSettingsToTab("system");
            return;
          }
          // Instant background check directly from the tray — never redirects to Home!
          checkForUpdatesNow(true, "tray");
        }
      },
      { label: `Settings (${setLbl})`, click: () => { showAndFocusMain(); resetTransientSplitUI(true); shortcutsOpen = false; settingsOpen = true; collectDiagnostics(); updateAllViewBounds(); pushShellState(); } },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray.setContextMenu(menu);
  };

  trayRebuildFn = rebuildTray;
  rebuildTray();
  tray.on("click", () => showAndFocusMain());
  tray.on("double-click", () => showAndFocusMain());
}

function createWindow(startHidden) {
  const argDeep = extractDeepLinkFromArgv(process.argv);
  const parsedDeep = argDeep ? parseDeepLinkUrl(argDeep) : null;
  const argRoute = (parsedDeep && parsedDeep.action === "route" && parsedDeep.routeKey)
    ? parsedDeep.routeKey
    : extractRouteFromArgv(process.argv);
  activeTab = argRoute || (appState.startupRoute === "app" ? "app" : "home");
  if (parsedDeep && parsedDeep.action === "route" && parsedDeep.overrideUrl) {
    pendingDeepLinkUrl = argDeep;
  } else if (parsedDeep && (parsedDeep.action === "vera" || parsedDeep.action === "settings" || parsedDeep.action === "world-clock")) {
    pendingDeepLinkUrl = argDeep;
  }
  const iconPath = getPlatformIconPath();

  const isMac = process.platform === "darwin";
  const winOpts = {
    title: "One Zenvarex",
    width: appState.width,
    height: appState.height,
    x: typeof appState.x === "number" ? appState.x : undefined,
    y: typeof appState.y === "number" ? appState.y : undefined,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: appState.theme === "dark" ? "#0c1b24" : "#f4f7fa",
    icon: iconPath,
    titleBarStyle: isMac ? "hiddenInset" : "hidden",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      v8CacheOptions: "bypassHeatCheck"
    }
  };
  if (isMac) {
    winOpts.trafficLightPosition = { x: 14, y: 14 };
  } else {
    winOpts.titleBarOverlay = {
      color: "#11284b",
      symbolColor: "#e2e8f0",
      height: TOPBAR_HEIGHT
    };
  }
  mainWindow = new BrowserWindow(winOpts);

  if (appState.isMaximized && !startHidden) {
    mainWindow.maximize();
  }

  if (isMac) {
    const macMenu = Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: "about" },
          { type: "separator" },
          { label: "Settings...", accelerator: "CmdOrCtrl+,", click: () => { resetTransientSplitUI(true); shortcutsOpen = false; settingsOpen = !settingsOpen; if (settingsOpen) collectDiagnostics(); updateAllViewBounds(); pushShellState(); } },
          { label: "Check for Updates...", click: () => checkForUpdatesNow(true) },
          { type: "separator" },
          { role: "services" },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { role: "unhide" },
          { type: "separator" },
          { label: "Quit One Zenvarex", accelerator: "CmdOrCtrl+Q", click: () => { isQuitting = true; app.quit(); } }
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
          { role: "pasteAndMatchStyle" },
          { role: "delete" },
          { role: "selectAll" }
        ]
      },
      {
        label: "View",
        submenu: [
          { label: "Reload Focused Pane", accelerator: "CmdOrCtrl+R", click: () => reloadTabByKey(getFocusedTabKey(), false) },
          { label: "Toggle Split View", accelerator: "CmdOrCtrl+\\", click: () => handleSplitAction({ action: "toggle" }) },
          { label: "Toggle World Clock", accelerator: "CmdOrCtrl+Shift+T", click: () => toggleWorldClock() },
          { type: "separator" },
          { role: "togglefullscreen" }
        ]
      },
      {
        label: "Window",
        submenu: [
          { role: "minimize" },
          { role: "zoom" },
          { type: "separator" },
          { role: "front" }
        ]
      }
    ]);
    Menu.setApplicationMenu(macMenu);
  } else {
    Menu.setApplicationMenu(null);
  }
  attachShortcuts(mainWindow.webContents);

  const refreshBounds = () => {
    hideSplitTip();
    hideSplitMenu(false);
    updateAllViewBounds();
    if (notifPanelOpen) repositionNotifPanel();
    if (chatDrawerOpen) repositionChatDrawer();
    scheduleAutoFitZoom(80, true);
    pushShellState();
    setTimeout(() => {
      updateAllViewBounds();
      if (notifPanelOpen) repositionNotifPanel();
      if (chatDrawerOpen) repositionChatDrawer();
    }, 60);
  };
  let resizePushTimer = null;
  mainWindow.on("resize", () => {
    hideSplitTip();
    if (splitMenuOpen) hideSplitMenu(true);
    updateAllViewBounds();
    if (notifPanelOpen) repositionNotifPanel();
    if (chatDrawerOpen) repositionChatDrawer();
    scheduleAutoFitZoom(140, true);
    if (splitTab && !resizePushTimer) {
      resizePushTimer = setTimeout(() => {
        resizePushTimer = null;
        pushShellState();
      }, 24);
    }
  });
  scheduleAutoFitZoom(0, true);
  setTimeout(() => refreshActiveGpuInfo(), 600);
  const onDisplayTopologyChanged = () => {
    if (appState.autoFitZoom !== false) scheduleAutoFitZoom(180, true);
    refreshActiveGpuInfo();
    pushShellState();
  };
  try {
    screen.on("display-metrics-changed", onDisplayTopologyChanged);
    screen.on("display-added", onDisplayTopologyChanged);
    screen.on("display-removed", onDisplayTopologyChanged);
  } catch (_) {}
  mainWindow.once("closed", () => {
    try {
      screen.removeListener("display-metrics-changed", onDisplayTopologyChanged);
      screen.removeListener("display-added", onDisplayTopologyChanged);
      screen.removeListener("display-removed", onDisplayTopologyChanged);
    } catch (_) {}
  });
  let lastMonitorKey = getActiveDisplayKey();
  mainWindow.on("move", () => {
    hideSplitTip();
    if (splitMenuOpen) hideSplitMenu(true);
  });
  mainWindow.on("moved", () => {
    const nextKey = getActiveDisplayKey();
    if (nextKey !== lastMonitorKey) {
      lastMonitorKey = nextKey;
      if (appState.autoFitZoom !== false) {
        scheduleAutoFitZoom(100, true);
        pushShellState();
      } else if (appState.monitorZoomMap && typeof appState.monitorZoomMap[nextKey] === "number") {
        applyGlobalZoom(appState.monitorZoomMap[nextKey], { fromAutoFit: false, silent: true });
      } else {
        pushShellState();
      }
    }
  });
  mainWindow.on("minimize", () => resetTransientSplitUI(true));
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
  mainWindow.on("blur", () => {
    shortcutCaptureActive = false;
    hideSplitTip();
    if (splitMenuOpen) hideSplitMenu(true);
    if (!splitDragActive) return;
    setTimeout(() => {
      if (splitDragActive && (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isFocused())) {
        endSplitDrag(true);
      }
    }, 90);
  });
  mainWindow.on("hide", () => resetTransientSplitUI(true));
  mainWindow.on("enter-full-screen", refreshBounds);
  mainWindow.on("leave-full-screen", refreshBounds);

  mainWindow.on("close", (ev) => {
    saveAppState(true);
    if (!isQuitting && appState.minimizeToTray && tray) {
      ev.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    hideSplitTip();
    hideSplitMenu(false);
    hideNotifPanel(false, true);
    hideChatDrawer(false, true);
    if (notifPanelView) {
      try { notifPanelView.webContents.close(); } catch (_) {}
      notifPanelView = null;
      notifPanelReady = false;
    }
    if (chatDrawerView) {
      try { chatDrawerView.webContents.close(); } catch (_) {}
      chatDrawerView = null;
      chatDrawerReady = false;
    }
    if (splitMenuView) {
      try { splitMenuView.webContents.close(); } catch (_) {}
      splitMenuView = null;
      splitMenuReady = false;
      splitMenuAnchor = null;
    }
    if (splitTipView) {
      try { splitTipView.webContents.close(); } catch (_) {}
      splitTipView = null;
      splitTipReady = false;
    }
    if (splitResizeView) {
      try { splitResizeView.webContents.close(); } catch (_) {}
      splitResizeView = null;
      splitResizeReady = false;
      splitResizeLiveShield = false;
    }
    clearPrewarmTimers();
    tabPool.clear();
    if (quickVeraWindow && !quickVeraWindow.isDestroyed()) {
      try { quickVeraWindow.destroy(); } catch (_) {}
      quickVeraWindow = null;
    }
    mainWindow = null;
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!startHidden) {
        mainWindow.show();
      }
      updateAllViewBounds();
      updateTaskbarAndTrayBadges();
      setTimeout(updateAllViewBounds, 60);
    }
  });

  // Restore persisted Split View workspace cleanly if valid and distinct from activeTab
  if (appState.splitTab && ROUTES[appState.splitTab] && appState.splitTab !== "verify" && appState.splitTab !== activeTab) {
    splitTab = appState.splitTab;
    lastSplitTab = splitTab;
  } else {
    splitTab = "";
  }
  focusedSplitPane = "left";

  // Start initial active tab (and persisted Split View pane) in parallel with shell.html for faster cold paint
  const initialDeep = pendingDeepLinkUrl ? parseDeepLinkUrl(pendingDeepLinkUrl) : null;
  const initialOverride = (initialDeep && initialDeep.action === "route" && initialDeep.overrideUrl) ? initialDeep.overrideUrl : undefined;
  createTabView(activeTab, initialOverride);
  if (splitTab) {
    ensureSplitResizeView();
    createTabView(splitTab);
  }
  if (initialDeep && initialDeep.action !== "route") {
    const deferredUrl = pendingDeepLinkUrl;
    setTimeout(() => handleDeepLink(deferredUrl), 450);
  }
  pendingDeepLinkUrl = "";
  mainWindow.loadFile(path.join(__dirname, "shell.html"), { query: { theme: appState.theme === "dark" ? "dark" : "light" } }).then(() => {
    lastPushedShellJson = "";
    updateAllViewBounds();
    flushShellStateNow();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("open-url", (event, url) => {
    event.preventDefault();
    if (mainWindow && !mainWindow.isDestroyed()) {
      handleDeepLink(url);
    } else {
      pendingDeepLinkUrl = url;
    }
  });

  app.on("second-instance", (_event, argv) => {
    showAndFocusMain();
    const deepUrl = extractDeepLinkFromArgv(argv);
    if (deepUrl && handleDeepLink(deepUrl)) {
      return;
    }
    const jumpRoute = extractRouteFromArgv(argv);
    if (jumpRoute) {
      handleRouteKey(jumpRoute);
    }
  });

  app.whenReady().then(() => {
    // Start TLS/TCP socket warm-up immediately in parallel with local state load & window creation
    try {
      session.defaultSession.preconnect({ url: `https://${PRIMARY_HOST}`, numSockets: 6 });
    } catch (_) {}
    if (process.platform === "win32") {
      app.setAppUserModelId("com.zenvarex.onezenvarex");
    }
    loadAppState();
    readOfflineSnapshotAsync().then(() => pushShellState()).catch(() => {});
    const activeSes = getActiveSession();
    configureSession(session.defaultSession);
    if (activeSes !== session.defaultSession) {
      configureSession(activeSes);
      try {
        activeSes.preconnect({ url: `https://${PRIMARY_HOST}`, numSockets: 6 });
      } catch (_) {}
    }

    // Create and paint the window FIRST — defer all non-visual OS/Win32 integrations until after first paint
    createWindow(launchedHiddenArg);

    setTimeout(() => {
      registerProtocolClient();
      createTray();
      syncGlobalShortcut();
      setupPowerMonitor();
      configureWindowsJumpList();
      pushShellState();
    }, 750);

    setTimeout(pollLmsNotifications, 8500);
    restartNotificationPoller();
    restartIdleTabTrimmer();

    if (appState.autoCheckUpdates !== false) {
      setTimeout(() => checkForUpdatesNow(false), 20000);
      updateTimer = setInterval(() => {
        if (appState.autoCheckUpdates !== false) checkForUpdatesNow(false);
      }, 4 * 60 * 60 * 1000);
    }
  });

  app.on("will-quit", () => {
    try { globalShortcut.unregisterAll(); } catch (_) {}
  });

  app.on("before-quit", () => {
    isQuitting = true;
    if (popoutChatWindow && !popoutChatWindow.isDestroyed()) { try { popoutChatWindow.destroy(); } catch (_) {} popoutChatWindow = null; }
    if (saveStateTimer) saveAppState(true);
    clearPrewarmTimers();
    if (autoFitZoomTimer) { clearTimeout(autoFitZoomTimer); autoFitZoomTimer = null; }
    if (pollTimer) clearInterval(pollTimer);
    if (updateTimer) clearInterval(updateTimer);
    if (idleTrimTimer) clearInterval(idleTrimTimer);
    if (!silentInstallLaunched && updateState.localInstallerPath && fs.existsSync(updateState.localInstallerPath)) {
      performSilentInstallNow(false);
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      if (isQuitting || !appState.minimizeToTray) app.quit();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showAndFocusMain();
  });
}

// Hardened IPC Handlers (every channel enforces strict senderFrame origin validation)
ipcMain.on("zx-shell-ready", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  lastPushedShellJson = "";
  updateAllViewBounds();
  flushShellStateNow();
});

ipcMain.on("zx-open-route", (ev, key) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (typeof key === "string") handleRouteKey(key);
});

ipcMain.on("zx-warm-route", (ev, key) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (typeof key === "string") warmTabInBackground(key);
});

ipcMain.on("zx-nav-action", (ev, act) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (act === "open-vera") {
    openVeraInActiveTab();
    return;
  }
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
});

ipcMain.on("zx-zoom", (ev, dir) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (dir === "auto") {
    appState.autoFitZoom = true;
    applyGlobalZoom(computeAutoFitZoom(), { fromAutoFit: true, silent: false });
  } else if (dir === "in") {
    applyGlobalZoom((appState.zoomFactor || 1.0) + 0.05);
  } else if (dir === "out") {
    applyGlobalZoom((appState.zoomFactor || 1.0) - 0.05);
  } else {
    applyGlobalZoom(1.0);
  }
});

ipcMain.on("zx-toggle-sidebar", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  appState.sidebarCollapsed = !appState.sidebarCollapsed;
  updateAllViewBounds();
  pushShellState();
  saveAppState();
});

ipcMain.on("zx-toggle-wp-chrome", async (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  appState.cleanAppMode = !appState.cleanAppMode;
  const ua = getEffectiveUserAgent();
  for (const [k, entry] of tabPool.entries()) {
    if (!entry || entry.view.webContents.isDestroyed()) continue;
    entry.view.webContents.setUserAgent(ua);
    await syncDesktopCssForEntry(entry, true);
    const curU = entry.view.webContents.getURL() || "";
    if (FAST_MOD_ROUTES[k] && isZenvarexAdminUrl(curU)) {
      const nextU = getRouteTargetUrl(k);
      if (nextU && nextU !== curU) {
        entry.lastUrl = nextU;
        if (k === activeTab || k === splitTab) {
          entry.view.webContents.loadURL(nextU).catch(() => {});
        }
      } else if (k === activeTab) {
        entry.view.webContents.reload();
      }
    } else if (k === activeTab && isZenvarexAdminUrl(curU)) {
      entry.view.webContents.reload();
    }
  }
  pushShellState();
  saveAppState();
});


ipcMain.on("zx-open-popout-chat", (ev, opts) => {
  if (!isTrustedLmsEvent(ev)) return;
  const o = (opts && typeof opts === "object") ? opts : {};
  if (o.detach) {
    destroyChatDrawerView();
    openPopoutChatWindow(o);
    return;
  }
  if (popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.isVisible()) {
    openPopoutChatWindow(o);
  } else {
    showAndFocusMain();
    openChatDrawer(o);
  }
});



let lastDesktopChimeAt = 0;
function playDesktopChime(kind, force) {
  if (!force && appState.focusMute) return;
  const now = Date.now();
  if (!force && (now - lastDesktopChimeAt) < 900) return;
  lastDesktopChimeAt = now;
  try {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send("zx-play-chime", { kind: String(kind || "chat") });
      return;
    }
  } catch (_) {}
  try { shell.beep(); } catch (_) {}
}

function dismissChatAlertStrip() {
  if (chatAlertTimer) {
    clearTimeout(chatAlertTimer);
    chatAlertTimer = null;
  }
  chatAlertHovered = false;
  if (!chatAlertOpen) return;
  chatAlertOpen = false;
  updateAllViewBounds();
  pushShellState();
}

function scheduleChatAlertDismiss(ms) {
  if (chatAlertTimer) clearTimeout(chatAlertTimer);
  chatAlertTimer = setTimeout(() => {
    if (!chatAlertHovered) dismissChatAlertStrip();
  }, Math.max(2500, Number(ms || 7800)));
}

function showChatAlertStrip(payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible() || mainWindow.isMinimized()) return;
  const kind = String(payload.kind || "chat");
  activeAlertAction = {
    kind,
    regId: Number(payload.regId || 0),
    targetUrl: typeof payload.targetUrl === "string" ? payload.targetUrl : ""
  };
  chatAlertOpen = true;
  chatAlertHovered = false;
  try {
    mainWindow.webContents.send("zx-chat-alert-strip", {
      title: String(payload.title || "Live Chat — One Zenvarex").slice(0, 120),
      body: String(payload.body || "New Live Chat message").slice(0, 220),
      kind,
      ctaLabel: payload.ctaLabel ? String(payload.ctaLabel) : ""
    });
  } catch (_) {}
  updateAllViewBounds();
  pushShellState();
  scheduleChatAlertDismiss(kind === "call" ? 14000 : (kind === "proof" ? 10500 : 7800));
}

function focusLiveChatFromNotification() {
  dismissChatAlertStrip();
  if (popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.isVisible()) {
    if (popoutChatWindow.isMinimized()) popoutChatWindow.restore();
    popoutChatWindow.show();
    popoutChatWindow.focus();
  } else {
    showAndFocusMain();
    openChatDrawer({});
  }
}

function dispatchDesktopChatNotification(opts) {
  const o = (opts && typeof opts === "object") ? opts : {};
  if (!o.force && (appState.desktopNotifications === false || appState.liveChatAlerts === false || appState.focusMute)) return { ok: false, disabled: true };
  const title = String(o.title || "Live Chat — One Zenvarex").slice(0, 120);
  const body = String(o.body || "New Live Chat message").slice(0, 220);
  const kind = (o.kind === "call") ? "call" : "chat";
  const sig = kind + "|" + title + "|" + body;
  const now = Date.now();
  if (!o.force && sig === lastChatAlertSig && (now - lastChatAlertAt) < 2500) {
    return { ok: true, deduped: true };
  }
  lastChatAlertSig = sig;
  lastChatAlertAt = now;

  playDesktopChime(kind, !!o.force);

  // Tier 2 In-App Alert Strip inside main window (always visible even under Windows Focus Assist!)
  const inChatAlready = ((activeTab === "chat" || chatDrawerOpen) && mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused() && !settingsOpen && !shortcutsOpen) || !!(popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.isFocused());
  if (o.force || !inChatAlready) {
    showChatAlertStrip({ title, body, kind });
  }

  let osToastOk = false;
  try {
    const n = new Notification({
      title,
      body,
      icon: path.join(__dirname, "icon.png"),
      silent: true
    });
    n.on("click", () => focusLiveChatFromNotification());
    n.show();
    osToastOk = true;
  } catch (_) {}

  try {
    if (popoutChatWindow && !popoutChatWindow.isDestroyed() && (popoutChatWindow.isMinimized() || !popoutChatWindow.isFocused())) {
      popoutChatWindow.flashFrame(true);
    } else if (mainWindow && !mainWindow.isDestroyed() && (mainWindow.isMinimized() || !mainWindow.isFocused())) {
      mainWindow.flashFrame(true);
    }
  } catch (_) {}

  return { ok: true, osToastOk };
}

ipcMain.on("zx-chat-alert-dismiss", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  dismissChatAlertStrip();
});

ipcMain.on("zx-chat-alert-hover", (ev, hovered) => {
  if (!isTrustedShellEvent(ev, false)) return;
  chatAlertHovered = !!hovered;
  if (!chatAlertHovered && chatAlertOpen) {
    scheduleChatAlertDismiss(3200);
  }
});

ipcMain.on("zx-test-chat-alert", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (appState.desktopNotifications === false || appState.liveChatAlerts === false) {
    sendHudToast("Enable Proactive Toasts & Live Chat Alerts first");
    return;
  }
  const r = dispatchDesktopChatNotification({
    title: "Live Chat Alerts Active",
    body: "Direct & Team messages will alert you with sound and in-app banner even under Focus Assist.",
    kind: "chat",
    force: true
  });
  sendHudToast(r.osToastOk ? "Test alert, banner & chime sent" : "In-app banner & chime played (OS toast blocked by Windows)");
});

ipcMain.on("zx-shortcut-capture", (ev, active) => {
  if (!isTrustedShellEvent(ev, false)) return;
  shortcutCaptureActive = !!active;
});

ipcMain.on("zx-update-shortcut", (ev, payload) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (!payload || typeof payload !== "object") return;
  if (payload.resetAll) {
    appState.customShortcuts = {};
    syncGlobalShortcut();
    if (typeof trayRebuildFn === "function") trayRebuildFn();
    saveAppState();
    pushShellState();
    sendHudToast("All keyboard shortcuts reset to defaults");
    return;
  }
  const id = String(payload.id || "");
  const def = SHORTCUT_DEF_MAP[id];
  if (!def) return;
  if (!appState.customShortcuts || typeof appState.customShortcuts !== "object") appState.customShortcuts = {};
  if (payload.reset) {
    delete appState.customShortcuts[id];
    syncGlobalShortcut();
    if (typeof trayRebuildFn === "function") trayRebuildFn();
    saveAppState();
    pushShellState();
    sendHudToast(`Reset ${def.label} to ${formatShortcutForDisplay(def.def)}`);
    return;
  }
  const norm = normalizeShortcutAccelerator(payload.accelerator);
  if (!norm) {
    sendHudToast("Use Ctrl/Alt + key (or F2–F12) for custom shortcuts");
    return;
  }
  if (RESERVED_SHORTCUTS.has(norm)) {
    sendHudToast(`${formatShortcutForDisplay(norm)} is reserved for system editing/tabs`);
    return;
  }
  const effMap = getEffectiveShortcutMap();
  for (const other of SHORTCUT_DEFS) {
    if (other.id !== id && effMap[other.id] === norm) {
      sendHudToast(`Conflict: ${formatShortcutForDisplay(norm)} is already used by "${other.label}"`);
      return;
    }
  }
  if (norm === def.def) delete appState.customShortcuts[id];
  else appState.customShortcuts[id] = norm;
  let globalWarn = false;
  if (def.isGlobal) {
    const gRes = syncGlobalShortcut();
    if (gRes && gRes[id] === false) globalWarn = true;
  }
  if (typeof trayRebuildFn === "function") trayRebuildFn();
  saveAppState();
  pushShellState();
  if (globalWarn) {
    sendHudToast(`Saved, but ${formatShortcutForDisplay(norm)} is claimed by another app on this PC`, "warn");
  } else {
    sendHudToast(`Saved ${def.label}: ${formatShortcutForDisplay(norm)}`);
  }
});

function togglePopoutChatWindow() {
  if (popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.isVisible() && !popoutChatWindow.isMinimized()) {
    try { popoutChatWindow.hide(); } catch (_) {}
    pushShellState();
    return;
  }
  if (chatDrawerOpen) {
    hideChatDrawer(true);
    return;
  }
  openChatDrawer({});
}

ipcMain.on("zx-shell-popout-chat", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  togglePopoutChatWindow();
});

ipcMain.on("zx-shell-detach-chat", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  const curUrl = (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed())
    ? (chatDrawerView.webContents.getURL() || "")
    : "";
  destroyChatDrawerView();
  openPopoutChatWindow(isPrimarySiteUrl(curUrl) ? { url: curUrl } : {});
});

ipcMain.on("zx-chat-drawer-close", (ev) => {
  if (!isTrustedLmsEvent(ev)) return;
  hideChatDrawer(true);
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.focus(); } catch (_) {}
});

ipcMain.on("zx-chat-drawer-dock", (ev) => {
  if (!isTrustedLmsEvent(ev)) return;
  let curUrl = "";
  if (popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.webContents && !popoutChatWindow.webContents.isDestroyed()) {
    curUrl = popoutChatWindow.webContents.getURL() || "";
  }
  destroyPopoutChatWindow();
  showAndFocusMain();
  openChatDrawer(isPrimarySiteUrl(curUrl) ? { url: curUrl } : {});
});

ipcMain.on("zx-chat-notify", (ev, opts) => {
  if (!isTrustedLmsEvent(ev)) return;
  const o = (opts && typeof opts === "object") ? opts : {};
  dispatchDesktopChatNotification({
    title: o.title || "Live Chat — One Zenvarex",
    body: o.body || "New Live Chat message",
    kind: o.kind || "chat"
  });
});

ipcMain.on("zx-chat-unread", (ev, count) => {
  if (!isTrustedLmsEvent(ev)) return;
  const n = Math.max(0, Math.min(999, parseInt(count, 10) || 0));
  lastChatUnread = n;
  if (liveBadges.chat !== n) {
    liveBadges.chat = n;
    liveBadges.home = Math.max(0, Number(liveBadges.registrations || 0) + Number(liveBadges.chat || 0) + Number(liveBadges.exams || 0) + Number(liveBadges.coaching || 0));
    updateTaskbarAndTrayBadges();
    pushShellState();
  }
});

ipcMain.on("zx-theme-sync", (ev, payload) => {
  if (!isTrustedLmsEvent(ev)) return;
  let brandChanged = false;
  if (payload && typeof payload === "object" && payload.brandTokens) {
    const cleanBT = sanitizeBrandTokens(payload.brandTokens);
    if (cleanBT) {
      const prevStr = JSON.stringify(appState.brandTokens || {});
      const nextStr = JSON.stringify(cleanBT);
      if (prevStr !== nextStr) {
        appState.brandTokens = cleanBT;
        brandChanged = true;
      }
    }
  }
  const hasTheme = (typeof payload === "string" && (payload === "dark" || payload === "light"))
    || (payload && typeof payload === "object" && (payload.theme === "dark" || payload.theme === "light" || payload.mode));
  if (hasTheme) {
    const rawMode = (payload && typeof payload === "object") ? (payload.mode || payload.theme) : payload;
    const m = normalizeThemeMode(rawMode);
    const r = (payload && typeof payload === "object" && (payload.theme === "dark" || payload.theme === "light"))
      ? payload.theme
      : resolveThemeFromMode(m);
    const changed = (appState.theme !== r || appState.themeMode !== m);
    applyShellTheme(r, m);
    if (changed) {
      broadcastThemeToTabs(m, r, ev.sender);
    }
  }
  if (brandChanged) {
    pushShellState();
    saveAppState();
  }
});

ipcMain.on("zx-toggle-theme", (ev, useSystem) => {
  if (!isTrustedShellEvent(ev, false)) return;
  toggleAppTheme(!!useSystem);
});

ipcMain.on("zx-set-theme-mode", (ev, mode) => {
  if (!isTrustedShellEvent(ev, false)) return;
  setAppThemeMode(mode, true, true);
});

ipcMain.on("zx-vera-state", (ev, isOpen) => {
  if (!isTrustedLmsEvent(ev)) return;
  const sender = ev.sender;
  for (const [k, entry] of tabPool.entries()) {
    if (entry && entry.view && !entry.view.webContents.isDestroyed() && entry.view.webContents === sender) {
      entry.veraOpen = !!isOpen;
      if (entry.veraOpen && notifPanelOpen) hideNotifPanel(false, true);
      if (entry.veraOpen && chatDrawerOpen) hideChatDrawer(false, true);
      if (k === activeTab) pushShellState();
      break;
    }
  }
});

ipcMain.on("zx-retry-online", (ev) => {
  if (!isTrustedShellEvent(ev, true)) return;
  if (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed() && chatDrawerView.webContents === ev.sender) {
    chatDrawerView.webContents.loadURL(ROUTES.chat + "&zx_popout=1").catch(() => {});
    return;
  }
  let targetKey = activeTab;
  let entry = getActiveEntry();
  for (const [k, e] of tabPool.entries()) {
    if (e && e.view && !e.view.webContents.isDestroyed() && e.view.webContents === ev.sender) {
      targetKey = k;
      entry = e;
      break;
    }
  }
  if (!entry || entry.view.webContents.isDestroyed()) return;
  const target = (entry.lastUrl && entry.lastUrl.startsWith("http")) ? entry.lastUrl : (ROUTES[targetKey] || ROUTES.home);
  armRevealGuard(targetKey);
  entry.view.webContents.loadURL(target).catch(() => {});
});

ipcMain.on("zx-show-file", (ev, filePath) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (typeof filePath !== "string" || !filePath) return;
  try {
    const downloadsDir = path.resolve(app.getPath("downloads"));
    const resolved = path.resolve(filePath);
    if (resolved.startsWith(downloadsDir + path.sep) && fs.existsSync(resolved)) {
      shell.showItemInFolder(resolved);
    }
  } catch (_) {}
});

ipcMain.on("zx-toggle-settings", (ev, forceOpen) => {
  if (!isTrustedShellEvent(ev, false)) return;
  resetTransientSplitUI(false);
  settingsOpen = typeof forceOpen === "boolean" ? forceOpen : !settingsOpen;
  if (settingsOpen) {
    shortcutsOpen = false;
    collectDiagnostics();
  }
  updateAllViewBounds();
  pushShellState();
});

ipcMain.on("zx-tour-start", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  startSpotlightTour();
});

ipcMain.on("zx-tour-finish", (ev, completed) => {
  if (!isTrustedShellEvent(ev, false)) return;
  finishSpotlightTour(completed !== false);
});

ipcMain.handle("zx-tour-tts", async (ev, payload) => {
  if (!isTrustedShellEvent(ev, false)) return { ok: false, error: "Unauthorized." };
  const text = payload && typeof payload.text === "string" ? payload.text : "";
  const lang = payload && payload.lang === "tl" ? "tl" : "en";
  return await callVeraTourTts(text, lang);
});

ipcMain.handle("zx-tour-ask", async (ev, payload) => {
  if (!isTrustedShellEvent(ev, false)) return { ok: false, error: "Unauthorized." };
  return await callVeraTourAsk(payload);
});

ipcMain.on("zx-toggle-shortcuts", (ev, forceOpen) => {
  if (!isTrustedShellEvent(ev, false)) return;
  resetTransientSplitUI(false);
  shortcutsOpen = typeof forceOpen === "boolean" ? forceOpen : !shortcutsOpen;
  if (shortcutsOpen) settingsOpen = false;
  updateAllViewBounds();
  pushShellState();
});

function toggleWorldClock(forceOpen) {
  resetTransientSplitUI(false);
  const overlayBlocking = !!(settingsOpen || shortcutsOpen);
  const next = (typeof forceOpen === "boolean")
    ? forceOpen
    : (overlayBlocking ? true : !worldClockOpen);
  if (next) {
    settingsOpen = false;
    shortcutsOpen = false;
  }
  worldClockOpen = next;
  updateAllViewBounds();
  pushShellState();
}

ipcMain.on("zx-toggle-world-clock", (ev, forceOpen) => {
  if (!isTrustedShellEvent(ev, false)) return;
  toggleWorldClock(forceOpen);
});

ipcMain.on("zx-sidebar-menu", (ev, routeKey) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (typeof routeKey === "string") showSidebarContextMenu(routeKey);
});

ipcMain.on("zx-find-in-page", (ev, payload) => {
  if (!isTrustedShellEvent(ev, false)) return;
  const q = payload && typeof payload.query === "string" ? payload.query : "";
  const forward = payload && payload.forward === false ? false : true;
  const findNext = !!(payload && payload.findNext);
  findQuery = q;
  const targetKey = (findTargetTab && tabPool.has(findTargetTab)) ? findTargetTab : getFocusedTabKey();
  findTargetTab = targetKey;
  const entry = tabPool.get(targetKey) || getActiveEntry();
  if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  if (!q) {
    try { wc.stopFindInPage("clearSelection"); } catch (_) {}
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("zx-find-state", { open: findBarOpen, activeMatch: 0, totalMatches: 0, targetTitle: ROUTE_TITLES[targetKey] || "" });
    }
    return;
  }
  try {
    wc.findInPage(q, { forward, findNext });
  } catch (_) {}
});

ipcMain.on("zx-find-close", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  closeFindBar(true);
});

ipcMain.on("zx-update-settings", (ev, patch) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (!patch || typeof patch !== "object") return;
  let loginChanged = false;
  let shortcutChanged = false;
  if (patch.startupRoute === "home" || patch.startupRoute === "app") appState.startupRoute = patch.startupRoute;
  if (typeof patch.desktopNotifications === "boolean") {
    appState.desktopNotifications = patch.desktopNotifications;
    broadcastChatAlertsToTabs(appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute);
  }
  if (typeof patch.liveChatAlerts === "boolean") {
    appState.liveChatAlerts = patch.liveChatAlerts;
    broadcastChatAlertsToTabs(appState.desktopNotifications !== false && appState.liveChatAlerts !== false && !appState.focusMute);
  }
  if (typeof patch.classReminders === "boolean") appState.classReminders = patch.classReminders;
  if (typeof patch.focusMute === "boolean") {
    setFocusMuteState(patch.focusMute, false);
  }
  if (typeof patch.minimizeToTray === "boolean") appState.minimizeToTray = patch.minimizeToTray;
  if (typeof patch.launchAtLogin === "boolean") {
    appState.launchAtLogin = patch.launchAtLogin;
    loginChanged = true;
  }
  if (typeof patch.startMinimizedToTray === "boolean") {
    appState.startMinimizedToTray = patch.startMinimizedToTray;
    loginChanged = true;
  }
  if (typeof patch.autoCheckUpdates === "boolean") appState.autoCheckUpdates = patch.autoCheckUpdates;
  if (typeof patch.globalShortcutEnabled === "boolean") {
    appState.globalShortcutEnabled = patch.globalShortcutEnabled;
    shortcutChanged = true;
  }
  if (typeof patch.quickVeraHotkeyEnabled === "boolean") {
    appState.quickVeraHotkeyEnabled = patch.quickVeraHotkeyEnabled;
    shortcutChanged = true;
  }
  if (typeof patch.offlineSnapshotEnabled === "boolean") {
    appState.offlineSnapshotEnabled = patch.offlineSnapshotEnabled;
    if (!patch.offlineSnapshotEnabled) clearOfflineSnapshot();
  }
  if (["auto", "eco", "high"].includes(patch.gpuMode)) {
    const changed = appState.gpuMode !== patch.gpuMode;
    appState.gpuMode = patch.gpuMode;
    if (changed) {
      const gLabels = {
        auto: "GPU Mode: Auto (Balanced) · Restart app to apply",
        eco: "GPU Mode: Eco (Integrated GPU) · Restart app to apply",
        high: "GPU Mode: High-Perf (NVIDIA/Discrete) · Restart app to apply"
      };
      sendHudToast(gLabels[patch.gpuMode]);
    }
  }
  if (typeof patch.displayColorProfile === "string" && ["auto", "srgb", "p3", "hdr"].includes(patch.displayColorProfile)) {
    const changed = appState.displayColorProfile !== patch.displayColorProfile;
    appState.displayColorProfile = patch.displayColorProfile;
    if (changed) {
      const labels = { auto: "Auto", srgb: "Standard sRGB", p3: "Vivid Display P3", hdr: "HDR+" };
      sendHudToast(`Color Profile: ${labels[patch.displayColorProfile]} · Restart app for GPU pipeline`);
    }
  }
  if (typeof patch.primaryTimezone === "string" && (patch.primaryTimezone === "auto" || ALLOWED_WORLD_CLOCK_ZONES.has(patch.primaryTimezone))) {
    appState.primaryTimezone = patch.primaryTimezone;
  }
  if (Array.isArray(patch.worldClockZones)) {
    const validZ = patch.worldClockZones.filter((z) => typeof z === "string" && ALLOWED_WORLD_CLOCK_ZONES.has(z));
    if (validZ.length > 0) appState.worldClockZones = Array.from(new Set(validZ)).slice(0, 8);
  }
  if (typeof patch.idleTabTrimEnabled === "boolean") appState.idleTabTrimEnabled = patch.idleTabTrimEnabled;
  if (typeof patch.idleTabTrimMinutes === "number" && [15, 30, 60].includes(patch.idleTabTrimMinutes)) {
    appState.idleTabTrimMinutes = patch.idleTabTrimMinutes;
  }
  if (patch.updateChannel === "stable" || patch.updateChannel === "beta") {
    const changedCh = appState.updateChannel !== patch.updateChannel;
    appState.updateChannel = patch.updateChannel;
    if (changedCh) {
      const u = getAutoUpdater();
      if (u && autoUpdaterInitialized) {
        try {
          u.allowPrerelease = (appState.updateChannel === "beta");
          u.channel = (appState.updateChannel === "beta") ? "beta" : "latest";
        } catch (_) {}
      }
      collectDiagnostics();
      sendHudToast(`Update channel: ${appState.updateChannel === "beta" ? "Beta" : "Stable"}`);
    }
  }
  if (loginChanged) applyLoginItemSettings();
  if (shortcutChanged) syncGlobalShortcut();
  if (typeof trayRebuildFn === "function") trayRebuildFn();
  saveAppState();
  pushShellState();
});

ipcMain.on("zx-check-updates", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  checkForUpdatesNow(true, "settings");
});

ipcMain.on("zx-install-update", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (updateState.status === "downloading") {
    openSettingsToTab("system");
    return;
  }
  if (updateState.status === "downloaded") {
    performSilentInstallNow(true);
    return;
  }
  if (updateState.status === "available" && !isPortableBuild && updateState.downloadUrl && updateState.downloadUrl.endsWith(".exe")) {
    downloadFallbackInstallerInApp(updateState.downloadUrl, updateState.version);
    return;
  }
  shell.openExternal(updateState.downloadUrl || RELEASES_PAGE_URL);
});

ipcMain.on("zx-split-action", (ev, payload) => {
  if (!isTrustedShellEvent(ev, false)) return;
  handleSplitAction(payload);
});

ipcMain.on("zx-split-menu-ready", (ev) => {
  if (!isTrustedSplitMenuEvent(ev)) return;
  splitMenuReady = true;
  if (splitMenuOpen) {
    openSplitMenu(splitMenuAnchor);
  }
});

ipcMain.on("zx-split-menu-select", (ev, routeKey) => {
  if (!isTrustedSplitMenuEvent(ev)) return;
  hideSplitMenu(false);
  if (typeof routeKey === "string" && ROUTES[routeKey] && routeKey !== "verify") {
    handleSplitAction({ action: "open", routeKey });
  } else {
    pushShellState();
  }
});

ipcMain.on("zx-split-menu-close", (ev) => {
  if (!isTrustedSplitMenuEvent(ev)) return;
  hideSplitMenu(true);
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.focus(); } catch (_) {}
});

ipcMain.on("zx-notif-panel-toggle", (ev, anchor) => {
  if (!isTrustedShellEvent(ev, false)) return;
  toggleNotifPanel(anchor && typeof anchor === "object" ? anchor : null);
});

ipcMain.on("zx-toggle-focus-mute", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  setFocusMuteState(!appState.focusMute, true);
});

ipcMain.on("zx-notif-panel-ready", (ev) => {
  if (!isTrustedNotifPanelEvent(ev)) return;
  const wasReady = notifPanelReady;
  notifPanelReady = true;
  if (notifPanelOpen) {
    if (!wasReady) openNotifPanel(notifPanelAnchor);
    else pushNotifPanelState(true);
  }
});

ipcMain.on("zx-notif-panel-close", (ev) => {
  if (!isTrustedNotifPanelEvent(ev)) return;
  hideNotifPanel(true);
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.focus(); } catch (_) {}
});

ipcMain.on("zx-notif-panel-refresh", (ev) => {
  if (!isTrustedNotifPanelEvent(ev)) return;
  pollLmsNotifications().then(() => {
    pushNotifPanelState(false);
    pushShellState();
  }).catch(() => {});
});

ipcMain.on("zx-notif-panel-mark-read", (ev) => {
  if (!isTrustedNotifPanelEvent(ev)) return;
  const allUids = getMergedNotifItems().map((x) => x.uid).filter(Boolean);
  markNotifUidsSeen(allUids);
  pushNotifPanelState(false);
  pushShellState();
  sendHudToast("All notifications marked as read");
});

ipcMain.on("zx-notif-panel-toggle-mute", (ev) => {
  if (!isTrustedNotifPanelEvent(ev)) return;
  setFocusMuteState(!appState.focusMute, true);
});

ipcMain.on("zx-notif-panel-open-settings", (ev) => {
  if (!isTrustedNotifPanelEvent(ev)) return;
  hideNotifPanel(false, true);
  resetTransientSplitUI(false);
  settingsOpen = true;
  shortcutsOpen = false;
  collectDiagnostics();
  updateAllViewBounds();
  pushShellState();
});

ipcMain.on("zx-notif-panel-open-item", (ev, item) => {
  if (!isTrustedNotifPanelEvent(ev)) return;
  const it = (item && typeof item === "object") ? item : {};
  if (it.uid) markNotifUidsSeen([String(it.uid)]);
  hideNotifPanel(false, true);
  showAndFocusMain();
  const t = String(it.type || "").toLowerCase();
  const tid = Number(it.target_id || 0);
  if (t === "proof" || t === "registration") {
    const u = tid > 0 ? `${ROUTES.registrations}&open_reg=${tid}` : `${ROUTES.registrations}&status=pending`;
    switchToTab("registrations", u);
  } else if (t === "chat") {
    focusLiveChatFromNotification();
  } else if (t === "coaching") {
    switchToTab("coaching");
  } else if (t === "project") {
    switchToTab("exams");
  } else if (t === "upcoming") {
    switchToTab(it.route === "coaching" ? "coaching" : "attendance");
  } else {
    switchToTab("home");
  }
  pushShellState();
});

ipcMain.on("zx-chat-alert-open-target", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  const act = activeAlertAction || { kind: "chat", regId: 0, targetUrl: "" };
  dismissChatAlertStrip();
  if (act.kind === "proof" || act.kind === "reg") {
    showAndFocusMain();
    const u = act.targetUrl || (act.regId > 0 ? `${ROUTES.registrations}&open_reg=${act.regId}` : `${ROUTES.registrations}&status=pending`);
    switchToTab("registrations", u);
  } else {
    focusLiveChatFromNotification();
  }
});

ipcMain.on("zx-switch-profile", (ev, profileId) => {
  if (!isTrustedShellEvent(ev, false)) return;
  if (typeof profileId === "string") switchProfile(profileId);
});

ipcMain.on("zx-hibernate-tabs", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  const trimmed = trimIdleTabs(true);
  sendHudToast(trimmed > 0 ? `Hibernated ${trimmed} inactive tab${trimmed === 1 ? "" : "s"}` : "No inactive tabs to hibernate");
  collectDiagnostics();
  pushShellState();
});

ipcMain.on("zx-refresh-diagnostics", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  collectDiagnostics();
  pushShellState();
  sendHudToast("Diagnostics refreshed");
});

ipcMain.on("zx-export-support-log", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  exportSupportLog();
});

ipcMain.on("zx-open-quick-vera", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  toggleQuickVeraWindow(true);
});

ipcMain.on("zx-qv-ready", (ev) => {
  if (!isTrustedQuickVeraEvent(ev)) return;
  sendQuickVeraInit(true);
});

ipcMain.on("zx-qv-close", (ev) => {
  if (!isTrustedQuickVeraEvent(ev)) return;
  if (quickVeraWindow && !quickVeraWindow.isDestroyed()) quickVeraWindow.hide();
});

ipcMain.on("zx-qv-toggle-pin", (ev) => {
  if (!isTrustedQuickVeraEvent(ev)) return;
  appState.quickVeraPinned = (appState.quickVeraPinned === false);
  saveAppState();
  pushShellState();
  sendQuickVeraInit(false);
});

ipcMain.on("zx-qv-run", (ev, payload) => {
  if (!isTrustedQuickVeraEvent(ev)) return;
  executeQuickVeraAction(payload);
});

ipcMain.on("zx-qv-clear-files", (ev) => {
  if (!isTrustedQuickVeraEvent(ev)) return;
  stagedFileTriage = null;
});

ipcMain.handle("zx-qv-proofread", async (ev, payload) => {
  if (!isTrustedQuickVeraEvent(ev)) return { ok: false, error: "Unauthorized." };
  const text = payload && typeof payload.text === "string" ? payload.text : "";
  const mode = payload && payload.mode === "polish" ? "polish" : "grammar";
  return await callVeraProofread(text, mode);
});

ipcMain.on("zx-triage-files", (ev, files) => {
  if (!isTrustedShellEvent(ev, false) && !isTrustedQuickVeraEvent(ev)) return;
  const ctx = buildFileTriageContext(files);
  if (ctx) {
    toggleQuickVeraWindow(true, ctx);
  }
});

ipcMain.on("zx-request-offline-snapshot", async (ev) => {
  if (!isTrustedShellEvent(ev, true)) return;
  const snap = await readOfflineSnapshotAsync();
  try {
    if (!ev.sender.isDestroyed()) {
      ev.sender.send("zx-offline-snapshot", {
        theme: appState.theme === "dark" ? "dark" : "light",
        profileLabel: getActiveProfileConfig().label,
        encrypted: !!offlineSnapshotMeta.encrypted,
        snapshot: snap
      });
    }
  } catch (_) {}
});

ipcMain.on("zx-clear-offline-snapshot", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  clearOfflineSnapshot();
});

ipcMain.on("zx-home-snapshot", (ev, payload) => {
  if (!isTrustedLmsEvent(ev)) return;
  if (!payload || typeof payload !== "object") return;
  mergeAndSaveOfflineSnapshot({
    veraPulse: typeof payload.veraPulse === "string" ? payload.veraPulse.slice(0, 220) : "",
    queues: Array.isArray(payload.queues) ? payload.queues.slice(0, 4) : [],
    timeline: Array.isArray(payload.timeline) ? payload.timeline.slice(0, 6) : [],
    cohorts: Array.isArray(payload.cohorts) ? payload.cohorts.slice(0, 6) : []
  });
});

ipcMain.on("zx-reset-settings", (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  appState.startupRoute = "home";
  appState.desktopNotifications = true;
  appState.liveChatAlerts = true;
  appState.classReminders = true;
  appState.focusMute = false;
  appState.minimizeToTray = false;
  appState.launchAtLogin = false;
  appState.startMinimizedToTray = false;
  appState.autoCheckUpdates = true;
  appState.globalShortcutEnabled = true;
  appState.quickVeraHotkeyEnabled = true;
  appState.offlineSnapshotEnabled = true;
  appState.primaryTimezone = "Asia/Manila";
  appState.worldClockZones = DEFAULT_WORLD_CLOCK_ZONES.slice();
  appState.idleTabTrimEnabled = true;
  appState.idleTabTrimMinutes = 15;
  appState.updateChannel = "stable";
  if (autoUpdaterInitialized) {
    const u = getAutoUpdater();
    if (u) {
      try {
        u.allowPrerelease = false;
        u.channel = "latest";
      } catch (_) {}
    }
  }
  applyLoginItemSettings();
  syncGlobalShortcut();
  appState.autoFitZoom = true;
  appState.monitorZoomMap = {};
  appState.displayColorProfile = "auto";
  appState.gpuMode = "auto";
  applyGlobalZoom(computeAutoFitZoom(), { fromAutoFit: true, silent: true });
  broadcastChatAlertsToTabs(true);
  saveAppState();
  if (typeof trayRebuildFn === "function") trayRebuildFn();
  pushNotifPanelState(false);
  pushShellState();
  sendHudToast("Desktop Settings reset to recommended defaults");
});

ipcMain.on("zx-clear-cache", async (ev) => {
  if (!isTrustedShellEvent(ev, false)) return;
  try {
    await getActiveSession().clearCache();
    cacheClearedAt = Date.now();
    pushShellState();
    sendHudToast("Cache cleared — reloading...");
    reloadActiveTab(true);
    if (chatDrawerView && chatDrawerView.webContents && !chatDrawerView.webContents.isDestroyed()) {
      try { chatDrawerView.webContents.reloadIgnoringCache(); } catch (_) {}
    }
    if (popoutChatWindow && !popoutChatWindow.isDestroyed() && popoutChatWindow.webContents && !popoutChatWindow.webContents.isDestroyed()) {
      try { popoutChatWindow.webContents.reloadIgnoringCache(); } catch (_) {}
    }
  } catch (_) {}
});
