@echo off
setlocal
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found. Run setup.bat first.
    exit /b 1
)

echo Starting FastAPI backend on http://127.0.0.1:8001 ...
start "HiveBenchmark-Backend" /D "%~dp0backend" cmd /k "call .venv\Scripts\activate.bat && uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload"

echo Starting React + Vite frontend on http://localhost:3000 ...
start "HiveBenchmark-Frontend" /D "%~dp0frontend" cmd /k "npm run dev"

echo.
echo Services launched in separate windows:
echo   Frontend UI : http://localhost:3000
echo   Backend API : http://127.0.0.1:8001/docs
echo Run stop.bat to terminate both servers.
endlocal
