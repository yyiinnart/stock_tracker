/* Market observation: pure calculations shared by the page and node tests.
   Defaults contain generic thresholds only, never tickers or personal rules. */
(function(root){
 const BAND_NAMES=['低檔','偏低','中性','偏高','過熱'];
 const SKIP_CLASSES=['現金','貸款'];
 const CODE_RE=/^[A-Za-z0-9^=._-]{1,20}$/;
 const MIN_HISTORY=120;
 function defaults(){return {
  version:1,
  indexCode:'',
  extraWatch:[],
  position:{lookback:250,bands:[20,40,60,80]},
  labels:{valueMaxPosition:30,valueMaxPremium:0.3,heatMinPosition:70,heatMinReturn20:15,heatMinVolRatio:1.5,premiumWarn:1},
  rebalance:{base:'total',cashFloor:0,cashFloorCurrency:'TWD'}
 };}
 const num=v=>typeof v==='number'&&Number.isFinite(v);
 function validate(value){
  if(value==null)return;
  if(typeof value!=='object'||Array.isArray(value)||value.version!==1)throw Error('市場設定格式不正確');
  if(typeof value.indexCode!=='string'||(value.indexCode&&!CODE_RE.test(value.indexCode)))throw Error('大盤代號格式不正確');
  if(!Array.isArray(value.extraWatch)||value.extraWatch.length>40||value.extraWatch.some(c=>typeof c!=='string'||!CODE_RE.test(c)))throw Error('自選觀察代號格式不正確');
  const p=value.position;
  if(!p||!Number.isInteger(p.lookback)||p.lookback<MIN_HISTORY||p.lookback>500)throw Error('位階回看天數需介於 120–500');
  if(!Array.isArray(p.bands)||p.bands.length!==4||!p.bands.every(num)||p.bands.some((b,i)=>b<=0||b>=100||(i&&b<=p.bands[i-1])))throw Error('位階分級需為 4 個遞增且介於 0–100 的數字');
  const l=value.labels;
  if(!l||!['valueMaxPosition','valueMaxPremium','heatMinPosition','heatMinReturn20','heatMinVolRatio','premiumWarn'].every(k=>num(l[k])))throw Error('標籤門檻需為數字');
  if(l.valueMaxPosition<0||l.valueMaxPosition>100||l.heatMinPosition<0||l.heatMinPosition>100||l.heatMinVolRatio<=0)throw Error('標籤門檻超出範圍');
  const r=value.rebalance;
  if(!r||r.base!=='total'||!num(r.cashFloor)||r.cashFloor<0||!['TWD','USD'].includes(r.cashFloorCurrency))throw Error('再平衡設定不正確');
 }
 // Missing sections from older versions fall back to defaults; existing values are kept.
 function normalize(value){
  if(value==null)return defaults();
  const d=defaults(),v=JSON.parse(JSON.stringify(value));
  const out={...d,...v,position:{...d.position,...(v.position||{})},labels:{...d.labels,...(v.labels||{})},rebalance:{...d.rebalance,...(v.rebalance||{})}};
  out.extraWatch=Array.isArray(out.extraWatch)?out.extraWatch:[];
  validate(out);return out;
 }
 function marketOf(code,fx){if(/[\^=.]/.test(code))return 'RAW';if(fx!=null)return fx>1.5?'US':'TW';return /^\d/.test(code)?'TW':'US';}
 // Every holding except cash/loans, then index and manual extras; one entry per code.
 function watchlist(live,settings){
  const s=settings||defaults(),seen=new Map();
  for(const r of live||[]){
   if(!r||SKIP_CLASSES.includes(r.cls)||typeof r.code!=='string')continue;
   const code=r.code.trim();if(!CODE_RE.test(code)||seen.has(code))continue;
   if(num(r.shares)&&r.shares<=0)continue;
   seen.set(code,{code,market:marketOf(code,r.fx),name:r.name||'',source:'holding'});
  }
  if(s.indexCode&&!seen.has(s.indexCode))seen.set(s.indexCode,{code:s.indexCode,market:marketOf(s.indexCode),name:'',source:'index'});
  for(const code of s.extraWatch||[])if(!seen.has(code))seen.set(code,{code,market:marketOf(code),name:'',source:'extra'});
  return [...seen.values()];
 }
 function signature(list){return JSON.stringify(list.map(i=>[i.code,i.market]).sort((a,b)=>a[0].localeCompare(b[0])));}
 function cleanRows(rows){
  if(!Array.isArray(rows))return [];
  return rows.filter(r=>Array.isArray(r)&&typeof r[0]==='string'&&num(r[1])&&r[1]>0).sort((a,b)=>a[0].localeCompare(b[0]));
 }
 const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
 function ma(closes,n){return closes.length>=n?avg(closes.slice(-n)):null;}
 // rows: [[YYYY-MM-DD, close, volume?], ...]
 function metrics(rows,settings){
  const s=settings||defaults(),data=cleanRows(rows),n=data.length;
  if(!n)return null;
  const closes=data.map(r=>r[1]),last=data[n-1],close=last[1];
  const out={date:last[0],close,days:n,position:null,band:null,min:null,max:null,ma100:ma(closes,100),ma200:ma(closes,200),bias100:null,bias200:null,return20:null,volRatio:null};
  if(n>=MIN_HISTORY){
   const w=closes.slice(-s.position.lookback);out.min=Math.min(...w);out.max=Math.max(...w);
   out.position=out.max===out.min?50:(close-out.min)/(out.max-out.min)*100;
   out.band=band(out.position,s.position.bands);
  }
  if(out.ma100)out.bias100=(close/out.ma100-1)*100;
  if(out.ma200)out.bias200=(close/out.ma200-1)*100;
  if(n>20)out.return20=(close/closes[n-21]-1)*100;
  const vols=data.map(r=>r[2]);
  if(n>20&&num(last[2])&&last[2]>0){const prev=vols.slice(-21,-1).filter(v=>num(v)&&v>0);if(prev.length>=15)out.volRatio=last[2]/avg(prev);}
  return out;
 }
 function band(position,bands){
  if(!num(position))return null;
  const b=bands||defaults().position.bands;let i=0;while(i<4&&position>=b[i])i++;
  return {index:i,name:BAND_NAMES[i]};
 }
 // Labels are independent; several may apply at once. premium is a percentage or null.
 function labels(m,settings,premium=null){
  const l=(settings||defaults()).labels,out=[];if(!m||!num(m.position))return out;
  const hasPremium=num(premium);
  if(m.position<l.valueMaxPosition&&(!hasPremium||premium<=l.valueMaxPremium))out.push({key:'value',name:'價值區'});
  if(m.position>l.heatMinPosition||(num(m.return20)&&num(m.volRatio)&&m.return20>l.heatMinReturn20&&m.volRatio>l.heatMinVolRatio))out.push({key:'heat',name:'升溫區'});
  if(hasPremium&&premium>l.premiumWarn)out.push({key:'premium',name:'溢價'});
  return out;
 }
 // Trading days are not modelled; weekends make anything up to 4 calendar days acceptable.
 function staleDays(updatedAt,now=new Date()){const t=Date.parse(updatedAt||'');return Number.isFinite(t)?Math.max(0,(now-t)/864e5):null;}
 function isStale(updatedAt,now=new Date()){const d=staleDays(updatedAt,now);return d==null||d>4;}
 function validateCache(o){
  if(!o||typeof o!=='object'||Array.isArray(o)||typeof o.history!=='object'||!o.history||Array.isArray(o.history))throw Error('市場資料格式不正確');
  for(const [code,h] of Object.entries(o.history))if(!CODE_RE.test(code)||!h||!Array.isArray(h.rows))throw Error('市場資料格式不正確：'+code);
  return o;
 }
 root.MarketCore={defaults,validate,normalize,watchlist,signature,metrics,band,labels,marketOf,staleDays,isStale,validateCache,BAND_NAMES,MIN_HISTORY};
 if(typeof module!=='undefined')module.exports=root.MarketCore;
})(globalThis);
