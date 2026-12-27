@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo.
echo ================================================================
echo   Bookzi Video Studio - Clear Isolated Mock Data Profile
echo ================================================================
echo.
node video-studio\scripts\apply-mock-data.mjs --clear
echo.
pause
