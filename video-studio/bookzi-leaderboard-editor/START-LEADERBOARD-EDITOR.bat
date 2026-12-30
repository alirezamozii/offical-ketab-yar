@echo off
setlocal
title Bookzi Leaderboard Editor v1.0

cd /d "%~dp0"

echo ====================================================================
echo    BOOKZI LEADERBOARD EDITOR v1.0  (Visual UI + Profile Photos)
echo ====================================================================
echo.

where node >nul 2>&1
if errorlevel 1 goto :ERR_NODE

for /f "tokens=*" %%v in ('node -v') do set "NODE_VER=%%v"
echo [OK] Node.js: %NODE_VER%
echo [OK] Starting local visual editor UI... (Browser opens automatically!)
echo.

node server.mjs
set "EXIT_CODE=%errorlevel%"
if not "%EXIT_CODE%"=="0" goto :ERR_RUN
pause
exit /b 0

:ERR_NODE
echo [ERROR] Node.js was not found in PATH! Please install Node.js 18+.
pause
exit /b 1

:ERR_RUN
echo.
echo [ERROR] Editor stopped with exit code %EXIT_CODE%.
pause
exit /b 1
