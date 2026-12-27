@echo off
setlocal
title Bookzi All-In-One Cinema Trailer Studio v18 - 120FPS Master

echo ====================================================================
echo   BOOKZI ALL-IN-ONE v18.0: 120FPS LYRIC-SYNCED CINEMA MASTER
echo ====================================================================
echo.

:: 1) SYSTEM PREREQUISITES
where node >nul 2>&1
if errorlevel 1 goto :ERR_NODE
for /f "tokens=*" %%v in ('node -v') do set "NODE_VER=%%v"
echo [OK] Node.js: %NODE_VER%

where npm >nul 2>&1
if errorlevel 1 goto :ERR_NPM
echo [OK] npm detected.

where ffmpeg >nul 2>&1
if errorlevel 1 goto :ERR_FFMPEG
echo [OK] FFmpeg detected.

set "PY_CMD="
where python >nul 2>&1
if not errorlevel 1 set "PY_CMD=python"
if "%PY_CMD%"=="" where python3 >nul 2>&1
if "%PY_CMD%"=="" if not errorlevel 1 set "PY_CMD=python3"
if "%PY_CMD%"=="" where py >nul 2>&1
if "%PY_CMD%"=="" if not errorlevel 1 set "PY_CMD=py"
if "%PY_CMD%"=="" goto :ERR_PYTHON
echo [OK] Python detected: %PY_CMD%

set "CHROME_OK=0"
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" set "CHROME_OK=1"
if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" set "CHROME_OK=1"
if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" set "CHROME_OK=1"
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" set "CHROME_OK=1"
if defined CHROME_PATH if exist "%CHROME_PATH%" set "CHROME_OK=1"
if "%CHROME_OK%"=="1" echo [OK] Chrome/Edge detected.
if "%CHROME_OK%"=="0" echo [WARN] Chrome/Edge not in default folder. Will still try launching.
echo.

:: 2) LOCATE BOOKZI PROJECT (package.json)
set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"

set "DEFAULT_PROJ="
if exist "%SCRIPT_DIR%\package.json" set "DEFAULT_PROJ=%SCRIPT_DIR%"
if "%DEFAULT_PROJ%"=="" if exist "%SCRIPT_DIR%\..\package.json" for %%I in ("%SCRIPT_DIR%\..") do set "DEFAULT_PROJ=%%~fI"

:ASK_PROJECT
echo --------------------------------------------------------------------
if not "%DEFAULT_PROJ%"=="" echo Detected Bookzi project: %DEFAULT_PROJ%
if not "%DEFAULT_PROJ%"=="" echo Press ENTER to use it, OR paste/drag your Bookzi folder or package.json:
if "%DEFAULT_PROJ%"=="" echo Paste or drag-and-drop your Bookzi folder OR package.json file here:
echo --------------------------------------------------------------------
set "USER_PROJ="
set /p "USER_PROJ=> "

if "%USER_PROJ%"=="" set "USER_PROJ=%DEFAULT_PROJ%"
if "%USER_PROJ%"=="" goto :ASK_PROJECT

set "USER_PROJ=%USER_PROJ:"=%"
if "%USER_PROJ:~-1%"=="\" set "USER_PROJ=%USER_PROJ:~0,-1%"

for %%F in ("%USER_PROJ%") do set "LAST_NAME=%%~nxF"
if /i "%LAST_NAME%"=="package.json" for %%F in ("%USER_PROJ%") do set "USER_PROJ=%%~dpF"
if "%USER_PROJ:~-1%"=="\" set "USER_PROJ=%USER_PROJ:~0,-1%"

if not exist "%USER_PROJ%\package.json" goto :BAD_PROJECT
set "PROJECT_DIR=%USER_PROJ%"
echo [OK] Bookzi project root: %PROJECT_DIR%
echo.
goto :FIND_STUDIO

:BAD_PROJECT
echo.
echo [ERROR] package.json was NOT found at: "%USER_PROJ%"
echo         Please paste the folder containing package.json, or package.json itself.
echo.
goto :ASK_PROJECT

