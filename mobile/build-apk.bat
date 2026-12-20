@echo off
setlocal
cd /d "%~dp0"

set MODE=%1
if "%MODE%"=="" set MODE=company

echo Preparing Android assets from public\atelier-icon-512.png...
if not exist "assets" mkdir "assets"
copy /Y "..\public\atelier-icon-512.png" "assets\icon-only.png" >nul
copy /Y "..\public\atelier-icon-512.png" "assets\icon-foreground.png" >nul
copy /Y "..\public\atelier-icon-512.png" "assets\splash.png" >nul

if /I "%MODE%"=="admin" (
  echo Switching to standalone Atelier Admin Console config...
  copy /Y "capacitor.admin.config.json" "capacitor.config.json" >nul
)

echo Installing Capacitor Android dependencies...
call npm install --legacy-peer-deps
if errorlevel 1 exit /b 1

if not exist "android" (
  echo Generating native Android project...
  call npx cap add android
  if errorlevel 1 exit /b 1
)

echo Generating launcher icons & splash screen...
call npx capacitor-assets generate --android --iconBackgroundColor "#090909" --splashBackgroundColor "#090909"

echo Syncing Android project...
call npx cap sync android
if errorlevel 1 exit /b 1

echo Building APK via Gradle...
cd android
call gradlew.bat assembleDebug
if errorlevel 1 exit /b 1

echo.
echo Done! APK generated at:
echo   %~dp0android\app\build\outputs\apk\debug\app-debug.apk
pause
