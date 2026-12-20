# One Zenvarex — Windows Executive Desktop App (v3.1.5)

Native Windows 10/11 Executive Desktop Shell for **ZENVAREX Course Manager (`v18.10+`)** featuring a draggable Windows 11 custom title bar, collapsible left navigation rail covering all 22 LMS modules, Home-first startup, live unread badges, and quota-free GitHub Releases CI/CD.

## What's New in v3.1.5 (Calm Zen UI Loading Skeleton & Split-View Exact Bounds)
- **Fixed Left-Gap & Right-Edge Clipping on Loading Skeleton (`shell.html`, `main.js`):** Bound `#zxd-canvas` directly to the active left pane's exact `leftRect` (`x`, `y`, `width`, `height`), matched `.zxd-skel-inner` to the LMS's `1600px` container width (up from `1400px`), and added a dedicated `#zxd-split-canvas` bound to `rightRect` below the `34px` Split View header—completely eliminating the ~230px left margin gap and right-edge clipping behind the Split View divider when loading uncached tabs.
- **Eliminated Dark-Blue Loading Header & Rainbow KPI Flash (`shell.html`, `main.js`):** Replaced the legacy dark-blue gradient skeleton bar and 4 rainbow KPI borders with a calm minimalist Zen UI skeleton matching your real module headers (`#ffffff` in Light Mode / `#122330` in Dark Mode with the `4px` cyan-to-royal accent bar and neutral shimmer tiles), synced initial `shell.html` theme via `?theme=` before first paint, and theme-matched OAuth & preview pop-out window backgrounds.
- **Two-Tier Stale-While-Loading Navigation (`main.js`):** Warm already-loaded tabs stay visible during soft reloads and in-module navigations (showing only the top `2.5px` cyan progress bar across both Split View panes), while cold first-loads settle cleanly behind the pane-exact skeleton until styles finish painting.

## Previous Highlights (v3.1.4) (Exact-Width WYSIWYG Split View Drop Zones)
- **Exact Divider-Aligned Drop Boxes (`shell.html`, `main.js`):** Replaced the fixed 50/50 drag-drop overlay with pixel-accurate WYSIWYG drop targets powered by shared `computeSplitPaneGeometry()` math (`leftW`, `12px` divider channel, `rightW`). Both when Split View is already open (e.g. `74 / 26`) and when previewing from a single pane (using your saved `62 / 38` ratio), the Left and Right drop boxes frame the divider cleanly with zero overlap and 1:1 pointer hit-testing.
- **Narrow-Pane Clarity & Live Ratio Readouts (`shell.html`):** Keeps the existing Split View right-pane header bar crisp above the right drop zone (`top: 46px`), adds a subtle cyan preview seam when Split View is closed, displays exact live pane percentages on the badges (`LEFT · PRIMARY · 74%` / `RIGHT · SPLIT VIEW · 26%`), and compacts narrow-pane typography (`< 390px`) so labels stay centered and readable at any split ratio.

## Previous Highlights (v3.1.3) (Rock-Solid Drag-to-Split Stability)
- **Zero-Latency `0ms` Split Drag Stage (`main.js`):** Removed the `60ms` `capturePage()` wait inside `startSplitDrag()` that left native `WebContentsView`s visible over the canvas during the start of a drag; `main.js` now hides native views synchronously at `0ms` and displays pre-cached background thumbnails (`refreshTabThumb()`), eliminating cursor resets and dropped drags.
- **Locked Pointer Capture & Grab Cursor (`shell.html`):** Added `setPointerCapture(ev.pointerId)` and `touch-action: none` to draggable sidebar modules, stopped spawning new child views on `mousedown`, locked `cursor: grabbing !important` across both `<html>` and `<body>`, and guarded against spurious internal `window.blur` / `pointercancel` events when transitioning focus from a `WebContentsView` to the sidebar.
- **Split Menu Theme Sync Fix (`main.js`):** Fixed `sendSplitMenuState` → `pushSplitMenuState` inside `applyShellTheme()` when toggling themes while the Split View module menu is open.

