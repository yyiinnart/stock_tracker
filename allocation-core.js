/* 台股溫度（逆向工程版 v1；2026-12-10 位階、量能改新公式）: pure calculations shared by the page and node tests.
   持股% = 100 − 五項溫度平均 ÷ 2. No tickers here: the index and VIX series come from the user's own
   market settings, and market amounts from the TWSE FMTQIK monthly report (元). */
(function(root){
 const KEYS=['retail','foreign','position','social','volume'];
 const NAMES={retail:'散戶',foreign:'外資',position:'位階',social:'社交',volume:'量能'};
 // Equals the formula's own edges (100 − 溫度÷2 at 30/60/80/100); only used to name the band.
 const BANDS=[{max:30,equity:[85,100]},{max:60,equity:[70,85]},{max:80,equity:[60,70]},{max:100,equity:[50,60]}];
 const TOLERANCE=4,LOG_MAX=200,MIN_FIT=5;
 const num=v=>typeof v==='number'&&Number.isFinite(v);
 const clamp=v=>Math.max(0,Math.min(100,v));
 const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
 /* ===== 公式參數（擁有者在這裡更新；2026-12-10 起畫面上不能調） =====
    位階 = posA + posB × z，z =（今日收盤 − 近 posDays 日收盤平均）÷ 近 posDays 日收盤母體標準差（含今日）。
    量能 = volK ×（當日成交金額 ÷ 前 volDays 個交易日平均，不含當日）+ volC。兩項都限制在 0–100。
    社交 = socialPosK × 位階 + socialPosC；外資 = foreignPosC + foreignPosK × 位階（2026-12-11 起，暫時的近似公式，
      用 2026/12/2～12/11 的 12 筆讀數擬合；位階＝上面算出的位階溫度，有手動值時用手動值；結果限制在 0–100）。
      位階算不出來時用 socialFixed／foreign 固定值。把 socialPosK/C 或 foreignPosK/C 設成 null 就回到下面的舊規則：
    社交 = socialA − socialB × VIX（兩個都有值時），否則用 socialFixed。
    散戶／外資 = a + b × 風控溫度的融資變化／外資動向百分位（a、b 都有值時），否則用固定值（散戶 retail、外資 foreign）。
    散戶（2026-12-15 起，retailFng 為 true 時）= CNN 恐懼與貪婪指數，取計算日期之前最後一個美股交易日的收盤值，0–100 直接當溫度；
      抓不到（或最近一筆超過 FNG_MAX_AGE 天）且沒有手動值時用固定值 retail（33）。 */
 const MODEL={posDays:13,posA:55.7,posB:29.4,volK:107.6,volC:-31.0,volDays:20,socialPosK:0.751,socialPosC:-0.6,foreignPosK:-0.385,foreignPosC:64.3,socialA:null,socialB:null,socialFixed:46,retail:33,foreign:38,retailA:null,retailB:null,foreignA:null,foreignB:null,retailFng:true};
 // 散戶＝CNN 恐懼與貪婪指數的驗證：2026/12/2～12/15 共 10 筆讀數，散戶項目平均誤差約 2 分（擁有者回測）。
 const FNG_CHECK={from:'2026-12-02',to:'2026-12-15',n:10,mae:2},FNG_MAX_AGE=7;
 // 回測準確度（擁有者私下回測後更新）：持股% 的平均絕對誤差。inSample＝公式就是用這幾筆擬合的，實際誤差可能較大。
 // 2026-12-11: 新公式（社交／外資用位階近似、散戶 33）回測 12/4、12/8、12/9、12/10 四筆收盤後讀數（樣本內）。
 const ACCURACY={version:'2026-12-11',n:4,holdingMae:1.0,holdingMax:1.9,bias:0.0,inSample:true};
 function defaultParams(){return {...MODEL};}
 function defaults(){return {version:1,params:defaultParams(),log:[]};}
 // [min, max, integer?, nullable?]
 const PARAM_RULES={socialPosK:[-1000,1000,false,true],socialPosC:[-1000,1000,false,true],foreignPosK:[-1000,1000,false,true],foreignPosC:[-1000,1000,false,true],posDays:[2,250,true],posA:[-1000,1000],posB:[-1000,1000],volDays:[2,250,true],volK:[-1000,1000],volC:[-1000,1000],socialA:[-1000,1000,false,true],socialB:[-1000,1000,false,true],socialFixed:[0,100],retail:[0,100],foreign:[0,100],retailA:[-1000,1000,false,true],retailB:[-1000,1000,false,true],foreignA:[-1000,1000,false,true],foreignB:[-1000,1000,false,true]};
 const PARAM_NAMES={socialPosK:'社交（位階係數）',socialPosC:'社交（常數）',foreignPosK:'外資（位階係數）',foreignPosC:'外資（常數）',posDays:'位階天數',posA:'位階常數 a',posB:'位階係數 b',volDays:'量能均量天數',volK:'量能係數',volC:'量能常數',socialA:'社交 a',socialB:'社交 b',socialFixed:'社交固定值',retail:'散戶固定值',foreign:'外資固定值',retailA:'散戶 a',retailB:'散戶 b',foreignA:'外資 a',foreignB:'外資 b'};
 function validateParams(p){
  if(!p||typeof p!=='object'||Array.isArray(p))throw Error('台股溫度參數格式不正確');
  for(const [k,[lo,hi,int,nullable]] of Object.entries(PARAM_RULES)){
   const v=p[k];
   // Missing keys come from data saved by an older version (another device, the cloud copy, a backup);
   // normalize() fills them with defaults, so they must not fail validation or sync stops.
   if(v===undefined||(v===null&&nullable))continue;
   if(!num(v)||v<lo||v>hi||(int&&!Number.isInteger(v)))throw Error(`${PARAM_NAMES[k]}需為 ${lo}–${hi} 的${int?'整數':'數字'}`);
  }
  for(const [k,n] of [['social','社交'],['retail','散戶'],['foreign','外資']])if((p[k+'A']==null)!==(p[k+'B']==null))throw Error(n+' a、b 需同時填寫或同時留空');
 }
 const VALUE_KEYS=[...KEYS,'holding'];
 function validateRecord(r){
  if(!r||typeof r!=='object'||Array.isArray(r))throw Error('校準紀錄格式不正確');
  if(typeof r.at!=='string'||!r.at||r.at.length>30)throw Error('校準紀錄的時間格式不正確');
  if(r.date!==undefined&&r.date!==null&&!DATE_RE.test(r.date))throw Error('校準紀錄的資料日期格式不正確');
  if(!r.app||VALUE_KEYS.some(k=>!num(r.app[k])||r.app[k]<0||r.app[k]>100))throw Error('校準紀錄的 app 讀數需為 0–100');
  if(!r.tool||VALUE_KEYS.some(k=>r.tool[k]!==null&&!num(r.tool[k])))throw Error('校準紀錄的工具數值格式不正確');
  if(r.inputs!==undefined&&(!r.inputs||typeof r.inputs!=='object'||Array.isArray(r.inputs)||Object.values(r.inputs).some(v=>v!==null&&!num(v))))throw Error('校準紀錄的計算資料格式不正確');
  if(r.note!==undefined&&(typeof r.note!=='string'||r.note.length>60))throw Error('校準紀錄備註最多 60 字');
 }
 function validate(v){
  if(v==null)return;
  if(typeof v!=='object'||Array.isArray(v)||v.version!==1)throw Error('台股溫度設定格式不正確');
  validateParams(v.params);
  if(!Array.isArray(v.log)||v.log.length>LOG_MAX)throw Error(`校準紀錄最多 ${LOG_MAX} 筆`);
  v.log.forEach(validateRecord);
 }
 function normalize(v){
  if(v==null||typeof v!=='object'||Array.isArray(v))return defaults();
  const saved=v.params&&typeof v.params==='object'?{...v.params}:{};
  // Saved before the 2026-12-10 formulas (no posA): untouched old defaults move to the new ones; tuned values stay.
  if(v.params&&typeof v.params==='object'&&!('posA' in saved)){
   if(saved.posDays===14)saved.posDays=13;
   if(saved.volK===76&&saved.volC===-3.5){saved.volK=107.6;saved.volC=-31.0;}
  }
  const out={version:1,params:{...defaultParams(),...saved},log:Array.isArray(v.log)?JSON.parse(JSON.stringify(v.log)):[]};
  validate(out);return out;
 }
 /* ---------- series ---------- */
 // rows: [[YYYY-MM-DD, value, ...]] → sorted unique [[date, value]] with value > 0.
 function cleanRows(rows,col=1,zero=false){
  const map=new Map();
  if(Array.isArray(rows))for(const r of rows)if(Array.isArray(r)&&typeof r[0]==='string'&&DATE_RE.test(r[0])&&num(r[col])&&(r[col]>0||(zero&&r[col]===0)))map.set(r[0],r[col]);
  return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
 }
 // Later lists win on the same date (pasted data over the service cache).
 function mergeRows(...lists){
  const map=new Map();
  for(const l of lists)for(const [d,v] of cleanRows(l))map.set(d,v);
  return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
 }
 const rocDate=s=>{const m=/^(\d{2,3})\/(\d{1,2})\/(\d{1,2})$/.exec(String(s).trim());return m?`${+m[1]+1911}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:null;};
 const toNum=s=>{const v=Number(String(s).replace(/,/g,'').trim());return Number.isFinite(v)?v:null;};
 // Pulls every top-level JSON value out of text, so two pasted months (back to back) both parse.
 function jsonValues(text){
  const out=[];let depth=0,start=-1,inStr=false,esc=false;
  for(let i=0;i<text.length;i++){
   const c=text[i];
   if(inStr){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')inStr=false;continue;}
   if(c==='"'){inStr=true;continue;}
   if(c==='{'||c==='['){if(!depth)start=i;depth++;}
   else if((c==='}'||c===']')&&depth){depth--;if(!depth){try{out.push(JSON.parse(text.slice(start,i+1)));}catch{}}}
  }
  return out;
 }
 // FMTQIK (市場成交資訊) → {rows:[[date, 成交金額, 加權指數]], months}
 function parseFmtqik(input){
  const values=typeof input==='string'?jsonValues(input):[input];
  const reports=values.flatMap(v=>Array.isArray(v)?v:[v]).filter(o=>o&&typeof o==='object'&&Array.isArray(o.data));
  const map=new Map(),months=new Set();
  for(const o of reports){
   const f=Array.isArray(o.fields)?o.fields:[],ai=f.indexOf('成交金額')>=0?f.indexOf('成交金額'):2,ii=f.indexOf('發行量加權股價指數')>=0?f.indexOf('發行量加權股價指數'):4;
   for(const r of o.data){
    if(!Array.isArray(r))continue;
    const d=rocDate(r[0]),a=toNum(r[ai]),x=toNum(r[ii]);
    if(d&&a>0&&x>0){map.set(d,[d,a,x]);months.add(d.slice(0,7));}
   }
  }
  if(!map.size)throw Error('找不到證交所「市場成交資訊」資料，請貼上 FMTQIK 的完整回應');
  return {rows:[...map.values()].sort((a,b)=>a[0].localeCompare(b[0])),months:[...months].sort()};
 }
 /* ---------- temperatures ---------- */
 function band(holding){
  if(!num(holding))return null;
  const avg=(100-holding)*2,i=BANDS.findIndex(b=>avg<=b.max+1e-9);
  return {index:i<0?BANDS.length-1:i,...BANDS[i<0?BANDS.length-1:i]};
 }
 function holdingOf(temps){
  const v=KEYS.map(k=>temps&&temps[k]);
  if(!v.every(num))return null;
  return 100-v.reduce((a,b)=>a+b,0)/KEYS.length/2;
 }
 const lastBefore=(rows,date,n)=>rows.filter(r=>r[0]<date).slice(-n).map(r=>r[1]);
 const onDate=(rows,date)=>{const r=rows.find(x=>x[0]===date);return r?r[1]:null;};
 /* opts: {index, amount, vix, fng: [[date,value]], date, params, overrides:{inputs:{close,hi,lo,amount,avg,vix}, temps:{key:value}}}
    date defaults to the latest day with both index and amount (else the latest index or amount date). Inputs default to the series; any input or temperature can be
    overridden by hand. Returns temps {key:{value,source,note}} with source data|manual|fixed|vix. */
 function compute(opts){
  const o=opts||{},p={...defaultParams(),...(o.params||{})},ov=o.overrides||{},oi=ov.inputs||{},ot=ov.temps||{};
  const index=cleanRows(o.index),amount=cleanRows(o.amount),vixRows=cleanRows(o.vix),fngRows=cleanRows(o.fng,1,true).filter(r=>r[1]<=100);
  // 2026-12-11: default to the latest day that has both the index close and the turnover (a finished trading day).
  // Before the exchange posts today's turnover, the index series can already hold today's intraday bar; using that day
  // left 量能 missing and 位階 on an intraday price. Without any common day, fall back to the latest date of either.
  const amountDays=new Set(amount.map(r=>r[0])),common=index.filter(r=>amountDays.has(r[0])).at(-1)?.[0];
  const latest=common||[index.at(-1)?.[0],amount.at(-1)?.[0]].filter(Boolean).sort().at(-1)||null;
  const date=o.date&&DATE_RE.test(o.date)?o.date:latest;
  const inputs={},src={},temps={},missing=[];
  const pick=(key,auto)=>{if(num(oi[key])){src[key]='manual';return oi[key];}src[key]=auto==null?null:'data';return auto;};
  // 位階: z of today's close against the last posDays closes (today included, population standard deviation).
  if(date){
   const prev=lastBefore(index,date,p.posDays-1);
   inputs.close=pick('close',onDate(index,date));
   const win=prev.length>=p.posDays-1&&num(inputs.close)?[...prev,inputs.close]:null;
   const mean=win?win.reduce((a,b)=>a+b,0)/win.length:null;
   inputs.mean=pick('mean',mean);
   inputs.sd=pick('sd',win?Math.sqrt(win.reduce((a,b)=>a+(b-mean)**2,0)/win.length):null);
   inputs.posCount=prev.length+(num(inputs.close)?1:0);
   // 量能: today's amount against the average of the volDays trading days before it (today not included).
   const prevA=lastBefore(amount,date,p.volDays);
   inputs.amount=pick('amount',onDate(amount,date));
   inputs.avg=pick('avg',prevA.length>=p.volDays?prevA.reduce((a,b)=>a+b,0)/p.volDays:null);
   // US day D closes at 05:00 Taiwan time on D+1, so a Taiwan date D uses the last US close before D.
   const v=vixRows.filter(r=>r[0]<date).at(-1);
   inputs.vix=pick('vix',v?v[1]:null);inputs.vixDate=src.vix==='data'?v[0]:null;
   // CNN 恐懼與貪婪: same rule — the last US close before D, if it is no older than FNG_MAX_AGE days.
   const g=fngRows.filter(r=>r[0]<date).at(-1),fresh=g&&(Date.parse(date)-Date.parse(g[0]))/864e5<=FNG_MAX_AGE;
   inputs.fng=pick('fng',fresh?g[1]:null);inputs.fngDate=src.fng==='data'?g[0]:null;
  }
  const set=(k,value,source,note)=>{temps[k]=num(value)?{value:clamp(value),source,...(note?{note}:{})}:null;};
  if(num(inputs.close)&&num(inputs.mean)&&num(inputs.sd)&&inputs.sd>=0){
   inputs.z=inputs.sd>0?(inputs.close-inputs.mean)/inputs.sd:0;
   set('position',p.posA+p.posB*inputs.z,'data');
  }else set('position',null);
  if(num(inputs.amount)&&num(inputs.avg)&&inputs.avg>0){inputs.ratio=inputs.amount/inputs.avg;set('volume',p.volK*inputs.ratio+p.volC,'data');}
  else set('volume',null);
  // 2026-12-11: 社交／外資 approximated from 位階 (a manual 位階 counts). Source 'approx'.
  const posV=num(ot.position)?clamp(ot.position):temps.position?temps.position.value:null;
  const fromPos=(k,kk,cc,fixed)=>{if(num(posV))set(k,p[kk]*posV+p[cc],'approx');else set(k,fixed,'fixed','缺位階，用固定值');};
  const socialPos=num(p.socialPosK)&&num(p.socialPosC),foreignPos=num(p.foreignPosK)&&num(p.foreignPosC);
  if(socialPos)fromPos('social','socialPosK','socialPosC',p.socialFixed);
  else if(num(p.socialA)&&num(p.socialB)){
   if(num(inputs.vix))set('social',p.socialA-p.socialB*inputs.vix,'vix');
   else set('social',p.socialFixed,'fixed','缺 VIX，用固定值');
  }else set('social',p.socialFixed,'fixed');
  // 散戶 ← 融資 20 日變化百分位, 外資 ← 外資現貨＋期貨百分位 (opts.raw, from the risk temperature).
  const raw=o.raw||{};inputs.retailRaw=num(raw.retail)?raw.retail:null;inputs.foreignRaw=num(raw.foreign)?raw.foreign:null;
  if(foreignPos)fromPos('foreign','foreignPosK','foreignPosC',p.foreign);
  // 2026-12-15: 散戶 = CNN 恐懼與貪婪指數 (0–100 as is); without it the fixed value.
  const fng=p.retailFng===true;
  if(fng){
   if(num(inputs.fng))set('retail',inputs.fng,src.fng==='manual'?'manual':'data');
   else set('retail',p.retail,'fixed','缺 CNN 恐懼與貪婪指數，用固定值');
  }
  for(const k of [...(fng?[]:['retail']),...(foreignPos?[]:['foreign'])]){
   const a=p[k+'A'],b=p[k+'B'],x=inputs[k+'Raw'];
   if(num(a)&&num(b)&&num(x))set(k,a+b*x,'data');
   else set(k,p[k],'fixed',num(a)&&num(b)?'缺資料，用固定值':'');
  }
  for(const k of KEYS)if(num(ot[k]))temps[k]={value:clamp(ot[k]),source:'manual'};
  for(const k of KEYS)if(!temps[k])missing.push(k);
  const values=Object.fromEntries(KEYS.map(k=>[k,temps[k]?temps[k].value:null]));
  const holding=holdingOf(values);
  return {date,latest,inputs,sources:src,temps,values,holding,band:band(holding),missing,params:p};
 }
 /* ---------- calibration ---------- */
 const r2=v=>num(v)?Math.round(v*100)/100:null;
 function makeRecord({at,date,app,result,note}){
  const tool=Object.fromEntries(KEYS.map(k=>[k,r2(result&&result.values[k])]));tool.holding=r2(result&&result.holding);
  const i=result&&result.inputs||{},inputs={};
  for(const k of ['close','mean','sd','amount','avg','vix','fng','retailRaw','foreignRaw'])inputs[k]=num(i[k])?i[k]:null;
  const out={at:String(at),...(date?{date}:{}),app:Object.fromEntries(VALUE_KEYS.map(k=>[k,Number(app[k])])),tool,inputs};
  if(note)out.note=String(note).slice(0,60);
  validateRecord(out);return out;
 }
 // One pasted line → {at, app}: "12/10 14:05 29.0/53.4/28.1/21.1/35.7 → 83.3" (散戶/外資/位階/社交/量能 → 持股).
 // The year may be given (2026-12-10); without it a month later than now means last year.
 function parseQuick(text,now=new Date()){
  const m=String(text||'').trim().match(/^(?:(\d{4})[-/.])?(\d{1,2})[-/.](\d{1,2})[ T　]+(\d{1,2})[:：](\d{2})\s*(.*)$/);
  if(!m)return null;
  const nums=(m[6].match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  const mo=+m[2],d=+m[3],h=+m[4],mi=+m[5];
  if(nums.length!==VALUE_KEYS.length||nums.some(v=>v>100)||mo<1||mo>12||d<1||d>31||h>23||mi>59)return null;
  const y=m[1]?+m[1]:now.getFullYear()-(mo>now.getMonth()+1?1:0),z=n=>String(n).padStart(2,'0');
  return {at:`${y}-${z(mo)}-${z(d)}T${z(h)}:${z(mi)}`,app:Object.fromEntries(VALUE_KEYS.map((k,i)=>[k,nums[i]]))};
 }
 // tool − app, per item and for 持股%.
 function errors(r){return Object.fromEntries(VALUE_KEYS.map(k=>[k,num(r.tool&&r.tool[k])&&num(r.app&&r.app[k])?r.tool[k]-r.app[k]:null]));}
 function stats(log){
  const list=Array.isArray(log)?log:[],errs=list.map(errors),h=errs.map(e=>e.holding).filter(num);
  const per={};
  for(const k of KEYS){const v=errs.map(e=>e[k]).filter(num);per[k]=v.length?{n:v.length,mean:v.reduce((a,b)=>a+b,0)/v.length,mae:v.reduce((a,b)=>a+Math.abs(b),0)/v.length}:null;}
  const worst=KEYS.filter(k=>per[k]).sort((a,b)=>per[b].mae-per[a].mae)[0]||null;
  const max=h.length?h.reduce((a,b)=>Math.abs(b)>Math.abs(a)?b:a,0):null;
  return {n:list.length,holdingMae:h.length?h.reduce((a,b)=>a+Math.abs(b),0)/h.length:null,holdingMax:max,over:h.filter(v=>Math.abs(v)>TOLERANCE).length,per,worst};
 }
 // Least squares per item, in the parameter's own sign: 社交 = a − b × VIX; 散戶／外資 = a + b × 原始百分位.
 // Needs MIN_FIT records that carry the item's input.
 const FIT_INPUT={social:'vix',retail:'retailRaw',foreign:'foreignRaw'};
 function fit(log,key){
  const xk=FIT_INPUT[key];if(!xk)return null;
  const pts=(Array.isArray(log)?log:[]).filter(r=>num(r.inputs&&r.inputs[xk])&&num(r.app&&r.app[key])).map(r=>[r.inputs[xk],r.app[key]]);
  if(pts.length<MIN_FIT)return null;
  const n=pts.length,mx=pts.reduce((a,p)=>a+p[0],0)/n,my=pts.reduce((a,p)=>a+p[1],0)/n;
  const sxx=pts.reduce((a,p)=>a+(p[0]-mx)**2,0),sxy=pts.reduce((a,p)=>a+(p[0]-mx)*(p[1]-my),0),syy=pts.reduce((a,p)=>a+(p[1]-my)**2,0);
  if(sxx<=0)return null;
  const slope=sxy/sxx,a=my-slope*mx,b=key==='social'?-slope:slope;
  const predict=x=>clamp(key==='social'?a-b*x:a+b*x);
  const mae=pts.reduce((s,p)=>s+Math.abs(predict(p[0])-p[1]),0)/n;
  return {key,a,b,n,r2:syy>0?sxy*sxy/(sxx*syy):1,mae};
 }
 const fitSocial=log=>fit(log,'social');
 const fitCount=(log,key)=>(Array.isArray(log)?log:[]).filter(r=>num(r.inputs&&r.inputs[FIT_INPUT[key]])&&num(r.app&&r.app[key])).length;
 // Smoothed temperature for rebalancing: mean of the daily five-item averages that exist.
 function smooth(temps){const v=(temps||[]).filter(num);return v.length?{value:v.reduce((a,b)=>a+b,0)/v.length,n:v.length}:null;}
 const tempOf=holding=>num(holding)?(100-holding)*2:null;
 root.AllocCore={ACCURACY,FNG_CHECK,FNG_MAX_AGE,KEYS,NAMES,BANDS,TOLERANCE,LOG_MAX,MIN_FIT,PARAM_NAMES,defaults,defaultParams,parseQuick,validate,validateParams,validateRecord,normalize,cleanRows,mergeRows,parseFmtqik,band,holdingOf,compute,makeRecord,errors,stats,fitSocial,fit,fitCount,FIT_INPUT,smooth,tempOf};
 if(typeof module!=='undefined')module.exports=root.AllocCore;
})(globalThis);
