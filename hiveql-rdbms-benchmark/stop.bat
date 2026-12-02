@echo off
setlocal
echo Stopping HiveQL vs RDBMS Benchmark services...

taskkill /FI "WINDOWTITLE eq HiveBenchmark-Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq HiveBenchmark-Frontend*" /T /F >nul 2>&1

echo Services stopped.
endlocal
