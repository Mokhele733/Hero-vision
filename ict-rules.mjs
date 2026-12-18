
export function parseICT(text){
 if(typeof text!=='string'||text.length>4096)throw Error('Choose the ICT Gold M5 JSON.');
 const v=JSON.parse(text);
 const template={format:'hero_ict_rules',version:1,id:'HERO-ICT-GOLD-M5-V1',symbol:'XAUUSD',timeframe:'M5',playbook:'sweep-mss-fvg'};
 if(!v||Array.isArray(v)||Object.keys(v).length!==Object.keys(template).length||Object.keys(template).some(k=>v[k]!==template[k]))
  throw Error('This reader supports only the ICT Gold M5 v1 profile.');
 return template;
}
const med=list=>{const a=[...list].sort((x,y)=>x-y);return a[Math.floor(a.length/2)];};
const waiting=(reason,extra={})=>({verdict:'WAIT',reason,...extra});
export function readICT(profile,view){
 if(!profile||!view||view.market!==profile.symbol||view.timeframe!==profile.timeframe)
  return waiting('Expected a readable XAUUSD M5 chart header.');
 const rows=view.bars.slice(0,-1); // Never use the screenshot’s newest candle for confirmation.
 const roi=view.roi;
 if(rows.length<20||!roi)return waiting('Not enough readable closed candles.');
 const spacing=med(rows.slice(1).map((b,i)=>b.xCenter-rows[i].xCenter));
 const eps=2;
 const hasBar=(b,i)=>!b.goldUnclear&&[b.xCenter,b.highPx,b.lowPx,b.closePx,b.goldOpenPx].every(Number.isFinite)
  && b.xCenter>roi.left&&b.xCenter<roi.right&&b.highPx>roi.top+1&&b.lowPx<roi.bottom-1
  && b.highPx<=Math.min(b.goldOpenPx,b.closePx)&&b.lowPx>=Math.max(b.goldOpenPx,b.closePx)&&b.lowPx>b.highPx
  && (!i||Math.abs(b.xCenter-rows[i-1].xCenter-spacing)<=Math.max(1.5,spacing*.28));
 if(!(spacing>=2))return waiting('Candle spacing is unclear.');
 let start=rows.length-1;
 while(start>=0&&hasBar(rows[start],start))start--;
 start=Math.max(start+1,rows.length-80);
 if(rows.length-start<20)return waiting('A candle is obscured, cropped, or missing in the recent chart.');
 let h=null,l=null,sweep=null,shift=null,zone=null;
 for(let i=start+4;i<rows.length;i++){
  const b=rows[i],p=rows[i-2],prev=rows[i-1],neighbor=[rows[i-4],rows[i-3],prev,b];
  if(neighbor.every(x=>p.highPx+eps<=x.highPx))h={b:p,i:i-2,confirmed:i};
  if(neighbor.every(x=>p.lowPx-eps>=x.lowPx))l={b:p,i:i-2,confirmed:i};
  const validH=h&&h.confirmed<i, validL=l&&l.confirmed<i;
  const up=validH&&b.highPx<h.b.highPx-eps&&b.closePx>h.b.highPx+eps;
  const down=validL&&b.lowPx>l.b.lowPx+eps&&b.closePx<l.b.lowPx-eps;
  if(up&&down){sweep=null;shift=null;zone=null;continue;}
  if((up||down)&&validH&&validL&&h.b.highPx+eps<l.b.lowPx){
   const key=up?h:l;
   if(!sweep||sweep.ref!==key.b){
    const opposite=up?l:h;
    sweep={side:up?-1:1,i,b,ref:key.b,opposite:opposite.b,level:up?key.b.highPx:key.b.lowPx,
      breakLevel:up?opposite.b.lowPx:opposite.b.highPx,eq:(h.b.highPx+l.b.lowPx)/2};
    shift=null;zone=null;
   }
  }
  if(!sweep||i<=sweep.i||i-sweep.i>16)continue;
  if((sweep.side===1?b.closePx>sweep.b.lowPx+eps:b.closePx<sweep.b.highPx-eps)){
    sweep=null;shift=null;zone=null;continue;
  }
  if(!shift&&i-start>=12){
    const typical=med(rows.slice(i-12,i).map(x=>Math.abs(x.goldOpenPx-x.closePx)));
    const body=Math.abs(b.goldOpenPx-b.closePx);
    const dir=sweep.side*(b.goldOpenPx-b.closePx)>0;
    const crossed=sweep.side===1?prev.closePx>=sweep.breakLevel-eps&&b.closePx<sweep.breakLevel-eps
      :prev.closePx<=sweep.breakLevel+eps&&b.closePx>sweep.breakLevel+eps;
    if(dir&&crossed&&body>=Math.max(eps,typical*1.5)&&body>=.60*(b.lowPx-b.highPx))shift={i,b,level:sweep.breakLevel};
  }
  if(shift&&i===shift.i+1){
    const a=rows[i-2];
    const top=sweep.side===1?b.lowPx:a.lowPx;
    const bottom=sweep.side===1?a.highPx:b.highPx;
    if(bottom-top>=eps)zone={i,b,top,bottom};
  }
  if(zone&&i>zone.i&&(sweep.side===1?b.lowPx>=zone.bottom:b.highPx<=zone.top))zone=null;
 }
 if(!sweep||rows.length-1-sweep.i>16)return waiting('No recent closed sweep and reclaim of a confirmed swing.',{score:0});
 if(!shift)return waiting('Sweep confirmed. Waiting for a close through the opposite swing with a strong body.',{sweep,score:30});
 if(!zone)return waiting('Sweep and market structure shift confirmed. No unfilled FVG from that shift.',{sweep,shift,score:65});
  const last=rows.at(-1), recent=rows.slice(Math.max(start,shift.i-12),shift.i);
  const range=Math.max(2,med(recent.map(b=>b.lowPx-b.highPx)));
  const clamp=x=>Math.max(0,Math.min(4,x));
  const tail=rows.slice(shift.i+1);
  let breaker=null;
  for(let j=1;j<tail.length-1;j++){
    const t=tail[j],n=tail[j+1],level=shift.level;
    const held=sweep.side===1?t.lowPx>=level-eps&&t.closePx<level-eps:t.highPx<=level+eps&&t.closePx>level+eps;
    const reaction=sweep.side===1?n.closePx<t.closePx-eps:n.closePx>t.closePx+eps;
    if(held&&reaction){breaker={at:t,level};break;}
  }
  const origin=rows.slice(Math.max(sweep.i,shift.i-3),shift.i).reverse().find(b=>sweep.side*(b.goldOpenPx-b.closePx)<0)||null;
  const vector=[clamp(Math.abs(sweep.level-(sweep.side===1?sweep.b.lowPx:sweep.b.highPx))/range),
    clamp(Math.abs(shift.b.goldOpenPx-shift.b.closePx)/range),clamp((zone.bottom-zone.top)/range),clamp((zone.i-sweep.i)/4)];
  const signature=rows.slice(-20).map(b=>[b.highPx,b.lowPx,b.closePx,b.goldOpenPx].map(y=>Math.round((y-last.closePx)/range*100)).join(',')).join(';');

 return {verdict:sweep.side===1?'BUY SETUP':'SELL SETUP',
  reason:'Sweep and reclaim, displacement close through the opposite swing, and a matching unfilled fair value gap.',
  sweep,shift,zone,score:100,breaker,origin,vector,signature,context:last.closePx<sweep.eq?'Premium':last.closePx>sweep.eq?'Discount':'At equilibrium'};
}

export function reviewedHint(out,items) {
 if(!out.vector||!out.signature)return 'Review learning only uses clearly marked cases.';
 const rows=items.filter(x=>x?.side===out.verdict && x.signature!==out.signature && Array.isArray(x.v) && x.v.length===4
  && x.v.every(n=>Number.isFinite(n)&&n>=0&&n<=4) && (x.ok===true||x.ok===false));
 const wins=rows.filter(x=>x.ok).length;
 if(wins<6||rows.length-wins<6)return 'Learning: '+wins+' accurate / '+(rows.length-wins)+' corrections for this side. Need six of each to compare.';
 const nearest=rows.map(row=>({ok:row.ok,d:Math.sqrt(row.v.reduce((d,x,i)=>d+(x-out.vector[i])**2,0))})).sort((a,b)=>a.d-b.d).slice(0,5);
 if(nearest[4].d>1.25)return 'Learning: not enough similar reviewed charts.';
 const n=nearest.filter(x=>x.ok).length;
 return 'Learning: '+n+' of 5 similar reviewed scans were marked accurate. This does not change the ICT score or direction.';
}
