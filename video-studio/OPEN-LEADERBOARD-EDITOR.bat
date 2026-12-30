@echo off
setlocal
title Bookzi Leaderboard Editor Launcher

cd /d "%~dp0"
if not exist "bookzi-leaderboard-editor\server.mjs" goto :ERR_MISSING

pushd "bookzi-leaderboard-editor"
node server.mjs
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_RUN
exit /b 0

:ERR_MISSING
echo [ERROR] bookzi-leaderboard-editor\server.mjs not found!
pause
exit /b 1

:ERR_RUN
echo [ERROR] Leaderboard editor exited with code %EXIT_CODE%.
pause
exit /b 1
