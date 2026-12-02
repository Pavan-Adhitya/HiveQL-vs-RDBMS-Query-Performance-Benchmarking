import React, { useEffect, useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import type { DatasetRecord, NavSection, QueryExecutionResponse } from '../types/benchmark';
import { QUERY_TEMPLATES, resolveColumnsForDataset } from '../utils/queryTemplates';
import { formatMs, formatNumber } from '../utils/formatters';
import { SqlCodeEditor } from '../components/SqlCodeEditor';
import { StatusIndicator } from '../components/StatusIndicator';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface QueryEditorPageProps {
  onNavigate: (section: NavSection) => void;
}

export const QueryEditorPage: React.FC<QueryEditorPageProps> = ({ onNavigate }) => {
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | ''>('');
  const [backendError, setBackendError] = useState<string | null>(null);

  const [pgQuery, setPgQuery] = useState(
    'SELECT category, COUNT(*) AS total_rows, AVG(total_amount) AS avg_amount\nFROM ecommerce_orders\nGROUP BY category\nORDER BY total_rows DESC\nLIMIT 25;'
  );
  const [hiveQuery, setHiveQuery] = useState(
    'SELECT category, COUNT(*) AS total_rows, AVG(total_amount) AS avg_amount\nFROM ecommerce_orders\nGROUP BY category\nORDER BY total_rows DESC\nLIMIT 25'
  );

  const [pgRunning, setPgRunning] = useState(false);
  const [hiveRunning, setHiveRunning] = useState(false);
  const [pgResult, setPgResult] = useState<QueryExecutionResponse | null>(null);
  const [hiveResult, setHiveResult] = useState<QueryExecutionResponse | null>(null);
  const [pgExecError, setPgExecError] = useState<string | null>(null);
  const [hiveExecError, setHiveExecError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const list = await api.listDatasets();
        setDatasets(list);
        if (list.length > 0) {
          setSelectedDatasetId(list[0].id);
          const { pgTable, hiveTable, numericCol, groupCol } = resolveColumnsForDataset(list[0]);
          const tpl = QUERY_TEMPLATES[2];
          setPgQuery(tpl.pgSql(pgTable, numericCol, groupCol));
          setHiveQuery(tpl.hiveQl(hiveTable, numericCol, groupCol));
        }
      } catch (err) {
        setBackendError(err instanceof Error ? err.message : 'Unable to reach FastAPI backend.');
      }
    };
    void load();
  }, []);

  const applyTemplate = (templateId: string) => {
    const tpl = QUERY_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const ds = datasets.find((d) => d.id === selectedDatasetId) || null;
    const { pgTable, hiveTable, numericCol, groupCol } = resolveColumnsForDataset(ds);
    setPgQuery(tpl.pgSql(pgTable, numericCol, groupCol));
    setHiveQuery(tpl.hiveQl(hiveTable, numericCol, groupCol));
  };

  const runPg = async () => {
    setPgRunning(true);
    setPgExecError(null);
    try {
      const res = await api.executeQuery('postgresql', pgQuery);
      setPgResult(res);
    } catch (err) {
      setPgExecError(err instanceof Error ? err.message : 'PostgreSQL query execution failed.');
    } finally {
      setPgRunning(false);
    }
  };

  const runHive = async () => {
    setHiveRunning(true);
    setHiveExecError(null);
    try {
      const res = await api.executeQuery('hive', hiveQuery);
      setHiveResult(res);
    } catch (err) {
      setHiveExecError(err instanceof Error ? err.message : 'HiveQL query execution failed.');
    } finally {
      setHiveRunning(false);
    }
  };

  const runBoth = async () => {
    await Promise.all([runPg(), runHive()]);
  };

  const renderResultTable = (result: QueryExecutionResponse | null, execError: string | null) => {
    if (execError) {
      return (
        <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3.5 text-xs text-rose-300 font-mono whitespace-pre-wrap">
          {execError}
        </div>
      );
    }
    if (!result) {
      return (
        <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
          Execute a query to inspect live rows, latency, and database errors.
        </div>
      );
    }
    if (result.status === 'error') {
      return (
        <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3.5 space-y-1.5">
          <StatusIndicator variant="error" label="Query Error" />
          <pre className="text-xs text-rose-300 font-mono whitespace-pre-wrap break-words">
            {result.error}
          </pre>
        </div>
      );
    }
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <StatusIndicator variant="success" label="Executed Successfully" />
          <div className="font-mono tabular-nums flex items-center gap-3">
            <span>Latency: {formatMs(result.execution_time_ms)}</span>
            <span aria-hidden="true">·</span>
            <span>
              Rows: {formatNumber(result.rows_returned)}
              {result.truncated ? ' (capped at 500)' : ''}
            </span>
          </div>
        </div>
        {result.rows.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 text-xs text-slate-400">
            Query completed with 0 rows returned.
          </div>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-[#070B14] overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#090F1C]">
                <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                  {result.columns.map((col) => (
                    <th key={col} className="py-2 px-3 font-mono whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                {result.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/30">
                    {result.columns.map((col) => (
                      <td
                        key={col}
                        className="py-1.5 px-3 text-slate-200 whitespace-nowrap max-w-[240px] truncate tabular-nums"
                      >
                        {row[col] === null || row[col] === undefined ? (
                          <span className="text-slate-600">NULL</span>
                        ) : (
                          String(row[col])
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
            SQL &amp; HiveQL Query Editor
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Write and run custom SELECT, WHERE, COUNT, SUM, AVG, GROUP BY, ORDER BY, JOIN, and subquery workloads directly on PostgreSQL and HiveServer2.
          </p>
        </div>

        <button
          type="button"
          onClick={runBoth}
          disabled={pgRunning || hiveRunning}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap self-start"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{pgRunning || hiveRunning ? 'Executing...' : 'Run Both Queries'}</span>
        </button>
      </div>

      {backendError && (
        <BackendOfflineBanner
          message={backendError}
          onRetry={() => window.location.reload()}
          onNavigate={onNavigate}
        />
      )}

      {/* Template & Dataset Selector Toolbar */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-400 whitespace-nowrap">
              Context Dataset:
            </label>
            <select
              value={selectedDatasetId}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : '';
                setSelectedDatasetId(id);
                const ds = datasets.find((d) => d.id === id) || null;
                if (ds) {
                  const { pgTable, hiveTable, numericCol, groupCol } = resolveColumnsForDataset(ds);
                  setPgQuery(QUERY_TEMPLATES[2].pgSql(pgTable, numericCol, groupCol));
                  setHiveQuery(QUERY_TEMPLATES[2].hiveQl(hiveTable, numericCol, groupCol));
                }
              }}
              className="rounded-lg border border-slate-800 bg-[#070B14] px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="">Custom table</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({formatNumber(d.row_count)} rows)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 inline-flex items-center gap-1 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Equivalent Templates:</span>
          </span>
          {QUERY_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl.id)}
              className="px-2.5 py-1.5 rounded-md border border-slate-800 bg-[#070B14] text-xs text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200 transition-colors whitespace-nowrap"
            >
              {tpl.category}
            </button>
          ))}
        </div>
      </div>

      {/* Dual Editors */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* PostgreSQL Panel */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-sky-400">PostgreSQL SQL Editor</h2>
              <p className="text-xs text-slate-500">Executes via psycopg2 / SQLAlchemy</p>
            </div>
            <button
              type="button"
              onClick={runPg}
              disabled={pgRunning || !pgQuery.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-xs font-medium text-sky-300 hover:bg-sky-500/25 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{pgRunning ? 'Running...' : 'Execute SQL'}</span>
            </button>
          </div>

          <SqlCodeEditor
            value={pgQuery}
            onChange={setPgQuery}
            dialect="postgresql"
            placeholder="SELECT * FROM your_table LIMIT 50;"
            minHeight={210}
          />

          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">PostgreSQL Output</div>
            {renderResultTable(pgResult, pgExecError)}
          </div>
        </div>

        {/* HiveQL Panel */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-amber-400">Apache HiveQL Editor</h2>
              <p className="text-xs text-slate-500">Executes via PyHive on HiveServer2</p>
            </div>
            <button
              type="button"
              onClick={runHive}
              disabled={hiveRunning || !hiveQuery.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs font-medium text-amber-300 hover:bg-amber-500/25 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{hiveRunning ? 'Running...' : 'Execute HiveQL'}</span>
            </button>
          </div>

          <SqlCodeEditor
            value={hiveQuery}
            onChange={setHiveQuery}
            dialect="hiveql"
            placeholder="SELECT * FROM your_table LIMIT 50"
            minHeight={210}
          />

          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">HiveServer2 Output</div>
            {renderResultTable(hiveResult, hiveExecError)}
          </div>
        </div>
      </div>
    </div>
  );
};