## Previous Highlights (v3.1.2) (Spotlight Tour & Split Indicator Precision Polish)
- **Uniform, Centered Spotlight Tour Buttons (`shell.html`):** Locked `.zxd-tour-btn` (**Back** and **Next → / Finish Tour ✓**) to identical `32px` height, `min-width: 68px`, `9px` radius, `display: inline-flex`, `align-items: center`, `justify-content: center`, and `line-height: 1` so button labels share one exact vertical centerline.
- **Centered Split View Resize Pill & Ratio Controls (`main.js`, `shell.html`):** Fixed optical vertical/horizontal text centering inside the **`↔ Drag to resize`** floating pill (`SPLIT_TIP_HTML`), tightened its anchor gap beside the divider grip, and added `line-height: 1` + `tabular-nums` alignment to `.zxd-split-btn` and `.zxd-split-ghost-pill`.

## Previous Highlights (v3.1.1) (6-Step L-Sweep Spotlight Tour Polish)
- **Natural L-Sweep Progression (`shell.html`):** Reordered and condensed the Desktop Spotlight Tour into 6 brisk steps following a clean inverted-L sweep — **Top Bar (Left → Right):** Home Emblem → Vera Command & Quick-Vera → In-Window Split View → grouped **Shortcuts, Global Theme & World Clock** utility cluster — then **Sidebar (Top → Bottom):** Quick Jump & Power Sidebar → Settings, Workspaces & Silent Updates, eliminating diagonal eye/cursor jumps.
- **Interactive Tour Ergonomics (`shell.html`):** Added **clickable progress dots** for instant step jumping, a **directional pointer caret** anchored to each spotlight cutout, and a subtle `← / →` keyboard navigation hint in the footer.

## Previous Highlights (v3.1.0) (Global Titlebar Theme Switcher & Zero Redundancy)
- **Single Global Theme Toggle in Titlebar (`shell.html`, `main.js`, `preload.js`):** Added a `28×28` monochrome **Sun / Moon** toggle (`#btn-theme`) between **?** and the **World Clock** pill (`Ctrl+Shift+L` for instant **Light ↔ Dark**, `Shift+Click` for **System OS** sync, plus a **Light / Dark / System** Appearance selector in **Settings**).
- **Removed Redundant Per-Module Theme Buttons Inside Desktop (`main.js`):** Always hides `#zx-cm-hdr-theme-btn` across all 22 `zenvarex.com` modules inside the desktop app (even when WP Menu / Clean Mode OFF is toggled), reclaiming ~80px of header space on every screen while keeping standard Chrome/Edge browsers untouched.
- **Instant Multi-Tab & Split-View Two-Way Theme Sync (`main.js`, `preload.js`):** Clicking `#btn-theme` updates the `zx_theme_mode` session cookie and broadcasts instantaneously to all warm `WebContentsView` tabs, both Split View panes, Floating Quick-Vera, Split Menu, Offline Snapshot, and Zen UI Theme Studio—with live OS `nativeTheme` updates in System mode.

## Previous Highlights (v3.0.9) (Quick-Vera Keyboard & Shadow Fix + Interactive Spotlight Tour)
- **Fixed Quick-Vera Up/Down Arrow Navigation (`quick-vera.html`):** Moved `ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`, and `Escape` handling to a `document`-level listener, switched arrow selection to in-place DOM updates with smooth `scrollIntoView({ block: "nearest" })`, and guarded hover selection on actual pointer movement so a stationary cursor never hijacks keyboard navigation.
- **Eliminated Clipped Rectangular Shadow Halo (`quick-vera.html`, `main.js`):** Set `hasShadow: false` on the transparent Quick-Vera `BrowserWindow`, expanded the transparent inset frame (`684×576`, `20px 22px 28px` padding), and tuned `--qv-shadow` so elevation fades smoothly to zero inside the window bounds with no hard rectangular box.
- **Interactive Desktop Spotlight Tour (`main.js`, `preload.js`, `shell.html`):** Added a 7-step guided Spotlight Tour over a crisp live `capturePage()` snapshot backdrop with SVG spotlight cutouts highlighting Home, Sidebar Quick-Jump, Vera Command / Global Quick-Vera, Split View, World Clock, Settings & Workspaces, and Shortcuts. Runs once automatically on first authenticated launch and can be replayed anytime from **Settings**, **Keyboard Shortcuts (`F1`)**, the **System Tray**, or `onezenvarex://tour`.
- **Full Split View & Electron 45 Consolidation (`v3.0.4–v3.1.5`):** Includes `split-menu.html` in `.github/workflows/build-windows.yml` (both Windows and macOS runners), Pinned Quick-Vera by default, Electron 45 async `clipboard` and `safeStorage` APIs, `display-capture` screen-sharing permissions, and `installer.nsh` Desktop/Start Menu shortcut repair.

