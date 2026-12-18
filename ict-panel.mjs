import {parseICT,readICT} from './ict-rules.mjs';
const by=id=>document.getElementById(id), key='hv_ict_gold_m5_v1';
let chip=null,last=null,importEpoch=0;
try {const saved=localStorage.getItem(key);if(saved)chip=parseICT(saved);} catch{}
const panel=by('ictPanel'), file=by('ictFile'), status=by('ictStatus'), remove=by('ictRemove');
function preview(a,out) {
 const box=by('ictEvidence'), c=by('ictCanvas');
 box.hidden=!a?.offCanvas||!out.sweep;
 if(box.hidden){box.open=false;c.width=1;c.height=1;return;}
 c.width=a.offCanvas.width;c.height=a.offCanvas.height;
 const ctx=c.getContext('2d');if(!ctx)return;
 ctx.drawImage(a.offCanvas,0,0);
 const roi=a.roi;
 ctx.save();ctx.beginPath();ctx.rect(roi.left,roi.top,roi.right-roi.left,roi.bottom-roi.top);ctx.clip();
 const line=(x1,x2,y,colour)=>{ctx.lineWidth=2;ctx.strokeStyle=colour;ctx.setLineDash([6,3]);ctx.beginPath();ctx.moveTo(x1,y);ctx.lineTo(x2,y);ctx.stroke();ctx.setLineDash([]);};
 if(out.zone){ctx.fillStyle='rgba(34,211,238,.24)';ctx.strokeStyle='#22d3ee';ctx.lineWidth=1.5;ctx.fillRect(out.zone.b.xCenter,out.zone.top,roi.right-out.zone.b.xCenter,out.zone.bottom-out.zone.top);ctx.strokeRect(out.zone.b.xCenter,out.zone.top,roi.right-out.zone.b.xCenter,out.zone.bottom-out.zone.top);}
 if(out.shift)line(out.sweep.opposite.xCenter,out.shift.b.xCenter,out.shift.level,'#a78bfa');
 line(out.sweep.ref.xCenter,out.sweep.b.xCenter,out.sweep.level,'#fbbf24');
 ctx.restore();
}
function render(a) {
 if(last!==a)by('ictEvidence').open=false;
 last=a;
 panel.hidden=!chip;
 if(!chip){preview(null,{});return;}
 let out={verdict:'WAIT',reason:'Scan a clear MT5 XAUUSD M5 screenshot with the chart header visible.'};
 if(a?.goldSample)out.reason='The demo sample is not eligible for ICT scoring.';
 else if(a?.bars&&a?.ocrData&&!a.ocrData.ocrRescued){
   out=readICT(chip,{market:a.ocrData.detectedSymbol,timeframe:a.ocrData.detectedTf,bars:a.bars,roi:a.roi});
 }else if(a)out.reason='The chart header could not be read reliably. Show XAUUSD and M5 in the screenshot.';
 by('ictVerdict').textContent=out.verdict;
 by('ictScore').textContent=Number.isFinite(out.score)?out.score+' / 100':'Not scored';
 by('ictReason').textContent=out.reason;
 preview(a,out);
}
function refresh(){
 status.textContent=chip?'ICT Gold M5 v1 loaded':'No ICT chip loaded';
 remove.hidden=!chip;
 render(last);
}
by('ictImport').disabled=false;
by('ictImport').onclick=()=>file.click();
file.onchange=async()=>{
 const f=file.files?.[0], epoch=++importEpoch;file.value='';if(!f)return;
 try{
  if(f.size>4096)throw Error('Choose ICT-Gold-M5-v1.json, not a ZIP or screenshot.');
  const next=parseICT(await f.text());
  if(epoch!==importEpoch)return;
  localStorage.setItem(key,JSON.stringify(next));chip=next;refresh();
 }catch(e){if(epoch===importEpoch)status.textContent='Could not import. Use ICT-Gold-M5-v1.json. '+(chip?'Previous ICT chip is still loaded.':'');}
};
remove.onclick=()=>{++importEpoch;try{localStorage.removeItem(key);}catch{status.textContent='Could not remove the saved chip.';return;}chip=null;refresh();};
document.addEventListener('hero-ict-scan',e=>render(e.detail));
refresh();
document.dispatchEvent(new Event('hero-ict-ready'));
