import unittest
import sys
import json
import copy
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"src"))
from experiment import load, vector, build, split, metric, experiment

class ExperimentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows=load(ROOT/"data/day.csv")
        cls.x,cls.y,cls.d,cls.ix=build(cls.rows)

    def test_source_complete(self):
        self.assertEqual(len(self.rows),731)
        self.assertEqual(len(self.x),703)

    def test_target_and_future_changes_dont_change_features(self):
        i=400; altered=copy.deepcopy(self.rows)
        for row in altered[i:]:
            for key in ("cnt","temp","hum","windspeed"):
                row[key]=999999
        np.testing.assert_equal(vector(self.rows,i),vector(altered,i))

    def test_feature_vector_only_prior_window(self):
        i=35; v=vector(self.rows,i)
        self.assertEqual(v[0],self.rows[i-1]["cnt"])
        self.assertEqual(v[2],self.rows[i-7]["cnt"])
        self.assertEqual(v[5],np.mean([r["cnt"] for r in self.rows[i-28:i]]))

    def test_split_is_disjoint_and_chronological(self):
        a,b,c=split(self.d)
        self.assertTrue(np.all(a.astype(int)+b.astype(int)+c.astype(int)==1))
        self.assertEqual((a.sum(),b.sum(),c.sum()),(337,182,184))
        self.assertLess(max(v for v,m in zip(self.d,a) if m),min(v for v,m in zip(self.d,b) if m))
        self.assertLess(max(v for v,m in zip(self.d,b) if m),min(v for v,m in zip(self.d,c) if m))

    def test_forecast_after_final_row(self):
        np.testing.assert_equal(vector(self.rows,len(self.rows))[0],self.rows[-1]["cnt"])

    def test_metrics_known_values(self):
        self.assertEqual(metric([10,30],[15,25]),dict(mae=5.,rmse=5.,bias=0.,wape=25.))

    def test_reproducible_artifact(self):
        ref=json.loads((ROOT/"data/results.json").read_text())
        result=experiment(ROOT/"data/day.csv")
        self.assertEqual(ref["selected"],result["selected"])
        self.assertEqual(ref["source"],result["source"])
        self.assertEqual(ref["scores"],result["scores"])
        self.assertEqual(ref["series"],result["series"])
        self.assertEqual(len(result["series"]),184)
        self.assertTrue(all(r["low"]<=r["prediction"]<=r["high"] for r in result["series"]))

if __name__=="__main__": unittest.main()
