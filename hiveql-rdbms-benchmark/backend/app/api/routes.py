from datetime import datetime, timezone
import statistics
from typing import Literal
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session, selectinload

from app.core.config import logger, runtime_connections
from app.db.database import ensure_metadata_schema, get_db, utc_now
from app.db.models import BenchmarkRun, DatabaseConnection, Dataset
from app.schemas.api_schemas import (
    BenchmarkRunIn,
    BenchmarkRunOut,
    ConnectionStatusOut,
    DashboardSummaryOut,
    DatasetLoadIn,
    DatasetLoadOut,
    DatasetOut,
    DatasetPreviewOut,
    EngineLoadResultOut,
    HiveConnectionIn,
    PostgresConnectionIn,
    QueryExecuteIn,
    QueryExecuteOut,
    SystemHealthOut,
)
from app.services.benchmark_engine import run_benchmark_suite
from app.services.dataset_service import (
    preview_dataframe_rows,
    read_dataframe,
    resolve_safe_upload_path,
    save_and_inspect_upload,
)
from app.services.hive_service import (
    execute_hive_query,
    get_hive_status,
    load_dataframe_to_hive,
    test_hive_connection,
)
from app.services.pg_service import (
    execute_postgresql_query,
    get_postgresql_status,
    load_dataframe_to_postgresql,
    sanitize_table_name,
    test_postgresql_connection,
)
from app.services.report_service import build_csv_report, build_excel_report, build_pdf_report


router = APIRouter(prefix="/api/v1")


def _dataset_to_out(ds: Dataset) -> DatasetOut:
    return DatasetOut(
        id=ds.id,
        name=ds.name,
        original_filename=ds.original_filename,
        file_format=ds.file_format,  # type: ignore[arg-type]
        file_size_bytes=ds.file_size_bytes,
        row_count=ds.row_count,
        column_count=ds.column_count,
        columns=ds.columns_json or [],
        validation_status=ds.validation_status,  # type: ignore[arg-type]
        validation_messages=ds.validation_messages_json or [],
        pg_table_name=ds.pg_table_name,
        pg_loaded=ds.pg_loaded,
        pg_loaded_at=ds.pg_loaded_at,
        pg_row_count=ds.pg_row_count,
        hive_table_name=ds.hive_table_name,
        hive_loaded=ds.hive_loaded,
        hive_loaded_at=ds.hive_loaded_at,
        hive_row_count=ds.hive_row_count,
        hdfs_path=ds.hdfs_path,
        created_at=ds.created_at,
    )


def _run_to_out(run: BenchmarkRun, include_iterations: bool = False) -> BenchmarkRunOut:
    return BenchmarkRunOut(
        id=run.id,
        dataset_id=run.dataset_id,
        dataset_name=run.dataset_name,
        dataset_rows=run.dataset_rows,
        dataset_size_bytes=run.dataset_size_bytes,
        query_category=run.query_category,
        pg_query=run.pg_query,
        hive_query=run.hive_query,
        warmup_runs=run.warmup_runs,
        repetitions=run.repetitions,
        status=run.status,  # type: ignore[arg-type]
        faster_engine=run.faster_engine,  # type: ignore[arg-type]
        speedup_factor=run.speedup_factor,
        pg_avg_ms=run.pg_avg_ms,
        pg_min_ms=run.pg_min_ms,
        pg_max_ms=run.pg_max_ms,
        pg_median_ms=run.pg_median_ms,
        pg_throughput_qps=run.pg_throughput_qps,
        pg_rows_returned=run.pg_rows_returned,
        pg_status=run.pg_status,
        pg_error=run.pg_error,
        hive_avg_ms=run.hive_avg_ms,
        hive_min_ms=run.hive_min_ms,
        hive_max_ms=run.hive_max_ms,
        hive_median_ms=run.hive_median_ms,
        hive_throughput_qps=run.hive_throughput_qps,
        hive_rows_returned=run.hive_rows_returned,
        hive_status=run.hive_status,
        hive_error=run.hive_error,
        notes=run.notes,
        started_at=run.started_at,
        completed_at=run.completed_at,
        iterations=run.iterations if include_iterations else None,  # type: ignore[arg-type]
    )


