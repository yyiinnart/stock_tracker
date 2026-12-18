/* 台股溫度（逆向工程版 v1；2026-12-10 量能改新公式；2026-12-17 外資改用匯率；2026-12-19 位階改 KD 的 K 值）: pure calculations shared by the page and node tests.
   持股% = 100 − 五項溫度平均 ÷ 2. No tickers here: the index and VIX series come from the user's own
   market settings, market amounts from the TWSE FMTQIK monthly report (元), and the index's daily high／low from
   the TWSE MI_5MINS_HIST monthly report (發行量加權股價指數歷史資料). */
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
    位階（2026-12-19 起）= 加權指數 KD 指標的 K 值（kdDays 日，預設 9）：
      RSV =（今日收盤 − 近 kdDays 日最低價）÷（近 kdDays 日最高價 − 最低價）× 100，最高／最低用盤中最高價、最低價，kdDays 日含今日；
      最高＝最低時 RSV = 50。K = 前一日 K × 2/3 + 今日 RSV × 1/3，從第一筆資料的 K = 50 開始遞推，當天之前至少要有 KD_WARM（25）個交易日；
      結果限制在 0–100。資料＝證交所「發行量加權股價指數歷史資料」（市場服務抓取）；盤中今天還沒有正式值時，用市場服務的即時最高／最低／現價。
      備援：抓不到最高／最低價時改用收盤價算同一個 K（誤差較大，實測見 KD_BACKUP_CHECK，來源 backup）；兩種都算不出來時沿用前一個交易日的 K
      （來源 prev，最多 KD_MAX_AGE 天前）。取代 12-17 的「posA + posB × 13 日收盤區間位置」。
    量能 = volK ×（當日成交金額 ÷ 前 volDays 個交易日平均，不含當日）+ volC。兩項都限制在 0–100。
    社交 = socialPosK × 位階 + socialPosC（2026-12-11 起，暫時的近似公式，用 2026/12/2～12/11 的 12 筆讀數擬合；
      位階＝上面算出的位階溫度，有手動值時用手動值；結果限制在 0–100）。位階算不出來時用 socialFixed 固定值。
    外資（2026-12-17 起，暫定；foreignFx 為 true 時）= foreignFxA + foreignFxB × z，
      z =（今日新台幣兌美元收盤 − 近 fxDays 日平均）÷ 近 fxDays 日母體標準差；fxWithToday 為 true 時近 fxDays 日含今日，
      false 時用今日之前的 fxDays 日。匯率＝央行「新臺幣/美元 銀行間收盤匯率」（市場服務抓取）；當天抓不到（且沒有手動值）時
      沿用前一個營業日的 z（備援，最多 FX_MAX_AGE 天前），再沒有才用固定值 foreign。舊的位階近似（foreignPosC + foreignPosK × 位階）在 12/17 大漲日差了 20 分，已停用（設成 null）。
    把 socialPosK/C 設成 null、foreignFx 設成 false 且 foreignPosK/C 為 null 就回到下面的舊規則：
    社交 = socialA − socialB × VIX（兩個都有值時），否則用 socialFixed。
    散戶／外資 = a + b × 風控溫度的融資變化／外資動向百分位（a、b 都有值時），否則用固定值（散戶 retail、外資 foreign）。
    散戶（2026-12-15 起，retailFng 為 true 時）= CNN 恐懼與貪婪指數，取計算日期之前最後一個美股交易日的收盤值，0–100 直接當溫度；
      2026-12-20 起：那一天（usTradingDayBefore）有值＝資料；只有更早的值時沿用最近一個（來源 prev，最多 FNG_MAX_AGE 天前）；
      再沒有（且沒有手動值）才用固定值 retail（33）。序列怎麼來見 parseFearGreed／mergeFearGreed。 */
 const MODEL={kdDays:9,volK:87.6,volC:-20.3,volDays:20,socialPosK:0.751,socialPosC:-0.6,foreignPosK:null,foreignPosC:null,
  foreignFx:true,fxDays:11,fxWithToday:true,foreignFxA:37.3,foreignFxB:14.7,
  socialA:null,socialB:null,socialFixed:46,retail:33,foreign:38,retailA:null,retailB:null,foreignA:null,foreignB:null,retailFng:true};
 // 外資匯率公式的註記（ⓘ 用）：舊的位階近似在哪一天差多少。
 const FOREIGN_OLD={date:'2026-12-17',gap:20};
 // 散戶＝CNN 恐懼與貪婪指數的驗證：2026/12/2～12/15 共 10 筆讀數，散戶項目平均誤差約 2 分（擁有者回測）。
 const FNG_CHECK={from:'2026-12-02',to:'2026-12-15',n:10,mae:2},FNG_MAX_AGE=7,FX_MAX_AGE=7,FNG_KEEP=120;
 // 位階 K 值：遞推前至少要有幾個交易日（起始 K = 50 的影響降到 0.01 以下）；沿用前一日 K 最多幾天前。
 const KD_WARM=25,KD_MAX_AGE=7;
 // 位階收盤價備援的實測誤差（K 的差，收盤價算法 − 最高／最低算法）：2026/12/1～12/18 共 14 個交易日（證交所資料，10/01 起遞推）。
 // 畫面上的誤差文字都由這裡產生；換資料重測後更新這裡（tests/allocation.test.cjs 會用同一段資料重算核對）。
 const KD_BACKUP_CHECK={from:'2026-12-01',to:'2026-12-18',n:14,mae:5.4,max:9.5};
 const kdBackupError=()=>{const c=KD_BACKUP_CHECK;return `${+c.from.slice(5,7)}/${+c.from.slice(8)}～${+c.to.slice(5,7)}/${+c.to.slice(8)} 共 ${c.n} 天實測平均差 ${c.mae}、最大 ${c.max}`;};
 // 回測準確度（擁有者在本機回測後更新，一律寫實測值）：持股% 的平均絕對誤差、最大誤差、平均偏差（工具 − 讀數）。
 // inSample＝公式大多是用這幾筆擬合的，實際誤差可能較大。讀數不進工具；本機用 work/backtest-alloc.cjs 重算並核對這裡。
 // 2026-12-19: 目前公式（位階 KD、散戶恐懼貪婪、外資匯率 z、社交 0.751 × 位階 − 0.6、量能 87.6 × 量比 − 20.3），
 //   12/4、12/8、12/9、12/10、12/14、12/15、12/17、12/18 八筆收盤後讀數。取代 12-11 舊公式的 4 筆回測（平均差 1.0、最大 1.9）。
 const ACCURACY={version:'2026-12-19',from:'2026-12-04',to:'2026-12-18',n:8,holdingMae:0.6,holdingMax:1.3,bias:0.4,inSample:true};
 function defaultParams(){return {...MODEL};}
 function defaults(){return {version:1,params:defaultParams(),log:[]};}
 // [min, max, integer?, nullable?]
 const PARAM_RULES={socialPosK:[-1000,1000,false,true],socialPosC:[-1000,1000,false,true],foreignPosK:[-1000,1000,false,true],foreignPosC:[-1000,1000,false,true],fxDays:[2,250,true],foreignFxA:[-1000,1000],foreignFxB:[-1000,1000],kdDays:[2,60,true],volDays:[2,250,true],volK:[-1000,1000],volC:[-1000,1000],socialA:[-1000,1000,false,true],socialB:[-1000,1000,false,true],socialFixed:[0,100],retail:[0,100],foreign:[0,100],retailA:[-1000,1000,false,true],retailB:[-1000,1000,false,true],foreignA:[-1000,1000,false,true],foreignB:[-1000,1000,false,true]};
 const PARAM_NAMES={socialPosK:'社交（位階係數）',socialPosC:'社交（常數）',foreignPosK:'外資（位階係數）',foreignPosC:'外資（常數）',fxDays:'匯率天數',foreignFxA:'外資（匯率常數）',foreignFxB:'外資（匯率係數）',kdDays:'位階天數（KD）',volDays:'量能均量天數',volK:'量能係數',volC:'量能常數',socialA:'社交 a',socialB:'社交 b',socialFixed:'社交固定值',retail:'散戶固定值',foreign:'外資固定值',retailA:'散戶 a',retailB:'散戶 b',foreignA:'外資 a',foreignB:'外資 b'};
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
  // Saved before the 2026-12-10 formulas (no posA, no kdDays): untouched old defaults move to the new ones; tuned values stay.
  if(v.params&&typeof v.params==='object'&&!('posA' in saved)&&!('kdDays' in saved)){
   if(saved.volK===76&&saved.volC===-3.5){delete saved.volK;delete saved.volC;}
  }
  // 2026-12-19: 位階 is the KD K value; the older range／z-score parameters are dropped.
  delete saved.posDays;delete saved.posA;delete saved.posB;
  // 2026-12-17: untouched 12-10／12-11 defaults move to the new 量能 coefficients and 外資 FX rule.
  if(saved.volK===107.6&&saved.volC===-31){delete saved.volK;delete saved.volC;}
  if(saved.foreignPosK===-0.385&&saved.foreignPosC===64.3){delete saved.foreignPosK;delete saved.foreignPosC;}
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
   if(f.length&&!f.includes('成交金額'))continue;   // 2026-12-19: another report (e.g. 指數高低) pasted alongside, not 市場成交資訊
   for(const r of o.data){
    if(!Array.isArray(r))continue;
    const d=rocDate(r[0]),a=toNum(r[ai]),x=toNum(r[ii]);
    if(d&&a>0&&x>0){map.set(d,[d,a,x]);months.add(d.slice(0,7));}
   }
  }
  if(!map.size)throw Error('找不到證交所「市場成交資訊」資料，請貼上 FMTQIK 的完整回應');
  return {rows:[...map.values()].sort((a,b)=>a[0].localeCompare(b[0])),months:[...months].sort()};
 }
 // 2026-12-19: [[date, high, low, close]] → sorted unique rows with 0 < low ≤ close ≤ high (one day per date, later lists win).
 function cleanHL(...lists){
  const map=new Map();
  for(const rows of lists)if(Array.isArray(rows))for(const r of rows)
   if(Array.isArray(r)&&typeof r[0]==='string'&&DATE_RE.test(r[0])&&[1,2,3].every(i=>num(r[i]))&&r[2]>0&&r[1]>=r[2]&&r[3]>=r[2]&&r[3]<=r[1])map.set(r[0],[r[0],r[1],r[2],r[3]]);
  return [...map.values()].sort((a,b)=>a[0].localeCompare(b[0]));
 }
 // MI_5MINS_HIST (發行量加權股價指數歷史資料) → {rows:[[date, 最高, 最低, 收盤]], months}. Throws when there is none.
 function parseTaiexHL(input){
  const values=typeof input==='string'?jsonValues(input):[input];
  const reports=values.flatMap(v=>Array.isArray(v)?v:[v]).filter(o=>o&&typeof o==='object'&&Array.isArray(o.data)&&Array.isArray(o.fields)&&o.fields.includes('最高指數'));
  const rows=[];
  for(const o of reports){
   const f=o.fields,hi=f.indexOf('最高指數'),lo=f.indexOf('最低指數'),cl=f.indexOf('收盤指數');
   for(const r of o.data)if(Array.isArray(r))rows.push([rocDate(r[0]),toNum(r[hi]),toNum(r[lo]),toNum(r[cl])]);
  }
  const out=cleanHL(rows);
  if(!out.length)throw Error('找不到證交所「發行量加權股價指數歷史資料」');
  return {rows:out,months:[...new Set(out.map(r=>r[0].slice(0,7)))]};
 }
 /* ---------- 位階：KD 的 K 值 (2026-12-19) ---------- */
 // rows [[date, high, low, close]] up to and including date. RSV over the last n rows (today included; fewer at the start),
 // K = prev × 2/3 + RSV ÷ 3 from K = 50 at the first row. Null unless date is the last row and KD_WARM rows come before it.
 function kdAt(rows,date,n){
  const upto=rows.filter(r=>r[0]<=date);
  if(!upto.length||upto.at(-1)[0]!==date||upto.length-1<KD_WARM)return null;
  let k=50,prevK=50,hi=null,lo=null,rsv=null;
  upto.forEach((r,i)=>{
   const w=upto.slice(Math.max(0,i-n+1),i+1);
   hi=Math.max(...w.map(x=>x[1]));lo=Math.min(...w.map(x=>x[2]));
   rsv=hi>lo?clamp((r[3]-lo)/(hi-lo)*100):50;prevK=k;k=clamp(prevK*2/3+rsv/3);
  });
  return {date,close:upto.at(-1)[3],hi,lo,rsv,prevK,k,count:upto.length};
 }
 const closeAsHL=rows=>rows.map(r=>[r[0],r[1],r[1],r[1]]);
 /* ---------- 美股交易日（2026-12-20，散戶用）---------- */
 // NYSE full-day closures by rule (weekends excluded separately). Unscheduled closures are not known here.
 const ymd=(y,m,d)=>new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10);
 const nthDow=(y,m,dow,n)=>ymd(y,m,1+(dow-new Date(Date.UTC(y,m-1,1)).getUTCDay()+7)%7+(n-1)*7);
 const lastDow=(y,m,dow)=>{const e=new Date(Date.UTC(y,m,0));return ymd(y,m,e.getUTCDate()-(e.getUTCDay()-dow+7)%7);};
 // Saturday → the Friday before, Sunday → the Monday after.
 const observed=(y,m,d)=>{const w=new Date(Date.UTC(y,m-1,d)).getUTCDay();return ymd(y,m,w===6?d-1:w===0?d+1:d);};
 function easter(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);return [Math.floor((h+l-7*m+114)/31),(h+l-7*m+114)%31+1];}
 const holidayCache=new Map();
 function usHolidays(y){
  if(holidayCache.has(y))return holidayCache.get(y);
  const [em,ed]=easter(y),ny=new Date(Date.UTC(y,0,1)).getUTCDay();
  // New Year on a Saturday is not moved back into December; on a Sunday it moves to Monday.
  const list=[ny===6?null:ny===0?ymd(y,1,2):ymd(y,1,1),nthDow(y,1,1,3),nthDow(y,2,1,3),ymd(y,em,ed-2),lastDow(y,5,1),y>=2022?observed(y,6,19):null,observed(y,7,4),nthDow(y,9,1,1),nthDow(y,11,4,4),observed(y,12,25)];
  const s=new Set(list.filter(Boolean));holidayCache.set(y,s);return s;
 }
 function isUsTradingDay(d){
  if(typeof d!=='string'||!DATE_RE.test(d))return false;
  const w=new Date(d+'T00:00:00Z').getUTCDay();return w!==0&&w!==6&&!usHolidays(+d.slice(0,4)).has(d);
 }
 // The last US trading day strictly before date (YYYY-MM-DD).
 function usTradingDayBefore(date){
  if(typeof date!=='string'||!DATE_RE.test(date))return null;
  let t=Date.parse(date+'T00:00:00Z');
  for(let i=0;i<15;i++){t-=864e5;const d=new Date(t).toISOString().slice(0,10);if(isUsTradingDay(d))return d;}
  return null;
 }
 // A time (ms or ISO text) → its date in New York.
 function usDate(t){
  const ms=typeof t==='number'?t:typeof t==='string'?Date.parse(t):NaN;if(!Number.isFinite(ms))return null;
  try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));}
  catch{return new Date(ms-5*3600e3).toISOString().slice(0,10);}
 }
 // The trading session a time belongs to: its New York date, or the last trading day before it on a weekend／holiday.
 function usSession(t){const d=usDate(t);return d?(isUsTradingDay(d)?d:usTradingDayBefore(d)):null;}
 /* CNN 恐懼與貪婪 graphdata response → {rows:[[US date, value]], close:[date, value]|null, session}.
    - fear_and_greed_historical.data: x at 00:00 UTC of its US date (other times read in New York time), y the value.
    - fear_and_greed.timestamp: the session it belongs to (usSession) is still moving, so its point is not kept as a close.
    - fear_and_greed.previous_close: the close of the trading day before that session; it replaces the array's value for that day
      (measured 12/16、12/17: the array ran about 5 above previous_close). Without a timestamp the array's last day counts as the session. */
 const fgNum=v=>{const x=typeof v==='string'&&v.trim()!==''?Number(v):v;return num(x)&&x>=0&&x<=100?Math.round(x*100)/100:null;};
 function parseFearGreed(j){
  const fg=j&&typeof j==='object'?j.fear_and_greed:null,hist=j&&typeof j==='object'?j.fear_and_greed_historical:null,data=hist&&Array.isArray(hist.data)?hist.data:[];
  const pts=[];
  for(const p of data){
   const x=p&&typeof p==='object'?Number(p.x):NaN,v=p&&fgNum(p.y);
   if(!Number.isFinite(x)||v==null)continue;
   const d=x%864e5===0?new Date(x).toISOString().slice(0,10):usDate(x);if(d)pts.push([d,v]);
  }
  const ts=fg&&fg.timestamp!=null?fg.timestamp:hist&&hist.timestamp!=null?hist.timestamp:null;
  const session=(ts!=null&&usSession(ts))||pts.map(r=>r[0]).sort().at(-1)||null;
  const map=new Map();for(const [d,v] of pts)if(!session||d<session)map.set(d,v);
  const pc=fg&&fgNum(fg.previous_close),cd=session?usTradingDayBefore(session):null,close=pc!=null&&cd?[cd,pc]:null;
  if(close)map.set(close[0],close[1]);
  if(!map.size)throw Error('回應裡沒有恐懼與貪婪指數');
  return {rows:[...map.entries()].sort((a,b)=>a[0].localeCompare(b[0])),close,session};
 }
 // Saved daily values + one parsed response: previous_close always wins its day; the array only adds days not saved yet.
 function mergeFearGreed(saved,parsed){
  const map=new Map(cleanRows(saved,1,true).filter(r=>r[1]<=100)),close=parsed&&parsed.close;
  for(const [d,v] of parsed&&Array.isArray(parsed.rows)?parsed.rows:[])if(!map.has(d)||(close&&close[0]===d))map.set(d,v);
  return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-FNG_KEEP);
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
 // 外資匯率視窗：今日匯率 x 與近 fxDays 日（fxWithToday 為 true 時含今日）的平均、母體標準差；天數不足回傳 null.
 function fxWindow(rows,date,x,p){
  const today=p.fxWithToday!==false,need=today?p.fxDays-1:p.fxDays,prev=lastBefore(rows,date,need);
  if(prev.length<need||!num(x))return null;
  const win=today?[...prev,x]:prev,mean=win.reduce((a,b)=>a+b,0)/win.length;
  return {mean,sd:Math.sqrt(win.reduce((a,b)=>a+(b-mean)**2,0)/win.length)};
 }
 const zOf=(x,w)=>w.sd>0?(x-w.mean)/w.sd:0;
 const onDate=(rows,date)=>{const r=rows.find(x=>x[0]===date);return r?r[1]:null;};
 /* opts: {index, amount, vix, fng, fx: [[date,value]], hl: [[date,high,low,close]], date, params,
          overrides:{inputs:{close,hi,lo,prevK,amount,avg,vix,fng,fx,fxMean,fxSd}, temps:{key:value}}}
    date defaults to the latest day with both index and amount (else the latest index or amount date). Inputs default to the series; any input or temperature can be
    overridden by hand. Returns temps {key:{value,source,note}} with source data|manual|fixed|vix|approx|prev|backup
    (prev＝沿用前一日、backup＝位階改用收盤價，都是備援值). */
 function compute(opts){
  const o=opts||{},p={...defaultParams(),...(o.params||{})},ov=o.overrides||{},oi=ov.inputs||{},ot=ov.temps||{};
  const index=cleanRows(o.index),amount=cleanRows(o.amount),vixRows=cleanRows(o.vix),fngRows=cleanRows(o.fng,1,true).filter(r=>r[1]<=100),fxRows=cleanRows(o.fx),hlRows=cleanHL(o.hl);
  // 2026-12-11: default to the latest day that has both the index close and the turnover (a finished trading day).
  // Before the exchange posts today's turnover, the index series can already hold today's intraday bar; using that day
  // left 量能 missing and 位階 on an intraday price. Without any common day, fall back to the latest date of either.
  const amountDays=new Set(amount.map(r=>r[0])),common=index.filter(r=>amountDays.has(r[0])).at(-1)?.[0];
  const latest=common||[index.at(-1)?.[0],amount.at(-1)?.[0]].filter(Boolean).sort().at(-1)||null;
  const date=o.date&&DATE_RE.test(o.date)?o.date:latest;
  const inputs={},src={},temps={},missing=[];
  const pick=(key,auto)=>{if(num(oi[key])){src[key]='manual';return oi[key];}src[key]=auto==null?null:'data';return auto;};
  // 位階 (2026-12-19): the K of KD over the index's daily high／low／close; else the same K from closes only (backup);
  // else the previous trading day's K (prev).
  const closeRows=closeAsHL(index);
  if(date){
   const viaHL=kdAt(hlRows,date,p.kdDays),viaClose=viaHL?null:kdAt(closeRows,date,p.kdDays),auto=viaHL||viaClose;
   inputs.kdMode=viaHL?'hl':viaClose?'close':null;
   inputs.close=pick('close',auto?auto.close:onDate(index,date));
   inputs.hi=pick('hi',auto?auto.hi:null);
   inputs.lo=pick('lo',auto?auto.lo:null);
   inputs.prevK=pick('prevK',auto?auto.prevK:null);
   inputs.kdCount=auto?auto.count:Math.max(hlRows.filter(r=>r[0]<=date).length,index.filter(r=>r[0]<=date).length);
   if(!auto){
    const pd=[...hlRows,...closeRows].map(r=>r[0]).filter(d=>d<date).sort().at(-1);
    const pk=pd&&(Date.parse(date)-Date.parse(pd))/864e5<=KD_MAX_AGE?kdAt(hlRows,pd,p.kdDays)||kdAt(closeRows,pd,p.kdDays):null;
    if(pk){inputs.kdPrevK=pk.k;inputs.kdPrevDate=pd;}
   }
   // 外資 (2026-12-17): z of today's NTD/USD close against the last fxDays closes (population SD; today in or out by fxWithToday).
   inputs.fx=pick('fx',onDate(fxRows,date));
   const w=fxWindow(fxRows,date,inputs.fx,p);
   inputs.fxMean=pick('fxMean',w?w.mean:null);
   inputs.fxSd=pick('fxSd',w?w.sd:null);
   inputs.fxCount=lastBefore(fxRows,date,p.fxDays).length+(num(inputs.fx)?1:0);
   // 量能: today's amount against the average of the volDays trading days before it (today not included).
   const prevA=lastBefore(amount,date,p.volDays);
   inputs.amount=pick('amount',onDate(amount,date));
   inputs.avg=pick('avg',prevA.length>=p.volDays?prevA.reduce((a,b)=>a+b,0)/p.volDays:null);
   // US day D closes at 05:00 Taiwan time on D+1, so a Taiwan date D uses the last US close before D.
   const v=vixRows.filter(r=>r[0]<date).at(-1);
   inputs.vix=pick('vix',v?v[1]:null);inputs.vixDate=src.vix==='data'?v[0]:null;
   // CNN 恐懼與貪婪: same rule — the last US close before D, if it is no older than FNG_MAX_AGE days. fngWant is the US trading
   // day D should use; a value from an earlier day is a fallback (prev).
   const g=fngRows.filter(r=>r[0]<date).at(-1),fresh=g&&(Date.parse(date)-Date.parse(g[0]))/864e5<=FNG_MAX_AGE;
   inputs.fng=pick('fng',fresh?g[1]:null);inputs.fngDate=src.fng==='data'?g[0]:null;inputs.fngWant=usTradingDayBefore(date);
  }
  const set=(k,value,source,note)=>{temps[k]=num(value)?{value:clamp(value),source,...(note?{note}:{})}:null;};
  if(num(inputs.close)&&num(inputs.hi)&&num(inputs.lo)&&inputs.hi>=inputs.lo&&num(inputs.prevK)){
   inputs.rsv=inputs.hi>inputs.lo?clamp((inputs.close-inputs.lo)/(inputs.hi-inputs.lo)*100):50;
   const backup=inputs.kdMode==='close'&&!(src.hi==='manual'&&src.lo==='manual');
   set('position',clamp(inputs.prevK)*2/3+inputs.rsv/3,backup?'backup':'data',backup?'缺最高／最低價，用收盤價計算':'');
  }else if(num(inputs.kdPrevK)&&src.close!=='manual')set('position',inputs.kdPrevK,'prev',`缺當天指數，沿用 ${+inputs.kdPrevDate.slice(5,7)}/${+inputs.kdPrevDate.slice(8)} 的 K`);
  else set('position',null);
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
  // 2026-12-17: 外資 = foreignFxA + foreignFxB × 匯率 z (暫定), ahead of the old 位階 approximation.
  const foreignFx=p.foreignFx===true;
  if(foreignFx){
   // Without today's rate (or its window) and no manual rate: the previous business day's z (source 'prev', a fallback),
   // if that day is no older than FX_MAX_AGE days; otherwise the fixed value.
   const prevDay=fxRows.filter(r=>r[0]<date).at(-1),prevW=prevDay&&(Date.parse(date)-Date.parse(prevDay[0]))/864e5<=FX_MAX_AGE?fxWindow(fxRows,prevDay[0],prevDay[1],p):null;
   if(num(inputs.fx)&&num(inputs.fxMean)&&num(inputs.fxSd)&&inputs.fxSd>=0){
    inputs.fxZ=zOf(inputs.fx,{mean:inputs.fxMean,sd:inputs.fxSd});
    set('foreign',p.foreignFxA+p.foreignFxB*inputs.fxZ,'data');
   }else if(prevW&&src.fx!=='manual'){
    inputs.fxZ=zOf(prevDay[1],prevW);inputs.fxZDate=prevDay[0];
    set('foreign',p.foreignFxA+p.foreignFxB*inputs.fxZ,'prev',`缺當天匯率，沿用 ${+prevDay[0].slice(5,7)}/${+prevDay[0].slice(8)} 的 z`);
   }else set('foreign',p.foreign,'fixed','缺新台幣匯率，用固定值');
  }else if(foreignPos)fromPos('foreign','foreignPosK','foreignPosC',p.foreign);
  // 2026-12-15: 散戶 = CNN 恐懼與貪婪指數 (0–100 as is); without it the fixed value.
  // 2026-12-20: a value older than the US trading day D should use is the saved one carried over (prev).
  const fng=p.retailFng===true;
  if(fng){
   const md=d=>`${+d.slice(5,7)}/${+d.slice(8)}`,old=src.fng==='data'&&inputs.fngWant&&inputs.fngDate<inputs.fngWant;
   if(num(inputs.fng)&&old)set('retail',inputs.fng,'prev',`缺 ${md(inputs.fngWant)} 收盤值，沿用 ${md(inputs.fngDate)} 的值`);
   else if(num(inputs.fng))set('retail',inputs.fng,src.fng==='manual'?'manual':'data');
   else set('retail',p.retail,'fixed','缺 CNN 恐懼與貪婪指數，用固定值');
  }
  for(const k of [...(fng?[]:['retail']),...(foreignFx||foreignPos?[]:['foreign'])]){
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
  for(const k of ['close','hi','lo','prevK','amount','avg','vix','fng','fx','fxMean','fxSd','retailRaw','foreignRaw'])inputs[k]=num(i[k])?i[k]:null;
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
 root.AllocCore={ACCURACY,FNG_CHECK,FOREIGN_OLD,FNG_MAX_AGE,FNG_KEEP,usDate,usSession,isUsTradingDay,usTradingDayBefore,parseFearGreed,mergeFearGreed,FX_MAX_AGE,KD_WARM,KD_MAX_AGE,KD_BACKUP_CHECK,kdBackupError,FALLBACK_SOURCES:['fixed','prev','backup'],KEYS,NAMES,BANDS,TOLERANCE,LOG_MAX,MIN_FIT,PARAM_NAMES,defaults,defaultParams,parseQuick,validate,validateParams,validateRecord,normalize,cleanRows,mergeRows,cleanHL,parseFmtqik,parseTaiexHL,kdAt,band,holdingOf,compute,makeRecord,errors,stats,fitSocial,fit,fitCount,FIT_INPUT,smooth,tempOf};
 if(typeof module!=='undefined')module.exports=root.AllocCore;
})(globalThis);
