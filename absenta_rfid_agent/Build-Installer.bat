@echo off
title Build Installer Windows - Absenta UHF RFID Agent
cd /d "%~dp0"
if not exist "node_modules" (
  call npm install
)
call npm run build:win
echo.
echo Installer selesai dibuat di folder dist\
pause
