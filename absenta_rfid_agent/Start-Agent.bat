@echo off
title Absenta UHF RFID Gate Agent
cd /d "%~dp0"
if not exist "node_modules\sql.js" (
  echo Menginstal / memperbarui dependensi Electron & SQLite...
  call npm install
)
start "" npx electron .
