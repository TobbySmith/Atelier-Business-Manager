@echo off
setlocal
cd /d "%~dp0\.."

echo Building standalone Atelier web bundle (dist/)...
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 exit /b 1
call npm run build
if errorlevel 1 exit /b 1

cd /d "%~dp0"
echo Embedding compiled web assets into mobile\www\...
if exist "www" rmdir /S /Q "www"
mkdir "www"
xcopy /E /I /Y "..\dist" "www\" >nul

echo Preparing Android assets from public\atelier-icon-512.png...
if not exist "assets" mkdir "assets"
copy /Y "..\public\atelier-icon-512.png" "assets\icon-only.png" >nul
copy /Y "..\public\atelier-icon-512.png" "assets\icon-foreground.png" >nul
copy /Y "..\public\atelier-icon-512.png" "assets\splash.png" >nul
node -e "const fs=require('fs'),z=require('zlib'),w=1024,h=1024,r=Buffer.alloc(1+w*4);for(let x=0;x<w;x++){const o=1+x*4;r[o]=9;r[o+1]=9;r[o+2]=9;r[o+3]=255}const c32=b=>{let c=~0;for(const v of b){c^=v;for(let j=0;j<8;j++)c=(c>>>1)^(c&1?0xedb88320:0)}return(~c)>>>0};const ch=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const tb=Buffer.from(t),cr=Buffer.alloc(4);cr.writeUInt32BE(c32(Buffer.concat([tb,d])));return Buffer.concat([l,tb,d,cr])};const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6;fs.writeFileSync('assets/icon-background.png',Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ih),ch('IDAT',z.deflateSync(Buffer.concat(Array(h).fill(r)))),ch('IEND',Buffer.alloc(0))]))"

echo Installing Capacitor Android dependencies...
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 exit /b 1

if not exist "android" (
  echo Generating native Android project...
  call npx cap add android
  if errorlevel 1 exit /b 1
)

echo Generating launcher icons & splash screen...
call npx capacitor-assets generate --android --iconBackgroundColor "#090909" --splashBackgroundColor "#090909"
if not exist "android\app\src\main\res\mipmap-mdpi\ic_launcher_background.png" (
  node -e "const fs=require('fs');for(const f of ['android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml','android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml'])if(fs.existsSync(f))fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('@mipmap/ic_launcher_background','@color/ic_launcher_background'))"
)

echo Syncing Android project...
call npx cap sync android
if errorlevel 1 exit /b 1

echo Building standalone APK via Gradle...
cd android
call gradlew.bat assembleDebug
if errorlevel 1 exit /b 1

echo.
echo Done! Standalone APK generated at:
echo   %~dp0android\app\build\outputs\apk\debug\app-debug.apk
pause
