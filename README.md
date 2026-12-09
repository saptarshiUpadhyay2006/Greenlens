# GreenLens

Households log electricity bills, trips, solar generation and tree planting, see how they compare with their own history, and earn tokens they can spend in a small rewards store.

Deployed (older version, not yet updated with this code):
frontend https://greenlens-spuk.vercel.app, gateway https://greenlens-express-backend.onrender.com, ML service https://greenlens-s4q8.onrender.com

## What's in it

- Bill scanning: upload a PDF, JPG or PNG bill. The ML service reads it (PDF text layer, or Tesseract for scans and photos) and returns each field with a status and the OCR confidence. Nothing is saved until the user has reviewed the values.
- Validation: server-side rules on the final values: readings must add up to the units, sane billing period, plausible ranges, missing fields. Errors block the submit, "review" issues have to be acknowledged.
- Anomaly flag: with 3+ earlier bills, a month far from the user's own median gets flagged (robust z-score plus a ratio check). It means "check this", not "something is broken".
- Benchmark: an XGBoost quantile model gives a P10/P50/P90 range from floor area and home type. Trained on US data, see [docs/MODEL_CARD.md](docs/MODEL_CARD.md).
- Rewards: tokens come from an append-only ledger with idempotency keys. Prices and reward amounts are set on the server, and proof files are de-duplicated by hash.
- Recommendations, chat assistant, proof checks: LLM-backed (Claude or Gemini), all optional. See [docs/AI_FEATURES.md](docs/AI_FEATURES.md).
- Dashboard: built from stored records only. There is no sample data.

## Limitations

- OCR has only been measured on synthetic bills from `Backend/tests/billgen.py` (results in `Backend/tests/results/ocr_eval.json`), never on real utility bills.
- OCR confidence is Tesseract's per-word score, not a probability. PDFs with a text layer have none.
- The benchmark has a hold-out R² of 0.15 and reflects US homes. Treat it as a rough range.
- The grid emission factor (0.384 kg CO2e/kWh) came from the original project and has no documented source. Check it for your country; `GRID_EMISSION_FACTOR` overrides it.
- The AI features haven't been evaluated on real data. The proof check filters out obviously wrong uploads; it can't tell whether a tree was really planted. Try `PROOF_AI_MODE=shadow` before enforcing.
- Trips, eco purchases and manual electricity entries are self-reported.
- The store is a demo: tokens are deducted, nothing ships.
- `Backend/server.js` (Sepolia ERC-20) is a standalone demo the app doesn't call.

## Architecture

```mermaid
graph TD
    U([Browser]) -->|Clerk JWT| FE[Next.js frontend]
    FE -->|Bearer token, REST| GW[Express gateway<br/>auth, validation, ledger]
    GW -->|x-internal-token| ML[FastAPI ML service<br/>OCR, validation rules,<br/>anomaly check, benchmark]
    GW --> DB[(MongoDB)]
    GW --> CL[Cloudinary<br/>proof images]
    FE -.->|what-if estimator only,<br/>no writes| ML
    W3[web3 service<br/>standalone demo] -.-> ETH[(Sepolia)]
```

The browser only talks to the gateway for anything that gets saved. The ML service's scan, validate and anomaly endpoints need a shared internal token and are never called from the browser. The gateway does all ML calls first and writes last; if crediting tokens fails the saved bill is rolled back.

More in [documentation.md](documentation.md).

## Running locally

You need Node 20+, Python 3.11, MongoDB, a Clerk app, and Tesseract (`brew install tesseract` or `apt install tesseract-ocr`) for image bills.

ML service:
```bash
cd Backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt      # requirements-dev.txt adds pytest
export ML_INTERNAL_TOKEN=dev-shared-secret
python main.py                       # http://localhost:8000, docs at /docs
```
or `docker build -t greenlens-ml Backend && docker run -p 8000:8000 -e ML_INTERNAL_TOKEN=dev-shared-secret -e ALLOWED_ORIGINS=http://localhost:3000 greenlens-ml`.

Without `ML_INTERNAL_TOKEN` the internal endpoints refuse everything. For local curl only, `ML_ALLOW_UNAUTHENTICATED=1` turns that off.

Gateway:
```bash
cd Backend
cp .env.example .env     # fill it in
npm install
npm run dev              # http://localhost:8080
```

Frontend:
```bash
cd frontend-temp
cp .env.example .env
npm install
npm run dev              # http://localhost:3000
```

## Environment variables

| Where | Variable | |
|---|---|---|
| gateway | `MONGODB_URI`, `CLERK_SECRET_KEY`, `ML_API_URL` | required, it won't start without them |
| gateway | `ML_INTERNAL_TOKEN` | same value as the ML service |
| gateway | `CORS_ORIGIN` | comma-separated frontend origins |
| gateway | `CLOUDINARY_CLOUD_NAME`, `_API_KEY`, `_API_SECRET` | proof uploads |
| gateway | `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` | turns on the AI features. Also `AI_PROVIDER`, `GEMINI_MODEL`, `ANTHROPIC_MODEL`, `PROOF_AI_MODE`, `PROOF_REJECT_CONFIDENCE`, `AI_REFUSAL_FALLBACK` |
| ML | `ML_INTERNAL_TOKEN` | required for internal endpoints |
| ML | `ALLOWED_ORIGINS` | CORS for the open what-if endpoints |
| ML | `TESSERACT_CMD`, `GRID_EMISSION_FACTOR` | optional |
| web3 demo | `ALCHEMY_URL`, `PRIVATE_KEY`, `CONTRACT_ADDRESS`, `WEB3_API_KEY` | only for `npm run start:web3` |
| frontend | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_ML_API_URL`, Clerk keys | see `frontend-temp/.env.example` |

Keep real values in a git-ignored `.env` locally and the host's secret store in production.

## Tests

```bash
cd Backend && python -m pytest tests -q   # ML service
cd Backend && npm test                    # gateway, in-memory MongoDB + stub ML server
cd Backend && ML_PYTHON=/path/to/venv/bin/python npm test   # also runs the end-to-end tests
cd Backend && python tests/eval_ocr.py    # OCR eval on generated bills
cd frontend-temp && npm run build
```

Importing `Backend/src/app.js` connects to the configured database, so use `NODE_ENV=test` and a local `MONGODB_URI` for manual runs.

## Retraining the benchmark

```bash
cd Backend
pip install -r requirements-train.txt
curl -O https://www.eia.gov/consumption/residential/data/2020/csv/recs2020_public_v7.csv
python training/train_benchmark.py --data recs2020_public_v7.csv
```
This rewrites `Backend/artifacts/`, including `benchmark_meta.json` (data hash, metrics, limitations).

## Deploying

- The ML service on Render has to use the Docker runtime (root directory `Backend`), because OCR needs the Tesseract binary. Set `ML_INTERNAL_TOKEN` and `ALLOWED_ORIGINS`.
- Gateway: set the variables above. `ML_INTERNAL_TOKEN` must match the ML service.
- Frontend: set `NEXT_PUBLIC_API_URL` to the gateway's `/api/v1` URL.
- Rotate any secret that was ever committed (database, Clerk, Cloudinary, wallet key).
