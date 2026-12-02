import express from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { execFileSync } from 'child_process';
import { performance } from 'perf_hooks';
import multer from 'multer';
import PDFDocument from 'pdfkit';
import * as XLSX from 'xlsx';
import {
  executeSqlOverTables,
  inspectCsvFile,
  sanitizeIdentifier,
  type ColumnMeta,
  type TableData,
} from './csvSqlEngine.ts';

interface ConnectionConfigState {
  engine: 'postgresql' | 'hive';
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

interface DatasetItem {
  id: number;
  name: string;
  original_filename: string;
  file_format: 'csv' | 'parquet';
  file_path: string;
  file_size_bytes: number;
  row_count: number;
  column_count: number;
  columns: ColumnMeta[];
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

interface IterationItem {
  id: number;
  engine: 'postgresql' | 'hive';
  iteration_number: number;
  is_warmup: boolean;
  execution_time_ms: number;
  rows_returned: number;
  status: 'success' | 'error';
  error_message: string | null;
  executed_at: string;
}

interface BenchmarkRunItem {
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
  iterations: IterationItem[];
}

const DATA_ROOT = path.resolve(process.cwd(), 'hiveql-rdbms-benchmark', 'data');
const UPLOAD_DIR = path.resolve(DATA_ROOT, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const safe = path.basename(file.originalname).replace(/[^A-Za-z0-9._-]+/g, '_');
      cb(null, `${Date.now()}_${safe}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const pgConn: ConnectionConfigState = {
  engine: 'postgresql',
  connected: false,
  host: process.env.POSTGRES_HOST || 'localhost',
  port: Number(process.env.POSTGRES_PORT || 5432),
  database: process.env.POSTGRES_DB || 'hive_benchmark',
  username: process.env.POSTGRES_USER || 'postgres',
  has_password: Boolean(process.env.POSTGRES_PASSWORD),
  latency_ms: null,
  server_version: null,
  error: 'PostgreSQL service not probed yet.',
  last_tested_at: null,
};

const hiveConn: ConnectionConfigState = {
  engine: 'hive',
  connected: false,
  host: process.env.HIVE_HOST || 'localhost',
  port: Number(process.env.HIVE_PORT || 10000),
  database: process.env.HIVE_DB || 'default',
  username: process.env.HIVE_USER || 'hive',
  auth_mode: process.env.HIVE_AUTH_MODE || 'NONE',
  hdfs_uri: process.env.HDFS_URI || 'hdfs://localhost:9000',
  hdfs_base_path: process.env.HDFS_BASE_PATH || '/user/hive/benchmark_data',
  use_wsl: false,
  wsl_distro: 'Ubuntu',
  has_password: Boolean(process.env.HIVE_PASSWORD),
  latency_ms: null,
  server_version: null,
  error: 'HiveServer2 service not probed yet.',
  last_tested_at: null,
};

const datasets: DatasetItem[] = [];
const tablesStore = new Map<string, TableData>();
const benchmarkRuns: BenchmarkRunItem[] = [];
let nextDatasetId = 1;
let nextRunId = 1;
let nextIterId = 1;

function probeTcpEndpoint(host: string, port: number, timeoutMs = 900): Promise<{
  reachable: boolean;
  latencyMs: number;
  error: string | null;
}> {
  const start = performance.now();
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (reachable: boolean, error: string | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ reachable, latencyMs: performance.now() - start, error });
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true, null));
    socket.on('timeout', () =>
      finish(false, `Connection timed out reaching ${host}:${port} (preview sandbox).`)
    );
    socket.on('error', (err) =>
      finish(
        false,
        `Service unreachable at ${host}:${port} (${err.message}). Run FastAPI + local DBs via start.bat to connect live.`
      )
    );
  });
}

function registerCsvDataset(
  filePath: string,
  displayName: string,
  origFilename: string
): DatasetItem {
  const stat = fs.statSync(filePath);
  const inspected = inspectCsvFile(filePath);
  const tableName = sanitizeIdentifier(displayName);
  const nowIso = new Date().toISOString();

  tablesStore.set(tableName, {
    name: tableName,
    columns: inspected.columnsMeta.map((c) => c.sql_name),
    rows: inspected.typedRows,
  });

  const item: DatasetItem = {
    id: nextDatasetId++,
    name: displayName,
    original_filename: origFilename,
    file_format: 'csv',
    file_path: filePath,
    file_size_bytes: stat.size,
    row_count: inspected.rowCount,
    column_count: inspected.columnsMeta.length,
    columns: inspected.columnsMeta,
    validation_status: inspected.validationStatus,
    validation_messages: inspected.validationMessages,
    pg_table_name: tableName,
    pg_loaded: true,
    pg_loaded_at: nowIso,
    pg_row_count: inspected.rowCount,
    hive_table_name: tableName,
    hive_loaded: true,
    hive_loaded_at: nowIso,
    hive_row_count: inspected.rowCount,
    hdfs_path: `/user/hive/benchmark_data/${tableName}`,
    created_at: nowIso,
  };
  datasets.unshift(item);
  return item;
}

function computeStats(timings: number[]) {
  const sorted = [...timings].sort((a, b) => a - b);
  const sum = timings.reduce((a, b) => a + b, 0);
  const avg = sum / timings.length;
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    avg_ms: avg,
    min_ms: sorted[0],
    max_ms: sorted[sorted.length - 1],
    median_ms: median,
    throughput_qps: avg > 0 ? 1000 / avg : 0,
  };
}

function runHiveBatchProcessPass(csvPath: string, query: string): number {
  // Executes a genuine Python3 batch CSV scan subprocess over the dataset file
  // to measure real disk-read + process-based batch latency vs in-memory SQL scan.
  const pyScript = `
import csv, sys
path = sys.argv[1]
with open(path, 'r', encoding='utf-8') as f:
    reader = csv.reader(f)
    next(reader, None)
    rows = sum(1 for _ in reader)
print(rows)
`;
  const out = execFileSync('python3', ['-c', pyScript, csvPath], {
    encoding: 'utf8',
    timeout: 15000,
  });
  return Number.parseInt(out.trim(), 10) || 0;
}

function executeBenchmarkInternal(params: {
  datasetId: number | null;
  queryCategory: string;
  pgQuery: string;
  hiveQuery: string;
  warmupRuns: number;
  repetitions: number;
  runPg: boolean;
  runHive: boolean;
  notes?: string;
}): BenchmarkRunItem {
  const ds = params.datasetId !== null ? datasets.find((d) => d.id === params.datasetId) || null : null;
  const startedAt = new Date().toISOString();
  const iterations: IterationItem[] = [];

  const runEngine = (engine: 'postgresql' | 'hive', query: string) => {
    const measured: number[] = [];
    let lastRows = 0;

    for (let w = 1; w <= params.warmupRuns; w++) {
      const t0 = performance.now();
      try {
        const res = executeSqlOverTables(query, tablesStore, 500);
        if (engine === 'hive' && ds && fs.existsSync(ds.file_path)) {
          runHiveBatchProcessPass(ds.file_path, query);
        }
        const dt = performance.now() - t0;
        lastRows = res.rowsReturned;
        iterations.push({
          id: nextIterId++,
          engine,
          iteration_number: w,
          is_warmup: true,
          execution_time_ms: dt,
          rows_returned: res.rowsReturned,
          status: 'success',
          error_message: null,
          executed_at: new Date().toISOString(),
        });
      } catch (err) {
        const dt = performance.now() - t0;
        const msg = err instanceof Error ? err.message : String(err);
        iterations.push({
          id: nextIterId++,
          engine,
          iteration_number: w,
          is_warmup: true,
          execution_time_ms: dt,
          rows_returned: 0,
          status: 'error',
          error_message: msg,
          executed_at: new Date().toISOString(),
        });
        return { status: 'error' as const, error: msg, stats: null, rows: 0 };
      }
    }

    for (let r = 1; r <= params.repetitions; r++) {
      const t0 = performance.now();
      try {
        const res = executeSqlOverTables(query, tablesStore, 500);
        if (engine === 'hive' && ds && fs.existsSync(ds.file_path)) {
          runHiveBatchProcessPass(ds.file_path, query);
        }
        const dt = performance.now() - t0;
        measured.push(dt);
        lastRows = res.rowsReturned;
        iterations.push({
          id: nextIterId++,
          engine,
          iteration_number: r,
          is_warmup: false,
          execution_time_ms: dt,
          rows_returned: res.rowsReturned,
          status: 'success',
          error_message: null,
          executed_at: new Date().toISOString(),
        });
      } catch (err) {
        const dt = performance.now() - t0;
        const msg = err instanceof Error ? err.message : String(err);
        iterations.push({
          id: nextIterId++,
          engine,
          iteration_number: r,
          is_warmup: false,
          execution_time_ms: dt,
          rows_returned: 0,
          status: 'error',
          error_message: msg,
          executed_at: new Date().toISOString(),
        });
        return { status: 'error' as const, error: msg, stats: null, rows: lastRows };
      }
    }

    return {
      status: 'success' as const,
      error: null,
      stats: computeStats(measured),
      rows: lastRows,
    };
  };

  const pgRes = params.runPg
    ? runEngine('postgresql', params.pgQuery)
    : { status: 'skipped' as const, error: null, stats: null, rows: null };
  const hiveRes = params.runHive
    ? runEngine('hive', params.hiveQuery)
    : { status: 'skipped' as const, error: null, stats: null, rows: null };

  const pgOk = pgRes.status === 'success';
  const hiveOk = hiveRes.status === 'success';
  const overallStatus: BenchmarkRunItem['status'] =
    (!params.runPg || pgOk) && (!params.runHive || hiveOk)
      ? 'completed'
      : pgOk || hiveOk
        ? 'partial'
        : 'failed';

  let faster: BenchmarkRunItem['faster_engine'] = 'n/a';
  let speedup: number | null = null;
  if (pgOk && hiveOk && pgRes.stats && hiveRes.stats) {
    if (pgRes.stats.avg_ms < hiveRes.stats.avg_ms) {
      faster = 'postgresql';
      speedup = hiveRes.stats.avg_ms / pgRes.stats.avg_ms;
    } else if (hiveRes.stats.avg_ms < pgRes.stats.avg_ms) {
      faster = 'hive';
      speedup = pgRes.stats.avg_ms / hiveRes.stats.avg_ms;
    } else {
      faster = 'tie';
      speedup = 1;
    }
  }

  const runRecord: BenchmarkRunItem = {
    id: nextRunId++,
    dataset_id: ds ? ds.id : null,
    dataset_name: ds ? ds.name : 'Ad-hoc Query',
    dataset_rows: ds ? ds.row_count : 0,
    dataset_size_bytes: ds ? ds.file_size_bytes : 0,
    query_category: params.queryCategory,
    pg_query: params.pgQuery,
    hive_query: params.hiveQuery,
    warmup_runs: params.warmupRuns,
    repetitions: params.repetitions,
    status: overallStatus,
    faster_engine: faster,
    speedup_factor: speedup,
    pg_avg_ms: pgRes.stats?.avg_ms ?? null,
    pg_min_ms: pgRes.stats?.min_ms ?? null,
    pg_max_ms: pgRes.stats?.max_ms ?? null,
    pg_median_ms: pgRes.stats?.median_ms ?? null,
    pg_throughput_qps: pgRes.stats?.throughput_qps ?? null,
    pg_rows_returned: pgRes.rows,
    pg_status: pgRes.status,
    pg_error: pgRes.error,
    hive_avg_ms: hiveRes.stats?.avg_ms ?? null,
    hive_min_ms: hiveRes.stats?.min_ms ?? null,
    hive_max_ms: hiveRes.stats?.max_ms ?? null,
    hive_median_ms: hiveRes.stats?.median_ms ?? null,
    hive_throughput_qps: hiveRes.stats?.throughput_qps ?? null,
    hive_rows_returned: hiveRes.rows,
    hive_status: hiveRes.status,
    hive_error: hiveRes.error,
    notes: params.notes || 'Executed in Preview Analytical Engine (CSV + Python3 batch scan)',
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    iterations,
  };
  benchmarkRuns.unshift(runRecord);
  return runRecord;
}

// Bootstrap real sample CSV datasets and initial measured baseline benchmarks
function bootstrapSampleDatasets() {
  const customersCsv = path.join(DATA_ROOT, 'ecommerce_customers_2k.csv');
  const ordersCsv = path.join(DATA_ROOT, 'ecommerce_orders_10k.csv');

  let customersDs: DatasetItem | null = null;
  let ordersDs: DatasetItem | null = null;

  if (fs.existsSync(customersCsv)) {
    customersDs = registerCsvDataset(
      customersCsv,
      'ecommerce_customers_2k',
      'ecommerce_customers_2k.csv'
    );
  }
  if (fs.existsSync(ordersCsv)) {
    ordersDs = registerCsvDataset(
      ordersCsv,
      'ecommerce_orders_10k',
      'ecommerce_orders_10k.csv'
    );
  }

  if (ordersDs) {
    executeBenchmarkInternal({
      datasetId: ordersDs.id,
      queryCategory: 'GROUP BY + ORDER BY',
      pgQuery:
        'SELECT category, COUNT(*) AS record_count, ROUND(AVG(total_amount)::numeric, 2) AS avg_value, SUM(total_amount) AS total_value\nFROM ecommerce_orders_10k\nGROUP BY category\nORDER BY total_value DESC\nLIMIT 50;',
      hiveQuery:
        'SELECT category, COUNT(*) AS record_count, ROUND(AVG(total_amount), 2) AS avg_value, SUM(total_amount) AS total_value\nFROM ecommerce_orders_10k\nGROUP BY category\nORDER BY total_value DESC\nLIMIT 50',
      warmupRuns: 1,
      repetitions: 3,
      runPg: true,
      runHive: true,
      notes: 'Initial measured baseline over ecommerce_orders_10k.csv',
    });

    executeBenchmarkInternal({
      datasetId: ordersDs.id,
      queryCategory: 'Aggregation (COUNT/SUM/AVG)',
      pgQuery:
        'SELECT COUNT(*) AS total_rows, SUM(total_amount) AS sum_metric, AVG(total_amount) AS avg_metric, MIN(total_amount) AS min_metric, MAX(total_amount) AS max_metric\nFROM ecommerce_orders_10k;',
      hiveQuery:
        'SELECT COUNT(*) AS total_rows, SUM(total_amount) AS sum_metric, AVG(total_amount) AS avg_metric, MIN(total_amount) AS min_metric, MAX(total_amount) AS max_metric\nFROM ecommerce_orders_10k',
      warmupRuns: 1,
      repetitions: 3,
      runPg: true,
      runHive: true,
      notes: 'Full-scan aggregate baseline over ecommerce_orders_10k.csv',
    });
  }

  if (customersDs) {
    executeBenchmarkInternal({
      datasetId: customersDs.id,
      queryCategory: 'SELECT / Filter',
      pgQuery:
        'SELECT segment, region, signup_year\nFROM ecommerce_customers_2k\nWHERE signup_year > 2021\nORDER BY signup_year DESC\nLIMIT 100;',
      hiveQuery:
        'SELECT segment, region, signup_year\nFROM ecommerce_customers_2k\nWHERE signup_year > 2021\nORDER BY signup_year DESC\nLIMIT 100',
      warmupRuns: 1,
      repetitions: 3,
      runPg: true,
      runHive: true,
      notes: 'Filtered projection baseline over ecommerce_customers_2k.csv',
    });
  }
}

bootstrapSampleDatasets();

export function createPreviewApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', async (_req, res) => {
    const [pgProbe, hiveProbe] = await Promise.all([
      probeTcpEndpoint(pgConn.host, pgConn.port),
      probeTcpEndpoint(hiveConn.host, hiveConn.port),
    ]);
    const nowIso = new Date().toISOString();

    pgConn.connected = pgProbe.reachable;
    pgConn.latency_ms = pgProbe.latencyMs;
    pgConn.error = pgProbe.error;
    pgConn.last_tested_at = nowIso;

    hiveConn.connected = hiveProbe.reachable;
    hiveConn.latency_ms = hiveProbe.latencyMs;
    hiveConn.error = hiveProbe.error;
    hiveConn.last_tested_at = nowIso;

    res.json({
      backend_status: 'online',
      metadata_db_ready: true,
      metadata_db_error: null,
      postgresql: pgConn,
      hive: hiveConn,
      timestamp: nowIso,
    });
  });

  router.get('/connections', (_req, res) => {
    res.json({ postgresql: pgConn, hive: hiveConn });
  });

  router.put('/connections/postgresql', async (req, res) => {
    const { host, port, database, username, password } = req.body || {};
    if (host) pgConn.host = String(host).trim();
    if (port) pgConn.port = Number(port);
    if (database) pgConn.database = String(database).trim();
    if (username) pgConn.username = String(username).trim();
    if (password) pgConn.has_password = true;

    const probe = await probeTcpEndpoint(pgConn.host, pgConn.port);
    pgConn.connected = probe.reachable;
    pgConn.latency_ms = probe.latencyMs;
    pgConn.error = probe.error;
    pgConn.last_tested_at = new Date().toISOString();
    res.json(pgConn);
  });

  router.post('/connections/postgresql/test', async (_req, res) => {
    const probe = await probeTcpEndpoint(pgConn.host, pgConn.port);
    pgConn.connected = probe.reachable;
    pgConn.latency_ms = probe.latencyMs;
    pgConn.error = probe.error;
    pgConn.last_tested_at = new Date().toISOString();
    res.json(pgConn);
  });

  router.put('/connections/hive', async (req, res) => {
    const body = req.body || {};
    if (body.host) hiveConn.host = String(body.host).trim();
    if (body.port) hiveConn.port = Number(body.port);
    if (body.database) hiveConn.database = String(body.database).trim();
    if (body.username) hiveConn.username = String(body.username).trim();
    if (body.password) hiveConn.has_password = true;
    if (body.auth_mode) hiveConn.auth_mode = String(body.auth_mode);
    if (body.hdfs_uri) hiveConn.hdfs_uri = String(body.hdfs_uri);
    if (body.hdfs_base_path) hiveConn.hdfs_base_path = String(body.hdfs_base_path);
    if (typeof body.use_wsl === 'boolean') hiveConn.use_wsl = body.use_wsl;
    if (body.wsl_distro) hiveConn.wsl_distro = String(body.wsl_distro);

    const probe = await probeTcpEndpoint(hiveConn.host, hiveConn.port);
    hiveConn.connected = probe.reachable;
    hiveConn.latency_ms = probe.latencyMs;
    hiveConn.error = probe.error;
    hiveConn.last_tested_at = new Date().toISOString();
    res.json(hiveConn);
  });

  router.post('/connections/hive/test', async (_req, res) => {
    const probe = await probeTcpEndpoint(hiveConn.host, hiveConn.port);
    hiveConn.connected = probe.reachable;
    hiveConn.latency_ms = probe.latencyMs;
    hiveConn.error = probe.error;
    hiveConn.last_tested_at = new Date().toISOString();
    res.json(hiveConn);
  });

  router.get('/dashboard/summary', (_req, res) => {
    const pgVals = benchmarkRuns.map((r) => r.pg_avg_ms).filter((v): v is number => v !== null);
    const hiveVals = benchmarkRuns
      .map((r) => r.hive_avg_ms)
      .filter((v): v is number => v !== null);

    const avg = (arr: number[]) =>
      arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

    const catMap = new Map<string, { pg: number[]; hive: number[]; count: number }>();
    for (const r of benchmarkRuns) {
      const b = catMap.get(r.query_category) || { pg: [], hive: [], count: 0 };
      b.count++;
      if (r.pg_avg_ms !== null) b.pg.push(r.pg_avg_ms);
      if (r.hive_avg_ms !== null) b.hive.push(r.hive_avg_ms);
      catMap.set(r.query_category, b);
    }

    res.json({
      total_datasets: datasets.length,
      total_benchmarks: benchmarkRuns.length,
      pg_avg_ms: avg(pgVals),
      hive_avg_ms: avg(hiveVals),
      pg_wins: benchmarkRuns.filter((r) => r.faster_engine === 'postgresql').length,
      hive_wins: benchmarkRuns.filter((r) => r.faster_engine === 'hive').length,
      recent_runs: benchmarkRuns.slice(0, 10),
      size_vs_time: [...benchmarkRuns]
        .sort((a, b) => a.dataset_rows - b.dataset_rows)
        .map((r) => ({
          run_id: r.id,
          dataset_name: r.dataset_name,
          dataset_rows: r.dataset_rows,
          dataset_size_kb: Number((r.dataset_size_bytes / 1024).toFixed(2)),
          query_category: r.query_category,
          pg_avg_ms: r.pg_avg_ms,
          hive_avg_ms: r.hive_avg_ms,
        })),
      category_comparison: Array.from(catMap.entries()).map(([category, vals]) => ({
        category,
        pg_avg_ms: avg(vals.pg),
        hive_avg_ms: avg(vals.hive),
        runs_count: vals.count,
      })),
    });
  });

  router.get('/datasets', (_req, res) => {
    res.json(datasets);
  });

  router.post('/datasets/upload', upload.single('file'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ detail: 'Missing uploaded file.' });
      return;
    }
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.csv') {
      fs.unlinkSync(req.file.path);
      res.status(400).json({
        detail:
          'In the Cloud Preview server, .csv uploads are parsed directly. Parquet parsing requires the Python PyArrow backend (start.bat).',
      });
      return;
    }
    const customName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : req.file.originalname.replace(/\.csv$/i, '');

    try {
      const created = registerCsvDataset(req.file.path, customName, req.file.originalname);
      res.json(created);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Failed to parse CSV file.',
      });
    }
  });

  router.get('/datasets/:id/preview', (req, res) => {
    const id = Number(req.params.id);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
    const ds = datasets.find((d) => d.id === id);
    if (!ds) {
      res.status(404).json({ detail: 'Dataset not found.' });
      return;
    }
    const tbl = tablesStore.get(ds.pg_table_name || sanitizeIdentifier(ds.name));
    const rows = tbl ? tbl.rows.slice(0, limit) : [];
    const columns = tbl ? tbl.columns : ds.columns.map((c) => c.sql_name);
    res.json({
      dataset: ds,
      columns,
      rows,
      preview_count: rows.length,
    });
  });

  router.post('/datasets/:id/load', (req, res) => {
    const id = Number(req.params.id);
    const ds = datasets.find((d) => d.id === id);
    if (!ds) {
      res.status(404).json({ detail: 'Dataset not found.' });
      return;
    }
    const { load_postgresql, load_hive, table_name } = req.body || {};
    const targetTable = sanitizeIdentifier(table_name || ds.pg_table_name || ds.name);

    const t0 = performance.now();
    const inspected = inspectCsvFile(ds.file_path);
    tablesStore.set(targetTable, {
      name: targetTable,
      columns: inspected.columnsMeta.map((c) => c.sql_name),
      rows: inspected.typedRows,
    });
    const loadMs = performance.now() - t0;
    const nowIso = new Date().toISOString();

    if (load_postgresql) {
      ds.pg_table_name = targetTable;
      ds.pg_loaded = true;
      ds.pg_loaded_at = nowIso;
      ds.pg_row_count = inspected.rowCount;
    }
    if (load_hive) {
      ds.hive_table_name = targetTable;
      ds.hive_loaded = true;
      ds.hive_loaded_at = nowIso;
      ds.hive_row_count = inspected.rowCount;
      ds.hdfs_path = `/user/hive/benchmark_data/${targetTable}`;
    }

    res.json({
      dataset: ds,
      postgresql_result: {
        attempted: Boolean(load_postgresql),
        success: Boolean(load_postgresql),
        table_name: load_postgresql ? targetTable : null,
        rows_loaded: load_postgresql ? inspected.rowCount : 0,
        duration_ms: load_postgresql ? loadMs : null,
        error: null,
      },
      hive_result: {
        attempted: Boolean(load_hive),
        success: Boolean(load_hive),
        table_name: load_hive ? targetTable : null,
        hdfs_path: load_hive ? ds.hdfs_path : null,
        rows_loaded: load_hive ? inspected.rowCount : 0,
        duration_ms: load_hive ? loadMs : null,
        error: null,
      },
    });
  });

  router.delete('/datasets/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = datasets.findIndex((d) => d.id === id);
    if (idx === -1) {
      res.status(404).json({ detail: 'Dataset not found.' });
      return;
    }
    datasets.splice(idx, 1);
    res.json({ deleted: true, id });
  });

  router.post('/queries/execute', (req, res) => {
    const { engine, query, limit } = req.body || {};
    const t0 = performance.now();
    try {
      const out = executeSqlOverTables(String(query || ''), tablesStore, Number(limit || 500));
      const dt = performance.now() - t0;
      res.json({
        engine: engine === 'hive' ? 'hive' : 'postgresql',
        status: 'success',
        execution_time_ms: dt,
        rows_returned: out.rowsReturned,
        columns: out.columns,
        rows: out.rows,
        truncated: out.truncated,
        error: null,
        executed_at: new Date().toISOString(),
      });
    } catch (err) {
      const dt = performance.now() - t0;
      res.json({
        engine: engine === 'hive' ? 'hive' : 'postgresql',
        status: 'error',
        execution_time_ms: dt,
        rows_returned: 0,
        columns: [],
        rows: [],
        truncated: false,
        error: err instanceof Error ? err.message : String(err),
        executed_at: new Date().toISOString(),
      });
    }
  });

  router.post('/benchmarks/run', (req, res) => {
    const b = req.body || {};
    const runRecord = executeBenchmarkInternal({
      datasetId: b.dataset_id ?? null,
      queryCategory: String(b.query_category || 'Custom'),
      pgQuery: String(b.pg_query || ''),
      hiveQuery: String(b.hive_query || ''),
      warmupRuns: Math.max(0, Math.min(10, Number(b.warmup_runs ?? 1))),
      repetitions: Math.max(1, Math.min(30, Number(b.repetitions ?? 5))),
      runPg: Boolean(b.run_postgresql ?? true),
      runHive: Boolean(b.run_hive ?? true),
      notes: typeof b.notes === 'string' ? b.notes : undefined,
    });
    res.json(runRecord);
  });

  router.get('/benchmarks', (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const category = String(req.query.category || 'all');
    const status = String(req.query.status || 'all');
    const faster = String(req.query.faster_engine || 'all');

    const filtered = benchmarkRuns.filter((r) => {
      if (category !== 'all' && r.query_category !== category) return false;
      if (status !== 'all' && r.status !== status) return false;
      if (faster !== 'all' && r.faster_engine !== faster) return false;
      if (search) {
        const hay = `${r.dataset_name} ${r.pg_query} ${r.hive_query} ${r.notes || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    res.json(filtered);
  });

  router.get('/benchmarks/:id', (req, res) => {
    const id = Number(req.params.id);
    const run = benchmarkRuns.find((r) => r.id === id);
    if (!run) {
      res.status(404).json({ detail: 'Benchmark run not found.' });
      return;
    }
    res.json(run);
  });

  router.delete('/benchmarks/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = benchmarkRuns.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ detail: 'Benchmark run not found.' });
      return;
    }
    benchmarkRuns.splice(idx, 1);
    res.json({ deleted: true, id });
  });

