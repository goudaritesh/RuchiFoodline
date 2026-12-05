"""FastAPI entrypoint for Ruchi Foodline AI & BI Engine."""

from __future__ import annotations

import os
import shutil
import sys
import tempfile
from datetime import date
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.config import settings
from app.reports import export_report_csv, export_report_pdf, generate_report_payload
from business_assistant.assistant import answer_business_question
from data_processing.cleaner import clean_inventory_dataset, clean_sales_dataset
from inventory_intelligence.analyzer import analyze_inventory_intelligence
from recommendation_engine.recommender import recommend_products
from sales_prediction.trainer import (
    load_or_train_sales_model,
    predict_sales_value,
    train_and_evaluate_models,
)

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "AI/ML & Analytics Engine for Ruchi Foodline Portfolio Ecosystem. "
        "Keeps SAMPLE_SALES_DATASET, SAMPLE_INVENTORY_DATASET, and REAL_AUTHORIZED_DATA strictly isolated."
    ),
)

ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:3002",
    "http://localhost:4000",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:4000",
]
MAX_CSV_UPLOAD_BYTES = 10 * 1024 * 1024

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"^https://ruchi-[a-z0-9-]+\.vercel\.app$",
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "x-internal-api-key"],
)


class SalesPredictionInput(BaseModel):
    Item_Identifier: str = Field(default="FDA15")
    Item_Weight: float = Field(default=12.5, gt=0)
    Item_Fat_Content: str = Field(default="Low Fat")
    Item_Visibility: float = Field(default=0.05, ge=0)
    Item_Type: str = Field(default="Dairy")
    Item_MRP: float = Field(default=145.0, gt=0)
    Outlet_Identifier: str = Field(default="OUT049")
    Outlet_Establishment_Year: int = Field(default=1999, ge=1950, le=2030)
    Outlet_Size: str = Field(default="Medium")
    Outlet_Location_Type: str = Field(default="Tier 2")
    Outlet_Type: str = Field(default="Supermarket Type1")


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    context_mode: str = Field(default="ADMIN_BI")
    live_catalog: list[dict[str, Any]] | None = None
    live_inventory: list[dict[str, Any]] | None = None


class RecommendationRequest(BaseModel):
    products: list[dict[str, Any]]
    target_product_id: str | None = None
    viewed_product_ids: list[str] | None = None
    purchased_product_ids: list[str] | None = None
    order_co_occurrences: list[list[str]] | None = None
    limit: int = Field(default=6, ge=1, le=20)


def _paths() -> dict[str, Path]:
    d = Path(settings.datasets_dir)
    proc_base = Path("/tmp/ruchi-processed") if (d / "processed").exists() is False and os.getenv("VERCEL") else (d / "processed")
    if os.getenv("VERCEL"):
        # Read bundled processed CSVs if present, write updates to /tmp cleanly
        sales_proc = (d / "processed" / "sales_cleaned.csv") if (d / "processed" / "sales_cleaned.csv").exists() else Path("/tmp/ruchi-processed/sales_cleaned.csv")
        inv_proc = (d / "processed" / "inventory_cleaned.csv") if (d / "processed" / "inventory_cleaned.csv").exists() else Path("/tmp/ruchi-processed/inventory_cleaned.csv")
        return {
            "sales_raw": d / "raw" / "K_class_sales_clean.csv",
            "sales_proc": sales_proc,
            "sales_summary": Path("/tmp/ruchi-processed/sales_transformations.json"),
            "inv_raw": d / "raw" / "Grocery_Inventory_and_Sales_Dataset.csv",
            "inv_proc": inv_proc,
            "inv_summary": Path("/tmp/ruchi-processed/inventory_transformations.json"),
        }
    return {
        "sales_raw": d / "raw" / "K_class_sales_clean.csv",
        "sales_proc": proc_base / "sales_cleaned.csv",
        "sales_summary": proc_base / "sales_transformations.json",
        "inv_raw": d / "raw" / "Grocery_Inventory_and_Sales_Dataset.csv",
        "inv_proc": proc_base / "inventory_cleaned.csv",
        "inv_summary": proc_base / "inventory_transformations.json",
    }


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "ruchi-ai-engine", "llm_provider": settings.llm_provider}


@app.post("/datasets/process-default")
def process_default_datasets() -> dict[str, Any]:
    p = _paths()
    _, sales_sum = clean_sales_dataset(p["sales_raw"], p["sales_proc"], p["sales_summary"])
    _, inv_sum = clean_inventory_dataset(p["inv_raw"], p["inv_proc"], p["inv_summary"])
    return {
        "sales_dataset": sales_sum.__dict__,
        "inventory_dataset": inv_sum.__dict__,
        "isolation_notice": "Datasets processed independently with zero automatic joins.",
    }


@app.post("/datasets/validate-upload")
async def validate_uploaded_csv(
    dataset_type: str = Form(...),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are accepted.")

    total_read = 0
    with tempfile.NamedTemporaryFile(delete=False, suffix=".csv") as tmp:
        while chunk := await file.read(1024 * 1024):
            total_read += len(chunk)
            if total_read > MAX_CSV_UPLOAD_BYTES:
                tmp_path = Path(tmp.name)
                tmp.close()
                tmp_path.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="CSV file exceeds maximum 10 MB upload limit.")
            tmp.write(chunk)
        tmp_path = Path(tmp.name)

    try:
        if dataset_type == "SAMPLE_SALES_DATASET":
            df, summary = clean_sales_dataset(tmp_path)
        elif dataset_type == "SAMPLE_INVENTORY_DATASET":
            df, summary = clean_inventory_dataset(tmp_path)
        else:
            raise HTTPException(status_code=400, detail="Unsupported dataset_type.")
        return {
            "summary": summary.__dict__,
            "preview_records": df.head(10).to_dict(orient="records"),
        }
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    finally:
        tmp_path.unlink(missing_ok=True)


