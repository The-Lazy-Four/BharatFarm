"""Dataset manifest creation and verification."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


class DatasetManifest(BaseModel):
    dataset_id: str
    source_url: str
    publisher: str
    retrieval_date: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    coverage_period: str
    geographic_coverage: str
    schema_name: str
    license: str
    file_checksum: Optional[str] = None
    record_count: int = 0
    missing_value_stats: Dict[str, int] = Field(default_factory=dict)
    known_limitations: List[str] = Field(default_factory=list)
    download_status: Literal["SUCCESS", "FAILED", "BLOCKED_BY_ACCESS", "PARTIAL"] = "SUCCESS"
    error_detail: Optional[str] = None


def compute_file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def write_manifest(manifest: DatasetManifest, output_path: Path) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(manifest.model_dump(), f, indent=2)
    return output_path
