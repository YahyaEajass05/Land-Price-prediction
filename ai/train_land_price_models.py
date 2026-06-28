from __future__ import annotations

import json
import os
import pickle
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("LOKY_MAX_CPU_COUNT", "1")

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer, TransformedTargetRegressor
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import ElasticNet, Lasso, LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_validate, train_test_split
from sklearn.neighbors import KNeighborsRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVR


BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "kurunegala_enhanced_land_dataset.csv"
MODEL_DIR = BASE_DIR / "models"
REPORT_DIR = BASE_DIR / "reports"
DATASET_ENHANCEMENT_REPORT_PATH = REPORT_DIR / "dataset_enhancement_report.json"

TARGET_COLUMN = "Price_Per_Perch"
RANDOM_STATE = 42

# These fields directly encode the target or are likely derived from the target.
# Keeping them would make validation scores unrealistically high and fail in a
# real full-stack prediction workflow where the price is not known yet.
LEAKAGE_COLUMNS = [
    "Price_Per_Perch",
    "Total_Price",
    "price_per_perch_lkr_million",
    "total_price_lkr_million",
    "market_segment",
]


def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    absolute_percentage_errors = np.abs((y_true - y_pred) / y_true)
    rmse = np.sqrt(mean_squared_error(y_true, y_pred))
    mae = mean_absolute_error(y_true, y_pred)
    r2 = r2_score(y_true, y_pred)
    mape = np.mean(absolute_percentage_errors) * 100
    return {
        "rmse": float(rmse),
        "mae": float(mae),
        "r2": float(r2),
        "mape_percent": float(mape),
        "mape_accuracy_percent": float(max(0.0, 100.0 - mape)),
        "accuracy_within_10_percent": float((absolute_percentage_errors <= 0.10).mean() * 100),
        "accuracy_within_20_percent": float((absolute_percentage_errors <= 0.20).mean() * 100),
        "accuracy_within_30_percent": float((absolute_percentage_errors <= 0.30).mean() * 100),
        "accuracy_within_50_percent": float((absolute_percentage_errors <= 0.50).mean() * 100),
    }


def build_preprocessor(features: pd.DataFrame) -> ColumnTransformer:
    numeric_features = features.select_dtypes(include=["number"]).columns.tolist()
    categorical_features = features.select_dtypes(exclude=["number"]).columns.tolist()

    numeric_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            (
                "onehot",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
            ),
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("numeric", numeric_pipeline, numeric_features),
            ("categorical", categorical_pipeline, categorical_features),
        ],
        remainder="drop",
    )


def wrap_model(name: str, regressor, preprocessor: ColumnTransformer) -> Pipeline:
    use_log_target = name not in {"Linear Regression"}
    estimator = Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("regressor", regressor),
        ]
    )

    if not use_log_target:
        return estimator

    return TransformedTargetRegressor(
        regressor=estimator,
        func=np.log1p,
        inverse_func=np.expm1,
    )


def candidate_models() -> dict[str, object]:
    return {
        "Linear Regression": LinearRegression(),
        "Ridge Regression": Ridge(alpha=100.0, random_state=RANDOM_STATE),
        "Lasso Regression": Lasso(alpha=100.0, random_state=RANDOM_STATE, max_iter=20000),
        "ElasticNet": ElasticNet(
            alpha=100.0,
            l1_ratio=0.35,
            random_state=RANDOM_STATE,
            max_iter=20000,
        ),
        "KNN Regressor": KNeighborsRegressor(n_neighbors=15, weights="distance"),
        "SVR": SVR(C=10.0, epsilon=0.05, kernel="rbf"),
        "Random Forest": RandomForestRegressor(
            n_estimators=600,
            min_samples_leaf=8,
            max_features="sqrt",
            random_state=RANDOM_STATE,
            n_jobs=1,
        ),
        "Extra Trees": ExtraTreesRegressor(
            n_estimators=600,
            min_samples_leaf=8,
            max_features="sqrt",
            random_state=RANDOM_STATE,
            n_jobs=1,
        ),
        "Gradient Boosting": GradientBoostingRegressor(
            n_estimators=500,
            learning_rate=0.02,
            max_depth=2,
            min_samples_leaf=10,
            random_state=RANDOM_STATE,
        ),
    }


