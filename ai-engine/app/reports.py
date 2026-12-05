"""CSV and PDF Report Generator for AI & BI Reports."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from inventory_intelligence.analyzer import analyze_inventory_intelligence
from business_assistant.assistant import SalesContextReader


def _build_pdf_bytes(title: str, subtitle: str, headers: list[str], rows: list[list[str]]) -> bytes:
    """Generates a valid PDF document using fpdf2 when available or pure-Python PDF fallback."""
    try:
        from fpdf import FPDF

        pdf = FPDF(orientation="L", unit="mm", format="A4")
        pdf.set_auto_page_break(auto=True, margin=12)
        pdf.add_page()
        pdf.set_font("Helvetica", "B", 15)
        pdf.cell(0, 10, title, ln=True)
        pdf.set_font("Helvetica", "", 9)
        pdf.cell(0, 6, subtitle, ln=True)
        pdf.ln(3)

        col_w = max(25, int(270 / max(1, len(headers))))
        pdf.set_font("Helvetica", "B", 8)
        for h in headers:
            pdf.cell(col_w, 7, str(h)[:24], border=1)
        pdf.ln()

        pdf.set_font("Helvetica", "", 8)
        for row in rows[:80]:
            for cell in row:
                pdf.cell(col_w, 6, str(cell)[:24], border=1)
            pdf.ln()
        return bytes(pdf.output())
    except ImportError:
        # Pure-Python minimal single-page PDF fallback
        lines = [title, subtitle, " | ".join(headers)] + [
            " | ".join(str(c) for c in r) for r in rows[:40]
        ]
        safe_lines = [
            ln.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")[:110]
            for ln in lines
        ]
        text_ops = ["BT", "/F1 9 Tf", "40 760 Td", "14 TL"]
        for ln in safe_lines:
            text_ops.append(f"({ln}) Tj T*")
        text_ops.append("ET")
        stream = "\n".join(text_ops).encode("latin-1", errors="replace")

        objs = [
            b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
            b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
            f"4 0 obj << /Length {len(stream)} >> stream\n".encode("ascii") + stream + b"\nendstream endobj\n",
            b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        ]
        buf = io.BytesIO()
        buf.write(b"%PDF-1.4\n")
        offsets = []
        for obj in objs:
            offsets.append(buf.tell())
            buf.write(obj)
        xref_pos = buf.tell()
        buf.write(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
        for off in offsets:
            buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
        buf.write(
            f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
                "ascii"
            )
        )
        return buf.getvalue()


def generate_report_payload(
    report_type: str,
    datasets_dir: str | Path,
) -> dict[str, Any]:
    d_dir = Path(datasets_dir)
    sales_reader = SalesContextReader(
        raw_csv_path=d_dir / "raw" / "K_class_sales_clean.csv",
        processed_csv_path=d_dir / "processed" / "sales_cleaned.csv",
    )
    inv_raw = d_dir / "raw" / "Grocery_Inventory_and_Sales_Dataset.csv"
    inv_proc = d_dir / "processed" / "inventory_cleaned.csv"

    rt = report_type.lower()
    if rt in ("sales_summary", "product_performance"):
        rows_dict = (
            sales_reader.top_categories_by_revenue(20)
            if rt == "sales_summary"
            else sales_reader.top_products_by_sales(30)
        )
        source_label = "SAMPLE_SALES_DATASET"
        title = f"Ruchi Foodline Portfolio - {rt.replace('_', ' ').title()}"
    else:
        inv = analyze_inventory_intelligence(inv_raw, inv_proc)
        source_label = "SAMPLE_INVENTORY_DATASET"
        title = f"Ruchi Foodline Portfolio - {rt.replace('_', ' ').title()}"
        if rt == "expiry_report":
            rows_dict = inv["prioritized_expiry_alerts"]
        elif rt == "supplier_report":
            rows_dict = inv["supplier_summary"]
        elif rt == "reorder_report":
            rows_dict = inv["reorder_recommendations"]
        else:
            rows_dict = inv["category_summary"]

    headers = list(rows_dict[0].keys()) if rows_dict else ["message"]
    rows = (
        [[str(r.get(h, "")) for h in headers] for r in rows_dict]
        if rows_dict
        else [["No records available"]]
    )

    subtitle = (
        f"Source: {source_label} (Unverified External Sample Dataset) | "
        f"Generated: {datetime.now(timezone.utc).isoformat()}"
    )
    return {
        "title": title,
        "subtitle": subtitle,
        "source_label": source_label,
        "headers": headers,
        "rows": rows,
        "records": rows_dict,
    }


def export_report_csv(report_type: str, datasets_dir: str | Path) -> tuple[bytes, str]:
    payload = generate_report_payload(report_type, datasets_dir)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([f"# {payload['title']} | {payload['subtitle']}"])
    writer.writerow(payload["headers"])
    writer.writerows(payload["rows"])
    return buf.getvalue().encode("utf-8"), f"{report_type}.csv"


def export_report_pdf(report_type: str, datasets_dir: str | Path) -> tuple[bytes, str]:
    payload = generate_report_payload(report_type, datasets_dir)
    pdf_bytes = _build_pdf_bytes(
        payload["title"], payload["subtitle"], payload["headers"], payload["rows"]
    )
    return pdf_bytes, f"{report_type}.pdf"
