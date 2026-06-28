from __future__ import annotations

import pickle
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd


BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "best_model.pkl"
DATA_PATH = BASE_DIR / "kurunegala_enhanced_land_dataset.csv"

VILLAGE_PROFILES = {
    "Kuliyapitiya": {"lat": 7.4696, "lon": 80.0459, "town": "Kuliyapitiya"},
    "Pannala": {"lat": 7.3281, "lon": 80.0277, "town": "Pannala"},
    "Polgahawela": {"lat": 7.3328, "lon": 80.2955, "town": "Polgahawela"},
    "Narammala": {"lat": 7.4313, "lon": 80.2140, "town": "Narammala"},
    "Mawathagama": {"lat": 7.4097, "lon": 80.3149, "town": "Mawathagama"},
    "Alawwa": {"lat": 7.2876, "lon": 80.2538, "town": "Alawwa"},
    "Dambadeniya": {"lat": 7.3700, "lon": 80.1460, "town": "Dambadeniya"},
    "Ibbagamuwa": {"lat": 7.5553, "lon": 80.4578, "town": "Ibbagamuwa"},
    "Wariyapola": {"lat": 7.6289, "lon": 80.2359, "town": "Wariyapola"},
    "Bingiriya": {"lat": 7.6052, "lon": 79.9213, "town": "Bingiriya"},
    "Nikaweratiya": {"lat": 7.7474, "lon": 80.1158, "town": "Nikaweratiya"},
    "Ridigama": {"lat": 7.5460, "lon": 80.4938, "town": "Ridigama"},
    "Melsiripura": {"lat": 7.6508, "lon": 80.5074, "town": "Melsiripura"},
    "Maho": {"lat": 7.8228, "lon": 80.2778, "town": "Maho"},
    "Hiripitiya": {"lat": 7.7398, "lon": 80.1468, "town": "Hiripitiya"},
    "Galgamuwa": {"lat": 7.9955, "lon": 80.2676, "town": "Galgamuwa"},
}

ZONING_BY_LAND_TYPE = {
    "Commercial": "Commercial",
    "Residential": "Residential",
    "Mixed": "Mixed Use",
    "Agricultural": "Agricultural",
}

TARGET_DERIVED_COLUMNS = {
    "Price_Per_Perch",
    "Total_Price",
    "price_per_perch_lkr_million",
    "total_price_lkr_million",
    "market_segment",
}


@lru_cache(maxsize=1)
def feature_defaults() -> tuple[list[str], dict[str, object]]:
    training_data = pd.read_csv(DATA_PATH)
    feature_columns = [
        column for column in training_data.columns if column not in TARGET_DERIVED_COLUMNS
    ]
    defaults: dict[str, object] = {}
    for column in feature_columns:
        if pd.api.types.is_numeric_dtype(training_data[column]):
            defaults[column] = float(training_data[column].median())
        else:
            defaults[column] = training_data[column].mode(dropna=True).iloc[0]
    return feature_columns, defaults


@lru_cache(maxsize=1)
def target_price_bounds() -> tuple[float, float]:
    training_data = pd.read_csv(DATA_PATH)
    return (
        float(training_data["Price_Per_Perch"].min()),
        float(training_data["Price_Per_Perch"].max()),
    )


@lru_cache(maxsize=1)
def load_model():
    with MODEL_PATH.open("rb") as f:
        return pickle.load(f)


def _as_float(input_data: dict, key: str, fallback: float) -> float:
    try:
        return float(input_data.get(key, fallback))
    except (TypeError, ValueError):
        return fallback


