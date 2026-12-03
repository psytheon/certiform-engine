@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Canli Sayac
echo Cikmak icin Ctrl+C
call npm run -s ops:status -- --watch
pause
