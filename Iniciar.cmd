@echo off
setlocal
cd /d "%~dp0"
set "PINSTUDIO_DATA=%CD%\data"
set "PATH=%CD%\espelho\ffmpeg-9.1-essentials_build\bin;%PATH%"
py -3.14 -I -X utf8 backend\studio.py
if errorlevel 1 pause
