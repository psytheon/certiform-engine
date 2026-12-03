@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Acil Ayar Durumu
call npm run -s ops:override
call npm run -s ops:status
pause
