import React, { useEffect, useState } from 'react';
import { Eye, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { api } from '../services/api';
import type { BenchmarkRunRecord, NavSection } from '../types/benchmark';
import { formatMs, formatNumber, formatTimestamp } from '../utils/formatters';
import { StatusIndicator } from '../components/StatusIndicator';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface HistoryPageProps {
  onNavigate: (section: NavSection) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ onNavigate }) => {
  const [runs, setRuns] = useState<BenchmarkRunRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [winnerFilter, setWinnerFilter] = useState('all');

  const [detailRun, setDetailRun] = useState<BenchmarkRunRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadRuns = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listBenchmarks({
        search: search.trim() || undefined,
        category: categoryFilter,
        status: statusFilter,
        faster_engine: winnerFilter,
      });
      setRuns(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch benchmark history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
  }, [categoryFilter, statusFilter, winnerFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadRuns();
  };

  const handleOpenDetail = async (runId: number) => {
    setDetailLoading(true);
    try {
      const full = await api.getBenchmarkDetail(runId);
      setDetailRun(full);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load run details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDelete = async (runId: number) => {
    try {
      await api.deleteBenchmark(runId);
      if (detailRun?.id === runId) setDetailRun(null);
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete benchmark run.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
            Benchmark History
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Search, filter, and inspect full iteration-level logs of past PostgreSQL vs HiveQL executions.
          </p>
        </div>
        <button
          type="button"
          onClick={loadRuns}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-800 bg-[#0C1322] text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <BackendOfflineBanner
          message={error}
          onRetry={loadRuns}
          onNavigate={onNavigate}
          retrying={loading}
        />
      )}

      {/* Search & Filter Toolbar */}
      <form
        onSubmit={handleSearchSubmit}
        className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-4 grid grid-cols-1 md:grid-cols-12 gap-3"
      >
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dataset, SQL query, or notes..."
            className="w-full rounded-lg border border-slate-800 bg-[#070B14] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Categories</option>
            <option value="SELECT / Filter">SELECT / Filter</option>
            <option value="Aggregation (COUNT/SUM/AVG)">Aggregation (COUNT/SUM/AVG)</option>
            <option value="GROUP BY + ORDER BY">GROUP BY + ORDER BY</option>
            <option value="Subquery">Subquery</option>
            <option value="JOIN">JOIN</option>
            <option value="Custom">Custom</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="partial">Partial</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        <div className="md:col-span-2 flex gap-2">
          <select
            value={winnerFilter}
            onChange={(e) => setWinnerFilter(e.target.value)}
            className="flex-1 rounded-lg border border-slate-800 bg-[#070B14] px-2.5 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Winners</option>
            <option value="postgresql">PostgreSQL</option>
            <option value="hive">Hive</option>
          </select>
          <button
            type="submit"
            className="px-3 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 whitespace-nowrap"
          >
            Filter
          </button>
        </div>
      </form>

      {/* Runs Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] overflow-hidden">
        {runs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No matching benchmark executions found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-[11px] font-medium text-slate-400 bg-[#090F1C]">
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-4">Dataset</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">PG Avg</th>
                  <th className="py-2.5 px-4 text-right">Hive Avg</th>
                  <th className="py-2.5 px-4">Winner</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {runs.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-300">#{run.id}</td>
                    <td className="py-3 px-4 text-slate-100 font-medium">
                      <div>{run.dataset_name}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {formatNumber(run.dataset_rows)} rows · {run.repetitions} reps
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300">{run.query_category}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-300">
                      {formatMs(run.pg_avg_ms)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300">
                      {formatMs(run.hive_avg_ms)}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-200">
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
                        label={run.status}
                      />
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {formatTimestamp(run.started_at)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleOpenDetail(run.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800 mr-2"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete run ${run.id}`}
                        onClick={() => void handleDelete(run.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detailed Inspection Modal */}
      {(detailRun || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[88vh] rounded-xl border border-slate-800 bg-[#0C1322] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  {detailLoading ? 'Loading Run Details...' : `Benchmark Run #${detailRun?.id}`}
                </h2>
                {detailRun && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    {detailRun.dataset_name} · {detailRun.query_category} ·{' '}
                    {formatTimestamp(detailRun.started_at)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailRun(null)}
                className="p-1.5 text-slate-400 hover:text-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailRun && (
              <div className="p-6 overflow-y-auto space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 space-y-2">
                    <div className="text-xs font-semibold text-sky-400">PostgreSQL Query</div>
                    <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap break-words">
                      {detailRun.pg_query}
                    </pre>
                    {detailRun.pg_error && (
                      <div className="text-xs text-rose-300 font-mono pt-2 border-t border-slate-800">
                        Error: {detailRun.pg_error}
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 space-y-2">
                    <div className="text-xs font-semibold text-amber-400">Apache HiveQL Query</div>
                    <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap break-words">
                      {detailRun.hive_query}
                    </pre>
                    {detailRun.hive_error && (
                      <div className="text-xs text-rose-300 font-mono pt-2 border-t border-slate-800">
                        Error: {detailRun.hive_error}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">
                    Per-Iteration Execution Log
                  </h3>
                  <div className="rounded-lg border border-slate-800 bg-[#070B14] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                          <th className="py-2 px-3">Engine</th>
                          <th className="py-2 px-3">Phase</th>
                          <th className="py-2 px-3">Iteration</th>
                          <th className="py-2 px-3 text-right">Time (ms)</th>
                          <th className="py-2 px-3 text-right">Rows</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                        {(detailRun.iterations ?? []).map((it, i) => (
                          <tr key={i}>
                            <td className="py-2 px-3 capitalize text-slate-200">{it.engine}</td>
                            <td className="py-2 px-3 text-slate-400">
                              {it.is_warmup ? 'Warm-up' : 'Measured'}
                            </td>
                            <td className="py-2 px-3 tabular-nums text-slate-300">
                              #{it.iteration_number}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-100">
                              {it.execution_time_ms.toFixed(3)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-300">
                              {formatNumber(it.rows_returned)}
                            </td>
                            <td className="py-2 px-3">
                              <StatusIndicator
                                variant={it.status === 'success' ? 'success' : 'error'}
                                label={it.status}
                              />
                            </td>
                            <td className="py-2 px-3 text-rose-300 max-w-xs truncate">
                              {it.error_message || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
