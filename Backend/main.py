"""GreenLens ML service (FastAPI).

  GET  /, /health              status, model version, whether Tesseract is installed
  POST /parse-bill             OCR + field extraction + validation        (internal)
  POST /validate-bill          validate user-corrected values             (internal)
  POST /anomaly-check          compare a bill with the user's history     (internal)
  POST /prepare-image          dHash + downscaled copy of a proof photo   (internal)
  POST /calculate-electricity  CO2, benchmark, tokens, explanation
  POST /calculate-travel, /calculate-solar
"""
import hmac
import logging
import os
from contextlib import asynccontextmanager

import uvicorn
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from greenlens_ml import config
from greenlens_ml.anomaly import check_anomaly
from greenlens_ml.benchmark import Benchmark
from greenlens_ml.images import BadImage, prepare_image
from greenlens_ml.emissions import calculate_electricity, calculate_solar, calculate_travel
from greenlens_ml.ocr import OcrUnavailable, UnsupportedFile, extract_fields, read_document, tesseract_version
from greenlens_ml.ocr.validation import validate_bill
from greenlens_ml.schemas import AnomalyRequest, BillValues, ElectricityData, SolarData, TravelData

log = logging.getLogger("greenlens.ml")
app_state = {}

CONFIDENCE_NOTE = ("Word scores are the OCR engine's own 0-100 score for the words a value was read from, "
                   "scaled to 0-1. They are not calibrated probabilities. PDFs with a text layer are read "
                   "directly, so they have no OCR score. Validation issues are reported separately.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        app_state["benchmark"] = Benchmark()
        log.info("benchmark model %s loaded", app_state["benchmark"].version)
    except Exception as e:  # keep serving; the benchmark is reported as unavailable
        app_state["benchmark"] = None
        log.error("benchmark model failed to load: %s", e)
    if not config.internal_token() and not config.allow_unauthenticated():
        log.warning("ML_INTERNAL_TOKEN is not set: internal endpoints will refuse requests")
    if tesseract_version() is None:
        log.warning("Tesseract is not installed: image and scanned-PDF bills cannot be read")
    yield
    app_state.clear()


app = FastAPI(title="GreenLens ML Service", version="2.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.allowed_origins(), allow_credentials=False,
                   allow_methods=["GET", "POST"], allow_headers=["*"])


def require_internal(x_internal_token: str = Header(default="")):
    expected = config.internal_token()
    if not expected:
        if config.allow_unauthenticated():
            return
        raise HTTPException(503, "Service authentication is not configured.")
    if not hmac.compare_digest(x_internal_token.encode(), expected.encode()):
        raise HTTPException(401, "Invalid service token.")


@app.get("/")
@app.get("/health")
def health():
    b = app_state.get("benchmark")
    return {"message": "GreenLens ML service is running", "benchmark_model": b.version if b else None,
            "ocr_available": tesseract_version() is not None, "tesseract": tesseract_version()}


def _values_from_fields(fields: dict) -> dict:
    return {k: v["value"] for k, v in fields.items()}


@app.post("/parse-bill", dependencies=[Depends(require_internal)])
def parse_bill(file: UploadFile = File(...)):
    data = file.file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File is larger than {config.MAX_UPLOAD_BYTES // (1024 * 1024)} MB.")
    try:
        doc = read_document(data)
    except UnsupportedFile as e:
        raise HTTPException(422, str(e))
    except OcrUnavailable as e:
        raise HTTPException(503, str(e))
    fields = {k: v.to_dict() for k, v in extract_fields(doc).items()}
    return {"status": "ok",
            "document": {"source": doc.source, "pages": doc.pages, "mean_word_score": doc.mean_conf,
                         "engine": doc.engine, "warnings": doc.warnings},
            "fields": fields,
            "issues": validate_bill(_values_from_fields(fields)),
            "confidence_note": CONFIDENCE_NOTE}


@app.post("/validate-bill", dependencies=[Depends(require_internal)])
def validate(values: BillValues):
    return {"status": "ok", "issues": validate_bill(values.model_dump())}


@app.post("/anomaly-check", dependencies=[Depends(require_internal)])
def anomaly(req: AnomalyRequest):
    return {"status": "ok", **check_anomaly([h.model_dump() for h in req.history], req.current.model_dump())}


@app.post("/prepare-image", dependencies=[Depends(require_internal)])
def prepare(file: UploadFile = File(...)):
    data = file.file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File is larger than {config.MAX_UPLOAD_BYTES // (1024 * 1024)} MB.")
    try:
        return {"status": "ok", **prepare_image(data)}
    except BadImage as e:
        raise HTTPException(422, str(e))


@app.post("/calculate-electricity")
def electricity(data: ElectricityData):
    return calculate_electricity(
        data.homeType, data.carpetArea_sqft, data.monthly_unitsUsed_kwh, data.monthly_solarUsed_kwh,
        app_state.get("benchmark"), data.history_units, data.previous_net_units, data.previous_billing_month)


@app.post("/calculate-travel")
def travel(data: TravelData):
    return calculate_travel(data.vehicle_type, data.kmCovered)


@app.post("/calculate-solar", dependencies=[Depends(require_internal)])
def solar(data: SolarData):
    return calculate_solar(data.units_generated_kwh)


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