def result_row(
    model_name: str,
    model_type: str,
    cv_scores: dict[str, np.ndarray],
    test_metrics: dict[str, float],
) -> dict[str, float | str]:
    return {
        "model": model_name,
        "model_type": model_type,
        "cv_rmse_mean": float(-cv_scores["test_rmse"].mean()),
        "cv_rmse_std": float(cv_scores["test_rmse"].std()),
        "cv_mae_mean": float(-cv_scores["test_mae"].mean()),
        "cv_r2_mean": float(cv_scores["test_r2"].mean()),
        "test_rmse": test_metrics["rmse"],
        "test_mae": test_metrics["mae"],
        "test_r2": test_metrics["r2"],
        "test_mape_percent": test_metrics["mape_percent"],
        "test_mape_accuracy_percent": test_metrics["mape_accuracy_percent"],
        "test_accuracy_within_10_percent": test_metrics["accuracy_within_10_percent"],
        "test_accuracy_within_20_percent": test_metrics["accuracy_within_20_percent"],
        "test_accuracy_within_30_percent": test_metrics["accuracy_within_30_percent"],
        "test_accuracy_within_50_percent": test_metrics["accuracy_within_50_percent"],
    }


def feature_signal_diagnostics(df: pd.DataFrame, features: pd.DataFrame) -> dict[str, object]:
    numeric_correlations = (
        df.select_dtypes(include=["number"])
        .corr(numeric_only=True)[TARGET_COLUMN]
        .drop(labels=[TARGET_COLUMN], errors="ignore")
        .abs()
        .sort_values(ascending=False)
    )
    categorical_signal: dict[str, dict[str, float | int]] = {}
    for column in features.select_dtypes(exclude=["number"]).columns:
        grouped = df.groupby(column)[TARGET_COLUMN].agg(["count", "mean"])
        categorical_signal[column] = {
            "unique_values": int(grouped.shape[0]),
            "min_group_mean": float(grouped["mean"].min()),
            "max_group_mean": float(grouped["mean"].max()),
            "mean_range": float(grouped["mean"].max() - grouped["mean"].min()),
        }

    return {
        "target_mean": float(df[TARGET_COLUMN].mean()),
        "target_std": float(df[TARGET_COLUMN].std()),
        "numeric_absolute_correlations": {
            key: float(value) for key, value in numeric_correlations.to_dict().items()
        },
        "categorical_group_mean_signal": categorical_signal,
    }


def train_audit_model(
    df: pd.DataFrame,
    excluded_columns: list[str],
) -> dict[str, float | str | list[str]]:
    audit_features = df.drop(columns=[col for col in excluded_columns if col in df.columns])
    audit_target = df[TARGET_COLUMN].astype(float)
    X_train, X_test, y_train, y_test = train_test_split(
        audit_features,
        audit_target,
        test_size=0.2,
        random_state=RANDOM_STATE,
    )
    audit_model = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor(audit_features)),
            (
                "regressor",
                GradientBoostingRegressor(
                    n_estimators=300,
                    learning_rate=0.04,
                    max_depth=3,
                    random_state=RANDOM_STATE,
                ),
            ),
        ]
    )
    audit_model.fit(X_train, y_train)
    predictions = np.maximum(audit_model.predict(X_test), 0)
    metrics = regression_metrics(y_test.to_numpy(), predictions)
    return {
        "excluded_columns": excluded_columns,
        "used_columns": audit_features.columns.tolist(),
        "audit_model": "GradientBoostingRegressor",
        **{f"test_{key}": value for key, value in metrics.items()},
    }


def leakage_audit(df: pd.DataFrame) -> dict[str, object]:
    return {
        "purpose": (
            "Shows how target-derived columns can create impressive but invalid scores. "
            "Do not use the leaky scenarios for real prediction."
        ),
        "honest_features": train_audit_model(df, LEAKAGE_COLUMNS),
        "market_segment_added": train_audit_model(
            df,
            [
                "Price_Per_Perch",
                "Total_Price",
                "price_per_perch_lkr_million",
                "total_price_lkr_million",
            ],
        ),
        "total_price_added": train_audit_model(
            df,
            [
                "Price_Per_Perch",
                "price_per_perch_lkr_million",
                "total_price_lkr_million",
                "market_segment",
            ],
        ),
        "all_price_derivatives_added": train_audit_model(df, ["Price_Per_Perch"]),
    }


