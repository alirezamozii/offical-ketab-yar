@echo off
setlocal
title Bookzi Video Studio v22.0 - Zero-Lag GPU + 3x Time-Dilation 120fps Master

echo ====================================================================
echo   BOOKZI VIDEO STUDIO v22.0 - ZERO-LAG GPU + 3x TIME-DILATION
echo   Real 120fps Silky Site Animations + Smooth #100-to-#3 Leaderboard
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
set "RENDER_FPS=120"
set "REC_FPS=120"
set "SLOW_MO=3"
set "LB_FPS=120"
set "REC_DPR=1.333333"
set "OUT_DPR=1.333333"
set "MASTER_CODEC=mp4-master"
set "RUN_ACTION=all"

echo ====================================================================
echo   SELECT MODE - Press ENTER for default [1] (Zero-Lag 120fps!)
echo     [1] LIVE SERVER + 2.5K QHD 120fps (3x Time-Dilation, DEFAULT!)
echo     [2] LIVE SERVER + 1080p HQ 120fps (3x Time-Dilation, Ultra-Fast)
echo     [3] FULL BUILD  + 2.5K QHD 120fps (3x Time-Dilation Master)
echo     [4] RE-RENDER ONLY - 120fps Master from existing recording
echo     [5] LEADERBOARD ONLY - Re-record #100-to-#3 120fps + Render
echo     [6] LEADERBOARD EDITOR (UI) - Edit photos, names, books ^& XP
echo     [7] FAST PREVIEW 30fps ULTRA-LOW - Edited video incl. leaderboard (existing recording, under 1 min!)
echo     [8] LEADERBOARD FAST 30fps - Re-record leaderboard (30fps) + FAST PREVIEW render
echo ====================================================================
set "MODE="
set /p "MODE=Enter choice [1-8] (default 1): "
if "%MODE%"=="" set "MODE=1"

if "%MODE%"=="1" goto :MODE_LIVE_QHD
if "%MODE%"=="2" goto :MODE_LIVE_1080
if "%MODE%"=="3" goto :MODE_BUILD_QHD
if "%MODE%"=="4" goto :MODE_RENDER_ONLY
if "%MODE%"=="5" goto :MODE_LB_RERECORD
if "%MODE%"=="6" goto :MODE_LB_EDITOR
if "%MODE%"=="7" goto :MODE_FAST_PREVIEW
if "%MODE%"=="8" goto :MODE_LB_FAST
echo Invalid choice "%MODE%". Using default [1].
goto :MODE_LIVE_QHD

:MODE_LIVE_QHD
set "REC_DPR=1.333333"
set "OUT_DPR=1.333333"
set "RUN_ACTION=all"
goto :CHECK_LIVE_SERVER

:MODE_LIVE_1080
set "REC_DPR=1.333333"
set "OUT_DPR=1"
set "RUN_ACTION=all"
goto :CHECK_LIVE_SERVER

:MODE_BUILD_QHD
set "REC_DPR=1.333333"
set "OUT_DPR=1.333333"
set "RUN_ACTION=all"
goto :STEP_BUILD

:MODE_RENDER_ONLY
echo.
echo [RENDER] Rendering 2.5K QHD @ 120fps Master from existing recording...
pushd "%STUDIO_DIR%"
node cli.mjs render --fps=120 --out-dpr=1.333333 --codec=mp4-master
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER
goto :FINISH_OK

:MODE_LB_RERECORD
set "OUT_DPR=1.333333"
set "RUN_ACTION=lb_and_render"
goto :CHECK_LIVE_SERVER

:MODE_FAST_PREVIEW
echo.
echo [FAST PREVIEW] Rendering edited video incl. leaderboard at 30fps ULTRA-LOW from existing recording...
pushd "%STUDIO_DIR%"
node cli.mjs render --fast --fps=30 --out-dpr=1 --codec=preview-low
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER
goto :FINISH_OK

:MODE_LB_FAST
echo.
echo [LEADERBOARD FAST] Re-recording leaderboard at 30fps + FAST PREVIEW render...
set "RUN_ACTION=lb_fast_and_preview"
goto :CHECK_LIVE_SERVER

