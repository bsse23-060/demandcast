# DemandCast model card

**Intended use:** retrospective portfolio demonstration of chronological forecast evaluation. Not operational dispatch or live mobility forecasting.

## Task and evaluation

Given the day t, predict count of all rentals city-wide on t using only measurements before t and calendar features. One-day horizon. No target-day weather observations enter features; yesterday's normalized temperature, humidity and wind are observed. Neither casual nor registered user counts are used because they sum to target count. No random split.

- Training: 2011-01-29 to 2011-12-31 (337 days after 28-day warmup)
- Validation: 2012-01-01 to 2012-06-30 (182 days)
- Test: 2012-07-01 to 2012-12-31 (184 days)

Chronological validation chooses a single estimator by lowest mean absolute error. Ridge candidates α=1,10,100 standardize features with statistics fit on training rows only; two histogram gradient boosting candidates with predeclared leaf counts 7 and 15 use 150 iterations and fixed seed. After selection, refit the chosen configuration on train+validation and freeze coefficients across the test. The rolling evaluation reveals each prior day's actual observation as it would become available, not test labels ahead of forecast time. Prediction clipping to zero prevents impossible negative counts.

## Feature engineering

Lags 1,2,7,14; means of prior 7 and 28 days; standard deviation of the prior seven days; previous-day normalized weather; sine/cosine weekday and annual phase; elapsed days and weekend indicator. Standardization and estimator fitting never use test data. Calendar values are computed from date; no actual observed target-day weather is used.

## Metrics

MAE = mean absolute residual; RMSE = square root of mean squared residual; WAPE = sum(abs(error))/sum(actual) × 100; bias = mean(prediction−actual); all evaluated on identical test rows. No tuning using test metrics and no claim of significance. Results JSON includes actual predictions and validation selection scores. A historical prediction for 2013-01-01 is generated directly from the last 28 observed days, with no label in the supplied dataset.

## Empirical error envelope

The 90th percentile (higher order statistic) of validation absolute residuals from the selected configuration trained on training only yields a symmetric envelope around each prediction. After refit this radius is unchanged. Lower bound is non-negative. Selecting the model and estimating the radius on the same validation period plus time dependence and drift limit inferential interpretation; the envelope is descriptive, not conformal or calibrated. Test coverage is measured and may differ from 90%.

## Paired error audit

The immutable test results also undergo a descriptive paired error audit. Delta is baseline MAE minus model MAE, with positive values favoring the model. The monthly audit exposes error, bias, strictly lower absolute-error win rate, and empirical envelope coverage. Paired circular moving-block bootstrap resamples contiguous daily loss differences, wrapping at the end of the test period. Each reported 95% approximate interval uses 2,000 draws and RNG seed 42, with block lengths 7 and 14 days reported separately. This respects short-run dependence approximately but is not a formal hypothesis test: seasonality, drift, boundary wrapping and the short test sample undermine stationary sampling assumptions. No test-set optimization, model changes or calibrated coverage claims arise from this diagnostic.

## Known limitations

The small daily sample includes 2011–12 and one metropolitan area. Seasonality and demand growth may not hold in later years; prior observations can mask abrupt changes. Rentals can be constrained by supply. There is no real-time weather, holiday exceptions, major-event signal, station data, inventory or independent external test. The demo's local static forecasts are historical; novel user-data forecasting requires adapting and retraining the Python pipeline.

Source: Hadi Fanaee-T (2013), UCI Bike Sharing dataset, DOI 10.24432/C5W894, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
