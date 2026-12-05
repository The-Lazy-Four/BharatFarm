"""
Download and normalize a West Bengal slice of historical AGMARKNET-derived mandi data.

The upstream Hugging Face dataset is a third-party compilation attributed to AGMARKNET.
Its dataset card currently declares the licence as "other". This script therefore requires
an explicit --accept-third-party-license flag and does not bundle or redistribute source
Parquet files. Review the dataset card and upstream terms before production redistribution.

Default range: 2015-2025 (11 years). Files are downloaded one at a time, filtered to
West Bengal, and deleted from the temporary download cache after processing.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

import pandas as pd
from huggingface_hub import HfApi, hf_hub_download

REPO_ID = "DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026"
DATASET_CARD = f"https://huggingface.co/datasets/{REPO_ID}"
SOURCE_ATTRIBUTION = (
    "Third-party Parquet compilation attributed to AGMARKNET, Ministry of Agriculture "
    "and Farmers Welfare, Government of India; compiled by the dataset publisher."
)

ALIASES = {
    "date": ["arrival_date", "date", "price_date", "reported_date"],
    "state": ["state", "state_name"],
    "district": ["district", "district_name"],
    "market": ["market", "market_name", "mandi"],
    "commodity": ["commodity", "commodity_name", "crop"],
    "variety": ["variety", "variety_name"],
    "grade": ["grade", "quality"],
    "min_price": ["min_price", "min_price_inr_per_quintal", "minimum_price"],
    "max_price": ["max_price", "max_price_inr_per_quintal", "maximum_price"],
    "modal_price": ["modal_price", "modal_price_inr_per_quintal", "modal"],
    "arrivals": ["arrivals", "arrival_quantity", "arrivals_quantity", "quantity"],
}

def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def find_column(columns: Iterable[str], candidates: list[str], required: bool = True):
    lookup = {str(c).strip().lower().replace(" ", "_"): c for c in columns}
    for candidate in candidates:
        if candidate in lookup:
            return lookup[candidate]
    if required:
        raise ValueError(
            f"Required field not found. Expected one of {candidates}; actual columns={list(columns)}"
        )
    return None

def canonicalize(frame: pd.DataFrame, year: int) -> pd.DataFrame:
    frame.columns = [str(c).strip().lower().replace(" ", "_") for c in frame.columns]
    selected = {}
    for target, aliases in ALIASES.items():
        selected[target] = find_column(frame.columns, aliases, required=target not in {"variety", "grade", "min_price", "max_price", "arrivals"})
    out = pd.DataFrame()
    for target, source_col in selected.items():
        out[target] = frame[source_col] if source_col is not None else None

    out["date"] = pd.to_datetime(out["date"], errors="coerce", dayfirst=True)
    for col in ["min_price", "max_price", "modal_price", "arrivals"]:
        out[col] = pd.to_numeric(out[col], errors="coerce")
    out["state"] = out["state"].astype("string").str.strip()
    out["district"] = out["district"].astype("string").str.strip()
    out["market"] = out["market"].astype("string").str.strip()
    out["commodity"] = out["commodity"].astype("string").str.strip()
    out["variety"] = out["variety"].astype("string").fillna("Unknown").str.strip()
    out["grade"] = out["grade"].astype("string").fillna("Unknown").str.strip()

    state_norm = out["state"].str.casefold().str.replace(r"[^a-z]", "", regex=True)
    out = out[state_norm.isin({"westbengal"})].copy()
    out = out[
        out["date"].notna()
        & out["district"].notna()
        & out["market"].notna()
        & out["commodity"].notna()
        & out["modal_price"].gt(0)
    ].copy()
    out = out[(out["min_price"].isna() | out["min_price"].gt(0))]
    out = out[(out["max_price"].isna() | out["max_price"].gt(0))]
    out = out[(out["min_price"].isna()) | (out["modal_price"] >= out["min_price"])]
    out = out[(out["max_price"].isna()) | (out["modal_price"] <= out["max_price"])]

    out["date"] = out["date"].dt.strftime("%Y-%m-%d")
    out["state"] = "West Bengal"
    out["source"] = f"huggingface:{REPO_ID}"
    out["source_year_file"] = year
    out["source_record_id"] = (
        out["date"].astype(str) + "|" + out["district"].astype(str) + "|"
        + out["market"].astype(str) + "|" + out["commodity"].astype(str) + "|"
        + out["variety"].astype(str) + "|" + out["grade"].astype(str)
    )
    return out[[
        "date", "state", "district", "market", "commodity", "variety", "grade",
        "min_price", "max_price", "modal_price", "arrivals", "source",
        "source_year_file", "source_record_id"
    ]]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start-year", type=int, default=2015)
    parser.add_argument("--end-year", type=int, default=2025)
    parser.add_argument("--output-dir", type=Path, default=Path("data"))
    parser.add_argument("--cache-dir", type=Path, default=Path(".cache/hf_mandi"))
    parser.add_argument("--accept-third-party-license", action="store_true")
    args = parser.parse_args()

    if not args.accept_third_party_license:
        parser.error(
            "The upstream dataset card declares licence='other'. Review its terms, then "
            "rerun with --accept-third-party-license if your use is permitted."
        )
    if args.start_year < 2001 or args.end_year > 2026 or args.start_year > args.end_year:
        parser.error("Supported year range is 2001-2026 and start-year must be <= end-year.")

    api = HfApi()
    repo_files = api.list_repo_files(repo_id=REPO_ID, repo_type="dataset")
    year_files = {}
    for year in range(args.start_year, args.end_year + 1):
        matches = [
            f for f in repo_files
            if f.endswith(f"mandi_daily_{year}.parquet")
        ]
        if matches:
            year_files[year] = matches[0]

    missing_years = [y for y in range(args.start_year, args.end_year + 1) if y not in year_files]
    if not year_files:
        raise RuntimeError("No yearly Parquet files found in the upstream repository.")
    if missing_years:
        print(f"WARNING: upstream archive has no matching files for years: {missing_years}")

    frames = []
    args.cache_dir.mkdir(parents=True, exist_ok=True)
    for year, filename in sorted(year_files.items()):
        print(f"Downloading {year}: {filename}")
        local_path = Path(hf_hub_download(
            repo_id=REPO_ID, filename=filename, repo_type="dataset",
            cache_dir=str(args.cache_dir)
        ))
        raw = pd.read_parquet(local_path)
        normalized = canonicalize(raw, year)
        print(f"  source rows={len(raw):,}; West Bengal valid rows={len(normalized):,}")
        if not normalized.empty:
            frames.append(normalized)
        # hf_hub_download uses a cache with symlinks; remove the whole cache after the run.
        del raw, normalized

    if not frames:
        raise RuntimeError("No valid West Bengal records were found in selected years.")
    result = pd.concat(frames, ignore_index=True)
    before = len(result)
    result = result.drop_duplicates(
        subset=["date", "district", "market", "commodity", "variety", "grade"],
        keep="last"
    ).sort_values(["date", "district", "market", "commodity"]).reset_index(drop=True)

    out_dir = args.output_dir / "processed" / "mandi"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "mandi_prices_west_bengal.parquet"
    result.to_parquet(out_path, index=False, compression="zstd")

    manifest = {
        "dataset_id": "mandi_agmarknet_historical_west_bengal",
        "source_url": DATASET_CARD,
        "upstream_official_source": "https://data.gov.in/resource/variety-wise-daily-market-prices-data-commodity",
        "publisher": "Third-party compilation attributed to AGMARKNET / Ministry of Agriculture and Farmers Welfare",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "selected_years": sorted(year_files.keys()),
        "coverage_start": result["date"].min(),
        "coverage_end": result["date"].max(),
        "state": "West Bengal",
        "records": int(len(result)),
        "records_before_deduplication": int(before),
        "districts": sorted(result["district"].dropna().unique().tolist()),
        "commodities": sorted(result["commodity"].dropna().unique().tolist()),
        "file_path": str(out_path.as_posix()),
        "sha256": sha256(out_path),
        "license": "other (as stated by upstream dataset card; verify before redistribution)",
        "redistribution": "Do not redistribute raw upstream files until licence/terms are verified.",
        "attribution": SOURCE_ATTRIBUTION,
        "known_limitations": [
            "Third-party compiled copy; verify against official AGMARKNET records before high-stakes use.",
            "Daily market observations are serially correlated; risk probability must use independent harvest-year summaries.",
            "Missing market-days are not zero prices and must not be imputed as zero.",
            "Coverage varies by district, market, commodity, variety and year.",
        ],
    }
    manifest_path = args.output_dir / "manifests" / "mandi_historical_wb_manifest.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    shutil.rmtree(args.cache_dir, ignore_errors=True)
    print(f"Saved {len(result):,} West Bengal rows to {out_path}")
    print(f"Manifest: {manifest_path}")

if __name__ == "__main__":
    main()
