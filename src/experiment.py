"""Leakage-aware one-day-ahead forecast; all observed covariates end at t-1."""
import argparse
import csv
import hashlib
import json
import math
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
FEATURES = ["lag_1", "lag_2", "lag_7", "lag_14", "mean_7", "mean_28",
            "std_7", "yesterday_temperature", "yesterday_humidity",
            "yesterday_wind", "weekday_sin", "weekday_cos", "annual_sin",
            "annual_cos", "elapsed_days", "weekend"]

def load(path):
    with path.open(newline="") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        r["date"] = date.fromisoformat(r["dteday"])
        for key in ("cnt", "temp", "hum", "windspeed"):
            r[key] = float(r[key])
    if not all(b["date"] - a["date"] == timedelta(days=1) for a,b in zip(rows, rows[1:])):
        raise ValueError("Expected unique contiguous daily dates")
    if len(rows) < 120 or any(r["cnt"] < 0 or not all(math.isfinite(r[key]) for key in ("cnt", "temp", "hum", "windspeed")) for r in rows):
        raise ValueError("Invalid observations")
    return rows

def vector(rows, i):
    if i < 28 or i > len(rows):
        raise ValueError("Insufficient preceding history")
    day = rows[0]["date"] + timedelta(days=i)
    history = [r["cnt"] for r in rows[i-28:i]]
    prev = rows[i-1]
    return [history[-1],history[-2],history[-7],history[-14],
            np.mean(history[-7:]),np.mean(history),np.std(history[-7:]),
            prev["temp"],prev["hum"],prev["windspeed"],
            math.sin(day.weekday()*2*math.pi/7),math.cos(day.weekday()*2*math.pi/7),
            math.sin(day.timetuple().tm_yday*2*math.pi/365.25),
            math.cos(day.timetuple().tm_yday*2*math.pi/365.25),
            i, int(day.weekday() >= 5)]

def build(rows):
    ix = list(range(28,len(rows)))
    x = np.asarray([vector(rows,i) for i in ix])
    y = np.asarray([rows[i]["cnt"] for i in ix])
    d = [rows[i]["date"] for i in ix]
    return x,y,d,ix

def split(d):
    a=date(2012,1,1); b=date(2012,7,1)
    return np.asarray([day<a for day in d]),np.asarray([a<=day<b for day in d]),np.asarray([day>=b for day in d])

def metric(y,p):
    e=np.asarray(p)-np.asarray(y)
    return {"mae":round(float(np.mean(np.abs(e))),2),
            "rmse":round(float(np.sqrt(np.mean(e**2))),2),
            "bias":round(float(np.mean(e)),2),
            "wape":round(float(np.sum(np.abs(e))/max(np.sum(y),1))*100,2)}

def candidates():
    return {
      "Ridge α=1": lambda: make_pipeline(StandardScaler(), Ridge(alpha=1)),
      "Ridge α=10": lambda: make_pipeline(StandardScaler(), Ridge(alpha=10)),
      "Ridge α=100": lambda: make_pipeline(StandardScaler(), Ridge(alpha=100)),
      "Gradient boosting · leaves 7": lambda: HistGradientBoostingRegressor(max_iter=150,max_leaf_nodes=7,learning_rate=.06,l2_regularization=1,random_state=42),
      "Gradient boosting · leaves 15": lambda: HistGradientBoostingRegressor(max_iter=150,max_leaf_nodes=15,learning_rate=.06,l2_regularization=1,random_state=42),
    }

def predict(model,x): return np.maximum(0,model.predict(x))

def experiment(path):
    rows=load(path);x,y,d,ix=build(rows);train,val,test=split(d)
    if not all(map(np.any,(train,val,test))):
        raise ValueError("Fixed chronological splits require 2011–2012 data")
    results=[]; models=candidates()
    for name,make in models.items():
        model=make().fit(x[train],y[train]);p=predict(model,x[val])
        results.append({"name":name,**metric(y[val],p)})
    chosen=min(results,key=lambda r:r["mae"])["name"]
    # Estimate residual envelope on the entire contiguous validation window.
    # It is an empirical diagnostic, not a formal calibrated confidence interval.
    pre=models[chosen]().fit(x[train],y[train])
    radius=float(np.quantile(np.abs(predict(pre,x[val])-y[val]),.9,method="higher"))
    model=models[chosen]().fit(x[train|val],y[train|val])
    p=predict(model,x[test])
    names=["Yesterday","Last week","7-day average","Selected model"]
    predictions=[x[test,0],x[test,2],x[test,4],p]
    scores=[{"name":n,**metric(y[test],v)} for n,v in zip(names,predictions)]
    val_baselines=[{"name":n,**metric(y[val],v)} for n,v in zip(names[:3],[x[val,0],x[val,2],x[val,4]])]
    coverage=float(np.mean((y[test]>=np.maximum(0,p-radius)) & (y[test]<=p+radius)))
    series=[]
    ids=np.flatnonzero(test)
    for row,pr,baseline,lastweek,mean in zip(ids,p,predictions[0],predictions[1],predictions[2]):
        series.append(dict(date=d[row].isoformat(),actual=int(y[row]),prediction=round(float(pr),2),yesterday=round(float(baseline),2),lastweek=round(float(lastweek),2),average=round(float(mean),2),low=round(max(0,float(pr)-radius),2),high=round(float(pr)+radius,2),lag1=int(x[row,0]),lag7=int(x[row,2])))
    # Prediction for the historical day immediately after the end of the dataset;
    # no ground truth or weather on the future date is used, and this is not a live forecast.
    future=rows[-1]["date"]+timedelta(days=1)
    fx=np.asarray([vector(rows,len(rows))]);fp=float(predict(model,fx)[0])
    return {"source":{"doi":"10.24432/C5W894","url":"https://archive.ics.uci.edu/dataset/275/bike-sharing-dataset","sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"observations":len(rows)},
            "protocol":"One-day-ahead rolling observation; selected configuration fixed using validation only; frozen refitted estimator on test. Observed counts through t-1 are available for each target t.",
            "features":FEATURES,"selected":chosen,
            "splits":[{"name":name,"start":str(ds[0]),"end":str(ds[-1]),"days":len(ds)} for name,mask in zip(["Training","Validation","Test"],[train,val,test]) for ds in [[v for v,m in zip(d,mask) if m]]],
            "validation":results,"validation_baselines":val_baselines,"scores":scores,
            "interval":{"radius":round(radius,2),"target":.9,"test_coverage":round(coverage,4),"type":"90th percentile absolute validation residual; empirical only"},
            "series":series,"next":{"date":str(future),"prediction":round(fp,2),"low":round(max(0,fp-radius),2),"high":round(fp+radius,2),"yesterday":int(fx[0,0]),"lastweek":int(fx[0,2])}}

def main():
    parser=argparse.ArgumentParser();parser.add_argument("--data",type=Path,default=ROOT/"data/day.csv");parser.add_argument("--out",type=Path,default=ROOT/"data/results.json")
    args=parser.parse_args(); result=experiment(args.data)
    args.out.write_text(json.dumps(result,indent=2)+"\n")
    print(result["selected"], result["scores"], result["interval"])
if __name__=="__main__": main()
