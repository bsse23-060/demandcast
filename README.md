# DemandCast — The daily ride forecast

A leakage-aware machine learning experiment and interactive planning ledger for daily Capital Bikeshare rentals. **Forecast next-day demand from information available through the previous day.** Compare a trained model with three simple demand baselines, inspect historical forecast errors, and download the displayed predictions. The UI is an original editorial-style utility inspired by time-series explorers such as [FRED](https://fred.stlouisfed.org/) (date-range selection, readable chart, data export); no assets or code copied.

[Interactive demo](https://bsse23-060.github.io/demandcast/) · [Dataset source](https://archive.ics.uci.edu/dataset/275/bike-sharing-dataset) · [Reproduction protocol](docs/model-card.md)

![DemandCast forecast ledger](docs/dashboard.png)

## Results

This is an experiment on **actual public data**: 731 daily observations in 2011–12. The first 28 observations warm up the history window; the remaining 703 chronological targets comprise 337 training, 182 validation and 184 test days. The estimator was selected by validation MAE, then refitted once on train + validation and frozen while predicting the test period, using actual observations through the preceding day.

| Rule | Test MAE (rides) ↓ | RMSE ↓ | WAPE ↓ |
|---|---:|---:|---:|
| Yesterday | 840.08 | 1,218.98 | 13.90% |
| Same day last week | 1,129.79 | 1,648.40 | 18.70% |
| Last seven-day mean | 871.56 | 1,256.08 | 14.42% |
| **Ridge (α = 1)** | **824.93** | **1,132.44** | **13.65%** |

The trained model's MAE is **1.80% lower** than yesterday's demand, the strongest baseline on the test set. That improvement is modest, and it is not a claim of statistical significance. RMSE improves by 7.10%, but severe outliers remain. The empirical envelope from the 90th percentile of absolute validation residuals is ±1,586.41 rentals (lower bound clipped at zero), with 88.04% test coverage; it is **not a guaranteed prediction interval**.

### Paired error audit

A separate post-hoc diagnostic compares paired absolute errors, so no model parameters are modified based on the test set. Against yesterday, the mean advantage was only **15.15 rides/day**; approximate 95% circular moving-block bootstrap intervals were **−119.39 to +115.83** (7-day blocks) and **−116.35 to +110.66** (14-day blocks). Both include zero. December's model MAE was worse by 241.57 rides/day, and the model won on only 48.37% of individual days overall despite a lower average error. These are descriptive sensitivity checks, not significance tests; nonstationarity and the short holdout are important limitations.

The interactive audit compares each baseline by month and exposes envelope coverage. Reproduce it from the frozen artifact using `python src/audit.py` (stdlib only), without retraining.

## App

- Six monthly date ranges plus full holdout
- Interactive plot of actuals, predictions, optional baseline and residual envelope
- Keyboard-friendly day slider and click-to-inspect chart
- Local CSV export of the displayed forecast window
- **Your history:** paste an oldest-first, contiguous daily `date,count` CSV (8–10,000 nonnegative integer counts), or load 60 original public UCI Bikeshare days. Compare yesterday, the same weekday last week and seven-day mean one-day-ahead predictions against rolling historical MAE. Download a local CSV with every rolling backtest prediction, actual count, and the next unknown forecast date (blank actual). Changing the input invalidates the prior export. Once the page scripts load, pasted history can be calculated and exported even while the historical benchmark or audit is still loading. No UCI-trained model is applied to arbitrary data; no forecast guarantee or external upload.
- Benchmark and chronological-split panels
- Paired monthly loss audit and approximate block-bootstrap uncertainty
- Full data attribution, validation candidates and model limits

Everything in the demo is served as static HTML, CSS, JS and precomputed JSON; no network calls for inference or third-party services.

## Reproduce locally

Python 3.12, pinned dependencies. Dataset already included (CC BY 4.0; attribution below).

```bash
python -m venv .venv
# Linux/macOS:
source .venv/bin/activate
# Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
python src/experiment.py
python src/audit.py
python -m unittest discover -s tests
python -m http.server 8000 --bind 127.0.0.1
```

Open http://localhost:8000. Do not open the HTML by file URI (browsers restrict fetch of local JSON).

### Browser tests

```bash
python -m pip install playwright==1.62.0
python -m playwright install chromium
python tests/smoke.py
```

The browser test covers desktop and mobile rendering, period filtering, date selection, envelope toggle and CSV download. It uses a dedicated local HTTP server and isolated browser (optionally set CHROMIUM_PATH).

## Architecture

```mermaid
flowchart LR
 CSV[UCI daily CSV] --> V[Validate contiguous dates]
 V --> X[28-day warmup & lagged features]
 X --> S[Chronological split]
 S --> T[Train 5 fixed candidates]
 T --> C[Select lowest validation MAE]
 C --> R[Refit on train + validation]
 R --> F[Frozen rolling one-day forecast]
 C --> E[Validation residual envelope]
 F --> J[Results JSON]
 E --> J
 J --> UI[Static responsive forecast explorer]
```

- `data/day.csv` — exact daily source data; source digest included in JSON
- `src/experiment.py` — feature generation, chronological split, estimator selection, fitting and metrics
- `src/audit.py` and `data/audit.json` - paired error analysis and reproducible derived artifact
- `data/results.json` — generated test predictions, all validation scores, baseline metrics, next historical-day forecast
- `index.html`, `app.js`, `styles.css` — deploy-ready static UI
- `tests/` — future-data invariance, chronological split, metric and artifact reproduction tests; browser interaction tests
- `docs/model-card.md` — methods and limitations

## Data attribution and limitations

Fanaee-T, H. (2013). *Bike Sharing* [Dataset]. UCI Machine Learning Repository. [DOI: 10.24432/C5W894](https://doi.org/10.24432/C5W894). The dataset is licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), verified on the [UCI dataset page](https://archive.ics.uci.edu/dataset/275/bike-sharing-dataset). The included CSV is downloaded unmodified from `https://archive.ics.uci.edu/static/public/275/bike+sharing+dataset.zip`; forecast JSON is a derivative with attribution. SHA-256 is recorded in the results.

The model is retrospective, not a contemporary prediction service. City-level daily totals cannot guide station inventory directly, and two years from one city cannot establish cross-city or future-period validity. Demand can reflect stock constraints and external events. The test allows observed demand up to t−1 for a one-day forecast; it does **not** claim multi-day predictions without new observations. See the model card for complete caveats.

Initial implementation and documentation were produced with AI assistance for a portfolio project; results are generated by reproducible code, not invented. Code is publicly viewable; no separate code reuse license has been selected.

## A 90-second investigation
1. Select December 2012 in the forecast ledger; inspect the five largest misses in **Diagnose this period**. A positive signed error (forecast minus actual) indicates excess predicted rides. Selecting a date updates the chart and slider.
2. Compare the number of observations falling above and below the historical empirical envelope. These counts distinguish extreme misses from systematic over/underestimation.
3. Switch to the monthly paired audit and compare against yesterday, then against the seven-day mean. Do not tune a model based on holdout results.

Conceptual reference: Hyndman & Athanasopoulos, [Forecasting: Principles and Practice, 3rd edition, forecast evaluation and diagnostics](https://otexts.com/fpp3/toolbox.html). The app uses explicit forecast-minus-actual sign convention (opposite to their actual-minus-forecast error convention). Run `node --test tests/diagnostic.test.mjs` to verify directional summaries against the independent frozen audit.