def _require_metadata_db() -> None:
    ready, err = ensure_metadata_schema()
    if not ready:
        raise HTTPException(
            status_code=503,
            detail=err or "PostgreSQL metadata database is unavailable.",
        )


def _persist_connection_record(
    db: Session,
    engine_name: str,
    status_obj: ConnectionStatusOut,
) -> None:
    try:
        rec = (
            db.query(DatabaseConnection)
            .filter(DatabaseConnection.engine == engine_name)
            .first()
        )
        if rec is None:
            rec = DatabaseConnection(
                engine=engine_name,
                name="PostgreSQL" if engine_name == "postgresql" else "Apache HiveServer2",
                host=status_obj.host,
                port=status_obj.port,
                database_name=status_obj.database,
                username=status_obj.username,
            )
            db.add(rec)
        rec.host = status_obj.host
        rec.port = status_obj.port
        rec.database_name = status_obj.database
        rec.username = status_obj.username
        rec.auth_mode = status_obj.auth_mode
        rec.hdfs_uri = status_obj.hdfs_uri
        rec.hdfs_base_path = status_obj.hdfs_base_path
        rec.use_wsl = status_obj.use_wsl
        rec.wsl_distro = status_obj.wsl_distro
        rec.last_tested_at = utc_now()
        rec.last_status = "connected" if status_obj.connected else "disconnected"
        rec.last_error = status_obj.error
        db.commit()
    except Exception as exc:
        logger.debug("Skipping connection metadata persistence: %s", exc)


