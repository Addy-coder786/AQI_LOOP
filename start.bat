@echo off
title SiltLoop digital twin
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
rem Start the server in its own window, wait for it, then open the browser.
start "SiltLoop server - keep this window open" cmd /k node server.js
timeout /t 2 /nobreak >nul
start "" http://localhost:5173
echo.
echo SiltLoop is running at http://localhost:5173
echo Keep the "SiltLoop server" window open while you use it. Close it to stop.
timeout /t 5 >nul
