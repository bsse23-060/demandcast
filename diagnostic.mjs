// Positive prediction-minus-actual = model overestimated rentals.
export function periodDiagnostic(rows){
 if(!rows.length)throw Error('Expected at least one forecast');
 const day=rows.map(r=>({...r,error:r.prediction-r.actual}));
 return {n:day.length,bias:day.reduce((s,r)=>s+r.error,0)/day.length,
  over:day.filter(r=>r.error>0).length,under:day.filter(r=>r.error<0).length,
  below:day.filter(r=>r.actual<r.low).length,above:day.filter(r=>r.actual>r.high).length,
  worst:day.slice().sort((a,b)=>Math.abs(b.error)-Math.abs(a.error)||a.date.localeCompare(b.date)).slice(0,5)};
}
