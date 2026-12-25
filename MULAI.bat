@echo off
title Absa AI
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Unduh versi LTS dari https://nodejs.org lalu buka file ini lagi.
  pause
  exit /b 1
)
if not exist node_modules\marked (
  echo Memasang komponen, hanya sekali di awal. Mohon tunggu beberapa menit...
  call npm ci --no-fund --no-audit
  if errorlevel 1 (
    echo Pemasangan gagal. Periksa internet lalu buka file ini lagi.
    pause
    exit /b 1
  )
)
node server.js --buka
pause
