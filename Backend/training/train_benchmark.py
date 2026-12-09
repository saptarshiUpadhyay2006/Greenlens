"""Train the electricity benchmark (P10/P50/P90 quantile models).

    python training/train_benchmark.py --data /path/to/recs2020_public_v7.csv   (run from Backend/)

Data: EIA RECS 2020 public microdata,
https://www.eia.gov/consumption/residential/data/2020/csv/recs2020_public_v7.csv

Inputs are floor area and dwelling type (apartment or house). The targets are the 10th, 50th and 90th
percentile of monthly use (annual kWh / 12) for similar homes in the survey. That's a reference range,
not a prediction for one household: two inputs explain little of the variance (see the printed
evaluation), and the survey is US-only, so it isn't calibrated to Indian homes.

Seeds are fixed, so the numbers in docs/MODEL_CARD.md can be reproduced.
"""
import argparse
import hashlib
import json
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, train_test_split

QUANTILES = (0.1, 0.5, 0.9)
SEED = 42
FEATURES = ["area_sqft", "is_house"]


def load(path: Path) -> pd.DataFrame:
    raw = pd.read_csv(path, usecols=["DOEID", "TYPEHUQ", "TOTSQFT_EN", "KWH"])
    # TYPEHUQ: 1 mobile home, 2 single-family detached, 3 single-family attached,
    #          4 apartment (2-4 units), 5 apartment (5+ units)
    df = raw[raw["TYPEHUQ"].isin([2, 3, 4, 5])].copy()
    df["is_house"] = df["TYPEHUQ"].isin([2, 3]).astype(int)
    df["area_sqft"] = df["TOTSQFT_EN"].astype(float)
    df["monthly_kwh"] = df["KWH"] / 12.0
    df = df[(df["area_sqft"] > 0) & (df["monthly_kwh"] > 0)]
    return df.reset_index(drop=True), len(raw)


def make_model(alpha, depth, n_estimators, lr=0.05):
    return xgb.XGBRegressor(
        objective="reg:quantileerror", quantile_alpha=alpha,
        max_depth=depth, n_estimators=n_estimators, learning_rate=lr,
        min_child_weight=20, subsample=0.8, tree_method="hist",
        monotone_constraints="(1,0)",  # more floor area never lowers the benchmark
        random_state=SEED, n_jobs=1,
    )


