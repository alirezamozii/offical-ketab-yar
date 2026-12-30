@echo off
setlocal
title Bookzi Video Studio v22.0 - Zero-Lag GPU + 3x Time-Dilation 120FPS
pushd "%~dp0"
echo.
echo ================================================================
echo   Bookzi Video Studio v22.0 - Zero-Lag 2.5K 120FPS Master
echo   Mock data source: projects\bookzi\mock-data.mjs
echo ================================================================
echo.
if exist "assets\music\trailer-music.mp3" goto :HAVE_MUSIC
if exist "assets\music\trailer-music.m4a" goto :HAVE_MUSIC
echo Downloading soundtrack...
node cli.mjs music
:HAVE_MUSIC
node cli.mjs all --fps=120 --rec-fps=120 --slow-mo=3 --lb-fps=120 --dpr=1.333333 --out-dpr=1.333333 --codec=mp4-master
set "EXIT_CODE=%errorlevel%"
popd
echo.
pause
exit /b %EXIT_CODE%
