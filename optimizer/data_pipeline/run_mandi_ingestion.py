"""CLI entrypoint for resumable AGMARKNET / data.gov.in mandi ingestion."""

from __future__ import annotations

import argparse
from pathlib import Path

from data_pipeline.mandi_ingestion import ingest_mandi_from_datagov


def main() -> None:
    parser = argparse.ArgumentParser(description="Run BharatFarm mandi price ingestion")
    parser.add_argument("--state", type=str, default="West Bengal")
    parser.add_argument("--district", type=str, default=None)
    parser.add_argument("--commodity", type=str, default=None)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--output-dir", type=Path, default=Path("../data"))
    args = parser.parse_args()

    manifest = ingest_mandi_from_datagov(
        output_dir=args.output_dir,
        state=args.state,
        district=args.district,
        commodity=args.commodity,
        resume=args.resume,
    )
    print(f"Mandi ingestion status={manifest.download_status} records={manifest.record_count}")


if __name__ == "__main__":
    main()
