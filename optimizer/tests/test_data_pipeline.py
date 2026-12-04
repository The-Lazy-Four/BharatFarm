import hashlib
import json
from pathlib import Path
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_DIR = REPO_ROOT / "data"


def test_open_meteo_manifest_and_sha256():
    manifest_path = DATA_DIR / "manifests" / "open_meteo_weather.json"
    assert manifest_path.exists()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    raw_path = Path(manifest["file_path"])
    assert raw_path.exists()
    h = hashlib.sha256(raw_path.read_bytes()).hexdigest()
    assert h == manifest["sha256"]


def test_processed_weather_and_leakage_safe_splits():
    proc = pd.read_parquet(DATA_DIR / "processed" / "weather_wb_2024.parquet")
    assert len(proc) == 1464
    assert proc.duplicated(subset=["district", "date"]).sum() == 0

    train = pd.read_parquet(DATA_DIR / "training" / "weather_train.parquet")
    val = pd.read_parquet(DATA_DIR / "validation" / "weather_val.parquet")
    test = pd.read_parquet(DATA_DIR / "test" / "weather_test.parquet")

    assert train["date"].max() < val["date"].min()
    assert val["date"].max() < test["date"].min()


def test_visualization_chart_exists():
    chart = DATA_DIR / "reports" / "rl_baseline_comparison.png"
    assert chart.exists()
    assert chart.stat().st_size > 10_000
