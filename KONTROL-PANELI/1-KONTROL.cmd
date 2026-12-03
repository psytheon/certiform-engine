@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - Sistem Kontrolu
call npm run -s ops:check
pause
