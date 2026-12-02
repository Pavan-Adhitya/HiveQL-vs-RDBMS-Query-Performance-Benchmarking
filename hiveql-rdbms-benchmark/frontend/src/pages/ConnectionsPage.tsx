import React, { useEffect, useState } from 'react';
import { Database, RefreshCw, Save, Zap } from 'lucide-react';
import { api } from '../services/api';
import type {
  ConnectionStatusInfo,
  HiveConnectionUpdate,
  NavSection,
  PostgresConnectionUpdate,
} from '../types/benchmark';
import { formatMs, formatTimestamp } from '../utils/formatters';
import { StatusIndicator } from '../components/StatusIndicator';
import { BackendOfflineBanner } from '../components/BackendOfflineBanner';

interface ConnectionsPageProps {
  onRefreshHealth: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const ConnectionsPage: React.FC<ConnectionsPageProps> = ({
  onRefreshHealth,
  onNavigate,
}) => {
  const [pgStatus, setPgStatus] = useState<ConnectionStatusInfo | null>(null);
  const [hiveStatus, setHiveStatus] = useState<ConnectionStatusInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [pgForm, setPgForm] = useState<PostgresConnectionUpdate>({
    host: 'localhost',
    port: 5432,
    database: 'hive_benchmark',
    username: 'postgres',
    password: '',
  });

  const [hiveForm, setHiveForm] = useState<HiveConnectionUpdate>({
    host: 'localhost',
    port: 10000,
    database: 'default',
    username: 'hive',
    password: '',
    auth_mode: 'NONE',
    hdfs_uri: 'hdfs://localhost:9000',
    hdfs_base_path: '/user/hive/benchmark_data',
    use_wsl: false,
    wsl_distro: 'Ubuntu',
  });

  const [pgBusy, setPgBusy] = useState(false);
  const [hiveBusy, setHiveBusy] = useState(false);
  const [pgMessage, setPgMessage] = useState<string | null>(null);
  const [hiveMessage, setHiveMessage] = useState<string | null>(null);

  const loadConnections = async () => {
    setLoading(true);
    setBackendError(null);
    try {
      const data = await api.getConnections();
      setPgStatus(data.postgresql);
      setHiveStatus(data.hive);
      setPgForm((prev) => ({
        ...prev,
        host: data.postgresql.host,
        port: data.postgresql.port,
        database: data.postgresql.database,
        username: data.postgresql.username,
      }));
      setHiveForm((prev) => ({
        ...prev,
        host: data.hive.host,
        port: data.hive.port,
        database: data.hive.database,
        username: data.hive.username,
        auth_mode: data.hive.auth_mode || 'NONE',
        hdfs_uri: data.hive.hdfs_uri || 'hdfs://localhost:9000',
        hdfs_base_path: data.hive.hdfs_base_path || '/user/hive/benchmark_data',
        use_wsl: Boolean(data.hive.use_wsl),
        wsl_distro: data.hive.wsl_distro || 'Ubuntu',
      }));
    } catch (err) {
      setBackendError(err instanceof Error ? err.message : 'Unable to fetch connections.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConnections();
  }, []);

  const handleSavePg = async (e: React.FormEvent) => {
    e.preventDefault();
    setPgBusy(true);
    setPgMessage(null);
    try {
      const updated = await api.updatePostgresConnection(pgForm);
      setPgStatus(updated);
      setPgMessage('PostgreSQL settings saved.');
      await onRefreshHealth();
    } catch (err) {
      setPgMessage(err instanceof Error ? err.message : 'Failed to save PostgreSQL config.');
    } finally {
      setPgBusy(false);
    }
  };

  const handleTestPg = async () => {
    setPgBusy(true);
    setPgMessage(null);
    try {
      const res = await api.testPostgresConnection();
      setPgStatus(res);
      await onRefreshHealth();
    } catch (err) {
      setPgMessage(err instanceof Error ? err.message : 'PostgreSQL connection test failed.');
    } finally {
      setPgBusy(false);
    }
  };

  const handleSaveHive = async (e: React.FormEvent) => {
    e.preventDefault();
    setHiveBusy(true);
    setHiveMessage(null);
    try {
      const updated = await api.updateHiveConnection(hiveForm);
      setHiveStatus(updated);
      setHiveMessage('HiveServer2 settings saved.');
      await onRefreshHealth();
    } catch (err) {
      setHiveMessage(err instanceof Error ? err.message : 'Failed to save Hive config.');
    } finally {
      setHiveBusy(false);
    }
  };

  const handleTestHive = async () => {
    setHiveBusy(true);
    setHiveMessage(null);
    try {
      const res = await api.testHiveConnection();
      setHiveStatus(res);
      await onRefreshHealth();
    } catch (err) {
      setHiveMessage(err instanceof Error ? err.message : 'HiveServer2 connection test failed.');
    } finally {
      setHiveBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
            Database Connections
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Configure and verify real connections to PostgreSQL and Apache HiveServer2 (with HDFS &amp; optional Windows WSL2 bridge).
          </p>
        </div>
        <button
          type="button"
          onClick={loadConnections}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-800 bg-[#0C1322] text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Reload</span>
        </button>
      </div>

      {backendError && (
        <BackendOfflineBanner
          message={backendError}
          onRetry={loadConnections}
          onNavigate={onNavigate}
          retrying={loading}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* PostgreSQL Form */}
        <form
          onSubmit={handleSavePg}
          className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Database className="w-5 h-5 text-sky-400" />
              <div>
                <h2 className="text-base font-semibold text-slate-100">PostgreSQL RDBMS</h2>
                <p className="text-xs text-slate-400">SQLAlchemy + psycopg2 driver</p>
              </div>
            </div>
            <StatusIndicator
              variant={pgStatus?.connected ? 'success' : 'error'}
              label={pgStatus?.connected ? 'Connected' : 'Disconnected'}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Host</label>
              <input
                type="text"
                required
                value={pgForm.host}
                onChange={(e) => setPgForm({ ...pgForm, host: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Port</label>
              <input
                type="number"
                required
                value={pgForm.port}
                onChange={(e) => setPgForm({ ...pgForm, port: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Database</label>
              <input
                type="text"
                required
                value={pgForm.database}
                onChange={(e) => setPgForm({ ...pgForm, database: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
              <input
                type="text"
                required
                value={pgForm.username}
                onChange={(e) => setPgForm({ ...pgForm, username: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password {pgStatus?.has_password ? '(configured in env/session — enter to update)' : ''}
              </label>
              <input
                type="password"
                value={pgForm.password || ''}
                onChange={(e) => setPgForm({ ...pgForm, password: e.target.value })}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          {pgStatus && (
            <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-400">
                <span>Last Checked</span>
                <span className="font-mono tabular-nums">{formatTimestamp(pgStatus.last_tested_at)}</span>
              </div>
              {pgStatus.connected ? (
                <>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Latency</span>
                    <span className="font-mono tabular-nums text-emerald-400">
                      {formatMs(pgStatus.latency_ms)}
                    </span>
                  </div>
                  <div className="text-slate-400 break-words pt-1 border-t border-slate-800/80">
                    {pgStatus.server_version}
                  </div>
                </>
              ) : (
                <div className="text-rose-300 break-words pt-1 border-t border-slate-800/80">
                  {pgStatus.error || 'Not connected'}
                </div>
              )}
            </div>
          )}

          {pgMessage && <div className="text-xs text-cyan-300">{pgMessage}</div>}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleTestPg}
              disabled={pgBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5 text-sky-400" />
              <span>{pgBusy ? 'Testing...' : 'Test Connection'}</span>
            </button>
            <button
              type="submit"
              disabled={pgBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        </form>

        {/* HiveServer2 & HDFS Form */}
        <form
          onSubmit={handleSaveHive}
          className="rounded-xl border border-slate-800/90 bg-[#0C1322] p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Database className="w-5 h-5 text-amber-400" />
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Apache HiveServer2 &amp; HDFS
                </h2>
                <p className="text-xs text-slate-400">PyHive Thrift protocol + HDFS CLI</p>
              </div>
            </div>
            <StatusIndicator
              variant={hiveStatus?.connected ? 'success' : 'error'}
              label={hiveStatus?.connected ? 'Connected' : 'Disconnected'}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                HiveServer2 Host
              </label>
              <input
                type="text"
                required
                value={hiveForm.host}
                onChange={(e) => setHiveForm({ ...hiveForm, host: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Thrift Port
              </label>
              <input
                type="number"
                required
                value={hiveForm.port}
                onChange={(e) => setHiveForm({ ...hiveForm, port: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Hive Database
              </label>
              <input
                type="text"
                required
                value={hiveForm.database}
                onChange={(e) => setHiveForm({ ...hiveForm, database: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Auth Mode</label>
              <select
                value={hiveForm.auth_mode}
                onChange={(e) => setHiveForm({ ...hiveForm, auth_mode: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="NONE">NONE</option>
                <option value="NOSASL">NOSASL</option>
                <option value="CUSTOM">CUSTOM</option>
                <option value="LDAP">LDAP</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
              <input
                type="text"
                required
                value={hiveForm.username}
                onChange={(e) => setHiveForm({ ...hiveForm, username: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password (Optional)
              </label>
              <input
                type="password"
                value={hiveForm.password || ''}
                onChange={(e) => setHiveForm({ ...hiveForm, password: e.target.value })}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">HDFS URI</label>
              <input
                type="text"
                value={hiveForm.hdfs_uri}
                onChange={(e) => setHiveForm({ ...hiveForm, hdfs_uri: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                HDFS Base Path
              </label>
              <input
                type="text"
                value={hiveForm.hdfs_base_path}
                onChange={(e) => setHiveForm({ ...hiveForm, hdfs_base_path: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hiveForm.use_wsl}
                  onChange={(e) => setHiveForm({ ...hiveForm, use_wsl: e.target.checked })}
                  className="rounded border-slate-700 bg-slate-900 text-cyan-500"
                />
                <span>Invoke HDFS via Windows WSL2</span>
              </label>

              {hiveForm.use_wsl && (
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-400">WSL Distro:</label>
                  <input
                    type="text"
                    value={hiveForm.wsl_distro}
                    onChange={(e) => setHiveForm({ ...hiveForm, wsl_distro: e.target.value })}
                    className="w-32 rounded-lg border border-slate-800 bg-[#070B14] px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
          </div>

          {hiveStatus && (
            <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-400">
                <span>Last Checked</span>
                <span className="font-mono tabular-nums">
                  {formatTimestamp(hiveStatus.last_tested_at)}
                </span>
              </div>
              {hiveStatus.connected ? (
                <>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Latency</span>
                    <span className="font-mono tabular-nums text-emerald-400">
                      {formatMs(hiveStatus.latency_ms)}
                    </span>
                  </div>
                  <div className="text-slate-400 break-words pt-1 border-t border-slate-800/80">
                    {hiveStatus.server_version}
                  </div>
                </>
              ) : (
                <div className="text-rose-300 break-words pt-1 border-t border-slate-800/80">
                  {hiveStatus.error || 'Not connected'}
                </div>
              )}
            </div>
          )}

          {hiveMessage && <div className="text-xs text-cyan-300">{hiveMessage}</div>}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleTestHive}
              disabled={hiveBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>{hiveBusy ? 'Testing...' : 'Test Connection'}</span>
            </button>
            <button
              type="submit"
              disabled={hiveBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
