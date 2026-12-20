#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

MODE="${1:-company}"

mkdir -p assets
cp ../public/atelier-icon-512.png assets/icon-only.png
cp ../public/atelier-icon-512.png assets/icon-foreground.png
cp ../public/atelier-icon-512.png assets/splash.png

if [ "$MODE" = "admin" ]; then
  cp capacitor.admin.config.json capacitor.config.json
fi

npm install --legacy-peer-deps
if [ ! -d "android" ]; then
  npx cap add android
fi

npx capacitor-assets generate --android --iconBackgroundColor "#090909" --splashBackgroundColor "#090909" || true
npx cap sync android

cd android
chmod +x ./gradlew
./gradlew assembleDebug

echo "APK ready at: $(pwd)/app/build/outputs/apk/debug/app-debug.apk"
