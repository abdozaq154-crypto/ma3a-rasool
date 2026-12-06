@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if not errorlevel 1 goto node_server
where python >nul 2>&1
if errorlevel 1 goto missing_runtime
goto python_server

:node_server
start "Ma3a Rasool local server" /min node "%~dp0serve-local.js"
goto open_app

:python_server
start "Ma3a Rasool local server" /min python -m http.server 4177 --bind 127.0.0.1

:open_app
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:4177/"
exit /b 0

:missing_runtime
echo Node.js and Python 3 were not found. Install either runtime to start the local app.
pause
