@echo off
title StrikeZone Sunucu
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js bulunamadi. https://nodejs.org adresinden kurun. & pause & exit /b)
node server.js
pause