:MODE_LB_EDITOR
echo.
echo [LEADERBOARD EDITOR] Launching visual UI (browser opens automatically)...
if not exist "%STUDIO_DIR%\bookzi-leaderboard-editor\server.mjs" goto :ERR_LB_MISSING
pushd "%STUDIO_DIR%\bookzi-leaderboard-editor"
node server.mjs
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER
pause
exit /b 0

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
powershell -NoProfile -Command "$routes = @('/','/library','/books/harry-potter-and-the-philosophers-stone','/books/read/harry-potter-and-the-philosophers-stone?page=1','/vocabulary','/vocabulary/match','/quotes','/dashboard','/stats','/goals','/achievements','/collections','/leaderboard'); foreach($rt in $routes){ $sw=[Diagnostics.Stopwatch]::StartNew(); try { $r=Invoke-WebRequest -Uri ('%APP_URL%'+$rt) -UseBasicParsing -TimeoutSec 25; $sw.Stop(); Write-Host ('   [OK]   HTTP '+$r.StatusCode+'  '+$sw.ElapsedMilliseconds.ToString().PadLeft(5)+'ms  '+$rt) } catch { $sw.Stop(); Write-Host ('   [WARN] Failed '+$sw.ElapsedMilliseconds.ToString().PadLeft(5)+'ms  '+$rt) } }"

if "%RUN_ACTION%"=="lb_and_render" goto :RUN_LB_AND_RENDER
if "%RUN_ACTION%"=="lb_fast_and_preview" goto :RUN_LB_FAST_AND_PREVIEW

:: 7) RECORD + RENDER
echo.
echo ====================================================================
echo   STARTING VIDEO STUDIO v22.0 - HARDWARE GPU + 3x TIME-DILATION
echo   Journey    : 2560x1440 @ %SLOW_MO%x SlowMo -> %REC_FPS%fps TRUE SILKY UI!
echo   Leaderboard: 2560x1440 @ %LB_FPS%fps Deterministic FLIP (#100-to-#3)
echo   Master     : out-dpr=%OUT_DPR% @ %RENDER_FPS%fps %MASTER_CODEC% (Premiere Ready!)
echo ====================================================================
echo.
pushd "%STUDIO_DIR%"
node cli.mjs all --url=%APP_URL% --fps=%RENDER_FPS% --rec-fps=%REC_FPS% --slow-mo=%SLOW_MO% --lb-fps=%LB_FPS% --dpr=%REC_DPR% --out-dpr=%OUT_DPR% --codec=%MASTER_CODEC%
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER
goto :FINISH_OK

:RUN_LB_AND_RENDER
echo.
echo ====================================================================
echo   RE-RECORDING LEADERBOARD #100-TO-#3 (2.5K 120FPS) + RENDER
echo ====================================================================
echo.
pushd "%STUDIO_DIR%"
node cli.mjs leaderboard --url=%APP_URL% --lb-fps=120 --dpr=%REC_DPR% --codec=%MASTER_CODEC%
set "EXIT_CODE=%errorlevel%"
if not "%EXIT_CODE%"=="0" goto :POP_AND_ERR
node cli.mjs render --fps=120 --out-dpr=%OUT_DPR% --codec=%MASTER_CODEC%
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER
goto :FINISH_OK

:RUN_LB_FAST_AND_PREVIEW
echo.
echo ====================================================================
echo   FAST LEADERBOARD (30FPS) + FAST 30FPS LOW-QUALITY PREVIEW RENDER
echo ====================================================================
echo.
pushd "%STUDIO_DIR%"
node cli.mjs leaderboard --url=%APP_URL% --fast --lb-fps=30 --dpr=1 --codec=preview-low
set "EXIT_CODE=%errorlevel%"
if not "%EXIT_CODE%"=="0" goto :POP_AND_ERR
node cli.mjs render --fast --fps=30 --out-dpr=1 --codec=preview-low
set "EXIT_CODE=%errorlevel%"
popd
if not "%EXIT_CODE%"=="0" goto :ERR_TRAILER
goto :FINISH_OK

:POP_AND_ERR
popd
goto :ERR_TRAILER

:FINISH_OK
set "OUT_DIR=%STUDIO_DIR%\projects\bookzi\output"
echo.
echo ====================================================================
echo   SUCCESS! YOUR v22.0 ZERO-LAG 120FPS MASTER ^& RAW CLIPS ARE READY:
echo   %OUT_DIR%
echo   (Raw UI clips inside: %OUT_DIR%\raw)
echo ====================================================================
echo.
if exist "%OUT_DIR%" explorer "%OUT_DIR%"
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
:ERR_LB_MISSING
echo [ERROR] bookzi-leaderboard-editor\server.mjs not found inside %STUDIO_DIR%.
goto :END_FAIL
:ERR_TRAILER
echo [ERROR] Video Studio pipeline failed with exit code %EXIT_CODE%.
goto :END_FAIL
:END_FAIL
echo.
pause
exit /b 1
