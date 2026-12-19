# One Zenvarex Desktop (v1.0.5)

Native cross-platform desktop client (**Windows, macOS & Linux**) for **One Zenvarex LMS**, engineered with a seamless Zen UI top bar, Home-first startup, one-key true fullscreen (`F11`), and quota-free GitHub Releases CI/CD.

## What's New in v1.0.5
- **Native In-App WordPress.com / Jetpack SSO:** Allowlists `wordpress.com`, `public-api.wordpress.com`, `wp.com`, `jetpack.com`, and federated OAuth sign-in popups inside the shared `persist:one-zenvarex` Electron session so SSO completes cleanly in-app without kicking out to Chrome/Edge.
- **Home-First Startup:** Launches directly into **One Zenvarex Home** (`/?zx_cm_app=1#home`) instead of Registrations (configurable anytime via `Ctrl+,` → **Default Startup View**).
- **Seamless 36px Zen UI Title Bar (Zero Menu Bar Clutter):** Removes the dark classic menu bar (`Navigate | Edit | View | Help`) and renders a clean, auto-theme-synced Light/Dark top bar with native Windows 11 `— □ ×` controls, Back/Forward/Reload, 1-click **Home**, **Master Schedule**, **Fullscreen (`F11`)**, and **Settings (`Ctrl+,`)**.
- **Edge-to-Edge True Fullscreen (`F11`):** Press `F11` anytime (or choose **True Fullscreen** in Settings) to collapse the top bar to `0px` for 100% borderless workspace; press `F11` or `Esc` to restore.
- **Clean App Title:** Automatically strips `‹ ZENVAREX — WordPress` from the window header and taskbar.
- **Quota-Free GitHub Releases Build:** Publishes Windows Installer + Portable `.exe` directly to **Releases → Latest** with zero GitHub Actions artifact storage usage and clean zero-warning logs.

## Updating Your Existing GitHub Repository
Extract `one-zenvarex-desktop-v1.0.5.zip` and upload all files from inside `one-zenvarex-desktop/` to the root of your repository (replacing `package.json`, `main.js`, `src/`, and `.github/workflows/build-windows.yml`). Once committed to `main`, GitHub Actions automatically builds and updates **Releases → One Zenvarex Desktop (Latest Build)**.

## Keyboard Shortcuts
- **`F11`** — Toggle edge-to-edge Fullscreen (`Esc` exits)
- **`Ctrl+,`** (`Cmd+,`) — Workspace Settings (URL, Startup View, Launch Mode)
- **`Ctrl+Shift+H`** — Jump to Home
- **`Ctrl+Shift+M`** — Jump to Facilitator Master Schedule
- **`Ctrl+R` / `Ctrl+Shift+R`** — Reload / Hard Reload
- **`Alt+Left` / `Alt+Right`** — Back / Forward
- **`Ctrl+=` / `Ctrl+-` / `Ctrl+0`** — Zoom In / Out / Reset
