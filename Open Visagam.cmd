@echo off
cd /d "%~dp0"
curl.exe --noproxy "*" -fsS --max-time 2 http://127.0.0.1:4178/ -o NUL 2>NUL
if errorlevel 1 start "Visagam local server" /min cmd /c npm.cmd run preview -- --port 4178 --strictPort
for /l %%i in (1,1,15) do (
  curl.exe --noproxy "*" -fsS --max-time 2 http://127.0.0.1:4178/ -o NUL 2>NUL && goto ready
  timeout /t 1 /nobreak >NUL
)
echo The local server did not start. Check the Visagam local server window.
pause
exit /b 1
:ready
start "" "http://127.0.0.1:4178/"

