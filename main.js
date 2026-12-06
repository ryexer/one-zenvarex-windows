const { app, BrowserWindow, Menu, shell, ipcMain, dialog, session } = require("electron");
const path = require("path");
const fs = require("fs");

const PRIMARY_HOST = "zenvarex.com";
const ROUTES = {
  app: "https://zenvarex.com/?zx_cm_app=1",
  settings: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-course-manager",
  registrations: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-registrations",
  materials: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-materials",
  certificates: "https://zenvarex.com/wp-admin/admin.php?page=zenvarex-certificates",
  verify: "https://zenvarex.com/verify/"
};

// Default landing view on Windows PC: Full Executive WordPress Registrations / Course Manager
// Users can switch instantly between Desktop Admin pages and the One Zenvarex Companion View (Ctrl+1..6)
const START_URL = ROUTES.registrations;

let mainWindow = null;
let lastTargetUrl = START_URL;

function getStatePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getStatePath(), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.width === "number" && typeof parsed.height === "number") {
      return parsed;
    }
  } catch (_) {}
  return { width: 1320, height: 860, isMaximized: false };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    const payload = {
      x: bounds.x,
      y: bounds.y,
      width: Math.max(960, bounds.width),
      height: Math.max(640, bounds.height),
      isMaximized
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

function navigateTo(url) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  lastTargetUrl = url;
  mainWindow.loadURL(url).catch(() => {});
}

function buildAppMenu() {
  const template = [
    {
      label: "Navigate",
      submenu: [
        { label: "Registrations Dashboard", accelerator: "CmdOrCtrl+1", click: () => navigateTo(ROUTES.registrations) },
        { label: "Training Materials", accelerator: "CmdOrCtrl+2", click: () => navigateTo(ROUTES.materials) },
        { label: "Certificates & Badges", accelerator: "CmdOrCtrl+3", click: () => navigateTo(ROUTES.certificates) },
        { label: "Course Settings", accelerator: "CmdOrCtrl+4", click: () => navigateTo(ROUTES.settings) },
        { type: "separator" },
        { label: "One Zenvarex Compact App View", accelerator: "CmdOrCtrl+5", click: () => navigateTo(ROUTES.app) },
        { label: "Public /verify/ Portal", accelerator: "CmdOrCtrl+6", click: () => shell.openExternal(ROUTES.verify) },
        { type: "separator" },
        { label: "Back", accelerator: "Alt+Left", click: () => mainWindow && mainWindow.webContents.canGoBack() && mainWindow.webContents.goBack() },
        { label: "Forward", accelerator: "Alt+Right", click: () => mainWindow && mainWindow.webContents.canGoForward() && mainWindow.webContents.goForward() },
        { label: "Reload", accelerator: "F5", click: () => mainWindow && mainWindow.webContents.reload() },
        { type: "separator" },
        { label: "Exit One Zenvarex", accelerator: "Alt+F4", role: "quit" }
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
        { label: "Reload Page", accelerator: "CmdOrCtrl+R", click: () => mainWindow && mainWindow.webContents.reload() },
        { label: "Hard Reload (Clear Cache)", accelerator: "CmdOrCtrl+Shift+R", click: () => mainWindow && mainWindow.webContents.reloadIgnoringCache() },
        { type: "separator" },
        { label: "Print / Save as PDF", accelerator: "CmdOrCtrl+P", click: () => mainWindow && mainWindow.webContents.print({ printBackground: true }) },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" }
      ]
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Open in Default Browser",
          click: () => {
            const cur = mainWindow ? mainWindow.webContents.getURL() : START_URL;
            if (cur && cur.startsWith("http")) shell.openExternal(cur);
          }
        },
        {
          label: "About One Zenvarex",
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "About One Zenvarex",
              message: "One Zenvarex for Windows",
              detail: "Version " + app.getVersion() + "\nZENVAREX Business Consultancy Services\nConnected live to https://zenvarex.com"
            });
          }
        }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const st = loadWindowState();

  mainWindow = new BrowserWindow({
    title: "One Zenvarex",
    width: st.width,
    height: st.height,
    x: typeof st.x === "number" ? st.x : undefined,
    y: typeof st.y === "number" ? st.y : undefined,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0c1b24",
    icon: path.join(__dirname, "..", "build", "icon.ico"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  if (st.isMaximized) {
    mainWindow.maximize();
  }

  const ua = mainWindow.webContents.getUserAgent();
  mainWindow.webContents.setUserAgent(ua + " OneZenvarexWindows/" + app.getVersion());

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on("close", () => saveWindowState(mainWindow));
  mainWindow.on("closed", () => { mainWindow = null; });

  // Handle in-app links vs external links (mailto, tel, Zoom, Drive, etc.)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url) return { action: "deny" };
    // Printable certificates & verification pages open in a clean child window with print support
    if (isInAppUrl(url) && (url.includes("zx_print_cert=") || url.includes("zx_cm_hub"))) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          title: "One Zenvarex",
          width: 1120,
          height: 820,
          backgroundColor: "#ffffff",
          icon: path.join(__dirname, "..", "build", "icon.ico"),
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

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("file://")) return;
    if (!isInAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    } else {
      lastTargetUrl = url;
    }
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _desc, _url, isMainFrame) => {
    // Ignore aborted navigations (-3)
    if (isMainFrame && errorCode !== -3 && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
    }
  });

  // Save CSV exports, Badge PNGs, and School IDs cleanly into Windows Downloads
  session.defaultSession.on("will-download", (_event, item) => {
    const downloadsDir = app.getPath("downloads");
    const filename = item.getFilename();
    if (downloadsDir && filename) {
      item.setSavePath(path.join(downloadsDir, filename));
    }
  });

  buildAppMenu();
  mainWindow.loadURL(START_URL).catch(() => {});
}

// Single-instance lock so clicking the desktop icon focuses the running window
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

ipcMain.on("zx-retry-online", () => {
  navigateTo(lastTargetUrl || START_URL);
});

ipcMain.on("zx-open-route", (_ev, key) => {
  if (ROUTES[key]) navigateTo(ROUTES[key]);
});
