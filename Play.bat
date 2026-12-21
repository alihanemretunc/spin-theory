@echo off
title Spin Theory
cd /d "%~dp0"
if not exist node_modules (
  echo First run: installing dependencies...
  call npm install || goto :fail
)
if not exist dist\index.html (
  echo Building the game...
  call npm run build || goto :fail
)
call node_modules\.bin\electron.cmd .
if %errorlevel%==0 goto :eof
echo.
echo The desktop window could not start here - opening the game in an Edge app window instead.
node tools\serve.mjs --open
goto :eof
:fail
echo Something went wrong. Make sure Node.js 20+ is installed: https://nodejs.org
pause
