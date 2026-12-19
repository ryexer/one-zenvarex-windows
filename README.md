# One Zenvarex Desktop

Native cross-platform desktop client (**Windows, macOS & Linux**) for **One Zenvarex LMS**, built with Electron and pre-wired for the plugin's Clean Zen UI Desktop Mode (`OneZenvarexWindows`).

## Features
- **Native Clean Zen UI Integration:** Sends the `OneZenvarexWindows/1.0.0` user-agent token so One Zenvarex LMS automatically activates its clean desktop layout (`zxm-is-electron`), hides the WordPress admin sidebar/top bar, and renders the centered 8-slot horizontal dock.
- **Persistent Login & Window Bounds:** Uses a dedicated persistent session (`persist:one-zenvarex`) and restores your last window size, position, and zoom level on launch.
- **System Tray & Native OS Notifications:** Minimizes cleanly to the system tray with quick-jump shortcuts (*Home*, *Registrations*, *Attendance*, *Courses*, *Facilitator Master Schedule*) and polls `/?zx_cm_notif_poll=1` for native desktop alerts on new registrations.
- **Hardened Security:** Runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`. External links (Zoom, Google Meet, PayMongo, WhatsApp) automatically open in your default browser.
- **Offline Reconnect Screen:** Clean Zen UI Light/Dark reconnect card if the internet drops.
- **Automated GitHub Actions Releases:** Pushing any `v*` tag automatically compiles and attaches **Windows (`.exe` Installer + Portable)**, **macOS (`.dmg`)**, and **Linux (`.AppImage`)** binaries to a GitHub Release.

## Quick Start (Local Development)
```bash
npm install
npm start
```

## Upload to GitHub & Trigger Your First Auto-Build
1. Create a new repository on GitHub (e.g., `one-zenvarex-desktop`).
2. Extract this ZIP and run inside the `one-zenvarex-desktop` folder:
   ```bash
   git init
   git add .
   git commit -m "Initial release: One Zenvarex Desktop v1.0.0"
   git branch -M main
   git remote add origin https://github.com/<YOUR_USERNAME>/one-zenvarex-desktop.git
   git push -u origin main
   ```
3. To automatically build and publish Windows `.exe`, macOS `.dmg`, and Linux `.AppImage` installers via GitHub Actions:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
   *(Or open the **Actions** tab on GitHub → **Build & Release One Zenvarex Desktop** → **Run workflow**.)*

## Changing the Connected WordPress Site URL
By default, the app connects to `https://zenvarex.com/?zx_cm_app=1#home`. Press **`Ctrl+,`** (`Cmd+,` on macOS) or open **Workspace → Workspace Settings…** anytime to point the app to a staging or custom domain.
