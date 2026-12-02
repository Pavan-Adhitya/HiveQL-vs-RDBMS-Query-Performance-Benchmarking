# Project Audit — HiveQL vs Traditional RDBMS Query Performance Comparison

**Audit Date:** 2026-12-02  
**Workspace:** `hiveql-vs-rdbms-benchmark`  
**Audit Scope:** Complete static code audit, dependency audit, database connectivity audit, functional verification, portability & Git/secrets readiness (non-destructive; no Git commit or push performed).

---

## 1. Repository Architecture Overview

The repository contains the production full-stack application inside `hiveql-rdbms-benchmark/` alongside legacy root-level AI Studio preview files:

| Layer | Location | Technology Stack | Status |
| :--- | :--- | :--- | :--- |
| **Backend API** | `hiveql-rdbms-benchmark/backend/` | Python 3.13.14, FastAPI 0.115.6, Uvicorn 0.32.1, SQLAlchemy 2.0.36, Pydantic 2.10.3 | Audited & Verified (unit/API) |
| **Database Drivers & Data** | `hiveql-rdbms-benchmark/backend/app/services/` | `psycopg2-binary` 2.9.10, `pyhive` 0.7.0, `thrift` 0.21.0, `thrift-sasl` 0.4.3, `pure-sasl` 0.6.2, `pandas` 2.2.3, `pyarrow` 18.1.0 | Audited & Fixed |
| **Report Exporters** | `hiveql-rdbms-benchmark/backend/app/services/report_service.py` | `reportlab` 4.2.5 (PDF), `openpyxl` 3.1.5 (XLSX), stdlib `csv` | Audited & Fixed |
| **Frontend UI** | `hiveql-rdbms-benchmark/frontend/` | React 19.0.1, TypeScript 5.8.2, Vite 8.4.1, Tailwind CSS 4.3.3, Recharts 2.15.4, Lucide React | Audited, Fixed & Built |
| **Scripts & Docs** | `hiveql-rdbms-benchmark/scripts/`, `docs/`, `*.bat` | `generate_sample_data.py`, `init_postgres.py`, `setup.bat`, `start.bat`, `stop.bat` | Audited & Extended to Root |
| **Root Preview Wrapper (Legacy)** | `server.ts`, `server/previewApiRouter.ts`, `server/csvSqlEngine.ts`, `src/` | Express 4 + Vite + in-memory CSV/TS SQL engine | Audited (see Notes below) |

---

## 2. Backend Code Audit (`hiveql-rdbms-benchmark/backend/`)

### 2.1 Configuration & Database Layer
- **`app/core/config.py`**: Loads settings via `pydantic-settings` (`SettingsConfigDict`). Updated to check root `.env`, `hiveql-rdbms-benchmark/.env`, and `hiveql-rdbms-benchmark/backend/.env`. Uses `RuntimeConnectionState` for dynamic runtime connection reconfiguration via the Connections UI without mutating `.env`.
- **`app/db/database.py`**: Uses SQLAlchemy 2.0 (`DeclarativeBase`, `pool_pre_ping=True`, `connect_timeout=5`). Rebuilds the engine automatically if `runtime_connections.get_pg_sqlalchemy_url()` changes. `ensure_metadata_schema()` verifies `SELECT 1` and runs `Base.metadata.create_all()` with **no SQLite fallback**.
- **`app/db/models.py` & `migrations/001_initial_schema.sql`**: Schema verified for 1:1 parity across all 7 tables (`users`, `database_connections`, `datasets`, `benchmark_configs`, `benchmark_runs`, `query_execution_results`, `performance_metrics`) and 3 indexes.

### 2.2 Services & API Routes
- **`app/services/pg_service.py`**:
  - `sanitize_table_name()` enforces strict `^[a-z_][a-z0-9_]{0,60}$` SQL identifiers.
  - `load_dataframe_to_postgresql()` uses `DROP TABLE IF EXISTS ... CASCADE`, `CREATE TABLE`, and `psycopg2` `copy_expert` (`COPY ... FROM STDIN WITH (FORMAT CSV, NULL '\N')`).
  - `execute_postgresql_query()` times execution with `time.perf_counter()` and caps returned preview rows to `row_limit`. *Observation:* Timing starts before `_open_pg_connection()`, so measured latency includes local connection/auth handshake overhead on each iteration (symmetric with `execute_hive_query()`).
- **`app/services/hive_service.py`**:
  - Uses `pyhive.hive.connect(...)` with `auth` (`NONE`, `NOSASL`, `LDAP`, `CUSTOM`) and optional `password` only when non-empty.
  - Uploads CSV to HDFS (`hdfs dfs -mkdir -p` + `hdfs dfs -put -f`) via native CLI or `wsl -d <distro> -- hdfs` bridge (`_to_wsl_path()`).
  - Creates external table using `org.apache.hadoop.hive.serde2.OpenCSVSerde`. *Observation:* In Apache Hive, `OpenCSVSerde` exposes all columns as `STRING` in metadata/sorting unless cast or stored in ORC/Parquet; Hive handles implicit numeric casts in `SUM`/`AVG`, though `ORDER BY` on uncast `OpenCSVSerde` columns can sort lexicographically in some Hive versions.
