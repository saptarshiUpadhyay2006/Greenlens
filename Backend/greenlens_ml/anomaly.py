"""Flags a bill that is far from the user's own history.

A robust z-score (median/MAD) plus a minimum ratio, so small swings on a very flat history don't
trigger it. Nothing is flagged until there are ANOMALY_MIN_HISTORY earlier bills.

"Unusual" only says the number is different. It could be the season, guests, a new appliance, a meter
or typing mistake, or a real fault.
"""
import statistics
from typing import List

from . import config


def check_anomaly(history: List[dict], current: dict) -> dict:
    """history: [{billing_month: 'YYYY-MM', units: float}]; current: same shape."""
    cur_month, cur_units = current["billing_month"], float(current["units"])
    prior = {}
    for h in history:
        if h["billing_month"] != cur_month:      # the bill being checked is never part of its own baseline
            prior[h["billing_month"]] = float(h["units"])
    months = sorted(prior)[-config.ANOMALY_MAX_HISTORY:]
    values = [prior[m] for m in months]
    n = len(values)
    base = {"n_history": n, "min_history": config.ANOMALY_MIN_HISTORY, "billing_month": cur_month, "units": cur_units}
    if n < config.ANOMALY_MIN_HISTORY:
        return {**base, "status": "insufficient_history", "flagged": False,
                "message": f"Anomaly checks need at least {config.ANOMALY_MIN_HISTORY} earlier bills; "
                           f"you have {n}. Nothing was flagged."}
    med = statistics.median(values)
    mad = statistics.median(abs(v - med) for v in values)
    scale = max(1.4826 * mad, config.ANOMALY_SCALE_FLOOR_FRAC * med, 1.0)
    z = (cur_units - med) / scale
    ratio = cur_units / med if med > 0 else None
    status = "normal"
    if abs(z) >= config.ANOMALY_Z_THRESHOLD:
        if z > 0 and (ratio is None or ratio >= config.ANOMALY_MIN_RATIO_HIGH):
            status = "unusual_high"
        elif z < 0 and ratio is not None and ratio <= config.ANOMALY_MAX_RATIO_LOW:
            status = "unusual_low"
    detail = {**base, "status": status, "flagged": status != "normal", "median_units": round(med, 1),
              "robust_z": round(z, 2), "ratio_to_median": round(ratio, 2) if ratio is not None else None,
              "compared_months": months}
    if status == "normal":
        detail["message"] = (f"{cur_units:g} kWh is in line with your last {n} bills (median {med:g} kWh).")
    else:
        word = "higher" if status == "unusual_high" else "lower"
        detail["message"] = (f"{cur_units:g} kWh is {ratio:.1f}x your median of {med:g} kWh over the last {n} bills "
                             f"(robust z-score {z:+.1f}), so it is flagged as unusually {word}.")
        detail["caveats"] = ["This only says the number differs from your own past bills. Seasons, guests, new "
                             "appliances, meter problems or a typing/OCR mistake can all cause it; it is not a "
                             "diagnosis of a fault.",
                             "Fewer than 12 months of history cannot account for seasonal patterns."]
    return detail
