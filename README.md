# One Zenvarex — Windows PC Desktop App (v1.0.0)

Native Windows 10/11 desktop application for managing **ZENVAREX Course Manager** (Registrations, Training Materials, Certificates, Course Settings, and the One Zenvarex compact workspace) with persistent WordPress Administrator login, branded taskbar icon, keyboard shortcuts, and print-to-PDF certificate support.

## Keyboard Shortcuts Inside the App
- `Ctrl + 1` — Registrations Dashboard
- `Ctrl + 2` — Training Materials Manager
- `Ctrl + 3` — Certificates & Digital Badges
- `Ctrl + 4` — Course Settings
- `Ctrl + 5` — One Zenvarex Compact App View
- `Ctrl + 6` — Public `/verify/` Portal
- `Ctrl + P` — Print / Save Certificate PDF
- `F5` / `Ctrl + R` — Reload

---

## Option A: Build the Windows `.exe` Automatically on GitHub (Zero Software Needed — ~2 Minutes)
1. Create a new **Private** repository on GitHub (e.g., `one-zenvarex-windows`).
2. Unzip `one-zenvarex-windows-v1.0.0.zip` and upload all files inside `one-zenvarex-windows` (including `.github/workflows/build-windows.yml`) to the `main` branch.
3. Open the **Actions** tab → click **Build One Zenvarex Windows PC App** → wait ~2 minutes for the green checkmark.
4. Download **`One-Zenvarex-Windows-EXE`** from **Artifacts**. Inside you will get both:
   - **`One-Zenvarex-Setup-1.0.0.exe`** (Full Windows installer with Desktop & Start Menu shortcuts)
   - **`One-Zenvarex-Portable-1.0.0.exe`** (Standalone portable app — double-click to run anywhere)

---

## Option B: Build Locally on Your Windows PC (Requires Node.js 18+)
Open PowerShell inside the unzipped `one-zenvarex-windows` folder and run:
```powershell
npm install
npm run build:win
```
Your compiled `.exe` files will appear in the `dist\` folder.

---

## Instant Zero-Build Alternative (Microsoft Edge / Google Chrome)
Install **ZENVAREX Course Manager v4.8.4** on WordPress, open `https://zenvarex.com/?zx_cm_app=1` in Microsoft Edge or Chrome on Windows, and click the **Install One Zenvarex** icon in the address bar to pin it directly to your Windows Taskbar and Start Menu immediately.
