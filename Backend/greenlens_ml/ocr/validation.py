"""Rule-based checks on bill values, independent of how they were obtained.

error: impossible or missing, has to be fixed. review: plausible but odd, the user must confirm it.
info: context only.

This answers "do the numbers make sense together?". OCR confidence answers "did the engine read the
text well?". A value can be read confidently and still be invalid, or the other way round.
"""
import math
import re
from dataclasses import asdict, dataclass
from datetime import date
from typing import Optional

from .. import config

CUSTOMER_ID_RE = re.compile(r"^[A-Z0-9][A-Z0-9\-/]{4,24}$")


@dataclass
class Issue:
    rule: str
    severity: str
    fields: list
    message: str

    def to_dict(self):
        return asdict(self)


def _num(v) -> Optional[float]:
    if v is None or v == "":
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _date(v) -> Optional[date]:
    if isinstance(v, date):
        return v
    try:
        return date.fromisoformat(str(v)) if v else None
    except ValueError:
        return None


def _month(v) -> Optional[date]:
    m = re.match(r"^(\d{4})-(\d{2})$", str(v or ""))
    if not m or not 1 <= int(m[2]) <= 12:
        return None
    return date(int(m[1]), int(m[2]), 1)


def validate_bill(values: dict, today: Optional[date] = None) -> list:
    today = today or date.today()
    out = []

    def add(rule, sev, fields, msg):
        out.append(Issue(rule, sev, fields, msg))

    units = _num(values.get("units_consumed"))
    prev, cur = _num(values.get("previous_reading")), _num(values.get("current_reading"))
    solar = _num(values.get("solar_used")) or 0.0
    area = _num(values.get("carpet_area"))

    # --- units -----------------------------------------------------------------------
    if units is None:
        add("UNITS_REQUIRED", "error", ["units_consumed"], "Units consumed (kWh) is required.")
    elif units < 0:
        add("UNITS_NEGATIVE", "error", ["units_consumed"], "Units consumed cannot be negative.")
    elif units > config.HARD_MAX_MONTHLY_UNITS:
        add("UNITS_IMPOSSIBLE", "error", ["units_consumed"],
            f"{units:g} kWh in one billing period is not plausible for a home (limit {config.HARD_MAX_MONTHLY_UNITS:,}). "
            "Check for an extra digit.")
    elif units > config.REVIEW_HIGH_MONTHLY_UNITS:
        add("UNITS_HIGH", "review", ["units_consumed"],
            f"{units:g} kWh is unusually high for a home. Confirm it matches your bill.")
    elif units == 0:
        add("UNITS_ZERO", "review", ["units_consumed"],
            "Zero units consumed. Confirm this is correct (for example, an empty home).")
    if solar < 0:
        add("SOLAR_NEGATIVE", "error", ["solar_used"], "Solar units cannot be negative.")
    elif units is not None and solar > units > 0:
        add("SOLAR_EXCEEDS_UNITS", "review", ["solar_used"], "Solar units are larger than total units used.")

    # --- meter readings ----------------------------------------------------------------
    for name, v in (("previous_reading", prev), ("current_reading", cur)):
        if v is not None and v < 0:
            add("READING_NEGATIVE", "error", [name], "Meter readings cannot be negative.")
    if prev is not None and cur is not None and prev >= 0 and cur >= 0 and units is not None and units >= 0:
        tol = max(config.READING_TOLERANCE_ABS, config.READING_TOLERANCE_REL * units)
        if cur < prev:
            rolled = 10 ** len(str(int(prev))) - prev + cur
            if abs(rolled - units) <= tol:
                add("METER_ROLLOVER", "info", ["previous_reading", "current_reading"],
                    "The meter appears to have rolled over past its maximum; units match after allowing for that.")
            else:
                add("READINGS_INVERTED", "review", ["previous_reading", "current_reading"],
                    f"The current reading ({cur:g}) is lower than the previous reading ({prev:g}).")
        elif abs((cur - prev) - units) > tol:
            add("READINGS_MISMATCH", "review", ["previous_reading", "current_reading", "units_consumed"],
                f"Current minus previous reading is {cur - prev:g}, but units consumed is {units:g}. "
                "One of the three numbers may be misread (some meters also apply a multiplying factor).")

    # --- billing period / month -------------------------------------------------------------
    start, end = _date(values.get("period_start")), _date(values.get("period_end"))
    if start and end:
        if end < start:
            add("PERIOD_REVERSED", "error", ["period_start", "period_end"], "The billing period ends before it starts.")
        else:
            days = (end - start).days + 1
            lo, hi = config.PERIOD_DAYS_TYPICAL
            if not lo <= days <= hi:
                add("PERIOD_LENGTH", "review", ["period_start", "period_end"],
                    f"The billing period is {days} days; most bills cover {lo}-{hi} days.")
    elif values.get("period_start") or values.get("period_end"):
        if (values.get("period_start") and not start) or (values.get("period_end") and not end):
            add("PERIOD_UNREADABLE", "error", ["period_start", "period_end"], "A billing-period date is not a valid date.")

    month = _month(values.get("billing_month"))
    if month is None:
        add("BILLING_MONTH_REQUIRED", "error", ["billing_month"], "Billing month (YYYY-MM) is required.")
    else:
        this_month = date(today.year, today.month, 1)
        if month > this_month:
            add("BILLING_MONTH_FUTURE", "error", ["billing_month"], "The billing month is in the future.")
        else:
            age = (this_month.year - month.year) * 12 + this_month.month - month.month
            if age > config.MAX_BILL_AGE_MONTHS:
                add("BILLING_MONTH_OLD", "review", ["billing_month"],
                    f"This bill is {age} months old. Confirm the billing month.")

    # --- customer id ------------------------------------------------------------------------
    cid = str(values.get("customer_id") or "").strip().upper()
    if cid and (not CUSTOMER_ID_RE.match(cid) or sum(c.isdigit() for c in cid) < 3):
        add("CUSTOMER_ID_FORMAT", "review", ["customer_id"],
            "The customer/consumer number looks unusual (expected 5-25 letters, digits or dashes with several digits).")

    # --- home profile -------------------------------------------------------------------------
    if area is None:
        add("AREA_REQUIRED", "error", ["carpet_area"], "Carpet area (sq ft) is required.")
    else:
        lo, hi = config.AREA_HARD_RANGE
        tlo, thi = config.AREA_TYPICAL_RANGE
        if not lo <= area <= hi:
            add("AREA_IMPOSSIBLE", "error", ["carpet_area"], f"Carpet area must be between {lo:g} and {hi:,.0f} sq ft.")
        elif not tlo <= area <= thi:
            add("AREA_UNUSUAL", "review", ["carpet_area"], f"{area:g} sq ft is outside the usual {tlo:g}-{thi:,.0f} range. Confirm it.")
    if not values.get("home_type"):
        add("HOME_TYPE_REQUIRED", "error", ["home_type"], "Housing type is required.")
    return [i.to_dict() for i in out]


def blocking(issues: list) -> list:
    return [i for i in issues if i["severity"] == "error"]


def unacknowledged(issues: list, acknowledged: list) -> list:
    ack = set(acknowledged or [])
    return [i for i in issues if i["severity"] == "review" and i["rule"] not in ack]
