import math
import subprocess
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from app.core.config import logger, runtime_connections, settings
from app.schemas.api_schemas import ConnectionStatusOut
from app.services.pg_service import sanitize_table_name


def _json_safe_value(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return None
    if isinstance(val, (int, float, bool, str)):
        return val
    return str(val)


def _open_hive_connection():
    try:
        from pyhive import hive
    except ImportError as exc:
        raise RuntimeError(
            "PyHive dependency is not installed. Run pip install -r backend/requirements.txt."
        ) from exc

    connect_kwargs: dict[str, Any] = {
        "host": runtime_connections.hive_host,
        "port": runtime_connections.hive_port,
        "username": runtime_connections.hive_user,
        "database": runtime_connections.hive_db,
        "auth": runtime_connections.hive_auth_mode or "NONE",
    }
    if runtime_connections.hive_password:
        connect_kwargs["password"] = runtime_connections.hive_password

    return hive.connect(**connect_kwargs)


def test_hive_connection() -> ConnectionStatusOut:
    now_iso = datetime.now(timezone.utc).isoformat()
    start = time.perf_counter()
    try:
        conn = _open_hive_connection()
        try:
            cur = conn.cursor()
            cur.execute("SELECT version()")
            row = cur.fetchone()
            version_str = str(row[0]) if row else "Apache HiveServer2"
            cur.close()
        finally:
            conn.close()

        elapsed_ms = (time.perf_counter() - start) * 1000.0
        runtime_connections.hive_last_tested_at = now_iso
        runtime_connections.hive_last_connected = True
        runtime_connections.hive_last_latency_ms = elapsed_ms
        runtime_connections.hive_last_version = version_str
        runtime_connections.hive_last_error = None
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        runtime_connections.hive_last_tested_at = now_iso
        runtime_connections.hive_last_connected = False
        runtime_connections.hive_last_latency_ms = elapsed_ms
        runtime_connections.hive_last_version = None
        runtime_connections.hive_last_error = str(exc)
        logger.warning("HiveServer2 connection test failed: %s", exc)

    return get_hive_status()


def get_hive_status() -> ConnectionStatusOut:
    return ConnectionStatusOut(
        engine="hive",
        connected=runtime_connections.hive_last_connected,
        host=runtime_connections.hive_host,
        port=runtime_connections.hive_port,
        database=runtime_connections.hive_db,
        username=runtime_connections.hive_user,
        auth_mode=runtime_connections.hive_auth_mode,
        hdfs_uri=runtime_connections.hdfs_uri,
        hdfs_base_path=runtime_connections.hdfs_base_path,
        use_wsl=runtime_connections.hive_use_wsl,
        wsl_distro=runtime_connections.wsl_distro,
        has_password=bool(runtime_connections.hive_password),
        latency_ms=runtime_connections.hive_last_latency_ms,
        server_version=runtime_connections.hive_last_version,
        error=runtime_connections.hive_last_error,
        last_tested_at=runtime_connections.hive_last_tested_at,
    )


def _to_wsl_path(local_path: Path) -> str:
    resolved = str(local_path.resolve())
    if len(resolved) >= 2 and resolved[1] == ":":
        drive = resolved[0].lower()
        rest = resolved[2:].replace("\\", "/")
        return f"/mnt/{drive}{rest}"
    return resolved.replace("\\", "/")


def _run_hdfs_command(args: list[str]) -> None:
    if runtime_connections.hive_use_wsl:
        cmd = [
            "wsl",
            "-d",
            runtime_connections.wsl_distro or "Ubuntu",
            "--",
            settings.HDFS_CLI_COMMAND,
            *args,
        ]
    else:
        cmd = [settings.HDFS_CLI_COMMAND, *args]

    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    if proc.returncode != 0:
        err = proc.stderr.strip() or proc.stdout.strip() or f"Exit code {proc.returncode}"
        raise RuntimeError(f"HDFS command failed ({' '.join(cmd)}): {err}")


def load_dataframe_to_hive(
    df: pd.DataFrame, table_name: str, columns_meta: list[dict[str, Any]]
) -> tuple[int, str, float]:
    """Uploads clean CSV to HDFS and loads it into an Apache Hive table via HiveServer2."""
    safe_table = sanitize_table_name(table_name)
    start = time.perf_counter()

    col_defs: list[str] = []
    ordered_sql_cols: list[str] = []
    for col in columns_meta:
        sql_col = sanitize_table_name(col["sql_name"])
        hive_type = col["hive_type"]
        col_defs.append(f"`{sql_col}` {hive_type}")
        ordered_sql_cols.append(sql_col)

    df_export = df.copy()
    df_export.columns = ordered_sql_cols

    hdfs_dir = f"{runtime_connections.hdfs_base_path.rstrip('/')}/{safe_table}"
    hdfs_file = f"{hdfs_dir}/{safe_table}.csv"

    with tempfile.NamedTemporaryFile(
        mode="w", suffix=".csv", delete=False, encoding="utf-8", newline=""
    ) as tmp:
        tmp_path = Path(tmp.name)
        df_export.to_csv(tmp, index=False, header=False, na_rep="\\N")

    try:
        local_arg = _to_wsl_path(tmp_path) if runtime_connections.hive_use_wsl else str(tmp_path)
        _run_hdfs_command(["dfs", "-mkdir", "-p", hdfs_dir])
        _run_hdfs_command(["dfs", "-put", "-f", local_arg, hdfs_file])

        conn = _open_hive_connection()
        try:
            cur = conn.cursor()
            cur.execute(f"DROP TABLE IF EXISTS `{safe_table}`")
            create_sql = (
                f"CREATE EXTERNAL TABLE `{safe_table}` ({', '.join(col_defs)}) "
                f"ROW FORMAT SERDE 'org.apache.hadoop.hive.serde2.OpenCSVSerde' "
                f"WITH SERDEPROPERTIES ('separatorChar' = ',', 'quoteChar' = '\"', 'escapeChar' = '\\\\') "
                f"STORED AS TEXTFILE LOCATION '{hdfs_dir}' "
                f"TBLPROPERTIES ('serialization.null.format'='\\\\N')"
            )
            cur.execute(create_sql)
            cur.execute(f"SELECT COUNT(*) FROM `{safe_table}`")
            count_row = cur.fetchone()
            row_count = int(count_row[0]) if count_row else 0
            cur.close()
        finally:
            conn.close()
    finally:
        tmp_path.unlink(missing_ok=True)

    elapsed_ms = (time.perf_counter() - start) * 1000.0
    logger.info(
        "Loaded %d rows into Hive table '%s' (HDFS: %s) in %.2f ms",
        row_count,
        safe_table,
        hdfs_dir,
        elapsed_ms,
    )
    return row_count, hdfs_dir, elapsed_ms


def execute_hive_query(query: str, row_limit: int = 500) -> dict[str, Any]:
    cleaned_query = query.strip().rstrip(";")
    if not cleaned_query:
        raise ValueError("HiveQL query cannot be empty.")

    start = time.perf_counter()
    try:
        conn = _open_hive_connection()
        try:
            cur = conn.cursor()
            cur.execute(cleaned_query)
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            if cur.description:
                columns = [desc[0].split(".")[-1] for desc in cur.description]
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
                rows_returned = 0
            cur.close()
        finally:
            conn.close()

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
