import json
import pytest
from greenlens_ml import config
from greenlens_ml.benchmark import ARTIFACT_DIR, Benchmark, dwelling_class
from greenlens_ml.emissions import calculate_electricity, calculate_solar, calculate_travel, explain_change

B = Benchmark()


def test_benchmark_is_never_negative_and_ordered():
    for cls in ("Apartment", "Villa"):
        for area in (50, 300, 900, 2500, 40000):
            p = B.predict(area, cls)
            assert 0 < p["p10_kwh"] <= p["p50_kwh"] <= p["p90_kwh"]


def test_more_floor_area_never_lowers_the_median():
    for cls in ("Apartment", "House"):
        v = [B.predict(a, cls)["p50_kwh"] for a in range(200, 6000, 50)]
        assert all(b >= a - 1e-6 for a, b in zip(v, v[1:]))


def test_contributions_add_up_to_the_prediction():
    p = B.predict(1200, "Apartment")
    total = p["starting_estimate_kwh"] + sum(p["contributions_kwh"].values())
    assert total == pytest.approx(p["p50_kwh"], abs=0.5)


def test_home_type_mapping_and_unknown():
    assert dwelling_class("independent-house") == "house" and dwelling_class("Independent House") == "house"
    assert dwelling_class("Flat") == "apartment" and dwelling_class("Other") is None and dwelling_class("") is None
    assert B.predict(900, "Other") is None


def test_reproducible_metrics_are_published_and_honest():
    m = json.loads((ARTIFACT_DIR / "benchmark_meta.json").read_text())
    h = m["holdout"]
    assert h["model_p50"]["MAE"] < h["baseline_global_median"]["MAE"]
    assert h["model_p50"]["MAE"] < h["baseline_dwelling_type_median"]["MAE"]
    assert abs(h["interval_p10_p90_coverage"] - 0.8) < 0.03
    assert m["limitations"] and "U.S." in m["data"]["reference_population"]


def test_electricity_uses_actual_units_for_co2_and_reference_for_reward():
    r = calculate_electricity("Apartment", 900, 200, 0, B, [])
    assert r["user_co2_footprint_kg"] == pytest.approx(200 * config.EMISSION_FACTOR_KG_PER_KWH, abs=0.01)
    assert r["baseline"]["source"] == "reference_model" and r["tokens_awarded"] > 0
    assert r["benchmark"]["available"] and "U.S." in r["benchmark"]["explanation"]["caveat"]


def test_no_reward_when_not_below_baseline_and_reason_given():
    r = calculate_electricity("Apartment", 900, 5000, 0, B, [])
    assert r["tokens_awarded"] == 0 and "not below" in r["tokens_reason"]


def test_personal_history_replaces_reference_once_there_is_enough():
    r = calculate_electricity("Apartment", 900, 150, 0, B, [300, 310, 290, 305])
    assert r["baseline"]["source"] == "personal_history" and r["baseline"]["expected_kwh"] == 302.5
    r2 = calculate_electricity("Apartment", 900, 150, 0, B, [300, 310])
    assert r2["baseline"]["source"] == "reference_model"


def test_unsupported_home_type_has_no_benchmark_and_no_invented_reward():
    r = calculate_electricity("Other", 900, 100, 0, B, [])
    assert not r["benchmark"]["available"] and r["tokens_awarded"] == 0 and r["baseline"] is None


def test_model_missing_degrades_instead_of_crashing():
    r = calculate_electricity("Apartment", 900, 100, 0, None, [])
    assert r["benchmark"]["available"] is False and r["user_co2_footprint_kg"] > 0


def test_reward_is_capped():
    r = calculate_electricity("House", 20000, 0, 0, B, [])
    assert r["tokens_awarded"] <= config.MAX_TOKENS_PER_ACTION


def test_solar_offsets_net_use_and_clamps_at_zero():
    assert calculate_electricity("Apartment", 900, 100, 400, B, [])["net_kwh"] == 0


def test_change_explanation_is_exact_arithmetic():
    c = explain_change(412, 300, "2026-10")
    assert c["delta_kwh"] == 112 and c["delta_co2_kg"] == pytest.approx(112 * 0.384, abs=0.01)
    assert "higher" in c["text"] and "37%" in c["text"] and "2026-10" in c["text"]
    assert explain_change(100, None, None) is None


def test_travel_and_solar():
    assert calculate_travel("Bicycle", 30)["user_co2_footprint_kg"] == 0
    assert calculate_travel("hoverboard", 10)["vehicle_type_used"] == "Other"
    assert calculate_travel("Car", 1000)["tokens_awarded"] == 0
    assert calculate_solar(100)["tokens_awarded"] == 60
