@echo off
chcp 65001 >nul
cd /d "%~dp0.."
set CERTIFORM_DEMO=1
title certiform - DEMO QR
echo DEMO etkinligi aciliyor (gercek etkinlige karismaz). Arkadaslarin QRyi okutup denesin.
call npm run -s ops:present -- --event demo
pause
