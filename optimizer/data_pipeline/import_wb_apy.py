"""
Normalize the West Bengal DES/UPAg district-season-crop APY export.

Expected source: Dataful dataset 5607, whose metadata attributes the source to DES,
Ministry of Agriculture and UPAg. Download the CSV from the dataset page yourself,
review its access terms, then run this importer. No synthetic crop records are created.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

DATASET_PAGE = "https://dataful.in/datasets/5607/"
OFFICIAL_SOURCE = "https://data.desagri.gov.in/website/apy-query-report-web"

def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def normalize_apy(df: pd.DataFrame) -> pd.DataFrame:
    df.columns = [str(c).strip().lower().replace(" ", "_") for c in df.columns]
    aliases = {
        "fiscal_year": "agricultural_year",
        "year": "agricultural_year",
        "district_as_per_lgd": "district",
        "district_as_per_source": "district",
        "state_name": "state",
        "crop_name": "crop",
        "area": "area_hectares",
        "production": "production_tonnes",
    }
    for source, target in aliases.items():
        if source in df.columns and target not in df.columns:
            df = df.rename(columns={source: target})

    required = ["state", "district", "crop", "season", "agricultural_year", "area_hectares", "production_tonnes"]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise ValueError(f"APY export missing required columns: {missing}; found={list(df.columns)}")

    out = df[required].copy()
    for col in ["area_hectares", "production_tonnes"]:
        out[col] = pd.to_numeric(out[col], errors="coerce")
    out["state"] = out["state"].astype("string").str.strip()
    out["district"] = out["district"].astype("string").str.strip()
    out["crop"] = out["crop"].astype("string").str.strip()
    out["season"] = out["season"].astype("string").str.strip()
    out = out[
        out["state"].str.casefold().eq("west bengal")
        & out["district"].notna()
        & out["crop"].notna()
        & out["area_hectares"].gt(0)
        & out["production_tonnes"].ge(0)
    ].copy()

    # Recompute yield from production / area. This avoids relying on source display
    # labels that may differ between kg/ha and tonnes/ha.
    out["yield_tonnes_per_hectare"] = out["production_tonnes"] / out["area_hectares"]
    out["yield_kg_per_hectare"] = out["yield_tonnes_per_hectare"] * 1000.0
    out["source"] = "DES/UPAg via Dataful dataset 5607"
    out["source_url"] = DATASET_PAGE
    out = out.drop_duplicates(
        subset=["agricultural_year", "state", "district", "crop", "season"],
        keep="last"
    )
    return out.sort_values(["district", "crop", "season", "agricultural_year"]).reset_index(drop=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input_file", type=Path, help="Downloaded West Bengal APY CSV/XLSX/Parquet")
    parser.add_argument("--output-dir", type=Path, default=Path("data"))
    args = parser.parse_args()
    if not args.input_file.exists():
        parser.error(f"Input file does not exist: {args.input_file}")

    suffix = args.input_file.suffix.lower()
    if suffix in {".xlsx", ".xls"}:
        raw = pd.read_excel(args.input_file)
    elif suffix in {".parquet", ".pq"}:
        raw = pd.read_parquet(args.input_file)
    else:
        raw = pd.read_csv(args.input_file, low_memory=False)

    normalized = normalize_apy(raw)
    if normalized.empty:
        raise RuntimeError("No valid West Bengal APY rows found after normalization.")

    out_dir = args.output_dir / "processed" / "crop_statistics"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "apy_west_bengal_normalized.csv"
    normalized.to_csv(out_path, index=False)

    manifest = {
        "dataset_id": "crop_des_apy_west_bengal",
        "dataset_page": DATASET_PAGE,
        "official_source": OFFICIAL_SOURCE,
        "publisher": "Directorate of Economics and Statistics, Ministry of Agriculture and Farmers Welfare; UPAg",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "records": int(len(normalized)),
        "coverage_start": str(normalized["agricultural_year"].min()),
        "coverage_end": str(normalized["agricultural_year"].max()),
        "districts": sorted(normalized["district"].dropna().unique().tolist()),
        "crops": sorted(normalized["crop"].dropna().unique().tolist()),
        "file_path": str(out_path.as_posix()),
        "sha256": sha256(out_path),
        "license": "Review Dataful access terms and original government dataset terms before redistribution.",
        "known_limitations": [
            "District-level APY is a regional historical baseline, not an individual farm observation.",
            "Area and production are annual estimates; they do not represent current-season farmer intentions.",
            "Yield is recomputed as production tonnes divided by area hectares.",
            "Some horticultural crops may have incomplete year coverage; inspect crop-year coverage before use.",
        ],
    }
    manifest_path = args.output_dir / "manifests" / "crop_des_apy_wb_manifest.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Imported {len(normalized):,} APY rows to {out_path}")
    print(f"Manifest: {manifest_path}")

if __name__ == "__main__":
    main()
