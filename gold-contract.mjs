// Closed-bar SMC contract. No pixel or heuristic features enter this routine.
const safe=(ok,msg)=>{if(!ok)throw Error(msg)};
const identity=(inputs,dir)=>({inputs,dir});
function rounding(x,n=6){
 const s=Number(x.toFixed(n)), a=Math.abs(x), base=2**(n+1)*a;
 return Number.isSafeInteger(base)&&base%2===1&&Math.round(Math.abs(s)*10**n)%2===1 ? s-Math.sign(s)/10**n:s
}
export function smc(b){
 safe(b.length===240,'240 fully closed candles are required.');
 for(let i=220;i<240;i++)safe(b[i][0]-b[i-1][0]===300,'A session break or missing candle interrupts the latest 21 bars.');
 let h=null,l=null;
 for(let i=2;i<237;i++){
  let n=[b[i-2],b[i-1],b[i+1],b[i+2]];
  if(n.every(z=>b[i][2]>z[2]))h=b[i][2];
  if(n.every(z=>b[i][3]<z[3]))l=b[i][3];
 }
 const [time,open,high,low,close]=b[239],prev=b[238][4];
 let atr=0;
 for(let j=226;j<240;j++){let r=b[j],p=b[j-1][4];atr+=Math.max(r[2]-r[3],Math.abs(r[2]-p),Math.abs(r[3]-p))}
 atr=Math.max(atr/14,1e-9);
 const swing=b.slice(-16,-1),H=rows=>Math.max(...rows.map(z=>z[2])),L=rows=>Math.min(...rows.map(z=>z[3]));
 let dir=0,sw=0,delta=0,level;
 if(h!==null&&prev<=h&&close>h&&close-h>=.35*atr){
  dir=1;sw=+(L(b.slice(-3))<L(swing));delta=close-H(swing);level=h;
 }else if(l!==null&&prev>=l&&close<l&&l-close>=.35*atr){
  dir=-1;sw=+(H(b.slice(-3))>H(swing));delta=L(swing)-close;level=l;
 }else return {status:'NO_BOS',dir:null,atr,close};
 const hour=Math.floor(time/3600)%24;
 const decision=identity({body_ratio:rounding(Math.min(1,Math.abs(close-open)/Math.max(high-low,1e-9))),
  sweep_occurred:sw,rr_ratio:2.5,bos_displacement_atr:rounding(Math.min(10,Math.max(0,delta/atr))),
  session_id:hour>=12&&hour<16?3:hour>=16&&hour<21?2:hour>=7&&hour<12?1:0},dir);
 return {...decision,atr,close,level};
}
