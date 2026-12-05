"""Model readiness registry for the Crop Market Risk Engine."""

from __future__ import annotations

from typing import Dict, Optional
from pydantic import BaseModel

from crop_market_risk.schemas import ModelStatusType


class CropRiskModelMetadata(BaseModel):
    model_id: str
    version: str
    training_dataset_version: str
    training_cutoff: Optional[str] = None
    feature_schema_version: str = "1.0.0"
    artifact_checksum: Optional[str] = None
    status: ModelStatusType
    data_coverage: str
    validation_status: str


CROP_RISK_MODEL_REGISTRY: Dict[str, CropRiskModelMetadata] = {
    "crop_market_risk_empirical": CropRiskModelMetadata(
        model_id="crop_market_risk_empirical",
        version="1.0.0",
        training_dataset_version="none",
        status="BASELINE_ONLY",
        data_coverage="Uses local West Bengal AGMARKNET-attributed history and DES/UPAg APY when ingested; no pre-trained ML artifact.",
        validation_status="NOT_VALIDATED_ON_REAL_OUTCOMES",
    ),
}
