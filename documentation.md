# GreenLens: System Documentation

Technical reference for developers. For setup and a feature summary, see [README.md](README.md). For the benchmark model, see [docs/MODEL_CARD.md](docs/MODEL_CARD.md).

## 1. Architecture

```mermaid
graph TD
    U([Browser]) -->|Clerk session| FE[Next.js frontend<br/>frontend-temp/]
    FE -->|Bearer JWT| GW[Express gateway<br/>Backend/src]
    GW -->|x-internal-token| ML[FastAPI ML service<br/>Backend/main.py + greenlens_ml/]
    GW --> DB[(MongoDB)]
    GW --> CL[Cloudinary]
    FE -.->|public what-if endpoints only| ML
    W3[web3 service<br/>Backend/server.js] -.->|standalone demo| ETH[(Sepolia ERC-20)]
```

| Service | Directory | Local port | Role |
|---|---|---|---|
| Frontend | `frontend-temp/` | 3000 | UI, Clerk sign-in. Talks to the gateway through `src/lib/api.js`. |
| Gateway | `Backend/src/` | 8080 | Authentication, input checks, persistence, the token ledger, orchestration of ML calls. |
| ML service | `Backend/main.py`, `Backend/greenlens_ml/` | 8000 | OCR, validation rules, anomaly check, benchmark model, emission maths. Stateless. |
| Web3 demo | `Backend/server.js` | 5000 | Optional Sepolia token service. Not used by the app. |

### Rules the code follows

1. The gateway is the only writer. The browser never calls the ML service for anything that is saved.
2. Internal ML endpoints are authenticated. `/parse-bill`, `/validate-bill`, `/anomaly-check`, `/prepare-image`, `/calculate-solar` require the `x-internal-token` header (compared in constant time). Without `ML_INTERNAL_TOKEN` configured they refuse everything. `/calculate-electricity` and `/calculate-travel` are open because the what-if estimator page uses them; they write nothing.
3. The server decides money-like values. Clients send a product id and quantity, never a price; reward amounts are computed server-side and capped (100 tokens per action, 500 for purchases).
4. ML first, writes last. The gateway finishes every ML call before touching the database. If crediting tokens then fails, the just-saved bill is deleted so the month can be resubmitted.
5. Re-validate on submit. The scan screen's checks are advisory. `POST /form/electricity` runs the rules again on the final values.

## 2. Electricity bill pipeline

```mermaid
sequenceDiagram
    participant B as Browser
    participant G as Gateway
    participant M as ML service
    participant D as MongoDB
    B->>G: POST /form/electricity/scan (bill file)
    G->>M: /parse-bill
    M-->>G: fields (value, status, confidence), issues
    G->>D: BillScan (status=pending)
    G-->>B: scanId, fields, issues
    loop user edits values
        B->>G: POST /form/electricity/validate
        G->>M: /validate-bill, /anomaly-check
        G-->>B: issues, duplicate?, anomaly preview
    end
    B->>G: POST /form/electricity (scanId, values, acknowledged[])
    G->>M: /validate-bill again, /calculate-electricity (with history)
    G->>D: ElectricityUsage, then RewardLedger credit
    G-->>B: tokens, benchmark, change explanation, anomaly
```

### Extraction (`greenlens_ml/ocr/`)
* PDFs: the text layer is used when a page has at least 30 characters, otherwise the page is rasterised at 300 dpi and OCR'd. Images are upscaled if narrow. Files are size-, page- and pixel-limited.
* OCR is Tesseract through `pytesseract.image_to_data`, which gives a 0-100 score per word.
* Each field is a value plus: `status` (`ok`, `low_confidence`, `ambiguous`, `missing`), `confidence` and `confidence_kind`, and `alternatives`.
* Confidence is the minimum word score over exactly the words that make up the value, divided by 100. It is an engine score, not a probability, and it is `null` for text-layer PDFs. The low-confidence threshold is 80 (`OCR_LOW_CONFIDENCE`), chosen from a sweep on synthetic bills; re-tune it from the user-correction data the app now stores.
* When the OCR splits a long number into pieces, both the joined number and the first piece are offered and the field is marked `ambiguous`.
* Nothing is ever invented: if a field is not found it is `missing`; if OCR is unavailable the endpoint returns 503.

