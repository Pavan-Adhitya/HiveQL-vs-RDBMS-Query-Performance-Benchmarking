"""Generate deterministic sample CSV datasets for benchmarking PostgreSQL vs Apache HiveQL."""

import csv
import random
from datetime import datetime, timedelta
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def generate_customers(path: Path, count: int = 2000) -> None:
    rng = random.Random(42)
    segments = ["Retail", "Wholesale", "Corporate", "Academic"]
    regions = ["North", "South", "East", "West", "Central"]

    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["customer_id", "customer_name", "segment", "region", "signup_year"])
        for cid in range(1, count + 1):
            writer.writerow(
                [
                    cid,
                    f"Customer_{cid:04d}",
                    rng.choice(segments),
                    rng.choice(regions),
                    rng.randint(2019, 2025),
                ]
            )


def generate_orders(path: Path, count: int = 10000, customer_count: int = 2000) -> None:
    rng = random.Random(108)
    categories = ["Electronics", "Books", "Apparel", "Home", "Compute", "Networking"]
    statuses = ["completed", "shipped", "processing", "returned"]
    start_dt = datetime(2024, 1, 1)

    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "order_id",
                "customer_id",
                "category",
                "status",
                "quantity",
                "unit_price",
                "total_amount",
                "order_date",
            ]
        )
        for oid in range(1, count + 1):
            qty = rng.randint(1, 12)
            unit_price = round(rng.uniform(8.5, 480.0), 2)
            total_amount = round(qty * unit_price, 2)
            order_dt = (start_dt + timedelta(days=rng.randint(0, 720))).strftime("%Y-%m-%d")
            writer.writerow(
                [
                    oid,
                    rng.randint(1, customer_count),
                    rng.choice(categories),
                    rng.choice(statuses),
                    qty,
                    unit_price,
                    total_amount,
                    order_dt,
                ]
            )


if __name__ == "__main__":
    customers_path = DATA_DIR / "ecommerce_customers_2k.csv"
    orders_path = DATA_DIR / "ecommerce_orders_10k.csv"
    generate_customers(customers_path, count=2000)
    generate_orders(orders_path, count=10000, customer_count=2000)
    print(f"Generated {customers_path} and {orders_path}")
