import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../services/api';
import type { BenchmarkRunRecord, NavSection } from '../types/benchmark';
import { formatMs, formatNumber, formatTimestamp } from '../utils/formatters';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface ReportsPageProps {
  onNavigate: (section: NavSection) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ onNavigate }) => {
  const [runs, setRuns] = useState<BenchmarkRunRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listBenchmarks();
      setRuns(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch benchmark runs for export.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
  }, []);

  const handleDownload = async (format: 'pdf' | 'csv' | 'xlsx') => {
    setDownloading(format);
    setError(null);
    try {
      await api.downloadReport(selectedId, format);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()} report.`);
    } finally {
      setDownloading(null);
    }
  };

  const selectedRun =
    selectedId === 'all' ? null : runs.find((r) => r.id === selectedId) || null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
          Report Generation &amp; Exports
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Generate formatted academic evaluation reports in PDF, CSV, and multi-sheet Excel (.xlsx) directly from recorded benchmark runs.
        </p>
      </div>

      {error && (
        <BackendOfflineBanner
          message={error}
          onRetry={loadRuns}
          onNavigate={onNavigate}
          retrying={loading}
        />
      )}

      <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Select Report Scope
            </label>
            <select
              value={selectedId}
              onChange={(e) =>
                setSelectedId(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              <option value="all">Consolidated Summary (All {runs.length} Benchmark Runs)</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  Run #{r.id} · {r.dataset_name} ({r.query_category})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 md:justify-end">
            <button
              type="button"
              onClick={() => void handleDownload('pdf')}
              disabled={downloading !== null || runs.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>{downloading === 'pdf' ? 'Building PDF...' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownload('csv')}
              disabled={downloading !== null || runs.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{downloading === 'csv' ? 'Exporting CSV...' : 'Download CSV'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownload('xlsx')}
              disabled={downloading !== null || runs.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              <span>{downloading === 'xlsx' ? 'Exporting Excel...' : 'Download Excel'}</span>
            </button>
          </div>
        </div>

        {/* Report Preview Table */}
        <div className="border-t border-slate-800/80 pt-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-200">
            {selectedRun
              ? `Preview: Benchmark Run #${selectedRun.id}`
              : 'Preview: Consolidated Benchmark Runs'}
          </h2>

          {runs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
              No benchmark runs exist yet. Execute at least one benchmark to enable PDF, CSV, and Excel report downloads.
            </div>
          ) : selectedRun ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 space-y-2">
                <div className="font-semibold text-slate-200">Run Metadata</div>
                <div className="flex justify-between text-slate-400">
                  <span>Dataset</span>
                  <span className="text-slate-200">{selectedRun.dataset_name}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Rows</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatNumber(selectedRun.dataset_rows)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Category</span>
                  <span className="text-slate-200">{selectedRun.query_category}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Executed</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatTimestamp(selectedRun.started_at)}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#070B14] p-4 space-y-2">
                <div className="font-semibold text-slate-200">Measured Timing Summary</div>
                <div className="flex justify-between text-slate-400">
                  <span>PostgreSQL Avg / Median</span>
                  <span className="font-mono tabular-nums text-sky-300">
                    {formatMs(selectedRun.pg_avg_ms)} / {formatMs(selectedRun.pg_median_ms)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Apache Hive Avg / Median</span>
                  <span className="font-mono tabular-nums text-amber-300">
                    {formatMs(selectedRun.hive_avg_ms)} / {formatMs(selectedRun.hive_median_ms)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Faster Engine</span>
                  <span className="capitalize text-cyan-300">
                    {selectedRun.faster_engine}
                    {selectedRun.speedup_factor
                      ? ` (${selectedRun.speedup_factor.toFixed(2)}x)`
                      : ''}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#070B14]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 px-4">Run</th>
                    <th className="py-2 px-4">Dataset</th>
                    <th className="py-2 px-4">Category</th>
                    <th className="py-2 px-4 text-right">PG Avg</th>
                    <th className="py-2 px-4 text-right">Hive Avg</th>
                    <th className="py-2 px-4">Faster</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-4 font-mono tabular-nums text-slate-300">#{r.id}</td>
                      <td className="py-2 px-4 text-slate-200">{r.dataset_name}</td>
                      <td className="py-2 px-4 text-slate-300">{r.query_category}</td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums text-sky-300">
                        {formatMs(r.pg_avg_ms)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums text-amber-300">
                        {formatMs(r.hive_avg_ms)}
                      </td>
                      <td className="py-2 px-4 capitalize text-slate-200">{r.faster_engine}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
