import sys
from pathlib import Path
import unittest
from datetime import date

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from app.main import app
from data_processing.cleaner import clean_inventory_dataset, clean_sales_dataset
from inventory_intelligence.analyzer import analyze_inventory_intelligence
from sales_prediction.trainer import train_and_evaluate_models, predict_sales_value


class TestAiEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.root = Path(__file__).resolve().parents[2]
        cls.sales_raw = cls.root / "datasets" / "raw" / "K_class_sales_clean.csv"
        cls.inv_raw = cls.root / "datasets" / "raw" / "Grocery_Inventory_and_Sales_Dataset.csv"
        cls.sales_proc = cls.root / "datasets" / "processed" / "sales_cleaned.csv"
        cls.inv_proc = cls.root / "datasets" / "processed" / "inventory_cleaned.csv"
        cls.models_dir = cls.root / "ai-engine" / "models"
        cls.client = TestClient(app)

    def test_01_clean_sales_dataset(self) -> None:
        df, summary = clean_sales_dataset(
            self.sales_raw,
            self.sales_proc,
            self.root / "datasets" / "processed" / "sales_transformations.json",
        )
        self.assertEqual(summary.source_label, "SAMPLE_SALES_DATASET")
        self.assertEqual(len(df), 8523)
        self.assertEqual(set(df["Item_Fat_Content"].unique()), {"Low Fat", "Regular"})

    def test_02_clean_inventory_dataset(self) -> None:
        df, summary = clean_inventory_dataset(
            self.inv_raw,
            self.inv_proc,
            self.root / "datasets" / "processed" / "inventory_transformations.json",
        )
        self.assertEqual(summary.source_label, "SAMPLE_INVENTORY_DATASET")
        self.assertIn("Category", df.columns)
        self.assertNotIn("Catagory", df.columns)
        self.assertFalse(df["Category"].isna().any())
        self.assertEqual(len(df), 990)

    def test_03_train_and_predict_sales(self) -> None:
        report = train_and_evaluate_models(self.sales_raw, self.models_dir, self.sales_proc)
        self.assertIn(
            report["best_model"],
            {"LinearRegression", "RandomForestRegressor", "GradientBoostingRegressor", "XGBRegressor"},
        )
        self.assertEqual(report["model_scope"], "REGRESSION_SALES_VALUE_ESTIMATE")
        self.assertGreaterEqual(len(report["models"]), 3)
        pred = predict_sales_value(
            {"Item_MRP": 199.0, "Item_Type": "Dairy", "Outlet_Type": "Supermarket Type1"},
            self.sales_raw,
            self.models_dir,
            self.sales_proc,
        )
        self.assertGreater(pred["predicted_item_outlet_sales"], 0)
        self.assertEqual(pred["source_label"], "SAMPLE_SALES_DATASET")

    def test_04_inventory_and_expiry_intelligence(self) -> None:
        res = analyze_inventory_intelligence(
            self.inv_raw, self.inv_proc, reference_date=date(2024, 9, 15)
        )
        self.assertEqual(res["source_label"], "SAMPLE_INVENTORY_DATASET")
        self.assertEqual(res["analysis_mode"], "HISTORICAL_REFERENCE_DATE")
        self.assertGreater(res["summary"]["reorder_recommendation_count"], 0)
        self.assertEqual(
            res["reorder_recommendations"][0]["recommendation_method"],
            "RULE_BASED_FORMULA",
        )

    def test_05_fastapi_endpoints_and_reports(self) -> None:
        r_health = self.client.get("/health")
        self.assertEqual(r_health.status_code, 200)

        r_chat = self.client.post(
            "/assistant/chat",
            json={"question": "Which products have low stock and what is close to expiry?"},
        )
        self.assertEqual(r_chat.status_code, 200)
        body = r_chat.json()
        self.assertIn("SAMPLE_INVENTORY_DATASET", body["data_sources"])

        r_csv = self.client.get("/reports/reorder_report?format=csv")
        self.assertEqual(r_csv.status_code, 200)
        self.assertIn("text/csv", r_csv.headers["content-type"])

        r_pdf = self.client.get("/reports/expiry_report?format=pdf")
        self.assertEqual(r_pdf.status_code, 200)
        self.assertTrue(r_pdf.content.startswith(b"%PDF"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
