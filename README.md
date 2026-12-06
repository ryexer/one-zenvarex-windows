# One Zenvarex — Windows PC Desktop App (v1.1.0 — Flat Structure)

All 6 application files sit flat at the root (no `src/` or `build/` folders required), so uploading via GitHub's web uploader (`choose your files`) works reliably every time.

## Files Included
- `package.json` — Electron & Windows `.exe` builder config (v1.1.0)
- `main.js` — Desktop window, navigation shortcuts (`Ctrl+1` to `Ctrl+6`), print-to-PDF support, persistent login
- `preload.js` — Secure IPC bridge
- `offline.html` — Branded offline retry screen
- `icon.ico` & `icon.png` — Seamless `#06BCD3` ZENVAREX Windows icon (zero dark edges)
- `.github/workflows/build-windows.yml` — Self-healing Node 24 GitHub Actions builder

## Outputs Produced by GitHub Actions
- **`One-Zenvarex-Setup-1.1.0.exe`** (Full Windows installer with Desktop & Start Menu shortcuts)
- **`One-Zenvarex-Portable-1.1.0.exe`** (Standalone portable app — double-click to run)
