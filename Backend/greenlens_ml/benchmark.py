"""Expected monthly electricity use for a home of a given size and type.

Three XGBoost quantile models (P10 / P50 / P90) trained by training/train_benchmark.py on the
U.S. EIA RECS 2020 survey. Explanations use XGBoost's native per-feature contributions (exact,
additive, no extra dependency). See artifacts/benchmark_meta.json for metrics and limitations.
"""
import json
from pathlib import Path
from typing import Optional

import numpy as np
import xgboost as xgb

ARTIFACT_DIR = Path(__file__).resolve().parent.parent / "artifacts"
HOUSE_WORDS = {"house", "bungalow", "villa", "independent house", "independent-house", "farmhouse",
               "farm house", "row house", "independenthouse"}
APARTMENT_WORDS = {"apartment", "flat"}
AREA_TRAIN_RANGE = (200.0, 15000.0)


def dwelling_class(home_type: str) -> Optional[str]:
    t = (home_type or "").strip().lower().replace("_", " ")
    if t in APARTMENT_WORDS:
        return "apartment"
    if t in HOUSE_WORDS or t.replace("-", " ") in HOUSE_WORDS:
        return "house"
    return None


class Benchmark:
    def __init__(self, directory: Path = ARTIFACT_DIR):
        self.meta = json.loads((directory / "benchmark_meta.json").read_text())
        self.boosters = {}
        for q in (10, 50, 90):
            b = xgb.Booster()
            b.load_model(str(directory / f"benchmark_q{q:02d}.json"))
            self.boosters[q] = b

    @property
    def version(self) -> str:
        return self.meta["model_version"]

    def predict(self, area_sqft: float, home_type: str) -> Optional[dict]:
        cls = dwelling_class(home_type)
        if cls is None:
            return None
        lo, hi = AREA_TRAIN_RANGE
        area = min(max(float(area_sqft), lo), hi)
        x = xgb.DMatrix(np.array([[area, 1.0 if cls == "house" else 0.0]]), feature_names=None)
        raw = [float(self.boosters[q].predict(x)[0]) for q in (10, 50, 90)]
        p10, p50, p90 = np.sort(np.maximum(raw, 1.0))
        contrib = self.boosters[50].predict(x, pred_contribs=True)[0]
        return {
            "dwelling_class": cls,
            "area_used_sqft": area,
            "area_outside_training_range": not lo <= float(area_sqft) <= hi,
            "p10_kwh": round(float(p10), 1), "p50_kwh": round(float(p50), 1), "p90_kwh": round(float(p90), 1),
            "contributions_kwh": {"floor_area": round(float(contrib[0]), 1),
                                  "dwelling_type": round(float(contrib[1]), 1)},
            "starting_estimate_kwh": round(float(contrib[2]), 1),
        }

    def explain(self, pred: dict, area_sqft: float) -> dict:
        h = self.meta["holdout"]
        c, base, cls = pred["contributions_kwh"], pred["starting_estimate_kwh"], pred["dwelling_class"]
        kind = "an apartment" if cls == "apartment" else "a house"

        def part(label, v):
            return f"{label} {'raises' if v >= 0 else 'lowers'} it by about {abs(v):.0f} kWh"
        text = (f"For {kind} of {area_sqft:g} sq ft, the typical (median) monthly use in the reference data is "
                f"about {pred['p50_kwh']:.0f} kWh, and 80% of similar homes fall between {pred['p10_kwh']:.0f} and "
                f"{pred['p90_kwh']:.0f} kWh. Starting from {base:.0f} kWh for an average home in the data, "
                f"{part('its floor area', c['floor_area'])} and {part('its dwelling type', c['dwelling_type'])}.")
        return {
            "text": text,
            "reference_population": self.meta["data"]["reference_population"],
            "caveat": ("Floor area and dwelling type explain only a small share of why households differ "
                       f"(hold-out R² {h['model_p50']['R2']:.2f}), so this is a reference range, not a forecast of "
                       "your bill. The reference data is from U.S. homes."),
            "model_version": self.version,
        }
