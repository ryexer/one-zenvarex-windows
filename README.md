# One Zenvarex — Windows Executive Desktop App (v1.9.2)

Native Windows 10/11 Executive Desktop Shell for **ZENVAREX Course Manager (`v18.10+`)** featuring a draggable Windows 11 custom title bar, collapsible left navigation rail covering all 22 LMS modules, Home-first startup, live unread badges, and quota-free GitHub Releases CI/CD.

## What's New in v1.9.2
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
- **Self-Healing Flat 7-File CI Build + Zero-Quota GitHub Releases:** Automatically stages all 7 root files cleanly and publishes `One-Zenvarex-Setup-1.9.2.exe` and `One-Zenvarex-Portable-1.9.2.exe` directly to **Releases → Latest**.
