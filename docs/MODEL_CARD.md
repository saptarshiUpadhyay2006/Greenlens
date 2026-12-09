# Model card: monthly electricity reference range

Version: 2026.12.09 (see `Backend/artifacts/benchmark_meta.json`, which is the authoritative record)

## What it is
Three XGBoost quantile regressors (P10, P50, P90) that estimate the monthly electricity use (kWh) of a household from two inputs: floor area and dwelling type (apartment vs house). The P10-P90 band is shown to the user as a reference range for similar homes, with a per-prediction explanation built from XGBoost's native additive contributions (`pred_contribs`): a starting value for an average home, plus how much floor area and dwelling type each raise or lower it.

## What it is for
* Giving a user context for a bill ("homes like this in the reference data typically use X to Y kWh").
* Providing the reward baseline only until the user has 3 saved bills; after that the baseline is the median of their own bills.

## What it is not for
* Predicting a specific household's bill.
* Judging whether a household is wasteful or efficient. Most variation between homes is not explained by the two inputs.
* Anomaly detection. That is a separate rule on the user's own history (`greenlens_ml/anomaly.py`).

## Training data
U.S. EIA Residential Energy Consumption Survey (RECS) 2020 public microdata, `recs2020_public_v7.csv` (SHA-256 in the metadata file). 18,496 rows in the file; 17,522 used after excluding mobile homes and rows with non-positive area or consumption. Target is annual kWh divided by 12. Features: `area_sqft` (RECS `TOTSQFT_EN`, which includes basements and garages) and `is_house`. 80/20 train/hold-out split, fixed seed; hyper-parameters chosen by cross-validation on the training split only. Area is constrained to be monotonically increasing.

The reference population is U.S. households. It is not calibrated to Indian homes, whose consumption is typically much lower, and RECS floor area is not the same quantity as carpet area on an Indian bill.

## Results (hold-out, 3,505 homes)
| | MAE (kWh) | R² |
|---|---|---|
| This model (P50) | 375 | 0.15 |
| Dwelling-type median | 394 | 0.05 |
| Global median | 420 | -0.04 |
| Median kWh/sq ft x area | 421 | 0.04 |

The P10-P90 interval covered 79.3% of hold-out homes (nominal 80%). No prediction was below zero before clipping.

The model beats simple baselines on MAE and pinball loss, but an R² of 0.15 means floor area and dwelling type explain a small share of why homes differ. The UI says so next to every range.

## Known limitations
* U.S. reference population (above).
* Only two inputs; climate, household size, appliances, occupancy and tariffs are absent.
* "Bungalow", "villa", "independent house" and "farmhouse" are all treated as "house".
* Inputs outside 200-15,000 sq ft are clamped and flagged (`area_outside_training_range`).
* Not evaluated on Indian data, because none was available.

## Reproducing
```bash
cd Backend
pip install -r requirements-train.txt
python training/train_benchmark.py --data recs2020_public_v7.csv
```
The script rewrites `Backend/artifacts/` and the metadata file. Tests in `Backend/tests/` check that the shipped artifacts load, are monotone in area, never output negative values, and that explanations sum to the prediction.

## Maintenance
Retrain when better local data is available. The most valuable change would be replacing the reference data with consumption data from the target region.
