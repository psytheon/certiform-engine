@echo off
chcp 65001 >nul
cd /d "%~dp0.."
set CERTIFORM_DEMO=1
title certiform - Demo linki (telefon icin)
call npm run -s ops:link -- --event demo
echo.
echo Linki WhatsAppta KENDINE gonder, telefonda ac. Arkadaslarin senin ekranindaki QRyi okutsun.
pause
