import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Gauge, Play } from 'lucide-react';
import { api } from '../services/api';
import type { BenchmarkRunRecord, DatasetRecord, NavSection } from '../types/benchmark';
import { QUERY_TEMPLATES, resolveColumnsForDataset } from '../utils/queryTemplates';
import { formatMs, formatNumber } from '../utils/formatters';
import { SqlCodeEditor } from '../components/SqlCodeEditor';
import { StatusIndicator } from '../components/StatusIndicator';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface BenchmarkPageProps {
  onNavigate: (section: NavSection) => void;
  defaultWarmup: number;
  defaultRepetitions: number;
}

export const BenchmarkPage: React.FC<BenchmarkPageProps> = ({
  onNavigate,
  defaultWarmup,
  defaultRepetitions,
}) => {
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [datasetId, setDatasetId] = useState<number | ''>('');
  const [queryCategory, setQueryCategory] = useState(QUERY_TEMPLATES[2].category);
  const [pgQuery, setPgQuery] = useState('');
  const [hiveQuery, setHiveQuery] = useState('');
  const [warmupRuns, setWarmupRuns] = useState(defaultWarmup);
  const [repetitions, setRepetitions] = useState(defaultRepetitions);
  const [runPg, setRunPg] = useState(true);
  const [runHive, setRunHive] = useState(true);
  const [notes, setNotes] = useState('');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<BenchmarkRunRecord | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const list = await api.listDatasets();
        setDatasets(list);
        if (list.length > 0) {
          setDatasetId(list[0].id);
          const { pgTable, hiveTable, numericCol, groupCol } = resolveColumnsForDataset(list[0]);
          const tpl = QUERY_TEMPLATES[2];
          setQueryCategory(tpl.category);
          setPgQuery(tpl.pgSql(pgTable, numericCol, groupCol));
          setHiveQuery(tpl.hiveQl(hiveTable, numericCol, groupCol));
        } else {
          const { pgTable, hiveTable, numericCol, groupCol } = resolveColumnsForDataset(null);
          const tpl = QUERY_TEMPLATES[2];
          setPgQuery(tpl.pgSql(pgTable, numericCol, groupCol));
          setHiveQuery(tpl.hiveQl(hiveTable, numericCol, groupCol));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to connect to FastAPI backend.');
      }
    };
    void load();
  }, []);

  const handleDatasetChange = (nextId: number | '') => {
    setDatasetId(nextId);
    const ds = datasets.find((d) => d.id === nextId) || null;
    const { pgTable, hiveTable, numericCol, groupCol } = resolveColumnsForDataset(ds);
    const tpl = QUERY_TEMPLATES.find((t) => t.category === queryCategory) || QUERY_TEMPLATES[2];
    setPgQuery(tpl.pgSql(pgTable, numericCol, groupCol));
    setHiveQuery(tpl.hiveQl(hiveTable, numericCol, groupCol));
  };

  const handleTemplateSelect = (templateId: string) => {
    const tpl = QUERY_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const ds = datasets.find((d) => d.id === datasetId) || null;
    const { pgTable, hiveTable, numericCol, groupCol } = resolveColumnsForDataset(ds);
    setQueryCategory(tpl.category);
    setPgQuery(tpl.pgSql(pgTable, numericCol, groupCol));
    setHiveQuery(tpl.hiveQl(hiveTable, numericCol, groupCol));
  };

  const handleRunBenchmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runPg && !runHive) return;
    setRunning(true);
    setError(null);
    try {
      const result = await api.runBenchmark({
        dataset_id: datasetId === '' ? null : datasetId,
        query_category: queryCategory,
        pg_query: pgQuery,
        hive_query: hiveQuery,
        warmup_runs: warmupRuns,
        repetitions,
        run_postgresql: runPg,
        run_hive: runHive,
        notes: notes.trim() || undefined,
      });
      setLatestRun(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Benchmark execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const iterationChartData = React.useMemo(() => {
    if (!latestRun?.iterations) return [];
    const measured = latestRun.iterations.filter((it) => !it.is_warmup);
    const byIter = new Map<number, { iteration: string; pg_ms?: number; hive_ms?: number }>();
    for (const it of measured) {
      const entry = byIter.get(it.iteration_number) || {
        iteration: `Run ${it.iteration_number}`,
      };
      if (it.engine === 'postgresql' && it.status === 'success') {
        entry.pg_ms = Number(it.execution_time_ms.toFixed(3));
      }
      if (it.engine === 'hive' && it.status === 'success') {
        entry.hive_ms = Number(it.execution_time_ms.toFixed(3));
      }
      byIter.set(it.iteration_number, entry);
    }
    return Array.from(byIter.values());
  }, [latestRun]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
          Benchmark Execution Engine
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Execute equivalent PostgreSQL SQL and Apache HiveQL queries with warm-up rounds and timed repetitions using Python <code className="font-mono text-cyan-300">time.perf_counter()</code>.
        </p>
      </div>

      {error && (
        <BackendOfflineBanner
          message={error}
          onRetry={() => setError(null)}
          onNavigate={onNavigate}
        />
      )}

      <form
        onSubmit={handleRunBenchmark}
        className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-6 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Target Dataset
            </label>
            <select
              value={datasetId}
              onChange={(e) => handleDatasetChange(e.target.value ? Number(e.target.value) : '')}
              className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              <option value="">Ad-hoc (no registered dataset)</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({formatNumber(d.row_count)} rows · PG:{d.pg_loaded ? 'Yes' : 'No'} · Hive:{d.hive_loaded ? 'Yes' : 'No'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Warm-Up Executions
            </label>
            <input
              type="number"
              min={0}
              max={10}
              value={warmupRuns}
              onChange={(e) => setWarmupRuns(Math.max(0, Math.min(10, Number(e.target.value))))}
              className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Timed Repetitions
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={repetitions}
              onChange={(e) => setRepetitions(Math.max(1, Math.min(30, Number(e.target.value))))}
              className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Workload presets */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-y border-slate-800/80 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Workload Preset:</span>
            {QUERY_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleTemplateSelect(tpl.id)}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                  queryCategory === tpl.category
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                    : 'bg-[#070B14] text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {tpl.category}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={runPg}
                onChange={(e) => setRunPg(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-cyan-500"
              />
              <span>Run PostgreSQL</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={runHive}
                onChange={(e) => setRunHive(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-cyan-500"
              />
              <span>Run HiveServer2</span>
            </label>
          </div>
        </div>

        {/* Equivalent Queries */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-sky-400">
              Equivalent PostgreSQL Query
            </label>
            <SqlCodeEditor
              value={pgQuery}
              onChange={setPgQuery}
              dialect="postgresql"
              minHeight={170}
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-amber-400">
              Equivalent Apache HiveQL Query
            </label>
            <SqlCodeEditor
              value={hiveQuery}
              onChange={setHiveQuery}
              dialect="hiveql"
              minHeight={170}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional run notes (e.g. cold cache, indexed column, Tez engine)"
            className="flex-1 rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
          />

          <button
            type="submit"
            disabled={running || (!runPg && !runHive)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>
              {running
                ? `Executing (${warmupRuns} warm-up + ${repetitions} timed)...`
                : 'Start Benchmark'}
            </span>
          </button>
        </div>
      </form>

      {/* Latest Benchmark Execution Result */}
      {latestRun && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Gauge className="w-5 h-5 text-cyan-400" />
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Benchmark Run #{latestRun.id} Results
                  </h2>
                  <p className="text-xs text-slate-400">
                    {latestRun.dataset_name} · {latestRun.query_category} · {latestRun.warmup_runs}{' '}
                    warm-up / {latestRun.repetitions} repetitions
                  </p>
                </div>
              </div>
              <StatusIndicator
                variant={
                  latestRun.status === 'completed'
                    ? 'success'
                    : latestRun.status === 'partial'
                      ? 'warning'
                      : 'error'
                }
                label={
                  latestRun.status === 'completed'
                    ? 'Completed'
                    : latestRun.status === 'partial'
                      ? 'Partial Execution'
                      : 'Failed'
                }
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-sky-400">PostgreSQL</span>
                  <StatusIndicator
                    variant={
                      latestRun.pg_status === 'success'
                        ? 'success'
                        : latestRun.pg_status === 'skipped'
                          ? 'neutral'
                          : 'error'
                    }
                    label={latestRun.pg_status}
                  />
                </div>
                {latestRun.pg_status === 'success' ? (
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums pt-1">
                    <div>
                      <span className="text-slate-500 block">Avg</span>
                      <span className="text-slate-100">{formatMs(latestRun.pg_avg_ms)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Median</span>
                      <span className="text-slate-100">{formatMs(latestRun.pg_median_ms)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Min / Max</span>
                      <span className="text-slate-300">
                        {formatMs(latestRun.pg_min_ms)} / {formatMs(latestRun.pg_max_ms)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Rows / QPS</span>
                      <span className="text-slate-300">
                        {formatNumber(latestRun.pg_rows_returned)} ·{' '}
                        {latestRun.pg_throughput_qps?.toFixed(2) ?? '—'}/s
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-rose-300 break-words">
                    {latestRun.pg_error || 'PostgreSQL execution skipped.'}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-400">Apache Hive</span>
                  <StatusIndicator
                    variant={
                      latestRun.hive_status === 'success'
                        ? 'success'
                        : latestRun.hive_status === 'skipped'
                          ? 'neutral'
                          : 'error'
                    }
                    label={latestRun.hive_status}
                  />
                </div>
                {latestRun.hive_status === 'success' ? (
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums pt-1">
                    <div>
                      <span className="text-slate-500 block">Avg</span>
                      <span className="text-slate-100">{formatMs(latestRun.hive_avg_ms)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Median</span>
                      <span className="text-slate-100">{formatMs(latestRun.hive_median_ms)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Min / Max</span>
                      <span className="text-slate-300">
                        {formatMs(latestRun.hive_min_ms)} / {formatMs(latestRun.hive_max_ms)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Rows / QPS</span>
                      <span className="text-slate-300">
                        {formatNumber(latestRun.hive_rows_returned)} ·{' '}
                        {latestRun.hive_throughput_qps?.toFixed(2) ?? '—'}/s
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-rose-300 break-words">
                    {latestRun.hive_error || 'Hive execution skipped.'}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 flex flex-col justify-between">
                <div className="text-xs font-semibold text-cyan-400">Comparative Outcome</div>
                <div className="py-2">
                  <div className="text-lg font-semibold text-slate-100 capitalize">
                    {latestRun.faster_engine === 'n/a'
                      ? 'Single-Engine Run'
                      : `${latestRun.faster_engine} Faster`}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    {latestRun.speedup_factor
                      ? `${latestRun.speedup_factor.toFixed(2)}x relative speedup`
                      : 'Requires both engines succeeding for speedup ratio'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('comparison')}
                  className="text-xs text-cyan-400 hover:text-cyan-300 font-medium text-left"
                >
                  Open Full Performance Comparison →
                </button>
              </div>
            </div>

            {iterationChartData.length > 0 && (
              <div className="pt-2">
                <h3 className="text-xs font-semibold text-slate-300 mb-3">
                  Per-Iteration Execution Time (ms, excluding warm-up)
                </h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={iterationChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="iteration" stroke="#94A3B8" fontSize={11} />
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
                      <Bar dataKey="pg_ms" name="PostgreSQL (ms)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="hive_ms" name="Apache Hive (ms)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