def enrich_input_features(input_data: dict) -> dict:
    feature_columns, defaults = feature_defaults()
    enriched = {**defaults, **input_data}

    village = str(enriched.get("village", ""))
    profile = VILLAGE_PROFILES.get(village)
    if profile:
        enriched["latitude"] = profile["lat"]
        enriched["longitude"] = profile["lon"]
        enriched["nearest_town"] = profile["town"]

    land_type = str(enriched.get("Land_Type", "Residential"))
    enriched["zoning"] = ZONING_BY_LAND_TYPE.get(land_type, defaults.get("zoning"))

    road_access = str(enriched.get("Road_Access", "No")) == "Yes"
    commercial_land = land_type == "Commercial"
    infrastructure_score = _as_float(enriched, "infrastructure_score", 1.0)
    perches = max(_as_float(enriched, "Perches", 25.0), 1.0)
    distance_to_town = _as_float(enriched, "Distance_To_Town_km", 10.0)
    supermart_distance = _as_float(enriched, "supermart_distance_km", 7.0)
    school_distance = _as_float(enriched, "school_distance_km", 4.0)
    electricity = str(enriched.get("Electricity", "Not Available")) == "Available"

    road_width = np.clip(
        10 + int(road_access) * 10 + int(commercial_land) * 8 + infrastructure_score * 3,
        8,
        40,
    )
    frontage = np.clip(
        28 + np.sqrt(perches) * 6 + int(road_access) * 12 + int(commercial_land) * 15,
        18,
        130,
    )
    main_road_distance = np.clip(
        distance_to_town * 0.22 + (0.25 if road_access else 1.15),
        0.05,
        5.5,
    )
    commercial_activity = np.clip(
        100
        - distance_to_town * 3.2
        - supermart_distance * 2.1
        + int(commercial_land) * 16
        + int(road_access) * 9,
        8,
        100,
    )
    recent_sales = np.clip(
        3 + commercial_activity / 16 + int(road_access) * 2 + int(electricity),
        1,
        16,
    )

    enriched["road_width_ft"] = round(float(road_width), 1)
    enriched["frontage_ft"] = round(float(frontage), 1)
    enriched["distance_to_main_road_km"] = round(float(main_road_distance), 2)
    enriched["commercial_activity_score"] = int(round(float(commercial_activity)))
    enriched["recent_sales_count"] = int(round(float(recent_sales)))

    flood_score = distance_to_town + school_distance - infrastructure_score
    if flood_score <= 5.5:
        enriched["flood_risk"] = "Low"
    elif flood_score <= 12.0:
        enriched["flood_risk"] = "Medium"
    else:
        enriched["flood_risk"] = "High"

    shape_score = frontage / np.sqrt(perches)
    if shape_score <= 7.2:
        enriched["land_shape"] = "Irregular"
    elif shape_score <= 10.8:
        enriched["land_shape"] = "Regular"
    else:
        enriched["land_shape"] = "Wide Frontage"

    return {column: enriched[column] for column in feature_columns}


def predict_price_per_perch(input_data: dict) -> float:
    model = load_model()
    features = pd.DataFrame([enrich_input_features(input_data)])
    prediction = model.predict(features)[0]
    min_price, max_price = target_price_bounds()
    return float(np.clip(prediction, min_price, max_price))


if __name__ == "__main__":
    sample_land = {
        "District": "Kurunegala",
        "village": "Polgahawela",
        "Perches": 25,
        "Road_Access": "Yes",
        "Electricity": "Available",
        "Water": "Available",
        "Distance_To_Town_km": 4.5,
        "Land_Type": "Residential",
        "trees": "Coconut, Mango",
        "school_distance_km": 2.5,
        "supermart_distance_km": 4.0,
        "deed": "Clear Deed",
        "record_origin": "Original",
        "land_size_category": "Medium",
        "town_access_category": "Moderate",
        "school_access_category": "Near",
        "supermart_access_category": "Moderate",
        "infrastructure_score": 3,
        "listing_quality_score": 65,
    }

    price_per_perch = predict_price_per_perch(sample_land)
    total_price = price_per_perch * sample_land["Perches"]

    print(f"Predicted price per perch: LKR {price_per_perch:,.2f}")
    print(f"Estimated total price: LKR {total_price:,.2f}")
