# System Architecture

## Overview

The **HiveQL vs Traditional RDBMS Query Performance Comparison** platform evaluates query execution characteristics between a row-oriented relational engine (**PostgreSQL**) and a distributed data warehouse engine (**Apache Hive** running over **Hadoop HDFS**).

```
┌──────────────────────────────┐
│ React + Vite + TypeScript UI │  (Port 3000)
│ Tailwind CSS + Recharts      │
└──────────────┬───────────────┘
               │ HTTP /api/v1/* (Vite proxy -> 8001)
               ▼
┌──────────────────────────────┐
│ FastAPI REST Server (Python) │  (Port 8001)
│ Pandas + PyArrow + PyHive    │
│ ReportLab + OpenPyXL         │
└──┬───────────────────────┬───┘
   │ psycopg2/SQLAlchemy   │ Thrift (PyHive) + HDFS CLI
   ▼                       ▼
┌──────────────────┐   ┌───────────────────────────────┐
│ PostgreSQL       │   │ Apache HiveServer2 (Port 10000)│
│ - Metadata Store │   │ - Hive Metastore              │
│ - Target Tables  │   │ - Hadoop HDFS (Port 9000)     │
└──────────────────┘   └───────────────────────────────┘
```

## Benchmarking Methodology

1. **Equivalent Schema & Ingestion**: Uploaded `.csv` and `.parquet` datasets are parsed using `pandas` and `pyarrow`, validated for empty/corrupt columns, and ingested identically into both engines (`COPY FROM STDIN` for PostgreSQL; `hdfs dfs -put` + `CREATE EXTERNAL TABLE` for Hive).
2. **Warm-Up Phase**: Configurable `0–10` warm-up executions prime buffer caches / JVM containers before timing begins.
3. **Timed Repetitions**: Configurable `1–30` repetitions measured independently with Python `time.perf_counter()` (high-resolution monotonic clock).
4. **Statistical Aggregation**: Computes mean, minimum, maximum, median, throughput (queries/sec), faster engine identification, and relative speedup factor (`slow_avg / fast_avg`).
5. **Honest Error Handling**: If HiveServer2 or PostgreSQL is offline or a query errors, the system logs the exact driver exception and marks the run `partial` or `failed` without fabricating data.
