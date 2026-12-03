@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Formu Kapat
echo.
echo Form HEMEN kapanacak. Yeni kimse sertifika alamayacak. Geri acmak icin 6-NORMALE-DON veya 4-SUREYI-UZAT.
choice /c EH /n /m "Devam edilsin mi? [E=Evet / H=Hayir] "
if errorlevel 2 (echo Iptal edildi. & pause & exit /b 0)
call npm run -s ops:override -- closed
pause
