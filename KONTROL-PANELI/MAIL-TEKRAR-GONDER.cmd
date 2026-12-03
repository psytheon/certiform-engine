@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Mail tekrar gonder
echo Gonderilemeyen mailler (once sadece liste):
call npm run -s ops:resend
echo.
echo Listelenen kisilere sertifika maili tekrar gonderilecek.
choice /c EH /n /m "Devam edilsin mi? [E=Evet / H=Hayir] "
if errorlevel 2 (echo Iptal edildi. & pause & exit /b 0)
call npm run -s ops:resend -- --yes
pause
