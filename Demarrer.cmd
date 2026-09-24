@echo off
cd /d "%~dp0"
set "PATH=%~dp0node-runtime;%PATH%"
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe" "%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe" stop default-app-1 >nul 2>&1
call npm.cmd run dev
pause
