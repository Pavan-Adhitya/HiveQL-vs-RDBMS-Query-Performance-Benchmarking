# HiveQL vs Traditional RDBMS Query Performance Comparison

A complete full-stack database benchmarking application built with **React + TypeScript + Tailwind CSS + Recharts** and **Python FastAPI + SQLAlchemy + Pandas + PyArrow**, comparing **PostgreSQL** against **Apache Hive (HiveQL on Hadoop HDFS)**.

## Key Features

- **Dashboard**: Real-time PostgreSQL and HiveServer2 connection diagnostics, dataset & execution counts, average latency KPIs, Recharts comparison graphs, and recent run logs.
- **Dataset Management**: Upload `.csv` and `.parquet` files, auto-detect column schemas and types (`Pandas` + `PyArrow`), validate records, preview top 50 rows, and bulk-load identical tables into PostgreSQL (`COPY FROM STDIN`) and Hive (`hdfs dfs -put` + `CREATE EXTERNAL TABLE`).
- **SQL & HiveQL Query Editor**: Dual syntax-highlighted editors with templates covering `SELECT`, `WHERE`, `COUNT`, `SUM`, `AVG`, `GROUP BY`, `ORDER BY`, `JOIN`, and subqueries.
- **Benchmark Engine**: Configurable warm-up runs and timed repetitions measured with Python `time.perf_counter()`, recording per-iteration timings and summary metrics in PostgreSQL.
- **Performance Comparison & History**: Average, min, max, median latency, throughput (QPS), faster engine identification, dataset-size scaling curves, and searchable run history.
- **Report Exports**: Download formatted **PDF**, **CSV**, and multi-sheet **Excel (`.xlsx`)** reports.

## Quick Start (Windows 10/11)

1. Run `setup.bat` to create the Python virtual environment, install backend & frontend dependencies, and generate sample datasets in `data/`.
2. Copy `.env.example` to `.env` (done automatically by `setup.bat`) and enter your PostgreSQL credentials.
3. Initialize PostgreSQL tables:
   ```bat
   backend\.venv\Scripts\python.exe scripts\init_postgres.py
   ```
4. Configure Hadoop HDFS + HiveServer2 (see `docs/WINDOWS_HIVE_SETUP.md`).
5. Launch both servers:
   ```bat
   start.bat
   ```
   - Frontend: `http://localhost:3000`
   - FastAPI Swagger Docs: `http://127.0.0.1:8001/docs`
6. Stop servers anytime with `stop.bat`.
