# One Zenvarex — Windows PC Desktop App (v1.3.0 — Instant Tab Cache & Zero-Flash Engine)

## Performance & Loading Improvements in v1.3.0
- **Instant 0ms Tab Switching:** Persistent `WebContentsView` tab pool keeps Registrations, Materials, Certificates, and Courses warm in memory—switching tabs no longer triggers a full WordPress page reload.
- **Background Pre-Warming:** After login, background tabs load sequentially one-by-one (350ms stagger) so even your first click is instant without spiking server load.
- **Zero-Flash Clean Desktop Mode:** Dual-layer CSS suppression (session cookie `zx_desktop_clean=1` for WordPress plugin v4.8.7 `admin_head` + immediate `dom-ready` Electron injection behind a shimmer skeleton) eliminates the WordPress sidebar/topbar flash completely.
- **Zero Horizontal Overflow:** Enforced `box-sizing: border-box` on `#wpbody-content` so all 4 KPI cards and 4 Belt cards fit cleanly on 1280px–1366px Windows screens.

## Flat Root Files (Upload via GitHub "choose your files")
1. `package.json`
2. `main.js`
3. `preload.js`
4. `shell.html`
5. `offline.html`
6. `icon.ico`
7. `icon.png`