## Previous Highlights (v3.0.3) (Desktop Shortcut & Icon-Cache Fix)
- **NSIS Post-Install Shortcut & Icon-Cache Hook (`installer.nsh`, `package.json`):** Rebuilds the **One Zenvarex** Desktop and Start Menu `.lnk` shortcuts after installation and invokes `SHChangeNotify` (`SHCNE_ASSOCCHANGED`) so Windows Explorer immediately displays the Zenvarex icon instead of a blank white document icon.
- **CI Workflow Integration (`.github/workflows/build-windows.yml`):** Stages `installer.nsh` and preserves `build.nsis.include` during Windows builds.

## Previous Highlights (v3.0.2) (Titlebar Fix, Unified Floating Vera & Stability Audit)
- **Fixed Windows Titlebar CSS Regression (`shell.html`):** Restored `.zxd-topbar` dark navy gradient background, bottom hairline, window drag region (`-webkit-app-region: drag`), and `z-index: 30` that were accidentally scoped inside `body.is-macos` in `v3.0.0–v3.0.1`.
- **Unified Floating Quick-Vera Design (`quick-vera.html`):** Rebuilt Quick-Vera 1:1 with Zen UI Light/Dark tokens and the in-app Vera Command AI header (**Vera · Live**, `ZENVAREX COMMAND AI` subtitle, `3px` cyan top hairline, pill-framed prompt composer with circular cyan send button, crisp close button, global `Esc` dismiss, and live theme syncing).
- **Stability, Layout & Security Fixes (`main.js`, `shell.html`):**
  - Added a `260ms` focus-transition blur guard so **Launch Quick-Vera** never flashes away on Windows focus handoff, and restricted `reveal-file` strictly to dropped paths in `allowedTriagePaths`.
  - Synced Split View header bar & divider coordinates live during window resize (`24ms` throttled).
  - Prevented World Clock Strip and Find Bar from overlapping **Settings** or **Keyboard Shortcuts** overlays.
  - Centered the shell drag-and-drop file triage banner cleanly even when the sidebar is collapsed (`64px`).
  - Switched Windows Diagnostics memory telemetry to unique `privateBytes` (preventing ~2.5× shared-DLL double-counting).

## Previous Highlights (v3.0.1) (Hotfix)
- **Fixed Startup `SyntaxError` in `main.js` (Line 869):** Escaped the newline literal in `exportSupportLog()` (`JSON.stringify(report, null, 2) + "\n"`) so the main process boots cleanly on Windows and macOS.
- **CI Syntax Pre-Flight Gate (`.github/workflows/build-windows.yml`):** Added mandatory `node --check main.js` and `node --check preload.js` checks before packaging on both Windows and macOS runners.

