# Test Results — HiveQL vs Traditional RDBMS Benchmark

**Test Date:** 2026-12-02  
**Host OS:** Windows (Python 3.13.14, Node.js v22.19.0, npm 10.9.3, PostgreSQL 18 installed)  
**Policy:** Zero mock databases, zero simulated benchmark metrics, zero fabricated pass claims.

---

## 1. Automated Backend Unit & API Tests (`pytest`)

Command run after final code edits:
```powershell
hiveql-rdbms-benchmark\backend\.venv\Scripts\python.exe -m pytest hiveql-rdbms-benchmark\backend\tests -v
```

| Test Case | Scope Verified | Result |
| :--- | :--- | :--- |
| `test_sanitize_table_name` | SQL identifier sanitization (`Ecommerce Orders 2025.csv`, `123_sales`, `valid_table_name`) | **PASSED** |
| `test_compute_stats_math` | `min_ms`, `max_ms`, `avg_ms`, `median_ms`, and `throughput_qps` (`1000 / avg_ms`) calculations | **PASSED** |
| `test_resolve_safe_upload_path` | Relative filename resolution inside `UPLOAD_DIR`, absolute subpath validation, and `../` traversal rejection | **PASSED** |
| `test_csv_and_parquet_upload_preview_and_reports` | Real Pandas/PyArrow CSV & Parquet upload inspection, schema detection, row preview (`limit=2`), CSV export, `.xlsx` (`PK` header) export, and PDF (`%PDF`) export with `<`, `<>`, `&` SQL operators | **PASSED** |
| `test_fastapi_endpoints_without_mocks` | FastAPI `TestClient` checks on `/`, `/api/v1/connections`, `/api/v1/health` with real drivers | **PASSED** |

**Result:** **5 passed** in `8.74s` (`pip check`: `No broken requirements found.`).

---

## 2. Frontend Type-Check & Production Build

Commands run in `hiveql-rdbms-benchmark/frontend/` after final edits:
- `npm install`: Installed 90 packages cleanly, `0 vulnerabilities`.
- `npm run lint` (`tsc --noEmit`): **PASSED** (0 TypeScript errors).
- `npm run build` (`vite build`): **PASSED** (`2051 modules transformed`, built `dist/` in `1.92s`, 0 errors, no `__dirname` warning).

---

## 3. Sample Dataset Generator Verification

Command run:
```powershell
hiveql-rdbms-benchmark\backend\.venv\Scripts\python.exe hiveql-rdbms-benchmark\scripts\generate_sample_data.py
```
- **Result:** **PASSED** — generated `hiveql-rdbms-benchmark/data/ecommerce_customers_2k.csv` and `hiveql-rdbms-benchmark/data/ecommerce_orders_10k.csv`.

---

## 4. Database Connectivity & Live Endpoint Probing

### 4.1 PostgreSQL (`localhost:5432`)
- **Service Status:** `postgresql-x64-18` is `Running` and listening on `0.0.0.0:5432` and `[::]:5432`.
- **`psql.exe` Probe:**
  ```text
  psql: error: connection to server at "localhost" (::1), port 5432 failed: fe_sendauth: no password supplied
  ```
- **FastAPI Real Driver Probe (`TestClient`):**
  - `GET /api/v1/health` -> `200 OK`: `metadata_db_ready: false`, `postgresql.connected: false`, `error: connection to server at "localhost" (::1), port 5432 failed: FATAL: password authentication failed for user "postgres"`.
  - `GET /api/v1/dashboard/summary` -> `503 Service Unavailable` (honest failure; no fallback/mock data).
  - `GET /api/v1/datasets` -> `503 Service Unavailable`.
  - `POST /api/v1/queries/execute` (`engine: "postgresql"`) -> `200 OK` with `status: "error"`, `execution_time_ms: 53.23`, real `psycopg2` auth failure message.
- **Not Yet Executed (Blocked on `POSTGRES_PASSWORD` in `.env`):**
  - `scripts/init_postgres.py` database/table creation
  - Live `COPY FROM STDIN` dataset loading into PostgreSQL
  - Live SQL query results verification & PostgreSQL benchmark repetitions persisted in `benchmark_runs`

### 4.2 Apache HiveServer2 (`localhost:10000`) & Hadoop HDFS (`hdfs://localhost:9000`)
- **Host Service Status:** WSL2 is not installed (`wsl --list --verbose` confirms WSL is not installed), Docker is not installed, and ports `10000` / `9000` / `9870` are not listening.
- **PyHive Direct Probe (`auth="NONE"`):**
  - Confirmed `thrift-sasl==0.4.3` + `pyhive==0.7.0` + `thrift==0.21.0` + `pure-sasl==0.6.2` load cleanly and fail honestly at socket connect:
    `thrift.transport.TTransport.TTransportException: Could not connect to any of [('127.0.0.1', 10000)]`.
- **FastAPI Real Driver Probe (`TestClient`):**
  - `POST /api/v1/queries/execute` (`engine: "hive"`) -> `200 OK` with `status: "error"`, `execution_time_ms: 4057.59`, `error: "Could not connect to any of [('::1', 10000, 0, 0), ('127.0.0.1', 10000)]"`.
- **Not Yet Executed (Blocked on Missing HiveServer2 / HDFS Service):**
  - `hdfs dfs -put` dataset ingestion
  - `CREATE EXTERNAL TABLE` in HiveServer2
  - Equivalent SQL vs HiveQL result-set parity check and dual-engine benchmark comparison

---

## 5. Git & Secrets Verification

- `Test-Path ".git"` -> `False` (no Git repository initialized yet; nothing staged or committed).
- `.env*` and `!.env.example` verified in `.gitignore` alongside `.venv/`, `backend/.venv/`, `node_modules/`, `dist/`, `__pycache__/`, `logs/`, and `data/uploads/`.
- Source scan confirmed zero real credentials or personal absolute paths (`C:\Users\<username>\...`) in any tracked/shareable source, script, config, or `.env.example` file.
