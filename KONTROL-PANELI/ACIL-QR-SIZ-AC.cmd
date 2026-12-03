@echo off
chcp 65001 >nul
cd /d "%~dp0.."
title certiform - ACIL: QR'siz ac
echo.
echo QR sarti kaldirilacak: linki bilen HERKES formu doldurabilir. Sadece projeksiyon/QR calismiyorsa kullan!
choice /c EH /n /m "Devam edilsin mi? [E=Evet / H=Hayir] "
if errorlevel 2 (echo Iptal edildi. & pause & exit /b 0)
call npm run -s ops:override -- no-qr --note "QR calismadi"
echo.
echo Katilimcilarla paylasilacak form linki (WhatsApp grubu vb.):
call npm run -s ops:link -- --form
echo Is bitince 6-NORMALE-DON.cmd ile QR'yi geri ac.
pause
