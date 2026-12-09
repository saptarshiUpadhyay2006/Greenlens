from datetime import date
from greenlens_ml.ocr.validation import blocking, unacknowledged, validate_bill

TODAY = date(2026, 12, 9)
GOOD = {"customer_id": "100245879", "units_consumed": 412, "previous_reading": 10250, "current_reading": 10662,
        "period_start": "2026-10-05", "period_end": "2026-11-04", "billing_month": "2026-11",
        "carpet_area": 950, "home_type": "Apartment"}


def rules(values, **kw):
    return {i["rule"]: i["severity"] for i in validate_bill({**GOOD, **values}, TODAY)}


def test_clean_bill_has_no_issues():
    assert validate_bill(GOOD, TODAY) == []


def test_required_and_impossible_values_are_errors():
    assert rules({"units_consumed": None})["UNITS_REQUIRED"] == "error"
    assert rules({"units_consumed": -5})["UNITS_NEGATIVE"] == "error"
    assert rules({"units_consumed": 250_000, "previous_reading": None, "current_reading": None})["UNITS_IMPOSSIBLE"] == "error"
    assert rules({"billing_month": "2027-03"})["BILLING_MONTH_FUTURE"] == "error"
    assert rules({"billing_month": "11/2026"})["BILLING_MONTH_REQUIRED"] == "error"
    assert rules({"carpet_area": 5})["AREA_IMPOSSIBLE"] == "error"
    assert rules({"home_type": ""})["HOME_TYPE_REQUIRED"] == "error"
    assert rules({"period_start": "2026-11-10", "period_end": "2026-11-01"})["PERIOD_REVERSED"] == "error"


def test_suspicious_but_possible_values_need_review():
    assert rules({"units_consumed": 1800, "current_reading": 12050})["UNITS_HIGH"] == "review"
    assert rules({"units_consumed": 0, "current_reading": 10250})["UNITS_ZERO"] == "review"
    assert rules({"carpet_area": 12000})["AREA_UNUSUAL"] == "review"
    assert rules({"customer_id": "ABCDE"})["CUSTOMER_ID_FORMAT"] == "review"
    assert rules({"period_end": "2026-12-30"})["PERIOD_LENGTH"] == "review"
    assert rules({"billing_month": "2023-01"})["BILLING_MONTH_OLD"] == "review"


def test_readings_must_agree_with_units():
    assert rules({"units_consumed": 300})["READINGS_MISMATCH"] == "review"
    assert rules({"current_reading": 9000})["READINGS_INVERTED"] == "review"


def test_meter_rollover_is_recognised_not_flagged():
    r = rules({"previous_reading": 99900, "current_reading": 312, "units_consumed": 412})
    assert r == {"METER_ROLLOVER": "info"}


def test_review_issues_can_be_acknowledged_errors_cannot():
    issues = validate_bill({**GOOD, "units_consumed": 300, "billing_month": "2027-03"}, TODAY)
    assert {i["rule"] for i in blocking(issues)} == {"BILLING_MONTH_FUTURE"}
    pending = unacknowledged(issues, ["READINGS_MISMATCH"])
    assert pending == []
    assert [i["rule"] for i in unacknowledged(issues, [])] == ["READINGS_MISMATCH"]


def test_non_numeric_values_do_not_crash():
    assert rules({"units_consumed": "abc"})["UNITS_REQUIRED"] == "error"
    assert "READINGS_MISMATCH" not in rules({"previous_reading": "x"})
