"""
AI Business & Shopping Assistant (Provider-Independent LLM + Parameterized RAG).

Security & Provenance Guarantees:
- NEVER exposes raw SQL execution to the LLM or user prompts.
- Queries only pre-approved, parameterized analytics endpoints/functions.
- Explicitly cites data sources (SAMPLE_SALES_DATASET, SAMPLE_INVENTORY_DATASET,
  REAL_AUTHORIZED_DATA) and separates observed figures from rule-based/ML
  estimates.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import httpx
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings
from inventory_intelligence.analyzer import analyze_inventory_intelligence


class LLMProvider(Protocol):
    async def synthesize(self, system_prompt: str, user_prompt: str, context_json: str) -> str:
        ...


class DeterministicRagProvider:
    """Zero-credential deterministic RAG synthesizer for portfolio & offline runs."""

    async def synthesize(self, system_prompt: str, user_prompt: str, context_json: str) -> str:
        ctx = json.loads(context_json)
        return ctx.get("formatted_summary", "Analytics retrieved successfully.")


class OpenAICompatibleProvider:
    """Provider-independent OpenAI-compatible chat completions adapter."""

    def __init__(self, api_key: str, model: str, base_url: str = "https://api.openai.com/v1") -> None:
        self.api_key = api_key
        self.model = model or "gpt-4o-mini"
        self.base_url = base_url.rstrip("/")

    async def synthesize(self, system_prompt: str, user_prompt: str, context_json: str) -> str:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model,
                    "temperature": 0.2,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {
                            "role": "user",
                            "content": f"Question: {user_prompt}\n\nAuthorized Grounding Data (JSON):\n{context_json}",
                        },
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]


def get_llm_provider() -> LLMProvider:
    if settings.llm_provider.lower() == "openai" and settings.llm_api_key:
        return OpenAICompatibleProvider(settings.llm_api_key, settings.llm_model)
    return DeterministicRagProvider()


@dataclass
class SalesContextReader:
    raw_csv_path: Path
    processed_csv_path: Path

    def _df(self) -> pd.DataFrame:
        path = self.processed_csv_path if self.processed_csv_path.exists() else self.raw_csv_path
        return pd.read_csv(path)

    def top_products_by_sales(self, limit: int = 8) -> list[dict[str, Any]]:
        df = self._df()
        grp = (
            df.groupby(["Item_Identifier", "Item_Type"], as_index=False)
            .agg(total_sales=("Item_Outlet_Sales", "sum"), avg_mrp=("Item_MRP", "mean"), avg_profit=("Profit", "mean"))
            .sort_values("total_sales", ascending=False)
            .head(limit)
        )
        return [
            {
                "item_identifier": r["Item_Identifier"],
                "item_type": r["Item_Type"],
                "total_sales": round(float(r["total_sales"]), 2),
                "avg_mrp": round(float(r["avg_mrp"]), 2),
                "avg_profit_pct": round(float(r["avg_profit"]), 2),
            }
            for _, r in grp.iterrows()
        ]

    def top_categories_by_revenue(self, limit: int = 10) -> list[dict[str, Any]]:
        df = self._df()
        grp = (
            df.groupby("Item_Type", as_index=False)
            .agg(total_sales=("Item_Outlet_Sales", "sum"), record_count=("Item_Identifier", "count"))
            .sort_values("total_sales", ascending=False)
            .head(limit)
        )
        return [
            {
                "category": r["Item_Type"],
                "total_sales": round(float(r["total_sales"]), 2),
                "record_count": int(r["record_count"]),
            }
            for _, r in grp.iterrows()
        ]

    def outlet_comparison(self) -> list[dict[str, Any]]:
        df = self._df()
        grp = (
            df.groupby(["Outlet_Identifier", "Outlet_Type", "Outlet_Location_Type"], as_index=False)
            .agg(total_sales=("Item_Outlet_Sales", "sum"), avg_sales=("Item_Outlet_Sales", "mean"), items=("Item_Identifier", "count"))
            .sort_values("total_sales", ascending=False)
        )
        return [
            {
                "outlet_identifier": r["Outlet_Identifier"],
                "outlet_type": r["Outlet_Type"],
                "location_type": r["Outlet_Location_Type"],
                "total_sales": round(float(r["total_sales"]), 2),
                "avg_sales": round(float(r["avg_sales"]), 2),
                "item_records": int(r["items"]),
            }
            for _, r in grp.iterrows()
        ]


_SYNONYMS: dict[str, list[str]] = {
    "haldi": ["turmeric"],
    "mirch": ["chilli"],
    "mirchi": ["chilli"],
    "jeera": ["cumin", "jeera"],
    "dhania": ["coriander"],
    "elaichi": ["cardamom", "elaichi"],
    "cardamom": ["elaichi", "cardamom"],
    "labang": ["cloves", "labang"],
    "laung": ["cloves", "labang"],
    "clove": ["cloves", "labang"],
    "kala": ["black", "salt"],
    "namak": ["salt"],
    "imli": ["tamarind"],
    "seviyan": ["vermicelli", "seviyan", "kheer"],
    "semiya": ["vermicelli"],
    "gud": ["jaggery"],
    "besan": ["besan", "gram flour", "chana"],
    "methi": ["kasoori", "methi"],
    "postak": ["poppy", "postak"],
    "posto": ["poppy", "postak"],
    "rai": ["mustard"],
    "sarson": ["mustard"],
    "pepper": ["black pepper", "pepper"],
    "kali": ["black pepper"],
    "panch": ["panch", "phutana"],
    "chai": ["tea", "chai", "elaichi"],
    "tea": ["tea", "chai"],
    "noodle": ["noodles", "chowmein"],
    "chowmein": ["chowmein", "noodles"],
    "pasta": ["pasta", "fusilli", "penne", "macaroni"],
    "chole": ["paneer", "kitchen king", "garam masala", "chat masala"],
    "chana": ["besan", "chat masala", "garam masala"],
    "biryani": ["biryani", "elaichi", "cloves", "turmeric"],
    "sambar": ["sambar", "tamarind", "mustard", "chilli"],
    "dalma": ["dalma", "panch", "turmeric", "jeera"],
    "dal": ["dal ka masala", "jeera", "turmeric"],
    "mutton": ["meat masala", "garam masala"],
    "fish": ["fish masala", "mustard", "turmeric"],
    "chicken": ["chicken masala", "garam masala", "turmeric", "chilli"],
    "paneer": ["paneer masala", "kasoori", "kashmiri chilli", "garam masala"],
    "egg": ["egg curry masala", "turmeric", "garam masala"],
    "gift": ["hamper", "combo", "box"],
}

_LOCAL_RECIPES: list[dict[str, Any]] = [
    {
        "keys": ["biryani", "dum biryani", "hyderabadi biryani", "veg biryani", "chicken biryani"],
        "title": "Aromatic Indian Dum Biryani",
        "prep_time": "45 mins",
        "servings": "4 servings",
        "ingredients": [
            "2 cups aged Basmati rice (soaked 30 mins)",
            "2 tbsp Ruchi Shahi Biryani Masala",
            "1/2 tsp Ruchi Turmeric (Haldi) Powder",
            "1 tsp Ruchi Kashmiri Chilli Powder",
            "4 pods Ruchi Green Elaichi (Cardamom) & 4 Ruchi Labang (Cloves)",
            "1 tsp Ruchi Whole Jeera (Cumin Seeds)",
            "2 onions thinly sliced & golden-fried, 1/2 cup whisked yogurt, mint, coriander, ghee",
        ],
        "steps": [
            "Boil soaked basmati rice with whole Ruchi Green Elaichi, Labang (Cloves), bay leaf, and salt until 75% cooked, then drain.",
            "Sauté marinated vegetables or chicken with Ruchi Shahi Biryani Masala, Turmeric, Kashmiri Chilli, and yogurt for 10–12 minutes.",
            "Layer rice over the masala gravy, top with caramelized onions, mint, and ghee, seal tightly (dum), and steam on low heat for 15 minutes.",
        ],
        "ruchi_slugs": ["biryani-masala", "elaichi-small-cardamom", "labang-cloves", "kashmiri-chilli-powder", "turmeric-haldi-powder"],
    },
    {
        "keys": ["paneer", "matar paneer", "butter paneer", "kadai paneer", "shahi paneer", "paneer masala"],
        "title": "Restaurant-Style Matar / Butter Paneer Masala",
        "prep_time": "30 mins",
        "servings": "3–4 servings",
        "ingredients": [
            "250g fresh paneer cubes & 1/2 cup green peas",
            "2 tbsp Ruchi Paneer Masala",
            "1 tsp Ruchi Kashmiri Chilli Powder (rich red color)",
            "1/2 tsp Ruchi Turmeric (Haldi) Powder",
            "1 tsp Ruchi Kasoori Methi (crushed dried fenugreek leaves)",
            "1/2 tsp Ruchi Whole Jeera + 1/2 tsp Ruchi Royal Garam Masala",
            "3 tomatoes pureed, 2 tbsp butter/oil, 1 tbsp ginger-garlic paste, 2 tbsp fresh cream",
        ],
        "steps": [
            "Heat butter/oil, temper Ruchi Whole Jeera, sauté ginger-garlic paste and fresh tomato puree until glossy and thick.",
            "Mix in Ruchi Paneer Masala, Kashmiri Chilli Powder, and Turmeric; cook on medium heat until oil separates.",
            "Add warm water, paneer cubes, and peas; simmer 6 minutes, then finish with crushed Ruchi Kasoori Methi and cream.",
        ],
        "ruchi_slugs": ["paneer-masala", "kasoori-methi", "kashmiri-chilli-powder", "royal-garam-masala", "whole-jeera-cumin-seeds"],
    },
    {
        "keys": ["sambar", "sambhar", "idli sambar", "dosa sambar"],
        "title": "Authentic South Indian Hotel Sambar",
        "prep_time": "35 mins",
        "servings": "4 servings",
        "ingredients": [
            "3/4 cup toor dal (pressure cooked & mashed smooth)",
            "2.5 tbsp Ruchi Sambar Masala Powder",
            "1.5 tbsp Ruchi Concentrated Tamarind Paste (diluted in 1 cup warm water)",
            "1 tsp Ruchi Mustard Seeds & 2 Ruchi Whole Red Chillies (for tempering)",
            "1/2 tsp Ruchi Turmeric (Haldi) Powder",
            "Drumsticks, shallots/onion, tomatoes, curry leaves & hing",
        ],
        "steps": [
            "Simmer diced vegetables with Ruchi Turmeric Powder and diluted Ruchi Concentrated Tamarind Paste for 10 minutes until tender.",
            "Stir in mashed toor dal and Ruchi Sambar Masala Powder; simmer gently for 7–8 minutes until aromatic.",
            "Temper Ruchi Mustard Seeds, Ruchi Whole Red Chillies, hing, and curry leaves in hot oil and pour directly over the sambar.",
        ],
        "ruchi_slugs": ["sambar-powder", "concentrated-tamarind-paste", "mustard-seeds", "chilli-whole", "turmeric-haldi-powder"],
    },
    {
        "keys": ["dalma", "odia dalma"],
        "title": "Traditional Odia Temple-Style Dalma",
        "prep_time": "35 mins",
        "servings": "4 servings",
        "ingredients": [
            "1 cup toor/chana dal",
            "1.5 tbsp Ruchi Dalma Powder (roasted cumin-chilli blend)",
            "1 tsp Ruchi Panch Phutana (5-spice tempering)",
            "1/2 tsp Ruchi Turmeric (Haldi) Powder",
            "2 Ruchi Whole Red Chillies",
            "Pumpkin, raw banana, potato, ridge gourd, grated coconut & ghee",
        ],
        "steps": [
            "Simmer washed dal and chopped vegetables with Ruchi Turmeric Powder and salt until soft.",
            "In a tadka pan, heat ghee and crackle Ruchi Panch Phutana with Ruchi Whole Red Chillies; pour into the dal.",
            "Finish with freshly grated coconut and 1.5 tbsp Ruchi Dalma Powder right before serving with steamed rice.",
        ],
        "ruchi_slugs": ["dalma-powder", "panch-phutana", "turmeric-haldi-powder", "chilli-whole"],
    },
    {
        "keys": ["chicken curry", "chicken masala", "homestyle chicken", "butter chicken", "murgh makhani"],
        "title": "Butter Chicken / Homestyle Indian Chicken Masala",
        "prep_time": "40 mins",
        "servings": "4 servings",
        "ingredients": [
            "750g chicken pieces (bone-in or boneless)",
            "2.5 tbsp Ruchi Chicken Masala",
            "1/2 tsp Ruchi Turmeric (Haldi) Powder + 1 tsp Ruchi Kashmiri Chilli Powder",
            "1 tbsp Ruchi Coriander (Dhania) Powder + 1 tsp Ruchi Kasoori Methi (for butter masala finish)",
            "1/2 tsp Ruchi Royal Garam Masala",
            "2 onions finely chopped, 3 ripe tomatoes pureed, ginger-garlic paste, butter/oil, 2 tbsp cream",
        ],
        "steps": [
            "Marinate chicken with yogurt, Ruchi Turmeric, Kashmiri Chilli, and half the Ruchi Chicken Masala for 20 minutes and sear lightly.",
            "Sauté onions & ginger-garlic paste in butter/oil, cook tomato puree with Coriander Powder and remaining Ruchi Chicken Masala until glossy.",
            "Simmer chicken in the rich gravy for 15–20 minutes until tender; finish with butter, cream, crushed Ruchi Kasoori Methi & Royal Garam Masala.",
        ],
        "ruchi_slugs": ["chicken-masala", "kashmiri-chilli-powder", "kasoori-methi", "coriander-dhania-powder", "royal-garam-masala"],
    },
    {
        "keys": ["mutton", "meat curry", "meat masala"],
        "title": "Slow-Simmered Mutton Kosha / Meat Masala",
        "prep_time": "60 mins",
        "servings": "4 servings",
        "ingredients": [
            "750g tender mutton cuts",
            "3 tbsp Ruchi Meat Masala",
            "1/2 tsp Ruchi Turmeric + 1 tsp Ruchi Kashmiri Chilli Powder",
            "6–8 Ruchi Black Pepper Whole + 3 Ruchi Green Elaichi + 3 Ruchi Labang (Cloves)",
            "Onions, yogurt, ginger-garlic paste, mustard oil",
        ],
        "steps": [
            "Marinate mutton with yogurt, Ruchi Turmeric, Kashmiri Chilli, and 2 tbsp Ruchi Meat Masala for 30 minutes.",
            "Temper whole Ruchi Black Pepper, Green Elaichi, and Labang in mustard oil, brown onions deeply, and slow-cook marinated meat.",
            "Finish with the remaining Ruchi Meat Masala before pressure-cooking or slow-simmering until tender.",
        ],
        "ruchi_slugs": ["meat-masala", "black-pepper-whole", "elaichi-small-cardamom", "labang-cloves"],
    },
    {
        "keys": ["fish curry", "fish fry", "machha besara", "rohu"],
        "title": "Crispy Masala Fish Fry / Mustard Fish Curry",
        "prep_time": "30 mins",
        "servings": "3–4 servings",
        "ingredients": [
            "500g rohu or pomfret fish steaks",
            "2 tbsp Ruchi Fish Masala",
            "1/2 tsp Ruchi Turmeric (Haldi) Powder & 1 tsp Ruchi Chilli Powder Special",
            "2 tbsp Ruchi Mustard Seeds (soaked & ground smooth for curry) + 1/2 tsp Ruchi Panch Phutana",
            "Mustard oil, garlic, tomato, coriander leaves",
        ],
        "steps": [
            "Coat cleaned fish fillets with salt, Ruchi Turmeric, and Ruchi Fish Masala; rest 15 minutes and pan-sear in mustard oil.",
            "For curry: temper Ruchi Panch Phutana, sauté tomato with Chilli Powder Special and ground Ruchi Mustard paste.",
            "Simmer gently with warm water, slide fried fish in for 4 minutes, and garnish with fresh coriander.",
        ],
        "ruchi_slugs": ["fish-masala", "mustard-seeds", "turmeric-haldi-powder", "chilli-powder-special", "panch-phutana"],
    },
    {
        "keys": ["pav bhaji"],
        "title": "Mumbai Street-Style Butter Pav Bhaji",
        "prep_time": "35 mins",
        "servings": "4 servings",
        "ingredients": [
            "3 boiled potatoes, 1 cup cauliflower & green peas, 1 capsicum, 3 tomatoes, 2 onions",
            "2.5 tbsp Ruchi Pav Bhaji Masala",
            "1.5 tsp Ruchi Kashmiri Chilli Powder (for signature bright red color)",
            "1/2 tsp Ruchi Turmeric (Haldi) Powder",
            "Butter, ginger-garlic paste, lemon wedges, ladi pav",
        ],
        "steps": [
            "Mash boiled potatoes, cauliflower, and peas coarsely.",
            "Sauté chopped onions and capsicum in generous butter, add ginger-garlic paste, tomatoes, Ruchi Kashmiri Chilli, and Ruchi Pav Bhaji Masala.",
            "Mash vegetables right on the tawa with butter and hot water, simmer 6 minutes, and serve with butter-toasted pav.",
        ],
        "ruchi_slugs": ["pav-bhaji-masala", "kashmiri-chilli-powder", "turmeric-haldi-powder"],
    },
    {
        "keys": ["dal tadka", "dal fry", "yellow dal", "tadka"],
        "title": "Dhaba-Style Dal Tadka",
        "prep_time": "25 mins",
        "servings": "3–4 servings",
        "ingredients": [
            "1 cup toor + moong dal blend",
            "1.5 tbsp Ruchi Dal Ka Masala",
            "1 tsp Ruchi Whole Jeera + 2 Ruchi Whole Red Chillies",
            "1/2 tsp Ruchi Turmeric Powder + 1 tsp Ruchi Kasoori Methi",
            "Garlic, onion, tomato, pure ghee",
        ],
        "steps": [
            "Pressure cook dal with Ruchi Turmeric Powder and salt until creamy.",
            "Heat ghee in a tadka pan, crackle Ruchi Whole Jeera and Whole Red Chillies, sauté garlic & tomato.",
            "Stir in Ruchi Dal Ka Masala and crushed Kasoori Methi, then pour sizzling tadka over hot dal.",
        ],
        "ruchi_slugs": ["dal-ka-masala", "whole-jeera-cumin-seeds", "chilli-whole", "kasoori-methi"],
    },
    {
        "keys": ["dum aloo", "aloo dum"],
        "title": "Kashmiri / Punjabi Dum Aloo",
        "prep_time": "35 mins",
        "servings": "3–4 servings",
        "ingredients": [
            "400g baby potatoes (boiled, peeled & pricked)",
            "2 tbsp Ruchi Dum Aloo Masala",
            "1 tsp Ruchi Kashmiri Chilli Powder + 1 tsp Ruchi Jeera Powder Special",
            "1/2 tsp Ruchi Kasoori Methi",
            "1/2 cup whisked curd/yogurt, tomato puree, oil",
        ],
        "steps": [
            "Crisp-fry pricked baby potatoes until golden.",
            "Cook onion-tomato base with Ruchi Dum Aloo Masala, Kashmiri Chilli, and Jeera Powder.",
            "Whisk in yogurt on low heat, fold in golden potatoes, cover and simmer 10 minutes with Kasoori Methi.",
        ],
        "ruchi_slugs": ["dum-aloo-masala", "kashmiri-chilli-powder", "jeera-powder-special", "kasoori-methi"],
    },
    {
        "keys": ["egg curry", "anda curry"],
        "title": "Dhaba-Style Egg Curry Masala",
        "prep_time": "25 mins",
        "servings": "3–4 servings",
        "ingredients": [
            "6 hard-boiled eggs (lightly scored & sautéed)",
            "2 tbsp Ruchi Egg Curry Masala",
            "1/2 tsp Ruchi Turmeric + 1 tsp Ruchi Coriander Powder",
            "1/2 tsp Ruchi Whole Jeera",
            "Onions, tomatoes, ginger-garlic paste, oil",
        ],
        "steps": [
            "Pan-fry boiled eggs lightly coated with salt and Ruchi Turmeric until golden.",
            "Temper Ruchi Whole Jeera, caramelize onions, add tomato puree, Coriander Powder, and Ruchi Egg Curry Masala.",
            "Simmer with warm water for 6 minutes and nestle the sautéed eggs into the gravy.",
        ],
        "ruchi_slugs": ["egg-curry-masala", "turmeric-haldi-powder", "coriander-dhania-powder", "whole-jeera-cumin-seeds"],
    },
    {
        "keys": ["pasta", "fusilli", "penne", "macaroni"],
        "title": "Desi-Style Cream & Tomato Durum Wheat Pasta",
        "prep_time": "20 mins",
        "servings": "2–3 servings",
        "ingredients": [
            "250g Ruchi Fusilli Pasta, Penne Pasta, or Macaroni Pasta Medium (100% suji durum)",
            "1/2 tsp Ruchi Kashmiri Chilli Powder + 1/2 tsp Ruchi Chat Masala",
            "1/2 tsp crushed Ruchi Black Pepper Whole",
            "1 cup ripe tomato puree, garlic, bell peppers, sweet corn, cheese/butter",
        ],
        "steps": [
            "Boil Ruchi durum wheat pasta in salted water for 8–10 minutes until al dente (firm bite); reserve 1/4 cup pasta water and drain.",
            "Sauté garlic and veggies in butter/olive oil; add tomato puree, Ruchi Kashmiri Chilli Powder, and crushed Black Pepper.",
            "Toss cooked pasta with the sauce, splash of pasta water, cheese, and a pinch of Ruchi Chat Masala.",
        ],
        "ruchi_slugs": ["durum-fusilli-pasta", "penne-rigate-pasta", "macaroni-medium", "kashmiri-chilli-powder", "black-pepper-whole"],
    },
    {
        "keys": ["noodles", "chowmein", "hakka"],
        "title": "Street-Style Veg Chowmein Noodles",
        "prep_time": "20 mins",
        "servings": "2–3 servings",
        "ingredients": [
            "200g Ruchi Classic Noodles",
            "1.5 tbsp Ruchi Chowmein Masala",
            "1/2 tsp cracked Ruchi Black Pepper Whole",
            "Shredded cabbage, carrot, capsicum, spring onion, soy sauce, vinegar, oil",
        ],
        "steps": [
            "Boil Ruchi Classic Noodles for 4–5 minutes until just tender, rinse immediately in cold water, and toss with 1 tsp oil.",
            "Flash-fry shredded veggies on high flame in a hot wok for 90 seconds so they stay crunchy.",
            "Toss in noodles, Ruchi Chowmein Masala, soy sauce, vinegar, and cracked Black Pepper on high heat for 2 minutes.",
        ],
        "ruchi_slugs": ["ruchi-hakka-noodles", "chowmein-masala", "black-pepper-whole"],
    },
    {
        "keys": ["kheer", "vermicelli", "seviyan", "semiya", "upma", "payasam"],
        "title": "Rich Saffron-Cardamom Seviyan Kheer (or Savory Vermicelli Upma)",
        "prep_time": "20 mins",
        "servings": "3–4 servings",
        "ingredients": [
            "1 cup Ruchi Roasted Vermicelli (or Sun Made Vermicelli / Ruchi Instant Kheer Mix)",
            "3–4 crushed Ruchi Green Elaichi (Cardamom) pods",
            "3–4 tbsp Ruchi Natural Jaggery Powder (or sugar)",
            "1 liter full-cream milk (for kheer) + ghee, cashews & raisins",
        ],
        "steps": [
            "Lightly roast Ruchi Vermicelli in 1 tbsp pure ghee until fragrant golden.",
            "Simmer milk for 10 minutes, stir in roasted vermicelli and crushed Ruchi Green Elaichi until thick and creamy.",
            "Turn heat off before stirring in Ruchi Natural Jaggery Powder (prevents milk curdling!) and top with ghee-fried nuts.",
        ],
        "ruchi_slugs": ["roasted-vermicelli", "instant-kheer-mix", "sun-made-vermicelli-special", "elaichi-small-cardamom", "natural-jaggery-powder"],
    },
    {
        "keys": ["tea", "chai", "masala chai", "elaichi chai"],
        "title": "Kadak Spiced Elaichi Masala Chai",
        "prep_time": "10 mins",
        "servings": "2 cups",
        "ingredients": [
            "2 tsp Ruchi Elaichi Chai (or Ruchi Assam Gold Leaf Tea)",
            "2 crushed Ruchi Green Elaichi pods + 1 Ruchi Labang (Clove) + 2 Ruchi Black Peppercorns",
            "Fresh crushed ginger, 1 cup water, 1 cup milk, 2 tsp sugar or Jaggery Powder",
        ],
        "steps": [
            "Boil water with crushed ginger, Green Elaichi, Clove, and Black Pepper for 2 minutes.",
            "Add Ruchi Tea leaves, simmer 2 minutes for rich color, pour milk, and bring to a rolling boil twice.",
            "Strain into cups hot—sweeten with Ruchi Natural Jaggery Powder for caramel depth.",
        ],
        "ruchi_slugs": ["elaichi-chai-tea", "assam-gold-ctc-tea", "elaichi-small-cardamom", "natural-jaggery-powder"],
    },
    {
        "keys": ["tamarind", "imli", "chutney", "jaljeera", "chaat", "panipuri"],
        "title": "Sweet-Tangy Imli Chutney & Jaljeera Cooler",
        "prep_time": "15 mins",
        "servings": "4–6 servings",
        "ingredients": [
            "3 tbsp Ruchi Concentrated Tamarind Paste",
            "4 tbsp Ruchi Natural Jaggery Powder",
            "1/2 tsp Ruchi Black Salt (Kala Namak) + 1/2 tsp Ruchi Jeera Powder Special",
            "1/2 tsp Ruchi Chilli Powder Special + 1 tsp Ruchi Chat Masala (or Ruchi Tangy Jaljeera)",
        ],
        "steps": [
            "Whisk Ruchi Concentrated Tamarind Paste with 1 cup water and Ruchi Natural Jaggery Powder; simmer 6 minutes until glossy.",
            "Stir in Ruchi Black Salt, Jeera Powder Special, and Chilli Powder Special; cool cleanly in a jar.",
            "For instant chilled drink: stir 1 tbsp Ruchi Tangy Jaljeera into chilled sparkling or cold water with mint leaves.",
        ],
        "ruchi_slugs": ["concentrated-tamarind-paste", "natural-jaggery-powder", "black-salt-kala-namak", "ruchi-jaljeera", "chat-masala"],
    },
    {
        "keys": ["besan", "pakora", "bhajia", "chilla", "ladoo"],
        "title": "Crispy Monsoon Besan Pakoras / Besan Chilla",
        "prep_time": "20 mins",
        "servings": "3 servings",
        "ingredients": [
            "1.5 cups Ruchi Superfine Chana Besan",
            "1/2 tsp Ruchi Turmeric Powder + 1/2 tsp Ruchi Chilli Powder Special",
            "1/2 tsp Ruchi Jeera Powder + pinch of Ruchi Black Salt",
            "1/2 tsp Ruchi Chat Masala (for sprinkling hot)",
            "Sliced onions/spinach/potatoes, fresh coriander, oil for frying",
        ],
        "steps": [
            "Whisk Ruchi Superfine Chana Besan with Turmeric, Chilli Powder, Jeera Powder, salt, and water into a smooth batter.",
            "Coat sliced onions or vegetables evenly and deep-fry (or pour thin savory chilla pancakes on a hot tawa).",
            "Drain on paper towel and sprinkle Ruchi Chat Masala & Black Salt immediately.",
        ],
        "ruchi_slugs": ["superfine-chana-besan", "turmeric-haldi-powder", "chilli-powder-special", "chat-masala", "black-salt-kala-namak"],
    },
]


def _expand_query_tokens(q: str) -> list[str]:
    raw_tokens = re.findall(r"[a-z0-9]+", q.lower())
    expanded = list(raw_tokens)
    for tok in raw_tokens:
        if tok in _SYNONYMS:
            expanded.extend(_SYNONYMS[tok])
    return [t for t in expanded if len(t) >= 2]


def _rank_catalog(catalog: list[dict[str, Any]], query: str, top_k: int = 6) -> list[dict[str, Any]]:
    if not catalog:
        return []
    expanded_query = " ".join(_expand_query_tokens(query)) or query.lower()
    docs = [
        " ".join(
            [
                str(p.get("name", "")),
                str(p.get("categoryName", "")),
                str(p.get("unitLabel", "")),
                str(p.get("shortDescription", "")),
                str(p.get("description", "")),
                str(p.get("sku", "")),
                str(p.get("slug", "")).replace("-", " "),
            ]
        ).lower()
        for p in catalog
    ]
    try:
        vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
        matrix = vec.fit_transform(docs + [expanded_query])
        sims = cosine_similarity(matrix[-1], matrix[:-1]).flatten()
    except Exception:
        tokens = set(_expand_query_tokens(query))
        sims = [sum(1.0 for t in tokens if t in doc) for doc in docs]

    scored: list[tuple[float, dict[str, Any]]] = []
    q_tokens = set(_expand_query_tokens(query))
    for idx, prod in enumerate(catalog):
        score = float(sims[idx])
        name_l = str(prod.get("name", "")).lower()
        # Boost direct name / synonym token overlap
        overlap = sum(1 for t in q_tokens if t in name_l)
        score += overlap * 0.35
        if score > 0.05:
            scored.append((score, prod))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [p for _, p in scored[:top_k]]


async def _fetch_external_recipe(dish_query: str) -> dict[str, Any] | None:
    """Fetch genuine recipe + ingredient list from TheMealDB public API when not in local dish map."""
    clean = re.sub(
        r"\b(recipe|ingredients|ingredient|list|how|to|make|cook|prepare|dish|for|of|the|a|an|me|fetch|give|show|what|are)\b",
        " ",
        dish_query.lower(),
    )
    clean = re.sub(r"\s+", " ", clean).strip()
    if len(clean) < 3:
        return None
    try:
        async with httpx.AsyncClient(timeout=4.5) as client:
            resp = await client.get(
                "https://www.themealdb.com/api/json/v1/1/search.php",
                params={"s": clean},
            )
            if resp.status_code != 200:
                return None
            meals = resp.json().get("meals") or []
            if not meals and " " in clean:
                # Retry with the last significant culinary noun (e.g. "pulao" in "veg pulao", "curry" in "jackfruit curry")
                last_word = clean.split()[-1]
                if len(last_word) >= 4:
                    resp2 = await client.get(
                        "https://www.themealdb.com/api/json/v1/1/search.php",
                        params={"s": last_word},
                    )
                    cand_meals = resp2.json().get("meals") or [] if resp2.status_code == 200 else []
                    # Keep only if title clearly mentions any requested token
                    q_words = [w for w in clean.split() if len(w) >= 3]
                    meals = [
                        m for m in cand_meals
                        if any(w in (m.get("strMeal") or "").lower() for w in q_words)
                    ]
            if not meals:
                return None
            meal = meals[0]
            ingredients: list[str] = []
            for i in range(1, 21):
                ing = (meal.get(f"strIngredient{i}") or "").strip()
                msr = (meal.get(f"strMeasure{i}") or "").strip()
                if ing:
                    ingredients.append(f"{msr} {ing}".strip())
            steps_raw = (meal.get("strInstructions") or "").strip()
            steps = [s.strip() for s in re.split(r"\r?\n+", steps_raw) if len(s.strip()) > 10][:6]
            return {
                "title": meal.get("strMeal") or clean.title(),
                "area": meal.get("strArea") or "",
                "category": meal.get("strCategory") or "",
                "ingredients": ingredients,
                "steps": steps,
                "source": "TheMealDB Open Recipe API",
            }
    except Exception:
        return None


def _match_kitchen_tip(q: str) -> str | None:
    if any(k in q for k in ["too spicy", "extra spicy", "spicy curry", "reduce spice", "too much chilli"]):
        return (
            "### Kitchen Fix: Taming an Extra-Spicy Curry\n"
            "- **Creamy buffer:** Stir in 2 tbsp fresh cream, whisked curd/yogurt (on low heat), or coconut milk.\n"
            "- **Sweetness & acid balance:** Add a pinch of **[Ruchi Natural Jaggery Powder](/products/natural-jaggery-powder)** + a few drops of **[Ruchi Concentrated Tamarind Paste](/products/concentrated-tamarind-paste)** or lemon juice.\n"
            "- **Starch absorber:** Simmer a peeled potato quarter in the gravy for 8–10 minutes to absorb excess heat."
        )
    if any(k in q for k in ["too salty", "excess salt", "salty"]):
        return (
            "### Kitchen Fix: Rescuing Over-Salted Gravy\n"
            "- Drop 1 peeled raw potato or small atta dough ball into the simmering gravy for 10 minutes, then remove.\n"
            "- Dilute slightly with unsalted tomato puree, milk/cream, or boiled dal and re-balance aroma with **[Ruchi Royal Garam Masala](/products/royal-garam-masala)**."
        )
    if any(k in q for k in ["sticky", "mushy", "boil pasta", "cook pasta", "boil noodles", "overcooked"]):
        return (
            "### Kitchen Tip: Perfect Al Dente Non-Sticky Pasta & Noodles\n"
            "- Use plenty of salted boiling water (at least **1 liter per 100g** of **[Ruchi Fusilli Pasta](/products/durum-fusilli-pasta)** or **[Ruchi Instant Noodles](/products/instant-noodles-masala)**).\n"
            "- Never add oil to pasta boiling water (sauce won't cling!); simply stir during the first 2 minutes and stop at **al dente** (firm center).\n"
            "- Reserve 1/4 cup starchy pasta water before draining so sauces glaze silky onto every ridge!"
        )
    if any(k in q for k in ["store spice", "clump", "clumping", "freshness", "shelf life", "keep spices", "fefo"]):
        return (
            "### Kitchen Tip: Spice Freshness, Storage & FEFO Guarantee\n"
            "- Store ground spices (**[Turmeric](/products/turmeric-haldi-powder)**, **[Kashmiri Chilli](/products/kashmiri-chilli-powder)**, **[Coriander](/products/coriander-dhania-powder)**, **[Garam Masala](/products/royal-garam-masala)**) in **airtight glass or steel tins** away from stove steam and direct sunlight.\n"
            "- Always use a completely dry spoon—moisture causes clumping and volatile oil loss.\n"
            "- Ruchi Foodline's warehouse enforces **FEFO (First Expired, First Out)** batch picking, automatically blocking expired batches from orders."
        )
    if any(k in q for k in ["substitute", "alternative", "instead of", "replace"]):
        return (
            "### Spice & Pantry Substitutions\n"
            "- **No Tamarind?** Mix 1 tsp amchur or lemon juice, or grab **[Ruchi Concentrated Tamarind Paste](/products/concentrated-tamarind-paste)**.\n"
            "- **No Kasoori Methi?** Use a small pinch of toasted cumin + celery/coriander leaves, though **[Ruchi Kasoori Methi](/products/kasoori-methi)** gives authentic restaurant aroma.\n"
            "- **No Panch Phutana?** Combine equal parts **[Ruchi Mustard Seeds](/products/mustard-seeds)**, **Whole Jeera**, fennel, fenugreek & nigella seeds.\n"
            "- **Natural Sugar Swap?** Replace refined sugar 1:1 with unrefined **[Ruchi Natural Jaggery Powder](/products/natural-jaggery-powder)**."
        )
    if any(k in q for k in ["shipping", "delivery", "coupon", "discount", "ruchi10", "bulk", "wholesale", "distributor"]):
        return (
            "### Storefront Shipping, Coupons & Wholesale Info\n"
            "- **Free Retail Delivery:** Automatically applied on orders of **Rs. 499+** across **[Ruchi Products](/products)**.\n"
            "- **Promo Code:** Apply **`RUCHI10`** at **[Cart](/cart)** or **[Checkout](/checkout)** for **10% OFF on orders Rs. 299+**.\n"
            "- **B2B Bulk Orders:** Distributors can place MOQ wholesale orders directly at the Distributor Portal."
        )
    return None


def _linkify_products_in_text(text: str, products: list[dict[str, Any]]) -> str:
    """Turn unlinked mentions of recommended Ruchi products into clickable markdown links."""
    if not text or not products:
        return text
    out = text
    for prod in sorted(products, key=lambda p: len(str(p.get("name") or "")), reverse=True):
        name = str(prod.get("name") or "").strip()
        url = str(prod.get("url") or "").strip()
        if not name or not url or url in out:
            continue
        # Strip parenthetical alias e.g. "Turmeric (Haldi) Powder" -> try full name & simplified name
        candidates = [name]
        simplified = re.sub(r"\s*\([^)]*\)", "", name).strip()
        if simplified and simplified != name:
            candidates.append(simplified)
        for cand in candidates:
            if len(cand) < 5:
                continue
            pattern = re.compile(rf"(?<!\[)\b({re.escape(cand)})\b(?![^\[]*\])", re.IGNORECASE)
            new_out, count = pattern.subn(rf"[\1]({url})", out, count=1)
            if count > 0:
                out = new_out
                break
    return out


async def answer_business_question(
    question: str,
    context_mode: str = "ADMIN_BI",
    live_catalog: list[dict[str, Any]] | None = None,
    live_inventory: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    q = question.strip().lower()
    datasets_dir = Path(settings.datasets_dir)
    sales_reader = SalesContextReader(
        raw_csv_path=datasets_dir / "raw" / "K_class_sales_clean.csv",
        processed_csv_path=datasets_dir / "processed" / "sales_cleaned.csv",
    )
    inv_raw = datasets_dir / "raw" / "Grocery_Inventory_and_Sales_Dataset.csv"
    inv_proc = datasets_dir / "processed" / "inventory_cleaned.csv"

    # Customer Shopping, Recipe, Ingredient, Kitchen & Product Link Assistant Mode
    if context_mode == "CUSTOMER_SHOPPING":
        catalog = live_catalog or []
        by_slug = {str(p.get("slug", "")): p for p in catalog if p.get("slug")}

        # 1. Check recipe / ingredient intent (local curated Ruchi recipes first, then live external dish lookup)
        is_recipe_intent = any(
            k in q
            for k in [
                "recipe", "ingredient", "ingrident", "ingrediant", "how to make", "how to cook",
                "banane", "prepare", "steps for", "dish", "cook ",
            ]
        )
        matched_local_recipe = next(
            (r for r in _LOCAL_RECIPES if any(k in q for k in r["keys"])),
            None,
        )

        sections: list[str] = []
        recommended_products: list[dict[str, Any]] = []
        recipe_payload: dict[str, Any] | None = None
        sources_used = ["REAL_AUTHORIZED_DATA"]

        def _add_recommended(prod: dict[str, Any]) -> None:
            if not prod:
                return
            slug = str(prod.get("slug") or "")
            if not slug or any(x.get("slug") == slug for x in recommended_products):
                return
            recommended_products.append(
                {
                    "id": prod.get("id"),
                    "name": prod.get("name"),
                    "slug": slug,
                    "url": prod.get("url") or f"/products/{slug}",
                    "imageUrl": prod.get("imageUrl"),
                    "basePrice": prod.get("basePrice"),
                    "mrp": prod.get("mrp"),
                    "unitLabel": prod.get("unitLabel"),
                    "categoryName": prod.get("categoryName", "Grocery"),
                    "availableStock": prod.get("availableStock"),
                }
            )

        if matched_local_recipe:
            sources_used.append("RUCHI_CULINARY_KB")
            recipe_payload = matched_local_recipe
            for s in matched_local_recipe["ruchi_slugs"]:
                if s in by_slug:
                    _add_recommended(by_slug[s])
            ing_md = "\n".join(f"- {ing}" for ing in matched_local_recipe["ingredients"])
            steps_md = "\n".join(f"{idx+1}. {st}" for idx, st in enumerate(matched_local_recipe["steps"]))
            sections.append(
                f"### Recipe & Ingredients: {matched_local_recipe['title']} ({matched_local_recipe['prep_time']} • {matched_local_recipe['servings']})\n"
                f"**Ingredients:**\n{ing_md}\n\n**Cooking Steps:**\n{steps_md}"
            )
        elif is_recipe_intent:
            ext = await _fetch_external_recipe(question)
            if ext:
                sources_used.append("THEMEALDB_RECIPE_API")
                recipe_payload = ext
                ing_text = " ".join(ext["ingredients"] + [ext["title"]])
                for p in _rank_catalog(catalog, ing_text, top_k=5):
                    _add_recommended(p)
                ing_md = "\n".join(f"- {ing}" for ing in ext["ingredients"])
                steps_md = "\n".join(f"{idx+1}. {st}" for idx, st in enumerate(ext["steps"]))
                sections.append(
                    f"### Recipe & Ingredients: {ext['title']} ({ext.get('area') or 'Global'} • {ext.get('category') or 'Dish'})\n"
                    f"**Ingredients:**\n{ing_md}\n\n**Cooking Steps:**\n{steps_md}"
                )

        # 2. Check kitchen help / troubleshooting / store info
        kitchen_tip = _match_kitchen_tip(q)
        if kitchen_tip:
            if "RUCHI_CULINARY_KB" not in sources_used:
                sources_used.append("RUCHI_CULINARY_KB")
            sections.append(kitchen_tip)

        # 3. Match Ruchi catalog products & direct clickable links via TF-IDF + culinary synonyms
        catalog_matches = _rank_catalog(catalog, question, top_k=6)
        for p in catalog_matches:
            _add_recommended(p)

        if not recommended_products and catalog:
            # Default featured fallback if user says "hello" or broad "show spices"
            for p in catalog[:5]:
                _add_recommended(p)

        if recommended_products:
            # Linkify product mentions inside recipe ingredients/steps/kitchen tips before adding the summary section
            sections = [_linkify_products_in_text(sec, recommended_products) for sec in sections]
            prod_lines = []
            for p in recommended_products[:6]:
                stock_lbl = (
                    f"{p['availableStock']} in stock"
                    if p.get("availableStock") is not None and p["availableStock"] > 0
                    else "Available online"
                )
                pack = f" ({p['unitLabel']})" if p.get("unitLabel") else ""
                prod_lines.append(
                    f"- **[{p['name']}]({p['url']})**{pack} — **Rs. {p['basePrice']}** • {p['categoryName']} • {stock_lbl}"
                )
            sections.append(
                "### Matching Ruchi Products & Direct Store Links (`REAL_AUTHORIZED_DATA`)\n"
                + "\n".join(prod_lines)
                + "\n- **[Browse Full Ruchi Products Catalog](/products)** | **[Search All Spices & Groceries](/search)**"
            )
        elif not sections:
            sections.append(
                "I can help you with any Ruchi Foodline spice, masala, pasta, vermicelli, tea, direct product links, "
                "kitchen troubleshooting tips, or step-by-step recipes & ingredient lists for any dish!\n"
                "- **[Browse All Ruchi Products](/products)**"
            )

        formatted = "\n\n".join(sections)
        provider = get_llm_provider()
        sys_prompt = (
            "You are Ruchi Foodline's Culinary, Recipe & Shopping AI Assistant. "
            "Include accurate prices, direct /products/<slug> links, ingredients, and practical kitchen advice grounded strictly in the provided JSON."
        )
        ctx_json = json.dumps(
            {
                "recommended_products": recommended_products,
                "recipe": recipe_payload,
                "formatted_summary": formatted,
            },
            default=str,
        )
        final_answer = await provider.synthesize(sys_prompt, question, ctx_json)

        return {
            "answer": final_answer,
            "data_sources": sources_used,
            "recommended_products": recommended_products[:6],
            "recipe": recipe_payload,
            "distinction": {
                "observed_data": recommended_products[:6],
                "recommendations": "TF-IDF catalog + culinary recipe RAG",
            },
            "provider": settings.llm_provider,
        }

    # Admin / Inventory BI Mode (parameterized analytics queries)
    inv_analysis = analyze_inventory_intelligence(inv_raw, inv_proc)
    sources_used: list[str] = []
    observed_payload: dict[str, Any] = {}
    recommendation_payload: dict[str, Any] = {}
    sections: list[str] = []

    if any(k in q for k in ["highest sales", "top-performing", "top performing", "best selling", "top products"]):
        top_prods = sales_reader.top_products_by_sales(8)
        sources_used.append("SAMPLE_SALES_DATASET")
        observed_payload["top_products"] = top_prods
        rows = "\n".join(
            f"- `{p['item_identifier']}` ({p['item_type']}): Sales {p['total_sales']:,.2f} | Avg MRP {p['avg_mrp']:.2f}"
            for p in top_prods
        )
        sections.append(
            f"### Observed Top-Performing Sample Items (`SAMPLE_SALES_DATASET` — unverified external dataset)\n{rows}"
        )

    if any(k in q for k in ["categor", "revenue"]):
        top_cats = sales_reader.top_categories_by_revenue(8)
        if "SAMPLE_SALES_DATASET" not in sources_used:
            sources_used.append("SAMPLE_SALES_DATASET")
        observed_payload["top_categories"] = top_cats
        rows = "\n".join(
            f"- **{c['category']}**: Total Sales {c['total_sales']:,.2f} ({c['record_count']} records)"
            for c in top_cats
        )
        sections.append(
            f"### Observed Category Revenue (`SAMPLE_SALES_DATASET` — unverified external dataset)\n{rows}"
        )

    if any(k in q for k in ["outlet", "compare sales", "location"]):
        outlets = sales_reader.outlet_comparison()
        if "SAMPLE_SALES_DATASET" not in sources_used:
            sources_used.append("SAMPLE_SALES_DATASET")
        observed_payload["outlets"] = outlets
        rows = "\n".join(
            f"- **{o['outlet_identifier']}** ({o['outlet_type']}, {o['location_type']}): Total {o['total_sales']:,.2f} | Avg {o['avg_sales']:,.2f}"
            for o in outlets
        )
        sections.append(
            f"### Observed Outlet Sales Comparison (`SAMPLE_SALES_DATASET`)\n{rows}"
        )

    if any(k in q for k in ["low stock", "replenish", "reorder", "out of stock"]):
        reorders = inv_analysis["reorder_recommendations"][:10]
        sources_used.append("SAMPLE_INVENTORY_DATASET")
        observed_payload["low_stock_count"] = inv_analysis["summary"]["low_stock_count"]
        recommendation_payload["rule_based_reorders"] = reorders
        rows = "\n".join(
            f"- **{r['product_name']}** (`{r['product_id']}`): Stock {r['stock_quantity']} vs Reorder Level {r['reorder_level']} -> Recommended Order: **{r['recommended_reorder_quantity']}** [{r['urgency']}]"
            for r in reorders
        )
        sections.append(
            f"### Low Stock & Rule-Based Replenishment (`SAMPLE_INVENTORY_DATASET`)\n"
            f"- **Observed:** {inv_analysis['summary']['low_stock_count']} low-stock items, {inv_analysis['summary']['out_of_stock_count']} out-of-stock items.\n"
            f"- **Rule-Based Recommendations (Formula: `max(Reorder_Quantity, deficit + 0.25 * Sales_Volume)`):**\n{rows}"
        )

    if any(k in q for k in ["expir", "expiry"]):
        exp_alerts = inv_analysis["prioritized_expiry_alerts"][:10]
        if "SAMPLE_INVENTORY_DATASET" not in sources_used:
            sources_used.append("SAMPLE_INVENTORY_DATASET")
        observed_payload["expiry_summary"] = {
            "expired": inv_analysis["summary"]["expired_count"],
            "expiring_7d": inv_analysis["summary"]["expiring_7d_count"],
            "expiring_15d": inv_analysis["summary"]["expiring_15d_count"],
            "expiring_30d": inv_analysis["summary"]["expiring_30d_count"],
        }
        rows = "\n".join(
            f"- **{a['product_name']}** (`{a['product_id']}`): Expires {a['expiration_date']} ({a['days_until_expiry']} days) [{a['bucket']}]"
            for a in exp_alerts
        )
        sections.append(
            f"### Expiry Intelligence (`SAMPLE_INVENTORY_DATASET`, Ref Date: {inv_analysis['reference_date']})\n"
            f"- **Observed Counts:** Expired: {inv_analysis['summary']['expired_count']} | <=7d: {inv_analysis['summary']['expiring_7d_count']} | <=15d: {inv_analysis['summary']['expiring_15d_count']} | <=30d: {inv_analysis['summary']['expiring_30d_count']}\n"
            f"{rows}"
        )

    if "supplier" in q:
        sups = inv_analysis["supplier_summary"][:10]
        if "SAMPLE_INVENTORY_DATASET" not in sources_used:
            sources_used.append("SAMPLE_INVENTORY_DATASET")
        observed_payload["top_suppliers"] = sups
        rows = "\n".join(
            f"- **{s['supplier_name']}** (`{s['supplier_id']}`): {s['product_count']} products | Valuation \${s['total_stock_value']:,.2f} | Avg Turnover {s['avg_turnover_rate']}"
            for s in sups
        )
        sections.append(
            f"### Observed Supplier Concentration (`SAMPLE_INVENTORY_DATASET`)\n{rows}"
        )

    if "turnover" in q:
        if "SAMPLE_INVENTORY_DATASET" not in sources_used:
            sources_used.append("SAMPLE_INVENTORY_DATASET")
        avg_to = inv_analysis["summary"]["avg_turnover_rate"]
        observed_payload["avg_turnover_rate"] = avg_to
        sections.append(
            f"### Inventory Turnover Explanation & Observed Metric (`SAMPLE_INVENTORY_DATASET`)\n"
            f"- **Definition:** Inventory Turnover Rate measures how many times inventory is sold and replaced over a period. Higher turnover indicates fast-moving stock; low turnover (<15 in this sample) signals slow-moving or potential overstock risk.\n"
            f"- **Observed Sample Average:** {avg_to} (Slow-moving items: {inv_analysis['summary']['slow_moving_count']}, High-turnover items: {inv_analysis['summary']['high_turnover_count']})."
        )

    if not sections or any(k in q for k in ["summary", "situation", "overview"]):
        if "SAMPLE_INVENTORY_DATASET" not in sources_used:
            sources_used.append("SAMPLE_INVENTORY_DATASET")
        s = inv_analysis["summary"]
        observed_payload["inventory_summary"] = s
        sections.append(
            f"### Inventory Situation Summary (`SAMPLE_INVENTORY_DATASET` — unverified external sample)\n"
            f"- **Total Records:** {s['total_records']} | **Total Units:** {s['total_stock_units']:,} | **Stock Valuation:** \${s['total_stock_valuation']:,.2f}\n"
            f"- **Observed Risks:** Low Stock: {s['low_stock_count']} | Out of Stock: {s['out_of_stock_count']} | Overstock: {s['overstock_count']} | Expired: {s['expired_count']}\n"
            f"- **Rule-Based Replenishments Suggested:** {s['reorder_recommendation_count']} items."
        )

    if live_inventory:
        sources_used.append("REAL_AUTHORIZED_DATA")
        observed_payload["live_inventory_items"] = len(live_inventory)
        low_live = [i for i in live_inventory if i.get("quantityOnHand", 0) <= i.get("reorderLevel", 0)]
        sections.append(
            f"### Live Transactional Warehouse Stock (`REAL_AUTHORIZED_DATA`)\n"
            f"- **Observed:** {len(live_inventory)} SKU-warehouse records tracked; {len(low_live)} currently at or below reorder threshold."
        )

    formatted_summary = "\n\n".join(sections)
    provider = get_llm_provider()
    system_prompt = (
        "You are Ruchi Foodline's AI Business Intelligence Assistant. "
        "Cite exact data sources, never fabricate metrics, and separate observed numbers from estimates/recommendations."
    )
    context_json = json.dumps(
        {
            "data_sources": sources_used,
            "observed_data": observed_payload,
            "rule_based_recommendations": recommendation_payload,
            "formatted_summary": formatted_summary,
        },
        default=str,
    )
    final_answer = await provider.synthesize(system_prompt, question, context_json)

    return {
        "answer": final_answer,
        "data_sources": sources_used,
        "distinction": {
            "observed_data": observed_payload,
            "recommendations_and_estimates": recommendation_payload,
        },
        "provider": settings.llm_provider,
    }
