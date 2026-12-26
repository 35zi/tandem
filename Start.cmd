@echo off
rem Double-click to open the Tandem editor. Builds the small host program the first time.
setlocal
cd /d "%~dp0"
fc /b host\Host.cs bin\built-from.txt >nul 2>nul
if errorlevel 1 (
  if exist bin\tandem-cli.exe bin\tandem-cli.exe quit >nul 2>nul
  echo Getting Tandem ready...
  call host\build.cmd || (pause & exit /b 1)
)
start "" bin\Tandem.exe
