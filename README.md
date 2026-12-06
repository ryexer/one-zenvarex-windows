# One Zenvarex — Windows PC Desktop App (v1.5.0)

Clean, low-noise Electron desktop shell engineered to minimize antivirus behavioral false positives:
- **No self-extracting Portable `.exe`:** Builds a standard user-level NSIS installer (`One-Zenvarex-Setup-1.5.0.exe`, `asInvoker`) and an unpacked `.zip` archive so nothing self-extracts into `%TEMP%`.
- **No hidden background browser tabs:** Tabs load strictly when clicked and stay cached in memory afterward for instant return switching.
- **No programmatic cookie writes or remote `executeJavaScript` calls:** Clean Desktop Mode works cleanly via standard User-Agent detection (paired with WordPress plugin v4.8.8) and native CSS insertion.
