"""
Inventory Intelligence & Expiry Risk Engine (Dataset 2: SAMPLE_INVENTORY_DATASET).

Provides transparent rule-based reorder recommendations, expiry bucket
analysis (expired, <=7d, <=15d, <=30d) using system current date (with optional
historical reference date), overstock detection, stock valuation, and supplier
summaries. Rule-based calculations are explicitly labeled separately from ML.
"""

from __future__ import annotations

from datetime import date, datetime
from pathlib import Path
from typing import Any

import pandas as pd

from data_processing.cleaner import clean_inventory_dataset


def _load_inventory_df(
    raw_csv_path: str | Path, processed_csv_path: str | Path | None = None
) -> pd.DataFrame:
    if processed_csv_path and Path(processed_csv_path).exists():
        df = pd.read_csv(processed_csv_path)
    else:
        df, _ = clean_inventory_dataset(raw_csv_path, output_csv_path=processed_csv_path)

    for col in ["Date_Received", "Last_Order_Date", "Expiration_Date"]:
        df[col] = pd.to_datetime(df[col]).dt.date
    df["Unit_Price"] = pd.to_numeric(df["Unit_Price"], errors="coerce").fillna(0.0)
    return df


def analyze_inventory_intelligence(
    raw_csv_path: str | Path,
    processed_csv_path: str | Path | None = None,
    reference_date: date | None = None,
    category: str | None = None,
    status_filter: str | None = None,
) -> dict[str, Any]:
    df = _load_inventory_df(raw_csv_path, processed_csv_path)
    ref_date = reference_date or date.today()
    analysis_mode = (
        "HISTORICAL_REFERENCE_DATE"
        if reference_date and reference_date != date.today()
        else "SYSTEM_CURRENT_DATE"
    )

    if category:
        df = df[df["Category"].str.lower() == category.strip().lower()]
    if status_filter:
        df = df[df["Status"].str.lower() == status_filter.strip().lower()]

    df = df.copy()
    df["Stock_Value"] = (df["Stock_Quantity"] * df["Unit_Price"]).round(2)
    df["Days_Until_Expiry"] = df["Expiration_Date"].apply(lambda d: (d - ref_date).days)

    def _expiry_bucket(days: int) -> str:
        if days < 0:
            return "EXPIRED"
        if days <= 7:
            return "EXPIRING_7_DAYS"
        if days <= 15:
            return "EXPIRING_15_DAYS"
        if days <= 30:
            return "EXPIRING_30_DAYS"
        return "HEALTHY"

    df["Expiry_Bucket"] = df["Days_Until_Expiry"].apply(_expiry_bucket)

    low_stock_df = df[
        (df["Stock_Quantity"] > 0) & (df["Stock_Quantity"] <= df["Reorder_Level"])
    ]
    out_of_stock_df = df[df["Stock_Quantity"] == 0]
    overstock_df = df[
        (df["Stock_Quantity"] > (df["Reorder_Level"] * 2.5))
        & (df["Inventory_Turnover_Rate"] < 25)
    ]
    slow_moving_df = df[df["Inventory_Turnover_Rate"] < 15]
    high_turnover_df = df[df["Inventory_Turnover_Rate"] >= 75]

    expired_df = df[df["Expiry_Bucket"] == "EXPIRED"]
    exp_7_df = df[df["Expiry_Bucket"] == "EXPIRING_7_DAYS"]
    exp_15_df = df[df["Expiry_Bucket"] == "EXPIRING_15_DAYS"]
    exp_30_df = df[df["Expiry_Bucket"] == "EXPIRING_30_DAYS"]

    # Transparent Rule-Based Reorder Recommendations
    reorder_recommendations: list[dict[str, Any]] = []
    for _, row in df.iterrows():
        qty = int(row["Stock_Quantity"])
        reorder_lvl = int(row["Reorder_Level"])
        reorder_qty = int(row["Reorder_Quantity"])
        sales_vol = int(row["Sales_Volume"])
        status = str(row["Status"])

        if qty <= reorder_lvl and status != "Discontinued":
            deficit = max(0, reorder_lvl - qty)
            demand_buffer = max(1, round(sales_vol * 0.25))
            recommended_qty = max(reorder_qty, deficit + demand_buffer)
            urgency = "CRITICAL" if qty == 0 or qty <= reorder_lvl * 0.4 else "HIGH"
            reorder_recommendations.append(
                {
                    "product_id": str(row["Product_ID"]),
                    "product_name": str(row["Product_Name"]),
                    "category": str(row["Category"]),
                    "supplier_name": str(row["Supplier_Name"]),
                    "warehouse_location": str(row["Warehouse_Location"]),
                    "stock_quantity": qty,
                    "reorder_level": reorder_lvl,
                    "configured_reorder_quantity": reorder_qty,
                    "sales_volume": sales_vol,
                    "recommended_reorder_quantity": int(recommended_qty),
                    "estimated_cost": round(float(recommended_qty * row["Unit_Price"]), 2),
                    "urgency": urgency,
                    "recommendation_method": "RULE_BASED_FORMULA",
                    "formula": "max(Reorder_Quantity, (Reorder_Level - Stock_Quantity) + round(0.25 * Sales_Volume))",
                    "rationale": f"Stock ({qty}) <= Reorder Level ({reorder_lvl}) with sales volume {sales_vol}; item status is {status}.",
                }
            )

    reorder_recommendations.sort(
        key=lambda r: (0 if r["urgency"] == "CRITICAL" else 1, r["stock_quantity"])
    )

    # Prioritized Expiry Alert List
    priority_order = {
        "EXPIRED": 0,
        "EXPIRING_7_DAYS": 1,
        "EXPIRING_15_DAYS": 2,
        "EXPIRING_30_DAYS": 3,
    }
    expiry_alerts_df = df[df["Expiry_Bucket"] != "HEALTHY"].copy()
    expiry_alerts_df["sort_rank"] = expiry_alerts_df["Expiry_Bucket"].map(priority_order)
    expiry_alerts_df = expiry_alerts_df.sort_values(
        ["sort_rank", "Days_Until_Expiry", "Stock_Value"], ascending=[True, True, False]
    )

    prioritized_expiry_alerts = [
        {
            "product_id": str(r["Product_ID"]),
            "product_name": str(r["Product_Name"]),
            "category": str(r["Category"]),
            "warehouse_location": str(r["Warehouse_Location"]),
            "stock_quantity": int(r["Stock_Quantity"]),
            "stock_value": float(r["Stock_Value"]),
            "expiration_date": r["Expiration_Date"].isoformat(),
            "days_until_expiry": int(r["Days_Until_Expiry"]),
            "bucket": str(r["Expiry_Bucket"]),
            "status": str(r["Status"]),
        }
        for _, r in expiry_alerts_df.head(100).iterrows()
    ]

    # Category summary
    category_summary = [
        {
            "category": str(cat),
            "sku_count": int(len(grp)),
            "total_stock_units": int(grp["Stock_Quantity"].sum()),
            "total_stock_value": round(float(grp["Stock_Value"].sum()), 2),
            "avg_turnover_rate": round(float(grp["Inventory_Turnover_Rate"].mean()), 2),
            "low_stock_count": int((grp["Stock_Quantity"] <= grp["Reorder_Level"]).sum()),
        }
        for cat, grp in df.groupby("Category")
    ]
    category_summary.sort(key=lambda c: c["total_stock_value"], reverse=True)

    # Supplier summary
    supplier_summary = [
        {
            "supplier_id": str(sup_id),
            "supplier_name": str(grp["Supplier_Name"].iloc[0]),
            "product_count": int(len(grp)),
            "total_stock_units": int(grp["Stock_Quantity"].sum()),
            "total_stock_value": round(float(grp["Stock_Value"].sum()), 2),
            "avg_turnover_rate": round(float(grp["Inventory_Turnover_Rate"].mean()), 2),
            "low_stock_items": int((grp["Stock_Quantity"] <= grp["Reorder_Level"]).sum()),
            "backordered_items": int((grp["Status"] == "Backordered").sum()),
        }
        for sup_id, grp in df.groupby("Supplier_ID")
    ]
    supplier_summary.sort(key=lambda s: s["product_count"], reverse=True)

    status_breakdown = [
        {"status": str(st), "count": int(cnt)}
        for st, cnt in df["Status"].value_counts().items()
    ]

    return {
        "source_label": "SAMPLE_INVENTORY_DATASET",
        "analysis_method": "RULE_BASED_AND_DESCRIPTIVE_ANALYTICS",
        "reference_date": ref_date.isoformat(),
        "analysis_mode": analysis_mode,
        "summary": {
            "total_records": int(len(df)),
            "total_stock_units": int(df["Stock_Quantity"].sum()),
            "total_stock_valuation": round(float(df["Stock_Value"].sum()), 2),
            "avg_turnover_rate": round(float(df["Inventory_Turnover_Rate"].mean()), 2) if len(df) else 0.0,
            "low_stock_count": int(len(low_stock_df)),
            "out_of_stock_count": int(len(out_of_stock_df)),
            "overstock_count": int(len(overstock_df)),
            "slow_moving_count": int(len(slow_moving_df)),
            "high_turnover_count": int(len(high_turnover_df)),
            "expired_count": int(len(expired_df)),
            "expiring_7d_count": int(len(exp_7_df)),
            "expiring_15d_count": int(len(exp_15_df)),
            "expiring_30d_count": int(len(exp_30_df)),
            "reorder_recommendation_count": len(reorder_recommendations),
        },
        "status_breakdown": status_breakdown,
        "category_summary": category_summary,
        "supplier_summary": supplier_summary[:25],
        "reorder_recommendations": reorder_recommendations[:60],
        "prioritized_expiry_alerts": prioritized_expiry_alerts,
        "overstock_items": [
            {
                "product_id": str(r["Product_ID"]),
                "product_name": str(r["Product_Name"]),
                "category": str(r["Category"]),
                "stock_quantity": int(r["Stock_Quantity"]),
                "reorder_level": int(r["Reorder_Level"]),
                "turnover_rate": int(r["Inventory_Turnover_Rate"]),
                "stock_value": float(r["Stock_Value"]),
            }
            for _, r in overstock_df.sort_values("Stock_Value", ascending=False).head(30).iterrows()
        ],
    }