### Validation (`greenlens_ml/ocr/validation.py`)
Separate from OCR confidence. Severities: `error` blocks submission; `review` must be acknowledged by rule id; `info` is shown only.
Rules: `UNITS_REQUIRED/NEGATIVE/IMPOSSIBLE/HIGH/ZERO`, `SOLAR_NEGATIVE`, `SOLAR_EXCEEDS_UNITS`, `READING_NEGATIVE`, `METER_ROLLOVER` (info), `READINGS_INVERTED`, `READINGS_MISMATCH`, `PERIOD_REVERSED/LENGTH/UNREADABLE`, `BILLING_MONTH_REQUIRED/FUTURE/OLD`, `CUSTOMER_ID_FORMAT`, `AREA_REQUIRED/IMPOSSIBLE/UNUSUAL`, `HOME_TYPE_REQUIRED`. Limits live in `greenlens_ml/config.py`.

### Anomaly flag (`greenlens_ml/anomaly.py`)
A rule, not a trained model. With at least 3 and at most 12 earlier bills (the bill being checked is excluded), a month is flagged when its robust z-score (median / MAD) is at least 3.5 and it is at least 1.5x or at most 0.5x the median. Fewer than 3 bills returns `insufficient_history` and flags nothing. Messages carry caveats (seasons, guests, appliances, meter or typing errors, under 12 months of history).

### Benchmark and reward baseline
The reference range comes from the XGBoost quantile model (see the model card). The reward baseline is the user's own median once they have 3 bills; before that it is the reference model's P50. Tokens = `10 + int(0.1 x kg CO2 saved)`, capped at 100, and only when net use is below the baseline.

## 3. Gateway API (`/api/v1`, all routes require a Clerk bearer token)

Errors are `{ success: false, statusCode, message, errors[] }`; on `422`, `errors` holds the validation issues.

| Method | Path | Notes |
|---|---|---|
| POST | `/users/sync` | Creates the account on first call and credits the signup bonus once. |
| GET | `/users/dashboard` | Profile, balance, totals, `monthlyTokens[12]`, `tokensByActivity`, electricity bills with anomaly info. All from stored records. |
| PATCH | `/users/profile` | Update profile fields. |
| POST | `/users/redeem` | Body `{ productId, quantity }`; optional `Idempotency-Key` header. Price comes from the server catalog (`src/constants/catalog.js`, kept in sync with `frontend-temp/src/app/data/product.js`). Atomic, conditional debit. |
| GET | `/users/redemptions` | The caller's own redemptions, newest first. |
| GET | `/form/electricity` | Saved bills and the profile used to prefill the form. |
| POST | `/form/electricity/scan` | multipart field `bill` (PDF/JPG/PNG, magic-byte checked). Rejects a file already submitted. |
| POST | `/form/electricity/validate` | Body `{ values }`. No writes. Returns issues, `duplicate`, `anomaly`. |
| POST | `/form/electricity` | Body `{ scanId?, values, acknowledged[] }`. Values use snake_case: `customer_id, units_consumed, previous_reading, current_reading, period_start, period_end, billing_month, carpet_area, home_type, solar_used`. One bill per user per month. |
| POST | `/form/solar` | multipart: `solarCompany`, `unitsGenerated`, file `solarBillProof` (required). One reward per file hash. |
| POST | `/form/plantation` | multipart: `plantCount`, `plantationLocation`, repeated `treeSpecies`, file `plantImage` (required, JPG/PNG/WebP). 10 tokens per plant. |
| POST | `/form/transport` | `{ mode, distance, isEV }`; optional `Idempotency-Key`. Self-reported. |
| GET | `/ai/status` | `{ assistant, recommendations: "ai"\|"rules", proofChecks }`. |
| GET | `/ai/recommendations` | Personalised suggestions (`source: "ai"` or `"rules"`), cached while the user's data is unchanged. |
| POST | `/ai/chat` | Body `{ messages: [{role, content}] }` (last must be `user`; max 12 messages x 1,500 chars). Returns `{ reply, toolsUsed }`. 503 when AI is not configured. |
| POST | `/form/purchase` | `{ purchaseType: 'solar' \| 'ev', details }`. Self-reported; each installation / EV registration can be claimed once. |

Rate limits apply per route group (general, write, scan, ai, proof). Solar and plantation uploads are also checked by the proof check described in [docs/AI_FEATURES.md](docs/AI_FEATURES.md); a blocked upload returns 409 (near-duplicate) or 422 (does not look like the claimed proof) before anything is stored or paid.

