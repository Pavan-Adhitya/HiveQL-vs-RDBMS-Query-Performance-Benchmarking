import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, MinusCircle } from 'lucide-react';

interface StatusIndicatorProps {
  variant: 'success' | 'warning' | 'error' | 'neutral';
  label: string;
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({ variant, label }) => {
  const config = {
    success: {
      icon: CheckCircle2,
      textClass: 'text-emerald-400',
    },
    warning: {
      icon: AlertTriangle,
      textClass: 'text-amber-400',
    },
    error: {
      icon: XCircle,
      textClass: 'text-rose-400',
    },
    neutral: {
      icon: MinusCircle,
      textClass: 'text-slate-400',
    },
  }[variant];

  const Icon = config.icon;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${config.textClass} whitespace-nowrap`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
