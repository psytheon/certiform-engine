@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Normale Don
echo.
echo Tum acil ayarlar ve sure uzatmalari silinecek; form normal saatlerine (12:45-15:45) doner.
choice /c EH /n /m "Devam edilsin mi? [E=Evet / H=Hayir] "
if errorlevel 2 (echo Iptal edildi. & pause & exit /b 0)
call npm run -s ops:override -- reset
pause
