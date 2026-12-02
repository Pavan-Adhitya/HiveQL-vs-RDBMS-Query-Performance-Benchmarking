import fs from 'fs';

export interface ColumnMeta {
  original_name: string;
  sql_name: string;
  inferred_type: 'integer' | 'float' | 'boolean' | 'datetime' | 'string';
  pg_type: string;
  hive_type: string;
  null_count: number;
  non_null_count: number;
  sample_values: string[];
}

export interface TableData {
  name: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

export function sanitizeIdentifier(raw: string): string {
  let cleaned = raw.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!cleaned) cleaned = 'col';
  if (/^\d/.test(cleaned)) cleaned = `t_${cleaned}`;
  return cleaned.slice(0, 60);
}

export function parseCsvBuffer(buf: Buffer): { headers: string[]; rawRows: string[][] } {
  const text = buf.toString('utf8').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }

  if (rows.length === 0) {
    return { headers: [], rawRows: [] };
  }
  return { headers: rows[0], rawRows: rows.slice(1) };
}

function coerceValue(raw: string, inferred: ColumnMeta['inferred_type']): unknown {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.toUpperCase() === 'NULL' || trimmed === '\\N') {
    return null;
  }
  if (inferred === 'integer') {
    const n = Number.parseInt(trimmed, 10);
    return Number.isNaN(n) ? null : n;
  }
  if (inferred === 'float') {
    const n = Number.parseFloat(trimmed);
    return Number.isNaN(n) ? null : n;
  }
  if (inferred === 'boolean') {
    return trimmed.toLowerCase() === 'true' || trimmed === '1';
  }
  return trimmed;
}

export function inspectCsvFile(filePath: string): {
  rowCount: number;
  columnsMeta: ColumnMeta[];
  typedRows: Record<string, unknown>[];
  validationStatus: 'valid' | 'warnings' | 'invalid';
  validationMessages: string[];
} {
  const buf = fs.readFileSync(filePath);
  const { headers, rawRows } = parseCsvBuffer(buf);

  if (headers.length === 0 || rawRows.length === 0) {
    return {
      rowCount: 0,
      columnsMeta: [],
      typedRows: [],
      validationStatus: 'invalid',
      validationMessages: ['CSV file contains zero rows or zero columns.'],
    };
  }

  const seenNames = new Map<string, number>();
  const sqlNames = headers.map((h, i) => {
    const base = sanitizeIdentifier(h || `col_${i + 1}`);
    const count = seenNames.get(base) ?? 0;
    seenNames.set(base, count + 1);
    return count === 0 ? base : `${base.slice(0, 54)}_${count}`;
  });

  const sampleSize = Math.min(rawRows.length, 500);
  const columnsMeta: ColumnMeta[] = headers.map((orig, colIdx) => {
    let intOk = true;
    let floatOk = true;
    let boolOk = true;
    let dateOk = true;
    let nonEmpty = 0;

    for (let r = 0; r < sampleSize; r++) {
      const val = (rawRows[r]?.[colIdx] ?? '').trim();
      if (!val || val.toUpperCase() === 'NULL' || val === '\\N') continue;
      nonEmpty++;
      if (!/^-?\d+$/.test(val)) intOk = false;
      if (!/^-?\d+(\.\d+)?$/.test(val)) floatOk = false;
      if (!/^(true|false|0|1)$/i.test(val)) boolOk = false;
      if (!/^\d{4}-\d{2}-\d{2}/.test(val)) dateOk = false;
    }

    let inferred: ColumnMeta['inferred_type'] = 'string';
    let pgType = 'TEXT';
    let hiveType = 'STRING';

    if (nonEmpty > 0) {
      if (intOk) {
        inferred = 'integer';
        pgType = 'BIGINT';
        hiveType = 'BIGINT';
      } else if (floatOk) {
        inferred = 'float';
        pgType = 'DOUBLE PRECISION';
        hiveType = 'DOUBLE';
      } else if (boolOk) {
        inferred = 'boolean';
        pgType = 'BOOLEAN';
        hiveType = 'BOOLEAN';
      } else if (dateOk) {
        inferred = 'datetime';
        pgType = 'TIMESTAMP';
        hiveType = 'TIMESTAMP';
      }
    }

    let nullCount = 0;
    const samples: string[] = [];
    for (let r = 0; r < rawRows.length; r++) {
      const val = (rawRows[r]?.[colIdx] ?? '').trim();
      if (!val || val.toUpperCase() === 'NULL' || val === '\\N') {
        nullCount++;
      } else if (samples.length < 3) {
        samples.push(val);
      }
    }

    return {
      original_name: orig,
      sql_name: sqlNames[colIdx],
      inferred_type: inferred,
      pg_type: pgType,
      hive_type: hiveType,
      null_count: nullCount,
      non_null_count: rawRows.length - nullCount,
      sample_values: samples,
    };
  });

  const typedRows: Record<string, unknown>[] = rawRows.map((rawRow) => {
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < columnsMeta.length; c++) {
      const meta = columnsMeta[c];
      obj[meta.sql_name] = coerceValue(rawRow[c] ?? '', meta.inferred_type);
    }
    return obj;
  });

  const messages: string[] = [];
  let status: 'valid' | 'warnings' | 'invalid' = 'valid';
  for (const col of columnsMeta) {
    if (col.non_null_count === 0) {
      status = 'warnings';
      messages.push(`Column '${col.original_name}' contains only NULL values.`);
    }
  }
  if (messages.length === 0) {
    messages.push(
      `Validated ${typedRows.length.toLocaleString('en-US')} rows and ${columnsMeta.length} columns cleanly.`
    );
  }

  return {
    rowCount: typedRows.length,
    columnsMeta,
    typedRows,
    validationStatus: status,
    validationMessages: messages,
  };
}

