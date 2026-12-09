"""Carbon, benchmark comparison, token and explanation logic. Pure functions, no I/O."""
import math
import statistics
from typing import List, Optional

from . import config
from .benchmark import Benchmark


def _tokens(saved_kg: float) -> int:
    return min(config.MAX_TOKENS_PER_ACTION, config.BASE_TOKENS + int(saved_kg * config.TOKENS_PER_KG_SAVED))


def explain_change(net_kwh: float, previous_net_kwh: Optional[float], previous_month: Optional[str]) -> Optional[dict]:
    """Exact arithmetic explanation of a month-on-month change (CO2 = kWh x constant factor)."""
    if previous_net_kwh is None:
        return None
    f = config.EMISSION_FACTOR_KG_PER_KWH
    d_kwh, d_co2 = net_kwh - previous_net_kwh, (net_kwh - previous_net_kwh) * f
    pct = (d_kwh / previous_net_kwh * 100) if previous_net_kwh > 0 else None
    since = f" than {previous_month}" if previous_month else " than your previous bill"
    if abs(d_kwh) < 1e-9:
        text = f"Your grid electricity use is unchanged{since}, so your estimated emissions are unchanged."
    else:
        pct_s = f"{abs(pct):.0f}% " if pct is not None else ""
        text = (f"Your estimated emissions are {pct_s}{'higher' if d_kwh > 0 else 'lower'}{since} "
                f"({d_co2:+.1f} kg CO2e) because your grid electricity use {'rose' if d_kwh > 0 else 'fell'} "
                f"from {previous_net_kwh:g} to {net_kwh:g} kWh. Emissions here are kWh multiplied by a fixed "
                f"{f:g} kg/kWh factor, so the change comes entirely from the change in kWh.")
    return {"delta_kwh": round(d_kwh, 1), "delta_co2_kg": round(d_co2, 2),
            "delta_pct": round(pct, 1) if pct is not None else None, "text": text}


def calculate_electricity(home_type: str, area_sqft: float, units_kwh: float, solar_kwh: float,
                          benchmark: Optional[Benchmark], history_units: List[float],
                          previous_net_units: Optional[float] = None, previous_month: Optional[str] = None) -> dict:
    f = config.EMISSION_FACTOR_KG_PER_KWH
    net = max(0.0, units_kwh - solar_kwh)
    co2 = net * f

    bench = None
    pred = benchmark.predict(area_sqft, home_type) if benchmark else None
    if pred:
        pos = ("below_range" if net < pred["p10_kwh"] else "below_typical" if net < pred["p50_kwh"]
               else "within_typical_range" if net <= pred["p90_kwh"] else "above_range")
        bench = {"available": True, **pred, "expected_co2_kg_p50": round(pred["p50_kwh"] * f, 2),
                 "position": pos, "explanation": benchmark.explain(pred, area_sqft)}
    else:
        reason = ("The benchmark model is not loaded." if not benchmark
                  else f"No benchmark exists for housing type '{home_type}'.")
        bench = {"available": False, "reason": reason}

    # Which baseline decides the reward: the user's own history once there is enough, else the reference model.
    hist = [h for h in history_units][-config.ANOMALY_MAX_HISTORY:]
    if len(hist) >= config.ANOMALY_MIN_HISTORY:
        baseline = {"source": "personal_history", "expected_kwh": round(statistics.median(hist), 1),
                    "label": f"the median of your last {len(hist)} bills"}
    elif bench["available"]:
        baseline = {"source": "reference_model", "expected_kwh": bench["p50_kwh"],
                    "label": "the typical use of similar homes in the reference data"}
    else:
        baseline = None

    tokens, reason, saved = 0, None, 0.0
    if baseline is None:
        reason = "No baseline is available to compare against, so no reward was calculated."
    elif net < baseline["expected_kwh"]:
        saved = (baseline["expected_kwh"] - net) * f
        tokens = _tokens(saved)
        reason = f"Your net use ({net:g} kWh) is below {baseline['label']} ({baseline['expected_kwh']:g} kWh)."
    else:
        reason = f"Your net use ({net:g} kWh) is not below {baseline['label']} ({baseline['expected_kwh']:g} kWh)."

    return {"status": "success", "net_kwh": round(net, 2), "emission_factor_kg_per_kwh": f,
            "user_co2_footprint_kg": round(co2, 2), "co2_saved_kg": round(saved, 2),
            "tokens_awarded": tokens, "tokens_reason": reason, "baseline": baseline, "benchmark": bench,
            "change": explain_change(net, previous_net_units, previous_month)}


def normalise_vehicle(v: str) -> str:
    key = (v or "").strip().lower()
    for name in config.VEHICLE_FACTORS_PER_KM:
        if name.lower() == key:
            return name
    return "Other"


def calculate_travel(vehicle_type: str, km: float) -> dict:
    used = normalise_vehicle(vehicle_type)
    co2 = km * config.VEHICLE_FACTORS_PER_KM[used]
    bench = config.AVERAGE_MONTHLY_TRAVEL_CO2_KG
    saved = max(0.0, bench - co2)
    tokens = _tokens(saved) if co2 < bench else 0
    return {"status": "success", "vehicle_type_used": used, "user_co2_footprint_kg": round(co2, 2),
            "benchmark_co2_kg": bench, "tokens_awarded": tokens, "co2_saved_kg": round(saved, 2)}


def calculate_solar(units_generated_kwh: float) -> dict:
    co2 = units_generated_kwh * config.EMISSION_FACTOR_KG_PER_KWH
    tokens = min(config.MAX_TOKENS_PER_ACTION,
                 config.BASE_TOKENS + int(math.floor(units_generated_kwh * config.SOLAR_TOKENS_PER_KWH)))
    return {"status": "success", "co2_avoided_kg": round(co2, 2), "tokens_awarded": tokens}
