"""
AI Product Recommendation Engine.

Supports:
1. Content-based similarity (category, attributes, description, price tier)
   for new customers or "Similar Products" without fabricating history.
2. Frequently bought together (co-occurrence from observed real orders).
3. Personalized recommendations from real customer browsing/purchase history.
"""

from __future__ import annotations

from collections import Counter
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


def _product_text(p: dict[str, Any]) -> str:
    attrs = " ".join(
        f"{a.get('attrKey', '')} {a.get('attrValue', '')}"
        for a in p.get("attributes", [])
    )
    return " ".join(
        [
            str(p.get("name", "")),
            str(p.get("categoryName", "")),
            str(p.get("shortDescription", "")),
            str(p.get("description", "")),
            attrs,
        ]
    ).strip()


def recommend_products(
    products: list[dict[str, Any]],
    target_product_id: str | None = None,
    viewed_product_ids: list[str] | None = None,
    purchased_product_ids: list[str] | None = None,
    order_co_occurrences: list[list[str]] | None = None,
    limit: int = 6,
) -> dict[str, Any]:
    if not products:
        return {
            "strategy": "CONTENT_BASED",
            "disclaimer": "No catalog products available for recommendation.",
            "recommendations": [],
            "frequently_bought_together": [],
        }

    viewed_ids = [pid for pid in (viewed_product_ids or []) if pid]
    purchased_ids = [pid for pid in (purchased_product_ids or []) if pid]
    id_to_idx = {str(p["id"]): idx for idx, p in enumerate(products)}

    corpus = [_product_text(p) for p in products]
    vectorizer = TfidfVectorizer(stop_words="english", max_features=500)
    tfidf = vectorizer.fit_transform(corpus)
    sim_matrix = cosine_similarity(tfidf)

    # Anchor profile: purchased > viewed > target_product_id > featured cold-start
    anchor_weights: dict[int, float] = {}
    if target_product_id and target_product_id in id_to_idx:
        anchor_weights[id_to_idx[target_product_id]] = 1.0
    for pid in viewed_ids:
        if pid in id_to_idx:
            anchor_weights[id_to_idx[pid]] = anchor_weights.get(id_to_idx[pid], 0.0) + 0.6
    for pid in purchased_ids:
        if pid in id_to_idx:
            anchor_weights[id_to_idx[pid]] = anchor_weights.get(id_to_idx[pid], 0.0) + 1.2

    excluded_ids = set(purchased_ids)
    if target_product_id:
        excluded_ids.add(target_product_id)

    if anchor_weights:
        strategy = (
            "HYBRID_PERSONALIZED_CONTENT"
            if (viewed_ids or purchased_ids)
            else "CONTENT_BASED_SIMILAR_PRODUCTS"
        )
        scores = np.zeros(len(products), dtype=float)
        total_w = sum(anchor_weights.values()) or 1.0
        for idx, weight in anchor_weights.items():
            scores += (weight / total_w) * sim_matrix[idx]

        ranked_indices = np.argsort(-scores)
        recs = []
        for idx in ranked_indices:
            p = products[int(idx)]
            pid = str(p["id"])
            if pid in excluded_ids or not p.get("isActive", True):
                continue
            recs.append(
                {
                    "product_id": pid,
                    "sku": p.get("sku"),
                    "name": p.get("name"),
                    "category_name": p.get("categoryName"),
                    "base_price": p.get("basePrice"),
                    "score": round(float(scores[int(idx)]), 4),
                    "reason": (
                        "Similar category and attributes to items you viewed/purchased"
                        if (viewed_ids or purchased_ids)
                        else "Similar spices & pantry attributes"
                    ),
                }
            )
            if len(recs) >= limit:
                break
    else:
        strategy = "COLD_START_CONTENT_AND_FEATURED"
        sorted_products = sorted(
            [p for p in products if p.get("isActive", True)],
            key=lambda p: (1 if p.get("isFeatured") else 0, float(p.get("avgRating", 0))),
            reverse=True,
        )
        recs = [
            {
                "product_id": str(p["id"]),
                "sku": p.get("sku"),
                "name": p.get("name"),
                "category_name": p.get("categoryName"),
                "base_price": p.get("basePrice"),
                "score": 1.0 if p.get("isFeatured") else 0.75,
                "reason": "Popular pantry essential (new-customer content-based selection; no fabricated history)",
            }
            for p in sorted_products[:limit]
        ]

    # Frequently bought together from real observed orders
    fbt: list[dict[str, Any]] = []
    if target_product_id and order_co_occurrences:
        co_counts: Counter[str] = Counter()
        for basket in order_co_occurrences:
            if target_product_id in basket:
                for item_id in basket:
                    if item_id != target_product_id:
                        co_counts[item_id] += 1
        prod_map = {str(p["id"]): p for p in products}
        for co_id, cnt in co_counts.most_common(limit):
            if co_id in prod_map:
                p = prod_map[co_id]
                fbt.append(
                    {
                        "product_id": co_id,
                        "name": p.get("name"),
                        "base_price": p.get("basePrice"),
                        "co_occurrence_count": cnt,
                        "reason": f"Observed together in {cnt} real order(s)",
                    }
                )

    return {
        "strategy": strategy,
        "source_label": "REAL_AUTHORIZED_DATA",
        "recommendations": recs,
        "frequently_bought_together": fbt,
    }
