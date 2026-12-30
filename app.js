import {periodDiagnostic,historyForecast,historyCSV} from './diagnostic.mjs';
const $=x=>document.getElementById(x),fmt=x=>Math.round(x).toLocaleString('en-US'),svg=$('chart'),ns='http://www.w3.org/2000/svg';
let data,auditData,rows,index,chartScale;const make=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(text!==undefined)el.textContent=text;return el};
const td=(row,values,cls)=>{const tr=document.createElement('tr');if(cls)tr.className=cls;for(let v of values){const cell=document.createElement('td');cell.textContent=v;tr.append(cell)}row.append(tr)};
function draw(){svg.replaceChildren();const left=66,right=880,top=18,bottom=357;
 const max=Math.ceil(Math.max(...rows.map(r=>Math.max(r.actual,r.high,r.yesterday)))/2000)*2000;
 const x=i=>left+(right-left)*i/Math.max(1,rows.length-1),y=n=>bottom-(bottom-top)*n/max;chartScale={left,right};
 for(let v=0;v<=max;v+=max/5){svg.append(make('line',{x1:left,y1:y(v),x2:right,y2:y(v),stroke:'#bdb5a6','stroke-width':.8,'stroke-dasharray':v?'3 5':'none'}),make('text',{x:left-10,y:y(v)+4,'text-anchor':'end','font-size':13,fill:'#706e67'},fmt(v)))}
 const pointCount=Math.min(rows.length,7);for(let j=0;j<pointCount;j++){const i=Math.round(j*(rows.length-1)/Math.max(1,pointCount-1));svg.append(make('text',{x:x(i),y:385,'text-anchor':j===0?'start':j===pointCount-1?'end':'middle','font-size':13,fill:'#706e67'},rows[i].date.slice(5)))}
 if($('showband').checked){const points=rows.map((r,i)=>x(i)+','+y(r.high)).concat(rows.slice().reverse().map((r,j)=>x(rows.length-1-j)+','+y(r.low))).join(' ');svg.append(make('polygon',{points,fill:'#a9bcd9','fill-opacity':.47}))}
 const line=(field,stroke,dash)=>svg.append(make('polyline',{points:rows.map((r,i)=>x(i)+','+y(r[field])).join(' '),fill:'none',stroke,'stroke-width':field==='prediction'?2.9:1.65,'stroke-linejoin':'round','stroke-dasharray':dash||''}))
 if($('showbaseline').checked)line('yesterday','#c65331','4 4');line('actual','#252522');line('prediction','#1b4d94');
 const selected=rows[index];svg.append(make('line',{x1:x(index),x2:x(index),y1:top,y2:bottom,stroke:'#1b4d94','stroke-width':1,'stroke-dasharray':'3 4'}),make('circle',{cx:x(index),cy:y(selected.prediction),r:5,fill:'#1b4d94',stroke:'#fff','stroke-width':2}),make('circle',{cx:x(index),cy:y(selected.actual),r:5,fill:'#252522',stroke:'#fff','stroke-width':2}))
}
function inspect(i){index=Math.max(0,Math.min(rows.length-1,i));$('day').value=index;const r=rows[index],day=new Date(r.date+'T00:00:00Z');$('date').textContent=r.date;$('selected-date').textContent=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(day);$('selected-range').textContent='Empirical envelope: '+fmt(r.low)+' — '+fmt(r.high);$('prediction').textContent=fmt(r.prediction);$('actual').textContent=fmt(r.actual);$('error').textContent=fmt(Math.abs(r.prediction-r.actual));$('yesterday').textContent=fmt(r.yesterday);draw()}
function filter(){const m=$('month').value;rows=data.series.filter(r=>m==='all'||r.date.startsWith(m));$('day').max=rows.length-1;$('start').textContent=rows[0].date;$('end').textContent=rows.at(-1).date;inspect(Math.floor(rows.length/2));renderPeriodDiagnostics()}
function start(){const s=data.scores,model=s.at(-1),base=s[0];$('headline').textContent=fmt(model.mae);$('improvement').textContent=((base.mae-model.mae)/base.mae*100).toFixed(1)+'% lower MAE';$('coverage').textContent=(data.interval.test_coverage*100).toFixed(1)+'%';for(const r of s)td($('scores'),[r.name,fmt(r.mae),fmt(r.rmse),r.wape.toFixed(2)+'%'],r===model?'model':'');for(const r of data.validation)td($('validation'),[r.name,fmt(r.mae)],r.name===data.selected?'model':'');for(const r of data.splits){const el=document.createElement('div');el.className='phase';el.style.flex=r.days;for(const [tag,txt] of [['span',r.name],['b',r.days+' days'],['span',r.start+' → '+r.end]]){const e=document.createElement(tag);e.textContent=txt;el.append(e)}$('splits').append(el)}
 $('chosen').textContent=data.selected+' was selected by lowest validation MAE from five fixed configurations. Test predictions use a frozen estimator refitted on training + validation.';$('next').textContent=data.next.date+': '+fmt(data.next.prediction)+' predicted rides ('+fmt(data.next.low)+'–'+fmt(data.next.high)+' envelope).';filter()
}
$('month').addEventListener('change',filter);$('day').addEventListener('input',e=>inspect(Number(e.target.value)));$('showband').addEventListener('change',draw);$('showbaseline').addEventListener('change',draw);svg.addEventListener('pointerdown',e=>{if(!rows?.length||!chartScale)return;const transform=svg.getScreenCTM();if(!transform)return;const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());if(!Number.isFinite(point.x))return;inspect(Math.round((point.x-chartScale.left)/(chartScale.right-chartScale.left)*(rows.length-1)))});
$('download').addEventListener('click',()=>{const keys=['date','actual','prediction','yesterday','lastweek','average','low','high'];const csv=[keys.join(','),...rows.map(r=>keys.map(k=>r[k]).join(','))].join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='demandcast-'+$('month').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
const signed=n=>(n>0?'+':n<0?'−':'')+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function renderAudit(){
 const selected=auditData.comparisons[$('audit-baseline').value],overall=selected.overall;
 $('audit-delta').textContent=signed(overall.delta_mae);
 $('audit-months').replaceChildren();
 for(const m of selected.monthly){
   const tr=document.createElement('tr'),cell=document.createElement('td'),button=document.createElement('button');
   button.type='button';button.textContent=m.month;button.className='month-link';button.addEventListener('click',()=>{$('month').value=m.month;filter();$('forecast').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});$('month').focus({preventScroll:true})});
   cell.append(button);tr.append(cell);
   for(const [value,cls] of [[fmt(m.model_mae),''],[fmt(m.baseline_mae),''],[signed(m.delta_mae),m.delta_mae>=0?'gain':'loss'],[(m.coverage*100).toFixed(1)+'%','']]){
     const el=document.createElement('td');el.textContent=value;el.className=cls;tr.append(el)
   }
   $('audit-months').append(tr)
 }
 $('audit-intervals').replaceChildren();
 for(const b of selected.intervals){const p=document.createElement('p');p.textContent=b.block_days+'-day blocks: '+signed(b.lower)+' to '+signed(b.upper);$('audit-intervals').append(p)}
 const crosses=selected.intervals.some(b=>b.lower<=0&&b.upper>=0);
 $('audit-note').textContent=crosses?'At least one interval spans zero: the apparent advantage is uncertain.':'Neither interval spans zero, but this does not establish generalization or statistical significance.';
}
$('audit-baseline').addEventListener('change',()=>{if(auditData)renderAudit()});
function renderPeriodDiagnostics(){
 const d=periodDiagnostic(rows);
 $('diagnostic-summary').textContent=d.n+' days; average signed error '+signed(d.bias)+' rides/day; '+d.over+' overestimates, '+d.under+' underestimates, '+(d.n-d.over-d.under)+' exact; '+d.below+' below and '+d.above+' above the empirical envelope.';
 $('worst-days').replaceChildren(...d.worst.map(r=>{
  const tr=document.createElement('tr'),cell=document.createElement('td'),button=document.createElement('button');
  button.type='button';button.className='month-link';button.textContent=r.date;
  button.onclick=()=>{inspect(rows.findIndex(x=>x.date===r.date));$('forecast').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});$('day').focus({preventScroll:true})};
  cell.append(button);tr.append(cell);
  for(const v of [fmt(r.actual),fmt(r.prediction),signed(r.error),r.actual<r.low?'Below':r.actual>r.high?'Above':'Inside']){const td=document.createElement('td');td.textContent=v;tr.append(td)}
  return tr;
 }));
}

