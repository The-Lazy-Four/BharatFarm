"""Canonical crop taxonomy normalization without silent guessing."""

from __future__ import annotations

from typing import Dict

CANONICAL_CROP_TAXONOMY: Dict[str, Dict[str, str]] = {
    "paddy": {"canonical_crop_id": "crop_paddy", "canonical_crop_name": "Paddy"},
    "rice": {"canonical_crop_id": "crop_paddy", "canonical_crop_name": "Paddy"},
    "tomato": {"canonical_crop_id": "crop_tomato", "canonical_crop_name": "Tomato"},
    "tamatar": {"canonical_crop_id": "crop_tomato", "canonical_crop_name": "Tomato"},
    "potato": {"canonical_crop_id": "crop_potato", "canonical_crop_name": "Potato"},
    "aloo": {"canonical_crop_id": "crop_potato", "canonical_crop_name": "Potato"},
    "onion": {"canonical_crop_id": "crop_onion", "canonical_crop_name": "Onion"},
    "pyaz": {"canonical_crop_id": "crop_onion", "canonical_crop_name": "Onion"},
    "mustard": {"canonical_crop_id": "crop_mustard", "canonical_crop_name": "Mustard"},
    "jute": {"canonical_crop_id": "crop_jute", "canonical_crop_name": "Jute"},
    "wheat": {"canonical_crop_id": "crop_wheat", "canonical_crop_name": "Wheat"},
    "maize": {"canonical_crop_id": "crop_maize", "canonical_crop_name": "Maize"},
}


def normalize_crop_name(source_crop_name: str, source: str = "unknown") -> Dict[str, str]:
    """Map a source crop name to canonical taxonomy, retaining unmapped names as UNRESOLVED."""
    cleaned = (source_crop_name or "").strip()
    key = cleaned.lower()
    if key in CANONICAL_CROP_TAXONOMY:
        entry = CANONICAL_CROP_TAXONOMY[key]
        return {
            "source_crop_name": cleaned,
            "canonical_crop_id": entry["canonical_crop_id"],
            "canonical_crop_name": entry["canonical_crop_name"],
            "mapping_method": "EXACT",
            "mapping_confidence": "HIGH",
            "source": source,
        }
    return {
        "source_crop_name": cleaned,
        "canonical_crop_id": "UNRESOLVED",
        "canonical_crop_name": cleaned or "UNRESOLVED",
        "mapping_method": "MANUAL_REVIEW",
        "mapping_confidence": "UNRESOLVED",
        "source": source,
    }
