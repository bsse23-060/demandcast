import test from 'node:test';import assert from 'node:assert/strict';import {periodDiagnostic} from '../diagnostic.mjs';import fs from 'node:fs';
test('period diagnostics distinguish over and under, inclusive interval edges and ordered absolute error',()=>{
 const rows=[{date:'a',prediction:20,actual:5,low:10,high:30},{date:'b',prediction:10,actual:14,low:6,high:14},{date:'c',prediction:2,actual:20,low:0,high:6},{date:'d',prediction:7,actual:7,low:7,high:7}];
 const d=periodDiagnostic(rows);assert.equal(d.bias,-7/4);assert.equal(d.over,1);assert.equal(d.under,2);assert.equal(d.below,1);assert.equal(d.above,1);assert.deepEqual(d.worst.map(x=>x.date),['c','a','b','d']);assert.throws(()=>periodDiagnostic([]));
});
test('frozen data directional bias matches audit in each month',()=>{
 const result=JSON.parse(fs.readFileSync(new URL('../data/results.json',import.meta.url))),audit=JSON.parse(fs.readFileSync(new URL('../data/audit.json',import.meta.url)));
 for(const m of audit.comparisons.yesterday.monthly){const d=periodDiagnostic(result.series.filter(r=>r.date.startsWith(m.month)));assert.ok(Math.abs(d.bias-m.bias)<=.005001);assert.equal(d.worst.length,5);}
});

test('custom history forecasts transparent baselines and rejects broken series',async()=>{
 const {historyForecast}=await import('../diagnostic.mjs');
 const csv='date,count\n'+Array.from({length:8},(_,i)=>'2024-02-'+String(i+21).padStart(2,'0')+','+(i+1)).join('\n');
 const f=historyForecast(csv);assert.equal(f.date,'2024-02-29');assert.equal(f.n,1);
 assert.deepEqual(f.rules.map(r=>r.prediction),[8,2,5]);
 assert.deepEqual(f.rules.map(r=>r.mae),[1,7,4]);
 assert.throws(()=>historyForecast(csv.replace('2024-02-23','2024-02-24')),/contiguous/);
 assert.throws(()=>historyForecast(csv.replace(',3',',-3')),/Invalid/);
 assert.throws(()=>historyForecast(csv.replace('2024-02-21','2024-02-30')),/Invalid/);
});

// Independent Python csv + statistics oracle, calculated from the bundled UCI
// day.csv (all 731 dates, not the trained-model holdout or 60-day UI example).
test('custom history matches full real Bikeshare series oracle',async()=>{
 const {historyForecast}=await import('../diagnostic.mjs');
 const [header,...rows]=fs.readFileSync(new URL('../data/day.csv',import.meta.url),'utf8').trim().split(/\r?\n/);
 const cols=header.replaceAll('"','').split(','),d=cols.indexOf('dteday'),c=cols.indexOf('cnt');
 assert.ok(d>=0&&c>=0);
 const csv=['date,count',...rows.map(line=>{const fields=line.replaceAll('"','').split(',');return fields[d]+','+fields[c]})].join('\n');
 const result=historyForecast(csv);
 assert.equal(result.observations,731);assert.equal(result.n,724);
 assert.equal(result.date,'2013-01-01');
 const expected=[[2729,734.4267955801105],[1013,933.5220994475138],[1789.857142857143,718.3490528808209]];
 for(const [i,rule] of result.rules.entries()){
  assert.ok(Math.abs(rule.prediction-expected[i][0])<1e-9,rule.name+' forecast');
  assert.ok(Math.abs(rule.mae-expected[i][1])<1e-9,rule.name+' MAE');
 }
});

test('custom history accepts zero counts and maximum-size valid history, rejects overflow and reversed dates',async()=>{
 const {historyForecast}=await import('../diagnostic.mjs');
 const row=(i,count)=>new Date(Date.UTC(1990,0,1+i)).toISOString().slice(0,10)+','+count;
 const csv=(n,count)=>['date,count',...Array.from({length:n},(_,i)=>row(i,count))].join('\r\n');
 const zero=historyForecast(csv(8,0));
 assert.deepEqual(zero.rules.map(r=>[r.prediction,r.mae]),[[0,0],[0,0],[0,0]]);
 const max=historyForecast(csv(10000,1000000000));
 assert.equal(max.n,9993);assert.equal(max.date,row(10000,0).split(',')[0]);
 assert.deepEqual(max.rules.map(r=>[r.prediction,r.mae]),Array(3).fill([1000000000,0]));
 assert.throws(()=>historyForecast(csv(10001,0)),/8–10,000/);
 assert.throws(()=>historyForecast(csv(8,1000000001)),/Invalid/);
 assert.throws(()=>historyForecast(['date,count',...Array.from({length:8},(_,i)=>row(7-i,i))].join('\n')),/contiguous/);
});

test('custom CSV separates observed backtests from the unknown next day',async()=>{
 const {historyForecast,historyCSV}=await import('../diagnostic.mjs');
 const csv='date,count\r\n'+Array.from({length:8},(_,i)=>'2024-02-'+String(i+21).padStart(2,'0')+','+(i+1)).join('\r\n');
 const result=historyForecast(csv);
 assert.equal(historyCSV(result),'date,kind,actual,yesterday,same_weekday_last_week,seven_day_mean\r\n2024-02-28,backtest,8,7,1,4\r\n2024-02-29,forecast,,8,2,5\r\n');
 const upper='date,count\n'+Array.from({length:8},(_,i)=>'9999-12-'+(24+i)+',1').join('\n');
 assert.throws(()=>historyForecast(upper),/four-digit/);
 const [header,...rows]=fs.readFileSync(new URL('../data/day.csv',import.meta.url),'utf8').trim().split(/\r?\n/);
 const cols=header.replaceAll('"','').split(','),d=cols.indexOf('dteday'),c=cols.indexOf('cnt');
 const full=historyForecast(['date,count',...rows.map(line=>{const cells=line.replaceAll('"','').split(',');return cells[d]+','+cells[c]})].join('\n'));
 const exported=historyCSV(full).trimEnd().split('\r\n');
 assert.equal(exported.length,726);assert.match(exported[1],/^2011-01-08,backtest,/);
 assert.match(exported.at(-1),/^2013-01-01,forecast,,2729,1013,1789\.857/);
});