@router.get("/health", response_model=SystemHealthOut)
def get_health() -> SystemHealthOut:
    meta_ready, meta_err = ensure_metadata_schema()
    if runtime_connections.pg_last_tested_at is None:
        pg_status = test_postgresql_connection()
    else:
        pg_status = get_postgresql_status()

    if runtime_connections.hive_last_tested_at is None:
        hive_status = test_hive_connection()
    else:
        hive_status = get_hive_status()

    return SystemHealthOut(
        backend_status="online",
        metadata_db_ready=meta_ready,
        metadata_db_error=meta_err,
        postgresql=pg_status,
        hive=hive_status,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@router.get("/connections")
def get_connections() -> dict[str, ConnectionStatusOut]:
    return {
        "postgresql": get_postgresql_status(),
        "hive": get_hive_status(),
    }


@router.put("/connections/postgresql", response_model=ConnectionStatusOut)
def update_postgresql_connection(
    payload: PostgresConnectionIn,
    db: Session = Depends(get_db),
) -> ConnectionStatusOut:
    runtime_connections.pg_host = payload.host.strip()
    runtime_connections.pg_port = payload.port
    runtime_connections.pg_db = payload.database.strip()
    runtime_connections.pg_user = payload.username.strip()
    if payload.password is not None and payload.password != "":
        runtime_connections.pg_password = payload.password
    status_obj = test_postgresql_connection()
    _persist_connection_record(db, "postgresql", status_obj)
    return status_obj


@router.post("/connections/postgresql/test", response_model=ConnectionStatusOut)
def test_pg_endpoint(db: Session = Depends(get_db)) -> ConnectionStatusOut:
    status_obj = test_postgresql_connection()
    _persist_connection_record(db, "postgresql", status_obj)
    return status_obj


@router.put("/connections/hive", response_model=ConnectionStatusOut)
def update_hive_connection(
    payload: HiveConnectionIn,
    db: Session = Depends(get_db),
) -> ConnectionStatusOut:
    runtime_connections.hive_host = payload.host.strip()
    runtime_connections.hive_port = payload.port
    runtime_connections.hive_db = payload.database.strip()
    runtime_connections.hive_user = payload.username.strip()
    if payload.password is not None and payload.password != "":
        runtime_connections.hive_password = payload.password
    runtime_connections.hive_auth_mode = payload.auth_mode.strip() or "NONE"
    runtime_connections.hdfs_uri = payload.hdfs_uri.strip()
    runtime_connections.hdfs_base_path = payload.hdfs_base_path.strip()
    runtime_connections.hive_use_wsl = payload.use_wsl
    runtime_connections.wsl_distro = payload.wsl_distro.strip() or "Ubuntu"
    status_obj = test_hive_connection()
    _persist_connection_record(db, "hive", status_obj)
    return status_obj


@router.post("/connections/hive/test", response_model=ConnectionStatusOut)
def test_hive_endpoint(db: Session = Depends(get_db)) -> ConnectionStatusOut:
    status_obj = test_hive_connection()
    _persist_connection_record(db, "hive", status_obj)
    return status_obj


@router.get("/dashboard/summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(db: Session = Depends(get_db)) -> DashboardSummaryOut:
    _require_metadata_db()

    total_datasets = db.query(Dataset).count()
    runs = db.query(BenchmarkRun).order_by(desc(BenchmarkRun.started_at)).all()
    total_benchmarks = len(runs)

    pg_vals = [r.pg_avg_ms for r in runs if r.pg_avg_ms is not None]
    hive_vals = [r.hive_avg_ms for r in runs if r.hive_avg_ms is not None]
    pg_avg_ms = statistics.mean(pg_vals) if pg_vals else None
    hive_avg_ms = statistics.mean(hive_vals) if hive_vals else None

    pg_wins = sum(1 for r in runs if r.faster_engine == "postgresql")
    hive_wins = sum(1 for r in runs if r.faster_engine == "hive")

    size_vs_time = [
        {
            "run_id": r.id,
            "dataset_name": r.dataset_name,
            "dataset_rows": r.dataset_rows,
            "dataset_size_kb": round(r.dataset_size_bytes / 1024.0, 2),
            "query_category": r.query_category,
            "pg_avg_ms": r.pg_avg_ms,
            "hive_avg_ms": r.hive_avg_ms,
        }
        for r in sorted(runs, key=lambda x: x.dataset_rows)
    ]

    cat_groups: dict[str, dict[str, list[float] | int]] = {}
    for r in runs:
        bucket = cat_groups.setdefault(
            r.query_category, {"pg": [], "hive": [], "count": 0}
        )
        bucket["count"] = int(bucket["count"]) + 1
        if r.pg_avg_ms is not None:
            bucket["pg"].append(r.pg_avg_ms)  # type: ignore[union-attr]
        if r.hive_avg_ms is not None:
            bucket["hive"].append(r.hive_avg_ms)  # type: ignore[union-attr]

    category_comparison = [
        {
            "category": cat,
            "pg_avg_ms": round(statistics.mean(vals["pg"]), 3) if vals["pg"] else None,  # type: ignore[arg-type]
            "hive_avg_ms": round(statistics.mean(vals["hive"]), 3) if vals["hive"] else None,  # type: ignore[arg-type]
            "runs_count": vals["count"],
        }
        for cat, vals in cat_groups.items()
    ]

    return DashboardSummaryOut(
        total_datasets=total_datasets,
        total_benchmarks=total_benchmarks,
        pg_avg_ms=pg_avg_ms,
        hive_avg_ms=hive_avg_ms,
        pg_wins=pg_wins,
        hive_wins=hive_wins,
        recent_runs=[_run_to_out(r) for r in runs[:10]],
        size_vs_time=size_vs_time,
        category_comparison=category_comparison,
    )


@router.get("/datasets", response_model=list[DatasetOut])
def list_datasets(db: Session = Depends(get_db)) -> list[DatasetOut]:
    _require_metadata_db()
    rows = db.query(Dataset).order_by(desc(Dataset.created_at)).all()
    return [_dataset_to_out(r) for r in rows]


@router.post("/datasets/upload", response_model=DatasetOut)
async def upload_dataset(
    file: UploadFile = File(...),
    name: str | None = Form(None),
    db: Session = Depends(get_db),
) -> DatasetOut:
    _require_metadata_db()
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing uploaded filename.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        (
            dest_path,
            file_format,
            file_size_bytes,
            df,
            columns_meta,
            validation_status,
            validation_messages,
        ) = save_and_inspect_upload(file.filename, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dataset_name = (name or "").strip() or file.filename.rsplit(".", 1)[0]
    default_table = sanitize_table_name(dataset_name)

    ds = Dataset(
        name=dataset_name,
        original_filename=file.filename,
        file_format=file_format,
        file_path=dest_path.name,
        file_size_bytes=file_size_bytes,
        row_count=int(len(df)),
        column_count=int(len(columns_meta)),
        columns_json=columns_meta,
        validation_status=validation_status,
        validation_messages_json=validation_messages,
        pg_table_name=default_table,
        hive_table_name=default_table,
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)
    return _dataset_to_out(ds)


@router.get("/datasets/{dataset_id}/preview", response_model=DatasetPreviewOut)
def preview_dataset(
    dataset_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> DatasetPreviewOut:
    _require_metadata_db()
    ds = db.get(Dataset, dataset_id)
    if ds is None:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    try:
        safe_path = resolve_safe_upload_path(ds.file_path)
        df = read_dataframe(safe_path, ds.file_format)
        cols, rows = preview_dataframe_rows(df, limit=limit)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to preview dataset: {exc}") from exc

    return DatasetPreviewOut(
        dataset=_dataset_to_out(ds),
        columns=cols,
        rows=rows,
        preview_count=len(rows),
    )


@router.post("/datasets/{dataset_id}/load", response_model=DatasetLoadOut)
def load_dataset_into_engines(
    dataset_id: int,
    payload: DatasetLoadIn,
    db: Session = Depends(get_db),
) -> DatasetLoadOut:
    _require_metadata_db()
    ds = db.get(Dataset, dataset_id)
    if ds is None:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    table_name = sanitize_table_name(payload.table_name or ds.pg_table_name or ds.name)
    try:
        safe_path = resolve_safe_upload_path(ds.file_path)
        if not safe_path.exists():
            raise HTTPException(
                status_code=404,
                detail=f"Uploaded dataset file '{safe_path.name}' is missing on disk.",
            )
        df = read_dataframe(safe_path, ds.file_format)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read dataset file: {exc}") from exc

    pg_res = EngineLoadResultOut(attempted=payload.load_postgresql, success=False)
    hive_res = EngineLoadResultOut(attempted=payload.load_hive, success=False)

    if payload.load_postgresql:
        try:
            count, duration_ms = load_dataframe_to_postgresql(df, table_name, ds.columns_json)
            ds.pg_table_name = table_name
            ds.pg_loaded = True
            ds.pg_loaded_at = utc_now()
            ds.pg_row_count = count
            pg_res = EngineLoadResultOut(
                attempted=True,
                success=True,
                table_name=table_name,
                rows_loaded=count,
                duration_ms=duration_ms,
            )
        except Exception as exc:
            pg_res = EngineLoadResultOut(
                attempted=True,
                success=False,
                table_name=table_name,
                error=str(exc),
            )

    if payload.load_hive:
        try:
            count, hdfs_dir, duration_ms = load_dataframe_to_hive(df, table_name, ds.columns_json)
            ds.hive_table_name = table_name
            ds.hive_loaded = True
            ds.hive_loaded_at = utc_now()
            ds.hive_row_count = count
            ds.hdfs_path = hdfs_dir
            hive_res = EngineLoadResultOut(
                attempted=True,
                success=True,
                table_name=table_name,
                hdfs_path=hdfs_dir,
                rows_loaded=count,
                duration_ms=duration_ms,
            )
        except Exception as exc:
            hive_res = EngineLoadResultOut(
                attempted=True,
                success=False,
                table_name=table_name,
                error=str(exc),
            )

    db.commit()
    db.refresh(ds)

    return DatasetLoadOut(
        dataset=_dataset_to_out(ds),
        postgresql_result=pg_res,
        hive_result=hive_res,
    )


@router.delete("/datasets/{dataset_id}")
def delete_dataset(dataset_id: int, db: Session = Depends(get_db)) -> dict[str, object]:
    _require_metadata_db()
    ds = db.get(Dataset, dataset_id)
    if ds is None:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    try:
        safe_path = resolve_safe_upload_path(ds.file_path)
        safe_path.unlink(missing_ok=True)
    except Exception:
        pass

    db.delete(ds)
    db.commit()
    return {"deleted": True, "id": dataset_id}


@router.post("/queries/execute", response_model=QueryExecuteOut)
def execute_query_endpoint(payload: QueryExecuteIn) -> QueryExecuteOut:
    if payload.engine == "postgresql":
        res = execute_postgresql_query(payload.query, row_limit=payload.limit)
    else:
        res = execute_hive_query(payload.query, row_limit=payload.limit)

    return QueryExecuteOut(
        engine=payload.engine,
        status=res["status"],
        execution_time_ms=res["execution_time_ms"],
        rows_returned=res["rows_returned"],
        columns=res["columns"],
        rows=res["rows"],
        truncated=res["truncated"],
        error=res["error"],
        executed_at=datetime.now(timezone.utc).isoformat(),
    )


@router.post("/benchmarks/run", response_model=BenchmarkRunOut)
def run_benchmark_endpoint(
    payload: BenchmarkRunIn,
    db: Session = Depends(get_db),
) -> BenchmarkRunOut:
    _require_metadata_db()
    try:
        run_record = run_benchmark_suite(db, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _run_to_out(run_record, include_iterations=True)


@router.get("/benchmarks", response_model=list[BenchmarkRunOut])
def list_benchmarks(
    search: str | None = None,
    category: str | None = None,
    status: str | None = None,
    faster_engine: str | None = None,
    db: Session = Depends(get_db),
) -> list[BenchmarkRunOut]:
    _require_metadata_db()
    query = db.query(BenchmarkRun)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                BenchmarkRun.dataset_name.ilike(term),
                BenchmarkRun.pg_query.ilike(term),
                BenchmarkRun.hive_query.ilike(term),
                BenchmarkRun.notes.ilike(term),
            )
        )
    if category and category != "all":
        query = query.filter(BenchmarkRun.query_category == category)
    if status and status != "all":
        query = query.filter(BenchmarkRun.status == status)
    if faster_engine and faster_engine != "all":
        query = query.filter(BenchmarkRun.faster_engine == faster_engine)

    runs = query.order_by(desc(BenchmarkRun.started_at)).all()
    return [_run_to_out(r) for r in runs]


@router.get("/benchmarks/{run_id}", response_model=BenchmarkRunOut)
def get_benchmark_detail(run_id: int, db: Session = Depends(get_db)) -> BenchmarkRunOut:
    _require_metadata_db()
    run = (
        db.query(BenchmarkRun)
        .options(selectinload(BenchmarkRun.iterations))
        .filter(BenchmarkRun.id == run_id)
        .first()
    )
    if run is None:
        raise HTTPException(status_code=404, detail="Benchmark run not found.")
    return _run_to_out(run, include_iterations=True)


@router.delete("/benchmarks/{run_id}")
def delete_benchmark(run_id: int, db: Session = Depends(get_db)) -> dict[str, object]:
    _require_metadata_db()
    run = db.get(BenchmarkRun, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="Benchmark run not found.")
    db.delete(run)
    db.commit()
    return {"deleted": True, "id": run_id}


@router.get("/reports/{run_id}/{report_format}")
def download_report(
    run_id: str,
    report_format: Literal["pdf", "csv", "xlsx"],
    db: Session = Depends(get_db),
) -> Response:
    _require_metadata_db()
    if run_id == "all":
        runs = (
            db.query(BenchmarkRun)
            .options(selectinload(BenchmarkRun.iterations))
            .order_by(desc(BenchmarkRun.started_at))
            .all()
        )
    else:
        try:
            numeric_id = int(run_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid run_id.") from exc
        run = (
            db.query(BenchmarkRun)
            .options(selectinload(BenchmarkRun.iterations))
            .filter(BenchmarkRun.id == numeric_id)
            .first()
        )
        runs = [run] if run else []

    if not runs:
        raise HTTPException(status_code=404, detail="No benchmark runs found for report.")

    if report_format == "csv":
        data = build_csv_report(runs)
        return Response(
            content=data,
            media_type="text/csv",
            headers={
                "Content-Disposition": f'attachment; filename="benchmark_report_{run_id}.csv"'
            },
        )
    if report_format == "xlsx":
        data = build_excel_report(runs)
        return Response(
            content=data,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={
                "Content-Disposition": f'attachment; filename="benchmark_report_{run_id}.xlsx"'
            },
        )

    data = build_pdf_report(runs)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="benchmark_report_{run_id}.pdf"'
        },
    )
