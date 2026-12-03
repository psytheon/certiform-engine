@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Sureyi Uzat
call npm run -s ops:override
echo.
set "MIN="
set /p MIN=Form kac dakika uzatilsin? (ornek: 30) : 
if "%MIN%"=="" (echo Bir sayi girmedin, iptal. & pause & exit /b 0)
call npm run -s ops:override -- extend --minutes %MIN%
pause
