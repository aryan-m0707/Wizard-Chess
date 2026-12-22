@echo off
setlocal
title Wizard's Chess 3D - Launcher
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js 22 LTS from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

if not exist "node_modules\vosk-browser\dist\vosk.js" (
  echo Installing dependencies for Wizard's Chess 3D...
  call npm ci
  if errorlevel 1 (
    call npm install
    if errorlevel 1 (
      echo [ERROR] Dependency installation failed.
      pause
      exit /b 1
    )
  )
)

echo Preparing local multiplayer configuration...
call node scripts/dev-rooms.mjs
if errorlevel 1 (
  echo [ERROR] Failed to prepare local room server configuration.
  pause
  exit /b 1
)

if not exist "dist" mkdir "dist"

powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1',8787); $c.Close(); exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo Starting local multiplayer Room Server on http://127.0.0.1:8787 ...
  start "Wizard's Chess 3D - Room Server" cmd /k "cd /d ""%~dp0"" && npm run rooms"
  echo Waiting for Room Server to become ready...
  powershell -NoProfile -Command "$deadline=(Get-Date).AddSeconds(25); while((Get-Date) -lt $deadline){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8787/robots.txt' -TimeoutSec 2; if($r.StatusCode -eq 200){ exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"
  if errorlevel 1 (
    echo [WARN] Room Server did not respond within 25s. Offline modes still work; check the Room Server window.
  )
) else (
  echo Room Server already listening on http://127.0.0.1:8787.
)

powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1',5173); $c.Close(); exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  echo [ERROR] Port 5173 is already in use. Close the previous Wizard's Chess / Vite window so you do not load an outdated session.
  pause
  exit /b 1
)

echo Starting Wizard's Chess 3D from current source (http://127.0.0.1:5173/)...
echo Keep the Room Server window open for Play with Friends. Close both windows when done.
echo Voice moves use the browser microphone in local or AI matches. No separate speech server is needed.
set "BROWSER_FLAG=--open"
if /i "%~1"=="--no-open" set "BROWSER_FLAG="
call npm run dev -- --host 127.0.0.1 --port 5173 --strictPort --force %BROWSER_FLAG%
pause
