"""Comprehensive tests for Stage 1-4 Python optimizer, data pipeline, forecasting, and crop market risk."""

from datetime import date, datetime, timezone
import os
from fastapi.testclient import TestClient

from main import app
from data_pipeline.validation import validate_and_deduplicate_mandi
from data_pipeline.mandi_aggregation import compute_monthly_aggregates
from ml.price_forecasting import PriceForecastRequest, forecast_price_baseline
from routing_matrix import Coordinate, compute_haversine_matrix
from crop_market_risk.geographic_matching import aggregate_nearby_cultivation
from crop_market_risk.profitability import compute_profitability
from crop_market_risk.schemas import CultivationCostBreakdown

client = TestClient(app)


def test_mandi_validation_dedup_and_spike_flagging():
    now = datetime.now(timezone.utc).isoformat()
    raw = [
        {"date": "2026-01-01", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": 900, "max_price_inr_per_quintal": 1100, "modal_price_inr_per_quintal": 1000, "arrival_quantity": 50, "source": "agmarknet", "source_record_id": "1", "retrieved_at": now},
        {"date": "2026-01-01", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": 900, "max_price_inr_per_quintal": 1100, "modal_price_inr_per_quintal": 1000, "arrival_quantity": 50, "source": "agmarknet", "source_record_id": "1", "retrieved_at": now},
        {"date": "2026-01-02", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": 950, "max_price_inr_per_quintal": 1050, "modal_price_inr_per_quintal": 1000, "arrival_quantity": None, "source": "agmarknet", "source_record_id": "2", "retrieved_at": now},
        {"date": "2026-01-03", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": 950, "max_price_inr_per_quintal": 1050, "modal_price_inr_per_quintal": 1000, "source": "agmarknet", "source_record_id": "3", "retrieved_at": now},
        {"date": "2026-01-04", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": 950, "max_price_inr_per_quintal": 1050, "modal_price_inr_per_quintal": 1000, "source": "agmarknet", "source_record_id": "4", "retrieved_at": now},
        {"date": "2026-01-05", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": 950, "max_price_inr_per_quintal": 1050, "modal_price_inr_per_quintal": 1000, "source": "agmarknet", "source_record_id": "5", "retrieved_at": now},
        {"date": "2026-01-06", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": 1200, "max_price_inr_per_quintal": 1500, "modal_price_inr_per_quintal": 1400, "source": "agmarknet", "source_record_id": "6", "retrieved_at": now},
        {"date": "2026-01-07", "state": "WB", "district": "Hooghly", "market": "Singur", "commodity": "Potato", "min_price_inr_per_quintal": -10, "max_price_inr_per_quintal": 100, "modal_price_inr_per_quintal": 50, "source": "agmarknet", "source_record_id": "bad", "retrieved_at": now},
    ]
    valid, spikes, summary = validate_and_deduplicate_mandi(raw, spike_z_threshold=2.0)
    assert summary.valid_count == 6
    assert summary.duplicate_count == 1
    assert summary.rejected_count == 1
    assert len(spikes) == 1

    monthly = compute_monthly_aggregates(valid)
    assert len(monthly) == 1
    assert monthly.iloc[0]["obs_count"] == 6


def test_price_forecasting_baseline_and_insufficient():
    res_low = forecast_price_baseline(PriceForecastRequest(commodity="Potato", market="Singur", historical_modal_prices=[1000, 1100]))
    assert res_low.status == "INSUFFICIENT_DATA"

    res_ok = forecast_price_baseline(PriceForecastRequest(commodity="Potato", market="Singur", historical_modal_prices=[1000, 1020, 1040, 1060]))
    assert res_ok.status == "BASELINE_ONLY"
    assert res_ok.predicted_modal_price == 1048.89


def test_haversine_matrix_marks_approximate():
    mat = compute_haversine_matrix([Coordinate(lat=22.57, lon=88.36), Coordinate(lat=22.80, lon=88.25)])
    assert mat.is_approximate is True
    assert mat.provider == "haversine_approximate"
    assert mat.distances_km[0][1] > 0


def test_spatial_aggregation_no_double_counting():
    farms = [
        {"farmer_id": "f1", "latitude": 22.57, "longitude": 88.36, "cultivated_area": 2.0},
        {"farmer_id": "f1", "latitude": 22.571, "longitude": 88.361, "cultivated_area": 2.0},
        {"farmer_id": "f2", "latitude": 22.58, "longitude": 88.37, "cultivated_area": 1.5},
    ]
    agg = aggregate_nearby_cultivation(22.57, 88.36, farms, radius_km=10.0)
    assert agg["unique_farm_count"] == 2
    assert agg["confirmed_area_acres"] == 3.5


def test_crop_risk_endpoints_and_profitability():
    prof = compute_profitability(20.0, CultivationCostBreakdown(seeds_inr=5000, fertilizer_inr=5000), 1000.0)
    assert prof.break_even_price_inr_per_quintal == 500.0
    assert prof.expected_net_return_inr == 10000.0

    r = client.get("/crop-market-risk/model-status")
    assert r.status_code == 200
    assert r.json()["crop_market_risk_empirical"]["status"] == "BASELINE_ONLY"

    r2 = client.post("/crop-market-risk/analyze", json={
        "crop": "Potato",
        "season": "Rabi",
        "district": "Hooghly",
        "area_acres": 2.0,
        "expected_yield_quintals": 40.0,
        "cost_breakdown": {"seeds_inr": 10000, "fertilizer_inr": 10000},
        "historical_modal_prices": [900, 950, 1000],
    })
    assert r2.status_code == 200
    assert r2.json()["risk_status"] in ("COMPUTED", "INSUFFICIENT_EVIDENCE")


def test_production_auth_rejects_missing_token(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("OPTIMIZER_INTERNAL_TOKEN", raising=False)
    r = client.get("/models/status")
    assert r.status_code == 503
