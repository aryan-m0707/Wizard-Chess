@echo off
title Wizard's Chess 3D - Launcher
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js LTS from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies for Wizard's Chess 3D...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo Starting Wizard's Chess 3D...
start "" "http://localhost:5173"
call npm run dev -- --port 5173 --strictPort
pause
