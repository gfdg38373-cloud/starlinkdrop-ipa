@echo off
title Starlink Drop - PC Sender
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found on your PATH. Please install Node.js first.
  pause
  exit /b 1
)
echo Starting Starlink Drop...
start "" "http://localhost:4242"
node server.mjs
pause
