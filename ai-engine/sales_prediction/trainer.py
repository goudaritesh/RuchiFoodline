"""
Sales-Value Regression Model Trainer & Predictor (Dataset 1: SAMPLE_SALES_DATASET).

NOTE: This trains a regression model to estimate Item_Outlet_Sales from product
and outlet features in the external sample dataset. It is NOT a genuine future
time-series sales forecast.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from data_processing.cleaner import clean_sales_dataset

FEATURE_COLUMNS = [
    "Item_Identifier",
    "Item_Weight",
    "Item_Fat_Content",
    "Item_Visibility",
    "Item_Type",
    "Item_MRP",
    "Outlet_Identifier",
    "Outlet_Establishment_Year",
    "Outlet_Size",
    "Outlet_Location_Type",
    "Outlet_Type",
]

NUMERIC_FEATURES = [
    "Item_Weight",
    "Item_Visibility",
    "Item_MRP",
    "Outlet_Establishment_Year",
]

CATEGORICAL_FEATURES = [
    "Item_Identifier",
    "Item_Fat_Content",
    "Item_Type",
    "Outlet_Identifier",
    "Outlet_Size",
    "Outlet_Location_Type",
    "Outlet_Type",
]

TARGET_COLUMN = "Item_Outlet_Sales"

MODEL_DISCLAIMER = (
    "Trained on external unverified sample dataset (SAMPLE_SALES_DATASET / "
    "K_class_sales_clean.csv). This is a static sales-value regression model "
    "estimating Item_Outlet_Sales from product & outlet attributes, not a future "
    "time-series demand forecast."
)


def _build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_FEATURES),
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                CATEGORICAL_FEATURES,
            ),
        ]
    )


def _extract_feature_importance(pipeline: Pipeline, model_key: str) -> list[dict[str, Any]]:
    preprocessor: ColumnTransformer = pipeline.named_steps["preprocessor"]
    regressor = pipeline.named_steps["regressor"]
    feature_names = preprocessor.get_feature_names_out()

    if hasattr(regressor, "feature_importances_"):
        importances = regressor.feature_importances_
    elif hasattr(regressor, "coef_"):
        raw_coefs = np.abs(regressor.coef_)
        total = raw_coefs.sum() or 1.0
        importances = raw_coefs / total
    else:
        return []

    # Aggregate one-hot encoded categorical features back to parent feature name
    grouped: dict[str, float] = {}
    for fname, val in zip(feature_names, importances):
        clean_name = fname.split("__", 1)[-1]
        matched_parent = clean_name
        for col in FEATURE_COLUMNS:
            if clean_name == col or clean_name.startswith(f"{col}_"):
                matched_parent = col
                break
        grouped[matched_parent] = grouped.get(matched_parent, 0.0) + float(val)

    ranked = sorted(grouped.items(), key=lambda x: x[1], reverse=True)
    return [
        {"feature": name, "importance": round(score, 4), "model": model_key}
        for name, score in ranked
    ]


def train_and_evaluate_models(
    raw_csv_path: str | Path,
    models_dir: str | Path,
    processed_csv_path: str | Path | None = None,
) -> dict[str, Any]:
    if processed_csv_path and Path(processed_csv_path).exists():
        df = pd.read_csv(processed_csv_path)
    else:
        df, _ = clean_sales_dataset(raw_csv_path, output_csv_path=processed_csv_path)

    X = df[FEATURE_COLUMNS].copy()
    y = df[TARGET_COLUMN].astype(float).values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    candidates: dict[str, Any] = {
        "LinearRegression": LinearRegression(),
        "RandomForestRegressor": RandomForestRegressor(
            n_estimators=120, max_depth=12, min_samples_leaf=5, random_state=42, n_jobs=-1
        ),
        "GradientBoostingRegressor": GradientBoostingRegressor(
            n_estimators=120, learning_rate=0.06, max_depth=4, random_state=42
        ),
    }

    try:
        from xgboost import XGBRegressor

        candidates["XGBRegressor"] = XGBRegressor(
            n_estimators=140,
            learning_rate=0.06,
            max_depth=5,
            subsample=0.85,
            random_state=42,
            n_jobs=-1,
        )
    except ImportError:
        pass

    results: list[dict[str, Any]] = []
    trained_pipelines: dict[str, Pipeline] = {}

    for name, estimator in candidates.items():
        pipe = Pipeline(
            steps=[
                ("preprocessor", _build_preprocessor()),
                ("regressor", estimator),
            ]
        )
        pipe.fit(X_train, y_train)
        preds = pipe.predict(X_test)
        preds_clipped = np.clip(preds, 0.0, None)

        mae = float(mean_absolute_error(y_test, preds_clipped))
        rmse = float(np.sqrt(mean_squared_error(y_test, preds_clipped)))
        r2 = float(r2_score(y_test, preds_clipped))

        trained_pipelines[name] = pipe
        results.append(
            {
                "model_name": name,
                "mae": round(mae, 4),
                "rmse": round(rmse, 4),
                "r2_score": round(r2, 4),
                "feature_importance": _extract_feature_importance(pipe, name),
            }
        )

    results.sort(key=lambda r: r["rmse"])
    best_model_info = results[0]
    best_name = best_model_info["model_name"]
    best_pipeline = trained_pipelines[best_name]

    best_preds = np.clip(best_pipeline.predict(X_test), 0.0, None)
    sample_indices = np.linspace(0, len(X_test) - 1, min(60, len(X_test)), dtype=int)
    actual_vs_predicted = [
        {
            "itemIdentifier": str(X_test.iloc[i]["Item_Identifier"]),
            "outletIdentifier": str(X_test.iloc[i]["Outlet_Identifier"]),
            "itemType": str(X_test.iloc[i]["Item_Type"]),
            "actual": round(float(y_test[i]), 2),
            "predicted": round(float(best_preds[i]), 2),
        }
        for i in sample_indices
    ]

    models_path = Path(models_dir)
    model_artifact_path = models_path / "best_sales_model.joblib"
    report_path = models_path / "sales_model_report.json"

    try:
        models_path.mkdir(parents=True, exist_ok=True)
        joblib.dump(best_pipeline, model_artifact_path)
    except OSError:
        models_path = Path("/tmp/ruchi-models")
        models_path.mkdir(parents=True, exist_ok=True)
        model_artifact_path = models_path / "best_sales_model.joblib"
        report_path = models_path / "sales_model_report.json"
        joblib.dump(best_pipeline, model_artifact_path)

    report = {
        "source_label": "SAMPLE_SALES_DATASET",
        "model_scope": "REGRESSION_SALES_VALUE_ESTIMATE",
        "disclaimer": MODEL_DISCLAIMER,
        "target_variable": TARGET_COLUMN,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "best_model": best_name,
        "artifact_path": str(model_artifact_path),
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "models": results,
        "feature_importance": best_model_info["feature_importance"],
        "actual_vs_predicted": actual_vs_predicted,
    }
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def load_or_train_sales_model(
    raw_csv_path: str | Path,
    models_dir: str | Path,
    processed_csv_path: str | Path | None = None,
) -> tuple[Pipeline, dict[str, Any]]:
    models_path = Path(models_dir)
    artifact = models_path / "best_sales_model.joblib"
    report_file = models_path / "sales_model_report.json"

    if artifact.exists() and report_file.exists():
        pipeline = joblib.load(artifact)
        report = json.loads(report_file.read_text(encoding="utf-8"))
        return pipeline, report

    report = train_and_evaluate_models(raw_csv_path, models_dir, processed_csv_path)
    pipeline = joblib.load(artifact)
    return pipeline, report


def predict_sales_value(
    payload: dict[str, Any],
    raw_csv_path: str | Path,
    models_dir: str | Path,
    processed_csv_path: str | Path | None = None,
) -> dict[str, Any]:
    pipeline, report = load_or_train_sales_model(
        raw_csv_path, models_dir, processed_csv_path
    )

    row = {
        "Item_Identifier": str(payload.get("Item_Identifier", "FDA15")),
        "Item_Weight": float(payload.get("Item_Weight", 12.5)),
        "Item_Fat_Content": str(payload.get("Item_Fat_Content", "Low Fat")),
        "Item_Visibility": float(payload.get("Item_Visibility", 0.05)),
        "Item_Type": str(payload.get("Item_Type", "Dairy")),
        "Item_MRP": float(payload.get("Item_MRP", 145.0)),
        "Outlet_Identifier": str(payload.get("Outlet_Identifier", "OUT049")),
        "Outlet_Establishment_Year": int(payload.get("Outlet_Establishment_Year", 1999)),
        "Outlet_Size": str(payload.get("Outlet_Size", "Medium")),
        "Outlet_Location_Type": str(payload.get("Outlet_Location_Type", "Tier 2")),
        "Outlet_Type": str(payload.get("Outlet_Type", "Supermarket Type1")),
    }
    df_in = pd.DataFrame([row])[FEATURE_COLUMNS]
    predicted_sales = max(0.0, float(pipeline.predict(df_in)[0]))

    return {
        "predicted_item_outlet_sales": round(predicted_sales, 2),
        "model_used": report["best_model"],
        "model_metrics": next(
            (m for m in report["models"] if m["model_name"] == report["best_model"]),
            None,
        ),
        "source_label": "SAMPLE_SALES_DATASET",
        "prediction_type": "REGRESSION_SALES_VALUE_ESTIMATE",
        "disclaimer": MODEL_DISCLAIMER,
        "input_features": row,
    }
