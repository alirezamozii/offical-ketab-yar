@echo off
setlocal
title Bookzi Video Studio v18.0 - Record and Render 120FPS Trailer
pushd "%~dp0"
echo.
echo ================================================================
echo   Bookzi Video Studio v18.0 - Record ^& Render 120 FPS Trailer
echo   Mock data source: projects\bookzi\mock-data.mjs
echo ================================================================
echo.
if exist "assets\music\trailer-music.mp3" goto :HAVE_MUSIC
if exist "assets\music\trailer-music.m4a" goto :HAVE_MUSIC
echo Downloading soundtrack...
node cli.mjs music
:HAVE_MUSIC
node cli.mjs all --fps=120 --rec-fps=60
set "EXIT_CODE=%errorlevel%"
popd
echo.
pause
exit /b %EXIT_CODE%
