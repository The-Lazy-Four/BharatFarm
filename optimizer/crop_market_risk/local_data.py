"""Read-only local data adapters for historical mandi prices and DES/UPAg APY."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = REPO_ROOT / "data"
MANDI_PATHS = [
    DATA_DIR / "processed" / "mandi" / "mandi_prices_west_bengal.parquet",
    DATA_DIR / "processed" / "mandi" / "mandi_prices_west_bengal.csv",
]
APY_PATHS = [
    DATA_DIR / "processed" / "crop_statistics" / "apy_west_bengal_normalized.csv",
]

CROP_ALIASES = {
    "paddy": {"paddy", "rice", "common rice", "unhusked rice"},
    "tomato": {"tomato", "tamatar"},
    "potato": {"potato", "aloo"},
    "onion": {"onion", "pyaz"},
    "mustard": {"mustard", "rapeseed", "mustard seed"},
    "jute": {"jute"},
    "wheat": {"wheat"},
    "maize": {"maize", "corn"},
}

def _display_path(path: Path) -> str:
    try:
        return str(path.relative_to(REPO_ROOT)).replace("\\\\", "/")
    except ValueError:
        return str(path)

def _norm(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(value or "").casefold())

def _crop_terms(crop: str) -> set[str]:
    key = _norm(crop)
    for canonical, aliases in CROP_ALIASES.items():
        if key in {_norm(x) for x in aliases | {canonical}}:
            return {_norm(x) for x in aliases | {canonical}}
    return {key}

_DF_CACHE: dict[str, tuple[float, pd.DataFrame]] = {}

def _read_first(paths: List[Path]) -> tuple[Optional[pd.DataFrame], Optional[Path]]:
    for path in paths:
        if path.exists() and path.stat().st_size:
            mtime = path.stat().st_mtime
            key = str(path.resolve())
            cached = _DF_CACHE.get(key)
            if cached and cached[0] == mtime:
                return cached[1], path
            df = pd.read_parquet(path) if path.suffix.lower() == ".parquet" else pd.read_csv(path, low_memory=False)
            _DF_CACHE[key] = (mtime, df)
            return df, path
    return None, None

def _first_column(df: pd.DataFrame, names: list[str]) -> Optional[str]:
    lookup = {str(c).strip().lower().replace(" ", "_"): c for c in df.columns}
    for name in names:
        if name in lookup:
            return lookup[name]
    return None

def load_local_price_evidence(crop: str, district: str) -> Dict[str, Any]:
    """Return annual market medians; never treat daily rows as independent risk trials."""
    df, path = _read_first(MANDI_PATHS)
    if df is None:
        return {"available": False, "prices": [], "years": [], "daily_rows": 0, "source": "not_available"}

    date_col = _first_column(df, ["date", "arrival_date", "price_date"])
    crop_col = _first_column(df, ["commodity", "crop", "commodity_name"])
    district_col = _first_column(df, ["district", "district_name"])
    price_col = _first_column(df, ["modal_price", "modal_price_inr_per_quintal", "modal"])
    if not all([date_col, crop_col, district_col, price_col]):
        return {
            "available": False, "prices": [], "years": [], "daily_rows": 0,
            "source": str(path), "error": f"Missing required columns in local mandi file: {list(df.columns)}",
        }

    crop_terms = _crop_terms(crop)
    crop_values = df[crop_col].map(_norm)
    district_key = _norm(district)
    district_values = df[district_col].map(_norm)
    selected = df[crop_values.isin(crop_terms) & district_values.eq(district_key)].copy()
    # If district has no matching observations, use state-level evidence for that crop,
    # but report the lower geographic resolution explicitly.
    resolution = "district"
    if selected.empty:
        state_col = _first_column(df, ["state", "state_name"])
        if state_col:
            selected = df[crop_values.isin(crop_terms) & df[state_col].map(_norm).eq("westbengal")].copy()
            resolution = "state"
    selected["_date"] = pd.to_datetime(selected[date_col], errors="coerce", dayfirst=True)
    selected["_price"] = pd.to_numeric(selected[price_col], errors="coerce")
    selected = selected[selected["_date"].notna() & selected["_price"].gt(0)]
    if selected.empty:
        return {
            "available": False, "prices": [], "years": [], "daily_rows": 0,
            "source": str(path), "geographic_resolution": resolution,
        }

    selected["_year"] = selected["_date"].dt.year
    annual = (
        selected.groupby("_year")["_price"]
        .median()
        .dropna()
        .sort_index()
    )
    manifest_path = DATA_DIR / "manifests" / "mandi_historical_wb_manifest.json"
    manifest = {}
    if manifest_path.exists():
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            manifest = {}
    return {
        "available": True,
        "prices": [float(x) for x in annual.tolist()],
        "years": [int(x) for x in annual.index.tolist()],
        "daily_rows": int(len(selected)),
        "source": _display_path(path),
        "source_url": manifest.get("source_url", "unknown"),
        "latest_date": selected["_date"].max().date().isoformat(),
        "geographic_resolution": resolution,
    }

def load_local_apy(crop: str, district: str, season: str) -> Dict[str, Any]:
    df, path = _read_first(APY_PATHS)
    if df is None:
        return {"available": False, "source": "not_available"}
    crop_col = _first_column(df, ["crop", "crop_name"])
    district_col = _first_column(df, ["district", "district_as_per_lgd", "district_as_per_source"])
    season_col = _first_column(df, ["season"])
    area_col = _first_column(df, ["area_hectares", "area"])
    production_col = _first_column(df, ["production_tonnes", "production"])
    year_col = _first_column(df, ["agricultural_year", "fiscal_year", "year"])
    if not all([crop_col, district_col, area_col, production_col, year_col]):
        return {"available": False, "source": str(path), "error": "APY schema missing required fields."}

    crop_terms = _crop_terms(crop)
    mask = df[crop_col].map(_norm).isin(crop_terms) & df[district_col].map(_norm).eq(_norm(district))
    if season_col:
        mask &= df[season_col].map(_norm).eq(_norm(season))
    selected = df[mask].copy()
    if selected.empty:
        return {"available": False, "source": str(path), "reason": "No crop/district/season match."}
    selected[area_col] = pd.to_numeric(selected[area_col], errors="coerce")
    selected[production_col] = pd.to_numeric(selected[production_col], errors="coerce")
    selected = selected[selected[area_col].gt(0) & selected[production_col].ge(0)]
    if selected.empty:
        return {"available": False, "source": str(path), "reason": "No valid APY rows."}
    latest_year = selected[year_col].astype(str).sort_values().iloc[-1]
    latest = selected[selected[year_col].astype(str).eq(latest_year)].copy()
    area_ha = float(latest[area_col].sum())
    production_t = float(latest[production_col].sum())
    yield_t_ha = production_t / area_ha if area_ha > 0 else None
    return {
        "available": True,
        "agricultural_year": latest_year,
        "area_hectares": area_ha,
        "area_acres": area_ha * 2.4710538147,
        "production_tonnes": production_t,
        "yield_tonnes_per_hectare": yield_t_ha,
        "yield_kg_per_hectare": yield_t_ha * 1000 if yield_t_ha is not None else None,
        "source": _display_path(path),
        "limitation": "District-level official statistics; not a current-season farm-intention count.",
    }


def get_local_dataset_status() -> Dict[str, Any]:
    """Machine-readable availability of the local datasets used by the risk engine."""
    def inspect(manifest_path: Path, data_candidates: List[Path]) -> Dict[str, Any]:
        manifest = {}
        if manifest_path.exists():
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except Exception as exc:
                manifest = {"manifest_error": str(exc)}
        data_path = next((p for p in data_candidates if p.exists() and p.stat().st_size > 0), None)
        return {
            "status": "READY" if data_path else "NOT_INGESTED",
            "file_path": _display_path(data_path) if data_path else None,
            "manifest": manifest or None,
        }

    return {
        "mandi_historical_west_bengal": inspect(
            DATA_DIR / "manifests" / "mandi_historical_wb_manifest.json", MANDI_PATHS
        ),
        "crop_apy_west_bengal": inspect(
            DATA_DIR / "manifests" / "crop_des_apy_wb_manifest.json", APY_PATHS
        ),
        "weather": {
            "status": "READY" if (
                DATA_DIR / "raw" / "weather" / "weather_era5_22.420_87.920_2024-01-01_2024-12-31.json"
            ).exists() else "NOT_INGESTED",
            "manifest_path": "data/manifests/open_meteo_weather.json",
        },
    }


def load_local_market_history(commodity: str, market: str) -> Dict[str, Any]:
    """Return chronologically sorted daily modal prices for one market/commodity."""
    df, path = _read_first(MANDI_PATHS)
    if df is None:
        return {"available": False, "prices": [], "dates": [], "source": "not_available"}
    date_col = _first_column(df, ["date", "arrival_date", "price_date"])
    crop_col = _first_column(df, ["commodity", "crop", "commodity_name"])
    market_col = _first_column(df, ["market", "market_name", "mandi"])
    price_col = _first_column(df, ["modal_price", "modal_price_inr_per_quintal", "modal"])
    if not all([date_col, crop_col, market_col, price_col]):
        return {"available": False, "prices": [], "dates": [], "source": _display_path(path),
                "error": f"Missing required columns in local mandi file: {list(df.columns)}"}
    crop_terms = _crop_terms(commodity)
    selected = df[
        df[crop_col].map(_norm).isin(crop_terms)
        & df[market_col].map(_norm).eq(_norm(market))
    ].copy()
    geographic_resolution = "market"
    display_market = market
    if selected.empty:
        district_col = _first_column(df, ["district", "district_name"])
        if district_col:
            selected = df[
                df[crop_col].map(_norm).isin(crop_terms)
                & df[district_col].map(_norm).eq(_norm(market))
            ].copy()
            geographic_resolution = "district_aggregate"
            display_market = f"{market} district median"
    selected["_date"] = pd.to_datetime(selected[date_col], errors="coerce", dayfirst=True)
    selected["_price"] = pd.to_numeric(selected[price_col], errors="coerce")
    selected = selected[selected["_date"].notna() & selected["_price"].gt(0)]
    if selected.empty:
        return {"available": False, "prices": [], "dates": [], "source": _display_path(path)}
    daily = selected.groupby(selected["_date"].dt.date)["_price"].median().sort_index()
    return {
        "available": True,
        "prices": [float(x) for x in daily.tolist()],
        "dates": [d.isoformat() for d in daily.index.tolist()],
        "source": _display_path(path),
        "market_label": display_market,
        "geographic_resolution": geographic_resolution,
        "observations": int(len(daily)),
        "latest_date": daily.index.max().isoformat(),
    }
