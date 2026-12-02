@echo off
setlocal enabledelayedexpansion

echo ============================================================================
echo HiveQL vs Traditional RDBMS Benchmark - Windows Setup
echo ============================================================================
cd /d "%~dp0"

if not exist ".env" (
    copy ".env.example" ".env" >nul
    echo [INFO] Created .env from .env.example. Update POSTGRES_PASSWORD before starting.
)

echo [1/4] Checking Python 3.11+...
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH. Install Python 3.11+.
    exit /b 1
)

echo [2/4] Creating Python virtual environment and installing backend dependencies...
if not exist "backend\.venv" (
    python -m venv "backend\.venv"
)
call "backend\.venv\Scripts\activate.bat"
python -m pip install --upgrade pip
pip install -r "backend\requirements.txt"
if errorlevel 1 (
    echo [ERROR] Backend dependency installation failed.
    exit /b 1
)

echo [3/4] Generating sample benchmark CSV datasets...
python "scripts\generate_sample_data.py"

echo [4/4] Installing frontend Node.js dependencies...
pushd "frontend"
call npm install
if errorlevel 1 (
    popd
    echo [ERROR] Frontend npm install failed.
    exit /b 1
)
popd

echo.
echo [SUCCESS] Setup complete.
echo Next steps:
echo   1. Configure PostgreSQL credentials in .env
echo   2. Run: backend\.venv\Scripts\python.exe scripts\init_postgres.py
echo   3. Run: start.bat
endlocal