- **`app/services/dataset_service.py`**:
  - Parses `.csv` (`pandas.read_csv`) and `.parquet` (`pyarrow.parquet.read_table`), infers column types (`BIGINT`/`DOUBLE PRECISION`/`BOOLEAN`/`TIMESTAMP`/`TEXT` vs `BIGINT`/`DOUBLE`/`BOOLEAN`/`TIMESTAMP`/`STRING`), flags empty or high-null (>50%) columns, and disambiguates duplicate headers.
  - **Fixed:** Replaced prefix-string check (`str(resolved).startswith(str(base))`) with `Path.is_relative_to()` and added relative filename support (`Dataset.file_path = dest_path.name`) so absolute user paths are no longer persisted into PostgreSQL.
- **`app/services/benchmark_engine.py`**:
  - Executes `0–10` warm-up runs followed by `1–30` timed repetitions per enabled engine.
  - Computes `avg_ms`, `min_ms`, `max_ms`, `median_ms`, `throughput_qps` (`1000.0 / avg_ms`), `faster_engine`, and `speedup_factor`. Aborts an engine cleanly on error and marks the run `partial` or `failed` without fabricating metrics.
- **`app/services/report_service.py`**:
  - Generates CSV (`csv.writer`), multi-sheet Excel (`openpyxl` with Summary, Iteration Timings, and SQL/HiveQL sheets), and PDF (`reportlab`).
  - **Fixed:** Added `html.escape()` around `r.pg_query` and `r.hive_query` before `<br/>` conversion in `build_pdf_report()` to prevent `xml.sax.SAXParseException` crashes on `<`, `>`, or `&`.
- **`app/api/routes.py`**:
  - Exposes `/api/v1/health`, `/connections*`, `/dashboard/summary`, `/datasets*`, `/queries/execute`, `/benchmarks*`, and `/reports/{run_id}/{report_format}`.
  - All metadata-backed routes enforce `_require_metadata_db()` (HTTP 503 if PostgreSQL is unreachable).
  - **Fixed:** Added clean 404/400 handling when a dataset file is missing on disk during `/datasets/{id}/load`, and persisted connection test records in `PUT /connections/postgresql` and `PUT /connections/hive`.

---

## 3. Frontend Code Audit (`hiveql-rdbms-benchmark/frontend/`)

- **`src/services/api.ts`**: Clean `fetch` client targeting `/api/v1` (proxied to `127.0.0.1:8001` in `vite.config.ts`, or configurable via `localStorage` in Settings). Handles JSON error bodies, HTML proxy failures, and binary report downloads (`pdf`/`csv`/`xlsx`).
- **`src/App.tsx` & 9 Pages**: `DashboardPage`, `DatasetsPage`, `QueryEditorPage`, `BenchmarkPage`, `ComparisonPage`, `HistoryPage`, `ReportsPage`, `ConnectionsPage`, and `SettingsPage` all match backend schemas in `src/types/benchmark.ts`.
- **`src/utils/queryTemplates.ts`**: Provides 5 equivalent SQL/HiveQL templates (`SELECT / Filter`, `Aggregation (COUNT/SUM/AVG)`, `GROUP BY + ORDER BY`, `Subquery`, `JOIN`) with dialect-appropriate syntax (e.g., `::numeric` in PostgreSQL vs `ROUND(AVG(...), 2)` in HiveQL; scalar subquery in PG vs `CROSS JOIN` in HiveQL).
- **Fixed Build/Lint Issues**: Added missing `@types/node` to `frontend/package.json`, added `"node"` to `tsconfig.json` `compilerOptions.types`, and replaced `__dirname` with `import.meta.dirname` in `vite.config.ts` so both `npm run lint` (`tsc --noEmit`) and `npm run build` (`vite build`) pass with zero errors and zero deprecation warnings.

---

## 4. Root Directory & Legacy Preview Files

- **Dual-copy observation**: Root `src/` is identical to `hiveql-rdbms-benchmark/frontend/src/`. Root `server.ts` proxies `/api` to FastAPI (`127.0.0.1:8001`) when FastAPI is running, and otherwise falls back to `server/previewApiRouter.ts`.
- **Warning on `server/previewApiRouter.ts`**: The preview fallback simulates `pg_loaded: true` / `hive_loaded: true` in memory and executes `python3` (unavailable on Windows) + an in-memory JS SQL engine (`csvSqlEngine.ts`). It was preserved per rule #2/#4 ("Do not remove existing working features / Preserve existing architecture"), while root `README.md`, `.env.example`, `requirements.txt`, `setup.bat`, `start.bat`, and `stop.bat` were updated/added so users always launch the real FastAPI + PostgreSQL + HiveServer2 stack.

---

## 5. Git, `.gitignore`, and Secrets Audit

- **Git Repository State**: `.git` does **not** exist in the project directory yet (`git status` -> `not a git repository`). No files are tracked or staged.
- **`.gitignore` Updated**: Excluded `.env`, `.env.*` (with `!.env.example` kept), `node_modules/`, `dist/`, `build/`, `coverage/`, `.venv/`, `venv/`, `backend/.venv/`, `__pycache__/`, `*.py[cod]`, `.pytest_cache/`, `*.log`, `logs/`, `hiveql-rdbms-benchmark/backend/logs/`, and `hiveql-rdbms-benchmark/data/uploads/`.
- **Credential Scan**: Inspected all non-ignored source, script, and config files. No real passwords, API keys, or tokens exist in tracked/shareable files. Both `.env.example` files contain placeholders only (`your_postgres_username`, `your_postgres_password`, `CHANGE_ME`).