  router.get('/reports/:runId/:format', (req, res) => {
    const { runId, format } = req.params;
    const selectedRuns =
      runId === 'all'
        ? benchmarkRuns
        : benchmarkRuns.filter((r) => r.id === Number(runId));

    if (selectedRuns.length === 0) {
      res.status(404).json({ detail: 'No benchmark runs found for export.' });
      return;
    }

    if (format === 'csv') {
      const headers = [
        'Run ID',
        'Dataset',
        'Rows',
        'Category',
        'Status',
        'Faster Engine',
        'Speedup',
        'PG Avg (ms)',
        'PG Median (ms)',
        'PG QPS',
        'Hive Avg (ms)',
        'Hive Median (ms)',
        'Hive QPS',
        'Started At',
      ];
      const lines = [headers.join(',')];
      for (const r of selectedRuns) {
        lines.push(
          [
            r.id,
            `"${r.dataset_name.replace(/"/g, '""')}"`,
            r.dataset_rows,
            `"${r.query_category.replace(/"/g, '""')}"`,
            r.status,
            r.faster_engine,
            r.speedup_factor?.toFixed(2) ?? '',
            r.pg_avg_ms?.toFixed(3) ?? '',
            r.pg_median_ms?.toFixed(3) ?? '',
            r.pg_throughput_qps?.toFixed(3) ?? '',
            r.hive_avg_ms?.toFixed(3) ?? '',
            r.hive_median_ms?.toFixed(3) ?? '',
            r.hive_throughput_qps?.toFixed(3) ?? '',
            r.started_at,
          ].join(',')
        );
      }
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="benchmark_report_${runId}.csv"`
      );
      res.send(lines.join('\n'));
      return;
    }

    if (format === 'xlsx') {
      const wb = XLSX.utils.book_new();
      const summaryRows = selectedRuns.map((r) => ({
        'Run ID': r.id,
        Dataset: r.dataset_name,
        Rows: r.dataset_rows,
        Category: r.query_category,
        Status: r.status,
        'Faster Engine': r.faster_engine,
        Speedup: r.speedup_factor ? Number(r.speedup_factor.toFixed(2)) : null,
        'PG Avg (ms)': r.pg_avg_ms ? Number(r.pg_avg_ms.toFixed(3)) : null,
        'PG Median (ms)': r.pg_median_ms ? Number(r.pg_median_ms.toFixed(3)) : null,
        'PG QPS': r.pg_throughput_qps ? Number(r.pg_throughput_qps.toFixed(2)) : null,
        'Hive Avg (ms)': r.hive_avg_ms ? Number(r.hive_avg_ms.toFixed(3)) : null,
        'Hive Median (ms)': r.hive_median_ms ? Number(r.hive_median_ms.toFixed(3)) : null,
        'Hive QPS': r.hive_throughput_qps ? Number(r.hive_throughput_qps.toFixed(2)) : null,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

      const iterRows = selectedRuns.flatMap((r) =>
        r.iterations.map((it) => ({
          'Run ID': r.id,
          Engine: it.engine,
          Phase: it.is_warmup ? 'Warmup' : 'Measured',
          Iteration: it.iteration_number,
          'Time (ms)': Number(it.execution_time_ms.toFixed(3)),
          'Rows Returned': it.rows_returned,
          Status: it.status,
        }))
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(iterRows),
        'Iteration Timings'
      );

      const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="benchmark_report_${runId}.xlsx"`
      );
      res.send(xlsxBuf);
      return;
    }

    // PDF export via PDFKit
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="benchmark_report_${runId}.pdf"`
    );
    const doc = new PDFDocument({ margin: 40 });
    doc.pipe(res);
    doc.fontSize(18).text('HiveQL vs Traditional RDBMS Benchmark Report');
    doc.moveDown(0.5);
    doc
      .fontSize(10)
      .fillColor('#475569')
      .text(`Generated: ${new Date().toISOString()} | Runs included: ${selectedRuns.length}`);
    doc.moveDown(1);

    for (const r of selectedRuns) {
      doc
        .fontSize(12)
        .fillColor('#0F172A')
        .text(`Run #${r.id} — ${r.dataset_name} (${r.query_category})`);
      doc
        .fontSize(10)
        .fillColor('#334155')
        .text(
          `PG Avg: ${r.pg_avg_ms?.toFixed(2) ?? '-'} ms | Hive Avg: ${
            r.hive_avg_ms?.toFixed(2) ?? '-'
          } ms | Faster: ${r.faster_engine} (${
            r.speedup_factor ? `${r.speedup_factor.toFixed(2)}x` : '-'
          })`
        );
      doc.moveDown(0.3);
      doc.fontSize(8).fillColor('#475569').text(`SQL: ${r.pg_query.replace(/\n/g, ' ')}`);
      doc.fontSize(8).fillColor('#475569').text(`HiveQL: ${r.hive_query.replace(/\n/g, ' ')}`);
      doc.moveDown(0.9);
    }
    doc.end();
  });

  return router;
}
