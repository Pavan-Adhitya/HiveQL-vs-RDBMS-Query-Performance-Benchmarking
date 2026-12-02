import type {
  BenchmarkExecutePayload,
  BenchmarkRunRecord,
  ConnectionStatusInfo,
  DashboardSummaryResponse,
  DatasetLoadResponse,
  DatasetPreviewResponse,
  DatasetRecord,
  EngineType,
  HiveConnectionUpdate,
  PostgresConnectionUpdate,
  QueryExecutionResponse,
  SystemHealthResponse,
} from '../types/benchmark';

const API_BASE_KEY = 'hivebench_api_base_url';

export class ApiClientError extends Error {
  status: number;
  isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export function getConfiguredApiBase(): string {
  try {
    const saved = window.localStorage.getItem(API_BASE_KEY);
    if (saved && saved.trim().length > 0) {
      const clean = saved.trim().replace(/\/+$/, '');
      if (
        (clean === 'http://localhost:3000' || clean === 'http://127.0.0.1:3000') &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
      ) {
        window.localStorage.removeItem(API_BASE_KEY);
        return '';
      }
      return clean;
    }
  } catch {
    // Ignore storage access errors
  }
  return '';
}

export function setConfiguredApiBase(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (!clean) {
      window.localStorage.removeItem(API_BASE_KEY);
    } else {
      window.localStorage.setItem(API_BASE_KEY, clean);
    }
  } catch {
    // Ignore storage access errors
  }
}

function buildUrl(path: string): string {
  const base = getConfiguredApiBase();
  return `${base}/api/v1${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = buildUrl(path);
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    const target = getConfiguredApiBase() || 'http://127.0.0.1:8001 (via /api proxy)';
    throw new ApiClientError(
      `FastAPI backend unreachable at ${target}. Run start.bat locally or enter your local FastAPI URL (e.g. http://localhost:8001) in Settings.`,
      0,
      true
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let detail = `Request failed with HTTP ${res.status}`;
    if (contentType.includes('application/json')) {
      try {
        const body = await res.json();
        if (typeof body?.detail === 'string') {
          detail = body.detail;
        } else if (typeof body?.error === 'string') {
          detail = body.error;
        } else if (body?.detail) {
          detail = JSON.stringify(body.detail);
        }
      } catch {
        // Fallback to HTTP status message
      }
    } else {
      try {
        const txt = await res.text();
        if (txt && !txt.trim().startsWith('<!')) {
          detail = txt.slice(0, 300);
        } else if (res.status === 500 || res.status === 502 || res.status === 504 || res.status === 404) {
          const target = getConfiguredApiBase() || 'http://127.0.0.1:8001';
          detail = `FastAPI backend is not running at ${target} (HTTP ${res.status}). Start it locally with start.bat or configure your FastAPI URL in Settings.`;
        }
      } catch {
        // Ignore
      }
    }
    throw new ApiClientError(detail, res.status, res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504);
  }

  if (!contentType.includes('application/json')) {
    throw new ApiClientError(
      'Unexpected non-JSON response from API endpoint. Verify the FastAPI Backend Base URL in Settings.',
      res.status,
      true
    );
  }

  return (await res.json()) as T;
}

export const api = {
  // Health & Dashboard
  getHealth(): Promise<SystemHealthResponse> {
    return request<SystemHealthResponse>('/health');
  },

  getDashboardSummary(): Promise<DashboardSummaryResponse> {
    return request<DashboardSummaryResponse>('/dashboard/summary');
  },

  // Connections
  getConnections(): Promise<{ postgresql: ConnectionStatusInfo; hive: ConnectionStatusInfo }> {
    return request<{ postgresql: ConnectionStatusInfo; hive: ConnectionStatusInfo }>('/connections');
  },

  updatePostgresConnection(payload: PostgresConnectionUpdate): Promise<ConnectionStatusInfo> {
    return request<ConnectionStatusInfo>('/connections/postgresql', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  testPostgresConnection(): Promise<ConnectionStatusInfo> {
    return request<ConnectionStatusInfo>('/connections/postgresql/test', {
      method: 'POST',
    });
  },

  updateHiveConnection(payload: HiveConnectionUpdate): Promise<ConnectionStatusInfo> {
    return request<ConnectionStatusInfo>('/connections/hive', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  testHiveConnection(): Promise<ConnectionStatusInfo> {
    return request<ConnectionStatusInfo>('/connections/hive/test', {
      method: 'POST',
    });
  },

  // Datasets
  listDatasets(): Promise<DatasetRecord[]> {
    return request<DatasetRecord[]>('/datasets');
  },

  uploadDataset(file: File, datasetName?: string): Promise<DatasetRecord> {
    const form = new FormData();
    form.append('file', file);
    if (datasetName && datasetName.trim()) {
      form.append('name', datasetName.trim());
    }
    return request<DatasetRecord>('/datasets/upload', {
      method: 'POST',
      body: form,
    });
  },

  previewDataset(datasetId: number, limit = 50): Promise<DatasetPreviewResponse> {
    return request<DatasetPreviewResponse>(`/datasets/${datasetId}/preview?limit=${limit}`);
  },

  loadDataset(
    datasetId: number,
    options: { load_postgresql: boolean; load_hive: boolean; table_name?: string }
  ): Promise<DatasetLoadResponse> {
    return request<DatasetLoadResponse>(`/datasets/${datasetId}/load`, {
      method: 'POST',
      body: JSON.stringify(options),
    });
  },

  deleteDataset(datasetId: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/datasets/${datasetId}`, {
      method: 'DELETE',
    });
  },

  // Query Execution
  executeQuery(engine: EngineType, query: string, limit = 500): Promise<QueryExecutionResponse> {
    return request<QueryExecutionResponse>('/queries/execute', {
      method: 'POST',
      body: JSON.stringify({ engine, query, limit }),
    });
  },

  // Benchmarks
  runBenchmark(payload: BenchmarkExecutePayload): Promise<BenchmarkRunRecord> {
    return request<BenchmarkRunRecord>('/benchmarks/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listBenchmarks(params?: {
    search?: string;
    category?: string;
    status?: string;
    faster_engine?: string;
  }): Promise<BenchmarkRunRecord[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.faster_engine && params.faster_engine !== 'all') {
      qs.set('faster_engine', params.faster_engine);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<BenchmarkRunRecord[]>(`/benchmarks${suffix}`);
  },

  getBenchmarkDetail(runId: number): Promise<BenchmarkRunRecord> {
    return request<BenchmarkRunRecord>(`/benchmarks/${runId}`);
  },

  deleteBenchmark(runId: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/benchmarks/${runId}`, {
      method: 'DELETE',
    });
  },

  // Reports
  getReportDownloadUrl(runId: number | 'all', format: 'pdf' | 'csv' | 'xlsx'): string {
    return buildUrl(`/reports/${runId}/${format}`);
  },

  async downloadReport(runId: number | 'all', format: 'pdf' | 'csv' | 'xlsx'): Promise<void> {
    const url = buildUrl(`/reports/${runId}/${format}`);
    const res = await fetch(url);
    if (!res.ok) {
      let msg = `Report download failed (HTTP ${res.status})`;
      try {
        const body = await res.json();
        if (body?.detail) msg = body.detail;
      } catch {
        // Ignore
      }
      throw new ApiClientError(msg, res.status);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    const ext = format === 'xlsx' ? 'xlsx' : format;
    a.download = `benchmark_report_${runId}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
  },
};
