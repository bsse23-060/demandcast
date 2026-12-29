// Positive prediction-minus-actual = model overestimated rentals.
export function periodDiagnostic(rows){
 if(!rows.length)throw Error('Expected at least one forecast');
 const day=rows.map(r=>({...r,error:r.prediction-r.actual}));
 return {n:day.length,bias:day.reduce((s,r)=>s+r.error,0)/day.length,
  over:day.filter(r=>r.error>0).length,under:day.filter(r=>r.error<0).length,
  below:day.filter(r=>r.actual<r.low).length,above:day.filter(r=>r.actual>r.high).length,
  worst:day.slice().sort((a,b)=>Math.abs(b.error)-Math.abs(a.error)||a.date.localeCompare(b.date)).slice(0,5)};
}

// Deliberately small plain CSV contract: UTC YYYY-MM-DD date, nonnegative
// integer counts. Missing or duplicate dates are errors, not zero demand.
export function historyForecast(text){
 if(typeof text!=='string'||text.length>500000)throw Error('History exceeds 500 KB.');
 const lines=text.trim().split(/\r?\n/);
 if(lines[0]?.trim()!=='date,count'||lines.length<9||lines.length>10001)throw Error('Provide date,count header and 8–10,000 daily rows.');
 const days=lines.slice(1).map((line,i)=>{
  const parts=line.split(',').map(x=>x.trim()),date=parts[0],count=parts[1];
  if(parts.length!==2||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d+$/.test(count))throw Error('Invalid date or count on line '+(i+2)+'.');
  const time=Date.parse(date+'T00:00:00Z'),value=Number(count);
  if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==date||!Number.isSafeInteger(value)||value>1e9)throw Error('Invalid date or count on line '+(i+2)+'.');
  return {date,time,value};
 });
 if(days.some((d,i)=>i&&d.time-days[i-1].time!==86400000))throw Error('Dates must be contiguous and oldest first.');
 const rules=['Yesterday','Same weekday last week','7-day mean'];
 const estimate=i=>[days[i-1].value,days[i-7].value,days.slice(i-7,i).reduce((a,b)=>a+b.value,0)/7];
 const errors=[0,0,0],backtest=[];
 for(let i=7;i<days.length;i++){
  const predictions=estimate(i);predictions.forEach((p,k)=>errors[k]+=Math.abs(p-days[i].value));
  backtest.push({date:days[i].date,actual:days[i].value,predictions});
 }
 const next=estimate(days.length),n=days.length-7,date=new Date(days.at(-1).time+86400000).toISOString().slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Next day falls outside the four-digit year range.');
 return {date,n,observations:days.length,backtest,rules:rules.map((name,i)=>({name,prediction:next[i],mae:errors[i]/n}))};
}

// Export rolling forecasts and the next unknown observation, never raw user strings.
export function historyCSV(result){
 const header='date,kind,actual,yesterday,same_weekday_last_week,seven_day_mean';
 const rows=result.backtest.map(r=>[r.date,'backtest',r.actual,...r.predictions].join(','));
 rows.push([result.date,'forecast','',...result.rules.map(r=>r.prediction)].join(','));
 return [header,...rows].join('\r\n')+'\r\n';
}
