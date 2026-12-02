from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field


class ConnectionStatusOut(BaseModel):
    engine: Literal["postgresql", "hive"]
    connected: bool
    host: str
    port: int
    database: str
    username: str
    auth_mode: str | None = None
    hdfs_uri: str | None = None
    hdfs_base_path: str | None = None
    use_wsl: bool = False
    wsl_distro: str | None = None
    has_password: bool = False
    latency_ms: float | None = None
    server_version: str | None = None
    error: str | None = None
    last_tested_at: str | None = None


class SystemHealthOut(BaseModel):
    backend_status: Literal["online"] = "online"
    metadata_db_ready: bool
    metadata_db_error: str | None = None
    postgresql: ConnectionStatusOut
    hive: ConnectionStatusOut
    timestamp: str


class PostgresConnectionIn(BaseModel):
    host: str = Field(..., min_length=1, max_length=255)
    port: int = Field(..., ge=1, le=65535)
    database: str = Field(..., min_length=1, max_length=120)
    username: str = Field(..., min_length=1, max_length=120)
    password: str | None = None


class HiveConnectionIn(BaseModel):
    host: str = Field(..., min_length=1, max_length=255)
    port: int = Field(..., ge=1, le=65535)
    database: str = Field(..., min_length=1, max_length=120)
    username: str = Field(..., min_length=1, max_length=120)
    password: str | None = None
    auth_mode: str = Field(default="NONE", max_length=32)
    hdfs_uri: str = Field(default="hdfs://localhost:9000", max_length=255)
    hdfs_base_path: str = Field(default="/user/hive/benchmark_data", max_length=255)
    use_wsl: bool = False
    wsl_distro: str = Field(default="Ubuntu", max_length=80)


class ColumnSchemaOut(BaseModel):
    original_name: str
    sql_name: str
    inferred_type: Literal["integer", "float", "boolean", "datetime", "string"]
    pg_type: str
    hive_type: str
    null_count: int
    non_null_count: int
    sample_values: list[str]


class DatasetOut(BaseModel):
    id: int
    name: str
    original_filename: str
    file_format: Literal["csv", "parquet"]
    file_size_bytes: int
    row_count: int
    column_count: int
    columns: list[ColumnSchemaOut]
    validation_status: Literal["valid", "warnings", "invalid"]
    validation_messages: list[str]
    pg_table_name: str | None = None
    pg_loaded: bool
    pg_loaded_at: datetime | None = None
    pg_row_count: int | None = None
    hive_table_name: str | None = None
    hive_loaded: bool
    hive_loaded_at: datetime | None = None
    hive_row_count: int | None = None
    hdfs_path: str | None = None
    created_at: datetime


class DatasetPreviewOut(BaseModel):
    dataset: DatasetOut
    columns: list[str]
    rows: list[dict[str, Any]]
    preview_count: int


class DatasetLoadIn(BaseModel):
    load_postgresql: bool = True
    load_hive: bool = True
    table_name: str | None = None


class EngineLoadResultOut(BaseModel):
    attempted: bool
    success: bool
    table_name: str | None = None
    hdfs_path: str | None = None
    rows_loaded: int = 0
    duration_ms: float | None = None
    error: str | None = None


class DatasetLoadOut(BaseModel):
    dataset: DatasetOut
    postgresql_result: EngineLoadResultOut
    hive_result: EngineLoadResultOut


class QueryExecuteIn(BaseModel):
    engine: Literal["postgresql", "hive"]
    query: str = Field(..., min_length=1)
    limit: int = Field(default=500, ge=1, le=5000)


class QueryExecuteOut(BaseModel):
    engine: Literal["postgresql", "hive"]
    status: Literal["success", "error"]
    execution_time_ms: float
    rows_returned: int
    columns: list[str]
    rows: list[dict[str, Any]]
    truncated: bool
    error: str | None = None
    executed_at: str


class BenchmarkRunIn(BaseModel):
    dataset_id: int | None = None
    query_category: str = Field(default="Custom", min_length=1, max_length=80)
    pg_query: str = Field(..., min_length=1)
    hive_query: str = Field(..., min_length=1)
    warmup_runs: int = Field(default=1, ge=0, le=10)
    repetitions: int = Field(default=5, ge=1, le=30)
    run_postgresql: bool = True
    run_hive: bool = True
    notes: str | None = None


class IterationTimingOut(BaseModel):
    id: int
    engine: Literal["postgresql", "hive"]
    iteration_number: int
    is_warmup: bool
    execution_time_ms: float
    rows_returned: int
    status: Literal["success", "error"]
    error_message: str | None = None
    executed_at: datetime


class BenchmarkRunOut(BaseModel):
    id: int
    dataset_id: int | None = None
    dataset_name: str
    dataset_rows: int
    dataset_size_bytes: int
    query_category: str
    pg_query: str
    hive_query: str
    warmup_runs: int
    repetitions: int
    status: Literal["completed", "partial", "failed"]
    faster_engine: Literal["postgresql", "hive", "tie", "n/a"]
    speedup_factor: float | None = None
    pg_avg_ms: float | None = None
    pg_min_ms: float | None = None
    pg_max_ms: float | None = None
    pg_median_ms: float | None = None
    pg_throughput_qps: float | None = None
    pg_rows_returned: int | None = None
    pg_status: str
    pg_error: str | None = None
    hive_avg_ms: float | None = None
    hive_min_ms: float | None = None
    hive_max_ms: float | None = None
    hive_median_ms: float | None = None
    hive_throughput_qps: float | None = None
    hive_rows_returned: int | None = None
    hive_status: str
    hive_error: str | None = None
    notes: str | None = None
    started_at: datetime
    completed_at: datetime | None = None
    iterations: list[IterationTimingOut] | None = None


class DashboardSummaryOut(BaseModel):
    total_datasets: int
    total_benchmarks: int
    pg_avg_ms: float | None = None
    hive_avg_ms: float | None = None
    pg_wins: int
    hive_wins: int
    recent_runs: list[BenchmarkRunOut]
    size_vs_time: list[dict[str, Any]]
    category_comparison: list[dict[str, Any]]
