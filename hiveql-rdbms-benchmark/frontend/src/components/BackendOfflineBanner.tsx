import React from 'react';
import { AlertTriangle, RefreshCw, Settings } from 'lucide-react';
import type { NavSection } from '../types/benchmark';

interface BackendOfflineBannerProps {
  message: string;
  onRetry: () => void;
  onNavigate?: (section: NavSection) => void;
  retrying?: boolean;
}

export const BackendOfflineBanner: React.FC<BackendOfflineBannerProps> = ({
  message,
  onRetry,
  onNavigate,
  retrying = false,
}) => {
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-amber-200">Backend Service Unavailable</p>
          <p className="text-xs text-slate-300 leading-relaxed">{message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>API Settings</span>
          </button>
        )}
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
          <span>{retrying ? 'Checking...' : 'Retry Connection'}</span>
        </button>
      </div>
    </div>
  );
};
