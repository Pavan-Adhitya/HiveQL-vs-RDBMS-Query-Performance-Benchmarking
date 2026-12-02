import React, { useMemo, useRef } from 'react';

interface SqlCodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  dialect: 'postgresql' | 'hiveql';
  placeholder?: string;
  minHeight?: number;
  readOnly?: boolean;
}

const SQL_KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'GROUP',
  'BY',
  'ORDER',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'JOIN',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'OUTER',
  'CROSS',
  'ON',
  'AS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'EXISTS',
  'BETWEEN',
  'LIKE',
  'IS',
  'NULL',
  'ASC',
  'DESC',
  'DISTINCT',
  'UNION',
  'ALL',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'WITH',
  'OVER',
  'PARTITION',
  'SHOW',
  'TABLES',
  'DATABASES',
  'DESCRIBE',
  'EXPLAIN',
  'CREATE',
  'TABLE',
  'STORED',
  'PARQUET',
  'EXTERNAL',
  'LOCATION',
]);

const SQL_FUNCTIONS = new Set([
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'ROUND',
  'COALESCE',
  'CAST',
  'SUBSTR',
  'SUBSTRING',
  'LOWER',
  'UPPER',
  'TRIM',
  'LENGTH',
  'YEAR',
  'MONTH',
  'DAY',
  'DATE_TRUNC',
  'ROW_NUMBER',
  'RANK',
  'DENSE_RANK',
]);

function highlightSqlTokens(code: string): React.ReactNode[] {
  const tokenRegex =
    /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[(),.;=*<>!+\-/]+|\s+)/g;
  const parts = code.match(tokenRegex) || [];

  return parts.map((part, idx) => {
    if (part.startsWith('--') || part.startsWith('/*')) {
      return (
        <span key={idx} className="text-slate-500 italic">
          {part}
        </span>
      );
    }
    if (part.startsWith("'") || part.startsWith('"')) {
      return (
        <span key={idx} className="text-emerald-400">
          {part}
        </span>
      );
    }
    if (/^\d+(?:\.\d+)?$/.test(part)) {
      return (
        <span key={idx} className="text-amber-300">
          {part}
        </span>
      );
    }
    const upper = part.toUpperCase();
    if (SQL_KEYWORDS.has(upper)) {
      return (
        <span key={idx} className="text-cyan-400 font-semibold">
          {part}
        </span>
      );
    }
    if (SQL_FUNCTIONS.has(upper)) {
      return (
        <span key={idx} className="text-sky-300">
          {part}
        </span>
      );
    }
    if (/^[(),.;=*<>!+\-/]+$/.test(part)) {
      return (
        <span key={idx} className="text-slate-400">
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export const SqlCodeEditor: React.FC<SqlCodeEditorProps> = ({
  value,
  onChange,
  dialect,
  placeholder,
  minHeight = 200,
  readOnly = false,
}) => {
  const preRef = useRef<HTMLPreElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const lineCount = useMemo(() => Math.max(1, value.split('\n').length), [value]);
  const highlighted = useMemo(() => highlightSqlTokens(value), [value]);

  const handleScroll = () => {
    if (preRef.current && textareaRef.current) {
      preRef.current.scrollTop = textareaRef.current.scrollTop;
      preRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  return (
    <div
      className="relative flex rounded-lg border border-slate-800 bg-[#060A13] font-mono text-[13px] leading-6 overflow-hidden focus-within:border-cyan-500/60 transition-colors"
      style={{ minHeight }}
    >
      {/* Line numbers */}
      <div
        aria-hidden="true"
        className="select-none py-3 px-2.5 text-right text-slate-600 bg-[#080D18] border-r border-slate-800/80 min-w-[2.75rem] tabular-nums"
      >
        {Array.from({ length: lineCount }).map((_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>

      {/* Overlay syntax-highlighted layer + transparent editable textarea */}
      <div className="relative flex-1 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          className="pointer-events-none m-0 p-3 font-mono text-[13px] leading-6 text-slate-100 whitespace-pre-wrap break-words overflow-auto h-full"
          style={{ minHeight }}
        >
          {value ? highlighted : <span className="text-slate-600">{placeholder}</span>}
          {'\n'}
        </pre>

        <textarea
          ref={textareaRef}
          value={value}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={dialect === 'postgresql' ? 'PostgreSQL SQL Editor' : 'Apache HiveQL Editor'}
          placeholder={placeholder}
          className="absolute inset-0 w-full h-full resize-none bg-transparent p-3 font-mono text-[13px] leading-6 text-transparent caret-cyan-400 focus:outline-none whitespace-pre-wrap break-words overflow-auto selection:bg-cyan-500/25"
          style={{ minHeight }}
        />
      </div>
    </div>
  );
};
