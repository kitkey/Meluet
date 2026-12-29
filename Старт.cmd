@echo off
setlocal
cd /d "%~dp0"
py -3 -c "import sys; sys.exit(sys.version_info < (3,11))" >nul 2>nul
if not errorlevel 1 (
  py -3 -B -X utf8 server.py --port 18776 --data-dir "%~dp0data" --open
  goto :end
)
python -c "import sys; sys.exit(sys.version_info < (3,11))" >nul 2>nul
if not errorlevel 1 (
  python -B -X utf8 server.py --port 18776 --data-dir "%~dp0data" --open
  goto :end
)
echo Python 3.11 or newer is required.
pause
exit /b 1
:end
if errorlevel 1 pause
