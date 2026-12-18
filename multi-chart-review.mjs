
export function summarizeReview(results){
 if(results.length<2)return 'WAIT: Add both H1 and M15.';
 if(results.some(r=>r.market!==results[0].market))return 'WAIT: Charts are from different markets.';
 const [h,s,m]=results;
 const usable=r=>r&&['BULLISH','BEARISH'].includes(r.bias)&&r.evidence.length>0;
 if(!usable(h)||!usable(s))return 'H1 or M15 unclear: not enough readable structure to confirm alignment.';
 if(h.bias!==s.bias)return 'H1 and M15 disagree: '+h.bias.toLowerCase()+' context, '+s.bias.toLowerCase()+' setup.';
 const lead='H1 and M15 align '+h.bias.toLowerCase()+'.';
 if(!m)return lead+' M5 detail not supplied.';
 if(!usable(m))return lead+' M5 detail is unclear.';
 if(m.bias!==h.bias)return lead+' M5 leans '+m.bias.toLowerCase()+' against them.';
 return lead+' M5 agrees.';
}
// This review never scores a chip. Opening M5 starts a fresh normal scan.
export function bindReview({analyze,ocr,openSingle,busy,readEvidence}) {
 const el=id=>document.getElementById(id), dlg=el('multiDialog');
 const fields=['H1','M15','M5'];
 let snapshot=null,run=0;
 const summary=el('multiSummary');
 const input=tf=>el('multi'+tf);
 const reset=()=>{
  run++;snapshot=null;el('multiOpen').hidden=true;
  fields.forEach(tf=>{el('summary'+tf).textContent=input(tf).files.length?'Selected':'No image';});
  summary.textContent='Select H1 and M15 from the same market. M5 is optional.';
 };
 const lock=on=>{
  for(const tf of fields)input(tf).disabled=on;
  el('multiRun').disabled=on;
 };
 const clear=()=>{for(const tf of fields)input(tf).value='';reset()};
 dlg.onclose=clear;
 el('multiClose').onclick=()=>dlg.close();
 for(const tf of fields)input(tf).onchange=reset;
 el('multiOpen').onclick=()=>{
  const f=snapshot;
  if(!f||busy())return;
  dlg.close();openSingle(f);
 };
 async function inspect(file,tf,key){
  if(!file||!file.type.startsWith('image/')||file.size>16*1024*1024)throw Error('Choose a chart image under 16 MiB for '+tf+'.');
  const img=new Image(),url=URL.createObjectURL(file);
  try{
   img.src=url;await img.decode();
   if(key!==run)return;
   const c=document.createElement('canvas'),k=Math.min(1,2600/Math.max(img.width,img.height));
   c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
   c.getContext('2d').drawImage(img,0,0,c.width,c.height);
   const a=analyze(c);
   const o=await ocr(c,a.lastClosePx*c.height/a.offCanvas.height);
   if(!o?.detectedSymbol||o.detectedTf!==tf||a.bars.length<8)
    throw Error('Cannot confirm '+tf+' and its market. Check the chart header and candles.');
   return {market:o.detectedSymbol,bias:a.direction,evidence:readEvidence(a)};
  }finally{URL.revokeObjectURL(url)}
 }
 el('multiRun').onclick=async()=>{
  if(busy()){summary.textContent='Wait for the current scan to finish.';return}
  reset();const key=run;
  if(!input('H1').files.length||!input('M15').files.length){summary.textContent='WAIT · Add both H1 and M15.';return}
  lock(true);
  try{
   const results=[];
   for(const tf of fields){
    const file=input(tf).files[0];if(!file)continue;
    summary.textContent='Reading '+tf+'…';
    const result=await inspect(file,tf,key);
    if(key!==run)return;
    el('summary'+tf).textContent=result.bias.toLowerCase()+' • '+(result.evidence.join(' • ') || 'No clear FVG, IFVG or CHoCH');
    if(results.length&&result.market!==results[0].market)throw Error('Charts are from different markets. Use one symbol.');
    results.push(result);
   }
   summary.textContent=results[0].market+' · '+summarizeReview(results)+' Screenshot context only; capture times are unverified. No Brain Chip ran here.';
   snapshot=input('M5').files[0];el('multiOpen').hidden=!snapshot;
  }catch(e){if(key===run)summary.textContent='WAIT · '+e.message;}
  finally{lock(false)}
 };
}
