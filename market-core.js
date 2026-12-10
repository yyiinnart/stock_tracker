/* Market observation: pure calculations shared by the page and node tests.
   Defaults contain generic thresholds only, never tickers or personal rules. */
(function(root){
 const BAND_NAMES=['低檔','偏低','中性','偏高','過熱'];
 const SKIP_CLASSES=['現金','貸款'];
 const CODE_RE=/^[A-Za-z0-9^=._-]{1,20}$/;
 const MIN_HISTORY=120;
 function defaults(){return {
  version:1,
  // 2026-12-10 第 3 批: new data starts with the Taiwan index and VIX (台股溫度 needs both); US index stays optional.
  indexCode:'^TWII',
  extraWatch:[],          // derived from watch; kept so older pages still see the extra codes
  watch:[],               // [{code,name,group,hidden,addedAt}] codes the user follows without holding them
  holdingView:{},         // {code:{group?,hidden?}} display overrides for holdings and the index
  groups:[],              // user-defined group order
  position:{lookback:250,bands:[20,40,60,80]},
  labels:{valueMaxPosition:30,valueMaxPremium:0.3,heatMinPosition:70,heatMinReturn20:15,heatMinVolRatio:1.5,premiumWarn:1},
  // cashIds: null = every cash row counts; an array lists the cash rows (by _id) that may be invested.
  // style (2026-12-09): 'long' = own step table on the smoothed 台股溫度, 'balance' = 100 − T÷2 ± tolerance.
  // Settings saved before then have no style; the page falls back to 'long' (family devices: 'balance').
  rebalance:{base:'total',cashFloor:0,cashFloorCurrency:'TWD',cashIds:null,style:'balance',smoothDays:5,tolerance:6,hotAction:'pause',pace:{cold:6,neutral:12}},
  temperature:defaultTemperature(),
  // US zone: an index-like code (e.g. a broad ETF) and a volatility index; both user-set, empty = off.
  us:{indexCode:'',vixCode:'^VIX'},
  // 台股溫度（2026-12-09）: parameters and calibration log; rules live in allocation-core.js.
  alloc:allocCore().defaults(),
  // 2026-12-10 第 2 批: 風控溫度 only shows when asked (owners' older settings keep it, see normalize()).
  showRisk:false
 };}
 function allocCore(){const a=root.AllocCore||(typeof require==='function'?require('./allocation-core.js'):null);if(!a)throw Error('缺少 allocation-core.js');return a;}
 const REBAL_STYLES=['long','balance'];
 const TEMP_KEYS=['index','foreign','margin','volume'];
 const TEMP_NAMES={index:'大盤位階',foreign:'外資動向',margin:'融資變化',volume:'成交量能'};
 function defaultTemperature(){return {
  weights:{index:30,foreign:25,margin:25,volume:20},
  window:250,minWindow:60,
  // 2026-12-10 第 2 批: new data gets a simple 3-step 長期投入 table (cold → add, hot → pause adding only).
  steps:[{max:30,equity:[90,100],mode:'add'},{max:70,equity:[85,95],mode:'normal'},{max:100,equity:[80,90],mode:'pause'}]
 };}
 // Settings saved before 2026-12-03 filled missing values from these; existing data keeps them.
 // Asymmetric by design (2026-12 backtest): cold readings sat near real lows, while hot
 // readings mostly kept rising. Cold = add; hot = pause adding, never a deep cut.
 const SAVED_STEPS=[{max:30,equity:[90,100],mode:'add'},{max:60,equity:[85,95],mode:'normal'},{max:80,equity:[80,95],mode:'normal'},{max:100,equity:[80,90],mode:'pause'}];
 const SAVED_CASH_FLOOR=500000;
 const STEP_MODES=['add','normal','pause'];
 // The first P2 build saved this default into backups; treat it as "not customised".
 // The 5-step default new data got from 2026-12-03 to 12-10; untouched copies move to the 3-step default.
 const OLD_DEFAULT_STEPS=JSON.stringify([{max:20,equity:[90,100],mode:'add'},{max:40,equity:[80,90],mode:'normal'},{max:60,equity:[70,80],mode:'normal'},{max:80,equity:[60,70],mode:'normal'},{max:100,equity:[50,60],mode:'pause'}]);
 const LEGACY_STEPS=JSON.stringify([{max:20,equity:[90,100]},{max:40,equity:[80,90]},{max:60,equity:[70,80]},{max:80,equity:[60,70]},{max:100,equity:[50,60]}]);
 const num=v=>typeof v==='number'&&Number.isFinite(v);
 function validate(value){
  if(value==null)return;
  if(typeof value!=='object'||Array.isArray(value)||value.version!==1)throw Error('市場設定格式不正確');
  if(typeof value.indexCode!=='string'||(value.indexCode&&!CODE_RE.test(value.indexCode)))throw Error('大盤代號格式不正確');
  if(!Array.isArray(value.extraWatch)||value.extraWatch.length>40||value.extraWatch.some(c=>typeof c!=='string'||!CODE_RE.test(c)))throw Error('自選觀察代號格式不正確');
  if(value.watch!==undefined||value.holdingView!==undefined||value.groups!==undefined)validateWatch(value);
  const p=value.position;
  if(!p||!Number.isInteger(p.lookback)||p.lookback<MIN_HISTORY||p.lookback>500)throw Error('位階回看天數需介於 120–500');
  if(!Array.isArray(p.bands)||p.bands.length!==4||!p.bands.every(num)||p.bands.some((b,i)=>b<=0||b>=100||(i&&b<=p.bands[i-1])))throw Error('位階分級需為 4 個遞增且介於 0–100 的數字');
  const l=value.labels;
  if(!l||!['valueMaxPosition','valueMaxPremium','heatMinPosition','heatMinReturn20','heatMinVolRatio','premiumWarn'].every(k=>num(l[k])))throw Error('標籤門檻需為數字');
  if(l.valueMaxPosition<0||l.valueMaxPosition>100||l.heatMinPosition<0||l.heatMinPosition>100||l.heatMinVolRatio<=0)throw Error('標籤門檻超出範圍');
  const r=value.rebalance;
  if(!r||r.base!=='total'||!num(r.cashFloor)||r.cashFloor<0||!['TWD','USD'].includes(r.cashFloorCurrency))throw Error('再平衡設定不正確');
  if(r.style!==undefined&&!REBAL_STYLES.includes(r.style))throw Error('再平衡風格不正確');
  if(r.smoothDays!==undefined&&(!Number.isInteger(r.smoothDays)||r.smoothDays<1||r.smoothDays>20))throw Error('平滑天數需為 1–20 的整數');
  if(r.tolerance!==undefined&&(!num(r.tolerance)||r.tolerance<0||r.tolerance>25))throw Error('容忍度需為 0–25');
  if(r.income!==undefined&&!INCOMES.includes(r.income))throw Error('每月收入狀態不正確');
  if(r.refillHot!==undefined&&typeof r.refillHot!=='boolean')throw Error('補生活費提示設定不正確');
  if(r.hotAction!==undefined&&!['pause','trim'].includes(r.hotAction))throw Error('過熱時的做法不正確');
  if(r.pace!==undefined&&(!r.pace||typeof r.pace!=='object'||!['cold','neutral'].every(k=>Number.isInteger(r.pace[k])&&r.pace[k]>=1&&r.pace[k]<=60)))throw Error('補齊月數需為 1–60 的整數');
  if(value.showRisk!==undefined&&typeof value.showRisk!=='boolean')throw Error('風控溫度顯示設定不正確');
  if(r.setupAt!==undefined&&!(typeof r.setupAt==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.setupAt)))throw Error('持股建議的設定日期不正確');
  if(r.cashIds!==undefined&&r.cashIds!==null&&(!Array.isArray(r.cashIds)||r.cashIds.length>50||r.cashIds.some(id=>typeof id!=='string'||!id||id.length>80)))throw Error('再平衡現金帳戶設定不正確');
  // P1 backups have no temperature section; normalize() fills it in.
  if(value.temperature!==undefined)validateTemperature(value.temperature);
  if(value.alloc!==undefined)allocCore().validate(value.alloc);
  if(value.us!==undefined){const u=value.us;if(!u||typeof u!=='object'||Array.isArray(u)||['indexCode','vixCode'].some(k=>typeof u[k]!=='string'||(u[k]&&!CODE_RE.test(u[k]))))throw Error('美股溫度代號格式不正確');}
 }
 function validateTemperature(t){
  if(!t||typeof t!=='object'||Array.isArray(t))throw Error('風控溫度設定格式不正確');
  const w=t.weights;
  if(!w||!TEMP_KEYS.every(k=>num(w[k])&&w[k]>=0&&w[k]<=100)||TEMP_KEYS.reduce((a,k)=>a+w[k],0)<=0)throw Error('溫度權重需為 0–100 的數字，且合計大於 0');
  if(!Number.isInteger(t.window)||t.window<60||t.window>500||!Number.isInteger(t.minWindow)||t.minWindow<20||t.minWindow>t.window)throw Error('溫度回看天數不正確');
  const st=t.steps;
  if(!Array.isArray(st)||st.length<2||st.length>10)throw Error('溫度級距需為 2–10 段');
  st.forEach((x,i)=>{
   if(!x||!num(x.max)||x.max<=0||x.max>100||(i&&x.max<=st[i-1].max))throw Error('溫度級距上限需遞增且介於 0–100');
   if(!Array.isArray(x.equity)||x.equity.length!==2||!x.equity.every(num)||x.equity[0]<0||x.equity[1]>100||x.equity[0]>x.equity[1])throw Error('建議持股區間需為 0–100，且下緣不大於上緣');
   if(x.mode!==undefined&&!STEP_MODES.includes(x.mode))throw Error('溫度級距模式不正確');
  });
  if(st[st.length-1].max!==100)throw Error('最後一段溫度級距上限需為 100');
 }
 const okGroup=g=>typeof g==='string'&&g.trim()===g&&g.length>=1&&g.length<=20;
 function validateWatch(value){
  const w=value.watch??[],hv=value.holdingView??{},g=value.groups??[];
  if(!Array.isArray(w)||w.length>40)throw Error('自選標的最多 40 檔');
  const seen=new Set();
  for(const it of w){
   if(!it||typeof it!=='object'||!CODE_RE.test(it.code||''))throw Error('自選標的代號格式不正確');
   if(seen.has(it.code))throw Error('自選標的重複：'+it.code);seen.add(it.code);
   if(typeof it.name!=='string'||it.name.length>40)throw Error('自選標的名稱最多 40 字');
   if(!okGroup(it.group))throw Error('分組名稱需為 1–20 字');
   if(typeof it.hidden!=='boolean')throw Error('自選標的格式不正確');
  }
  if(!hv||typeof hv!=='object'||Array.isArray(hv)||Object.keys(hv).length>100)throw Error('觀察顯示設定格式不正確');
  for(const [code,v] of Object.entries(hv)){
   if(!CODE_RE.test(code)||!v||typeof v!=='object')throw Error('觀察顯示設定格式不正確');
   if(v.group!==undefined&&!okGroup(v.group))throw Error('分組名稱需為 1–20 字');
   if(v.hidden!==undefined&&typeof v.hidden!=='boolean')throw Error('觀察顯示設定格式不正確');
  }
  if(!Array.isArray(g)||g.length>20||g.some(x=>!okGroup(x))||new Set(g).size!==g.length)throw Error('分組設定格式不正確（最多 20 組、名稱 1–20 字、不可重複）');
 }
 // Missing sections from older versions fall back to defaults; existing values are kept.
 function normalize(value){
  // No market section yet (new user, or a backup from before the module): neutral defaults.
  if(value==null)return defaults();
  // Existing settings fill gaps from the values that applied when they were saved.
  const d=defaults(),v=JSON.parse(JSON.stringify(value));
  d.indexCode='';d.us={indexCode:'',vixCode:''}; // saved settings keep the codes they had (blank stays blank)
  d.rebalance.cashFloor=SAVED_CASH_FLOOR;d.temperature.steps=JSON.parse(JSON.stringify(SAVED_STEPS));delete d.rebalance.style;delete d.rebalance.smoothDays;delete d.rebalance.tolerance;delete d.rebalance.hotAction;delete d.rebalance.pace;delete d.showRisk;
  const t=v.temperature||{};
  // Before the P2 screen existed nobody could set the floor, so a stored 0 is the old default.
  if(v.rebalance&&!('cashIds' in v.rebalance)&&v.rebalance.cashFloor===0)v.rebalance.cashFloor=SAVED_CASH_FLOOR;
  const out={...d,...v,position:{...d.position,...(v.position||{})},labels:{...d.labels,...(v.labels||{})},rebalance:{...d.rebalance,...(v.rebalance||{})},us:{...d.us,...(v.us||{})},
   temperature:{...d.temperature,...t,weights:{...d.temperature.weights,...(t.weights||{})},steps:Array.isArray(t.steps)&&JSON.stringify(t.steps)!==LEGACY_STEPS?(JSON.stringify(t.steps)===OLD_DEFAULT_STEPS?defaultTemperature().steps:t.steps):d.temperature.steps}};
  out.extraWatch=Array.isArray(out.extraWatch)?out.extraWatch:[];
  // watch is the source of truth; codes an older page added to extraWatch are merged in.
  out.watch=Array.isArray(v.watch)?v.watch.map(w=>({code:w.code,name:w.name||'',group:w.group||EXTRA_GROUP,hidden:!!w.hidden,...(w.addedAt?{addedAt:w.addedAt}:{})})):[];
  for(const code of out.extraWatch)if(!out.watch.some(w=>w.code===code))out.watch.push({code,name:'',group:EXTRA_GROUP,hidden:false});
  out.extraWatch=out.watch.map(w=>w.code);
  out.holdingView=v.holdingView&&typeof v.holdingView==='object'&&!Array.isArray(v.holdingView)?v.holdingView:{};
  out.groups=Array.isArray(v.groups)?v.groups:[];
  // A broken alloc section must not take the rest of the market settings down with it.
  try{out.alloc=allocCore().normalize(v.alloc);}catch{out.alloc=allocCore().defaults();}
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
  for(const code of [s.indexCode,s.us&&s.us.indexCode,s.us&&s.us.vixCode])if(code&&!seen.has(code))seen.set(code,{code,market:marketOf(code),name:'',source:'index'});
  const extra=Array.isArray(s.watch)&&s.watch.length?s.watch:(s.extraWatch||[]).map(code=>({code,name:''}));
  for(const w of extra)if(!seen.has(w.code))seen.set(w.code,{code:w.code,market:marketOf(w.code),name:w.name||'',source:'extra'});
  return [...seen.values()];
 }
 /* ---------- Watchlist display: groups, hidden, editing (all pure; return new settings) ---------- */
 const EXTRA_GROUP='自選',INDEX_GROUP='大盤',US_GROUP='美股大盤';
 const clone=o=>JSON.parse(JSON.stringify(o));
 function finishWatch(s){s.extraWatch=s.watch.map(w=>w.code);validate(s);return s;}
 // item from watchlist(); live rows give each holding its class (cls).
 function groupOf(item,settings,live){
  const s=settings||defaults(),hv=(s.holdingView||{})[item.code];
  if(item.source==='extra')return (s.watch||[]).find(w=>w.code===item.code)?.group||EXTRA_GROUP;
  if(hv&&hv.group)return hv.group;
  if(item.source==='index')return item.code===s.indexCode?INDEX_GROUP:US_GROUP;
  const row=(live||[]).find(r=>r&&typeof r.code==='string'&&r.code.trim()===item.code&&!SKIP_CLASSES.includes(r.cls));
  return row&&okGroup(String(row.cls||'').trim())?String(row.cls).trim():'持倉';
 }
 function isHidden(item,settings){
  const s=settings||defaults();
  if(item.source==='extra')return !!(s.watch||[]).find(w=>w.code===item.code)?.hidden;
  return !!(s.holdingView||{})[item.code]?.hidden;
 }
 // Order: automatic class groups (first seen), user groups, then anything else in use.
 function groupOrder(items,settings,live){
  const s=settings||defaults(),out=[],add=g=>{if(g&&!out.includes(g))out.push(g);};
  for(const it of items)if(it.source==='holding'&&!(s.holdingView||{})[it.code]?.group)add(groupOf(it,s,live));
  (s.groups||[]).forEach(add);
  for(const it of items)add(groupOf(it,s,live));
  return out;
 }
 function addWatch(settings,{code,name='',group=EXTRA_GROUP}){
  const s=clone(settings),c=String(code||'').trim().toUpperCase(),g=String(group||'').trim()||EXTRA_GROUP;
  if(!CODE_RE.test(c))throw Error('代號格式不正確（英數字與 ^ = . _ -，最多 20 字）');
  if(s.watch.some(w=>w.code===c))throw Error(c+' 已在自選清單');
  if(s.indexCode===c)throw Error(c+' 是大盤代號，已在觀察清單');
  s.watch.push({code:c,name:String(name||'').trim().slice(0,40),group:g,hidden:false,addedAt:new Date().toISOString().slice(0,10)});
  if(g!==EXTRA_GROUP&&!s.groups.includes(g))s.groups.push(g);
  return finishWatch(s);
 }
 function removeWatch(settings,code){const s=clone(settings);s.watch=s.watch.filter(w=>w.code!==code);return finishWatch(s);}
 function renameWatch(settings,code,name){const s=clone(settings),w=s.watch.find(x=>x.code===code);if(w)w.name=String(name||'').trim().slice(0,40);return finishWatch(s);}
 // group: a name, or null to go back to the automatic group (holdings / index only).
 function setItemGroup(settings,item,group){
  const s=clone(settings),g=group==null?null:String(group).trim();
  if(g!=null&&!okGroup(g))throw Error('分組名稱需為 1–20 字');
  if(item.source==='extra'){const w=s.watch.find(x=>x.code===item.code);if(w)w.group=g||EXTRA_GROUP;}
  else{const v={...(s.holdingView[item.code]||{})};if(g)v.group=g;else delete v.group;if(Object.keys(v).length)s.holdingView[item.code]=v;else delete s.holdingView[item.code];}
  if(g&&g!==EXTRA_GROUP&&!s.groups.includes(g))s.groups.push(g);
  return finishWatch(s);
 }
 function setItemHidden(settings,item,hidden){
  const s=clone(settings);
  if(item.source==='extra'){const w=s.watch.find(x=>x.code===item.code);if(w)w.hidden=!!hidden;}
  else{const v={...(s.holdingView[item.code]||{})};if(hidden)v.hidden=true;else delete v.hidden;if(Object.keys(v).length)s.holdingView[item.code]=v;else delete s.holdingView[item.code];}
  return finishWatch(s);
 }
 function renameGroup(settings,from,to){
  const s=clone(settings),t=String(to||'').trim();if(!okGroup(t))throw Error('分組名稱需為 1–20 字');
  if(t===from)return s;
  s.watch.forEach(w=>{if(w.group===from)w.group=t;});
  Object.values(s.holdingView).forEach(v=>{if(v.group===from)v.group=t;});
  const i=s.groups.indexOf(from);if(i>=0){if(s.groups.includes(t))s.groups.splice(i,1);else s.groups[i]=t;}else if(!s.groups.includes(t))s.groups.push(t);
  return finishWatch(s);
 }
 // Deleting a group sends extras back to 自選 and holdings back to their automatic group.
 function deleteGroup(settings,name){
  const s=clone(settings);
  s.watch.forEach(w=>{if(w.group===name)w.group=EXTRA_GROUP;});
  for(const [code,v] of Object.entries(s.holdingView)){if(v.group===name){delete v.group;if(!Object.keys(v).length)delete s.holdingView[code];}}
  s.groups=s.groups.filter(g=>g!==name);
  return finishWatch(s);
 }
 function addGroup(settings,name){const s=clone(settings),g=String(name||'').trim();if(!okGroup(g))throw Error('分組名稱需為 1–20 字');if(!s.groups.includes(g))s.groups.push(g);return finishWatch(s);}
 // Moves a group within the user order; automatic class groups are pinned in front by groupOrder.
 function moveGroup(settings,name,dir){
  const s=clone(settings),i=s.groups.indexOf(name),j=i+dir;
  if(i<0||j<0||j>=s.groups.length)return s;
  [s.groups[i],s.groups[j]]=[s.groups[j],s.groups[i]];return finishWatch(s);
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
 /* ---------- Risk temperature (P2) ----------
    Market series are [[YYYY-MM-DD, value], ...]. Each sub-score is the percentile (0–100) of
    today's reading within its own trailing window, so different units never add directly. */
 function cleanSeries(rows){
  if(!Array.isArray(rows))return [];
  const map=new Map();for(const r of rows)if(Array.isArray(r)&&typeof r[0]==='string'&&num(r[1]))map.set(r[0],r[1]);
  return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
 }
 // Mid-rank percentile: ties count half, so a flat series sits at 50 instead of 100.
 function percentileRank(values,x){
  if(!values.length||!num(x))return null;
  let below=0,equal=0;for(const v of values){if(v<x)below++;else if(v===x)equal++;}
  return (below+equal/2)/values.length*100;
 }
 // Latest value's percentile within the trailing window; null until minWindow readings exist.
 function trailingPercentile(series,window,minWindow){
  const vals=series.map(r=>r[1]).filter(num);if(vals.length<minWindow)return null;
  const w=vals.slice(-window);
  return {value:percentileRank(w,w[w.length-1]),n:w.length,short:w.length<window,date:series[series.length-1][0]};
 }
 // Derived series: rolling n-day sum, n-day change rate, today ÷ previous n-day average.
 function rollingSum(s,n){const out=[];let acc=0;for(let i=0;i<s.length;i++){acc+=s[i][1];if(i>=n)acc-=s[i-n][1];if(i>=n-1)out.push([s[i][0],acc]);}return out;}
 function changeRate(s,n){const out=[];for(let i=n;i<s.length;i++)if(s[i-n][1]!==0)out.push([s[i][0],s[i][1]/s[i-n][1]-1]);return out;}
 function ratioToAverage(s,n){const out=[];let acc=0;for(let i=0;i<s.length;i++){if(i>=n&&acc>0)out.push([s[i][0],s[i][1]/(acc/n)]);acc+=s[i][1];if(i>=n)acc-=s[i-n][1];}return out;}
 // market: {volume, foreignNet, foreignFutOI, margin}; indexPosition: index 位階 from metrics(), or null.
 function subscores(market,indexPosition,settings){
  const t=(settings&&settings.temperature)||defaultTemperature(),m=market||{},W=t.window,MW=t.minWindow;
  const pct=s=>trailingPercentile(s,W,MW);
  const out={};
  out.index=num(indexPosition)?{value:indexPosition,detail:{position:indexPosition}}:null;
  const spot=pct(rollingSum(cleanSeries(m.foreignNet),20)),fut=pct(cleanSeries(m.foreignFutOI));
  const fParts=[spot,fut].filter(Boolean);
  out.foreign=fParts.length?{value:fParts.reduce((a,p)=>a+p.value,0)/fParts.length,detail:{spot20:spot,futOI:fut},partial:fParts.length<2}:null;
  const mg=pct(changeRate(cleanSeries(m.margin),20));
  out.margin=mg?{value:mg.value,detail:{change20:mg}}:null;
  const vol=pct(ratioToAverage(cleanSeries(m.volume),20));
  out.volume=vol?{value:vol.value,detail:{ratio:vol}}:null;
  return out;
 }
 // Weighted average of the sub-scores that exist; missing weights are redistributed.
 function temperature(parts,settings){
  const t=(settings&&settings.temperature)||defaultTemperature(),w=t.weights;
  const have=TEMP_KEYS.filter(k=>parts&&parts[k]&&num(parts[k].value)&&w[k]>0);
  const missing=TEMP_KEYS.filter(k=>w[k]>0&&!have.includes(k));
  const total=have.reduce((a,k)=>a+w[k],0);
  if(!total)return {value:null,step:null,missing,used:[]};
  const value=have.reduce((a,k)=>a+parts[k].value*w[k],0)/total;
  return {value,step:tempStep(value,t.steps),missing,used:have.map(k=>({key:k,name:TEMP_NAMES[k],value:parts[k].value,weight:w[k]/total*100}))};
 }
 function tempStep(value,steps){
  if(!num(value))return null;const st=steps||defaultTemperature().steps;
  const i=st.findIndex(x=>value<=x.max);const idx=i<0?st.length-1:i;
  return {index:idx,max:st[idx].max,equity:[...st[idx].equity],mode:st[idx].mode||'normal'};
 }
 // Rebalance range from the smoothed 台股溫度 (0–100). 'long': the user's step table; 'balance': 100 − T÷2 ± tolerance.
 // 2026-12-10: 長期投入 steps change only after the smoothed temperature passes a boundary by `gap` points,
 // so a reading that hovers on a boundary does not flip the range back and forth. values: oldest → newest.
 function stepWithHysteresis(values,steps,gap=2){
  const v=(values||[]).filter(num);if(!v.length||!Array.isArray(steps)||!steps.length)return null;
  const raw=x=>{const i=steps.findIndex(s=>x<=s.max);return i<0?steps.length-1:i;};
  let cur=raw(v[0]);
  for(const x of v.slice(1)){
   while(cur<steps.length-1&&x>steps[cur].max+gap)cur++;
   while(cur>0&&x<=steps[cur-1].max-gap)cur--;
  }
  return cur;
 }
 function rebalanceBand(temp,settings,style,history){
  if(!num(temp))return null;
  const s=settings||defaults(),r=s.rebalance||{},st=style||r.style||'long';
  if(st==='balance'){
   const target=100-temp/2,tol=num(r.tolerance)?r.tolerance:6,lo=Math.max(0,Math.round((target-tol)*10)/10),hi=Math.min(100,Math.round((target+tol)*10)/10);
   return {style:st,temp,target,equity:[lo,hi],mode:'normal'};
  }
  const steps=s.temperature&&s.temperature.steps,hi=Array.isArray(history)&&history.length>1?stepWithHysteresis(history,steps):null;
  const step=hi==null?tempStep(temp,steps):{index:hi,max:steps[hi].max,equity:[...steps[hi].equity],mode:steps[hi].mode||'normal'};
  return {style:'long',temp,equity:step.equity,mode:step.mode,step,held:hi!=null&&hi!==tempStep(temp,steps).index};
 }
 // 2026-12-10 安全設定: amounts are only suggested once the safety cash (cashFloor, 「安全金」) and style were confirmed.
 // setupAt = the day the 3-step setup (or the settings form) was saved; a floor above 0 also counts (set before the step existed).
 function rebalanceReady(settings){const r=(settings||defaults()).rebalance||{};return !!r.setupAt||(num(r.cashFloor)&&r.cashFloor>0);}
 // All money in the same currency (TWD). The base is total assets = stocks + cash.
 // cashFloor only caps how much may be added; trimming is never limited.
 // mode 'pause' (hot step): adding is suggested as 0 and flagged as paused; trimming unchanged.
 // hotAction 'pause' (default, 2026-12-10): above the upper edge only pause adding, never suggest selling.
 function rebalance({stockValue,cash,equity,cashFloor=0,mode='normal',hotAction='trim'}){
  if(![stockValue,cash].every(num)||stockValue<0||cash<0||!Array.isArray(equity))return null;
  const total=stockValue+cash;if(total<=0)return null;
  const [lo,hi]=equity,current=stockValue/total*100,targetLo=total*lo/100,targetHi=total*hi/100;
  const available=Math.max(0,cash-Math.max(0,cashFloor||0));
  const out={total,current,equity:[lo,hi],mode,targetLo,targetHi,toLow:targetLo-stockValue,toHigh:targetHi-stockValue,available,action:'hold',amount:0,limited:false,shortfall:0,floorHit:cash<=(cashFloor||0),paused:false};
  if(stockValue<targetLo&&mode==='pause'){out.action='pause';out.paused=true;}
  else if(stockValue<targetLo){
   const need=targetLo-stockValue;out.action='add';out.amount=Math.min(need,available);
   out.limited=need>available;out.shortfall=out.limited?need-available:0;
  }else if(stockValue>targetHi){out.action=hotAction==='pause'?'hot':'trim';out.amount=stockValue-targetHi;}
  return out;
 }
 // 現金流狀態 (2026-12-10 第 3 批): one setting that brings different defaults — not a second engine.
 // salary＝有固定收入、irregular＝收入不固定、none＝沒有固定收入（靠存款、退休金）.
 const INCOMES=['salary','irregular','none'];
 const INCOME_DEFAULTS={salary:{floorMonths:6,pace:{cold:6,neutral:12}},irregular:{floorMonths:12,pace:{cold:6,neutral:12}},none:{floorMonths:24,pace:{cold:12,neutral:24}}};
 // Monthly net outflow (TWD) from 投資計畫 固定收支: expenses and loan payments minus income, enabled rows only.
 function monthlyNetOutflow(recurring){
  return (Array.isArray(recurring)?recurring:[]).filter(r=>r&&r.enabled!==false&&num(Number(r.amount))).reduce((a,r)=>a+(r.type==='income'?-1:1)*Math.abs(Number(r.amount)),0);
 }
 // 長期投入 pacing (2026-12-10): reach the lower edge over `months` instead of at once. The monthly DCA (TWD) is
 // assumed to come from new money each month (it does not reduce the counted cash), so it grows stocks and the total.
 // Returns dcaMonths (months the DCA alone needs; null without DCA), covered (DCA alone is enough within `months`),
 // extraTotal / extraMonthly (counted cash to add on top, capped by the safety cash) and limited.
 function pacePlan({stockValue,cash,lo,cashFloor=0,monthlyDca=0,months=12}){
  if(![stockValue,cash,lo].every(num)||!(months>0))return null;
  const T=stockValue+cash,f=lo/100,M=num(monthlyDca)&&monthlyDca>0?monthlyDca:0,need=f*T-stockValue;
  if(need<=0)return {dcaMonths:0,covered:true,extraTotal:0,extraMonthly:0,limited:false,gap:0};
  const dcaMonths=M>0&&f<1?Math.ceil(need/(M*(1-f))):null;
  if(dcaMonths!=null&&dcaMonths<=months)return {dcaMonths,covered:true,extraTotal:0,extraMonthly:0,limited:false,gap:need};
  const avail=Math.max(0,cash-Math.max(0,cashFloor||0));
  let extra=Math.max(0,f*(T+M*months)-stockValue-M*months);
  const limited=extra>avail;if(limited)extra=avail;
  return {dcaMonths,covered:false,extraTotal:extra,extraMonthly:extra/months,limited,gap:need};
 }
 /* ---------- 2026-12-10 第 4 批：可信度 ---------- */
 // Temperatures where the 長期投入 step changes (with the hysteresis gap): at or below `down`, or above `up`.
 function stepBounds(index,steps,gap=2){
  if(!Array.isArray(steps)||!steps[index])return null;
  return {down:index>0?steps[index-1].max-gap:null,up:index<steps.length-1?steps[index].max+gap:null};
 }
 // 可信度：高＝有校準且平均誤差 ≤2、沒有固定值；中＝誤差 ≤4 或還沒校準；低＝缺項、資料超過 5 天、或誤差 >4.
 function trustLevel({missing=0,age=0,fixed=0,mae=null}={}){
  if(missing>0||!num(age)||age>5)return 'low';
  if(num(mae))return mae<=2&&fixed===0?'high':mae<=4?'mid':'low';
  return 'mid';
 }
 // Daily advice log kept on this device: [{d,t,lo,hi,cur,act,kind,amt}], one entry per day, oldest first.
 function adviceUpsert(log,e,max=120){
  const l=(Array.isArray(log)?log:[]).filter(x=>x&&typeof x.d==='string'&&x.d!==e.d);
  l.push(e);l.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0);return l.slice(-max);
 }
 function adviceDiff(prev,cur){
  if(!prev||!cur)return null;
  const damt=prev.kind&&prev.kind===cur.kind&&num(prev.amt)&&num(cur.amt)?cur.amt-prev.amt:null;
  return {date:prev.d,dt:num(prev.t)&&num(cur.t)?cur.t-prev.t:null,bandSame:prev.lo===cur.lo&&prev.hi===cur.hi,band:[prev.lo,prev.hi],
   actSame:prev.act===cur.act,prevAct:prev.act,damt,dcur:num(prev.cur)&&num(cur.cur)?cur.cur-prev.cur:null};
 }
 /* ---------- 第 5 批（2026-12-11）：高效與操作 ---------- */
 // 不動區: the gap is under 1% of total assets → nothing to do.
 const NO_MOVE=0.01;
 function noMove(r,total){return !!r&&(r.action==='add'&&!r.floorHit||r.action==='trim')&&num(r.amount)&&total>0&&r.amount<total*NO_MOVE;}
 // 分批進度 (溫度調節 add): a plan starts when the amount is sizable (≥ 10% of the cash to invest) and is split into n buys.
 // prev = stored plan or null; buys = manual buys recorded after prev.at. Returns the plan to store (null = clear it) and what to show.
 function batchStep(prev,{at,st,amount,cash,buys=0,n=3}){
  if(!(num(amount)&&amount>0))return {plan:null};
  let p=prev&&prev.st===st&&num(prev.total)&&prev.total>0&&num(prev.n)&&prev.n>0?prev:null;
  const done=p?Math.max(0,Math.min(Number(buys)||0,p.n)):0;
  if(!p){if(!(cash>0)||amount<cash*0.1)return {plan:null};p={at,st,total:Math.round(amount),n};}
  else if(!done&&amount>p.total)p={...p,total:Math.round(amount)};   // nothing bought yet: follow a bigger gap
  return {plan:p,done,n:p.n,per:Math.round(p.total/p.n),remain:Math.round(amount)};
 }
 // Market-tab dot: the suggestion changed since the card was last seen (same rule as the alert box — same style;
 // 長期投入 when the step's range changes; any style when the action changes).
 function adviceChanged(seen,cur){
  if(!seen||!cur||seen.st!==cur.st)return false;
  return seen.act!==cur.act||(cur.st==='long'&&(seen.lo!==cur.lo||seen.hi!==cur.hi));
 }
 /* ---------- Portfolio split and page-level temperature ---------- */
 const NON_STOCK=['現金','貸款'];
 const rowValue=r=>Math.round((Number(r.shares)||0)*(Number(r.fx)||1)*(Number(r.price)||0));
 // Stocks = every holding except cash and loans; cash = the selected cash rows (all when cashIds is null).
 function portfolioSplit(rows,settings){
  const ids=(settings||defaults()).rebalance.cashIds,out={stockValue:0,cash:0,cashRows:[]};
  for(const r of rows||[]){
   if(!r||r.cls==='貸款')continue;
   if(r.cls==='現金'){const value=rowValue(r),included=ids==null||ids.includes(r._id);out.cashRows.push({id:r._id,code:r.code,name:r.name||'',value,included});if(included)out.cash+=value;continue;}
   if(num(Number(r.shares))&&Number(r.shares)>0)out.stockValue+=rowValue(r);
  }
  return out;
 }
 // Everything the temperature card needs, from the cached market.json and settings.
 function marketTemperature(cache,settings){
  const s=settings||defaults(),m=cache&&cache.market||{},h=s.indexCode&&cache&&cache.history&&cache.history[s.indexCode];
  const idx=h?metrics(h.rows,s):null,parts=subscores(m,idx&&idx.position,s),t=temperature(parts,s);
  const dates=TEMP_KEYS.filter(k=>k!=='index').map(k=>{const c=cleanSeries(m[{foreign:'foreignNet',margin:'margin',volume:'volume'}[k]]);return c.length?c[c.length-1][0]:null;}).filter(Boolean).sort();
  const short=Object.values(parts).some(p=>p&&p.detail&&Object.values(p.detail).some(d=>d&&d.short));
  return {...t,parts,dataDate:dates.length?dates[dates.length-1]:null,days:cleanSeries(m.volume).length,short,pending:num(m.pending)?m.pending:0};
 }
 /* ---------- P3: group heatmap and US zone ---------- */
 // rows: [{code,name,group,position,hidden}] in display order; live: holdings for weights (value in TWD).
 function heatmap(rows,live,order){
  const value=new Map();
  for(const r of live||[]){if(!r||typeof r.code!=='string'||SKIP_CLASSES.includes(r.cls))continue;const v=(num(r.shares)?r.shares:0)*(num(r.price)?r.price:0)*(num(r.fx)?r.fx:1);if(v>0){const c=r.code.trim();value.set(c,(value.get(c)||0)+v);}}
  const total=[...value.values()].reduce((a,v)=>a+v,0);
  const groups=new Map();for(const g of order||[])groups.set(g,[]);
  for(const r of rows||[]){if(r.hidden)continue;if(!groups.has(r.group))groups.set(r.group,[]);const v=value.get(r.code)||0;groups.get(r.group).push({code:r.code,name:r.name||'',position:num(r.position)?r.position:null,value:v,weight:total>0?v/total*100:0});}
  const out=[];
  for(const [name,items] of groups){
   if(!items.length)continue;
   const w=items.reduce((a,i)=>a+i.weight,0),withPos=items.filter(i=>i.position!=null),held=withPos.filter(i=>i.value>0);
   // Weighted by holding value when the group holds something with data; otherwise a plain average.
   const position=held.length?held.reduce((a,i)=>a+i.position*i.value,0)/held.reduce((a,i)=>a+i.value,0):withPos.length?withPos.reduce((a,i)=>a+i.position,0)/withPos.length:null;
   out.push({name,items,weight:w,position,count:items.length});
  }
  return out;
 }
 const US_TEMP_NAMES=['低溫','偏冷','中性','偏熱','過熱'];
 // US simplified temperature: index position × 60% + (100 − VIX percentile) × 40%; a missing part reweights.
 function usTemperature(cache,settings){
  const s=settings||defaults(),u=s.us||{},h=cache&&cache.history||{},t=s.temperature||defaultTemperature();
  const idx=u.indexCode&&h[u.indexCode]?metrics(h[u.indexCode].rows,s):null;
  const vixP=u.vixCode&&h[u.vixCode]?trailingPercentile(cleanSeries(h[u.vixCode].rows),t.window,t.minWindow):null;
  const parts={index:idx&&num(idx.position)?{value:idx.position,weight:60}:null,vix:vixP?{value:100-vixP.value,raw:vixP.value,weight:40,short:vixP.short}:null};
  const have=Object.values(parts).filter(Boolean),missing=Object.keys(parts).filter(k=>!parts[k]);
  if(!have.length)return {value:null,parts,missing};
  const value=have.reduce((a,p)=>a+p.value*p.weight,0)/have.reduce((a,p)=>a+p.weight,0);
  const i=[20,40,60,80].filter(x=>value>=x).length;
  return {value,parts,missing,level:{index:i,name:US_TEMP_NAMES[i]},short:!!parts.vix?.short};
 }
 root.MarketCore={heatmap,usTemperature,US_GROUP,defaults,validate,normalize,watchlist,signature,metrics,band,labels,marketOf,staleDays,isStale,validateCache,BAND_NAMES,MIN_HISTORY,
  defaultTemperature,validateTemperature,rebalanceBand,rebalanceReady,stepWithHysteresis,pacePlan,stepBounds,trustLevel,adviceUpsert,adviceDiff,noMove,batchStep,adviceChanged,NO_MOVE,INCOMES,INCOME_DEFAULTS,monthlyNetOutflow,REBAL_STYLES,percentileRank,trailingPercentile,rollingSum,changeRate,ratioToAverage,cleanSeries,subscores,temperature,tempStep,rebalance,TEMP_KEYS,TEMP_NAMES,STEP_MODES,portfolioSplit,marketTemperature,
  EXTRA_GROUP,INDEX_GROUP,validateWatch,groupOf,isHidden,groupOrder,addWatch,removeWatch,renameWatch,setItemGroup,setItemHidden,renameGroup,deleteGroup,addGroup,moveGroup};
 if(typeof module!=='undefined')module.exports=root.MarketCore;
})(globalThis);