:: 3) LOCATE VIDEO-STUDIO (cli.mjs)
:FIND_STUDIO
set "STUDIO_DIR="
if exist "%PROJECT_DIR%\video-studio\cli.mjs" set "STUDIO_DIR=%PROJECT_DIR%\video-studio"
if "%STUDIO_DIR%"=="" if exist "%SCRIPT_DIR%\cli.mjs" set "STUDIO_DIR=%SCRIPT_DIR%"
if "%STUDIO_DIR%"=="" if exist "%SCRIPT_DIR%\video-studio\cli.mjs" set "STUDIO_DIR=%SCRIPT_DIR%\video-studio"
if not "%STUDIO_DIR%"=="" goto :STUDIO_FOUND

:ASK_STUDIO
echo --------------------------------------------------------------------
echo video-studio folder containing cli.mjs was not auto-detected.
echo Paste or drag-and-drop your video-studio folder here:
echo --------------------------------------------------------------------
set "USER_STUDIO="
set /p "USER_STUDIO=> "
if "%USER_STUDIO%"=="" goto :ASK_STUDIO
set "USER_STUDIO=%USER_STUDIO:"=%"
if "%USER_STUDIO:~-1%"=="\" set "USER_STUDIO=%USER_STUDIO:~0,-1%"
for %%F in ("%USER_STUDIO%") do set "ST_LAST=%%~nxF"
if /i "%ST_LAST%"=="cli.mjs" for %%F in ("%USER_STUDIO%") do set "USER_STUDIO=%%~dpF"
if "%USER_STUDIO:~-1%"=="\" set "USER_STUDIO=%USER_STUDIO:~0,-1%"
if not exist "%USER_STUDIO%\cli.mjs" goto :BAD_STUDIO
set "STUDIO_DIR=%USER_STUDIO%"
goto :STUDIO_FOUND

:BAD_STUDIO
echo [ERROR] cli.mjs not found in "%USER_STUDIO%". Try again.
echo.
goto :ASK_STUDIO

:STUDIO_FOUND
echo [OK] Video Studio folder: %STUDIO_DIR%
set "PUBLIC_DIR=%PROJECT_DIR%\public"
if exist "%PUBLIC_DIR%" echo [OK] Public assets folder: %PUBLIC_DIR%
if exist "%STUDIO_DIR%\assets\music\trailer-music.mp3" echo [OK] Music ready: trailer-music.mp3
echo.

:: 4) MODE SELECTION
set "APP_URL=http://localhost:3000"
echo ====================================================================
echo   SELECT MODE - Press ENTER for default [3] (120fps Master!)
echo     [1] FULL BUILD + 120fps Master  : Build + Start + Warm-Up + Record + 120fps
echo     [2] FULL BUILD +  60fps Fast    : Build + Start + Warm-Up + Record + 60fps
echo     [3] NO BUILD   + 120fps Master  : Live localhost:3000 + 120fps (RECOMMENDED!)
echo     [4] NO BUILD   +  60fps Fast    : Live localhost:3000 + 60fps
echo     [5] RE-RENDER ONLY - 120fps     : Re-renders 120fps from existing recording
echo ====================================================================
set "MODE="
set /p "MODE=Enter choice [1-5] (default 3): "
if "%MODE%"=="" set "MODE=3"

if "%MODE%"=="1" goto :MODE_BUILD_120
if "%MODE%"=="2" goto :MODE_BUILD_60
if "%MODE%"=="3" goto :MODE_LIVE_120
if "%MODE%"=="4" goto :MODE_LIVE_60
if "%MODE%"=="5" goto :MODE_RENDER_ONLY
echo Invalid choice "%MODE%". Using default [3].
goto :MODE_LIVE_120

:MODE_BUILD_120
set "RENDER_FPS=120"
goto :STEP_BUILD

:MODE_BUILD_60
set "RENDER_FPS=60"
goto :STEP_BUILD

:MODE_LIVE_120
set "RENDER_FPS=120"
goto :CHECK_LIVE_SERVER

:MODE_LIVE_60
set "RENDER_FPS=60"
goto :CHECK_LIVE_SERVER

:MODE_RENDER_ONLY
echo.
echo [RENDER] Rendering 1080p @ 120fps from existing recording...
pushd "%STUDIO_DIR%"
node cli.mjs render --fps=120
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER
goto :FINISH_OK

:: 5) BUILD SITE + START PRODUCTION SERVER
:STEP_BUILD
echo.
echo [1/4] Freeing port 3000 if an old server is running...
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if ($c) { $c | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Write-Host '   [OK] Stopped old process on port 3000.' } else { Write-Host '   [OK] Port 3000 is free.' }"
timeout /t 1 /nobreak >nul

