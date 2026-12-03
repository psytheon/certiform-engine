@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Excel listesi
call npm run -s ops:export
start "" "%cd%\out"
pause
