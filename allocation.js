/* 台股溫度 (details in the market overview card + settings block), 2026-12-09.
   The formula lives in allocation-core.js (MODEL, ACCURACY); saved market.alloc params/log from older versions stay in the data unused.
   Pasted TWSE data, the chosen date and manual overrides stay in this browser only. */
const ALLOC_LOCAL_KEY='portfolio_alloc_local';
const ALLOC_SOURCE={data:'資料',manual:'手動',fixed:'固定',vix:'VIX',approx:'近似',prev:'沿用前一日',backup:'備援（收盤價）'};
// 2026-12-19: 位階＝KD 的 K 值 — hi／lo are the 9-day intraday high／low, prevK the previous day's K.
const ALLOC_INPUTS=[['close','加權指數收盤',1],['hi','最高價',1],['lo','最低價',1],['prevK','前一日 K',1],['amount','當日成交金額（億）',1e8],['avg','均量成交金額（億）',1e8],['vix','VIX',1],['fng','CNN 恐懼與貪婪指數',1],['fx','新台幣兌美元收盤',1],['fxMean','匯率平均',1],['fxSd','匯率標準差',1]];
let allocLocal=readAllocLocal(),allocHelpOpen=false,allocMessage='';
const allocOpen={data:false};
function readAllocLocal(){
 try{const o=JSON.parse(localStorage.getItem(ALLOC_LOCAL_KEY)||'null');
  if(o&&typeof o==='object')return {paste:o.paste&&Array.isArray(o.paste.rows)?{...o.paste,hl:Array.isArray(o.paste.hl)?o.paste.hl:[]}:null,date:typeof o.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.date)?o.date:null,ov:o.ov&&typeof o.ov==='object'&&!Array.isArray(o.ov)?o.ov:{}};
 }catch{}
 return {paste:null,date:null,ov:{}};
}
function writeAllocLocal(){
 // Overrides are kept for the 10 most recent dates only.
 const keys=Object.keys(allocLocal.ov).sort();for(const k of keys.slice(0,-10))delete allocLocal.ov[k];
 try{localStorage.setItem(ALLOC_LOCAL_KEY,JSON.stringify(allocLocal));}catch{}
}
const allocSettings=()=>marketSettings.alloc||AllocCore.defaults();
const allocNum=v=>typeof v==='number'&&Number.isFinite(v);
const allocF1=v=>allocNum(v)?v.toFixed(1):'—';
const allocSigned=v=>allocNum(v)?(v>0?'+':v<0?'−':'±')+Math.abs(v).toFixed(1):'—';
const allocMD=d=>d?d.slice(5).replace('-','/'):'—';
function allocSeries(){
 const s=marketSettings,h=marketCache?.history||{},paste=allocLocal.paste?.rows||[];
 return {
  index:AllocCore.mergeRows(s.indexCode&&h[s.indexCode]?h[s.indexCode].rows:[],paste.map(r=>[r[0],r[2]])),
  amount:AllocCore.mergeRows(marketCache?.market?.volume||[],paste.map(r=>[r[0],r[1]])),
  vix:AllocCore.cleanRows(s.us?.vixCode&&h[s.us.vixCode]?h[s.us.vixCode].rows:[]),
  fng:allocFngRows(),   // 2026-12-15: CNN 恐懼與貪婪 → 散戶 (2026-12-20: this page's own fetch first, then the market service)
  fx:AllocCore.cleanRows(marketCache?.market?.usdTwd||[]),   // 2026-12-17: 央行新臺幣/美元銀行間收盤匯率 (market service) → 外資
  hl:allocHL(s.indexCode&&h[s.indexCode]?h[s.indexCode].rows:[],allocLocal.paste?.hl||[])
 };
}
// 2026-12-19 位階 (KD): [[date, high, low, close]] — TWSE's official 發行量加權股價指數歷史資料 (market service, then pasted, which wins);
// days after the last official one (today, intraday) come from the 大盤 index rows' live high／low. No official day at all → none,
// and the K falls back to closes.
function allocHL(indexRows,pasted){
 const official=AllocCore.cleanHL(marketCache?.market?.taiex||[],pasted),last=official.at(-1)?.[0];
 const live=last?(indexRows||[]).filter(r=>Array.isArray(r)&&r[0]>last&&r.length>=5).map(r=>[r[0],r[3],r[4],r[1]]):[];
 return AllocCore.cleanHL(live,official);
}
/* 2026-12-20 散戶：CNN 恐懼與貪婪指數。Order: (a) this page fetches CNN itself (cross-origin reads work; the market service is
   often refused with HTTP 418); (b) the market service's series; (c) the daily values saved on this device from earlier fetches —
   compute() marks a day older than the one the date needs as 沿用 (prev, at most FNG_MAX_AGE days); (d) the fixed value.
   Each successful fetch is merged into portfolio_fng (AllocCore.mergeFearGreed: previous_close wins its day, saved days stay). */
