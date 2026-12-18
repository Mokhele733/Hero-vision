// No outbound calls, storage or trade actions. Only an authenticated local packet
// supplies features. Geometry and OCR are vetoes, never model inputs.
import {scoreSetup} from './vision-chip.mjs';
import {smc} from './gold-contract.mjs';
import {acceptedPackets} from './gold-checks.mjs';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const format='HV3-closed/v1';
const symbol='XAUUSD';
const tf='M5';
const id='HERO-GOLD-M5-FROZEN-RESEARCH-20261217';
const sha='a72d070e035a3e6d0c93201e3347c401007f57ece9a1e8dd00831ce9a18ed2b9';
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),n=>n.toString(16).padStart(2,'0')).join('');
function header(a){
 const o=a.ocrData;
 check(!a.goldSample,'A sample image cannot verify a broker setup.');
 check(o?.detectedSymbol===symbol&&o?.detectedTf===tf,'The screenshot must clearly identify XAUUSD and M5.');
 const h=o.goldHeader;
 check(/\bXAUUSD\b/.test(h)&&/\bM5\b/.test(h)&&!/\b(?:M(?!5\b)\d+|H\d+|D1|W1|MN1|[A-Z]{3}(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD)|US30|NAS100|BTCUSD)\b/.test(h.replace(/\bXAUUSD\b/g,'')),
       'The symbol or timeframe in the image is ambiguous.');
 check(o.axisModel?.count>=3&&Number.isFinite(o.axisModel.intercept)&&o.axisModel.slope<0,'Need three readable price labels on the right.');
 check(a.bars.length>=21,'Need 20 clear closed candles and the following candle.');
 check(['BULLISH','BEARISH'].includes(a.direction),'Photo SMC has no clear direction.');
}
async function verifyPacket(d){
 check(d?.format===format,'Choose a 240-bar HV3-closed/v1 file from Save candles. A chip or feature file is insufficient.');
 check(d.market===symbol&&d.timeframe===tf&&d.source==='Deriv-Demo','File must match Deriv-Demo XAUUSD M5.');
 const {market,timeframe,source,source_sha256,as_of_utc,bars}=d;
 check(Object.keys(d).length===7&&typeof source_sha256==='string'&&/^[a-f0-9]{64}$/.test(source_sha256),'Unexpected file fields or missing source fingerprint.');
 const t=Date.parse(as_of_utc)/1000;
 check(typeof as_of_utc==='string'&&Number.isSafeInteger(t)&&t%300===0&&new Date(t*1000).toISOString().replace('.000Z','Z')===as_of_utc,'Expected a five-minute UTC close.');
 check(Array.isArray(bars)&&bars.length===240&&bars.at(-1)?.[0]===t-300,'Need 240 closed bars ending at the stated close.');
 for(let i=0;i<bars.length;i++){
  const row=bars[i];
  check(Array.isArray(row)&&row.length===5&&row.every(n=>Number.isFinite(n)&&n>0),'A candle value is invalid.');
  const [time,open,high,low,close]=row;
  check(Number.isSafeInteger(time)&&time%300===0&&(!i||time>bars[i-1][0])&&Math.min(open,close)>=low&&Math.max(open,close)<=high,'Invalid candle order, range or time.');
 }
 check(crypto?.subtle,'A secure app origin is required to verify this file.');
 const key=await digest(JSON.stringify({format,market,timeframe,as_of_utc,source,source_sha256,bars}));
 check(acceptedPackets.has(key),'File changed or outside the 631 reviewed Gold M5 setups. Use the original Save candles JSON.');
 return {t,bars,signal:smc(bars)};
}
// Match the photographed penultimate candle to the close. The last candle
// only confirms the next slot exists. It never contributes a price to smc().
function verifyGeometry(a,bars){
 const o=a.ocrData,m=o.axisModel,k=o.origHeight/a.offCanvas.height;
 const p=a.bars.slice(-21);
 const step=(p[20].xCenter-p[0].xCenter)/20;
 check(step>=5&&p.every((v,i)=>Math.abs(v.xCenter-p[0].xCenter-i*step)<=Math.min(2,step*.22)),
  'Uneven or incomplete candle grid. Use a clear full chart with the next candle visible.');
 const y=v=>(v-m.intercept)/m.slope/k;
 let error=0;
 for(let i=0;i<20;i++){
  const b=p[i],r=bars[220+i];
  check(!b.goldUnclear&&b.highPx>a.roi.top&&b.lowPx<a.roi.bottom,'Ambiguous color, missing body or clipped wick.');
  const pos=[b.goldOpenPx,b.highPx,b.lowPx,b.closePx];
  for(let n=0;n<4;n++)error=Math.max(error,Math.abs(pos[n]-y(r[n+1])));
  if(Math.abs(y(r[1])-y(r[4]))>=2)check(b.bullish===(r[4]>r[1]),'A visible candle direction differs from the file.');
 }
 check(error<=3,'The last 20 closed candles do not align with this file. Check the chart, zoom and close time.');
 check(!p[20].goldUnclear,'The following candle is unclear. Cannot verify closure.');
 return {error,step,x:p[20].xCenter};
}
// Use two independent printed UTC time labels on the screenshot. Compare
// chart slots, not the phone clock, filename, chip date or photo metadata.
export function verifyTimes(words,grid,t,widthRatio){
 const labels=[],months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
 for(let i=0;i<words.length;i++){
  const w=words[i],m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(w.text.trim());
  if(!m)continue;
  const prev=words[i-1],day=words[i-2];
  const hasDate=prev&&day&&months.includes(prev.text.toUpperCase())&&/^\d{1,2}$/.test(day.text);
  const left=hasDate?day:w;
  if(!w.bbox||!left.bbox||!Number.isFinite(w.confidence)||w.confidence<65)continue;
  const x=(left.bbox.x0+w.bbox.x1)/2/widthRatio;
  const n=(grid.x-x)/grid.step,offset=Math.round(n);
  if(offset<0||offset>20)continue;
  check(Math.abs(n-offset)<=.45,'Time labels do not align with the candle grid.');
  const expected=new Date((t-offset*300)*1000);
  check(+m[1]===expected.getUTCHours()&&+m[2]===expected.getUTCMinutes()&&
    (!hasDate||(+day.text===expected.getUTCDate()&&prev.text.toUpperCase()===months[expected.getUTCMonth()])),
    'The screenshot time or date differs from the candle file.');
  labels.push({offset,hasDate});
 }
 check(labels.some(v=>v.hasDate)&&new Set(labels.map(v=>v.offset)).size>=2,'Need two legible UTC time ticks under the last 21 candles, including a day and month.');
}
async function times(a,worker,grid,t){
 check(worker&&a.goldSource,'Time labels could not be checked. Retry with OCR available.');
 const img=a.goldSource,c=document.createElement('canvas');
 c.width=img.width;c.height=Math.round(img.height*.18);
 c.getContext('2d').drawImage(img,0,c.height-img.height);
 const result=await worker.recognize(c);
 verifyTimes(result?.data?.words||[],grid,t,img.width/a.offCanvas.width);
}
export async function review(chip,a,d,worker,valid){
 check(chip?.portable&&chip.research_only&&chip.chip_id===id&&chip.payload_sha256===sha,'The verified frozen Gold M5 chip is required.');
 header(a);
 const {t,bars,signal}=await verifyPacket(d);
 check(signal.dir&&a.direction===(signal.dir===1?'BULLISH':'BEARISH'),'Photo SMC and the closed-candle break disagree or no break was found.');
 check(a.structureEvent?.bar.index===a.bars.length-2&&a.structureEvent.type===a.direction,
   'Photo SMC must show the break on the last closed candle, directly before the next candle.');
 const grid=verifyGeometry(a,bars);
 check(valid(),'Scan changed.');
 await times(a,worker,grid,t);
 check(valid(),'Scan changed.');
 const result=scoreSetup(chip,{strategy_id:'smc_bos',market:symbol,timeframe:tf,inputs:signal.inputs});
 const logit=chip.inputs.reduce((s,k,i)=>s+chip.model.weights[i]*((signal.inputs[k]-chip.scaler.mean[i])/chip.scaler.scale[i]),chip.model.bias);
 return {...result,logit,cutoff:chip.model.cutoff_logit,time:d.as_of_utc,error:grid.error,inputs:signal.inputs};
}
