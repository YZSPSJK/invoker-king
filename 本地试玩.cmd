@echo off
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel%==0 (
  start "" http://127.0.0.1:4173/
  node preview-server.js
) else if exist "..\.runtime\node-v24.22.3-win-x64\node.exe" (
  start "" http://127.0.0.1:4173/
  "..\.runtime\node-v24.22.3-win-x64\node.exe" preview-server.js
) else (
  echo 请安装 Node.js 后重新运行。
  pause
)
