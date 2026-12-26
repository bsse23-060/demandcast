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
