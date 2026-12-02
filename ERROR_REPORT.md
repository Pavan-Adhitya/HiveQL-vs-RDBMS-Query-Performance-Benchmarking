# Error Report — Identified Issues & Resolutions

**Report Date:** 2026-12-02  
**Project:** HiveQL vs Traditional RDBMS Query Performance Comparison

---

## Summary Table

| ID | Severity | Component | Issue Description | Status |
| :--- | :--- | :--- | :--- | :--- |
| **ERR-01** | **Critical** | `hiveql-rdbms-benchmark/backend/requirements.txt` | Missing `thrift-sasl==0.4.3`; `pyhive.hive.connect(..., auth="NONE")` raised `ModuleNotFoundError: No module named 'thrift_sasl'`. | **Fixed** |
| **ERR-02** | **High** | `hiveql-rdbms-benchmark/backend/app/services/report_service.py` | Unescaped XML characters (`<`, `>`, `&`) inside SQL/HiveQL strings passed to ReportLab `Paragraph()` crash single-run PDF exports (`SAXParseException`). | **Fixed** |
| **ERR-03** | **High** | `hiveql-rdbms-benchmark/frontend/package.json`, `tsconfig.json`, `vite.config.ts` | Missing `@types/node` caused `npm run lint` (`tsc --noEmit`) to fail with 14 TypeScript errors; `__dirname` triggered Vite 8 native loader warning. | **Fixed** |
| **ERR-04** | **Medium** | `hiveql-rdbms-benchmark/backend/app/services/dataset_service.py`, `routes.py` | `resolve_safe_upload_path()` used string prefix matching (`startswith`) and `routes.py` persisted absolute local paths (`C:\Users\...`) into PostgreSQL `datasets.file_path`. | **Fixed** |
| **ERR-05** | **Medium** | `hiveql-rdbms-benchmark/backend/app/api/routes.py` | `load_dataset_into_engines` could throw unhandled 500 if uploaded file was missing; `PUT /connections/*` did not persist connection status to `database_connections`. | **Fixed** |
| **ERR-06** | **Medium** | `.gitignore` | Missing exclusions for Python `.venv/`, `backend/.venv/`, `__pycache__/`, `.pytest_cache/`, `logs/`, and `data/uploads/`. | **Fixed** |
| **ERR-07** | **Medium** | Root `README.md`, `.env.example`, `requirements.txt`, `*.bat`, `docs/ARCHITECTURE.md` | Root `README.md` & `.env.example` were leftover AI Studio `GEMINI_API_KEY` templates; `ARCHITECTURE.md` referenced port `8000` instead of `8001`; no root `setup.bat`/`start.bat`/`stop.bat`. | **Fixed** |
| **ERR-08** | **Environment Blocker** | Local PostgreSQL 18 (`localhost:5432`) | PostgreSQL 18 service is running and reachable, but `.env` has placeholder `POSTGRES_PASSWORD=CHANGE_ME`, causing `FATAL: password authentication failed for user "postgres"`. | **Open (User Config Required)** |
| **ERR-09** | **Environment Blocker** | Local Apache HiveServer2 & Hadoop HDFS | Neither WSL2 Ubuntu, Docker, Hadoop HDFS (`9000`), nor HiveServer2 (`10000`) is installed/running on this Windows host. | **Open (Infrastructure Required)** |
| **ERR-10** | **Low / Legacy** | `server/previewApiRouter.ts` | Legacy AI Studio preview router invokes `python3` (missing on Windows) and simulates PG/Hive loading in memory when FastAPI is offline. | **Preserved & Documented** |

---

## Detailed Findings & Fixes

### ERR-01: Missing `thrift-sasl` dependency for PyHive
- **Observed Error:**
  ```text
  File "...\pyhive\hive.py", line 242, in __init__
      import thrift_sasl
  ModuleNotFoundError: No module named 'thrift_sasl'
  ```
- **Cause:** `requirements.txt` listed `pyhive==0.7.0`, `thrift==0.21.0`, and `pure-sasl==0.6.2`, omitting `thrift-sasl` required by PyHive for `NONE` / `LDAP` / `CUSTOM` / `KERBEROS` auth modes.
- **Fix:** Added `thrift-sasl==0.4.3` to `hiveql-rdbms-benchmark/backend/requirements.txt` and installed it in `backend/.venv`. Re-tested `hive.connect(..., auth="NONE")`, which now properly reaches Thrift transport and reports `TTransportException: Could not connect to any of [('127.0.0.1', 10000)]` when HiveServer2 is offline.

### ERR-02: Unescaped SQL operators in ReportLab PDF export
- **Cause:** `build_pdf_report()` in `report_service.py` passed `r.pg_query.replace("\n", "<br/>")` directly to `reportlab.platypus.Paragraph()`, which parses XML markup. Queries containing `<`, `<=`, `<>`, or `&` trigger XML parser failures.
- **Fix:** Imported `html.escape` and wrapped `r.pg_query` and `r.hive_query` with `escape(...).replace("\n", "<br/>")`. Verified with a test query containing `<`, `<>`, and `&`.

### ERR-03: Frontend TypeScript lint failure & Vite 8 warning
- **Observed Error:** `npm run lint` failed with 14 `TS2307`/`TS2339`/`TS2304`/`TS2591` errors in `vite.config.ts` (`fs`, `http`, `path`, `IncomingMessage`, `__dirname`, `process`).
- **Fix:** Added `"@types/node": "^22.14.0"` to `hiveql-rdbms-benchmark/frontend/package.json`, added `"node"` to `compilerOptions.types` in `tsconfig.json`, and updated `vite.config.ts` to use `import.meta.dirname`. Re-ran `npm install`, `npm run lint`, and `npm run build` — all passed with 0 errors.

### ERR-04 & ERR-05: Path handling, portability, and route resilience
- **Fix:**
  - Updated `resolve_safe_upload_path()` and `save_and_inspect_upload()` in `dataset_service.py` to use `Path.is_relative_to()` and resolve relative filenames against `UPLOAD_DIR`.
  - Updated `routes.py` (`upload_dataset`) to store `dest_path.name` instead of full absolute paths.
  - Added explicit HTTP 404/400 handling in `load_dataset_into_engines()` and connection record persistence in `PUT /connections/postgresql` and `PUT /connections/hive`.
  - Updated `config.py` and `scripts/init_postgres.py` to also inspect root `.env` as fallback.

### ERR-06 & ERR-07: Git hygiene, portability, and documentation alignment
- **Fix:** Updated root `.gitignore`, `.env.example`, `README.md`, `requirements.txt`, `setup.bat`, `start.bat`, `stop.bat`, and `hiveql-rdbms-benchmark/docs/ARCHITECTURE.md` (port `8000` -> `8001`).

### ERR-08 & ERR-09: Remaining Environment Blockers (Not Code Bugs)
- PostgreSQL 18 (`postgresql-x64-18`) requires the user's real password in `hiveql-rdbms-benchmark/.env` (`POSTGRES_PASSWORD`).
- Apache HiveServer2 & Hadoop HDFS are not installed on this machine (WSL2 is not installed).
