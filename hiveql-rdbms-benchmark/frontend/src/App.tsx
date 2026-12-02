import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cable,
  Code2,
  Database,
  FileSpreadsheet,
  Gauge,
  History,
  LayoutDashboard,
  Menu,
  Settings,
  X,
} from 'lucide-react';
import { api } from './services/api';
import type { NavSection, SystemHealthResponse } from './types/benchmark';
import { DashboardPage } from './pages/DashboardPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { QueryEditorPage } from './pages/QueryEditorPage';
import { BenchmarkPage } from './pages/BenchmarkPage';
import { ComparisonPage } from './pages/ComparisonPage';
import { HistoryPage } from './pages/HistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { ConnectionsPage } from './pages/ConnectionsPage';
import { SettingsPage } from './pages/SettingsPage';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'datasets', label: 'Datasets', icon: Database },
  { id: 'query-editor', label: 'Query Editor', icon: Code2 },
  { id: 'benchmark', label: 'Benchmark', icon: Gauge },
  { id: 'comparison', label: 'Comparison', icon: BarChart3 },
  { id: 'history', label: 'History', icon: History },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'connections', label: 'Connections', icon: Cable },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [defaultWarmup, setDefaultWarmup] = useState(1);
  const [defaultRepetitions, setDefaultRepetitions] = useState(5);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await api.getHealth();
      setHealth(res);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(
        err instanceof Error ? err.message : 'Unable to reach FastAPI backend.'
      );
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const handleNavigate = (section: NavSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/90 bg-[#090E1A] shrink-0">
        <div className="h-16 px-5 border-b border-slate-800/90 flex items-center">
          <span className="font-display text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
            HiveQL vs RDBMS
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-cyan-500/12 text-cyan-300 border border-cyan-500/25'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/90 text-xs space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span>PostgreSQL</span>
            <span
              className={
                health?.postgresql?.connected ? 'text-emerald-400 font-medium' : 'text-rose-400'
              }
            >
              {health?.postgresql?.connected ? 'Connected' : 'Offline'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>HiveServer2</span>
            <span
              className={
                health?.hive?.connected ? 'text-emerald-400 font-medium' : 'text-rose-400'
              }
            >
              {health?.hive?.connected ? 'Connected' : 'Offline'}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#090E1A] border-r border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-slate-100">
                HiveQL vs RDBMS
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-cyan-500/12 text-cyan-300 border border-cyan-500/25'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/90 bg-[#070B14]/95 backdrop-blur-xs flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-slate-400 truncate">
              <span>Benchmark Workbench</span>
              <span className="mx-2 text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="text-slate-100 font-medium">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('connections')}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-800 bg-[#0C1322] text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {health
                  ? `PG ${health.postgresql.connected ? 'On' : 'Off'} · Hive ${health.hive.connected ? 'On' : 'Off'}`
                  : 'API Offline'}
              </span>
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardPage
              health={health}
              healthError={healthError}
              onRefreshHealth={refreshHealth}
              onNavigate={handleNavigate}
            />
          )}
          {activeSection === 'datasets' && <DatasetsPage onNavigate={handleNavigate} />}
          {activeSection === 'query-editor' && <QueryEditorPage onNavigate={handleNavigate} />}
          {activeSection === 'benchmark' && (
            <BenchmarkPage
              onNavigate={handleNavigate}
              defaultWarmup={defaultWarmup}
              defaultRepetitions={defaultRepetitions}
            />
          )}
          {activeSection === 'comparison' && <ComparisonPage onNavigate={handleNavigate} />}
          {activeSection === 'history' && <HistoryPage onNavigate={handleNavigate} />}
          {activeSection === 'reports' && <ReportsPage onNavigate={handleNavigate} />}
          {activeSection === 'connections' && (
            <ConnectionsPage onRefreshHealth={refreshHealth} onNavigate={handleNavigate} />
          )}
          {activeSection === 'settings' && (
            <SettingsPage
              health={health}
              healthError={healthError}
              defaultWarmup={defaultWarmup}
              defaultRepetitions={defaultRepetitions}
              onUpdateBenchmarkDefaults={(w, r) => {
                setDefaultWarmup(w);
                setDefaultRepetitions(r);
              }}
              onRefreshHealth={refreshHealth}
            />
          )}
        </main>
      </div>
    </div>
  );
}