def pinball(y, p, a):
    d = y - p
    return float(np.mean(np.maximum(a * d, (a - 1) * d)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, type=Path)
    ap.add_argument("--out", type=Path, default=Path(__file__).resolve().parent.parent / "artifacts")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    df, n_raw = load(args.data)
    X, y = df[FEATURES].to_numpy(float), df["monthly_kwh"].to_numpy(float)
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=SEED, stratify=df["is_house"])

    # --- hyper-parameter choice: 5-fold CV on the TRAIN split only (median model, pinball loss)
    grid = [(d, n) for d in (2, 3, 4) for n in (100, 200, 400)]
    cv_scores = {}
    for d, n in grid:
        losses = []
        for tr, va in KFold(5, shuffle=True, random_state=SEED).split(X_tr):
            m = make_model(0.5, d, n).fit(X_tr[tr], y_tr[tr])
            losses.append(pinball(y_tr[va], m.predict(X_tr[va]), 0.5))
        cv_scores[f"depth={d},n={n}"] = float(np.mean(losses))
    best = min(cv_scores, key=cv_scores.get)
    depth, n_est = (int(p.split("=")[1]) for p in best.split(","))

    # --- fit final models on the train split, evaluate ONCE on the untouched hold-out
    models = {a: make_model(a, depth, n_est).fit(X_tr, y_tr) for a in QUANTILES}
    raw_pred = np.column_stack([models[a].predict(X_te) for a in QUANTILES])
    pred = np.sort(np.maximum(raw_pred, 1.0), axis=1)  # no negatives, no crossing quantiles
    p10, p50, p90 = pred[:, 0], pred[:, 1], pred[:, 2]

    def regression_metrics(p):
        return {"MAE": float(mean_absolute_error(y_te, p)),
                "RMSE": float(np.sqrt(mean_squared_error(y_te, p))),
                "R2": float(r2_score(y_te, p))}

    # baselines the model must beat to be worth shipping
    global_median = np.full_like(y_te, np.median(y_tr))
    type_median = np.where(X_te[:, 1] == 1, np.median(y_tr[X_tr[:, 1] == 1]), np.median(y_tr[X_tr[:, 1] == 0]))
    per_sqft = {t: np.median(y_tr[X_tr[:, 1] == t] / X_tr[X_tr[:, 1] == t, 0]) for t in (0, 1)}
    type_per_sqft = np.array([per_sqft[int(t)] * a for a, t in zip(X_te[:, 0], X_te[:, 1])])
    # the previous model's behaviour is documented separately (negative benchmarks); not re-scored here.

    report = {
        "model_version": datetime.now(timezone.utc).strftime("%Y.%m.%d"),
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "data": {
            "source": "U.S. EIA RECS 2020 public microdata (recs2020_public_v7.csv)",
            "sha256": hashlib.sha256(args.data.read_bytes()).hexdigest(),
            "rows_in_file": int(n_raw),
            "rows_used": int(len(df)),
            "excluded": "mobile homes (TYPEHUQ=1); rows with non-positive area or kWh",
            "target": "monthly kWh = annual KWH / 12",
            "reference_population": "U.S. households (not calibrated to Indian homes)",
            "train_rows": int(len(X_tr)), "holdout_rows": int(len(X_te)),
        },
        "reference_median_monthly_kwh": float(np.median(y)),
        "features": FEATURES,
        "feature_notes": "area_sqft = RECS TOTSQFT_EN (includes basements/garages); is_house = single-family detached/attached",
        "hyperparameters": {"max_depth": depth, "n_estimators": n_est, "learning_rate": 0.05,
                            "min_child_weight": 20, "subsample": 0.8,
                            "monotone_constraints": "area_sqft increasing"},
        "cv_pinball_loss_p50_train_only": cv_scores,
        "selected_by_cv": best,
        "holdout": {
            "model_p50": regression_metrics(p50),
            "baseline_global_median": regression_metrics(global_median),
            "baseline_dwelling_type_median": regression_metrics(type_median),
            "baseline_median_kwh_per_sqft_x_area": regression_metrics(type_per_sqft),
            "interval_p10_p90_coverage": float(np.mean((y_te >= p10) & (y_te <= p90))),
            "interval_nominal_coverage": 0.8,
            "pinball_loss_p50": {"model": pinball(y_te, p50, 0.5),
                                 "dwelling_type_median": pinball(y_te, type_median, 0.5)},
            "share_of_predictions_below_zero_before_clipping": float(np.mean(raw_pred < 0)),
        },
        "library_versions": {"xgboost": xgb.__version__, "numpy": np.__version__, "pandas": pd.__version__,
                             "python": platform.python_version()},
        "limitations": [
            "Reference population is U.S. households; Indian consumption levels are typically much lower.",
            "Only floor area and dwelling type are used; climate, household size and appliances are not.",
            "Floor area in RECS is not identical to carpet area on an Indian bill.",
            "Bungalow, villa, independent house and farmhouse are all treated as 'house'.",
        ],
    }

    # --- refit on ALL rows for the shipped artifact (hyper-parameters fixed by CV above)
    final = {a: make_model(a, depth, n_est).fit(X, y) for a in QUANTILES}
    for a, m in final.items():
        m.get_booster().save_model(str(args.out / f"benchmark_q{int(a*100):02d}.json"))
    # reference value for explanations: the booster's starting estimate
    report["shipped_models_trained_on"] = "all rows_used (hold-out metrics above come from the 80/20 split)"
    (args.out / "benchmark_meta.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report["holdout"], indent=2))
    print("selected:", best)


if __name__ == "__main__":
    sys.exit(main())
