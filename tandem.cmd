@echo off
rem Command line for people and for Claude. Try: tandem help
if not exist "%~dp0bin\tandem-cli.exe" call "%~dp0host\build.cmd" || exit /b 1
"%~dp0bin\tandem-cli.exe" %*
