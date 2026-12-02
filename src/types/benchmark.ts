export type NavSection =
  | 'dashboard'
  | 'datasets'
  | 'query-editor'
  | 'benchmark'
  | 'comparison'
  | 'history'
  | 'reports'
  | 'connections'
  | 'settings';

export type EngineType = 'postgresql' | 'hive';

export interface ConnectionStatusInfo {
  engine: EngineType;
  connected: boolean;
  host: string;
  port: number;
  database: string;
  username: string;
  auth_mode?: string;
  hdfs_uri?: string;
  hdfs_base_path?: string;
  use_wsl?: boolean;
  wsl_distro?: string;
  has_password: boolean;
  latency_ms: number | null;
  server_version: string | null;
  error: string | null;
  last_tested_at: string | null;
}

export interface SystemHealthResponse {
  backend_status: 'online';
  metadata_db_ready: boolean;
  metadata_db_error: string | null;
  postgresql: ConnectionStatusInfo;
  hive: ConnectionStatusInfo;
  timestamp: string;
}

export interface ColumnSchema {
  original_name: string;
  sql_name: string;
  inferred_type: 'integer' | 'float' | 'boolean' | 'datetime' | 'string';
  pg_type: string;
  hive_type: string;
  null_count: number;
  non_null_count: number;
  sample_values: string[];
}

export interface DatasetRecord {
  id: number;
  name: string;
  original_filename: string;
  file_format: 'csv' | 'parquet';
  file_size_bytes: number;
  row_count: number;
  column_count: number;
  columns: ColumnSchema[];
  validation_status: 'valid' | 'warnings' | 'invalid';
  validation_messages: string[];
  pg_table_name: string | null;
  pg_loaded: boolean;
  pg_loaded_at: string | null;
  pg_row_count: number | null;
  hive_table_name: string | null;
  hive_loaded: boolean;
  hive_loaded_at: string | null;
  hive_row_count: number | null;
  hdfs_path: string | null;
  created_at: string;
}

export interface DatasetPreviewResponse {
  dataset: DatasetRecord;
  columns: string[];
  rows: Record<string, unknown>[];
  preview_count: number;
}

export interface DatasetLoadResponse {
  dataset: DatasetRecord;
  postgresql_result: {
    attempted: boolean;
    success: boolean;
    table_name: string | null;
    rows_loaded: number;
    duration_ms: number | null;
    error: string | null;
  };
  hive_result: {
    attempted: boolean;
    success: boolean;
    table_name: string | null;
    hdfs_path: string | null;
    rows_loaded: number;
    duration_ms: number | null;
    error: string | null;
  };
}

export interface QueryExecutionResponse {
  engine: EngineType;
  status: 'success' | 'error';
  execution_time_ms: number;
  rows_returned: number;
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
  error: string | null;
  executed_at: string;
}

export interface IterationTiming {
  id?: number;
  engine: EngineType;
  iteration_number: number;
  is_warmup: boolean;
  execution_time_ms: number;
  rows_returned: number;
  status: 'success' | 'error';
  error_message: string | null;
  executed_at: string;
}

export interface BenchmarkRunRecord {
  id: number;
  dataset_id: number | null;
  dataset_name: string;
  dataset_rows: number;
  dataset_size_bytes: number;
  query_category: string;
  pg_query: string;
  hive_query: string;
  warmup_runs: number;
  repetitions: number;
  status: 'completed' | 'partial' | 'failed';
  faster_engine: 'postgresql' | 'hive' | 'tie' | 'n/a';
  speedup_factor: number | null;
  pg_avg_ms: number | null;
  pg_min_ms: number | null;
  pg_max_ms: number | null;
  pg_median_ms: number | null;
  pg_throughput_qps: number | null;
  pg_rows_returned: number | null;
  pg_status: 'success' | 'error' | 'skipped';
  pg_error: string | null;
  hive_avg_ms: number | null;
  hive_min_ms: number | null;
  hive_max_ms: number | null;
  hive_median_ms: number | null;
  hive_throughput_qps: number | null;
  hive_rows_returned: number | null;
  hive_status: 'success' | 'error' | 'skipped';
  hive_error: string | null;
  notes: string | null;
  started_at: string;
  completed_at: string | null;
  iterations?: IterationTiming[];
}

export interface DashboardSummaryResponse {
  total_datasets: number;
  total_benchmarks: number;
  pg_avg_ms: number | null;
  hive_avg_ms: number | null;
  pg_wins: number;
  hive_wins: number;
  recent_runs: BenchmarkRunRecord[];
  size_vs_time: Array<{
    run_id: number;
    dataset_name: string;
    dataset_rows: number;
    dataset_size_kb: number;
    query_category: string;
    pg_avg_ms: number | null;
    hive_avg_ms: number | null;
  }>;
  category_comparison: Array<{
    category: string;
    pg_avg_ms: number | null;
    hive_avg_ms: number | null;
    runs_count: number;
  }>;
}

export interface PostgresConnectionUpdate {
  host: string;
  port: number;
  database: string;
  username: string;
  password?: string;
}

export interface HiveConnectionUpdate {
  host: string;
  port: number;
  database: string;
  username: string;
  password?: string;
  auth_mode: string;
  hdfs_uri: string;
  hdfs_base_path: string;
  use_wsl: boolean;
  wsl_distro: string;
}

export interface BenchmarkExecutePayload {
  dataset_id: number | null;
  query_category: string;
  pg_query: string;
  hive_query: string;
  warmup_runs: number;
  repetitions: number;
  run_postgresql: boolean;
  run_hive: boolean;
  notes?: string;
}
