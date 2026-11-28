from typing import Dict, Literal, Optional
from pydantic import BaseModel

ModelReadinessStatus = Literal["TRAINED", "BLOCKED_BY_DATA"]


class ModelMetadata(BaseModel):
    model_name: str
    model_version: str
    status: ModelReadinessStatus
    target: str
    algorithm: str
    training_observations: int = 0
    mae: Optional[float] = None
    rmse: Optional[float] = None
    reason: Optional[str] = None


DEFAULT_MODEL_REGISTRY: Dict[str, ModelMetadata] = {
    "mandi_price_forecast": ModelMetadata(
        model_name="mandi_price_forecast",
        model_version="0.1.0",
        status="BLOCKED_BY_DATA",
        target="modal_price_inr_per_quintal",
        algorithm="GradientBoostingRegressor vs SeasonalNaive",
        reason="Requires >= 30 chronological daily observations per market-commodity.",
    ),
    "transport_cost_regression": ModelMetadata(
        model_name="transport_cost_regression",
        model_version="0.1.0",
        status="BLOCKED_BY_DATA",
        target="actual_cost_inr",
        algorithm="RandomForestRegressor vs LinearBaseline",
        reason="Requires executed transport_trips with actual_cost_inr.",
    ),
    "spoilage_risk_model": ModelMetadata(
        model_name="spoilage_risk_model",
        model_version="0.1.0",
        status="BLOCKED_BY_DATA",
        target="spoilage_qty_quintals",
        algorithm="GradientBoostingClassifier/Regressor",
        reason="Requires measured delivery_records with pickup/delivered quantities.",
    ),
    "rl_pool_policy": ModelMetadata(
        model_name="rl_pool_policy",
        model_version="0.1.0",
        status="BLOCKED_BY_DATA",
        target="farmer_net_realization_reward",
        algorithm="ContextualBandit / PPO",
        reason="Requires counterfactual decision_logs + actual sale_records outcomes.",
    ),
}
