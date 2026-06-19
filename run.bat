@echo off
setlocal

cd /d "%~dp0"
title Lakshays Estate

where node >nul 2>&1
if errorlevel 1 (
    echo.
    echo Node.js is not installed or is not available in PATH.
    echo Install Node.js 20 or newer, then run this file again.
    echo.
    pause
    exit /b 1
)

rem If this app is already running on port 3000, open it instead of
rem trying to start a second server.
powershell -NoProfile -Command "try { $health = Invoke-RestMethod -Uri 'http://localhost:3000/api/health' -TimeoutSec 2; if ($health.service -eq 'Lakshays Estate API') { exit 0 } } catch {}; exit 1" >nul 2>&1
if not errorlevel 1 (
    echo.
    echo Lakshays Estate is already running.
    echo Opening http://localhost:3000
    start "" "http://localhost:3000"
    exit /b 0
)

rem Use port 3000 when available, or find the next free port.
set "PORT="
for /f %%P in ('powershell -NoProfile -Command "$used = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port; 3000..3010 | Where-Object { $used -notcontains $_ } | Select-Object -First 1"') do set "PORT=%%P"

if not defined PORT (
    echo.
    echo No free port was found between 3000 and 3010.
    echo Close one of the programs using those ports and try again.
    echo.
    pause
    exit /b 1
)

echo.
echo Starting Lakshays Estate...
echo Opening http://localhost:%PORT%
echo Press Ctrl+C to stop the server.
echo.

rem Give the server a moment to start, then open it in the default browser.
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 1; Start-Process 'http://localhost:%PORT%'"

node server.js

if errorlevel 1 (
    echo.
    echo The server stopped because of an error.
    pause
)

endlocal
