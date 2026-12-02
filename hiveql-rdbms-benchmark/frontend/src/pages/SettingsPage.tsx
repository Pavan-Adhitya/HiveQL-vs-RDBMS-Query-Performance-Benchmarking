import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, Save } from 'lucide-react';
import { getConfiguredApiBase, setConfiguredApiBase } from '../services/api';
import type { SystemHealthResponse } from '../types/benchmark';
import { StatusIndicator } from '../components/StatusIndicator';

interface SettingsPageProps {
  health: SystemHealthResponse | null;
  healthError: string | null;
  defaultWarmup: number;
  defaultRepetitions: number;
  onUpdateBenchmarkDefaults: (warmup: number, repetitions: number) => void;
  onRefreshHealth: () => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  health,
  healthError,
  defaultWarmup,
  defaultRepetitions,
  onUpdateBenchmarkDefaults,
  onRefreshHealth,
}) => {
  const [apiBaseInput, setApiBaseInput] = useState(getConfiguredApiBase());
  const [warmupInput, setWarmupInput] = useState(defaultWarmup);
  const [repsInput, setRepsInput] = useState(defaultRepetitions);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfiguredApiBase(apiBaseInput);
    onUpdateBenchmarkDefaults(warmupInput, repsInput);
    setSavedNotice('Settings updated. Re-checking FastAPI health...');
    await onRefreshHealth();
    setSavedNotice('Settings saved and verified.');
  };

  const handleResetApiBase = async () => {
    setApiBaseInput('');
    setConfiguredApiBase('');
    await onRefreshHealth();
    setSavedNotice('Reset to default Vite /api proxy (http://127.0.0.1:8001).');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
          Application Settings
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Configure FastAPI endpoint routing, benchmark execution defaults, and inspect runtime infrastructure readiness.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#0C1322] p-6 space-y-5"
        >
          <h2 className="text-sm font-semibold text-slate-100">
            Backend API &amp; Benchmark Defaults
          </h2>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                FastAPI Backend Base URL (leave empty to use Vite dev proxy to 127.0.0.1:8001)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={apiBaseInput}
                  onChange={(e) => setApiBaseInput(e.target.value)}
                  placeholder="e.g. http://localhost:8001"
                  className="flex-1 rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleResetApiBase}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-800 bg-[#070B14] text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Default Warm-Up Executions
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={warmupInput}
                  onChange={(e) => setWarmupInput(Math.max(0, Math.min(10, Number(e.target.value))))}
                  className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Default Timed Repetitions
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={repsInput}
                  onChange={(e) => setRepsInput(Math.max(1, Math.min(30, Number(e.target.value))))}
                  className="w-full rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {savedNotice && (
            <div className="flex items-center gap-2 text-xs text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Preferences</span>
            </button>
          </div>
        </form>

        {/* Runtime Infrastructure Diagnostics */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800/90 bg-[#0C1322] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Runtime Infrastructure Status</h2>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between py-2 border-b border-slate-800/70">
              <span className="text-slate-400">FastAPI Backend</span>
              <StatusIndicator
                variant={health ? 'success' : 'error'}
                label={health ? 'Online' : 'Unreachable'}
              />
            </div>

            <div className="flex items-center justify-between py-2 border-b border-slate-800/70">
              <span className="text-slate-400">PostgreSQL Metadata Store</span>
              <StatusIndicator
                variant={health?.metadata_db_ready ? 'success' : 'error'}
                label={health?.metadata_db_ready ? 'Schema Ready' : 'Unavailable'}
              />
            </div>

            <div className="flex items-center justify-between py-2 border-b border-slate-800/70">
              <span className="text-slate-400">PostgreSQL Target Engine</span>
              <StatusIndicator
                variant={health?.postgresql?.connected ? 'success' : 'error'}
                label={health?.postgresql?.connected ? 'Connected' : 'Disconnected'}
              />
            </div>

            <div className="flex items-center justify-between py-2 border-b border-slate-800/70">
              <span className="text-slate-400">Apache HiveServer2</span>
              <StatusIndicator
                variant={health?.hive?.connected ? 'success' : 'error'}
                label={health?.hive?.connected ? 'Connected' : 'Disconnected'}
              />
            </div>
          </div>

          {(healthError || health?.metadata_db_error) && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-xs text-rose-300 break-words">
              {healthError || health?.metadata_db_error}
            </div>
          )}

          <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3.5 text-xs text-slate-400 space-y-1.5">
            <div className="font-medium text-slate-200">Local Launch Commands (Windows)</div>
            <p className="font-mono text-[11px] text-slate-300">
              setup.bat → start.bat
            </p>
            <p className="leading-relaxed">
              Starts FastAPI on port 8001 and React + Vite on port 3000. See{' '}
              <span className="font-mono text-cyan-300">docs/WINDOWS_HIVE_SETUP.md</span> for WSL2 Hadoop + HiveServer2 setup.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
