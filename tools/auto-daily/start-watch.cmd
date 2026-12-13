@echo off
rem HKCU Run entry for the auto-daily watcher (Python 3.11+).
rem pyw.exe = windowless Python Launcher, always on the user PATH
rem (Programs\Python\Launcher), so we do not depend on pythonw.exe at logon.
cd /d "%~dp0" || exit /b 1
start "" pyw.exe "%~dp0auto_daily.py" --watch
