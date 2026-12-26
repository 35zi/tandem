@echo off
rem Double-click to open Tandem. Builds the small program the first time and puts a shortcut on the desktop.
setlocal
cd /d "%~dp0"
if not exist bin\WebView2Loader.dll (
  if exist bin\tandem-cli.exe bin\tandem-cli.exe quit >nul 2>nul && ping -n 3 127.0.0.1 >nul
  echo Getting Tandem ready...
  call host\build.cmd || (pause & exit /b 1)
)
if not exist bin\shortcut.txt (
  powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Tandem.lnk'); $s.TargetPath=(Resolve-Path 'bin\Tandem.exe').Path; $s.WorkingDirectory=(Get-Location).Path; $s.Save()" && echo done>bin\shortcut.txt
)
start "" bin\Tandem.exe
