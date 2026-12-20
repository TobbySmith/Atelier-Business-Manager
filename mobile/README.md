# Atelier Android App (`.apk`)

This folder packages **Atelier Business Manager** (`rw.atelier.businessmanager`) as an installable Android `.apk` using Capacitor. The **Admin Console** is packaged separately as a Windows `.exe` installer under `electron/`.

## Requirements (Local Build)
- Node.js 20+
- JDK 21 and Android Studio / Android SDK (or use `.github/workflows/build-installers.yml` in GitHub Actions with zero local setup).

## Build Commands
- **Windows:** `build-apk.bat`
- **macOS/Linux:** `./build-apk.sh`

Output APK path:
`mobile/android/app/build/outputs/apk/debug/app-debug.apk`
