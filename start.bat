@echo off
title StrikeZone Sunucu
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js bulunamadi. https://nodejs.org adresinden kurun. & pause & exit /b)
rem reset komutu sunucuyu 75 koduyla kapatir: yeniden baslat
set SZ_LOOP=1
:basla
node server.js
if %errorlevel%==75 goto basla
pause
