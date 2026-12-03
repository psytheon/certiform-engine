@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - ACIL: Sozlu kodu kapat
echo.
echo Sozlu etkinlik kodu sorulmayacak. Herkes kodu yanlis giriyorsa kullan.
choice /c EH /n /m "Devam edilsin mi? [E=Evet / H=Hayir] "
if errorlevel 2 (echo Iptal edildi. & pause & exit /b 0)
call npm run -s ops:override -- no-code --note "sozlu kod sorunu"
pause
