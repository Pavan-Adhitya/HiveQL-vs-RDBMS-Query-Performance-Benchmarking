import statistics
from typing import Any
from sqlalchemy.orm import Session

from app.core.config import logger
from app.db.database import utc_now
from app.db.models import (
    BenchmarkRun,
    Dataset,
    PerformanceMetric,
    QueryExecutionResult,
)
from app.schemas.api_schemas import BenchmarkRunIn
from app.services.hive_service import execute_hive_query
from app.services.pg_service import execute_postgresql_query


def _compute_stats(timings_ms: list[float]) -> dict[str, float]:
    avg_ms = statistics.mean(timings_ms)
    min_ms = min(timings_ms)
    max_ms = max(timings_ms)
    median_ms = statistics.median(timings_ms)
    throughput_qps = 1000.0 / avg_ms if avg_ms > 0 else 0.0
    return {
        "avg_ms": avg_ms,
        "min_ms": min_ms,
        "max_ms": max_ms,
        "median_ms": median_ms,
        "throughput_qps": throughput_qps,
    }


def _execute_engine_benchmark(
    engine_name: str,
    query: str,
    warmup_runs: int,
    repetitions: int,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    executor = (
        execute_postgresql_query if engine_name == "postgresql" else execute_hive_query
    )
    iterations_log: list[dict[str, Any]] = []
    measured_timings: list[float] = []
    last_rows_returned = 0
    error_message: str | None = None

    for w_idx in range(1, warmup_runs + 1):
        res = executor(query, row_limit=500)
        iterations_log.append(
            {
                "engine": engine_name,
                "iteration_number": w_idx,
                "is_warmup": True,
                "execution_time_ms": float(res["execution_time_ms"]),
                "rows_returned": int(res["rows_returned"]),
                "status": res["status"],
                "error_message": res["error"],
            }
        )
        if res["status"] == "error":
            error_message = res["error"]
            return {
                "status": "error",
                "error": error_message,
                "stats": None,
                "rows_returned": 0,
            }, iterations_log

    for rep_idx in range(1, repetitions + 1):
        res = executor(query, row_limit=500)
        elapsed_ms = float(res["execution_time_ms"])
        rows_ret = int(res["rows_returned"])
        iterations_log.append(
            {
                "engine": engine_name,
                "iteration_number": rep_idx,
                "is_warmup": False,
                "execution_time_ms": elapsed_ms,
                "rows_returned": rows_ret,
                "status": res["status"],
                "error_message": res["error"],
            }
        )
        if res["status"] == "error":
            error_message = res["error"]
            return {
                "status": "error",
                "error": error_message,
                "stats": None,
                "rows_returned": last_rows_returned,
            }, iterations_log

        measured_timings.append(elapsed_ms)
        last_rows_returned = rows_ret

    stats = _compute_stats(measured_timings)
    return {
        "status": "success",
        "error": None,
        "stats": stats,
        "rows_returned": last_rows_returned,
    }, iterations_log


def run_benchmark_suite(db: Session, payload: BenchmarkRunIn) -> BenchmarkRun:
    dataset_obj: Dataset | None = None
    if payload.dataset_id is not None:
        dataset_obj = db.get(Dataset, payload.dataset_id)
        if dataset_obj is None:
            raise ValueError(f"Dataset id={payload.dataset_id} not found.")

    started_at = utc_now()
    all_iterations: list[dict[str, Any]] = []

    pg_summary: dict[str, Any] = {
        "status": "skipped",
        "error": None,
        "stats": None,
        "rows_returned": None,
    }
    hive_summary: dict[str, Any] = {
        "status": "skipped",
        "error": None,
        "stats": None,
        "rows_returned": None,
    }

    if payload.run_postgresql:
        pg_summary, pg_iters = _execute_engine_benchmark(
            "postgresql", payload.pg_query, payload.warmup_runs, payload.repetitions
        )
        all_iterations.extend(pg_iters)

    if payload.run_hive:
        hive_summary, hive_iters = _execute_engine_benchmark(
            "hive", payload.hive_query, payload.warmup_runs, payload.repetitions
        )
        all_iterations.extend(hive_iters)

    pg_ok = pg_summary["status"] == "success"
    hive_ok = hive_summary["status"] == "success"

    if (not payload.run_postgresql or pg_ok) and (not payload.run_hive or hive_ok):
        overall_status = "completed"
    elif pg_ok or hive_ok:
        overall_status = "partial"
    else:
        overall_status = "failed"

    faster_engine = "n/a"
    speedup_factor: float | None = None
    if pg_ok and hive_ok and pg_summary["stats"] and hive_summary["stats"]:
        pg_avg = pg_summary["stats"]["avg_ms"]
        hive_avg = hive_summary["stats"]["avg_ms"]
        if pg_avg > 0 and hive_avg > 0:
            if pg_avg < hive_avg:
                faster_engine = "postgresql"
                speedup_factor = hive_avg / pg_avg
            elif hive_avg < pg_avg:
                faster_engine = "hive"
                speedup_factor = pg_avg / hive_avg
            else:
                faster_engine = "tie"
                speedup_factor = 1.0

    pg_stats = pg_summary["stats"] or {}
    hive_stats = hive_summary["stats"] or {}

    run_record = BenchmarkRun(
        dataset_id=dataset_obj.id if dataset_obj else None,
        dataset_name=dataset_obj.name if dataset_obj else "Ad-hoc Query",
        dataset_rows=dataset_obj.row_count if dataset_obj else 0,
        dataset_size_bytes=dataset_obj.file_size_bytes if dataset_obj else 0,
        query_category=payload.query_category,
        pg_query=payload.pg_query,
        hive_query=payload.hive_query,
        warmup_runs=payload.warmup_runs,
        repetitions=payload.repetitions,
        status=overall_status,
        faster_engine=faster_engine,
        speedup_factor=speedup_factor,
        pg_avg_ms=pg_stats.get("avg_ms"),
        pg_min_ms=pg_stats.get("min_ms"),
        pg_max_ms=pg_stats.get("max_ms"),
        pg_median_ms=pg_stats.get("median_ms"),
        pg_throughput_qps=pg_stats.get("throughput_qps"),
        pg_rows_returned=pg_summary["rows_returned"],
        pg_status=pg_summary["status"],
        pg_error=pg_summary["error"],
        hive_avg_ms=hive_stats.get("avg_ms"),
        hive_min_ms=hive_stats.get("min_ms"),
        hive_max_ms=hive_stats.get("max_ms"),
        hive_median_ms=hive_stats.get("median_ms"),
        hive_throughput_qps=hive_stats.get("throughput_qps"),
        hive_rows_returned=hive_summary["rows_returned"],
        hive_status=hive_summary["status"],
        hive_error=hive_summary["error"],
        notes=payload.notes,
        started_at=started_at,
        completed_at=utc_now(),
    )

    db.add(run_record)
    db.flush()

    for it in all_iterations:
        db.add(
            QueryExecutionResult(
                benchmark_run_id=run_record.id,
                engine=it["engine"],
                iteration_number=it["iteration_number"],
                is_warmup=it["is_warmup"],
                execution_time_ms=it["execution_time_ms"],
                rows_returned=it["rows_returned"],
                status=it["status"],
                error_message=it["error_message"],
            )
        )

    for eng, st in [("postgresql", pg_stats), ("hive", hive_stats)]:
        if st:
            for metric_key, unit in [
                ("avg_ms", "ms"),
                ("min_ms", "ms"),
                ("max_ms", "ms"),
                ("median_ms", "ms"),
                ("throughput_qps", "qps"),
            ]:
                db.add(
                    PerformanceMetric(
                        benchmark_run_id=run_record.id,
                        engine=eng,
                        metric_name=metric_key,
                        metric_value=float(st[metric_key]),
                        unit=unit,
                    )
                )

    db.commit()
    db.refresh(run_record)
    logger.info(
        "Benchmark run #%d finished with status=%s, faster=%s",
        run_record.id,
        run_record.status,
        run_record.faster_engine,
    )
    return run_record
