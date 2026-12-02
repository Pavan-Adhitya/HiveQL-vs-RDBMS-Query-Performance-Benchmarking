import React, { useEffect, useMemo, useState } from 'react';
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
import { RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import type { BenchmarkRunRecord, NavSection } from '../types/benchmark';
import { formatMs, formatNumber } from '../utils/formatters';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface ComparisonPageProps {
  onNavigate: (section: NavSection) => void;
}

export const ComparisonPage: React.FC<ComparisonPageProps> = ({ onNavigate }) => {
  const [runs, setRuns] = useState<BenchmarkRunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<number | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listBenchmarks();
      setRuns(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch benchmark metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
  }, []);

  const filteredRuns = useMemo(() => {
    if (selectedRunId === 'all') return runs;
    return runs.filter((r) => r.id === selectedRunId);
  }, [runs, selectedRunId]);

  const aggregateStats = useMemo(() => {
    const pgAvgs = filteredRuns.map((r) => r.pg_avg_ms).filter((v): v is number => v !== null);
    const hiveAvgs = filteredRuns.map((r) => r.hive_avg_ms).filter((v): v is number => v !== null);
    const pgMins = filteredRuns.map((r) => r.pg_min_ms).filter((v): v is number => v !== null);
    const pgMaxs = filteredRuns.map((r) => r.pg_max_ms).filter((v): v is number => v !== null);
    const pgMeds = filteredRuns.map((r) => r.pg_median_ms).filter((v): v is number => v !== null);
    const pgQps = filteredRuns.map((r) => r.pg_throughput_qps).filter((v): v is number => v !== null);

    const hiveMins = filteredRuns.map((r) => r.hive_min_ms).filter((v): v is number => v !== null);
    const hiveMaxs = filteredRuns.map((r) => r.hive_max_ms).filter((v): v is number => v !== null);
    const hiveMeds = filteredRuns.map((r) => r.hive_median_ms).filter((v): v is number => v !== null);
    const hiveQps = filteredRuns
      .map((r) => r.hive_throughput_qps)
      .filter((v): v is number => v !== null);

    const avg = (arr: number[]) =>
      arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

    const pgMean = avg(pgAvgs);
    const hiveMean = avg(hiveAvgs);

    let faster = 'Insufficient dual-engine data';
    let speedup: number | null = null;
    if (pgMean !== null && hiveMean !== null && pgMean > 0 && hiveMean > 0) {
      if (pgMean < hiveMean) {
        faster = 'PostgreSQL';
        speedup = hiveMean / pgMean;
      } else if (hiveMean < pgMean) {
        faster = 'Apache Hive';
        speedup = pgMean / hiveMean;
      } else {
        faster = 'Tie';
        speedup = 1;
      }
    }

    return {
      pg: {
        avg: pgMean,
        min: pgMins.length ? Math.min(...pgMins) : null,
        max: pgMaxs.length ? Math.max(...pgMaxs) : null,
        median: avg(pgMeds),
        throughput: avg(pgQps),
      },
      hive: {
        avg: hiveMean,
        min: hiveMins.length ? Math.min(...hiveMins) : null,
        max: hiveMaxs.length ? Math.max(...hiveMaxs) : null,
        median: avg(hiveMeds),
        throughput: avg(hiveQps),
      },
      faster,
      speedup,
    };
  }, [filteredRuns]);

  const barData = useMemo(
    () =>
      filteredRuns
        .slice(0, 12)
        .reverse()
        .map((r) => ({
          label: `#${r.id} ${r.query_category.split(' ')[0]}`,
          pg_avg_ms: r.pg_avg_ms,
          hive_avg_ms: r.hive_avg_ms,
          pg_median_ms: r.pg_median_ms,
          hive_median_ms: r.hive_median_ms,
        })),
    [filteredRuns]
  );

  const sizeChartData = useMemo(
    () =>
      [...runs]
        .sort((a, b) => a.dataset_rows - b.dataset_rows)
        .map((r) => ({
          rows: r.dataset_rows,
          dataset: r.dataset_name,
          pg_avg_ms: r.pg_avg_ms,
          hive_avg_ms: r.hive_avg_ms,
        })),
    [runs]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
            Performance Comparison Analytics
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Statistical breakdown of average, minimum, maximum, median latency, throughput (QPS), and dataset scaling.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <select
            value={selectedRunId}
            onChange={(e) =>
              setSelectedRunId(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="rounded-lg border border-slate-800 bg-[#0C1322] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Recorded Runs ({runs.length})</option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                Run #{r.id} · {r.dataset_name} ({r.query_category})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadRuns}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-800 bg-[#0C1322] text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <BackendOfflineBanner
          message={error}
          onRetry={loadRuns}
          onNavigate={onNavigate}
          retrying={loading}
        />
      )}

      {/* Comparative Summary Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-100">
            Statistical Engine Matrix
          </h2>
          <div className="text-xs text-slate-300">
            Faster Engine:{' '}
            <span className="font-semibold text-cyan-400">{aggregateStats.faster}</span>
            {aggregateStats.speedup ? (
              <span className="ml-1.5 font-mono tabular-nums text-slate-400">
                ({aggregateStats.speedup.toFixed(2)}x)
              </span>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 text-[11px] font-medium text-slate-400 bg-[#090F1C]">
                <th className="py-2.5 px-5">Metric</th>
                <th className="py-2.5 px-5 text-right text-sky-400">PostgreSQL</th>
                <th className="py-2.5 px-5 text-right text-amber-400">Apache Hive (HiveQL)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              <tr>
                <td className="py-3 px-5 text-slate-300">Average Execution Time</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-100">
                  {formatMs(aggregateStats.pg.avg)}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-100">
                  {formatMs(aggregateStats.hive.avg)}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 text-slate-300">Median Execution Time</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {formatMs(aggregateStats.pg.median)}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {formatMs(aggregateStats.hive.median)}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 text-slate-300">Minimum Execution Time</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {formatMs(aggregateStats.pg.min)}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {formatMs(aggregateStats.hive.min)}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 text-slate-300">Maximum Execution Time</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {formatMs(aggregateStats.pg.max)}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {formatMs(aggregateStats.hive.max)}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-5 text-slate-300">Throughput (Queries / Second)</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {aggregateStats.pg.throughput !== null
                    ? `${aggregateStats.pg.throughput.toFixed(2)} QPS`
                    : '—'}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-200">
                  {aggregateStats.hive.throughput !== null
                    ? `${aggregateStats.hive.throughput.toFixed(2)} QPS`
                    : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">
            PostgreSQL vs Hive Average Latency (ms)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">
            Direct side-by-side latency comparison across recent runs
          </p>
          {barData.length === 0 ? (
            <div className="h-64 flex items-center justify-center border border-dashed border-slate-800 rounded-lg text-xs text-slate-500">
              No benchmark runs recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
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
                  <Bar dataKey="pg_avg_ms" name="PostgreSQL Avg (ms)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="hive_avg_ms" name="Hive Avg (ms)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5">
          <h3 className="text-sm font-semibold text-slate-100">
            Dataset Size (Rows) vs Execution Time (ms)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">
            Shows how RDBMS vs distributed HiveQL scale with dataset volume
          </p>
          {sizeChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center border border-dashed border-slate-800 rounded-lg text-xs text-slate-500">
              Execute benchmarks on datasets of varying sizes to render scaling curves.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sizeChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis
                    dataKey="rows"
                    stroke="#94A3B8"
                    fontSize={11}
                    tickFormatter={(v) => formatNumber(Number(v))}
                  />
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
                  />
                  <Line
                    type="monotone"
                    dataKey="hive_avg_ms"
                    name="Apache Hive (ms)"
                    stroke="#F59E0B"
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
