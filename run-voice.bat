@echo off
setlocal
cd /d "%~dp0"
set "BROWSER="
for %%P in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe") do if exist "%%~P" set "BROWSER=%%~P"
if not defined BROWSER (
  echo Chrome was not found. Use run.bat and a browser with speech recognition.
  pause
  exit /b 1
)
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/' -TimeoutSec 2; if ($r.Content.Contains('voice-panel')) {exit 0} } catch {}; exit 1"
if not errorlevel 1 (
  start "" "%BROWSER%" "http://127.0.0.1:5173/"
  exit /b 0
)
call run.bat