// --- Lightweight SQL / HiveQL Executor over registered tables ---

function splitTopLevelComma(expr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inQuote: string | null = null;
  let cur = '';
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (inQuote) {
      cur += ch;
      if (ch === inQuote && expr[i - 1] !== '\\') inQuote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      inQuote = ch;
      cur += ch;
    } else if (ch === '(') {
      depth++;
      cur += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function resolveField(row: Record<string, unknown>, rawIdent: string): unknown {
  const cleaned = rawIdent.replace(/["`]/g, '').trim();
  if (cleaned in row) return row[cleaned];
  const short = cleaned.includes('.') ? cleaned.split('.').pop()! : cleaned;
  if (short in row) return row[short];
  return undefined;
}

function parseLiteral(token: string): unknown {
  const t = token.trim();
  if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) {
    return t.slice(1, -1);
  }
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  if (/^true$/i.test(t)) return true;
  if (/^false$/i.test(t)) return false;
  if (/^null$/i.test(t)) return null;
  return undefined;
}

function evaluateWhereClause(
  rows: Record<string, unknown>[],
  whereExpr: string,
  tables: Map<string, TableData>
): Record<string, unknown>[] {
  // Handle scalar subquery like: col > (SELECT AVG(col) FROM tbl)
  let resolvedWhere = whereExpr.trim();
  const subMatch = resolvedWhere.match(/\(\s*(SELECT\s+[\s\S]+?)\s*\)/i);
  if (subMatch) {
    const subRes = executeSqlOverTables(subMatch[1], tables);
    const firstRow = subRes.rows[0];
    const firstVal = firstRow ? Object.values(firstRow)[0] : 0;
    const replacement = typeof firstVal === 'string' ? `'${firstVal}'` : String(firstVal ?? 0);
    resolvedWhere = resolvedWhere.replace(subMatch[0], replacement);
  }

  const orClauses = resolvedWhere.split(/\bOR\b/i);

  const evalSingleCondition = (row: Record<string, unknown>, cond: string): boolean => {
    const c = cond.trim().replace(/^\((.*)\)$/, '$1').trim();
    const m = c.match(/^(.+?)\s*(>=|<=|!=|<>|=|>|<)\s*(.+)$/);
    if (!m) return true;
    const [, leftRaw, op, rightRaw] = m;
    const leftVal = resolveField(row, leftRaw) ?? parseLiteral(leftRaw);
    const rightVal = parseLiteral(rightRaw) ?? resolveField(row, rightRaw);

    if (leftVal === null || leftVal === undefined || rightVal === null || rightVal === undefined) {
      return false;
    }

    const lNum = typeof leftVal === 'number' ? leftVal : Number(leftVal);
    const rNum = typeof rightVal === 'number' ? rightVal : Number(rightVal);
    const bothNumeric =
      !Number.isNaN(lNum) && !Number.isNaN(rNum) && String(leftVal) !== '' && String(rightVal) !== '';

    const a = bothNumeric ? lNum : String(leftVal);
    const b = bothNumeric ? rNum : String(rightVal);

    switch (op) {
      case '=':
        return a === b;
      case '!=':
      case '<>':
        return a !== b;
      case '>':
        return a > b;
      case '>=':
        return a >= b;
      case '<':
        return a < b;
      case '<=':
        return a <= b;
      default:
        return true;
    }
  };

  return rows.filter((row) =>
    orClauses.some((orPart) =>
      orPart
        .split(/\bAND\b/i)
        .every((andPart) => evalSingleCondition(row, andPart))
    )
  );
}

interface SelectItem {
  expr: string;
  alias: string;
}

function parseSelectItems(selectPart: string): SelectItem[] {
  return splitTopLevelComma(selectPart).map((raw) => {
    const asMatch = raw.match(/^([\s\S]+?)\s+AS\s+([A-Za-z_][A-Za-z0-9_]*|"[^"]+"|`[^`]+`)$/i);
    if (asMatch) {
      return {
        expr: asMatch[1].trim(),
        alias: asMatch[2].replace(/["`]/g, '').trim(),
      };
    }
    const clean = raw.trim();
    const colShort = clean.includes('(')
      ? clean.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, '')
      : clean.replace(/["`]/g, '').split('.').pop() || clean;
    return { expr: clean, alias: colShort };
  });
}

function computeAggregate(
  exprRaw: string,
  groupRows: Record<string, unknown>[]
): unknown {
  let expr = exprRaw.trim().replace(/::numeric/gi, '');
  let roundDecimals: number | null = null;
  const roundMatch = expr.match(/^ROUND\s*\(\s*([\s\S]+)\s*,\s*(\d+)\s*\)$/i);
  if (roundMatch) {
    expr = roundMatch[1].trim();
    roundDecimals = Number.parseInt(roundMatch[2], 10);
  }

  let val: unknown = null;
  const aggMatch = expr.match(/^(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*([\s\S]+?)\s*\)$/i);
  if (aggMatch) {
    const fn = aggMatch[1].toUpperCase();
    const arg = aggMatch[2].trim();
    if (fn === 'COUNT') {
      if (arg === '*') {
        val = groupRows.length;
      } else {
        val = groupRows.filter((r) => {
          const v = resolveField(r, arg);
          return v !== null && v !== undefined;
        }).length;
      }
    } else {
      const nums = groupRows
        .map((r) => Number(resolveField(r, arg)))
        .filter((n) => !Number.isNaN(n));
      if (nums.length === 0) {
        val = null;
      } else if (fn === 'SUM') {
        val = nums.reduce((a, b) => a + b, 0);
      } else if (fn === 'AVG') {
        val = nums.reduce((a, b) => a + b, 0) / nums.length;
      } else if (fn === 'MIN') {
        val = Math.min(...nums);
      } else if (fn === 'MAX') {
        val = Math.max(...nums);
      }
    }
  } else {
    val = groupRows[0] ? resolveField(groupRows[0], expr) ?? null : null;
  }

  if (roundDecimals !== null && typeof val === 'number') {
    const factor = Math.pow(10, roundDecimals);
    return Math.round(val * factor) / factor;
  }
  return val;
}

export function executeSqlOverTables(
  rawQuery: string,
  tables: Map<string, TableData>,
  rowLimit = 500
): {
  columns: string[];
  rows: Record<string, unknown>[];
  rowsReturned: number;
  truncated: boolean;
} {
  const query = rawQuery.trim().replace(/;+\s*$/, '');
  if (!query) {
    throw new Error('Query cannot be empty.');
  }

  if (/^SHOW\s+TABLES$/i.test(query)) {
    const list = Array.from(tables.keys()).map((t) => ({ table_name: t }));
    return {
      columns: ['table_name'],
      rows: list,
      rowsReturned: list.length,
      truncated: false,
    };
  }

  if (/^SELECT\s+version\(\s*\)$/i.test(query)) {
    return {
      columns: ['version'],
      rows: [{ version: 'Preview Local Analytical Engine (CSV/TS)' }],
      rowsReturned: 1,
      truncated: false,
    };
  }

  // Extract SELECT ... FROM ...
  const selectMatch = query.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+([\s\S]+)$/i);
  if (!selectMatch) {
    throw new Error('Only SELECT and SHOW TABLES queries are supported in Preview Engine.');
  }

  const selectPart = selectMatch[1].trim();
  let rest = selectMatch[2].trim();

  // Extract LIMIT
  let limitVal = rowLimit;
  const limitMatch = rest.match(/\bLIMIT\s+(\d+)\s*$/i);
  if (limitMatch) {
    limitVal = Math.min(rowLimit, Number.parseInt(limitMatch[1], 10));
    rest = rest.slice(0, limitMatch.index).trim();
  }

  // Extract ORDER BY
  let orderBySpecs: Array<{ col: string; desc: boolean }> = [];
  const orderMatch = rest.match(/\bORDER\s+BY\s+([\s\S]+)$/i);
  if (orderMatch) {
    orderBySpecs = splitTopLevelComma(orderMatch[1]).map((spec) => {
      const parts = spec.trim().split(/\s+/);
      const dir = parts[parts.length - 1]?.toUpperCase();
      if (dir === 'DESC' || dir === 'ASC') {
        return {
          col: parts.slice(0, -1).join(' ').replace(/["`]/g, ''),
          desc: dir === 'DESC',
        };
      }
      return { col: spec.replace(/["`]/g, '').trim(), desc: false };
    });
    rest = rest.slice(0, orderMatch.index).trim();
  }

  // Extract GROUP BY
  let groupByCols: string[] = [];
  const groupMatch = rest.match(/\bGROUP\s+BY\s+([\s\S]+)$/i);
  if (groupMatch) {
    groupByCols = splitTopLevelComma(groupMatch[1]).map((c) =>
      c.replace(/["`]/g, '').trim()
    );
    rest = rest.slice(0, groupMatch.index).trim();
  }

  // Extract WHERE (outside nested parentheses)
  let wherePart = '';
  let depth = 0;
  let inQ: string | null = null;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (inQ) {
      if (ch === inQ && rest[i - 1] !== '\\') inQ = null;
      continue;
    }
    if (ch === "'" || ch === '"') inQ = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && /^WHERE\b/i.test(rest.slice(i))) {
      wherePart = rest.slice(i + 5).trim();
      rest = rest.slice(0, i).trim();
      break;
    }
  }

  // Parse FROM + optional JOIN
  let workingRows: Record<string, unknown>[] = [];
  let sourceColumns: string[] = [];

  const joinMatch = rest.match(
    /^([A-Za-z_][A-Za-z0-9_]*)(?:\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*))?\s+(INNER\s+JOIN|LEFT\s+JOIN|JOIN|CROSS\s+JOIN)\s+([\s\S]+)$/i
  );

  if (joinMatch) {
    const leftTableName = sanitizeIdentifier(joinMatch[1]);
    const leftAlias = joinMatch[2] || leftTableName;
    const joinType = joinMatch[3].toUpperCase();
    const joinRight = joinMatch[4].trim();

    const leftTbl = tables.get(leftTableName);
    if (!leftTbl) {
      throw new Error(`Table '${joinMatch[1]}' does not exist. Load a dataset first.`);
    }

    // Check subquery right side: (SELECT ...) alias ON ...
    let rightRows: Record<string, unknown>[] = [];
    let rightAlias = 'b';
    let onExpr = '';

    const subRightMatch = joinRight.match(
      /^\(\s*([\s\S]+?)\s*\)\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*)(?:\s+ON\s+([\s\S]+))?$/i
    );
    if (subRightMatch) {
      const subRes = executeSqlOverTables(subRightMatch[1], tables, 50000);
      rightRows = subRes.rows;
      rightAlias = subRightMatch[2];
      onExpr = subRightMatch[3] || '';
    } else {
      const tblRightMatch = joinRight.match(
        /^([A-Za-z_][A-Za-z0-9_]*)(?:\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*))?(?:\s+ON\s+([\s\S]+))?$/i
      );
      if (!tblRightMatch) {
        throw new Error('Unsupported JOIN syntax.');
      }
      const rightTbl = tables.get(sanitizeIdentifier(tblRightMatch[1]));
      if (!rightTbl) {
        throw new Error(`Table '${tblRightMatch[1]}' does not exist.`);
      }
      rightRows = rightTbl.rows;
      rightAlias = tblRightMatch[2] || tblRightMatch[1];
      onExpr = tblRightMatch[3] || '';
    }

    if (joinType.includes('CROSS')) {
      for (const lRow of leftTbl.rows) {
        for (const rRow of rightRows) {
          const merged: Record<string, unknown> = { ...rRow, ...lRow };
          for (const [k, v] of Object.entries(lRow)) merged[`${leftAlias}.${k}`] = v;
          for (const [k, v] of Object.entries(rRow)) merged[`${rightAlias}.${k}`] = v;
          workingRows.push(merged);
        }
      }
    } else {
      const onParts = onExpr.match(/^(.+?)\s*=\s*(.+)$/);
      if (!onParts) {
        throw new Error('JOIN requires an equality ON condition.');
      }
      const [, onLeft, onRight] = onParts;
      const rightIndex = new Map<string, Record<string, unknown>[]>();
      for (const rRow of rightRows) {
        const keyVal = resolveField(rRow, onRight) ?? resolveField(rRow, onLeft);
        const keyStr = String(keyVal ?? '');
        const bucket = rightIndex.get(keyStr);
        if (bucket) bucket.push(rRow);
        else rightIndex.set(keyStr, [rRow]);
      }

      for (const lRow of leftTbl.rows) {
        const lKey = String(resolveField(lRow, onLeft) ?? resolveField(lRow, onRight) ?? '');
        const matches = rightIndex.get(lKey) || [];
        for (const rRow of matches) {
          const merged: Record<string, unknown> = { ...rRow, ...lRow };
          for (const [k, v] of Object.entries(lRow)) merged[`${leftAlias}.${k}`] = v;
          for (const [k, v] of Object.entries(rRow)) merged[`${rightAlias}.${k}`] = v;
          workingRows.push(merged);
        }
      }
    }
    sourceColumns = leftTbl.columns;
  } else {
    const tblMatch = rest.match(/^([A-Za-z_][A-Za-z0-9_]*)(?:\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*))?$/i);
    if (!tblMatch) {
      throw new Error(`Unsupported FROM clause: ${rest}`);
    }
    const tblName = sanitizeIdentifier(tblMatch[1]);
    const alias = tblMatch[2];
    const tbl = tables.get(tblName);
    if (!tbl) {
      throw new Error(`Table '${tblMatch[1]}' does not exist. Load a dataset first.`);
    }
    sourceColumns = tbl.columns;
    workingRows = alias
      ? tbl.rows.map((r) => {
          const out: Record<string, unknown> = { ...r };
          for (const [k, v] of Object.entries(r)) out[`${alias}.${k}`] = v;
          return out;
        })
      : tbl.rows;
  }

  if (wherePart) {
    workingRows = evaluateWhereClause(workingRows, wherePart, tables);
  }

  const hasAggregations = /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(selectPart);
  let outputRows: Record<string, unknown>[] = [];
  let outputColumns: string[] = [];

  if (selectPart === '*') {
    outputColumns = sourceColumns;
    outputRows = workingRows.map((r) => {
      const projected: Record<string, unknown> = {};
      for (const c of sourceColumns) projected[c] = r[c] ?? null;
      return projected;
    });
  } else {
    const selectItems = parseSelectItems(selectPart);
    outputColumns = selectItems.map((s) => s.alias);

    if (groupByCols.length > 0 || hasAggregations) {
      const groups = new Map<string, Record<string, unknown>[]>();
      if (groupByCols.length === 0) {
        groups.set('__all__', workingRows);
      } else {
        for (const r of workingRows) {
          const key = groupByCols.map((g) => String(resolveField(r, g) ?? 'NULL')).join('||');
          const bucket = groups.get(key);
          if (bucket) bucket.push(r);
          else groups.set(key, [r]);
        }
      }

      for (const grpRows of groups.values()) {
        const record: Record<string, unknown> = {};
        for (const item of selectItems) {
          record[item.alias] = computeAggregate(item.expr, grpRows);
        }
        outputRows.push(record);
      }
    } else {
      outputRows = workingRows.map((r) => {
        const record: Record<string, unknown> = {};
        for (const item of selectItems) {
          record[item.alias] = resolveField(r, item.expr) ?? null;
        }
        return record;
      });
    }
  }

  if (orderBySpecs.length > 0) {
    outputRows.sort((a, b) => {
      for (const spec of orderBySpecs) {
        const av = resolveField(a, spec.col);
        const bv = resolveField(b, spec.col);
        if (av === bv) continue;
        if (av === null || av === undefined) return spec.desc ? 1 : -1;
        if (bv === null || bv === undefined) return spec.desc ? -1 : 1;
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv));
        if (cmp !== 0) return spec.desc ? -cmp : cmp;
      }
      return 0;
    });
  }

  const truncated = outputRows.length > limitVal;
  const sliced = outputRows.slice(0, limitVal);

  return {
    columns: outputColumns,
    rows: sliced,
    rowsReturned: sliced.length,
    truncated,
  };
}
