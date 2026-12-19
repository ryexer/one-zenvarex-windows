# One Zenvarex Desktop (v1.8.3)

Native cross-platform desktop client (**Windows, macOS & Linux**) for **One Zenvarex LMS**, built on a reliable native `BrowserWindow` with full window dragging, complete `Workspace | Edit | View | Help` menus, Home-first startup, and in-app WordPress.com SSO.

## What's New in v1.8.3
- **Auto-Load to Home Page:** Opens directly into **One Zenvarex Home** (`https://zenvarex.com/?zx_cm_app=1#home`) maximized on launch, with a **Default Startup View** & **Window Launch Mode** selector inside **Workspace → Workspace Settings… (`Ctrl+,`)**.
- **Native In-App WordPress.com & Federated SSO:** Allowlists `wordpress.com`, `wp.com`, `jetpack.com`, `gravatar.com`, Google, Apple, Microsoft, and GitHub sign-in flows inside the shared `persist:one-zenvarex` session (with clean OAuth popups and standard Chrome User-Agent on `accounts.google.com`) so SSO finishes directly inside the desktop app instead of opening an external browser.
- **Full Native Window & Menu Bar:** Keeps the standard draggable OS title bar and visible **`Workspace | Edit | View | Help`** menu bar (with quick jumps to **Home**, **Registrations**, **Attendance**, **Materials**, **Assessments**, **Live Chat**, **Coaching**, **Certificates**, **Courses**, **Analytics**, **Master Schedule**, and **WP Admin Home**).
- **Clean Window Titles & `F11` Fullscreen:** Automatically strips `‹ ZENVAREX — WordPress` from the window title bar (`One Zenvarex — Home`, `One Zenvarex — Analytics`, etc.) and supports `F11` / `Esc` fullscreen toggling.
- **Pre-Flight CI Check & Quota-Free Releases:** Verifies `src/`, `assets/`, and `build/` paths before compiling and publishes Windows `.exe` installers straight to **Releases → Latest**.

## Keyboard Shortcuts
- **`Ctrl+Shift+H`** — Jump to Home (Action Inbox)
- **`Ctrl+Shift+M`** — Jump to Facilitator Master Schedule
- **`Alt+Left` / `Alt+Right`** — Back / Forward
- **`Ctrl+,`** — Workspace Settings (Site URL, Startup View, Launch Mode)
- **`F11`** — Toggle Fullscreen (`Esc` exits)
- **`Ctrl+R` / `Ctrl+Shift+R`** — Reload / Hard Reload
- **`Ctrl+=` / `Ctrl+-` / `Ctrl+0`** — Zoom In / Out / Reset
