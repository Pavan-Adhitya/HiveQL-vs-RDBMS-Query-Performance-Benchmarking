import csv
from html import escape
import io
from typing import Sequence

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.db.models import BenchmarkRun


def _fmt_ms(val: float | None) -> str:
    if val is None:
        return "-"
    return f"{val:.2f} ms"


def build_csv_report(runs: Sequence[BenchmarkRun]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Run ID",
            "Dataset",
            "Dataset Rows",
            "Category",
            "Warmup Runs",
            "Repetitions",
            "Status",
            "Faster Engine",
            "Speedup Factor",
            "PG Avg (ms)",
            "PG Min (ms)",
            "PG Max (ms)",
            "PG Median (ms)",
            "PG QPS",
            "PG Rows",
            "PG Status",
            "Hive Avg (ms)",
            "Hive Min (ms)",
            "Hive Max (ms)",
            "Hive Median (ms)",
            "Hive QPS",
            "Hive Rows",
            "Hive Status",
            "Started At",
        ]
    )
    for r in runs:
        writer.writerow(
            [
                r.id,
                r.dataset_name,
                r.dataset_rows,
                r.query_category,
                r.warmup_runs,
                r.repetitions,
                r.status,
                r.faster_engine,
                f"{r.speedup_factor:.2f}" if r.speedup_factor else "",
                f"{r.pg_avg_ms:.3f}" if r.pg_avg_ms is not None else "",
                f"{r.pg_min_ms:.3f}" if r.pg_min_ms is not None else "",
                f"{r.pg_max_ms:.3f}" if r.pg_max_ms is not None else "",
                f"{r.pg_median_ms:.3f}" if r.pg_median_ms is not None else "",
                f"{r.pg_throughput_qps:.3f}" if r.pg_throughput_qps is not None else "",
                r.pg_rows_returned if r.pg_rows_returned is not None else "",
                r.pg_status,
                f"{r.hive_avg_ms:.3f}" if r.hive_avg_ms is not None else "",
                f"{r.hive_min_ms:.3f}" if r.hive_min_ms is not None else "",
                f"{r.hive_max_ms:.3f}" if r.hive_max_ms is not None else "",
                f"{r.hive_median_ms:.3f}" if r.hive_median_ms is not None else "",
                f"{r.hive_throughput_qps:.3f}" if r.hive_throughput_qps is not None else "",
                r.hive_rows_returned if r.hive_rows_returned is not None else "",
                r.hive_status,
                r.started_at.isoformat() if r.started_at else "",
            ]
        )
    return buf.getvalue().encode("utf-8")


def build_excel_report(runs: Sequence[BenchmarkRun]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Benchmark Summary"

    header_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    headers = [
        "Run ID",
        "Dataset",
        "Rows",
        "Category",
        "Warmup",
        "Reps",
        "Status",
        "Faster Engine",
        "Speedup",
        "PG Avg (ms)",
        "PG Median (ms)",
        "PG QPS",
        "Hive Avg (ms)",
        "Hive Median (ms)",
        "Hive QPS",
        "Timestamp",
    ]
    ws.append(headers)
    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font

    for r in runs:
        ws.append(
            [
                r.id,
                r.dataset_name,
                r.dataset_rows,
                r.query_category,
                r.warmup_runs,
                r.repetitions,
                r.status,
                r.faster_engine,
                round(r.speedup_factor, 2) if r.speedup_factor else None,
                round(r.pg_avg_ms, 3) if r.pg_avg_ms is not None else None,
                round(r.pg_median_ms, 3) if r.pg_median_ms is not None else None,
                round(r.pg_throughput_qps, 3) if r.pg_throughput_qps is not None else None,
                round(r.hive_avg_ms, 3) if r.hive_avg_ms is not None else None,
                round(r.hive_median_ms, 3) if r.hive_median_ms is not None else None,
                round(r.hive_throughput_qps, 3) if r.hive_throughput_qps is not None else None,
                r.started_at.isoformat() if r.started_at else "",
            ]
        )

    ws_iter = wb.create_sheet("Iteration Timings")
    iter_headers = [
        "Run ID",
        "Engine",
        "Phase",
        "Iteration",
        "Time (ms)",
        "Rows Returned",
        "Status",
        "Error",
    ]
    ws_iter.append(iter_headers)
    for cell in ws_iter[1]:
        cell.fill = header_fill
        cell.font = header_font

    for r in runs:
        for it in r.iterations:
            ws_iter.append(
                [
                    r.id,
                    it.engine,
                    "Warmup" if it.is_warmup else "Measured",
                    it.iteration_number,
                    round(it.execution_time_ms, 3),
                    it.rows_returned,
                    it.status,
                    it.error_message or "",
                ]
            )

    ws_queries = wb.create_sheet("SQL and HiveQL")
    ws_queries.append(["Run ID", "Category", "PostgreSQL Query", "HiveQL Query"])
    for cell in ws_queries[1]:
        cell.fill = header_fill
        cell.font = header_font
    for r in runs:
        ws_queries.append([r.id, r.query_category, r.pg_query, r.hive_query])

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def build_pdf_report(runs: Sequence[BenchmarkRun]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, title="HiveQL vs RDBMS Benchmark Report")
    styles = getSampleStyleSheet()
    elements = [
        Paragraph("HiveQL vs Traditional RDBMS Query Performance Report", styles["Title"]),
        Spacer(1, 8),
        Paragraph(
            f"Generated benchmark comparison across {len(runs)} execution run(s) using Python time.perf_counter().",
            styles["Normal"],
        ),
        Spacer(1, 14),
    ]

    table_data = [
        ["Run", "Dataset", "Category", "PG Avg", "Hive Avg", "Faster", "Speedup"]
    ]
    for r in runs:
        table_data.append(
            [
                f"#{r.id}",
                r.dataset_name[:22],
                r.query_category[:20],
                _fmt_ms(r.pg_avg_ms),
                _fmt_ms(r.hive_avg_ms),
                r.faster_engine,
                f"{r.speedup_factor:.2f}x" if r.speedup_factor else "-",
            ]
        )

    table = Table(table_data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(table)

    if len(runs) == 1:
        r = runs[0]
        elements.extend(
            [
                Spacer(1, 16),
                Paragraph("PostgreSQL SQL Query", styles["Heading3"]),
                Paragraph(escape(r.pg_query).replace("\n", "<br/>"), styles["Code"]),
                Spacer(1, 10),
                Paragraph("Apache HiveQL Query", styles["Heading3"]),
                Paragraph(escape(r.hive_query).replace("\n", "<br/>"), styles["Code"]),
            ]
        )

    doc.build(elements)
    return buf.getvalue()
