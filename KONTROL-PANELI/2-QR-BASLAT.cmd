@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - QR Baslat
echo Projeksiyon ekrani tarayicida aciliyor... Tam ekran icin F11'e bas.
call npm run -s ops:present
pause
