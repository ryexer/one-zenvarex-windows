# One Zenvarex — Windows Executive Desktop App (v2.0.8)

Native Windows 10/11 Executive Desktop Shell for **ZENVAREX Course Manager (`v18.10+`)** featuring a draggable Windows 11 custom title bar, collapsible left navigation rail covering all 22 LMS modules, Home-first startup, live unread badges, and quota-free GitHub Releases CI/CD.

## What's New in v2.0.8 (Silent In-App Auto-Patching & Live Progress Bar)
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
- **Self-Healing Flat 7-File CI Build + Zero-Quota GitHub Releases:** Automatically stages all 7 root files cleanly and publishes `One-Zenvarex-Setup-2.0.8.exe` and `One-Zenvarex-Portable-2.0.8.exe` directly to **Releases → Latest**.
