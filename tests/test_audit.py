import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from audit import audit, summarize, interval

class AuditTests(unittest.TestCase):
    def test_paired_metrics_and_ties(self):
        rows = [
            dict(actual=10, prediction=12, yesterday=14, low=8, high=16),
            dict(actual=20, prediction=22, yesterday=18, low=21, high=25),
        ]
        self.assertEqual(summarize(rows), dict(days=2, model_mae=2., baseline_mae=3.,
                         delta_mae=1., bias=2., coverage=.5, win_rate=.5))

    def test_constant_loss_difference(self):
        rows = [dict(actual=20, prediction=21, yesterday=25)] * 15
        bounds = interval(rows, block=7, draws=50)
        self.assertEqual((bounds["lower"], bounds["upper"]), (4., 4.))

    def test_empty_or_invalid(self):
        with self.assertRaises(ValueError):
            summarize([])
        with self.assertRaises(ValueError):
            interval([], block=7)

    def test_audit_reproducible_and_partition_complete(self):
        rows = json.loads((ROOT/"data/results.json").read_text(encoding="utf-8"))["series"]
        result = audit(rows)
        self.assertEqual(result, json.loads((ROOT/"data/audit.json").read_text(encoding="utf-8")))
        for value in result["comparisons"].values():
            self.assertEqual(sum(m["days"] for m in value["monthly"]), len(rows))
            self.assertTrue(all(i["lower"] <= i["upper"] for i in value["intervals"]))

if __name__ == "__main__":
    unittest.main()
