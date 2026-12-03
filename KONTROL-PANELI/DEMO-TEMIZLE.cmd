@echo off
chcp 65001 >nul
cd /d "%~dp0.."
set CERTIFORM_DEMO=1
title certiform - Demo kayitlarini sil
call npm run -s ops:demo-clean
echo.
choice /c EH /n /m "Demo kayitlari silinsin mi? [E=Evet / H=Hayir] "
if errorlevel 2 (echo Iptal edildi. & pause & exit /b 0)
call npm run -s ops:demo-clean -- --yes
pause
