@echo off
rem Builds bin\Tandem.exe and bin\tandem-cli.exe with the C# compiler that comes with Windows.
setlocal
cd /d "%~dp0.."
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe
if not exist "%CSC%" (echo The .NET Framework compiler was not found. & exit /b 1)
if not exist bin mkdir bin
"%CSC%" /nologo /optimize /target:winexe /out:bin\Tandem.exe host\Host.cs || exit /b 1
"%CSC%" /nologo /optimize /target:exe /out:bin\tandem-cli.exe host\Host.cs || exit /b 1
copy /y host\Host.cs bin\built-from.txt >nul
exit /b 0
