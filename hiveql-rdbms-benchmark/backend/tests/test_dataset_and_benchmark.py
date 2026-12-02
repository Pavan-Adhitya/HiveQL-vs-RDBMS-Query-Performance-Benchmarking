import io
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import UPLOAD_DIR  # noqa: E402
from app.db.models import BenchmarkRun  # noqa: E402
from app.main import app  # noqa: E402
from app.services.benchmark_engine import _compute_stats  # noqa: E402
from app.services.dataset_service import (  # noqa: E402
    preview_dataframe_rows,
    resolve_safe_upload_path,
    save_and_inspect_upload,
)
from app.services.pg_service import sanitize_table_name  # noqa: E402
from app.services.report_service import (  # noqa: E402
    build_csv_report,
    build_excel_report,
    build_pdf_report,
)


def test_sanitize_table_name() -> None:
    assert sanitize_table_name("Ecommerce Orders 2025.csv") == "ecommerce_orders_2025_csv"
    assert sanitize_table_name("123_sales") == "t_123_sales"
    assert sanitize_table_name("valid_table_name") == "valid_table_name"


def test_compute_stats_math() -> None:
    stats = _compute_stats([10.0, 20.0, 30.0, 40.0, 50.0])
    assert stats["min_ms"] == 10.0
    assert stats["max_ms"] == 50.0
    assert stats["avg_ms"] == 30.0
    assert stats["median_ms"] == 30.0
    assert abs(stats["throughput_qps"] - (1000.0 / 30.0)) < 1e-6


def test_resolve_safe_upload_path() -> None:
    rel = resolve_safe_upload_path("sample.csv")
    assert rel == (UPLOAD_DIR / "sample.csv").resolve()

    abs_ok = resolve_safe_upload_path(str((UPLOAD_DIR / "nested" / "file.csv").resolve()))
    assert abs_ok.is_relative_to(UPLOAD_DIR.resolve())

    try:
        resolve_safe_upload_path("../../outside.csv")
        assert False, "Expected ValueError for path traversal"
    except ValueError:
        pass


def test_csv_and_parquet_upload_preview_and_reports() -> None:
    csv_bytes = (
        b"order_id,category,total_amount\n"
        b"1,Electronics,129.5\n"
        b"2,Books,24.0\n"
        b"3,Electronics,300.0\n"
    )
    dest, fmt, size_b, df, cols, val_status, _msgs = save_and_inspect_upload(
        "sample_test.csv", csv_bytes
    )
    try:
        assert fmt == "csv"
        assert size_b == len(csv_bytes)
        assert len(df) == 3
        assert len(cols) == 3
        assert val_status == "valid"

        p_cols, p_rows = preview_dataframe_rows(df, limit=2)
        assert p_cols == ["order_id", "category", "total_amount"]
        assert len(p_rows) == 2

        pq_buf = io.BytesIO()
        df.to_parquet(pq_buf, index=False)
        pq_dest, pq_fmt, _pq_size, pq_df, pq_cols, pq_status, _ = save_and_inspect_upload(
            "sample_test.parquet", pq_buf.getvalue()
        )
        try:
            assert pq_fmt == "parquet"
            assert len(pq_df) == 3
            assert len(pq_cols) == 3
            assert pq_status == "valid"
        finally:
            pq_dest.unlink(missing_ok=True)
    finally:
        dest.unlink(missing_ok=True)

    dummy_run = BenchmarkRun(
        id=1,
        dataset_name="sample_test",
        dataset_rows=3,
        dataset_size_bytes=size_b,
        query_category="GROUP BY + ORDER BY",
        pg_query="SELECT category, COUNT(*) FROM sample_test WHERE total_amount < 500 AND category <> 'Other' GROUP BY category;",
        hive_query="SELECT category, COUNT(*) FROM sample_test WHERE total_amount > 10 & total_amount < 500 GROUP BY category",
        warmup_runs=1,
        repetitions=3,
        status="completed",
        faster_engine="postgresql",
        speedup_factor=4.5,
        pg_avg_ms=4.2,
        pg_min_ms=3.8,
        pg_max_ms=4.9,
        pg_median_ms=4.1,
        pg_throughput_qps=238.09,
        pg_rows_returned=2,
        pg_status="success",
        hive_avg_ms=18.9,
        hive_min_ms=17.5,
        hive_max_ms=21.0,
        hive_median_ms=18.6,
        hive_throughput_qps=52.91,
        hive_rows_returned=2,
        hive_status="success",
    )
    assert b"sample_test" in build_csv_report([dummy_run])
    assert build_excel_report([dummy_run])[:2] == b"PK"
    assert build_pdf_report([dummy_run])[:4] == b"%PDF"


def test_fastapi_endpoints_without_mocks() -> None:
    client = TestClient(app)

    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json()["health"] == "/api/v1/health"

    conn_res = client.get("/api/v1/connections")
    assert conn_res.status_code == 200
    body = conn_res.json()
    assert "postgresql" in body and "hive" in body

    health_res = client.get("/api/v1/health")
    assert health_res.status_code == 200
    health_body = health_res.json()
    assert health_body["backend_status"] == "online"
    assert "postgresql" in health_body and "hive" in health_body