@app.get("/analytics/sales")
def get_sales_analytics(
    item_type: str | None = Query(default=None),
    outlet_id: str | None = Query(default=None),
    location_type: str | None = Query(default=None),
) -> dict[str, Any]:
    p = _paths()
    if not p["sales_proc"].exists():
        df, _ = clean_sales_dataset(p["sales_raw"], p["sales_proc"], p["sales_summary"])
    else:
        df = pd.read_csv(p["sales_proc"])

    if item_type:
        df = df[df["Item_Type"] == item_type]
    if outlet_id:
        df = df[df["Outlet_Identifier"] == outlet_id]
    if location_type:
        df = df[df["Outlet_Location_Type"] == location_type]

    by_category = (
        df.groupby("Item_Type", as_index=False)
        .agg(total_sales=("Item_Outlet_Sales", "sum"), avg_mrp=("Item_MRP", "mean"), avg_profit=("Profit", "mean"), count=("Item_Identifier", "count"))
        .sort_values("total_sales", ascending=False)
    )
    by_outlet = (
        df.groupby(["Outlet_Identifier", "Outlet_Type", "Outlet_Location_Type", "Outlet_Size"], as_index=False)
        .agg(total_sales=("Item_Outlet_Sales", "sum"), avg_sales=("Item_Outlet_Sales", "mean"), count=("Item_Identifier", "count"))
        .sort_values("total_sales", ascending=False)
    )
    by_product = (
        df.groupby(["Item_Identifier", "Item_Type"], as_index=False)
        .agg(total_sales=("Item_Outlet_Sales", "sum"), avg_mrp=("Item_MRP", "mean"), avg_profit=("Profit", "mean"))
        .sort_values("total_sales", ascending=False)
    )

    return {
        "source_label": "SAMPLE_SALES_DATASET",
        "provenance_notice": "External unverified sample dataset (K_class_sales_clean.csv). Not Ruchi Foodline actual revenue.",
        "summary": {
            "total_records": int(len(df)),
            "total_sample_sales": round(float(df["Item_Outlet_Sales"].sum()), 2),
            "avg_item_sales": round(float(df["Item_Outlet_Sales"].mean()), 2) if len(df) else 0.0,
            "avg_profit_margin_pct": round(float(df["Profit"].mean()), 2) if len(df) else 0.0,
            "unique_items": int(df["Item_Identifier"].nunique()),
            "unique_outlets": int(df["Outlet_Identifier"].nunique()),
        },
        "by_category": by_category.round(2).to_dict(orient="records"),
        "by_outlet": by_outlet.round(2).to_dict(orient="records"),
        "top_products": by_product.head(15).round(2).to_dict(orient="records"),
        "underperforming_products": by_product.tail(15).sort_values("total_sales").round(2).to_dict(orient="records"),
    }


@app.post("/sales-prediction/train")
def train_sales_models() -> dict[str, Any]:
    p = _paths()
    return train_and_evaluate_models(p["sales_raw"], settings.models_dir, p["sales_proc"])


@app.get("/sales-prediction/performance")
def get_model_performance() -> dict[str, Any]:
    p = _paths()
    _, report = load_or_train_sales_model(p["sales_raw"], settings.models_dir, p["sales_proc"])
    return report


@app.post("/sales-prediction/predict")
def predict_sales(payload: SalesPredictionInput) -> dict[str, Any]:
    p = _paths()
    return predict_sales_value(payload.model_dump(), p["sales_raw"], settings.models_dir, p["sales_proc"])


@app.get("/inventory-intelligence/analyze")
def get_inventory_intelligence(
    reference_date: date | None = Query(default=None),
    category: str | None = Query(default=None),
    status: str | None = Query(default=None),
) -> dict[str, Any]:
    p = _paths()
    return analyze_inventory_intelligence(
        p["inv_raw"], p["inv_proc"], reference_date=reference_date, category=category, status_filter=status
    )


@app.post("/recommendations")
def get_recommendations(req: RecommendationRequest) -> dict[str, Any]:
    return recommend_products(
        products=req.products,
        target_product_id=req.target_product_id,
        viewed_product_ids=req.viewed_product_ids,
        purchased_product_ids=req.purchased_product_ids,
        order_co_occurrences=req.order_co_occurrences,
        limit=req.limit,
    )


@app.post("/assistant/chat")
async def chat_with_assistant(req: ChatRequest) -> dict[str, Any]:
    return await answer_business_question(
        question=req.question,
        context_mode=req.context_mode,
        live_catalog=req.live_catalog,
        live_inventory=req.live_inventory,
    )


@app.get("/reports/{report_type}")
def generate_ai_report(
    report_type: str,
    format: str = Query(default="json", pattern="^(json|csv|pdf)$"),
) -> Any:
    allowed = {
        "sales_summary",
        "inventory_report",
        "expiry_report",
        "supplier_report",
        "product_performance",
        "reorder_report",
    }
    if report_type not in allowed:
        raise HTTPException(status_code=400, detail=f"report_type must be one of {sorted(allowed)}")

    if format == "csv":
        content, filename = export_report_csv(report_type, settings.datasets_dir)
        return Response(
            content=content,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    if format == "pdf":
        content, filename = export_report_pdf(report_type, settings.datasets_dir)
        return Response(
            content=content,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    return generate_report_payload(report_type, settings.datasets_dir)