echo.
echo [2/4] Running Next.js Production Build in: %PROJECT_DIR%
echo --------------------------------------------------------------------
pushd "%PROJECT_DIR%"
call npm run build
set "BUILD_ERR=%errorlevel%"
popd
if not "%BUILD_ERR%"=="0" goto :ERR_BUILD
echo --------------------------------------------------------------------
echo [OK] Production build finished cleanly!

echo.
echo [3/4] Launching Bookzi Production Server in a separate window...
start "Bookzi Production Server 3000" /D "%PROJECT_DIR%" cmd /k npm run start

echo Waiting for http://localhost:3000 to respond (up to 45s)...
powershell -NoProfile -Command "$ok=$false; for($i=1;$i -le 45;$i++){ try { $r=Invoke-WebRequest -Uri 'http://localhost:3000/' -UseBasicParsing -TimeoutSec 2; $ok=$true; break } catch { Start-Sleep -Seconds 1 } }; if($ok){ exit 0 } else { exit 1 }"
if errorlevel 1 goto :ERR_SERVER_START
echo [OK] Production server is LIVE on %APP_URL%!
goto :STEP_WARMUP

:: 5B) CHECK LIVE SERVER
:CHECK_LIVE_SERVER
echo.
echo Checking if server is live at %APP_URL% ...
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -Uri '%APP_URL%/' -UseBasicParsing -TimeoutSec 4; exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto :STEP_WARMUP
echo [WARN] Server is not responding at %APP_URL%. Switching to full Build + Start...
goto :STEP_BUILD

:: 6) WARM-UP ALL ROUTES
:STEP_WARMUP
echo.
echo [4/4] Warming up all Bookzi routes so recording has ZERO lag...
powershell -NoProfile -Command "$routes = @('/','/library','/books/harry-potter-and-the-philosophers-stone-brit-ed','/books/read/harry-potter-and-the-philosophers-stone-brit-ed?page=2','/vocabulary','/vocabulary/match','/quotes','/dashboard','/stats','/goals','/achievements','/collections','/leaderboard'); foreach($rt in $routes){ $sw=[Diagnostics.Stopwatch]::StartNew(); try { $r=Invoke-WebRequest -Uri ('%APP_URL%'+$rt) -UseBasicParsing -TimeoutSec 25; $sw.Stop(); Write-Host ('   [OK]   HTTP '+$r.StatusCode+'  '+$sw.ElapsedMilliseconds.ToString().PadLeft(5)+'ms  '+$rt) } catch { $sw.Stop(); Write-Host ('   [WARN] Failed '+$sw.ElapsedMilliseconds.ToString().PadLeft(5)+'ms  '+$rt) } }"

:: 7) RECORD + CAPTURE 9 LEVEL-99 CARDS + RENDER 120FPS MASTER TRAILER
echo.
echo ====================================================================
echo   STARTING VIDEO STUDIO v18.0 PIPELINE  -  1080p @ %RENDER_FPS%fps
echo ====================================================================
echo.
pushd "%STUDIO_DIR%"
node cli.mjs all --url=%APP_URL% --fps=%RENDER_FPS% --rec-fps=60
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER

:FINISH_OK
set "OUT_MP4=%STUDIO_DIR%\projects\bookzi\output\bookzi-trailer-v18.mp4"
echo.
echo ====================================================================
echo   SUCCESS! YOUR 120FPS CINEMA MASTER TRAILER IS READY:
echo   %OUT_MP4%
echo ====================================================================
echo.
if exist "%OUT_MP4%" explorer /select,"%OUT_MP4%"
pause
exit /b 0

:ERR_NODE
echo [ERROR] Node.js not found in PATH.
goto :END_FAIL
:ERR_NPM
echo [ERROR] npm not found in PATH.
goto :END_FAIL
:ERR_FFMPEG
echo [ERROR] FFmpeg not found in PATH.
goto :END_FAIL
:ERR_PYTHON
echo [ERROR] Python 3 not found in PATH.
goto :END_FAIL
:ERR_BUILD
echo [ERROR] npm run build failed. Check the build error above.
goto :END_FAIL
:ERR_SERVER_START
echo [ERROR] Production server did not respond on %APP_URL% within 45s.
goto :END_FAIL
:ERR_TRAILER
echo [ERROR] Video Studio pipeline failed with exit code %EXIT_CODE%.
goto :END_FAIL
:END_FAIL
echo.
pause
exit /b 1
