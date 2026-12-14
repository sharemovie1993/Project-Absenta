@echo off
title Absenta UHF RFID Gate Agent
cd /d "%~dp0"
if not exist "node_modules" (
  echo Menginstal dependensi Electron untuk pertama kali...
  call npm install
)
start "" npx electron .