## Previous Highlights (v3.0.0 — Cross-Platform Windows & macOS) — Cross-Platform Windows & macOS (Signing-Ready)
- **Free Cross-Platform GitHub Actions Pipeline (`.github/workflows/build-windows.yml`):** Builds **Windows (`x64` Setup + Portable `.exe`)** and **macOS (`arm64` Apple Silicon + `x64` Intel `.dmg` & `.zip`)** in parallel on GitHub's free public runners (`windows-latest` + `macos-latest`), then publishes all binaries and update manifests atomically to GitHub Releases while keeping Actions storage at `0 MB`.
- **Zero-Cost Unsigned Today · Auto-Signing & Notarization Ready:** Runs completely free (`$0`) out of the box. Whenever you add optional GitHub Repository Secrets later (`WIN_CSC_LINK` + `WIN_CSC_KEY_PASSWORD` for Windows, or `MAC_CSC_LINK` + `MAC_CSC_KEY_PASSWORD` + `APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID` for macOS), the exact same workflow automatically signs and notarizes your releases using the bundled `entitlements.mac.plist`.
- **Native macOS Desktop Polish (`main.js`, `shell.html`, `icon.png`):**
  - Upgraded `icon.png` to native `512×512` RGBA for crisp Retina macOS `.icns` rendering.
  - Added native macOS `hiddenInset` titlebar with traffic-light clearance (`body.is-macos`), standard macOS **Edit / View / Window** application menu (so `⌘C`/`⌘V`/`⌘A`/`⌘Z` work natively), macOS **Dock badge** counts, `18×18` menu-bar tray icon, `⌘` shortcut badges, **Start at macOS Login**, and macOS Keychain (`safeStorage`) labels.
  - Kept the Clean Desktop user-agent token intact so macOS gets Zero-Flash Clean Desktop Mode on `zenvarex.com` with zero WordPress plugin changes.

## Previous Highlights (v2.3.0 — AI-Native Desktop) — AI-Native Desktop
- **Floating Global Quick-Vera Launcher (`Ctrl+Shift+V`):** Summon a sleek, frameless, always-on-top Spotlight-style command bar (`quick-vera.html`) over any Windows app (Zoom, Excel, Outlook) on the active monitor. View live pending queue counts, run preset or custom Vera Command AI prompts (`Enter`), or type `/module` to jump directly (`Shift+Enter` opens in Split View).
- **Clipboard & Drag-and-Drop Smart Triage:**
  - Automatically detects ZENVAREX registration/invoice reference codes (`ZX-...`, `REG-...`, `INV-...`), learner email addresses, mobile numbers, or names on your clipboard whenever Quick-Vera opens—staging 1-click **Lookup in Registrations**, **Audit Ref in Vera**, or **Draft Payment Follow-Up** buttons without sending anything until you click.
  - Drag and drop payment receipts (`.png`, `.jpg`, `.pdf`), spreadsheets (`.csv`, `.xlsx`), or handouts directly onto **Quick-Vera** or the **main app sidebar/topbar** (using modern sandbox-safe `webUtils.getPathForFile`) to stage immediate triage routes and Vera verification prompts.
- **Encrypted Local Offline Snapshot (`Electron safeStorage`):** Automatically caches a read-only snapshot of your **Home Action Inbox**, **Needs Attention queues**, **Vera Pulse**, **48h Schedule**, and **Live Cohorts Readiness** per workspace profile—encrypted at rest with Windows DPAPI (`safeStorage.encryptString`)—so Wi-Fi drops display your last synced operational snapshot instead of a blank error screen, with a 1-click **Clear Snapshot** control in **Settings (`Ctrl+,`)**.

