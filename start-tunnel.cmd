@echo off
setlocal
cd /d "%~dp0"
title FitCoach - Public tunnel
set "LT=%CD%\.spike\npm-cache\_npx\75ac80b86e83d4a2\node_modules\localtunnel\bin\lt.js"
if not exist "%LT%" (
  echo localtunnel client missing:
  echo   %LT%
  echo Reinstall it with: npx -y localtunnel --port 8100
  pause
  exit /b 1
)
echo Tunnel: https://fitcoach-zdq-2026.loca.lt  (^> http://127.0.0.1:8100^)
echo Keep this window open while testing on a phone. It reconnects by itself.
echo.
echo If localtunnel prints a DIFFERENT url, the name was taken:
echo copy that url into the app at 训练记录 - 接口设置, it overrides the default.
:loop
node "%LT%" --port 8100 --subdomain fitcoach-zdq-2026
echo tunnel dropped, reconnecting in 5s...
timeout /t 5 >nul
goto loop
