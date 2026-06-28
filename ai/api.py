from __future__ import annotations

import json
import csv
from functools import lru_cache
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

try:
    from .predict_land_price import (
        DATA_PATH,
        MODEL_PATH,
        enrich_input_features,
        feature_defaults,
        predict_price_per_perch,
        target_price_bounds,
    )
except ImportError:
    from predict_land_price import (
        DATA_PATH,
        MODEL_PATH,
        enrich_input_features,
        feature_defaults,
        predict_price_per_perch,
        target_price_bounds,
    )


BASE_DIR = Path(__file__).resolve().parent
METADATA_PATH = BASE_DIR / "models" / "best_land_price_model_metadata.json"


class LandPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    District: str = Field(default="Kurunegala", examples=["Kurunegala"])
    village: str = Field(examples=["Polgahawela"])
    Perches: float = Field(gt=0, examples=[25])
    Road_Access: Literal["Yes", "No"] = Field(examples=["Yes"])
    Electricity: Literal["Available", "Not Available"] = Field(examples=["Available"])
    Water: Literal["Available", "Not Available"] = Field(examples=["Available"])
    Distance_To_Town_km: float = Field(ge=0, examples=[4.5])
    Land_Type: Literal["Agricultural", "Commercial", "Mixed", "Residential"] = Field(
        examples=["Residential"]
    )
    trees: str = Field(examples=["Coconut, Mango"])
    school_distance_km: float = Field(ge=0, examples=[2.5])
    supermart_distance_km: float = Field(ge=0, examples=[4.0])
    deed: Literal[
        "Clear Deed",
        "Freehold Deed",
        "Grant Deed",
        "Leasehold Deed",
        "Permit Land",
        "Transfer Deed",
    ] = Field(examples=["Clear Deed"])
    record_origin: Literal["Generated", "Original"] = Field(default="Original")
    land_size_category: Literal["Large", "Medium", "Small"] = Field(examples=["Medium"])
    town_access_category: Literal["Far", "Moderate", "Near"] = Field(
        examples=["Moderate"]
    )
    school_access_category: Literal["Moderate", "Near"] = Field(examples=["Near"])
    supermart_access_category: Literal["Far", "Moderate", "Near"] = Field(
        examples=["Moderate"]
    )
    infrastructure_score: int = Field(ge=0, le=3, examples=[3])
    listing_quality_score: int = Field(ge=0, le=120, examples=[65])


class LandPredictionResponse(BaseModel):
    predicted_price_per_perch: float
    estimated_total_price: float
    prediction_unit: str
    currency: str
    model_name: str
    model_file: str
    input_features_used: dict[str, str | int | float]


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    model_file: str


@lru_cache(maxsize=1)
def model_metadata() -> dict:
    if not METADATA_PATH.exists():
        return {}
    with METADATA_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def dataset_feature_options() -> dict[str, list[str] | int | str]:
    if not DATA_PATH.exists():
        return {
            "dataset": str(DATA_PATH.relative_to(BASE_DIR)),
            "row_count": 0,
            "villages": [],
            "land_types": [],
            "deed_types": [],
            "tree_options": [],
            "tree_combinations": [],
        }

    with DATA_PATH.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))

    def unique_values(column: str) -> list[str]:
        return sorted(
            {
                str(row.get(column, "")).strip()
                for row in rows
                if str(row.get(column, "")).strip()
            }
        )

    tree_combinations = unique_values("trees")
    tree_options = set()
    for combination in tree_combinations:
        if combination.lower() == "no major trees":
            tree_options.add("No major trees")
            continue

        for tree in combination.split(","):
            cleaned_tree = tree.strip()
            if cleaned_tree:
                tree_options.add(cleaned_tree)

    return {
        "dataset": str(DATA_PATH.relative_to(BASE_DIR)),
        "row_count": len(rows),
        "villages": unique_values("village"),
        "land_types": unique_values("Land_Type"),
        "deed_types": unique_values("deed"),
        "tree_options": sorted(tree_options),
        "tree_combinations": tree_combinations,
    }


app = FastAPI(
    title="Land Price Prediction API",
    description="FastAPI backend for Kurunegala land price prediction using best_model.pkl.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", response_model=HealthResponse)
def root() -> HealthResponse:
    return health()


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        model_loaded=MODEL_PATH.exists(),
        model_file=str(MODEL_PATH.relative_to(BASE_DIR)),
    )


@app.get("/model-info")
def get_model_info() -> dict:
    feature_columns, _ = feature_defaults()
    min_price, max_price = target_price_bounds()
    metadata = model_metadata()
    return {
        "model_file": str(MODEL_PATH.relative_to(BASE_DIR)),
        "model_name": metadata.get("best_ml_model", "Unknown"),
        "prediction_unit": metadata.get("prediction_unit", "LKR per perch"),
        "quality_gate": metadata.get("quality_gate"),
        "quality_gate_passed": metadata.get("quality_gate_passed"),
        "feature_columns": feature_columns,
        "target_price_bounds": {
            "min_price_per_perch": min_price,
            "max_price_per_perch": max_price,
        },
    }


@app.get("/dataset-options")
def get_dataset_options() -> dict[str, list[str] | int | str]:
    return dataset_feature_options()


@app.post("/predict", response_model=LandPredictionResponse)
def predict_land_price(request: LandPredictionRequest) -> LandPredictionResponse:
    try:
        input_data = request.model_dump()
        predicted_price = predict_price_per_perch(input_data)
        total_price = predicted_price * request.Perches
        metadata = model_metadata()
        return LandPredictionResponse(
            predicted_price_per_perch=round(predicted_price, 2),
            estimated_total_price=round(total_price, 2),
            prediction_unit=metadata.get("prediction_unit", "LKR per perch"),
            currency="LKR",
            model_name=metadata.get("best_ml_model", "Unknown"),
            model_file=str(MODEL_PATH.relative_to(BASE_DIR)),
            input_features_used=enrich_input_features(input_data),
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}") from exc