## Previous Highlights (v2.2.0 — Pro Multitasking) — Pro Multitasking
- **In-Window Split View (`Ctrl+\`):** Dock a secondary LMS module (such as **Live Chat**, **Master Schedule**, or **Registrations**) side-by-side inside the main window via the topbar split icon or right-clicking any sidebar module (**Open in Split View**). Includes a crisp `34px` right-pane header bar with a 23-module quick switcher, width ratio presets (`62/38`, `70/30`, `50/50`), 1-click pane swap (`⇄`), reload, and automatic swap if you click the split module in the sidebar.
- **Idle Tab Memory Trimmer:** Automatically hibernates background warm tabs untouched for `15`, `30` (default), or `60` minutes while always protecting the active primary tab, split pane, and Home—plus a 1-click **Hibernate Inactive Tabs** button to reclaim RAM immediately on 8 GB laptops.
- **Multi-Profile Isolated Workspaces (`session.fromPartition()`):** Switch cleanly between **Primary (Admin)** (`defaultSession`, preserving existing logins), **Facilitator** (`persist:zx-profile-facilitator`), and **Secondary / Sandbox** (`persist:zx-profile-staging`) from **Settings (`Ctrl+,`)** or the **System Tray** without signing out of WordPress.com SSO + MFA. Displays an amber workspace pill in the titlebar whenever a non-primary profile is active.
- **Live Diagnostics Panel & Stable / Beta Update Channel:** View real-time total Electron RAM (`app.getAppMetrics()`), process count, warm vs. hibernated tabs, and uptime in **Settings (`Ctrl+,`)**, switch between **Stable** and **Beta** release channels, and export a sanitized zero-credential JSON support report to Downloads in one click.

## Previous Highlights (v2.1.0 — Security & Global UX) — Security & Global UX
- **Electron 45 Runtime & Modern Toolchain (`package.json`, `build-windows.yml`):** Upgraded from EOL Electron 33 to **Electron `^45.8.2`** (Chromium 156, Node 24, supported through April 2027), **`electron-builder ^26.18.1`**, **`electron-updater ^6.8.12`**, and GitHub Actions **Node.js 22 LTS**.
- **Enterprise Hardening (Fuses, IPC Sender Guard & Strict CSP):**
  - Enabled production **Electron Fuses** (`runAsNode: false`, `enableCookieEncryption: true`, `enableNodeOptionsEnvironmentVariable: false`, `enableNodeCliInspectArguments: false`, `onlyLoadAppFromAsar: true`) so WordPress.com SSO + MFA cookies are OS-encrypted at rest and side-loading/Node-escape vectors are locked down.
  - Added strict `event.senderFrame` origin validation on all `21` `ipcMain` channels (`isTrustedShellEvent` / `isTrustedLmsEvent`) plus Downloads-directory path confinement on `zx-show-file`.
  - Enforced strict `Content-Security-Policy` headers on `shell.html` and `offline.html`, with a live **Enterprise Security & Runtime** status readout in **Settings (`Ctrl+,`)**.
- **Multi-Timezone Global World Clock (`Ctrl+Shift+T`):** Replaced the PHT-only clock with an interactive topbar clock pill and a **`46px` docked World Clock Strip** (offsetting `WebContentsView` cleanly so you can view schedules while comparing live international cities side-by-side). Supports auto-detected local time or 12 global hubs with relative `+1d`/`-1d` day badges, 1-click primary clock switching, and persistent pinned hubs in Settings.
- **Custom Deep-Link Protocol (`onezenvarex://`):** Registered `onezenvarex://` in both NSIS (`build.protocols`) and runtime (`setAsDefaultProtocolClient`) so external links (e.g., `onezenvarex://registrations?status=pending`, `onezenvarex://chat`, `onezenvarex://master-schedule`, `onezenvarex://vera`) launch or focus the desktop app directly with strict parameter allowlist sanitization—plus a **Copy App Deep Link (`onezenvarex://`)** option in the sidebar right-click menu.

## Previous Highlights (v2.0.8) (Silent In-App Auto-Patching & Live Progress Bar)
- **Zero-Wizard Silent Patching (`quitAndInstall(true, true)`):** Clicking **Install & Restart** now quits the app briefly, runs the NSIS patcher silently (`/S`) with zero setup dialogs, and automatically relaunches One Zenvarex on the updated version. Leaving the app running stages the patch to apply silently the next time you quit.
- **Live In-App Download Progress Bar + Windows Taskbar Progress:** Displays a real-time progress bar with MB transferred and download speed (`MB/s`) inside **Settings (`Ctrl+,`)**, a live `Updating X%` → **`Install & Restart · vX.Y.Z`** pill in the titlebar, and synchronized Windows 11 taskbar icon progress.
- **In-App Fallback Streaming:** Even if `latest.yml` is unavailable on a release, One Zenvarex streams the installer directly inside the app with the same live progress bar and silent `/S --force-run` patcher instead of opening an external browser.

## Previous Highlights (v2.0.7)
- **30px Circular Zenvarex Logo & Clickable Home Brand Pill (`shell.html`):** Enlarged the top-left Zenvarex logo from `24px` square to a crisp **`30px × 30px` circular badge** with a subtle cyan hairline ring and turned the **One Zenvarex** brand pill into a 1-click **Home — Action Inbox** button.
- **Click-to-Open & Click-to-Close Vera Toggle (`main.js`, `preload.js`, `shell.html`):** Clicking **`[V] Vera Ctrl+K`** (or pressing `Ctrl+K` from the shell) now toggles the Vera Command AI drawer both open and closed across WP Admin (`#zx-vcmd-ov`) and One Zenvarex Card App (`#zxm-ops-copilot-sheet`), backed by a live `MutationObserver` that illuminates `#btn-vera` (`is-open`, `aria-pressed="true"`) whenever Vera is open on the active tab.

## Previous Highlights (v2.0.6)
- **Bulletproof Auto-Updater Fallback (Zero False 404s):** When `latest.yml` is missing from a GitHub Release, `main.js` automatically falls back to the public GitHub Releases API to detect the latest `One-Zenvarex-Setup-*.exe` version, compare semver accurately, and offer a direct **Download Update** button (while still using full silent auto-download + **Restart & Install** once `.github/workflows/build-windows.yml` publishes `latest.yml`).
- **Fixed Settings Button Alignment (`shell.html`):** Standardized `.zxd-set-btn` with `display: inline-flex; align-items: center; justify-content: center; height: 30px; line-height: 1;` and aligned `.zxd-set-seg` (`gap: 6px; align-items: center`) so **Check for Updates**, **Open Releases / Download Update**, and **Clear Cache** sit on an exact horizontal baseline.
- **Clean Error Diagnostics:** Fixed the 404 URL regex so escaped `\n\nPlease` text never leaks into the displayed URL.

## Previous Highlights (v2.0.5) (Desktop Usability & Ergonomics Pack)
- **De-Duplicated Desktop Chrome:** Hides the duplicate `Ask Vera Ctrl+K` chip and stale Home clock in Clean Desktop Mode, replaces noisy warm green dots with quiet hover tooltips, and displays Windows-native `Ctrl+` shortcut hints only on hover.
- **Collapsible Sidebar Groups & Native Right-Click Menu:** Click **Growth & Insights**, **AI, Team & System**, or **Quick Views** headers to collapse/expand (saved automatically), and right-click any module to **Reload Tab**, **Pop Out in New Window** (for multi-monitor workflows), **Copy Link**, or **Open in Browser**.
- **Power-User Comfort:** Added **`Ctrl+Tab`** instant previous-tab toggle, native **`Ctrl+F`** Find-in-Page bar with match counter (`Enter` / `Shift+Enter` / `Esc`), **`F1` / `Ctrl+?`** Keyboard Shortcuts Cheat Sheet (`?` button in topbar), quiet topbar HUD confirmation pills (`Zoom 110%`, `Cache cleared`, `Link copied`), and a live online/offline dot on the PHT clock.

## Previous Highlights (v2.0.4) (Fast Cold-Start & Zero-Contention Boot)
- **Lazy-Loaded Auto-Updater (`main.js`):** Removed top-level synchronous `require("electron-updater")` before `app.whenReady()` so dozens of updater modules are no longer parsed from `app.asar` during cold startup—loaded strictly on demand at `+20s` or when clicking **Check for Updates**.
- **First-Paint-First Windows Boot Sequence:** Eliminated duplicate `loadAppState()` disk reads, moved `createWindow()` ahead of Tray creation, skipped redundant Windows Registry login-item writes on boot, deferred Tray / Jump List COM / global shortcut / `powerMonitor` setup (`+750ms`), and switched runtime `saveAppState()` writes to non-blocking async I/O.
- **Instant `dom-ready` Reveal & Reduced Server Contention:** Reveals the active tab immediately on `dom-ready` (running Electron CSS sync concurrently alongside the server's zero-flash `<head>` CSS), tightened the skeleton fallback guard to `3s`, and staggered initial badge polling (`+8.5s`) and background pre-warming (`+6.5s`, Registrations only) so Home renders completely uncontested.

## Previous Highlights (v2.0.3)
- **Fixed Root Cause of Auto-Updater HTTP 404 (Missing Trailing Slash):** Added the required trailing `/` to the generic GitHub Releases feed URL (`.../releases/latest/download/`) in `package.json`, `.github/workflows/build-windows.yml`, and `autoUpdater.setFeedURL()` inside `main.js` so `electron-updater` resolves `latest.yml` to `.../releases/latest/download/latest.yml` instead of stripping `/download`.

## Previous Highlights (v2.0.2)
- **Fixed Auto-Updater `latest.yml` 404 & Unsigned Update Compatibility:** Updated `.github/workflows/build-windows.yml` to guarantee `latest.yml` generation (with automatic Base64 SHA-512 fallback if omitted by `--publish never`), enforce `fail_on_unmatched_files: true`, disable Authenticode blocking (`verifyUpdateCodeSignature: false`) and multi-range GitHub CDN errors (`useMultipleRangeRequest: false`), and display clear diagnostics with a 1-click **Open Releases** fallback in Settings.

## Previous Highlights (v2.0.1)
- **Pinned Vera Command Button in Windows 11 Titlebar (`^K`):** Added a sleek `[V] Vera ^K` trigger directly in the dark top titlebar (always reachable even while scrolled down long tables), forwarded `Ctrl+K` seamlessly when the shell/sidebar has focus, and kept page headers clean by suppressing duplicate in-page Vera buttons while Clean Desktop Mode is active.

## Previous Highlights (v2.0.0 — Autonomous Desktop Pack) — Autonomous Desktop Pack
- **Self-Maintaining GitHub Auto-Updates (`electron-updater`):** Automatically checks GitHub Releases (`latest.yml` + `.blockmap` differential updates) in the background every 4 hours, downloads updates silently, and shows a 1-click **"Restart for vX.Y.Z"** pill in the titlebar.
- **Silent Windows Startup & Wake Auto-Heal (`powerMonitor`):** Optional **"Start with Windows"** + **"Start Silently in System Tray"** (`--hidden`) boots invisibly to the tray on PC sign-in, while `powerMonitor` (`resume` / `unlock-screen`) automatically reloads offline tabs and refreshes badges after sleep or Wi-Fi changes.
- **Native Windows 11 Taskbar Overlay Badge, Download Progress & Jump List:** Renders a live numeric badge directly on the Windows taskbar icon (`setOverlayIcon`), drives the taskbar download progress bar, adds a 4-task right-click Jump List (**Pending Registrations**, **Live Chat**, **Attendance**, **Master Schedule**), and supports a global **Ctrl+Shift+Space** quick-summon hotkey from any app.
- **Proactive Multi-Event Toasts & In-App Settings (`Ctrl+,`):** Fires native Windows alerts for new registrations, newly uploaded payment receipts, unread Learner Live Chat messages, and T-15 minute upcoming live classes or 1-on-1 coaching sessions—all configurable from the built-in **Desktop Autonomy & Settings** panel.

## Previous Highlights (v1.9.4) (Phase 1 Speed Pack)
- **Parallel Cold Launch + TLS Preconnect:** Opens 4 preconnected TLS sockets to `zenvarex.com` at app boot and loads the initial **Home** view in parallel with `shell.html` instead of waiting sequentially.
- **Idle Core Tab Pre-Warming + Hover/Mousedown Intent Preload:** Quietly pre-warms **Registrations** (`+2.4s`) and **Attendance** (`+5.2s`) after authenticated boot, and begins loading any sidebar module on 220ms hover or `mousedown` for near-instant tab switching.
- **Single-Pass CSS Injection & V8 Bytecode Caching:** Eliminated duplicate `insertCSS` recalculations on `did-finish-load`, enabled `v8CacheOptions: "bypassHeatCheck"` for faster repeat JS parsing, and enabled `backgroundThrottling: true` on hidden warm tabs.
- **Smart Offline/Focus-Aware Badge Polling:** Skips wasted polls while offline or hidden with desktop notifications off, and immediately refreshes live badges when the window regains focus.

## Previous Highlights (v1.9.3)
- **Fixed AI Knowledge (`vera-studio`) Tab Hijacking:** Pointed `ROUTES["vera-studio"]` directly to `page=zenvarex-chat&zx_tab=ai_kb` and mapped `zx_tab=ai_kb` / `zx_ai_sub` to `"vera-studio"` in `detectRouteKey()` so opening AI Knowledge never hijacks your active Live Chat tab.
- **Automatic Dark / Light / System Theme Sync (Zero White Flash):** Listens to `zx_theme_mode` cookie updates and Windows `nativeTheme` changes so switching themes inside any LMS page immediately syncs the desktop shell, loading skeleton, and every warm tab background (`#0c1b24` dark / `#f4f7fa` light).
- **Fixed Payment Proof, Sponsor & Direct Enroll Preview Popups:** Added `zx_pay_proof=`, `zx_cm_sponsor=`, and `zx_enroll=` preview window handling with branded titles.
- **Accurate Live Badges & Sidebar Collapse Polish:** Eliminated Registrations badge double-counting when a pending signup also has an uploaded proof, aligned Home's badge total, standardized Electron 33 `navigationHistory` calls, and rotated the sidebar collapse chevron cleanly when minimized.

## Previous Highlights (v1.9.2)
- **Unified 1600px Hybrid Capped Viewport Across All 22 Modules (Fixes Home vs. Other Pages Size Mismatch):** Mapped `one-zenvarex-lms` (plus legacy `zenvarex-course-manager`) directly in `ROUTES.home` and `PAGE_TO_ROUTE`, aligned `CLEAN_DESKTOP_CSS` to fluid `100%` up to `max-width: min(1600px, 100%)` centered inside symmetric `18px` gutters with `{ cssOrigin: "author" }`, and synced light canvas background (`#f4f7fa`) so Home, Registrations, Analytics, and every other module match pixel-for-pixel with zero redirect hop.
- **Global Cross-Tab Zoom Persistence:** `Ctrl+=`, `Ctrl+-`, and `Ctrl+0` now apply uniformly across all warm tabs and persist across restarts so no individual tab drifts in scale.

## Previous Highlights (v1.9.0)
- **Home-First Startup (Default on Load):** Launches directly onto **Home — Action Inbox** (`zenvarex-course-manager`) with Vera Daily Pulse, 4-strip KPI cards, 48-hour lifecycle timeline, and Live Cohorts Readiness. Switchable anytime to **One Zenvarex App (Card View)** from the System Tray.
- **Complete 22-Module LMS v18.10+ Sidebar + Quick-Filter (`Ctrl+/`):**
  - **Core Operations (`Ctrl+1`–`Ctrl+9`):** Home (`^1`), Registrations (`^2`), Attendance (`^3`), Materials (`^4`), Assessments (`^5`), Live Chat (`^6`), Coaching (`^7`), Certificates (`^8`), Courses (`^9` — updated to `zenvarex-courses`).
  - **Growth & Insights:** Analytics (`Ctrl+Shift+A`), Surveys, Corp. Portals, Promos, SMS Blast, Newsletter.
  - **AI, Team & System:** Master Schedule (`Ctrl+Shift+M`), Facilitators, AI Knowledge, Automations, Zen UI, Smart Backup, Security.
  - **Quick Views:** One Zenvarex App, WP Plugins, `/verify/` Portal.
- **Live Unread Badges & Native Windows Toast Alerts:** Polls `/?zx_cm_notif_poll=1` to display live pending counts on **Home**, **Registrations**, **Live Chat**, **Assessments**, and **Coaching**, and fires clickable Windows notifications on new registrations.
- **Smart Deep-Link Routing & Memory-Capped Warm Tab Pool:** Clicking filtered deep links from Home (such as `Review 1 Proof →` with `status=pending` or `Master Schedule`) switches cleanly to the target sidebar tab while preserving filters, and caps warm background views to 6 (LRU, Home pinned) to keep RAM usage lean.
- **In-App WordPress.com & Federated SSO:** Allowlists `wordpress.com`, `wp.com`, `jetpack.com`, `gravatar.com`, Google, Apple, Microsoft, and GitHub sign-in inside the shared Electron session (with standard Chrome User-Agent on `accounts.google.com`).
- **Dark-Mode-Safe Clean Desktop CSS + `F11` Fullscreen:** Fixes the hardcoded light background in v1.7.0 so Zen UI Dark Mode renders seamlessly with synced dark scrollbars, and adds `F11` / `Esc` edge-to-edge fullscreen.
- **Self-Healing Flat 7-File CI Build + Zero-Quota GitHub Releases:** Automatically stages all 7 root files cleanly and publishes `One-Zenvarex-Setup-3.1.5.exe` and `One-Zenvarex-Portable-3.1.5.exe` directly to **Releases → Latest**.
