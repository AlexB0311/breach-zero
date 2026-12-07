@echo off
cd /d "%~dp0"
if exist "node_modules\electron\dist\electron.exe" if exist "dist\index.html" (
  start "" "node_modules\electron\dist\electron.exe" .
  exit /b
)
if exist "node_modules\electron\dist\electron.exe" (
  npm start
) else (
  echo Dependances introuvables. Executer npm ci puis npm start.
  pause
)
