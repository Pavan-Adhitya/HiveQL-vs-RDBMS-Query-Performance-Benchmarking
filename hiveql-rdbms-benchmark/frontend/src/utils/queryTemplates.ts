import type { DatasetRecord } from '../types/benchmark';

export interface QueryPairTemplate {
  id: string;
  label: string;
  category: string;
  description: string;
  pgSql: (table: string, numericCol: string, groupCol: string) => string;
  hiveQl: (table: string, numericCol: string, groupCol: string) => string;
}

export const QUERY_TEMPLATES: QueryPairTemplate[] = [
  {
    id: 'select-where',
    label: 'Filtered Scan (SELECT + WHERE)',
    category: 'SELECT / Filter',
    description: 'Point/range predicate scan returning matching rows with projection.',
    pgSql: (t, numCol, grpCol) =>
      `SELECT ${grpCol}, ${numCol}\nFROM ${t}\nWHERE ${numCol} > 100\nORDER BY ${numCol} DESC\nLIMIT 100;`,
    hiveQl: (t, numCol, grpCol) =>
      `SELECT ${grpCol}, ${numCol}\nFROM ${t}\nWHERE ${numCol} > 100\nORDER BY ${numCol} DESC\nLIMIT 100`,
  },
  {
    id: 'agg-summary',
    label: 'Full Table Aggregation (COUNT, SUM, AVG)',
    category: 'Aggregation (COUNT/SUM/AVG)',
    description: 'Full-scan summary metrics across all records in the dataset.',
    pgSql: (t, numCol) =>
      `SELECT\n  COUNT(*) AS total_rows,\n  SUM(${numCol}) AS sum_metric,\n  AVG(${numCol}) AS avg_metric,\n  MIN(${numCol}) AS min_metric,\n  MAX(${numCol}) AS max_metric\nFROM ${t};`,
    hiveQl: (t, numCol) =>
      `SELECT\n  COUNT(*) AS total_rows,\n  SUM(${numCol}) AS sum_metric,\n  AVG(${numCol}) AS avg_metric,\n  MIN(${numCol}) AS min_metric,\n  MAX(${numCol}) AS max_metric\nFROM ${t}`,
  },
  {
    id: 'group-order',
    label: 'Grouped Aggregation (GROUP BY + ORDER BY)',
    category: 'GROUP BY + ORDER BY',
    description: 'Groups records by category/dimension and sorts aggregated totals.',
    pgSql: (t, numCol, grpCol) =>
      `SELECT\n  ${grpCol},\n  COUNT(*) AS record_count,\n  ROUND(AVG(${numCol})::numeric, 2) AS avg_value,\n  SUM(${numCol}) AS total_value\nFROM ${t}\nGROUP BY ${grpCol}\nORDER BY total_value DESC\nLIMIT 50;`,
    hiveQl: (t, numCol, grpCol) =>
      `SELECT\n  ${grpCol},\n  COUNT(*) AS record_count,\n  ROUND(AVG(${numCol}), 2) AS avg_value,\n  SUM(${numCol}) AS total_value\nFROM ${t}\nGROUP BY ${grpCol}\nORDER BY total_value DESC\nLIMIT 50`,
  },
  {
    id: 'subquery',
    label: 'Above-Average Subquery',
    category: 'Subquery',
    description: 'Filters records exceeding the global mean computed via scalar subquery.',
    pgSql: (t, numCol, grpCol) =>
      `SELECT ${grpCol}, COUNT(*) AS high_value_rows, AVG(${numCol}) AS mean_val\nFROM ${t}\nWHERE ${numCol} > (\n  SELECT AVG(${numCol}) FROM ${t}\n)\nGROUP BY ${grpCol}\nORDER BY high_value_rows DESC\nLIMIT 25;`,
    hiveQl: (t, numCol, grpCol) =>
      `SELECT t.${grpCol}, COUNT(*) AS high_value_rows, AVG(t.${numCol}) AS mean_val\nFROM ${t} t\nCROSS JOIN (SELECT AVG(${numCol}) AS global_avg FROM ${t}) stats\nWHERE t.${numCol} > stats.global_avg\nGROUP BY t.${grpCol}\nORDER BY high_value_rows DESC\nLIMIT 25`,
  },
  {
    id: 'self-join',
    label: 'Self/Dimension JOIN Benchmark',
    category: 'JOIN',
    description: 'Joins grouped dimension metrics back to filtered transactions.',
    pgSql: (t, numCol, grpCol) =>
      `SELECT\n  a.${grpCol},\n  COUNT(*) AS matching_rows,\n  SUM(a.${numCol}) AS total_amount,\n  b.group_avg\nFROM ${t} a\nINNER JOIN (\n  SELECT ${grpCol}, AVG(${numCol}) AS group_avg\n  FROM ${t}\n  GROUP BY ${grpCol}\n) b ON a.${grpCol} = b.${grpCol}\nWHERE a.${numCol} >= b.group_avg\nGROUP BY a.${grpCol}, b.group_avg\nORDER BY total_amount DESC\nLIMIT 25;`,
    hiveQl: (t, numCol, grpCol) =>
      `SELECT\n  a.${grpCol},\n  COUNT(*) AS matching_rows,\n  SUM(a.${numCol}) AS total_amount,\n  b.group_avg\nFROM ${t} a\nINNER JOIN (\n  SELECT ${grpCol}, AVG(${numCol}) AS group_avg\n  FROM ${t}\n  GROUP BY ${grpCol}\n) b ON a.${grpCol} = b.${grpCol}\nWHERE a.${numCol} >= b.group_avg\nGROUP BY a.${grpCol}, b.group_avg\nORDER BY total_amount DESC\nLIMIT 25`,
  },
];

export function resolveColumnsForDataset(dataset?: DatasetRecord | null): {
  pgTable: string;
  hiveTable: string;
  numericCol: string;
  groupCol: string;
} {
  if (!dataset) {
    return {
      pgTable: 'ecommerce_orders',
      hiveTable: 'ecommerce_orders',
      numericCol: 'total_amount',
      groupCol: 'category',
    };
  }

  const pgTable = dataset.pg_table_name || dataset.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const hiveTable = dataset.hive_table_name || pgTable;
  const numCandidate = dataset.columns.find(
    (c) => c.inferred_type === 'float' || c.inferred_type === 'integer'
  );
  const strCandidate = dataset.columns.find((c) => c.inferred_type === 'string');

  return {
    pgTable,
    hiveTable,
    numericCol: numCandidate?.sql_name || dataset.columns[0]?.sql_name || 'id',
    groupCol: strCandidate?.sql_name || dataset.columns[0]?.sql_name || 'category',
  };
}
