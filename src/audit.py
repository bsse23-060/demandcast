"""Post-hoc paired forecast audit, independent of model fitting."""
import argparse
import json
import random
from pathlib import Path
from collections import defaultdict
from statistics import mean

ROOT = Path(__file__).resolve().parents[1]
BASELINES = ("yesterday", "lastweek", "average")

def summarize(rows, baseline="yesterday"):
    if not rows:
        raise ValueError("An audit needs at least one observation")
    model_error = [r["prediction"] - r["actual"] for r in rows]
    base_error = [r[baseline] - r["actual"] for r in rows]
    ma = mean(map(abs, model_error))
    ba = mean(map(abs, base_error))
    return {
        "days": len(rows),
        "model_mae": round(ma, 2),
        "baseline_mae": round(ba, 2),
        "delta_mae": round(ba - ma, 2),
        "bias": round(mean(model_error), 2),
        "coverage": round(mean(r["low"] <= r["actual"] <= r["high"] for r in rows), 4),
        "win_rate": round(mean(abs(a) < abs(b) for a, b in zip(model_error, base_error)), 4),
    }

def interval(rows, baseline="yesterday", block=7, draws=2000, seed=42):
    """Circular moving-block bootstrap of paired loss differences.

    Resample blocks of consecutive days rather than individual days.
    Positive difference means the model has lower MAE. This is only an
    approximate sensitivity diagnostic, not a formal significance test.
    """
    n = len(rows)
    if not 1 <= block <= n or draws < 20:
        raise ValueError("Invalid bootstrap configuration")
    diffs = [abs(r[baseline] - r["actual"]) -
             abs(r["prediction"] - r["actual"]) for r in rows]
    rng = random.Random(seed)
    samples = []
    blocks = (n + block - 1) // block
    for _ in range(draws):
        sample = []
        for _ in range(blocks):
            start = rng.randrange(n)
            sample.extend(diffs[(start + j) % n] for j in range(block))
        samples.append(mean(sample[:n]))
    samples.sort()
    return {
        "block_days": block, "draws": draws, "seed": seed,
        "lower": round(samples[int(.025 * (draws - 1))], 2),
        "upper": round(samples[int(.975 * (draws - 1))], 2),
    }

def audit(rows):
    periods = defaultdict(list)
    for row in rows:
        periods[row["date"][:7]].append(row)
    return {
        "definition": "Positive delta MAE means lower model error than baseline.",
        "comparisons": {
            baseline: {
                "overall": summarize(rows, baseline),
                "monthly": [{"month": month, **summarize(group, baseline)}
                            for month, group in sorted(periods.items())],
                "intervals": [interval(rows, baseline, block=b) for b in (7, 14)],
            }
            for baseline in BASELINES
        }
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--results", type=Path, default=ROOT / "data/results.json")
    parser.add_argument("--out", type=Path, default=ROOT / "data/audit.json")
    args = parser.parse_args()
    result = json.loads(args.results.read_text(encoding="utf-8"))
    args.out.write_text(json.dumps(audit(result["series"]), indent=2) + "\n", encoding="utf-8")
    print(args.out)

if __name__ == "__main__":
    main()