const FNG_LOCAL_KEY='portfolio_fng',FNG_URL='https://production.dataviz.cnn.io/index/fearandgreed/graphdata/',FNG_DAYS=60,FNG_GAP=36e5,FNG_TIMEOUT=15000;
let fngLocal=readFngLocal(),fngBusy=null;
function readFngLocal(){
 try{const o=JSON.parse(localStorage.getItem(FNG_LOCAL_KEY)||'null');
  if(o&&typeof o==='object'&&!Array.isArray(o)){const s=k=>typeof o[k]==='string'?o[k]:null;return {rows:AllocCore.cleanRows(o.rows,1,true).filter(r=>r[1]<=100),at:s('at'),okAt:s('okAt'),error:s('error')||'',session:s('session')};}
 }catch{}
 return {rows:[],at:null,okAt:null,error:'',session:null};
}
function writeFngLocal(){try{localStorage.setItem(FNG_LOCAL_KEY,JSON.stringify(fngLocal));}catch{}}
// Fetches at most once per FNG_GAP unless forced (「更新」); concurrent calls share one request. Resolves to {ok, error} or null when skipped.
function fngFetch(force=false){
 if(fngBusy)return fngBusy;
 const last=Date.parse(fngLocal.at||'');
 if(!force&&Number.isFinite(last)&&Date.now()-last<FNG_GAP)return Promise.resolve(null);
 fngBusy=(async()=>{
  const start=new Date(Date.now()-FNG_DAYS*864e5).toISOString().slice(0,10);
  let parsed=null,error='';
  const ctl=typeof AbortController==='function'?new AbortController():null,timer=ctl?setTimeout(()=>ctl.abort(),FNG_TIMEOUT):null;
  try{
   let res;
   try{res=await fetch(FNG_URL+start,ctl?{signal:ctl.signal}:{});}catch(e){throw Error(e&&e.name==='AbortError'?'逾時':'無法連線');}
   if(!res.ok)throw Error('HTTP '+res.status);
   let j;try{j=await res.json();}catch{throw Error('回應無法解析');}
   parsed=AllocCore.parseFearGreed(j);
  }catch(e){error=String(e&&e.message||'無法連線').slice(0,80);}
  finally{if(timer)clearTimeout(timer);}
  const now=new Date().toISOString();
  fngLocal=parsed?{rows:AllocCore.mergeFearGreed(fngLocal.rows,parsed),at:now,okAt:now,error:'',session:parsed.session}:{...fngLocal,at:now,error};
  writeFngLocal();
  return {ok:!!parsed,error};
 })().finally(()=>{fngBusy=null;});
 return fngBusy;
}
// The series 散戶 uses: the market service's, with this device's saved values winning their days. The service's own latest
// session is left out (its array point there still moves; the service does not apply previous_close).
function allocFngRows(){
 const m=marketCache?.market||{},cut=AllocCore.usSession(m.updatedAt||marketCache?.updatedAt||'');
 const map=new Map(AllocCore.cleanRows(m.fearGreed||[],1,true).filter(r=>r[1]<=100&&(!cut||r[0]<cut)));
 for(const [d,v] of fngLocal.rows)map.set(d,v);
 return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
}
// Why 散戶 fell back: this page's fetch error, a close CNN has not published yet, and the market service's own report.
function allocFngWhy(want){
 const out=[];
 if(fngLocal.error)out.push(`網頁直接抓取失敗：${fngLocal.error}`);
 else if(want&&fngLocal.session&&want>=fngLocal.session)out.push(`CNN 還沒公布 ${allocMD(want)} 的收盤值，美股下一個交易日才會有`);
 const e=(marketCache?.market?.errors||[]).find(x=>x&&x.source==='cnn'&&x.error);if(e)out.push(`市場服務回報：${e.error}`);
 return out.length?`（${out.join('；')}）`:'';
}
// 外資／散戶 raw inputs: the risk temperature's foreign-flow and margin percentiles as of that date.
function allocRawAt(date){
 const m=marketCache?.market;if(!m||!date)return {};
 const cut=rows=>Array.isArray(rows)?rows.filter(r=>Array.isArray(r)&&r[0]<=date):[];
 const parts=MarketCore.subscores({foreignNet:cut(m.foreignNet),foreignFutOI:cut(m.foreignFutOI),margin:cut(m.margin),volume:[]},null,marketSettings);
 return {foreign:parts.foreign?.value??null,retail:parts.margin?.value??null};
}
function allocComputeAt(date,series=allocSeries()){
 const ov=date&&allocLocal.ov[date];
 return AllocCore.compute({...series,params:AllocCore.defaultParams(),date,raw:allocRawAt(date),...(ov?{overrides:ov}:{})});
}
function allocResult(){
 const series=allocSeries(),base=AllocCore.compute({...series,params:AllocCore.defaultParams(),date:allocLocal.date});
 return base.date?allocComputeAt(base.date,series):base;
}
// Rebalancing looks at the 台股溫度 of the computed date (single day since 2026-12-11; the name allocSmoothed is kept for callers).
function allocSmoothed(){
 const r=allocResult();if(!r.date)return null;
 const want=1,series=allocSeries();   // 2026-12-11: today's temperature only (rebalance.smoothDays is kept in the data, not used)
 const dates=[...new Set([...series.index,...series.amount].map(x=>x[0]))].filter(d=>d<=r.date).sort().slice(-want);
 if(!dates.includes(r.date))dates.push(r.date);
 const days=dates.slice(-want).map(d=>({date:d,temp:AllocCore.tempOf(d===r.date?r.holding:allocComputeAt(d,series).holding)}));
 const sm=AllocCore.smooth(days.map(x=>x.temp));
 return sm?{...sm,want,days,date:r.date}:null;
}
// 2026-12-10 第 4 批：how much to trust today's 台股溫度 — data date, fixed items, back-tested error (AllocCore.ACCURACY).
function allocTrust(){
 const r=allocResult(),acc=AllocCore.ACCURACY||{};
 // 2026-12-17: only fallbacks count (data could not be fetched: fixed value or the previous day's z); 近似 is the formula itself.
 const fallback=AllocCore.KEYS.filter(k=>r.temps[k]&&AllocCore.FALLBACK_SOURCES.includes(r.temps[k].source)),fixed=fallback.length;
 const today=typeof localISODate==='function'?localISODate():new Date().toISOString().slice(0,10);
 const age=r.date?Math.round((Date.parse(today)-Date.parse(r.date))/864e5):null;
 const mae=allocNum(acc.holdingMae)?acc.holdingMae:null;
 return {date:r.date,age,fixed,fallback,missing:r.missing.length,n:acc.n||0,mae,inSample:!!acc.inSample,version:acc.version||'',level:MarketCore.trustLevel({missing:r.missing.length,age,fixed,mae})};
}
// One line about the formula and its back-tested accuracy (settings and the 台股溫度 details).
function allocModelNote(){
 const a=AllocCore.ACCURACY||{};
 return allocNum(a.holdingMae)?`公式版本 ${allocMD(a.version)}・回測 ${a.n} 筆，換算持股平均差 ${a.holdingMae.toFixed(1)}${allocNum(a.holdingMax)?`、最大 ${a.holdingMax.toFixed(1)}`:''} 個百分點${a.inSample?'（樣本內，實際可能較大）':''}`:`公式版本 ${allocMD(a.version)}・還沒有回測資料`;
}
// 台股溫度 for the last n trading days (oldest → newest, last = today's value); feeds the 長期投入 hysteresis. Daily values since 2026-12-11.
function allocSmoothedHistory(n=20){
 const r=allocResult();if(!r.date)return [];
 const want=1,series=allocSeries();
 const before=[...new Set([...series.index,...series.amount].map(x=>x[0]))].filter(d=>d<r.date).sort().slice(-(n+want-2));
 const temps=[...before,r.date].map(d=>AllocCore.tempOf(d===r.date?r.holding:allocComputeAt(d,series).holding));
 const out=[];for(let i=0;i<temps.length;i++){if(i<want-1&&temps.length>=want)continue;const sm=AllocCore.smooth(temps.slice(Math.max(0,i-want+1),i+1));if(sm)out.push(sm.value);}
 return out;
}
/* ---------- gauges ---------- */
// 2026-12-11: a thin 0–100 scale with the five levels; the marker is today's 台股溫度 (the ring moved to 持股建議).
function allocScaleHtml(t,label='台股溫度'){
 const names=typeof RISK_LEVELS!=='undefined'?RISK_LEVELS:['低溫','偏冷','中性','偏熱','過熱'];
 const i=allocNum(t)?Math.min(4,Math.max(0,Math.floor((t>=100?99.9:t)/20))):-1;
 return `<div class="alloc-scale" role="img" aria-label="${i<0?label+'資料不足':`${label} ${t.toFixed(1)}，${names[i]}`}"><div class="alloc-scale-track">${names.map((n,k)=>`<span class="lv-${k}${k===i?' is-on':''}"></span>`).join('')}${i<0?'':`<b style="left:${Math.max(0,Math.min(100,t))}%"></b>`}</div><div class="alloc-scale-labels">${names.map((n,k)=>`<span class="${k===i?'is-on lv-'+k:''}">${n}</span>`).join('')}</div></div>`;
}
// 2026-12-17 方案 A：來源直接寫在名稱下（資料不標；近似／固定／手動加小標籤），弧線輔助：近似＝虛線、固定＝灰色。
// 取代 12-11 的中心圓點（實心／半實心／空心太難分）與圖例。
const ALLOC_HUB={data:'data',vix:'data',approx:'approx',fixed:'fixed',prev:'fixed',backup:'fixed',manual:'manual'};
const ALLOC_TAG={approx:'近似',fixed:'固定',manual:'手動',prev:'沿用',backup:'備援'};   // 2026-12-17: prev＝沿用前一日；2026-12-19: backup＝位階改用收盤價（都是備援，灰色）
function allocGaugeSvg(v,src){
 const k=ALLOC_HUB[src]||'data';
 const pt=(val,r)=>{const a=Math.PI*(1-val/100);return [(60+r*Math.cos(a)).toFixed(1),(58-r*Math.sin(a)).toFixed(1)];};
 const ok=allocNum(v),[x,y]=pt(ok?v:0,46),[nx,ny]=pt(ok?v:0,34);
 const ticks=[0,25,50,75,100].map(t=>{const [a,b]=pt(t,46),[c,d]=pt(t,39);return `<line class="alloc-g-tick" x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`;}).join('');
 return `<svg class="alloc-gauge-svg" viewBox="0 0 120 66" aria-hidden="true"><path class="alloc-g-track" d="M14 58 A46 46 0 0 1 106 58"/>${ok&&v>0?`<path class="alloc-g-value is-${k}" d="M14 58 A46 46 0 0 1 ${x} ${y}"/>`:''}${ticks}${ok?`<line class="alloc-g-needle" x1="60" y1="58" x2="${nx}" y2="${ny}"/><circle class="alloc-g-hub" cx="60" cy="58" r="4.5"/>`:''}</svg>`;
}
function allocGaugesHtml(r){
 const g=`<div class="alloc-gauges">${AllocCore.KEYS.map(k=>{const t=r.temps[k],hub=t?ALLOC_HUB[t.source]||'data':'none',tag=ALLOC_TAG[t?.source]||ALLOC_TAG[hub];
  const src=t?ALLOC_SOURCE[t.source]:'缺資料',tip=[`${AllocCore.NAMES[k]} ${t?t.value.toFixed(1):'無資料'}`,src,t?.note||''].filter(Boolean).join('・');
  return `<div class="alloc-gauge src-${hub}${t?'':' is-missing'}" data-key="${k}" data-src="${t?t.source:'none'}" role="img" aria-label="${safeText(tip)}" title="${safeText(tip)}">${allocGaugeSvg(t&&t.value,t&&t.source)}<b>${t?Math.round(t.value):'—'}</b><span>${AllocCore.NAMES[k]}</span>${tag?`<small class="alloc-tag is-${hub}">${tag}</small>`:''}</div>`;}).join('')}</div>`;
 return g;
}
/* ---------- card ---------- */
function allocHelpHtml(p,more=''){
 // 2026-12-10 第 1 批：plain words first (shared with the glossary), the formulas under 「進階：怎麼算」.
 const g=typeof GLOSSARY!=='undefined'?GLOSSARY:{};
 const line=k=>g[k]?`<li><b>${g[k].term.replace(/（.*）/,'')}</b>：${g[k].short}</li>`:'';
 // 2026-12-11 介面精簡: 這怎麼算 and 進階：計算資料 are one 明細 row.
 return `<details class="ov-how" ${allocHelpOpen?'open':''} ontoggle="allocHelpOpen=this.open"><summary class="card-foot"><span class="rebal-more">明細${typeof mIcon==='function'?mIcon('chevronRight','more-ico'):''}</span></summary><h4>這怎麼算</h4><div class="muted alloc-help" id="allocHelp"><p>五項指標各自換算成 0（冷）到 100（熱），平均起來就是台股溫度。越熱，溫度換算的持股比例越低（50–100%）。</p><ul class="alloc-plain">${['retail','foreign','posIndex','social','volume','source'].map(line).join('')}</ul><details class="alloc-advanced"><summary>進階：怎麼算</summary><p>持股% ＝ 100 − 五項溫度平均 ÷ 2（五項等權重，溫度 0–100，持股 50–100%）。</p><p>位階：加權指數 KD 指標的 K 值（${p.kdDays} 日）。K ＝ 前一日 K × 2/3 ＋ 今日 RSV × 1/3；RSV ＝（今日收盤 − ${p.kdDays} 日最低價）÷（${p.kdDays} 日最高價 − ${p.kdDays} 日最低價）× 100，最高／最低用盤中價，${p.kdDays} 日含今日，最高＝最低時 RSV ＝ 50；從 K ＝ 50 開始、至少 ${AllocCore.KD_WARM} 個交易日前遞推。資料用證交所「發行量加權股價指數歷史資料」，盤中今天用即時的最高／最低／現價；抓不到最高／最低價時改用收盤價算（備援，誤差較大：${AllocCore.kdBackupError()}），兩種都沒有時沿用前一日的 K。量能：${p.volK} ×（當日成交金額 ÷ 前 ${p.volDays} 個交易日平均，不含當日）${p.volC<0?'−':'＋'} ${Math.abs(p.volC)}。位階、量能都限制在 0–100；成交金額用證交所「市場成交資訊」口徑（含 ETF 等）。社交：${allocNum(p.socialPosK)&&allocNum(p.socialPosC)?`${p.socialPosK} × 位階 ${p.socialPosC<0?'−':'＋'} ${Math.abs(p.socialPosC)}（暫時的近似公式）`:allocNum(p.socialA)?`${p.socialA} − ${p.socialB} × VIX`:`固定 ${p.socialFixed}`}。外資：${p.foreignFx===true?`${p.foreignFxA} ${p.foreignFxB<0?'−':'＋'} ${Math.abs(p.foreignFxB)} × z（暫定），z ＝（今日新台幣兌美元收盤 − ${p.fxWithToday===false?'前':'近'} ${p.fxDays} 日平均）÷ ${p.fxWithToday===false?'前':'近'} ${p.fxDays} 日標準差（母體${p.fxWithToday===false?'，不含今日':'，含今日'}）；匯率用央行「新臺幣/美元 銀行間收盤匯率」，當天抓不到時沿用前一日的 z，再沒有才用固定值 ${p.foreign}`:allocNum(p.foreignPosK)&&allocNum(p.foreignPosC)?`${p.foreignPosC} ${p.foreignPosK<0?'−':'＋'} ${Math.abs(p.foreignPosK)} × 位階（暫時的近似公式）`:allocNum(p.foreignA)?`${p.foreignA} ＋ ${p.foreignB} × 外資動向百分位`:`固定 ${p.foreign}`}。散戶：${p.retailFng===true?`CNN 恐懼與貪婪指數（前一個美股交易日的收盤值，0–100 直接當溫度）；網頁直接向 CNN 抓，失敗才用市場服務的資料，每天的值存在這台裝置；當天要用的收盤值抓不到時，沿用之前最近一個美股交易日的值（最多 ${AllocCore.FNG_MAX_AGE} 天前），再沒有才用固定值 ${p.retail}`:allocNum(p.retailA)?`${p.retailA} ＋ ${p.retailB} × 融資變化百分位`:`固定 ${p.retail}`}。${p.foreignFx===true?'社交的近似公式用 2026/12/2～12/11 的 12 筆讀數擬合；':'社交、外資的近似公式用 2026/12/2～12/11 的 12 筆讀數擬合；'}各項都限制在 0–100；位階算不出來時社交改用固定值。持股建議看的是當天的台股溫度。</p></details><p>這是用公開市場資料算出的近似估計，有誤差（回測平均差見上方「準確度」）；盤中讀數和收盤資料也會有落差。只供參考，不是投資建議。</p></div>${more}</details>`;
}
// 2026-12-19: why the service could not fetch a source — its own error from the last run (market.errors: cnn／cbc／twse), if any.
function allocWhy(source){const e=(marketCache?.market?.errors||[]).find(x=>x&&x.source===source&&x.error);return e?`（市場服務回報：${e.error}）`:'';}
// The 台股溫度 details shown inside the market overview card (2026-12-09 layout).
function allocDetailHtml(){
 const r=allocResult(),p=r.params,owner=!(typeof isMarketGuest==='function'&&isMarketGuest());
 const head='';   // 2026-12-11 介面精簡: the tile above shows the temperature, its level scale and the data date
 const notes=[];
 if(r.missing.length){const names=r.missing.map(k=>AllocCore.NAMES[k]).join('、');
  notes.push(typeof isMarketGuest==='function'&&isMarketGuest()?`${names}暫時沒有資料：分享者的市場服務還在補，通常 1–2 天內會好，不用另外做什麼`
   :`${names}暫時算不出來：大盤歷史還不夠（位階要 ${AllocCore.KD_WARM+1} 天、量能要 ${p.volDays+1} 天）。先按「讀取最新資料」；還是不夠時，可在下方「明細 → 進階：計算資料」貼上證交所資料`);}
 // 2026-12-19: 位階 fallbacks — closes only (backup) or the previous day's K (prev).
 if(r.temps.position?.source==='backup')notes.push((owner?`位階抓不到加權指數的最高／最低價，改用收盤價算 K（誤差較大，平均差約 ${AllocCore.KD_BACKUP_CHECK.mae}）：市場服務更新到最新程式後會自動補上，或在「明細 → 進階：計算資料」貼上證交所指數資料`:`位階暫時沒有加權指數的最高／最低價，改用收盤價算 K（誤差較大，平均差約 ${AllocCore.KD_BACKUP_CHECK.mae}）`)+allocWhy('twse'));
 if(r.temps.position?.source==='prev')notes.push(`位階今天沒有加權指數資料，${r.temps.position.note.replace(/^缺當天指數，/,'')}`);
 if(r.temps.foreign?.source==='prev')notes.push(`外資今天抓不到新臺幣/美元收盤匯率，${r.temps.foreign.note.replace(/^缺當天匯率，/,'')}`);
 if(r.temps.foreign?.source==='fixed'&&p.foreignFx===true)notes.push((owner?`外資抓不到央行新臺幣/美元收盤匯率，暫用固定值 ${p.foreign}：可在「明細 → 進階：計算資料」手動輸入`:`外資暫時沒有新臺幣/美元收盤匯率，暫用固定值 ${p.foreign}`)+allocWhy('cbc'));
 // 2026-12-20: 散戶 carried over from a saved day (prev) or fixed — with the dates and why (allocFngWhy).
 if(r.temps.retail?.source==='prev'&&p.retailFng===true)notes.push(`散戶沒有 ${allocMD(r.inputs.fngWant)} 的 CNN 恐懼與貪婪指數收盤值，沿用 ${allocMD(r.inputs.fngDate)} 的 ${allocF1(r.inputs.fng)}`+allocFngWhy(r.inputs.fngWant));
 if(r.temps.retail?.source==='fixed'&&p.retailFng===true)notes.push((owner?`散戶抓不到 CNN 恐懼與貪婪指數（要 ${allocMD(r.inputs.fngWant)} 或之前 ${AllocCore.FNG_MAX_AGE} 天內的收盤值），暫用固定值 ${p.retail}：可在「明細 → 進階：計算資料」手動輸入`:`散戶暫時沒有 CNN 恐懼與貪婪指數，暫用固定值 ${p.retail}`)+allocFngWhy(r.inputs.fngWant));
 if(r.date&&r.latest&&r.date!==r.latest)notes.push(`使用指定日期 ${allocMD(r.date)}`);
 if(r.date&&allocLocal.ov[r.date])notes.push('含手動值');
 return `<div class="alloc-detail" id="allocCard">${head}
  ${allocGaugesHtml(r)}
  ${notes.length?`<div class="ov-alert" role="note"><p class="temp-notes">${notes.map(safeText).join('・')}</p></div>`:''}
  ${allocMessage?`<p class="status-note alloc-message" role="status">${safeText(allocMessage)}</p>`:''}
  ${allocHelpHtml(p,owner?allocDataHtml(r):'')}
 </div>`;
}
function allocRerender(){const y=window.scrollY;renderMarketPage();window.scrollTo(0,y);}
/* ---------- data and overrides ---------- */
// 2026-12-19: kind 'hl' opens 發行量加權股價指數歷史資料 (位階 KD); otherwise 市場成交資訊 (量能).
const allocMonthUrl=(offset,kind)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()+offset);return `https://www.twse.com.tw/rwd/zh/${kind==='hl'?'TAIEX/MI_5MINS_HIST':'afterTrading/FMTQIK'}?date=${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}01&response=json`;};
function allocDataHtml(r){
 const ov=(r.date&&allocLocal.ov[r.date])||{inputs:{},temps:{}},i=r.inputs,p=r.params;
 const auto={close:i.close,hi:i.hi,lo:i.lo,prevK:i.prevK,amount:i.amount,avg:i.avg,vix:i.vix,fng:i.fng,fx:i.fx,fxMean:i.fxMean,fxSd:i.fxSd};
 const fxSpan=p.fxWithToday===false?`前 ${p.fxDays} 日`:`${p.fxDays} 日，含今日`;
 // Placeholders show the value from data, so an empty box means "use the data".
 const field=([k,label,unit])=>{const manual=ov.inputs?.[k],base=r.sources[k]==='manual'?null:auto[k];
  const ph=allocNum(base)?(unit>1?(base/unit).toFixed(1):(+base.toFixed(base<1?4:2)).toString()):'無資料';
  return `<label>${label}${k==='hi'||k==='lo'?`（${p.kdDays} 日盤中，含今日）`:k==='avg'?`（前 ${p.volDays} 日）`:k==='fxMean'||k==='fxSd'?`（${fxSpan}）`:''}<input id="allocIn_${k}" type="number" step="any" inputmode="decimal" placeholder="${ph}" value="${allocNum(manual)?(unit>1?manual/unit:manual):''}"></label>`;};
 const tempField=k=>`<label>${AllocCore.NAMES[k]}<input id="allocT_${k}" type="number" step="any" min="0" max="100" inputmode="decimal" placeholder="${allocF1(r.temps[k]?.value)}" value="${allocNum(ov.temps?.[k])?ov.temps[k]:''}"></label>`;
 const paste=allocLocal.paste;
 const vixNote=i.vixDate?`VIX 取 ${allocMD(i.vixDate)} 美股收盤`:r.sources.vix==='manual'?'VIX 為手動值':'沒有 VIX 資料（設定頁填 VIX 代號，或手動輸入）';
 const fxNote=allocNum(i.fxZ)?`匯率 z ${i.fxZ.toFixed(2)}${i.fxZDate?`（今天抓不到匯率，沿用 ${allocMD(i.fxZDate)} 的 z）`:''}${r.sources.fx==='manual'?'・匯率為手動值':''}`:allocNum(i.fx)&&!allocNum(i.fxMean)?`匯率歷史還不夠（要${fxSpan}，市場服務每天累積）：可手動輸入平均與標準差；否則外資沿用前一日的 z，再沒有才用固定值 ${p.foreign}`:`抓不到央行新臺幣/美元銀行間收盤匯率：可手動輸入當天收盤，以及${fxSpan}的平均與標準差；否則外資用固定值 ${p.foreign}`;
 const kdHow={hl:'最高／最低用盤中價',close:'抓不到最高／最低價，用收盤價（備援）'}[i.kdMode]||'';
 const kdNote=r.temps.position&&allocNum(i.rsv)?`位階 K：前一日 K ${allocF1(i.prevK)}・RSV ${allocF1(i.rsv)} → K ${allocF1(r.temps.position.value)}${kdHow?'（'+kdHow+'）':''}`
  :r.temps.position?.source==='prev'?`位階 K：今天沒有加權指數資料，沿用 ${allocMD(i.kdPrevDate)} 的 K ${allocF1(i.kdPrevK)}`
  :`位階 K：加權指數歷史還不夠（要 ${AllocCore.KD_WARM+1} 個交易日），目前 ${i.kdCount||0} 天：可貼上證交所近兩個月的指數資料，或手動輸入收盤、最高價、最低價與前一日 K`;
 const fngNote=i.fngDate?`恐懼與貪婪取 ${allocMD(i.fngDate)} 美股收盤${r.temps.retail?.source==='prev'?`（沒有 ${allocMD(i.fngWant)} 的收盤值，沿用）`:''}${fngLocal.okAt?`・網頁直接抓取最近成功 ${new Date(fngLocal.okAt).toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})}`:''}`:r.sources.fng==='manual'?'恐懼與貪婪為手動值':`抓不到 CNN 恐懼與貪婪指數：可手動輸入（CNN 網站上前一個美股交易日的收盤值），否則散戶用固定值 ${p.retail}`;
 return `<details class="alloc-details" id="allocData" ${allocOpen.data?'open':''} ontoggle="allocOpen.data=this.open"><summary class="disclosure-row"><span>進階：計算資料</span><small>${allocMD(r.date)}${r.date&&allocLocal.ov[r.date]?'・含手動值':''}</small></summary>
  <div class="alloc-date"><label>計算日期<input id="allocDate" type="date" value="${allocLocal.date||''}" onchange="allocSetDate(this.value)"></label><span class="muted">空白＝最新資料日（${allocMD(r.latest)}）</span></div>
  <form class="alloc-form" onsubmit="event.preventDefault();allocApplyOverrides()">
   <fieldset><legend>市場數值<span class="muted">空白＝用資料</span></legend><div class="alloc-grid">${ALLOC_INPUTS.map(field).join('')}</div><p class="muted alloc-line">${safeText(kdNote)}</p><p class="muted alloc-line">${safeText(vixNote)}${allocNum(i.ratio)?`・量比 ${i.ratio.toFixed(3)}`:''}</p><p class="muted alloc-line">${safeText(fngNote)}</p><p class="muted alloc-line">${safeText(fxNote)}</p></fieldset>
   <fieldset><legend>直接指定溫度<span class="muted">空白＝依公式</span></legend><div class="alloc-grid">${AllocCore.KEYS.map(tempField).join('')}</div></fieldset>
   <div class="setup-actions"><button class="btn primary" type="submit">套用手動值</button><button class="text-btn" type="button" onclick="allocClearOverrides()" ${r.date&&allocLocal.ov[r.date]?'':'disabled'}>清除手動值</button></div>
  </form>
  <div class="alloc-paste"><h3>貼上證交所資料<button class="icon-action" data-icon="info" title="開啟本月與上月的「市場成交資訊」（量能，約 20 個交易日）或「指數高低」（位階 KD，約 25 個交易日），全選複製後一起貼進來。只存在這台裝置。" aria-label="說明">${typeof actionIcon==='function'?actionIcon('info'):'ⓘ'}</button></h3>
   <div class="alloc-links"><span class="muted">市場成交資訊</span><a class="text-btn" href="${allocMonthUrl(0)}" target="_blank" rel="noopener noreferrer">開啟本月</a><a class="text-btn" href="${allocMonthUrl(-1)}" target="_blank" rel="noopener noreferrer">開啟上月</a></div>
   <div class="alloc-links"><span class="muted">指數高低</span><a class="text-btn" href="${allocMonthUrl(0,'hl')}" target="_blank" rel="noopener noreferrer">開啟本月</a><a class="text-btn" href="${allocMonthUrl(-1,'hl')}" target="_blank" rel="noopener noreferrer">開啟上月</a><a class="text-btn" href="${allocMonthUrl(-2,'hl')}" target="_blank" rel="noopener noreferrer">前月</a></div>
   <textarea id="allocPaste" rows="3" spellcheck="false" placeholder='{"stat":"OK","fields":["日期","成交股數","成交金額",…'></textarea>
   <div class="setup-actions"><button class="btn" type="button" onclick="allocReadPaste()">讀取</button>${paste?`<button class="text-btn" type="button" onclick="allocClearPaste()">清除貼上的資料</button>`:''}</div>
   <p class="muted alloc-line">${paste?`已貼上 ${paste.months.join('、')}：市場成交資訊 ${paste.rows.length} 天、指數高低 ${(paste.hl||[]).length} 天（優先於服務資料）`:'尚未貼上；目前使用市場服務的資料。'}</p></div>
 </details>`;
}
function allocSetDate(v){allocLocal.date=v||null;writeAllocLocal();allocOpen.data=true;allocRerender();}
function allocApplyOverrides(){
 const r=allocResult();if(!r.date){allocMessage='沒有資料日期：先在「計算日期」選一天。';allocOpen.data=true;allocRerender();return;}
 const val=id=>{const s=document.getElementById(id)?.value.trim();return s===''||s==null?null:Number(s);};
 const inputs={},temps={};
 try{
  for(const [k,label,unit] of ALLOC_INPUTS){const v=val('allocIn_'+k);if(v==null)continue;if(!Number.isFinite(v)||v<0)throw Error(label+'需為不小於 0 的數字');if((k==='fng'||k==='prevK')&&v>100)throw Error(label+'需為 0–100');if((k==='fx'||k==='fxMean')&&v>0&&(v<10||v>100))throw Error(label+'需為 10–100（每 1 美元換多少新台幣）');inputs[k]=v*unit;}
  for(const k of AllocCore.KEYS){const v=val('allocT_'+k);if(v==null)continue;if(!Number.isFinite(v)||v<0||v>100)throw Error(AllocCore.NAMES[k]+'需為 0–100');temps[k]=v;}
 }catch(e){allocMessage='✗ '+e.message;allocOpen.data=true;allocRerender();return;}
 if(Object.keys(inputs).length||Object.keys(temps).length)allocLocal.ov[r.date]={inputs,temps};else delete allocLocal.ov[r.date];
 writeAllocLocal();allocMessage=allocLocal.ov[r.date]?`已套用 ${allocMD(r.date)} 的手動值（只存在這台裝置）。`:'';allocOpen.data=true;allocRerender();
}
function allocClearOverrides(){const r=allocResult();if(r.date)delete allocLocal.ov[r.date];writeAllocLocal();allocMessage='已清除手動值。';allocOpen.data=true;allocRerender();}
function allocReadPaste(){
 const text=document.getElementById('allocPaste')?.value||'';
 try{
  // 2026-12-19: 市場成交資訊 (FMTQIK) and 發行量加權股價指數歷史資料 (位階 KD) can be pasted together; one of them is enough.
  const tryParse=fn=>{try{return fn(text);}catch{return null;}},p=tryParse(AllocCore.parseFmtqik),q=tryParse(AllocCore.parseTaiexHL);
  if(!p&&!q)throw Error('找不到證交所「市場成交資訊」或「發行量加權股價指數歷史資料」，請貼上完整回應');
  const map=new Map((allocLocal.paste?.rows||[]).map(r=>[r[0],r]));
  for(const r of p?p.rows:[])map.set(r[0],r);
  const rows=[...map.values()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-80),hl=AllocCore.cleanHL(allocLocal.paste?.hl||[],q?q.rows:[]).slice(-80);
  allocLocal.paste={rows,hl,months:[...new Set([...rows,...hl].map(r=>r[0].slice(0,7)))].sort(),savedAt:new Date().toISOString()};
  writeAllocLocal();allocMessage=`已讀取 ${[...new Set([...(p?p.months:[]),...(q?q.months:[])])].sort().join('、')}：${[p?`市場成交資訊 ${p.rows.length} 天`:'',q?`指數高低 ${q.rows.length} 天`:''].filter(Boolean).join('、')}。`;
 }catch(e){allocMessage='✗ '+e.message;}
 allocOpen.data=true;allocRerender();
}
function allocClearPaste(){allocLocal.paste=null;writeAllocLocal();allocMessage='已清除貼上的資料。';allocOpen.data=true;allocRerender();}
// 2026-12-10: calibration and parameter editing left the page; the owner tunes the formula in allocation-core.js
// (MODEL, ACCURACY). Saved market.alloc.params／log stay in the data (validated, not shown, not used).
// 2026-12-11 設定頁改版：灰色列，點開才看說明。
function allocSettingsHtml(){
 const a=AllocCore.ACCURACY||{},v=allocNum(a.holdingMae)?`回測 ${a.n} 筆・±${a.holdingMae.toFixed(1)}`:'還沒有回測';
 return setRowHtml({id:'allocBlock',ic:'thermo',label:'台股溫度怎麼算',value:v,attrs:advRowAttr('alloc'),body:`<p class="set-note">${icon('info')}<span>用公開市場資料算出的近似估計，有誤差。${safeText(allocModelNote())}。公式由擁有者更新，這裡不用設定。</span></p>`});
}
