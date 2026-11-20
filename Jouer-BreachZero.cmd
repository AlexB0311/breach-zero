@echo off
cd /d "%~dp0"
if exist "release\BreachZero-win32-x64\BreachZero.exe" (
  start "" "release\BreachZero-win32-x64\BreachZero.exe"
) else (
  echo Build introuvable. Lancement via npm start...
  npm start
)
