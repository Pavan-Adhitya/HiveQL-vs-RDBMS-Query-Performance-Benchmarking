import math
import re
from pathlib import Path
from typing import Any
from uuid import uuid4

import pandas as pd
import pyarrow.parquet as pq

from app.core.config import UPLOAD_DIR
from app.services.pg_service import sanitize_table_name


ALLOWED_EXTENSIONS = {".csv", ".parquet"}


def resolve_safe_upload_path(file_path: str) -> Path:
    base = UPLOAD_DIR.resolve()
    candidate = Path(file_path)
    resolved = (base / candidate).resolve() if not candidate.is_absolute() else candidate.resolve()
    if not resolved.is_relative_to(base):
        raise ValueError("Unsafe file path outside upload directory.")
    return resolved


def read_dataframe(file_path: Path, file_format: str) -> pd.DataFrame:
    if file_format == "csv":
        return pd.read_csv(file_path, low_memory=False)
    if file_format == "parquet":
        table = pq.read_table(file_path)
        return table.to_pandas()
    raise ValueError(f"Unsupported file format: {file_format}")


def _infer_column_types(series: pd.Series) -> tuple[str, str, str]:
    dtype = series.dtype
    if pd.api.types.is_bool_dtype(dtype):
        return "boolean", "BOOLEAN", "BOOLEAN"
    if pd.api.types.is_integer_dtype(dtype):
        return "integer", "BIGINT", "BIGINT"
    if pd.api.types.is_float_dtype(dtype):
        return "float", "DOUBLE PRECISION", "DOUBLE"
    if pd.api.types.is_datetime64_any_dtype(dtype):
        return "datetime", "TIMESTAMP", "TIMESTAMP"
    return "string", "TEXT", "STRING"


def _make_unique_sql_names(columns: list[Any]) -> list[str]:
    seen: dict[str, int] = {}
    result: list[str] = []
    for idx, col in enumerate(columns):
        base = sanitize_table_name(str(col) if col is not None else f"col_{idx + 1}")
        if base in seen:
            seen[base] += 1
            candidate = f"{base[:54]}_{seen[base]}"
        else:
            seen[base] = 0
            candidate = base
        result.append(candidate)
    return result


def save_and_inspect_upload(
    filename: str, content: bytes
) -> tuple[Path, str, int, pd.DataFrame, list[dict[str, Any]], str, list[str]]:
    safe_name = Path(filename).name
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError("Only .csv and .parquet files are supported.")

    file_format = "csv" if ext == ".csv" else "parquet"
    unique_filename = f"{uuid4().hex}_{re.sub(r'[^A-Za-z0-9._-]+', '_', safe_name)}"
    dest_path = (UPLOAD_DIR / unique_filename).resolve()
    if not dest_path.is_relative_to(UPLOAD_DIR.resolve()):
        raise ValueError("Invalid destination path.")

    dest_path.write_bytes(content)
    file_size_bytes = len(content)

    try:
        df = read_dataframe(dest_path, file_format)
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise ValueError(f"Failed to parse {file_format.upper()} file: {exc}") from exc

    validation_messages: list[str] = []
    validation_status = "valid"

    if df.empty or len(df.columns) == 0:
        validation_status = "invalid"
        validation_messages.append("Dataset contains zero rows or zero columns.")

    sql_names = _make_unique_sql_names(list(df.columns))
    columns_meta: list[dict[str, Any]] = []

    for orig_col, sql_col in zip(df.columns, sql_names):
        series = df[orig_col]
        inferred, pg_type, hive_type = _infer_column_types(series)
        null_count = int(series.isna().sum())
        non_null_count = int(series.notna().sum())

        if non_null_count == 0 and len(df) > 0:
            if validation_status == "valid":
                validation_status = "warnings"
            validation_messages.append(
                f"Column '{orig_col}' contains only NULL values."
            )
        elif null_count > 0:
            pct = (null_count / max(1, len(df))) * 100.0
            if pct > 50.0:
                if validation_status == "valid":
                    validation_status = "warnings"
                validation_messages.append(
                    f"Column '{orig_col}' has {pct:.1f}% missing values ({null_count} nulls)."
                )

        sample_vals = [
            str(v) for v in series.dropna().head(3).tolist()
        ]
        columns_meta.append(
            {
                "original_name": str(orig_col),
                "sql_name": sql_col,
                "inferred_type": inferred,
                "pg_type": pg_type,
                "hive_type": hive_type,
                "null_count": null_count,
                "non_null_count": non_null_count,
                "sample_values": sample_vals,
            }
        )

    if str(orig_list := [str(c) for c in df.columns]) and len(set(orig_list)) != len(orig_list):
        if validation_status == "valid":
            validation_status = "warnings"
        validation_messages.append("Duplicate column headers were disambiguated automatically.")

    if not validation_messages:
        validation_messages.append(
            f"Validated {len(df):,} rows and {len(columns_meta)} columns cleanly."
        )

    return dest_path, file_format, file_size_bytes, df, columns_meta, validation_status, validation_messages


def preview_dataframe_rows(df: pd.DataFrame, limit: int = 50) -> tuple[list[str], list[dict[str, Any]]]:
    subset = df.head(limit)
    columns = [str(c) for c in subset.columns]
    rows: list[dict[str, Any]] = []
    for _, row in subset.iterrows():
        record: dict[str, Any] = {}
        for col in columns:
            val = row[col]
            if pd.isna(val):
                record[col] = None
            elif isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
                record[col] = None
            elif isinstance(val, (int, float, bool, str)):
                record[col] = val
            else:
                record[col] = str(val)
        rows.append(record)
    return columns, rows
