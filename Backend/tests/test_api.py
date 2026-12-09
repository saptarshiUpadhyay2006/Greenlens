import io
import pytest
from fastapi.testclient import TestClient
import main
import billgen as g

H = {"x-internal-token": "test-token"}


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


def post_bill(client, data, name="bill.pdf", headers=H):
    return client.post("/parse-bill", files={"file": (name, data, "application/octet-stream")}, headers=headers)


def test_parse_bill_returns_fields_issues_and_confidence_note(client):
    t = g.truth(1)
    r = post_bill(client, g.make_pdf(t, "colon"))
    assert r.status_code == 200
    j = r.json()
    assert j["fields"]["units_consumed"]["value"] == t["units_consumed"]
    assert j["document"]["source"] == "pdf_text" and "calibrated" in j["confidence_note"]
    assert {i["rule"] for i in j["issues"]} >= {"HOME_TYPE_REQUIRED"}  # not on the bill -> asked, never invented


def test_internal_endpoints_require_the_service_token(client):
    assert post_bill(client, b"%PDF-", headers={}).status_code == 401
    assert post_bill(client, b"%PDF-", headers={"x-internal-token": "wrong"}).status_code == 401
    assert client.post("/validate-bill", json={}).status_code == 401
    assert client.post("/anomaly-check", json={"history": [], "current": {"billing_month": "2026-12", "units": 1}}).status_code == 401


def test_unreadable_upload_is_an_error_not_a_fabricated_success(client):
    for blob, status in ((b"not an image", 422), (b"", 422), (b"%PDF-1.4 garbage", 422)):
        r = post_bill(client, blob)
        assert r.status_code == status and "fields" not in r.json()


def test_oversized_upload_rejected(client, monkeypatch):
    monkeypatch.setattr("greenlens_ml.config.MAX_UPLOAD_BYTES", 100)
    assert post_bill(client, b"%PDF-" + b"0" * 500).status_code == 413


def test_validate_bill(client):
    r = client.post("/validate-bill", json={"units_consumed": -3}, headers=H).json()
    assert "UNITS_NEGATIVE" in {i["rule"] for i in r["issues"]}


def test_anomaly_endpoint(client):
    body = {"history": [{"billing_month": f"2026-0{m}", "units": 200} for m in range(1, 6)],
            "current": {"billing_month": "2026-06", "units": 700}}
    assert client.post("/anomaly-check", json=body, headers=H).json()["status"] == "unusual_high"


def test_electricity_input_validation(client):
    ok = {"homeType": "Apartment", "carpetArea_sqft": 900, "monthly_unitsUsed_kwh": 200}
    assert client.post("/calculate-electricity", json=ok).status_code == 200
    for bad in ({"monthly_unitsUsed_kwh": -1}, {"carpetArea_sqft": 0}, {"carpetArea_sqft": -5},
                {"monthly_solarUsed_kwh": 1e9}, {"homeType": ""}):
        assert client.post("/calculate-electricity", json={**ok, **bad}).status_code == 422, bad


def test_negative_distance_no_longer_mints_tokens(client):
    assert client.post("/calculate-travel", json={"vehicle_type": "Car", "kmCovered": -100000}).status_code == 422
    assert client.post("/calculate-travel", json={"vehicle_type": "Car", "kmCovered": 50}).status_code == 200


def test_health_reports_what_is_really_available(client):
    j = client.get("/health").json()
    assert j["benchmark_model"] and "ocr_available" in j


def test_cors_is_not_wildcard(client):
    r = client.options("/calculate-electricity", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert r.headers.get("access-control-allow-origin") != "*"
    assert "evil.example" not in r.headers.get("access-control-allow-origin", "")
