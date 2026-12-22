@echo off
setlocal
cd /d "%~dp0\.."

echo Building Atelier web bundle (dist/)...
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 exit /b 1
call npm run build
if errorlevel 1 exit /b 1

echo Bundling standalone local backend (electron\server-bundle.mjs)...
call npx --no-install esbuild server.ts --bundle --platform=node --target=node22 --format=esm --outfile=electron/server-bundle.mjs --external:vite --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
if errorlevel 1 exit /b 1

echo Copying compiled web assets into electron\dist...
if exist "electron\dist" rmdir /S /Q "electron\dist"
xcopy /E /I /Y "dist" "electron\dist\" >nul
copy /Y "public\atelier-icon-512.png" "electron\icon.png" >nul
copy /Y "public\atelier-admin-icon-512.png" "electron\admin-icon.png" >nul
copy /Y "public\atelier-admin-favicon.ico" "electron\admin-icon.ico" >nul
call node scripts\build-ota-bundle.mjs --build-meta-only
if errorlevel 1 exit /b 1

cd /d "%~dp0"
echo Installing Electron Builder dependencies...
call npm install --no-audit --no-fund
if errorlevel 1 exit /b 1

echo Building standalone Company Windows installer (.exe) and Portable (.exe)...
call npm run dist:win
if errorlevel 1 exit /b 1

echo Building standalone Admin Console Windows installer (.exe)...
call npm run dist:win:admin
if errorlevel 1 exit /b 1

echo.
echo Done! Standalone installers created in:
echo   - %~dp0dist-win\
echo   - %~dp0dist-win-admin\
pause
