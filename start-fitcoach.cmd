@echo off
setlocal
cd /d "%~dp0"
set "PYTHON=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
set "PYTHONDONTWRITEBYTECODE=1"
if "%~1"=="" goto review
if /i "%~1"=="review" goto review
if /i "%~1"=="legacy" goto legacy
if /i "%~1"=="full" goto legacy
if /i "%~1"=="rtm" goto legacy
if /i "%~1"=="test" goto legacy
echo Usage: start-fitcoach.cmd [review ^| legacy ^| full ^| rtm ^| test]
exit /b 2

:legacy
title FitCoach - Legacy analysis 8100
set "PYTHONPATH=%CD%\.spike\fitcoach-lib;%CD%\.spike\ort;%CD%\.spike\rtm-lib"
if /i "%~1"=="test" goto testvideos
set "FITCOACH_MODEL=%CD%\.spike\models\pose_landmarker_lite.task"
if not exist "%FITCOACH_MODEL%" set "FITCOACH_MODEL=%CD%\analysis\pose_landmarker_lite.task"
if /i "%~1"=="legacy" if exist "%CD%\.spike\ort\onnxruntime" if exist "%CD%\.spike\rtm-lib\rtmlib" if exist "%CD%\.spike\models\yolox-tiny.onnx" if exist "%CD%\.spike\models\rtmpose-m.onnx" set "FITCOACH_MODEL=%CD%\.spike\models\rtmpose-m.onnx"
if /i "%~1"=="full" set "FITCOACH_MODEL=%CD%\.spike\models\full-v1.task"
if /i "%~1"=="rtm" set "FITCOACH_MODEL=%CD%\.spike\models\rtmpose-m.onnx"
if not exist "%FITCOACH_MODEL%" (
  echo Cannot find "%FITCOACH_MODEL%"
  pause
  exit /b 1
)
curl.exe --noproxy "*" --max-time 3 -fs http://127.0.0.1:8100/healthz | findstr /C:"engine" >nul
if not errorlevel 1 (
  echo FitCoach is already running on port 8100. Stop it first to switch models.
  timeout /t 3 >nul
  exit /b 0
)
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do if not defined LANIP set "LANIP=%%a"
set "LANIP=%LANIP: =%"
echo Starting FitCoach at http://127.0.0.1:8100
if defined LANIP echo Real devices (phone / 真机调试) use http://%LANIP%:8100 - allow it in the Windows firewall prompt.
echo Keep this window open. Press Ctrl+C to stop.
rem Phones cannot reach 127.0.0.1, so listen on the LAN. Use 127.0.0.1 here for local-only.
"%PYTHON%" -m uvicorn service.main:app --host 0.0.0.0 --port 8100
if errorlevel 1 pause
exit /b %errorlevel%

:testvideos
"%PYTHON%" -B -m tools.test_classify
exit /b %errorlevel%

:review
title FitCoach - Review 8101
echo Checking FitCoach Review on http://127.0.0.1:8101/healthz ...
set "PYTHONUNBUFFERED=1"
set "PYTHONPATH=%CD%\.spike\review-lib;%CD%\.spike\fitcoach-lib"
if exist "%PYTHON%" (
  "%PYTHON%" tools\start_review.py
) else (
  where py.exe >nul 2>&1
  if errorlevel 1 (
    python tools\start_review.py
  ) else (
    py -3 tools\start_review.py
  )
)
if errorlevel 1 (
  echo Review startup failed. Check the messages above and docs\miniapp-review.md.
  pause
  exit /b 1
)
exit /b 0
