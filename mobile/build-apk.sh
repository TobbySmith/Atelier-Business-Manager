#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "Building standalone Atelier web bundle (dist/)..."
(
  cd ..
  npm install --legacy-peer-deps --no-audit --no-fund
  npm run build
)

echo "Embedding compiled web assets into mobile/www/..."
rm -rf www
mkdir -p www
cp -rf ../dist/. www/

mkdir -p assets
cp -f ../public/atelier-icon-512.png assets/icon-only.png
cp -f ../public/atelier-icon-512.png assets/icon-foreground.png
cp -f ../public/atelier-icon-512.png assets/splash.png
node -e "
  const fs = require('fs'), zlib = require('zlib');
  const w = 1024, h = 1024, row = Buffer.alloc(1 + w * 4);
  for (let x = 0; x < w; x++) { const o = 1 + x * 4; row[o]=9; row[o+1]=9; row[o+2]=9; row[o+3]=255; }
  const crc32 = b => { let c = ~0; for (const v of b) { c ^= v; for (let j = 0; j < 8; j++) c = (c>>>1) ^ (c&1 ? 0xedb88320 : 0); } return (~c)>>>0; };
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const tb = Buffer.from(t); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc32(Buffer.concat([tb, d]))); return Buffer.concat([l, tb, d, cr]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8]=8; ih[9]=6;
  fs.writeFileSync('assets/icon-background.png', Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), ch('IEND', Buffer.alloc(0))]));
"

npm install --legacy-peer-deps --no-audit --no-fund
if [ ! -d "android" ]; then
  npx cap add android
fi

npx capacitor-assets generate --android --iconBackgroundColor "#090909" --splashBackgroundColor "#090909" || true
if [ ! -f "android/app/src/main/res/mipmap-mdpi/ic_launcher_background.png" ]; then
  node -e "
    const fs = require('fs');
    for (const f of ['android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml']) {
      if (fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('@mipmap/ic_launcher_background', '@color/ic_launcher_background'));
    }
  "
fi
npx cap sync android

cd android
chmod +x ./gradlew
./gradlew assembleDebug

echo "Standalone APK ready at: $(pwd)/app/build/outputs/apk/debug/app-debug.apk"
