from datetime import datetime
from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base, utc_now


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    email: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="researcher", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class DatabaseConnection(Base):
    __tablename__ = "database_connections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    engine: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    host: Mapped[str] = mapped_column(String(255), nullable=False)
    port: Mapped[int] = mapped_column(Integer, nullable=False)
    database_name: Mapped[str] = mapped_column(String(120), nullable=False)
    username: Mapped[str] = mapped_column(String(120), nullable=False)
    auth_mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    hdfs_uri: Mapped[str | None] = mapped_column(String(255), nullable=True)
    hdfs_base_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    use_wsl: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    wsl_distro: Mapped[str | None] = mapped_column(String(80), nullable=True)
    last_tested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_status: Mapped[str] = mapped_column(String(32), default="untested", nullable=False)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now
    )


class Dataset(Base):
    __tablename__ = "datasets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_format: Mapped[str] = mapped_column(String(16), nullable=False)
    file_path: Mapped[str] = mapped_column(String(512), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    row_count: Mapped[int] = mapped_column(BigInteger, nullable=False)
    column_count: Mapped[int] = mapped_column(Integer, nullable=False)
    columns_json: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)
    validation_status: Mapped[str] = mapped_column(String(32), default="valid", nullable=False)
    validation_messages_json: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)

    pg_table_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    pg_loaded: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    pg_loaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pg_row_count: Mapped[int | None] = mapped_column(BigInteger, nullable=True)

    hive_table_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    hive_loaded: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    hive_loaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    hive_row_count: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    hdfs_path: Mapped[str | None] = mapped_column(String(512), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    benchmark_runs: Mapped[list["BenchmarkRun"]] = relationship(
        "BenchmarkRun", back_populates="dataset"
    )


class BenchmarkConfig(Base):
    __tablename__ = "benchmark_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    dataset_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("datasets.id", ondelete="SET NULL"), nullable=True
    )
    query_category: Mapped[str] = mapped_column(String(80), nullable=False)
    pg_query: Mapped[str] = mapped_column(Text, nullable=False)
    hive_query: Mapped[str] = mapped_column(Text, nullable=False)
    warmup_runs: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    repetitions: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class BenchmarkRun(Base):
    __tablename__ = "benchmark_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    config_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("benchmark_configs.id", ondelete="SET NULL"), nullable=True
    )
    dataset_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("datasets.id", ondelete="SET NULL"), nullable=True
    )
    dataset_name: Mapped[str] = mapped_column(String(160), nullable=False)
    dataset_rows: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    dataset_size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    query_category: Mapped[str] = mapped_column(String(80), nullable=False)
    pg_query: Mapped[str] = mapped_column(Text, nullable=False)
    hive_query: Mapped[str] = mapped_column(Text, nullable=False)
    warmup_runs: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    repetitions: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    faster_engine: Mapped[str] = mapped_column(String(32), default="n/a", nullable=False)
    speedup_factor: Mapped[float | None] = mapped_column(Float, nullable=True)

    pg_avg_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    pg_min_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    pg_max_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    pg_median_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    pg_throughput_qps: Mapped[float | None] = mapped_column(Float, nullable=True)
    pg_rows_returned: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    pg_status: Mapped[str] = mapped_column(String(32), default="skipped", nullable=False)
    pg_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    hive_avg_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    hive_min_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    hive_max_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    hive_median_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    hive_throughput_qps: Mapped[float | None] = mapped_column(Float, nullable=True)
    hive_rows_returned: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    hive_status: Mapped[str] = mapped_column(String(32), default="skipped", nullable=False)
    hive_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    dataset: Mapped[Dataset | None] = relationship("Dataset", back_populates="benchmark_runs")
    iterations: Mapped[list["QueryExecutionResult"]] = relationship(
        "QueryExecutionResult",
        back_populates="benchmark_run",
        cascade="all, delete-orphan",
        order_by="QueryExecutionResult.id",
    )
    metrics: Mapped[list["PerformanceMetric"]] = relationship(
        "PerformanceMetric",
        back_populates="benchmark_run",
        cascade="all, delete-orphan",
    )


class QueryExecutionResult(Base):
    __tablename__ = "query_execution_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    benchmark_run_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("benchmark_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    engine: Mapped[str] = mapped_column(String(32), nullable=False)
    iteration_number: Mapped[int] = mapped_column(Integer, nullable=False)
    is_warmup: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    execution_time_ms: Mapped[float] = mapped_column(Float, nullable=False)
    rows_returned: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    benchmark_run: Mapped[BenchmarkRun] = relationship("BenchmarkRun", back_populates="iterations")


class PerformanceMetric(Base):
    __tablename__ = "performance_metrics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    benchmark_run_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("benchmark_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    engine: Mapped[str] = mapped_column(String(32), nullable=False)
    metric_name: Mapped[str] = mapped_column(String(64), nullable=False)
    metric_value: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(32), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    benchmark_run: Mapped[BenchmarkRun] = relationship("BenchmarkRun", back_populates="metrics")
