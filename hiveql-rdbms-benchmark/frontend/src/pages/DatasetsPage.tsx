import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  HardDriveUpload,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  DatasetLoadResponse,
  DatasetPreviewResponse,
  DatasetRecord,
  NavSection,
} from '../types/benchmark';
import { formatBytes, formatMs, formatNumber, formatTimestamp } from '../utils/formatters';
import { StatusIndicator } from '../components/StatusIndicator';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface DatasetsPageProps {
  onNavigate: (section: NavSection) => void;
}

export const DatasetsPage: React.FC<DatasetsPageProps> = ({ onNavigate }) => {
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [datasetName, setDatasetName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [selectedDataset, setSelectedDataset] = useState<DatasetRecord | null>(null);
  const [preview, setPreview] = useState<DatasetPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [loadPg, setLoadPg] = useState(true);
  const [loadHive, setLoadHive] = useState(true);
  const [customTableName, setCustomTableName] = useState('');
  const [loadingIntoDb, setLoadingIntoDb] = useState(false);
  const [loadResult, setLoadResult] = useState<DatasetLoadResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchDatasets = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listDatasets();
      setDatasets(list);
      if (selectedDataset) {
        const updated = list.find((d) => d.id === selectedDataset.id) || null;
        setSelectedDataset(updated);
      } else if (list.length > 0) {
        void handleSelectDataset(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch datasets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchDatasets();
  }, []);

  const handleSelectDataset = async (ds: DatasetRecord) => {
    setSelectedDataset(ds);
    setCustomTableName(ds.pg_table_name || ds.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_'));
    setLoadResult(null);
    setLoadError(null);
    setPreviewLoading(true);
    try {
      const p = await api.previewDataset(ds.id, 50);
      setPreview(p);
    } catch {
      setPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    setUploading(true);
    setUploadError(null);
    try {
      const created = await api.uploadDataset(selectedFile, datasetName);
      setSelectedFile(null);
      setDatasetName('');
      await fetchDatasets();
      await handleSelectDataset(created);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadIntoDatabases = async () => {
    if (!selectedDataset || (!loadPg && !loadHive)) return;
    setLoadingIntoDb(true);
    setLoadError(null);
    setLoadResult(null);
    try {
      const res = await api.loadDataset(selectedDataset.id, {
        load_postgresql: loadPg,
        load_hive: loadHive,
        table_name: customTableName.trim() || undefined,
      });
      setLoadResult(res);
      setSelectedDataset(res.dataset);
      await fetchDatasets();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Dataset ingestion failed.');
    } finally {
      setLoadingIntoDb(false);
    }
  };

  const handleDelete = async (ds: DatasetRecord) => {
    try {
      await api.deleteDataset(ds.id);
      if (selectedDataset?.id === ds.id) {
        setSelectedDataset(null);
        setPreview(null);
      }
      await fetchDatasets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete dataset.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
            Dataset Management &amp; Ingestion
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Upload CSV or Parquet datasets, validate schemas via Pandas &amp; PyArrow, and ingest identically into PostgreSQL and Apache Hive.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchDatasets}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-800 bg-[#0C1322] text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh List</span>
        </button>
      </div>

      {error && (
        <BackendOfflineBanner
          message={error}
          onRetry={fetchDatasets}
          onNavigate={onNavigate}
          retrying={loading}
        />
      )}

      {/* Upload Form */}
      <form
        onSubmit={handleUpload}
        className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-100">Upload CSV or Parquet File</h2>
          <span className="text-xs text-slate-500">Processed server-side with Pandas &amp; PyArrow</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Dataset Name (Optional)
            </label>
            <input
              type="text"
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              placeholder="e.g. ecommerce_orders_10k"
              className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Source File (.csv, .parquet)
            </label>
            <input
              type="file"
              accept=".csv,.parquet"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setSelectedFile(file);
                if (file && !datasetName) {
                  setDatasetName(file.name.replace(/\.(csv|parquet)$/i, ''));
                }
              }}
              className="w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-800 file:text-slate-200 hover:file:bg-slate-700 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Validating & Uploading...' : 'Upload & Validate'}</span>
            </button>
          </div>
        </div>

        {selectedFile && (
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
            <span>{selectedFile.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBytes(selectedFile.size)}</span>
          </div>
        )}

        {uploadError && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 px-3.5 py-2.5 text-xs text-rose-300">
            {uploadError}
          </div>
        )}
      </form>

      {/* Main Split: Registered Datasets List + Selected Dataset Inspection */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 rounded-xl border border-slate-800/90 bg-[#0C1322] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Registered Datasets ({datasets.length})
            </h2>
          </div>

          {datasets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No datasets uploaded yet. Upload a CSV or Parquet file above to inspect schema and load into PostgreSQL and Hive.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {datasets.map((ds) => {
                const isSelected = selectedDataset?.id === ds.id;
                return (
                  <div
                    key={ds.id}
                    onClick={() => void handleSelectDataset(ds)}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected ? 'bg-slate-800/60' : 'hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-slate-100">{ds.name}</div>
                        <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                          <span>{ds.file_format.toUpperCase()}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatNumber(ds.row_count)} rows</span>
                          <span aria-hidden="true">·</span>
                          <span>{ds.column_count} cols</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(ds.file_size_bytes)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete ${ds.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(ds);
                        }}
                        className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                      <StatusIndicator
                        variant={
                          ds.validation_status === 'valid'
                            ? 'success'
                            : ds.validation_status === 'warnings'
                              ? 'warning'
                              : 'error'
                        }
                        label={`Validation: ${ds.validation_status}`}
                      />
                      <StatusIndicator
                        variant={ds.pg_loaded ? 'success' : 'neutral'}
                        label={ds.pg_loaded ? `PG: ${ds.pg_table_name}` : 'PG: Not loaded'}
                      />
                      <StatusIndicator
                        variant={ds.hive_loaded ? 'success' : 'neutral'}
                        label={ds.hive_loaded ? `Hive: ${ds.hive_table_name}` : 'Hive: Not loaded'}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Inspection & Load Panel */}
        <div className="xl:col-span-7 space-y-6">
          {!selectedDataset ? (
            <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-10 text-center text-sm text-slate-400">
              Select a dataset from the left list to inspect detected columns, validation results, data preview, and database loading options.
            </div>
          ) : (
            <>
              {/* Load into PostgreSQL & Hive */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Load Equivalent Table into Engines
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Creates identical schema &amp; row contents in PostgreSQL and Hive (HDFS)
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    Uploaded {formatTimestamp(selectedDataset.created_at)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Target Table Name
                    </label>
                    <input
                      type="text"
                      value={customTableName}
                      onChange={(e) => setCustomTableName(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-5 py-2">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={loadPg}
                        onChange={(e) => setLoadPg(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-900 text-cyan-500"
                      />
                      <span>PostgreSQL</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={loadHive}
                        onChange={(e) => setLoadHive(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-900 text-cyan-500"
                      />
                      <span>Hive (HDFS)</span>
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleLoadIntoDatabases}
                      disabled={loadingIntoDb || (!loadPg && !loadHive)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      <HardDriveUpload className="w-3.5 h-3.5" />
                      <span>{loadingIntoDb ? 'Loading...' : 'Load Selected Engines'}</span>
                    </button>
                  </div>
                </div>

                {loadError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-xs text-rose-300">
                    {loadError}
                  </div>
                )}

                {loadResult && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {loadResult.postgresql_result.attempted && (
                      <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-slate-200 flex items-center gap-1.5">
                            <Database className="w-3.5 h-3.5 text-sky-400" />
                            PostgreSQL
                          </span>
                          <StatusIndicator
                            variant={loadResult.postgresql_result.success ? 'success' : 'error'}
                            label={loadResult.postgresql_result.success ? 'Loaded' : 'Failed'}
                          />
                        </div>
                        {loadResult.postgresql_result.success ? (
                          <div className="text-slate-400 font-mono tabular-nums">
                            {formatNumber(loadResult.postgresql_result.rows_loaded)} rows in{' '}
                            {formatMs(loadResult.postgresql_result.duration_ms)}
                          </div>
                        ) : (
                          <div className="text-rose-300">{loadResult.postgresql_result.error}</div>
                        )}
                      </div>
                    )}

                    {loadResult.hive_result.attempted && (
                      <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-slate-200 flex items-center gap-1.5">
                            <Database className="w-3.5 h-3.5 text-amber-400" />
                            Apache Hive + HDFS
                          </span>
                          <StatusIndicator
                            variant={loadResult.hive_result.success ? 'success' : 'error'}
                            label={loadResult.hive_result.success ? 'Loaded' : 'Failed'}
                          />
                        </div>
                        {loadResult.hive_result.success ? (
                          <div className="text-slate-400 font-mono tabular-nums">
                            {formatNumber(loadResult.hive_result.rows_loaded)} rows in{' '}
                            {formatMs(loadResult.hive_result.duration_ms)}
                          </div>
                        ) : (
                          <div className="text-rose-300">{loadResult.hive_result.error}</div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {selectedDataset.validation_messages.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3 space-y-1">
                    <div className="text-xs font-medium text-slate-300">Validation Report</div>
                    <ul className="text-xs text-slate-400 space-y-1 list-disc list-inside">
                      {selectedDataset.validation_messages.map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Schema Table */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Detected Schema &amp; Type Mapping
                  </h3>
                  <span className="text-xs text-slate-400 font-mono tabular-nums">
                    {selectedDataset.column_count} columns
                  </span>
                </div>
                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-[#090F1C]">
                      <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                        <th className="py-2 px-4">Column</th>
                        <th className="py-2 px-4">SQL Name</th>
                        <th className="py-2 px-4">PostgreSQL Type</th>
                        <th className="py-2 px-4">Hive Type</th>
                        <th className="py-2 px-4 text-right">Nulls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {selectedDataset.columns.map((col) => (
                        <tr key={col.sql_name} className="hover:bg-slate-800/30">
                          <td className="py-2 px-4 text-slate-200">{col.original_name}</td>
                          <td className="py-2 px-4 font-mono text-cyan-300">{col.sql_name}</td>
                          <td className="py-2 px-4 font-mono text-sky-300">{col.pg_type}</td>
                          <td className="py-2 px-4 font-mono text-amber-300">{col.hive_type}</td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-400">
                            {formatNumber(col.null_count)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Preview Rows */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1322] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">Data Preview (Top 50 Rows)</h3>
                  {preview && (
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      Showing {preview.preview_count} of {formatNumber(selectedDataset.row_count)}
                    </span>
                  )}
                </div>

                {previewLoading ? (
                  <div className="p-6 text-center text-xs text-slate-400">Loading preview...</div>
                ) : !preview || preview.rows.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Preview unavailable.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-80">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-[#090F1C]">
                        <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                          {preview.columns.map((c) => (
                            <th key={c} className="py-2 px-3 font-mono whitespace-nowrap">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                        {preview.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-800/30">
                            {preview.columns.map((c) => (
                              <td
                                key={c}
                                className="py-2 px-3 text-slate-300 whitespace-nowrap max-w-[220px] truncate"
                              >
                                {row[c] === null || row[c] === undefined ? (
                                  <span className="text-slate-600">NULL</span>
                                ) : (
                                  String(row[c])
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
            </>
          )}
        </div>
      </div>

      {/* Next step shortcut when at least one dataset is ready */}
      {selectedDataset && (selectedDataset.pg_loaded || selectedDataset.hive_loaded) && (
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Dataset <strong>{selectedDataset.name}</strong> is ready for live SQL/HiveQL queries and comparative benchmarking.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('query-editor')}
              className="px-3.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              Open Query Editor
            </button>
            <button
              type="button"
              onClick={() => onNavigate('benchmark')}
              className="px-3.5 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 whitespace-nowrap"
            >
              Configure Benchmark
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
