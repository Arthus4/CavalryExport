@echo off
cd /d "%~dp0"
set "DOCKER=docker"
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe" set "DOCKER=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe"
"%DOCKER%" compose up -d --build
if errorlevel 1 (
  pause
  exit /b 1
)
start "" http://localhost:5173/
