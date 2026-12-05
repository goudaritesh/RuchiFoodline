"""
Data cleaning, normalization, and validation pipelines for the two external
sample datasets.

IMPORTANT PROVENANCE & ISOLATION RULE:
- Dataset 1 (K_class_sales_clean.csv -> SAMPLE_SALES_DATASET) and
  Dataset 2 (Grocery_Inventory_and_Sales_Dataset.csv -> SAMPLE_INVENTORY_DATASET)
  have incompatible schemas and no verified shared product key.
- They are NEVER automatically joined.
- Raw files in datasets/raw/ are preserved untouched.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

import pandas as pd


FAT_CONTENT_MAP = {
    "lf": "Low Fat",
    "low fat": "Low Fat",
    "lowfat": "Low Fat",
    "reg": "Regular",
    "regular": "Regular",
}

LOCATION_MAP = {
    "tier1": "Tier 1",
    "tier 1": "Tier 1",
    "tier 2": "Tier 2",
    "tier2": "Tier 2",
    "tier 3": "Tier 3",
    "tier3": "Tier 3",
}


@dataclass
class CleaningSummary:
    source_label: str
    file_name: str
    total_rows: int
    valid_rows: int
    rejected_rows: int
    duplicate_count: int
    data_quality_status: str
    transformations: list[str]
    validation_errors: list[dict[str, Any]]
    processed_at: str


def _parse_currency_decimal(value: Any) -> Decimal | None:
    if pd.isna(value):
        return None
    cleaned = re.sub(r"[^0-9.\-]", "", str(value).strip())
    if not cleaned:
        return None
    try:
        dec = Decimal(cleaned)
        return dec.quantize(Decimal("0.01"))
    except InvalidOperation:
        return None


def clean_sales_dataset(
    raw_csv_path: str | Path,
    output_csv_path: str | Path | None = None,
    summary_json_path: str | Path | None = None,
) -> tuple[pd.DataFrame, CleaningSummary]:
    raw_path = Path(raw_csv_path)
    df = pd.read_csv(raw_path)
    expected_cols = {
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
        "Item_Outlet_Sales",
        "Profit",
    }
    missing = sorted(expected_cols - set(df.columns))
    if missing:
        raise ValueError(f"Sales CSV missing required columns: {missing}")

    total_rows = len(df)
    transformations: list[str] = []
    errors: list[dict[str, Any]] = []

    df = df.copy()
    df["Item_Fat_Content_Raw"] = df["Item_Fat_Content"].astype(str).str.strip()
    df["Item_Fat_Content"] = (
        df["Item_Fat_Content_Raw"]
        .str.lower()
        .map(FAT_CONTENT_MAP)
        .fillna(df["Item_Fat_Content_Raw"])
    )
    fat_changes = int((df["Item_Fat_Content_Raw"] != df["Item_Fat_Content"]).sum())
    transformations.append(
        f"Normalized Item_Fat_Content variants (LF/low fat -> Low Fat, reg -> Regular) across {fat_changes} rows."
    )

    loc_raw = df["Outlet_Location_Type"].astype(str).str.strip()
    df["Outlet_Location_Type"] = loc_raw.str.lower().map(LOCATION_MAP).fillna(loc_raw)
    loc_changes = int((loc_raw != df["Outlet_Location_Type"]).sum())
    transformations.append(
        f"Normalized Outlet_Location_Type spacing (e.g. Tier1 -> Tier 1) across {loc_changes} rows."
    )

    numeric_cols = [
        "Item_Weight",
        "Item_Visibility",
        "Item_MRP",
        "Outlet_Establishment_Year",
        "Item_Outlet_Sales",
        "Profit",
    ]
    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    zero_weight_mask = df["Item_Weight"] == 0
    zero_weight_count = int(zero_weight_mask.sum())
    if zero_weight_count > 0:
        item_medians = (
            df[df["Item_Weight"] > 0]
            .groupby("Item_Identifier")["Item_Weight"]
            .median()
        )
        global_median = float(df.loc[df["Item_Weight"] > 0, "Item_Weight"].median())
        df.loc[zero_weight_mask, "Item_Weight"] = (
            df.loc[zero_weight_mask, "Item_Identifier"]
            .map(item_medians)
            .fillna(global_median)
        )
        transformations.append(
            f"Imputed {zero_weight_count} zero Item_Weight values using per-item median (fallback global median {global_median:.2f})."
        )

    invalid_mask = (
        df["Item_Identifier"].isna()
        | df["Outlet_Identifier"].isna()
        | df["Item_Weight"].isna()
        | (df["Item_Weight"] < 0)
        | df["Item_Visibility"].isna()
        | (df["Item_Visibility"] < 0)
        | df["Item_MRP"].isna()
        | (df["Item_MRP"] <= 0)
        | df["Item_Outlet_Sales"].isna()
        | (df["Item_Outlet_Sales"] < 0)
        | df["Profit"].isna()
        | df["Outlet_Establishment_Year"].isna()
    )

    for idx in df[invalid_mask].index.tolist()[:50]:
        errors.append({"row": int(idx) + 2, "reason": "Invalid or missing numeric/key fields"})

    valid_df = df[~invalid_mask].copy()
    valid_df["Outlet_Establishment_Year"] = valid_df["Outlet_Establishment_Year"].astype(int)

    dup_count = int(
        valid_df.duplicated(subset=["Item_Identifier", "Outlet_Identifier", "Item_MRP"]).sum()
    )
    if dup_count > 0:
        transformations.append(
            f"Detected {dup_count} duplicate (Item_Identifier, Outlet_Identifier, Item_MRP) combinations; preserved for audit visibility."
        )
    else:
        transformations.append("Checked duplicate records: 0 exact key duplicates found.")

    zero_vis = int((valid_df["Item_Visibility"] == 0).sum())
    transformations.append(
        f"Preserved {zero_vis} records with Item_Visibility == 0.0 as raw sample artifacts (documented for ML feature awareness)."
    )

    rejected_rows = int(invalid_mask.sum())
    quality_status = "CLEAN" if rejected_rows == 0 and fat_changes == 0 else "CLEANED_WITH_WARNINGS"

    summary = CleaningSummary(
        source_label="SAMPLE_SALES_DATASET",
        file_name=raw_path.name,
        total_rows=total_rows,
        valid_rows=len(valid_df),
        rejected_rows=rejected_rows,
        duplicate_count=dup_count,
        data_quality_status=quality_status,
        transformations=transformations,
        validation_errors=errors,
        processed_at=datetime.now(timezone.utc).isoformat(),
    )

    if output_csv_path:
        try:
            out_path = Path(output_csv_path)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            valid_df.to_csv(out_path, index=False)
        except OSError:
            pass

    if summary_json_path:
        try:
            s_path = Path(summary_json_path)
            s_path.parent.mkdir(parents=True, exist_ok=True)
            s_path.write_text(json.dumps(asdict(summary), indent=2), encoding="utf-8")
        except OSError:
            pass

    return valid_df, summary


def clean_inventory_dataset(
    raw_csv_path: str | Path,
    output_csv_path: str | Path | None = None,
    summary_json_path: str | Path | None = None,
) -> tuple[pd.DataFrame, CleaningSummary]:
    raw_path = Path(raw_csv_path)
    df = pd.read_csv(raw_path)

    cat_col = "Catagory" if "Catagory" in df.columns else "Category"
    expected_cols = {
        "Product_ID",
        "Product_Name",
        cat_col,
        "Supplier_ID",
        "Supplier_Name",
        "Stock_Quantity",
        "Reorder_Level",
        "Reorder_Quantity",
        "Unit_Price",
        "Date_Received",
        "Last_Order_Date",
        "Expiration_Date",
        "Warehouse_Location",
        "Sales_Volume",
        "Inventory_Turnover_Rate",
        "Status",
    }
    missing = sorted(expected_cols - set(df.columns))
    if missing:
        raise ValueError(f"Inventory CSV missing required columns: {missing}")

    total_rows = len(df)
    transformations: list[str] = []
    errors: list[dict[str, Any]] = []

    df = df.copy()
    if "Catagory" in df.columns:
        df["Category_Raw"] = df["Catagory"]
        df["Category"] = df["Catagory"]
        df = df.drop(columns=["Catagory"])
        transformations.append("Renamed misspelled column 'Catagory' to 'Category'.")
    else:
        df["Category_Raw"] = df["Category"]

    missing_cats = int(df["Category"].isna().sum())
    df["Category"] = df["Category"].fillna("Uncategorized").astype(str).str.strip()
    df.loc[df["Category"] == "", "Category"] = "Uncategorized"
    transformations.append(f"Filled {missing_cats} missing Category values with 'Uncategorized'.")

    df["Unit_Price_Parsed"] = df["Unit_Price"].apply(_parse_currency_decimal)
    transformations.append("Parsed Unit_Price currency strings (e.g. '$4.50 ') into Decimal(12,2) values.")

    for date_col in ["Date_Received", "Last_Order_Date", "Expiration_Date"]:
        df[date_col] = pd.to_datetime(df[date_col], errors="coerce").dt.date

    transformations.append("Parsed Date_Received, Last_Order_Date, and Expiration_Date to ISO YYYY-MM-DD dates.")

    int_cols = [
        "Stock_Quantity",
        "Reorder_Level",
        "Reorder_Quantity",
        "Sales_Volume",
        "Inventory_Turnover_Rate",
    ]
    for col in int_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    invalid_mask = (
        df["Product_ID"].isna()
        | df["Product_Name"].isna()
        | df["Unit_Price_Parsed"].isna()
        | df["Date_Received"].isna()
        | df["Last_Order_Date"].isna()
        | df["Expiration_Date"].isna()
        | df["Stock_Quantity"].isna()
        | (df["Stock_Quantity"] < 0)
        | df["Reorder_Level"].isna()
        | (df["Reorder_Level"] < 0)
        | df["Reorder_Quantity"].isna()
        | (df["Reorder_Quantity"] < 0)
        | df["Sales_Volume"].isna()
        | (df["Sales_Volume"] < 0)
    )

    for idx in df[invalid_mask].index.tolist()[:50]:
        errors.append({"row": int(idx) + 2, "reason": "Invalid date, price, or numeric inventory field"})

    valid_df = df[~invalid_mask].copy()
    valid_df["Unit_Price"] = valid_df["Unit_Price_Parsed"].astype(str)
    valid_df = valid_df.drop(columns=["Unit_Price_Parsed"])
    for col in int_cols:
        valid_df[col] = valid_df[col].astype(int)

    dup_count = int(valid_df.duplicated(subset=["Product_ID"]).sum())
    transformations.append(f"Checked duplicate Product_ID records: {dup_count} duplicates detected.")

    today = datetime.now(timezone.utc).date()
    expired_count = int((valid_df["Expiration_Date"] < today).sum())
    transformations.append(
        f"Evaluated Expiration_Date against system date ({today.isoformat()}): {expired_count} records already past expiration."
    )

    rejected_rows = int(invalid_mask.sum())
    summary = CleaningSummary(
        source_label="SAMPLE_INVENTORY_DATASET",
        file_name=raw_path.name,
        total_rows=total_rows,
        valid_rows=len(valid_df),
        rejected_rows=rejected_rows,
        duplicate_count=dup_count,
        data_quality_status="CLEANED_WITH_WARNINGS" if (missing_cats > 0 or rejected_rows > 0 or expired_count > 0) else "CLEAN",
        transformations=transformations,
        validation_errors=errors,
        processed_at=datetime.now(timezone.utc).isoformat(),
    )

    if output_csv_path:
        try:
            out_path = Path(output_csv_path)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            valid_df.to_csv(out_path, index=False)
        except OSError:
            pass

    if summary_json_path:
        try:
            s_path = Path(summary_json_path)
            s_path.parent.mkdir(parents=True, exist_ok=True)
            s_path.write_text(json.dumps(asdict(summary), indent=2), encoding="utf-8")
        except OSError:
            pass

    return valid_df, summary
