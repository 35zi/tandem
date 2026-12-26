@echo off
rem Builds Tandem.exe and tandem-cli.exe into bin (or the folder given) with the C# compiler that comes with Windows.
setlocal
cd /d "%~dp0.."
set OUT=%~1
if "%OUT%"=="" set OUT=bin
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe
if not exist "%CSC%" (echo The .NET Framework compiler was not found. & exit /b 1)
if not exist "%OUT%" mkdir "%OUT%"
copy /y host\webview2\*.dll "%OUT%" >nul 2>nul
set OPT=/nologo /optimize /win32icon:host\tandem.ico /r:host\webview2\Microsoft.Web.WebView2.Core.dll /r:host\webview2\Microsoft.Web.WebView2.WinForms.dll
"%CSC%" %OPT% /target:winexe /out:"%OUT%\Tandem.exe" host\Host.cs host\App.cs || exit /b 1
"%CSC%" %OPT% /target:exe /out:"%OUT%\tandem-cli.exe" host\Host.cs host\App.cs || exit /b 1
copy /y /b host\Host.cs+host\App.cs "%OUT%\built-from.txt" >nul
exit /b 0