def main() -> None:
    MODEL_DIR.mkdir(exist_ok=True)
    REPORT_DIR.mkdir(exist_ok=True)

    df = pd.read_csv(DATA_PATH)
    if TARGET_COLUMN not in df.columns:
        raise ValueError(f"Target column '{TARGET_COLUMN}' was not found in {DATA_PATH.name}.")

    duplicate_columns = df.columns[df.columns.duplicated()].tolist()
    if duplicate_columns:
        raise ValueError(f"Duplicate columns found: {duplicate_columns}")

    target = df[TARGET_COLUMN].astype(float)
    features = df.drop(columns=[col for col in LEAKAGE_COLUMNS if col in df.columns])

    X_train, X_test, y_train, y_test = train_test_split(
        features,
        target,
        test_size=0.2,
        random_state=RANDOM_STATE,
    )

    numeric_features = features.select_dtypes(include=["number"]).columns.tolist()
    categorical_features = features.select_dtypes(exclude=["number"]).columns.tolist()
    cv = KFold(n_splits=5, shuffle=True, random_state=RANDOM_STATE)
    scoring = {
        "rmse": "neg_root_mean_squared_error",
        "mae": "neg_mean_absolute_error",
        "r2": "r2",
    }

    results: list[dict[str, float | str]] = []
    fitted_models: dict[str, object] = {}

    for baseline_name, strategy in {
        "Baseline Mean": "mean",
        "Baseline Median": "median",
    }.items():
        baseline = DummyRegressor(strategy=strategy)
        baseline.fit(X_train, y_train)
        baseline_predictions = baseline.predict(X_test)
        baseline_cv_scores = cross_validate(
            baseline,
            X_train,
            y_train,
            cv=cv,
            scoring=scoring,
            n_jobs=1,
            error_score="raise",
        )
        baseline_metrics = regression_metrics(y_test.to_numpy(), baseline_predictions)
        results.append(
            result_row(
                baseline_name,
                "baseline",
                baseline_cv_scores,
                baseline_metrics,
            )
        )
        fitted_models[baseline_name] = baseline

    for name, regressor in candidate_models().items():
        model = wrap_model(name, regressor, build_preprocessor(features))
        cv_scores = cross_validate(
            model,
            X_train,
            y_train,
            cv=cv,
            scoring=scoring,
            n_jobs=1,
            error_score="raise",
        )
        model.fit(X_train, y_train)
        predictions = np.maximum(model.predict(X_test), 0)
        test_metrics = regression_metrics(y_test.to_numpy(), predictions)

        results.append(result_row(name, "machine_learning", cv_scores, test_metrics))
        fitted_models[name] = model

    comparison = pd.DataFrame(results).sort_values(
        by=["test_rmse", "cv_rmse_mean"],
        ascending=[True, True],
    )
    best_overall_model_name = str(comparison.iloc[0]["model"])
    best_overall_model = fitted_models[best_overall_model_name]
    ml_comparison = comparison[comparison["model_type"] == "machine_learning"]
    best_ml_model_name = str(ml_comparison.iloc[0]["model"])
    best_ml_model = fitted_models[best_ml_model_name]

    best_model_pickle_path = MODEL_DIR / "best_model.pkl"
    metadata_path = MODEL_DIR / "best_land_price_model_metadata.json"
    comparison_path = REPORT_DIR / "model_comparison.csv"
    evaluation_path = REPORT_DIR / "best_model_evaluation.json"
    leakage_audit_path = REPORT_DIR / "leakage_audit.json"
    signal_diagnostics_path = REPORT_DIR / "feature_signal_diagnostics.json"
    sample_predictions_path = REPORT_DIR / "sample_test_predictions.csv"

    with best_model_pickle_path.open("wb") as f:
        pickle.dump(best_overall_model, f)
    comparison.to_csv(comparison_path, index=False)

    best_predictions = np.maximum(best_overall_model.predict(X_test), 0)
    sample_predictions = X_test.copy()
    sample_predictions["actual_price_per_perch"] = y_test.to_numpy()
    sample_predictions["predicted_price_per_perch"] = best_predictions
    sample_predictions["absolute_error"] = np.abs(
        sample_predictions["actual_price_per_perch"]
        - sample_predictions["predicted_price_per_perch"]
    )
    sample_predictions.head(50).to_csv(sample_predictions_path, index=False)

    best_metrics = comparison.iloc[0].to_dict()
    best_ml_metrics = ml_comparison.iloc[0].to_dict()
    diagnostics = feature_signal_diagnostics(df, features)
    audit = leakage_audit(df)
    target_r2_gate = 0.80
    target_accuracy_gate = 80.0
    honest_gate_passed = (
        float(best_ml_metrics["test_r2"]) >= target_r2_gate
        or float(best_ml_metrics["test_accuracy_within_20_percent"]) >= target_accuracy_gate
    )
    quality_gate = (
        "Production-ready target met."
        if honest_gate_passed
        else (
            "Not production-ready: honest non-leaky features do not support 80% "
            "accuracy or R2 >= 0.80. Higher scores require target-derived leakage "
            "columns such as Total_Price, price_per_perch_lkr_million, or market_segment."
        )
    )
    metadata = {
        "project_name": "AI-Based Land Price Estimation System for Accurate Real Estate Decision Making in Sri Lanka",
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset": str(DATA_PATH.name),
        "target_column": TARGET_COLUMN,
        "prediction_unit": "LKR per perch",
        "best_overall_model": best_overall_model_name,
        "best_ml_model": best_ml_model_name,
        "selection_metric": "lowest test_rmse, then lowest cv_rmse_mean",
        "business_accuracy_definition": (
            "accuracy_within_20_percent is the share of test predictions within +/-20% "
            "of the actual price. mape_accuracy_percent is 100 - MAPE."
        ),
        "quality_gate": quality_gate,
        "quality_gate_passed": honest_gate_passed,
        "row_count": int(len(df)),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "feature_columns": features.columns.tolist(),
        "numeric_features": numeric_features,
        "categorical_features": categorical_features,
        "excluded_columns": [col for col in LEAKAGE_COLUMNS if col in df.columns],
        "model_artifact": str(best_model_pickle_path.relative_to(BASE_DIR)),
        "pickle_model_artifact": str(best_model_pickle_path.relative_to(BASE_DIR)),
        "comparison_report": str(comparison_path.relative_to(BASE_DIR)),
        "evaluation_report": str(evaluation_path.relative_to(BASE_DIR)),
        "dataset_enhancement_report": (
            str(DATASET_ENHANCEMENT_REPORT_PATH.relative_to(BASE_DIR))
            if DATASET_ENHANCEMENT_REPORT_PATH.exists()
            else None
        ),
        "leakage_audit_report": str(leakage_audit_path.relative_to(BASE_DIR)),
        "feature_signal_diagnostics_report": str(
            signal_diagnostics_path.relative_to(BASE_DIR)
        ),
    }

    with metadata_path.open("w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    with evaluation_path.open("w", encoding="utf-8") as f:
        json.dump(
            {
                "best_overall_model": best_overall_model_name,
                "best_ml_model": best_ml_model_name,
                "best_overall_metrics": best_metrics,
                "best_ml_metrics": best_ml_metrics,
                "business_accuracy_definition": metadata["business_accuracy_definition"],
                "quality_gate": quality_gate,
                "quality_gate_passed": honest_gate_passed,
                "all_models_ranked": comparison.to_dict(orient="records"),
            },
            f,
            indent=2,
        )

    with leakage_audit_path.open("w", encoding="utf-8") as f:
        json.dump(audit, f, indent=2)

    with signal_diagnostics_path.open("w", encoding="utf-8") as f:
        json.dump(diagnostics, f, indent=2)

    print("Training complete.")
    print(f"Best overall model: {best_overall_model_name}")
    print(f"Best ML model: {best_ml_model_name}")
    print(comparison.to_string(index=False))
    print(f"Saved best model: {best_model_pickle_path}")
    print(f"Saved metadata: {metadata_path}")
    print(f"Saved comparison report: {comparison_path}")
    print(f"Saved leakage audit: {leakage_audit_path}")
    print(f"Saved feature diagnostics: {signal_diagnostics_path}")


if __name__ == "__main__":
    main()
