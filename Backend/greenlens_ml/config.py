"""Tunable constants. Every threshold here is a documented heuristic, not a learned value."""
import os

# --- emissions ------------------------------------------------------------------------
# Grid emission factor, kg CO2e per kWh. Kept at the value the project already used.
# NOTE: its source was never documented; verify against the current official factor for the
# target country (India's CEA baseline is believed to be noticeably higher) before relying on it.
EMISSION_FACTOR_KG_PER_KWH = float(os.getenv("GRID_EMISSION_FACTOR", "0.384"))

VEHICLE_FACTORS_PER_KM = {
    "Car": 0.248, "Motorcycle": 0.114, "Scooter": 0.114, "E-Bike": 0.077,
    "Bicycle": 0.0, "Three-Wheeler": 0.150, "Other": 0.248,
}
AVERAGE_MONTHLY_TRAVEL_CO2_KG = 150.0

# --- rewards --------------------------------------------------------------------------
BASE_TOKENS = 10
TOKENS_PER_KG_SAVED = 0.1
MAX_TOKENS_PER_ACTION = 100  # stops a single odd input from minting an outsized reward
SOLAR_TOKENS_PER_KWH = 0.5

# --- upload limits --------------------------------------------------------------------
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(8 * 1024 * 1024)))
MAX_PDF_PAGES = 3
MAX_IMAGE_PIXELS = 50_000_000
PDF_RASTER_DPI = 300
MIN_OCR_WIDTH_PX = 1400          # smaller images are upscaled before Tesseract
TESSERACT_TIMEOUT_S = 40
TESSERACT_CONFIG = "--psm 6"
MIN_TEXT_LAYER_CHARS = 30        # fewer characters than this => treat the PDF page as scanned

# --- OCR confidence -------------------------------------------------------------------
# Tesseract reports a 0-100 per-word score. It is an engine score, NOT a calibrated
# probability. Below this value a field is shown to the user as "low confidence".
# 80 was picked from the threshold sweep in tests/eval_ocr.py (synthetic bills): at 60 about 0.5% of
# fields were wrong yet unflagged, at 80 about 0.33%, at 90 about 0.17%, while only 1-2% of correct
# values were flagged. Re-tune on real bills using the user-correction data the app now stores.
OCR_LOW_CONFIDENCE = 80.0
OCR_POOR_QUALITY_MEAN = 50.0     # mean word score below this => warn that the scan is poor

# --- validation thresholds ------------------------------------------------------------
HARD_MAX_MONTHLY_UNITS = 20_000      # above this the value is treated as impossible for a home
REVIEW_HIGH_MONTHLY_UNITS = 1_500    # above this the user must confirm it
READING_TOLERANCE_ABS = 1.0
READING_TOLERANCE_REL = 0.01
PERIOD_DAYS_TYPICAL = (20, 45)
MAX_BILL_AGE_MONTHS = 24
AREA_HARD_RANGE = (20.0, 100_000.0)
AREA_TYPICAL_RANGE = (150.0, 8_000.0)

# --- anomaly detection ----------------------------------------------------------------
ANOMALY_MIN_HISTORY = 3
ANOMALY_MAX_HISTORY = 12
ANOMALY_Z_THRESHOLD = 3.5            # Iglewicz & Hoaglin modified z-score cut-off
ANOMALY_MIN_RATIO_HIGH = 1.5         # also require a practically meaningful change
ANOMALY_MAX_RATIO_LOW = 0.5
ANOMALY_SCALE_FLOOR_FRAC = 0.05      # robust scale never below 5% of the median

# --- service auth ---------------------------------------------------------------------
INTERNAL_TOKEN_HEADER = "x-internal-token"


def internal_token() -> str:
    return os.getenv("ML_INTERNAL_TOKEN", "")


def allow_unauthenticated() -> bool:
    return os.getenv("ML_ALLOW_UNAUTHENTICATED", "") == "1"


def allowed_origins() -> list:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")
    return [o.strip() for o in raw.split(",") if o.strip()]
