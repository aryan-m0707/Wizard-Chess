@echo off
cd /d "%~dp0"
node scripts\preview-ar.mjs
if errorlevel 1 pause
