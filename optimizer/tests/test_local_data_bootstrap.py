from pathlib import Path

import pandas as pd

from crop_market_risk import risk_engine
from crop_market_risk.schemas import CropRiskAnalyzeRequest, CultivationCostBreakdown
from data_pipeline.import_wb_apy import normalize_apy


def test_dataful_apy_normalizer_recomputes_yield_in_consistent_units():
    source = pd.DataFrame([{
        "fiscal_year": "2023-24",
        "state": "West Bengal",
        "district_as_per_source": "Purba Medinipur",
        "district_as_per_lgd": "Purba Medinipur",
        "crop": "Tomato",
        "season": "Rabi",
        "area": 10.0,
        "production": 250.0,
        "crop_yield": 999999,  # deliberately inconsistent display field
    }])
    out = normalize_apy(source)
    assert len(out) == 1
    assert out.iloc[0]["yield_tonnes_per_hectare"] == 25.0
    assert out.iloc[0]["yield_kg_per_hectare"] == 25000.0


def _request():
    return CropRiskAnalyzeRequest(
        crop="Tomato",
        season="Rabi",
        district="Purba Medinipur",
        area_acres=2,
        expected_yield_quintals=80,
        cost_breakdown=CultivationCostBreakdown(seeds_inr=1000, labour_inr=5000),
    )


def test_risk_engine_does_not_compute_probability_from_fewer_than_eight_years(monkeypatch):
    monkeypatch.setattr(risk_engine, "load_local_price_evidence", lambda *_: {
        "available": True, "prices": [1800, 1900, 1700, 2000, 1850, 1750, 1950],
        "years": list(range(2018, 2025)), "daily_rows": 900,
        "source": "fixture.parquet", "geographic_resolution": "district",
        "latest_date": "2024-12-31",
    })
    monkeypatch.setattr(risk_engine, "load_local_apy", lambda *_: {"available": False})
    result = risk_engine.analyze_crop_risk(_request())
    assert result.risk_status == "INSUFFICIENT_EVIDENCE"
    assert result.probability_below_breakeven is None
    assert "7 independent years" in " ".join(result.limitations)


def test_risk_engine_computes_empirical_probability_after_eight_distinct_years(monkeypatch):
    monkeypatch.setattr(risk_engine, "load_local_price_evidence", lambda *_: {
        "available": True, "prices": [1800, 1900, 1700, 2000, 1850, 1750, 1950, 1600],
        "years": list(range(2017, 2025)), "daily_rows": 1200,
        "source": "fixture.parquet", "geographic_resolution": "district",
        "latest_date": "2024-12-31",
    })
    monkeypatch.setattr(risk_engine, "load_local_apy", lambda *_: {
        "available": True, "area_acres": 100.0, "source": "apy_fixture.csv",
    })
    result = risk_engine.analyze_crop_risk(_request())
    assert result.risk_status == "COMPUTED"
    assert result.probability_below_breakeven is not None
    assert result.data_provenance["independent_annual_observations"] == "8"


def test_local_price_loader_aggregates_daily_rows_to_annual_medians(tmp_path, monkeypatch):
    from crop_market_risk import local_data
    rows = []
    for year in range(2017, 2025):
        rows.extend([
            {"date": f"{year}-01-01", "state": "West Bengal", "district": "Purba Medinipur",
             "market": "Contai", "commodity": "Tomato", "modal_price": 1000 + year - 2017},
            {"date": f"{year}-01-02", "state": "West Bengal", "district": "Purba Medinipur",
             "market": "Contai", "commodity": "Tomato", "modal_price": 1200 + year - 2017},
        ])
    path = tmp_path / "mandi.csv"
    pd.DataFrame(rows).to_csv(path, index=False)
    monkeypatch.setattr(local_data, "MANDI_PATHS", [path])
    monkeypatch.setattr(local_data, "DATA_DIR", tmp_path)
    result = local_data.load_local_price_evidence("Tamatar", "Purba Medinipur")
    assert result["available"] is True
    assert result["years"] == list(range(2017, 2025))
    assert len(result["prices"]) == 8
    assert result["daily_rows"] == 16
    assert result["geographic_resolution"] == "district"


def test_local_apy_loader_returns_historical_area_not_current_intention(tmp_path, monkeypatch):
    from crop_market_risk import local_data
    path = tmp_path / "apy.csv"
    pd.DataFrame([{
        "state": "West Bengal", "district": "Purba Medinipur", "crop": "Tomato",
        "season": "Rabi", "agricultural_year": "2023-24", "area_hectares": 20,
        "production_tonnes": 400, "yield_tonnes_per_hectare": 20,
    }]).to_csv(path, index=False)
    monkeypatch.setattr(local_data, "APY_PATHS", [path])
    monkeypatch.setattr(local_data, "DATA_DIR", tmp_path)
    result = local_data.load_local_apy("Tomato", "Purba Medinipur", "Rabi")
    assert result["available"] is True
    assert result["area_hectares"] == 20
    assert result["production_tonnes"] == 400
    assert result["yield_tonnes_per_hectare"] == 20


def test_price_forecast_uses_local_market_history_and_recursive_horizon(monkeypatch):
    from ml import price_forecasting
    dates = pd.date_range("2024-01-01", periods=12, freq="D").strftime("%Y-%m-%d").tolist()
    prices = [1000, 1020, 1010, 1030, 1040, 1025, 1050, 1060, 1055, 1070, 1080, 1090]
    monkeypatch.setattr(price_forecasting, "load_local_market_history", lambda *_: {
        "available": True, "dates": dates, "prices": prices,
        "source": "fixture.parquet", "market_label": "Contai",
    })
    req = price_forecasting.PriceForecastRequest(
        commodity="Tomato", market="Contai", horizon_days=5
    )
    result = price_forecasting.forecast_price_baseline(req)
    assert result.status == "BASELINE_ONLY"
    assert result.horizon == 5
    assert result.data_source == "local:fixture.parquet"
    assert result.forecast_date == "2024-01-17"
    assert result.predicted_modal_price is not None


def test_price_forecast_returns_insufficient_data_without_local_or_caller_history(monkeypatch):
    from ml import price_forecasting
    monkeypatch.setattr(price_forecasting, "load_local_market_history", lambda *_: {
        "available": False, "dates": [], "prices": [], "source": "not_available",
    })
    req = price_forecasting.PriceForecastRequest(
        commodity="Rare Crop", market="Unknown Mandi", horizon_days=2
    )
    result = price_forecasting.forecast_price_baseline(req)
    assert result.status == "INSUFFICIENT_DATA"
    assert result.predicted_modal_price is None
