from greenlens_ml.anomaly import check_anomaly


def hist(*units):
    return [{"billing_month": f"2026-{i + 1:02d}", "units": u} for i, u in enumerate(units)]


def cur(u, month="2026-12"):
    return {"billing_month": month, "units": u}


def test_no_alert_without_enough_history():
    r = check_anomaly(hist(200, 210), cur(900))
    assert r["status"] == "insufficient_history" and not r["flagged"] and r["n_history"] == 2


def test_normal_month_is_not_flagged():
    assert check_anomaly(hist(200, 210, 190, 205, 215), cur(220))["status"] == "normal"


def test_large_jump_is_flagged_with_explanation():
    r = check_anomaly(hist(200, 210, 190, 205, 215), cur(600))
    assert r["status"] == "unusual_high" and r["flagged"]
    assert "2.9x" in r["message"] and "median of 205" in r["message"] and r["caveats"]


def test_large_drop_is_flagged():
    assert check_anomaly(hist(400, 410, 390, 405), cur(120))["status"] == "unusual_low"


def test_stable_history_does_not_flag_tiny_changes():
    # identical history has zero spread; a 5% change must not become an alert
    assert check_anomaly(hist(300, 300, 300, 300), cur(315))["status"] == "normal"


def test_requires_practical_size_not_just_statistical():
    # z can be large on a tight history, but +20% is below the 1.5x rule
    assert check_anomaly(hist(200, 201, 199, 200), cur(240))["status"] == "normal"


def test_current_month_is_excluded_from_its_own_baseline():
    r = check_anomaly(hist(200, 210, 190, 205) + [{"billing_month": "2026-12", "units": 900}], cur(900))
    assert r["n_history"] == 4 and r["status"] == "unusual_high"


def test_uses_only_most_recent_twelve():
    r = check_anomaly([{"billing_month": f"2025-{m:02d}", "units": 1000} for m in range(1, 13)] + hist(200, 210, 190, 205, 215, 200, 205, 210, 195, 200, 205, 200), cur(210))
    assert r["n_history"] == 12 and r["median_units"] < 250
