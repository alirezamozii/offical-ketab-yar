@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo.
echo ================================================================
echo   Bookzi Video Studio - Standalone Mock Data Injector
echo   Reads strictly from: video-studio\projects\bookzi\mock-data.mjs
echo ================================================================
echo.
echo Make sure Bookzi is running on http://localhost:3000 first!
echo (Or pass a custom URL: apply-mock-data.bat http://localhost:3000)
echo.
set "TARGET_URL=%~1"
if "%TARGET_URL%"=="" set "TARGET_URL=http://localhost:3000"
node video-studio\scripts\apply-mock-data.mjs --launch --url=%TARGET_URL%
echo.
pause
