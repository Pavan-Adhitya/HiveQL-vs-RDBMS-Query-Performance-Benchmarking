import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
LOG_DIR = BACKEND_DIR / "logs"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
LOG_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            str(BASE_DIR.parent / ".env"),
            str(BASE_DIR / ".env"),
            str(BACKEND_DIR / ".env"),
        ),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "HiveQL vs Traditional RDBMS Benchmark API"
    APP_ENV: str = "development"
    APP_HOST: str = "0.0.0.0"
    APP_PORT: int = 8001
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"

    # PostgreSQL Metadata & Benchmark Target
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str = "hive_benchmark"
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = ""

    # Apache HiveServer2 & HDFS
    HIVE_HOST: str = "localhost"
    HIVE_PORT: int = 10000
    HIVE_DB: str = "default"
    HIVE_USER: str = "hive"
    HIVE_PASSWORD: str = ""
    HIVE_AUTH_MODE: str = "NONE"

    HDFS_URI: str = "hdfs://localhost:9000"
    HDFS_BASE_PATH: str = "/user/hive/benchmark_data"
    HDFS_CLI_COMMAND: str = "hdfs"
    HIVE_USE_WSL: bool = False
    WSL_DISTRO: str = "Ubuntu"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def postgres_sqlalchemy_url(self) -> str:
        from urllib.parse import quote_plus

        user = quote_plus(self.POSTGRES_USER)
        password = quote_plus(self.POSTGRES_PASSWORD)
        auth = f"{user}:{password}" if self.POSTGRES_PASSWORD else user
        return f"postgresql+psycopg2://{auth}@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"


settings = Settings()


class RuntimeConnectionState:
    """Holds mutable connection settings initialized from environment variables."""

    def __init__(self, cfg: Settings) -> None:
        self.pg_host: str = cfg.POSTGRES_HOST
        self.pg_port: int = cfg.POSTGRES_PORT
        self.pg_db: str = cfg.POSTGRES_DB
        self.pg_user: str = cfg.POSTGRES_USER
        self.pg_password: str = cfg.POSTGRES_PASSWORD
        self.pg_last_tested_at: str | None = None
        self.pg_last_connected: bool = False
        self.pg_last_latency_ms: float | None = None
        self.pg_last_version: str | None = None
        self.pg_last_error: str | None = None

        self.hive_host: str = cfg.HIVE_HOST
        self.hive_port: int = cfg.HIVE_PORT
        self.hive_db: str = cfg.HIVE_DB
        self.hive_user: str = cfg.HIVE_USER
        self.hive_password: str = cfg.HIVE_PASSWORD
        self.hive_auth_mode: str = cfg.HIVE_AUTH_MODE
        self.hdfs_uri: str = cfg.HDFS_URI
        self.hdfs_base_path: str = cfg.HDFS_BASE_PATH
        self.hive_use_wsl: bool = cfg.HIVE_USE_WSL
        self.wsl_distro: str = cfg.WSL_DISTRO
        self.hive_last_tested_at: str | None = None
        self.hive_last_connected: bool = False
        self.hive_last_latency_ms: float | None = None
        self.hive_last_version: str | None = None
        self.hive_last_error: str | None = None

    def get_pg_sqlalchemy_url(self) -> str:
        from urllib.parse import quote_plus

        user = quote_plus(self.pg_user)
        password = quote_plus(self.pg_password)
        auth = f"{user}:{password}" if self.pg_password else user
        return f"postgresql+psycopg2://{auth}@{self.pg_host}:{self.pg_port}/{self.pg_db}"


runtime_connections = RuntimeConnectionState(settings)


def configure_logging() -> logging.Logger:
    logger = logging.getLogger("hive_benchmark")
    if logger.handlers:
        return logger

    logger.setLevel(logging.INFO)
    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
    )

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    logger.addHandler(stream_handler)

    file_handler = RotatingFileHandler(
        LOG_DIR / "backend.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8"
    )
    file_handler.setFormatter(formatter)
    logger.addHandler(file_handler)
    return logger


logger = configure_logging()
