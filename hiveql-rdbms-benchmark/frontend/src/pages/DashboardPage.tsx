import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { ArrowRight, Database, Play, RefreshCw, UploadCloud } from 'lucide-react';
import { api } from '../services/api';
import type {
  DashboardSummaryResponse,
  NavSection,
  SystemHealthResponse,
} from '../types/benchmark';
import { formatMs, formatNumber, formatTimestamp } from '../utils/formatters';
import { StatusIndicator } from '../components/StatusIndicator';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface DashboardPageProps {
  health: SystemHealthResponse | null;
  healthError: string | null;
  onRefreshHealth: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  health,
  healthError,
  onRefreshHealth,
  onNavigate,
}) => {
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getDashboardSummary();
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, []);

  const handleRefreshAll = async () => {
    await Promise.all([onRefreshHealth(), loadSummary()]);
  };

  const categoryData = Array.isArray(summary?.category_comparison)
    ? summary.category_comparison
    : [];
  const sizeVsTimeData = Array.isArray(summary?.size_vs_time)
    ? summary.size_vs_time
    : [];
  const recentRuns = Array.isArray(summary?.recent_runs) ? summary.recent_runs : [];

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
            Performance Telemetry Overview
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Live metrics from PostgreSQL and Apache HiveServer2 query execution benchmarks.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-800 bg-[#0C1322] text-xs font-medium text-slate-200 hover:bg-slate-800/80 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('benchmark')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run Benchmark</span>
          </button>
        </div>
      </div>

      {(healthError || error) && (
        <BackendOfflineBanner
          message={healthError || error || 'Unable to reach FastAPI backend.'}
          onRetry={handleRefreshAll}
          onNavigate={onNavigate}
          retrying={loading}
        />
      )}

      {/* Top KPI Row - 4 columns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <div className="text-xs font-medium text-slate-400">Total Datasets</div>
          <div className="mt-2 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {loading ? '—' : formatNumber(summary?.total_datasets ?? 0)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            CSV &amp; Parquet datasets registered
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <div className="text-xs font-medium text-slate-400">Benchmark Executions</div>
          <div className="mt-2 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {loading ? '—' : formatNumber(summary?.total_benchmarks ?? 0)}
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-2 tabular-nums">
            <span>PG Wins: {summary?.pg_wins ?? 0}</span>
            <span aria-hidden="true">·</span>
            <span>Hive Wins: {summary?.hive_wins ?? 0}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <div className="text-xs font-medium text-slate-400">Avg PostgreSQL Latency</div>
          <div className="mt-2 text-2xl font-semibold text-sky-400 font-mono tabular-nums">
            {loading ? '—' : formatMs(summary?.pg_avg_ms)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Measured via Python perf_counter
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <div className="text-xs font-medium text-slate-400">Avg HiveQL Latency</div>
          <div className="mt-2 text-2xl font-semibold text-amber-400 font-mono tabular-nums">
            {loading ? '—' : formatMs(summary?.hive_avg_ms)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            HiveServer2 over HDFS storage
          </div>
        </div>
      </div>

      {/* Live Database Engine Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <Database className="w-4 h-4 text-sky-400 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-100">
                  PostgreSQL (Traditional RDBMS)
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                {health?.postgresql
                  ? `${health.postgresql.host}:${health.postgresql.port}/${health.postgresql.database}`
                  : 'Not queried yet'}
              </p>
            </div>
            <StatusIndicator
              variant={health?.postgresql?.connected ? 'success' : 'error'}
              label={health?.postgresql?.connected ? 'Connected' : 'Disconnected'}
            />
          </div>
          <div className="text-xs text-slate-400 border-t border-slate-800/80 pt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="truncate max-w-md">
              {health?.postgresql?.connected
                ? `${health.postgresql.server_version || 'PostgreSQL'} · ${formatMs(health.postgresql.latency_ms)}`
                : health?.postgresql?.error || healthError || 'Connection unverified'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="text-cyan-400 hover:text-cyan-300 font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Configure</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <Database className="w-4 h-4 text-amber-400 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Apache Hive (HiveServer2 + HDFS)
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                {health?.hive
                  ? `${health.hive.host}:${health.hive.port}/${health.hive.database} · ${health.hive.hdfs_uri || 'hdfs://'}`
                  : 'Not queried yet'}
              </p>
            </div>
            <StatusIndicator
              variant={health?.hive?.connected ? 'success' : 'error'}
              label={health?.hive?.connected ? 'Connected' : 'Disconnected'}
            />
          </div>
          <div className="text-xs text-slate-400 border-t border-slate-800/80 pt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="truncate max-w-md">
              {health?.hive?.connected
                ? `${health.hive.server_version || 'HiveServer2'} · ${formatMs(health.hive.latency_ms)}`
                : health?.hive?.error || healthError || 'Connection unverified'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="text-cyan-400 hover:text-cyan-300 font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Configure</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Execution Time by Query Category (ms)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Lower values indicate faster average query completion
              </p>
            </div>
          </div>

          {categoryData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-slate-800 rounded-lg p-6">
              <p className="text-sm font-medium text-slate-300">No benchmark telemetry yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Upload a dataset, load it into PostgreSQL or Hive, and run your first benchmark to view category comparisons.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('datasets')}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Upload Dataset</span>
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1120',
                      borderColor: '#1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="pg_avg_ms" name="PostgreSQL (ms)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="hive_avg_ms" name="Apache Hive (ms)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Dataset Row Count vs Execution Time
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Scaling behavior across measured dataset sizes
              </p>
            </div>
          </div>

          {sizeVsTimeData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-slate-800 rounded-lg p-6">
              <p className="text-sm font-medium text-slate-300">No scaling curve available</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Recorded runs across datasets will automatically plot row count against execution latency.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sizeVsTimeData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="dataset_rows" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1120',
                      borderColor: '#1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="pg_avg_ms"
                    name="PostgreSQL (ms)"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="hive_avg_ms"
                    name="Apache Hive (ms)"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Benchmark History */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/90 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Recent Benchmark Executions</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Latest timed comparisons stored in PostgreSQL metadata
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <span>View Full History</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentRuns.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-400">
              No benchmark runs recorded in the database yet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-[11px] font-medium text-slate-400 bg-[#090F1C]">
                  <th className="py-2.5 px-4">Run</th>
                  <th className="py-2.5 px-4">Dataset</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">PostgreSQL Avg</th>
                  <th className="py-2.5 px-4 text-right">HiveQL Avg</th>
                  <th className="py-2.5 px-4">Faster Engine</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Executed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {recentRuns.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-300">#{run.id}</td>
                    <td className="py-3 px-4 text-slate-200 font-medium">
                      <div>{run.dataset_name}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {formatNumber(run.dataset_rows)} rows
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300">{run.query_category}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-300">
                      {formatMs(run.pg_avg_ms)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300">
                      {formatMs(run.hive_avg_ms)}
                    </td>
                    <td className="py-3 px-4 text-slate-200 capitalize">
                      {run.faster_engine === 'n/a' ? '—' : run.faster_engine}
                      {run.speedup_factor ? (
                        <span className="text-slate-400 font-mono tabular-nums ml-1">
                          ({run.speedup_factor.toFixed(2)}x)
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator
                        variant={
                          run.status === 'completed'
                            ? 'success'
                            : run.status === 'partial'
                              ? 'warning'
                              : 'error'
                        }
                        label={
                          run.status === 'completed'
                            ? 'Completed'
                            : run.status === 'partial'
                              ? 'Partial'
                              : 'Failed'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {formatTimestamp(run.started_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