## 4. ML service API (`Backend/main.py`, interactive docs at `/docs`)

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /`, `GET /health` | none | Status, benchmark model version, Tesseract availability. |
| `POST /parse-bill` | internal token | Multipart `file`. Errors: 413 too large, 422 unsupported/unreadable, 503 OCR unavailable. |
| `POST /validate-bill` | internal token | Runs the validation rules. |
| `POST /anomaly-check` | internal token | `{ history[], current }`. |
| `POST /prepare-image` | internal token | multipart `file` (JPG/PNG/WebP). Returns a 64-bit perceptual hash (`dhash`) and a base64 JPEG downscaled to 1568 px for the vision check. |
| `POST /calculate-solar` | internal token | CO2 avoided and tokens for generated kWh. |
| `POST /calculate-electricity` | none | Net use, CO2, benchmark range with explanation, baseline, tokens, month-on-month change explanation. |
| `POST /calculate-travel` | none | CO2 for a vehicle type and distance versus a fixed monthly reference. |

## 5. Data model (MongoDB, `Backend/src/models/models.js`)

* User, Address: profile, token balance (`greenTokens`), carbon footprint. Aadhaar fields were removed.
* ElectricityUsage: one document per user per `billingMonth` (unique partial index); stores values, derived CO2/tokens, benchmark and baseline used, anomaly result, `verification` (`bill_scanned` or `self_reported`), acknowledged rules, and for scans the OCR fields, file hash and the user's corrections.
* BillScan: what the OCR returned (fields, issues, file hash), `status` pending/used. Kept so corrections can later be used to re-tune thresholds.
* RewardLedger: every token movement. Unique `idempotencyKey`; credits and debits are separate kinds (`electricity, solar, plantation, purchase, trip, signup_bonus, redeem`). The balance on User is updated with atomic `$inc`; the debit is conditional on sufficient balance.
* Solar, Forestation, TripLog, Vehicle, VehicleRun: activity records.

The ledger entry and the balance update are two writes without a transaction. A crash between them could leave them out of sync; the ledger is the record to reconcile against.

## 6. Frontend notes (`frontend-temp/`)

* `src/lib/api.js`: single fetch wrapper (base URL, token, `response.ok` check, readable `ApiError`, idempotency keys).
* `src/lib/useDashboard.js`: loads `/users/sync` then `/users/dashboard`. On failure the UI shows an error rather than made-up numbers.
* Electricity form: upload or manual entry, then a review step with per-field badges, server-side validation, acknowledgement checkboxes for review-level issues, then a result screen.
* The `/prediction` page is a what-if estimator. It uses only the ML service's open endpoints and shows nothing when that service is unreachable.

## 7. Tests

| Suite | Command | Covers |
|---|---|---|
| ML | `cd Backend && python -m pytest tests -q` | OCR extraction, confidence/status, validation rules, anomaly, benchmark, API auth and errors. |
| Gateway | `cd Backend && npm test` | Auth, scan/validate/submit flow, duplicates, ledger atomicity and idempotency, redeem, uploads, errors, using in-memory MongoDB and a stub ML server. |
| End-to-end | `ML_PYTHON=... npm test` | Gateway against the real ML service with Tesseract. |
| OCR eval | `python tests/eval_ocr.py` | 8 degradation conditions on 40 generated bills each; writes `tests/results/ocr_eval.json`. Synthetic data only. |

Scope of the OCR evaluation: the bills are generated by `tests/billgen.py` in four layouts, so the numbers measure this pipeline on bills like those, not on real utility bills. In that evaluation, clean and mildly degraded inputs read correctly; heavy noise made most fields `missing` (flagged, not guessed); rotation and blur produced a few wrong values, almost all of which were flagged.

## 8. Operations

* The ML service needs the Tesseract binary: use the provided `Backend/Dockerfile` (Render: Docker runtime, Root Directory `Backend`).
* Required: ML `ML_INTERNAL_TOKEN`, `ALLOWED_ORIGINS`; gateway `MONGODB_URI`, `CLERK_SECRET_KEY`, `ML_API_URL`, `ML_INTERNAL_TOKEN`, `CORS_ORIGIN`, Cloudinary keys.
* Retrain the benchmark with `training/train_benchmark.py` (instructions in the README).
* Rotate every secret that was ever committed to this repository.
