@echo off
setlocal
cd /d "%~dp0"
title FitCoach - Local analysis service
set "PYTHON=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
set "PYTHONDONTWRITEBYTECODE=1"
set "PYTHONPATH=%CD%\.spike\fitcoach-lib;%CD%\.spike\ort;%CD%\.spike\rtm-lib"
if /i "%~1"=="test" goto testvideos
set "FITCOACH_MODEL=%CD%\.spike\models\pose_landmarker_lite.task"
if not exist "%FITCOACH_MODEL%" set "FITCOACH_MODEL=%CD%\analysis\pose_landmarker_lite.task"
if "%~1"=="" if exist "%CD%\.spike\ort\onnxruntime" if exist "%CD%\.spike\rtm-lib\rtmlib" if exist "%CD%\.spike\models\yolox-tiny.onnx" if exist "%CD%\.spike\models\rtmpose-m.onnx" set "FITCOACH_MODEL=%CD%\.spike\models\rtmpose-m.onnx"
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
echo Starting FitCoach at http://127.0.0.1:8100
echo Keep this window open. Press Ctrl+C to stop.
"%PYTHON%" -m uvicorn service.main:app --host 127.0.0.1 --port 8100
if errorlevel 1 pause
exit /b %errorlevel%

:testvideos
"%PYTHON%" -B -m tools.test_classify
exit /b %errorlevel%