let customResult=null;
function clearCustom(){customResult=null;$('custom-export').disabled=true;$('custom-rows').replaceChildren();$('custom-heading').textContent='';}
function customForecast(){
 clearCustom();
 try{
  const f=historyForecast($('custom-history').value);
  $('custom-heading').textContent='Next day: '+f.date+' · '+f.observations+' observations · '+f.n+' rolling historical errors';
  for(const r of f.rules)td($('custom-rows'),[r.name,r.prediction.toFixed(2),r.mae.toFixed(2)]);
  customResult=f;$('custom-export').disabled=false;
  $('custom-status').textContent='Computed locally. Backtest errors are descriptive, not a forecast guarantee.';
 }catch(e){$('custom-status').textContent=e.message;}
}
$('custom-export').addEventListener('click',()=>{
 if(!customResult)return;
 const url=URL.createObjectURL(new Blob([historyCSV(customResult)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='demandcast-history-'+customResult.date+'.csv';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
let sampleRevision=0;
$('custom-history').addEventListener('input',()=>{sampleRevision++;clearCustom();$('custom-status').textContent='History changed. Recalculate.';});
$('custom-run').addEventListener('click',()=>{sampleRevision++;customForecast();});
$('custom-sample').addEventListener('click',async()=>{
 const token=++sampleRevision;clearCustom();$('custom-status').textContent='Loading sample history…';
 try{
  const res=await fetch('./data/day.csv');if(!res.ok)throw Error('Example history is unavailable.');
  const [header,...lines]=(await res.text()).trim().split(/\r?\n/),cols=header.split(',').map(s=>s.replaceAll('"','')),d=cols.indexOf('dteday'),c=cols.indexOf('cnt');
  if(d<0||c<0)throw Error('Example history is unavailable.');
  if(token!==sampleRevision)return;
  $('custom-history').value='date,count\n'+lines.slice(0,60).map(line=>{const cells=line.split(',').map(s=>s.replaceAll('"',''));return cells[d]+','+cells[c]}).join('\n');
  customForecast();
 }catch(e){if(token===sampleRevision)$('custom-status').textContent=e.message;}
});

// The historical dashboard uses fetched artifacts. Wire the local controls
// first, so a slow or stalled artifact cannot block forecasting pasted data.
$('custom-run').disabled=false;
$('custom-sample').disabled=false;
async function loadReferenceDashboard(){
 try{
  const response=await fetch('./data/results.json');
  if(!response.ok)throw Error('Results not available');
  data=await response.json();
  start();
  for(const id of ['month','day','showband','showbaseline','download'])$(id).disabled=false;
 }catch(error){
  $('chartnote').textContent='Could not load forecast data. Run a local HTTP server in the project directory. '+error.message;
  $('audit-note').textContent='Audit unavailable because the historical forecast could not be loaded.';
  return;
 }
 try{
  const response=await fetch('./data/audit.json');
  if(!response.ok)throw Error('Missing audit');
  auditData=await response.json();renderAudit();$('audit-baseline').disabled=false;
 }catch{
  $('audit-note').textContent='Audit unavailable. Generate with python src/audit.py.';
  $('audit-baseline').disabled=true;
 }
}
void loadReferenceDashboard();
