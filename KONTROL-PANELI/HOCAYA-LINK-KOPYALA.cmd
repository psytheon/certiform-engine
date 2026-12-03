@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Hoca icin projeksiyon linki
call npm run -s ops:link
pause
