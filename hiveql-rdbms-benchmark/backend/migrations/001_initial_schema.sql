-- Initial PostgreSQL Schema Migration for HiveQL vs Traditional RDBMS Benchmark

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(80) UNIQUE NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    role VARCHAR(40) NOT NULL DEFAULT 'researcher',
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS database_connections (
    id SERIAL PRIMARY KEY,
    engine VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    host VARCHAR(255) NOT NULL,
    port INTEGER NOT NULL,
    database_name VARCHAR(120) NOT NULL,
    username VARCHAR(120) NOT NULL,
    auth_mode VARCHAR(32),
    hdfs_uri VARCHAR(255),
    hdfs_base_path VARCHAR(255),
    use_wsl BOOLEAN NOT NULL DEFAULT FALSE,
    wsl_distro VARCHAR(80),
    last_tested_at TIMESTAMPTZ,
    last_status VARCHAR(32) NOT NULL DEFAULT 'untested',
    last_error TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS datasets (
    id SERIAL PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    file_format VARCHAR(16) NOT NULL,
    file_path VARCHAR(512) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    row_count BIGINT NOT NULL,
    column_count INTEGER NOT NULL,
    columns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    validation_status VARCHAR(32) NOT NULL DEFAULT 'valid',
    validation_messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    pg_table_name VARCHAR(120),
    pg_loaded BOOLEAN NOT NULL DEFAULT FALSE,
    pg_loaded_at TIMESTAMPTZ,
    pg_row_count BIGINT,
    hive_table_name VARCHAR(120),
    hive_loaded BOOLEAN NOT NULL DEFAULT FALSE,
    hive_loaded_at TIMESTAMPTZ,
    hive_row_count BIGINT,
    hdfs_path VARCHAR(512),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS benchmark_configs (
    id SERIAL PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    dataset_id INTEGER REFERENCES datasets(id) ON DELETE SET NULL,
    query_category VARCHAR(80) NOT NULL,
    pg_query TEXT NOT NULL,
    hive_query TEXT NOT NULL,
    warmup_runs INTEGER NOT NULL DEFAULT 1,
    repetitions INTEGER NOT NULL DEFAULT 5,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS benchmark_runs (
    id SERIAL PRIMARY KEY,
    config_id INTEGER REFERENCES benchmark_configs(id) ON DELETE SET NULL,
    dataset_id INTEGER REFERENCES datasets(id) ON DELETE SET NULL,
    dataset_name VARCHAR(160) NOT NULL,
    dataset_rows BIGINT NOT NULL DEFAULT 0,
    dataset_size_bytes BIGINT NOT NULL DEFAULT 0,
    query_category VARCHAR(80) NOT NULL,
    pg_query TEXT NOT NULL,
    hive_query TEXT NOT NULL,
    warmup_runs INTEGER NOT NULL DEFAULT 1,
    repetitions INTEGER NOT NULL DEFAULT 5,
    status VARCHAR(32) NOT NULL,
    faster_engine VARCHAR(32) NOT NULL DEFAULT 'n/a',
    speedup_factor DOUBLE PRECISION,
    pg_avg_ms DOUBLE PRECISION,
    pg_min_ms DOUBLE PRECISION,
    pg_max_ms DOUBLE PRECISION,
    pg_median_ms DOUBLE PRECISION,
    pg_throughput_qps DOUBLE PRECISION,
    pg_rows_returned BIGINT,
    pg_status VARCHAR(32) NOT NULL DEFAULT 'skipped',
    pg_error TEXT,
    hive_avg_ms DOUBLE PRECISION,
    hive_min_ms DOUBLE PRECISION,
    hive_max_ms DOUBLE PRECISION,
    hive_median_ms DOUBLE PRECISION,
    hive_throughput_qps DOUBLE PRECISION,
    hive_rows_returned BIGINT,
    hive_status VARCHAR(32) NOT NULL DEFAULT 'skipped',
    hive_error TEXT,
    notes TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS query_execution_results (
    id SERIAL PRIMARY KEY,
    benchmark_run_id INTEGER NOT NULL REFERENCES benchmark_runs(id) ON DELETE CASCADE,
    engine VARCHAR(32) NOT NULL,
    iteration_number INTEGER NOT NULL,
    is_warmup BOOLEAN NOT NULL DEFAULT FALSE,
    execution_time_ms DOUBLE PRECISION NOT NULL,
    rows_returned BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL,
    error_message TEXT,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS performance_metrics (
    id SERIAL PRIMARY KEY,
    benchmark_run_id INTEGER NOT NULL REFERENCES benchmark_runs(id) ON DELETE CASCADE,
    engine VARCHAR(32) NOT NULL,
    metric_name VARCHAR(64) NOT NULL,
    metric_value DOUBLE PRECISION NOT NULL,
    unit VARCHAR(32) NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_query_exec_run_id ON query_execution_results(benchmark_run_id);
CREATE INDEX IF NOT EXISTS idx_perf_metrics_run_id ON performance_metrics(benchmark_run_id);
CREATE INDEX IF NOT EXISTS idx_benchmark_runs_started_at ON benchmark_runs(started_at DESC);
