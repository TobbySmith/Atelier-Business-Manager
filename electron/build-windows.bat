@echo off
setlocal
cd /d "%~dp0"

echo Copying Atelier app icon...
copy /Y "..\public\atelier-icon-512.png" "icon.png" >nul

echo Installing Electron Builder dependencies...
call npm install
if errorlevel 1 exit /b 1

echo Building Atelier Business Manager Windows installer (.exe) and Portable (.exe)...
call npm run dist:win
if errorlevel 1 exit /b 1

echo Building standalone Atelier Admin Console Windows installer (.exe)...
call npm run dist:win:admin
if errorlevel 1 exit /b 1

echo.
echo Done! Installers created in:
echo   - %~dp0dist-win\
echo   - %~dp0dist-win-admin\
pause
