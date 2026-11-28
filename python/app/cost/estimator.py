"""
Construction cost estimate for a generated plan.

Uses the per-square-foot method common for Indian residential projects:
built-up area x rate for the chosen quality tier, split into the usual
thumb-rule shares (steel ~25%, cement ~16%, ...) with material
quantities from the per-sq-ft thumb rules. Rates live in rates.json.
"""

import json
from functools import lru_cache
from pathlib import Path

RATES_PATH = Path(__file__).with_name("rates.json")
SQFT_PER_M2 = 10.7639


@lru_cache(maxsize=1)
def load_rates(path=RATES_PATH):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def estimate_cost(plan, quality="standard", rates=None):
    rates = rates or load_rates()
    if quality not in rates["tiers"]:
        raise ValueError(f"Unknown quality tier '{quality}'. Use one of: {', '.join(rates['tiers'])}.")

    sqft = plan["metrics"]["built_up_area"] * SQFT_PER_M2
    spread = rates.get("range_percent", 10) / 100

    tiers = {}
    for key, tier in rates["tiers"].items():
        total = sqft * tier["rate_per_sqft"]
        tiers[key] = {
            "label": tier["label"],
            "description": tier["description"],
            "rate_per_sqft": tier["rate_per_sqft"],
            "total": round(total),
            "low": round(total * (1 - spread)),
            "high": round(total * (1 + spread)),
        }

    total = tiers[quality]["total"]
    breakdown = [
        {"item": item, "percent": pct, "amount": round(total * pct / 100)}
        for item, pct in rates["breakdown_percent"].items()
    ]
    quantities = [
        {"item": item, "quantity": round(sqft * q["quantity"]), "unit": q["unit"]}
        for item, q in rates["quantities_per_sqft"].items()
    ]
    return {
        "currency": rates["currency"],
        "year": rates.get("year"),
        "quality": quality,
        "built_up_sqft": round(sqft),
        "total": total,
        "tiers": tiers,
        "breakdown": breakdown,
        "quantities": quantities,
        "note": rates["note"],
    }
