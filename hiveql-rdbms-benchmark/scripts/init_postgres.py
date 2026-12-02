"""Create the PostgreSQL database (if missing) and apply SQLAlchemy metadata tables."""

import os
from pathlib import Path
import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR.parent / ".env")
load_dotenv(BASE_DIR / ".env", override=True)

PG_HOST = os.getenv("POSTGRES_HOST", "localhost")
PG_PORT = int(os.getenv("POSTGRES_PORT", "5432"))
PG_DB = os.getenv("POSTGRES_DB", "hive_benchmark")
PG_USER = os.getenv("POSTGRES_USER", "postgres")
PG_PASSWORD = os.getenv("POSTGRES_PASSWORD", "")


def main() -> None:
    conn = psycopg2.connect(
        host=PG_HOST,
        port=PG_PORT,
        dbname="postgres",
        user=PG_USER,
        password=PG_PASSWORD,
    )
    conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_database WHERE datname = %s;", (PG_DB,))
        exists = cur.fetchone()
        if not exists:
            cur.execute(f'CREATE DATABASE "{PG_DB}";')
            print(f"Created PostgreSQL database '{PG_DB}'.")
        else:
            print(f"PostgreSQL database '{PG_DB}' already exists.")
    conn.close()

    migration_sql = (BASE_DIR / "backend" / "migrations" / "001_initial_schema.sql").read_text(
        encoding="utf-8"
    )
    target_conn = psycopg2.connect(
        host=PG_HOST,
        port=PG_PORT,
        dbname=PG_DB,
        user=PG_USER,
        password=PG_PASSWORD,
    )
    with target_conn.cursor() as cur:
        cur.execute(migration_sql)
    target_conn.commit()
    target_conn.close()
    print("Applied PostgreSQL schema migration 001_initial_schema.sql.")


if __name__ == "__main__":
    main()
