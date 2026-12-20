# Atelier Desktop App (Windows `.exe`)

This folder packages **Atelier Business Manager** and the standalone **Atelier Admin Console** as native Windows installers (`.exe`) and a portable `.exe`.

## Requirements
- Windows 10/11 (x64) with Node.js 20+ installed (or use the included GitHub Actions cloud builder `.github/workflows/build-installers.yml` with zero local setup).

## One-Click Build on Windows
Double-click `build-windows.bat` (or run it in Command Prompt). It will output:
- `dist-win/Atelier-Business-Manager-Setup-1.0.0.exe` — full Windows installer with Desktop & Start Menu shortcuts.
- `dist-win/Atelier-Business-Manager-Portable-1.0.0.exe` — run anywhere without installing.
- `dist-win-admin/Atelier-Admin-Console-Setup-1.0.0.exe` — standalone Admin Console installer.

## Features
- Native window framing, icons, print support, and persistent isolated sessions (`Company` vs `Admin`).
- Menu shortcut **Atelier → Open Standalone Admin Console** (`Ctrl+Shift+A`).
- Connects securely to your live backend HTTPS URL (`ATELIER_SERVER_URL` or **Atelier → Configure Server URL**).
- Clean offline reconnect screen if launched without internet.
