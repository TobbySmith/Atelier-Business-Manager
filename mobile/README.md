# Atelier Android App (`.apk`)

This folder packages **Atelier Business Manager** (`rw.atelier.businessmanager`) and the standalone **Atelier Admin Console** (`rw.atelier.adminconsole`) as installable Android `.apk` files using Capacitor.

## Requirements (Local Build)
- Node.js 20+
- JDK 21 and Android Studio / Android SDK (or use the included GitHub Actions cloud builder `.github/workflows/build-installers.yml` with zero local setup).

## Build Commands
- **Company App APK (Windows):** `build-apk.bat`
- **Admin Console APK (Windows):** `build-apk.bat admin`
- **Company App APK (macOS/Linux):** `./build-apk.sh`
- **Admin Console APK (macOS/Linux):** `./build-apk.sh admin`

Output APK path:
`mobile/android/app/build/outputs/apk/debug/app-debug.apk`

Transfer the `.apk` to your Android phone, tap it, allow installation from this source, and open **Atelier Business Manager**.
