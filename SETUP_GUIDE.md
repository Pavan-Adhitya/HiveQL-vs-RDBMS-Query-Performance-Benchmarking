# Setup Guide — HiveQL vs Traditional RDBMS Query Performance Comparison

This guide explains how any developer can clone, configure, and run the project cleanly on a new machine.

---

## 1. System Requirements

- **OS:** Windows 10/11 (recommended for `.bat` scripts) or Linux/macOS
- **Python:** 3.11 or newer (verified on **Python 3.13.14**)
- **Node.js:** 20+ and **npm** 10+ (verified on Node `v22.19.0`, npm `10.9.3`)
- **PostgreSQL:** 15, 16, 17, or 18 (verified on PostgreSQL 18)
- **Apache Hadoop HDFS & Apache HiveServer2:** Hive 3.1.x / 4.x + Hadoop 3.3.x
  - On Windows 10/11 without Docker, install Hadoop & Hive inside **WSL2 Ubuntu** (see [`hiveql-rdbms-benchmark/docs/WINDOWS_HIVE_SETUP.md`](./hiveql-rdbms-benchmark/docs/WINDOWS_HIVE_SETUP.md)).

---

## 2. Automated Setup (Windows)

From the repository root:

```bat
setup.bat
```

This script automatically:
1. Creates `hiveql-rdbms-benchmark\.env` from `.env.example` (if missing).
2. Creates a Python virtual environment at `hiveql-rdbms-benchmark\backend\.venv`.
3. Installs all Python backend packages from `hiveql-rdbms-benchmark\backend\requirements.txt`.
4. Generates deterministic sample CSV datasets (`ecommerce_customers_2k.csv` and `ecommerce_orders_10k.csv`) in `hiveql-rdbms-benchmark\data\`.
5. Installs frontend Node.js dependencies in `hiveql-rdbms-benchmark\frontend\`.

---

## 3. Configure Environment Variables (`.env`)

Open `hiveql-rdbms-benchmark\.env` (never commit `.env` to Git) and update your credentials:

```env
APP_ENV=development
APP_HOST=0.0.0.0
APP_PORT=8001
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000

# PostgreSQL (Traditional RDBMS & Metadata Store)
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=hive_benchmark
POSTGRES_USER=postgres
POSTGRES_PASSWORD=YOUR_REAL_POSTGRES_PASSWORD

# Apache HiveServer2 (HiveQL Execution)
HIVE_HOST=localhost
HIVE_PORT=10000
HIVE_DB=default
HIVE_USER=hive
HIVE_PASSWORD=
HIVE_AUTH_MODE=NONE

# Hadoop HDFS & Windows WSL2 Bridge
HDFS_URI=hdfs://localhost:9000
HDFS_BASE_PATH=/user/hive/benchmark_data
HDFS_CLI_COMMAND=hdfs
HIVE_USE_WSL=false
WSL_DISTRO=Ubuntu
```

> **Windows + WSL2 Note:** If Hadoop/Hive runs inside WSL2 Ubuntu while FastAPI runs on Windows, set `HIVE_USE_WSL=true` and `WSL_DISTRO=Ubuntu`. Leave `HIVE_PASSWORD=` blank when `HIVE_AUTH_MODE=NONE` or `NOSASL`.

---

## 4. Initialize PostgreSQL Schema

Ensure the PostgreSQL service is running, then run:

```bat
hiveql-rdbms-benchmark\backend\.venv\Scripts\python.exe hiveql-rdbms-benchmark\scripts\init_postgres.py
```

This creates the `hive_benchmark` database (if missing) and applies `hiveql-rdbms-benchmark/backend/migrations/001_initial_schema.sql`.

---

## 5. Start Hadoop HDFS & HiveServer2 (Optional for PG-only runs, Required for HiveQL Benchmarks)

Follow [`hiveql-rdbms-benchmark/docs/WINDOWS_HIVE_SETUP.md`](./hiveql-rdbms-benchmark/docs/WINDOWS_HIVE_SETUP.md) to format/start HDFS (`9000`) and launch `hiveserver2` (`10000`).

---

## 6. Launch & Verify the Application

Start both the FastAPI backend (`127.0.0.1:8001`) and React + Vite frontend (`localhost:3000`):

```bat
start.bat
```

Open in your browser:
- **Workbench UI:** `http://localhost:3000`
- **FastAPI Swagger Docs:** `http://127.0.0.1:8001/docs`

Stop both servers anytime with:

```bat
stop.bat
```

---

## 7. Run Automated Verification Tests

```bat
:: Backend tests (pytest)
hiveql-rdbms-benchmark\backend\.venv\Scripts\python.exe -m pytest hiveql-rdbms-benchmark\backend\tests -v

:: Frontend TypeScript lint & production build
cd hiveql-rdbms-benchmark\frontend
npm run lint
npm run build
```
