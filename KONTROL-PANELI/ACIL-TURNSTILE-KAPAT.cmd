@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - ACIL: Turnstile kapat
echo.
echo Bot korumasi kapanacak. Sadece herkes 'Guvenlik dogrulamasi basarisiz' hatasi aliyorsa kullan.
choice /c EH /n /m "Devam edilsin mi? [E=Evet / H=Hayir] "
if errorlevel 2 (echo Iptal edildi. & pause & exit /b 0)
call npm run -s ops:override -- no-turnstile --note "turnstile sorunu"
pause
