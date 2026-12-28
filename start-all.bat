@echo off
powershell.exe -NoProfile -NonInteractive -File "%~dp0start-all.ps1"
exit /b %errorlevel%
