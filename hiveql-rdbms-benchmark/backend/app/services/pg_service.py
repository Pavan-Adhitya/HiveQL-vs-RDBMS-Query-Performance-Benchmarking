import io
import math
import re
import time
from datetime import datetime, timezone
from typing import Any

import pandas as pd
import psycopg2

from app.core.config import logger, runtime_connections
from app.schemas.api_schemas import ConnectionStatusOut


IDENTIFIER_RE = re.compile(r"^[a-z_][a-z0-9_]{0,60}$")


def sanitize_table_name(raw_name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9_]+", "_", raw_name.lower()).strip("_")
    if not cleaned:
        cleaned = "benchmark_table"
    if cleaned[0].isdigit():
        cleaned = f"t_{cleaned}"
    cleaned = cleaned[:60]
    if not IDENTIFIER_RE.match(cleaned):
        raise ValueError(f"Invalid SQL table identifier: {raw_name}")
    return cleaned


def _json_safe_value(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return None
    if isinstance(val, (int, float, bool, str)):
        return val
    return str(val)


def _open_pg_connection():
    return psycopg2.connect(
        host=runtime_connections.pg_host,
        port=runtime_connections.pg_port,
        dbname=runtime_connections.pg_db,
        user=runtime_connections.pg_user,
        password=runtime_connections.pg_password,
        connect_timeout=5,
    )


def test_postgresql_connection() -> ConnectionStatusOut:
    now_iso = datetime.now(timezone.utc).isoformat()
    start = time.perf_counter()
    try:
        with _open_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT version();")
                row = cur.fetchone()
                version_str = str(row[0]) if row else "PostgreSQL"
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        runtime_connections.pg_last_tested_at = now_iso
        runtime_connections.pg_last_connected = True
        runtime_connections.pg_last_latency_ms = elapsed_ms
        runtime_connections.pg_last_version = version_str
        runtime_connections.pg_last_error = None
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        runtime_connections.pg_last_tested_at = now_iso
        runtime_connections.pg_last_connected = False
        runtime_connections.pg_last_latency_ms = elapsed_ms
        runtime_connections.pg_last_version = None
        runtime_connections.pg_last_error = str(exc)
        logger.warning("PostgreSQL connection test failed: %s", exc)

    return get_postgresql_status()


def get_postgresql_status() -> ConnectionStatusOut:
    return ConnectionStatusOut(
        engine="postgresql",
        connected=runtime_connections.pg_last_connected,
        host=runtime_connections.pg_host,
        port=runtime_connections.pg_port,
        database=runtime_connections.pg_db,
        username=runtime_connections.pg_user,
        has_password=bool(runtime_connections.pg_password),
        latency_ms=runtime_connections.pg_last_latency_ms,
        server_version=runtime_connections.pg_last_version,
        error=runtime_connections.pg_last_error,
        last_tested_at=runtime_connections.pg_last_tested_at,
    )


def load_dataframe_to_postgresql(
    df: pd.DataFrame, table_name: str, columns_meta: list[dict[str, Any]]
) -> tuple[int, float]:
    safe_table = sanitize_table_name(table_name)
    start = time.perf_counter()

    col_defs: list[str] = []
    ordered_sql_cols: list[str] = []
    for col in columns_meta:
        sql_col = sanitize_table_name(col["sql_name"])
        pg_type = col["pg_type"]
        col_defs.append(f'"{sql_col}" {pg_type}')
        ordered_sql_cols.append(sql_col)

    df_export = df.copy()
    df_export.columns = ordered_sql_cols

    csv_buffer = io.StringIO()
    df_export.to_csv(csv_buffer, index=False, header=False, na_rep="\\N")
    csv_buffer.seek(0)

    with _open_pg_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(f'DROP TABLE IF EXISTS "{safe_table}" CASCADE;')
            cur.execute(f'CREATE TABLE "{safe_table}" ({", ".join(col_defs)});')
            col_list = ", ".join(f'"{c}"' for c in ordered_sql_cols)
            cur.copy_expert(
                f"COPY \"{safe_table}\" ({col_list}) FROM STDIN WITH (FORMAT CSV, NULL '\\N')",
                csv_buffer,
            )
            cur.execute(f'SELECT COUNT(*) FROM "{safe_table}";')
            count_row = cur.fetchone()
            row_count = int(count_row[0]) if count_row else 0
        conn.commit()

    elapsed_ms = (time.perf_counter() - start) * 1000.0
    logger.info("Loaded %d rows into PostgreSQL table '%s' in %.2f ms", row_count, safe_table, elapsed_ms)
    return row_count, elapsed_ms


def execute_postgresql_query(query: str, row_limit: int = 500) -> dict[str, Any]:
    cleaned_query = query.strip()
    if not cleaned_query:
        raise ValueError("PostgreSQL query cannot be empty.")

    start = time.perf_counter()
    try:
        with _open_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(cleaned_query)
                elapsed_ms = (time.perf_counter() - start) * 1000.0
                if cur.description:
                    columns = [desc[0] for desc in cur.description]
                    fetched = cur.fetchmany(row_limit + 1)
                    truncated = len(fetched) > row_limit
                    rows_slice = fetched[:row_limit]
                    rows = [
                        {col: _json_safe_value(val) for col, val in zip(columns, row)}
                        for row in rows_slice
                    ]
                    rows_returned = len(rows_slice)
                else:
                    columns = []
                    rows = []
                    truncated = False
                    rows_returned = max(0, cur.rowcount)
                conn.commit()

        return {
            "status": "success",
            "execution_time_ms": elapsed_ms,
            "rows_returned": rows_returned,
            "columns": columns,
            "rows": rows,
            "truncated": truncated,
            "error": None,
        }
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        return {
            "status": "error",
            "execution_time_ms": elapsed_ms,
            "rows_returned": 0,
            "columns": [],
            "rows": [],
            "truncated": False,
            "error": str(exc).strip(),
        }
