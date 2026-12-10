/* 台股溫度 (details in the market overview card + settings block), 2026-12-09.
   Parameters and the calibration log live in market.alloc, so they follow local save, JSON backup and sync.
   Pasted TWSE data, the chosen date and manual overrides stay in this browser only. */
const ALLOC_LOCAL_KEY='portfolio_alloc_local';
const ALLOC_SOURCE={data:'資料',manual:'手動',fixed:'固定',vix:'VIX'};
const ALLOC_INPUTS=[['close','加權指數收盤',1],['hi','區間最高收盤',1],['lo','區間最低收盤',1],['amount','當日成交金額（億）',1e8],['avg','均量成交金額（億）',1e8],['vix','VIX',1]];
let allocLocal=readAllocLocal(),allocHelpOpen=false,allocMessage='',allocFit=null;
const allocOpen={data:false,calib:false};
function readAllocLocal(){
 try{const o=JSON.parse(localStorage.getItem(ALLOC_LOCAL_KEY)||'null');
  if(o&&typeof o==='object')return {paste:o.paste&&Array.isArray(o.paste.rows)?o.paste:null,date:typeof o.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.date)?o.date:null,ov:o.ov&&typeof o.ov==='object'&&!Array.isArray(o.ov)?o.ov:{}};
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
  vix:AllocCore.cleanRows(s.us?.vixCode&&h[s.us.vixCode]?h[s.us.vixCode].rows:[])
 };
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
 return AllocCore.compute({...series,params:allocSettings().params,date,raw:allocRawAt(date),...(ov?{overrides:ov}:{})});
}
function allocResult(){
 const series=allocSeries(),base=AllocCore.compute({...series,params:allocSettings().params,date:allocLocal.date});
 return base.date?allocComputeAt(base.date,series):base;
}
// Rebalancing looks at the average temperature of the last smoothDays trading days (up to the computed date).
function allocSmoothed(){
 const r=allocResult();if(!r.date)return null;
 const want=marketSettings.rebalance?.smoothDays||5,series=allocSeries();
 const dates=[...new Set([...series.index,...series.amount].map(x=>x[0]))].filter(d=>d<=r.date).sort().slice(-want);
 if(!dates.includes(r.date))dates.push(r.date);
 const days=dates.slice(-want).map(d=>({date:d,temp:AllocCore.tempOf(d===r.date?r.holding:allocComputeAt(d,series).holding)}));
 const sm=AllocCore.smooth(days.map(x=>x.temp));
 return sm?{...sm,want,days,date:r.date}:null;
}
// Smoothed 台股溫度 for the last n trading days (oldest → newest, last = today's value); feeds the 長期投入 hysteresis (2026-12-10).
function allocSmoothedHistory(n=20){
 const r=allocResult();if(!r.date)return [];
 const want=marketSettings.rebalance?.smoothDays||5,series=allocSeries();
 const before=[...new Set([...series.index,...series.amount].map(x=>x[0]))].filter(d=>d<r.date).sort().slice(-(n+want-2));
 const temps=[...before,r.date].map(d=>AllocCore.tempOf(d===r.date?r.holding:allocComputeAt(d,series).holding));
 const out=[];for(let i=0;i<temps.length;i++){if(i<want-1&&temps.length>=want)continue;const sm=AllocCore.smooth(temps.slice(Math.max(0,i-want+1),i+1));if(sm)out.push(sm.value);}
 return out;
}
function allocSaveSettings(mutate,note){
 const next=JSON.parse(JSON.stringify(marketSettings));next.alloc=JSON.parse(JSON.stringify(allocSettings()));
 mutate(next.alloc);
 MarketCore.validate(next);marketSettings=next;save();
 if(note!==undefined)allocMessage=note;
}
/* ---------- gauges ---------- */
function allocRingSvg(holding){
 const on=allocNum(holding)?Math.round(holding):0;
 const ticks=Array.from({length:100},(_,i)=>{const a=(i*3.6-90)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return `<line x1="${(120+97*c).toFixed(1)}" y1="${(120+97*s).toFixed(1)}" x2="${(120+111*c).toFixed(1)}" y2="${(120+111*s).toFixed(1)}"${i<on?' class="is-on"':''}/>`;}).join('');
 return `<svg class="alloc-ring" viewBox="0 0 240 240" aria-hidden="true">${ticks}</svg>`;
}
function allocGaugeSvg(v){
 const pt=(val,r)=>{const a=Math.PI*(1-val/100);return [(60+r*Math.cos(a)).toFixed(1),(58-r*Math.sin(a)).toFixed(1)];};
 const ok=allocNum(v),[x,y]=pt(ok?v:0,46),[nx,ny]=pt(ok?v:0,34);
 const ticks=[0,25,50,75,100].map(t=>{const [a,b]=pt(t,46),[c,d]=pt(t,39);return `<line class="alloc-g-tick" x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`;}).join('');
 return `<svg class="alloc-gauge-svg" viewBox="0 0 120 66" aria-hidden="true"><path class="alloc-g-track" d="M14 58 A46 46 0 0 1 106 58"/>${ok&&v>0?`<path class="alloc-g-value" d="M14 58 A46 46 0 0 1 ${x} ${y}"/>`:''}${ticks}${ok?`<line class="alloc-g-needle" x1="60" y1="58" x2="${nx}" y2="${ny}"/><circle class="alloc-g-hub" cx="60" cy="58" r="4"/>`:''}</svg>`;
}
function allocGaugesHtml(r){
 return `<div class="alloc-gauges">${AllocCore.KEYS.map(k=>{const t=r.temps[k];
  return `<button type="button" class="alloc-gauge${t?'':' is-missing'}" data-key="${k}" onclick="allocFocusOverride('${k}')" aria-label="${AllocCore.NAMES[k]} ${t?t.value.toFixed(1):'無資料'}，按一下手動修改">${allocGaugeSvg(t&&t.value)}<b>${t?t.value.toFixed(1):'—'}</b><span>${AllocCore.NAMES[k]}</span><small class="alloc-src is-${t?t.source:'none'}"${t?.note?` title="${safeText(t.note)}"`:''}>${t?ALLOC_SOURCE[t.source]+(t.note?'＊':''):'缺資料'}</small></button>`;}).join('')}</div>`;
}
/* ---------- card ---------- */
function allocHelpHtml(p){
 // 2026-12-10 第 1 批：plain words first (shared with the glossary), the formulas under 「進階：怎麼算」.
 const g=typeof GLOSSARY!=='undefined'?GLOSSARY:{};
 const line=k=>g[k]?`<li><b>${g[k].term.replace(/（.*）/,'')}</b>：${g[k].short}</li>`:'';
 return `<div class="muted alloc-help" id="allocHelp" ${allocHelpOpen?'':'hidden'}><p>五項指標各自換算成 0（冷）到 100（熱），平均起來就是台股溫度。越熱，溫度換算的持股比例越低（50–100%）。</p><ul class="alloc-plain">${['retail','foreign','posIndex','social','volume','source'].map(line).join('')}</ul><details class="alloc-advanced"><summary>進階：怎麼算</summary><p>持股% ＝ 100 − 五項溫度平均 ÷ 2（五項等權重，溫度 0–100，持股 50–100%）。</p><p>位階：加權指數今日收盤在近 ${p.posDays} 個交易日（含今日）收盤高低之間的位置。量能：${p.volK} ×（當日成交金額 ÷ 近 ${p.volDays} 日平均，含今日）${p.volC<0?'−':'＋'} ${Math.abs(p.volC)}；成交金額用證交所「市場成交資訊」口徑（含 ETF 等）。社交：${allocNum(p.socialA)?`${p.socialA} − ${p.socialB} × VIX`:'尚未校準，用固定值'}。散戶＝${allocNum(p.retailA)?`${p.retailA} ＋ ${p.retailB} × 融資變化百分位`:'尚未校準，用固定值'}；外資＝${allocNum(p.foreignA)?`${p.foreignA} ＋ ${p.foreignB} × 外資動向百分位`:'尚未校準，用固定值'}（百分位來自風控溫度的資料）。持股建議看的是近幾日的平均溫度，在設定頁調整。</p></details><p>這是用公開市場資料算出的近似估計，有誤差（校準紀錄會顯示平均誤差）；盤中讀數和收盤資料也會有落差。只供參考，不是投資建議。</p></div>`;
}
// The 台股溫度 details shown inside the market overview card (2026-12-09 layout).
function allocDetailHtml(){
 const r=allocResult(),p=r.params,alloc=allocSettings(),st=AllocCore.stats(alloc.log);
 const head=`<div class="ov-detail-head"><h3>五項溫度<button class="icon-action" data-icon="info" title="計算說明" aria-label="計算說明" aria-expanded="${allocHelpOpen}" aria-controls="allocHelp" onclick="allocToggleHelp()">${typeof actionIcon==='function'?actionIcon('info'):'ⓘ'}</button></h3></div>`;
 const notes=[];
 if(r.missing.length)notes.push('缺 '+r.missing.map(k=>AllocCore.NAMES[k]).join('、')+'：讀取市場資料，或在「計算資料」貼上證交所資料');
 if(r.date&&r.latest&&r.date!==r.latest)notes.push(`使用指定日期 ${allocMD(r.date)}`);
 if(r.date&&allocLocal.ov[r.date])notes.push('含手動值');
 const avg=r.missing.length?null:AllocCore.KEYS.reduce((a,k)=>a+r.values[k],0)/5;
 return `<div class="alloc-detail" id="allocCard">${head}${allocHelpHtml(p)}
  <div class="alloc-main"><div class="alloc-dial">${allocRingSvg(r.holding)}<div class="alloc-dial-text"><small>溫度換算持股</small><b>${allocF1(r.holding)}<i>%</i></b><span>${avg==null?'資料不足':'溫度 '+allocF1(avg)+(typeof riskLevel==='function'?'・'+riskLevel(avg).name:'')}</span></div></div>
   <div class="alloc-side"><dl class="alloc-facts"><div><dt>資料日期</dt><dd>${allocMD(r.date)}</dd></div><div><dt>校準紀錄</dt><dd>${st.n?`${st.n} 筆・平均誤差 ${allocF1(st.holdingMae)}`:'尚無'}</dd></div></dl>${allocGaugesHtml(r)}</div></div>
  ${notes.length?`<p class="temp-notes">${notes.map(safeText).join('・')}</p>`:''}
  ${allocMessage?`<p class="status-note alloc-message" role="status">${safeText(allocMessage)}</p>`:''}
  ${allocDataHtml(r)}
  ${allocCalibHtml(r,alloc,st)}
 </div>`;
}
function allocToggleHelp(){allocHelpOpen=!allocHelpOpen;renderMarketPage();}
function allocRerender(){const y=window.scrollY;renderMarketPage();window.scrollTo(0,y);}
/* ---------- data and overrides ---------- */
const allocMonthUrl=offset=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()+offset);return `https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}01&response=json`;};
function allocDataHtml(r){
 const ov=(r.date&&allocLocal.ov[r.date])||{inputs:{},temps:{}},i=r.inputs,p=r.params;
 const auto={close:i.close,hi:i.hi,lo:i.lo,amount:i.amount,avg:i.avg,vix:i.vix};
 // Placeholders show the value from data, so an empty box means "use the data".
 const field=([k,label,unit])=>{const manual=ov.inputs?.[k],base=r.sources[k]==='manual'?null:auto[k];
  const ph=allocNum(base)?(unit>1?(base/unit).toFixed(1):(+base.toFixed(2)).toString()):'無資料';
  return `<label>${label}${k==='hi'||k==='lo'?`（${p.posDays} 日）`:k==='avg'?`（${p.volDays} 日）`:''}<input id="allocIn_${k}" type="number" step="any" inputmode="decimal" placeholder="${ph}" value="${allocNum(manual)?(unit>1?manual/unit:manual):''}"></label>`;};
 const tempField=k=>`<label>${AllocCore.NAMES[k]}<input id="allocT_${k}" type="number" step="any" min="0" max="100" inputmode="decimal" placeholder="${allocF1(r.temps[k]?.value)}" value="${allocNum(ov.temps?.[k])?ov.temps[k]:''}"></label>`;
 const paste=allocLocal.paste;
 const vixNote=i.vixDate?`VIX 取 ${allocMD(i.vixDate)} 美股收盤`:r.sources.vix==='manual'?'VIX 為手動值':'沒有 VIX 資料（設定頁填 VIX 代號，或手動輸入）';
 return `<details class="alloc-details" id="allocData" ${allocOpen.data?'open':''} ontoggle="allocOpen.data=this.open"><summary>計算資料・${allocMD(r.date)}${r.date&&allocLocal.ov[r.date]?'・含手動值':''}</summary>
  <div class="alloc-date"><label>計算日期<input id="allocDate" type="date" value="${allocLocal.date||''}" onchange="allocSetDate(this.value)"></label><span class="muted">空白＝最新資料日（${allocMD(r.latest)}）</span></div>
  <form class="alloc-form" onsubmit="event.preventDefault();allocApplyOverrides()">
   <fieldset><legend>市場數值<span class="muted">空白＝用資料</span></legend><div class="alloc-grid">${ALLOC_INPUTS.map(field).join('')}</div><p class="muted alloc-line">${safeText(vixNote)}${allocNum(i.ratio)?`・量比 ${i.ratio.toFixed(3)}`:''}</p></fieldset>
   <fieldset><legend>直接指定溫度<span class="muted">空白＝依公式</span></legend><div class="alloc-grid">${AllocCore.KEYS.map(tempField).join('')}</div></fieldset>
   <div class="setup-actions"><button class="btn primary" type="submit">套用手動值</button><button class="text-btn" type="button" onclick="allocClearOverrides()" ${r.date&&allocLocal.ov[r.date]?'':'disabled'}>清除手動值</button></div>
  </form>
  <div class="alloc-paste"><h3>貼上證交所資料<button class="icon-action" data-icon="info" title="開啟本月與上月的「市場成交資訊」，全選複製後一起貼進來（量能需要約 20 個交易日）。只存在這台裝置。" aria-label="說明">${typeof actionIcon==='function'?actionIcon('info'):'ⓘ'}</button></h3>
   <div class="alloc-links"><a class="text-btn" href="${allocMonthUrl(0)}" target="_blank" rel="noopener noreferrer">開啟本月</a><a class="text-btn" href="${allocMonthUrl(-1)}" target="_blank" rel="noopener noreferrer">開啟上月</a></div>
   <textarea id="allocPaste" rows="3" spellcheck="false" placeholder='{"stat":"OK","fields":["日期","成交股數","成交金額",…'></textarea>
   <div class="setup-actions"><button class="btn" type="button" onclick="allocReadPaste()">讀取</button>${paste?`<button class="text-btn" type="button" onclick="allocClearPaste()">清除貼上的資料</button>`:''}</div>
   <p class="muted alloc-line">${paste?`已貼上 ${paste.months.join('、')}，共 ${paste.rows.length} 天（優先於服務資料）`:'尚未貼上；目前使用市場服務的資料。'}</p></div>
 </details>`;
}
function allocSetDate(v){allocLocal.date=v||null;writeAllocLocal();allocOpen.data=true;allocRerender();}
function allocFocusOverride(k){allocOpen.data=true;allocRerender();const el=document.getElementById('allocT_'+k);if(el){el.scrollIntoView({block:'center'});el.focus();}}
function allocApplyOverrides(){
 const r=allocResult();if(!r.date){allocMessage='沒有資料日期：先在「計算日期」選一天。';allocOpen.data=true;allocRerender();return;}
 const val=id=>{const s=document.getElementById(id)?.value.trim();return s===''||s==null?null:Number(s);};
 const inputs={},temps={};
 try{
  for(const [k,label,unit] of ALLOC_INPUTS){const v=val('allocIn_'+k);if(v==null)continue;if(!Number.isFinite(v)||v<0)throw Error(label+'需為不小於 0 的數字');inputs[k]=v*unit;}
  for(const k of AllocCore.KEYS){const v=val('allocT_'+k);if(v==null)continue;if(!Number.isFinite(v)||v<0||v>100)throw Error(AllocCore.NAMES[k]+'需為 0–100');temps[k]=v;}
 }catch(e){allocMessage='✗ '+e.message;allocOpen.data=true;allocRerender();return;}
 if(Object.keys(inputs).length||Object.keys(temps).length)allocLocal.ov[r.date]={inputs,temps};else delete allocLocal.ov[r.date];
 writeAllocLocal();allocMessage=allocLocal.ov[r.date]?`已套用 ${allocMD(r.date)} 的手動值（只存在這台裝置）。`:'';allocOpen.data=true;allocRerender();
}
function allocClearOverrides(){const r=allocResult();if(r.date)delete allocLocal.ov[r.date];writeAllocLocal();allocMessage='已清除手動值。';allocOpen.data=true;allocRerender();}
function allocReadPaste(){
 const text=document.getElementById('allocPaste')?.value||'';
 try{
  const p=AllocCore.parseFmtqik(text),map=new Map((allocLocal.paste?.rows||[]).map(r=>[r[0],r]));
  for(const r of p.rows)map.set(r[0],r);
  const rows=[...map.values()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-80);
  allocLocal.paste={rows,months:[...new Set(rows.map(r=>r[0].slice(0,7)))],savedAt:new Date().toISOString()};
  writeAllocLocal();allocMessage=`已讀取 ${p.months.join('、')}，${p.rows.length} 天。`;
 }catch(e){allocMessage='✗ '+e.message;}
 allocOpen.data=true;allocRerender();
}
function allocClearPaste(){allocLocal.paste=null;writeAllocLocal();allocMessage='已清除貼上的資料。';allocOpen.data=true;allocRerender();}
/* ---------- calibration log ---------- */
const ALLOC_APP_KEYS=[...AllocCore.KEYS,'holding'];
const ALLOC_SHORT={retail:'散戶',foreign:'外資',position:'位階',social:'社交',volume:'量能',holding:'持股'};
function allocNowLocal(){const d=new Date(),z=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;}
function allocCalibHtml(r,alloc,st){
 const per=AllocCore.KEYS.map(k=>{const s=st.per[k];return `<span class="alloc-chip${st.worst===k?' is-worst':''}">${ALLOC_SHORT[k]} ${s?allocSigned(s.mean):'—'}${st.worst===k?'<em>優先改這項</em>':''}</span>`;}).join('');
 const rows=alloc.log.map((x,i)=>({x,i})).reverse().map(({x,i})=>{const e=AllocCore.errors(x),over=allocNum(e.holding)&&Math.abs(e.holding)>AllocCore.TOLERANCE;
  return `<tr class="${over?'is-over':''}"><th scope="row">${safeText(x.at.replace('T',' ').slice(5,16).replace('-','/'))}${x.date&&x.date!==x.at.slice(0,10)?`<small>資料 ${allocMD(x.date)}</small>`:''}</th>${ALLOC_APP_KEYS.map(k=>`<td><span>${allocF1(x.app[k])}</span><span class="muted">${allocF1(x.tool[k])}</span><small class="${allocNum(e[k])&&Math.abs(e[k])>(k==='holding'?AllocCore.TOLERANCE:10)?'is-bad':''}">${allocSigned(e[k])}</small></td>`).join('')}<td><button class="icon-action" title="刪除這筆" aria-label="刪除這筆校準紀錄" onclick="allocDeleteRecord(${i})">${typeof actionIcon==='function'?actionIcon('trash'):'✕'}</button></td></tr>`;}).join('');
 const FIT_LABEL={social:['社交','VIX','−'],foreign:['外資','外資動向','＋'],retail:['散戶','融資變化','＋']};
 const fitBtns=Object.keys(FIT_LABEL).map(k=>{const n=AllocCore.fitCount(alloc.log,k),ok=n>=AllocCore.MIN_FIT;return `<button class="btn" type="button" onclick="allocRunFit('${k}')" ${ok?'':'disabled'} title="${ok?`用紀錄的${FIT_LABEL[k][1]}與 app ${FIT_LABEL[k][0]}讀數做最小平方法`:`需要 ${AllocCore.MIN_FIT} 筆以上含${FIT_LABEL[k][1]}的紀錄`}">擬合${FIT_LABEL[k][0]}<small>${n}／${AllocCore.MIN_FIT}</small></button>`;}).join('');
 const fl=allocFit&&FIT_LABEL[allocFit.key];
 const fitHtml=allocFit?`<div class="alloc-fit-result" role="status"><p>擬合結果（${allocFit.n} 筆）：${fl[0]} ＝ ${allocFit.a.toFixed(2)} ${fl[2]} ${Math.abs(allocFit.b).toFixed(3)} × ${fl[1]}，R² ${allocFit.r2.toFixed(2)}，${fl[0]}平均誤差 ${allocFit.mae.toFixed(1)}${st.per[allocFit.key]?`（目前 ${st.per[allocFit.key].mae.toFixed(1)}）`:''}</p><div class="setup-actions"><button class="btn primary" type="button" onclick="allocApplyFit()">套用</button><button class="text-btn" type="button" onclick="allocFit=null;allocRerender()">取消</button></div></div>`:'';
 return `<details class="alloc-details" id="allocCalib" ${allocOpen.calib?'open':''} ontoggle="allocOpen.calib=this.open"><summary>校準紀錄・${st.n} 筆${st.over?`・<span class="alloc-over">${st.over} 筆超過 ±${AllocCore.TOLERANCE}</span>`:''}</summary>
  <form class="alloc-form alloc-add" onsubmit="event.preventDefault();allocAddRecord()"><p class="muted alloc-line">填入 app 當下的讀數，工具的計算值會一起存下。</p>
   <div class="alloc-grid alloc-grid-add"><label>時間<input id="allocAt" type="datetime-local" value="${allocNowLocal()}"></label>${ALLOC_APP_KEYS.map(k=>`<label>${ALLOC_SHORT[k]}${k==='holding'?' %':''}<input id="allocApp_${k}" type="number" step="any" min="0" max="100" inputmode="decimal" required></label>`).join('')}</div>
   <div class="setup-actions"><button class="btn primary" type="submit">新增紀錄</button><span class="muted">工具：${ALLOC_APP_KEYS.map(k=>`${ALLOC_SHORT[k]} ${allocF1(k==='holding'?r.holding:r.values[k])}`).join('・')}</span></div></form>
  ${st.n?`<div class="alloc-stats"><div><small>平均絕對誤差</small><b>${allocF1(st.holdingMae)}</b></div><div><small>最大誤差</small><b>${allocSigned(st.holdingMax)}</b></div><div><small>超過 ±${AllocCore.TOLERANCE}</small><b>${st.over} 筆</b></div></div>
  <p class="alloc-per"><span class="muted">各項平均誤差（工具 − app）</span>${per}</p>`:''}
  <div class="setup-actions alloc-fit"><span class="muted">用紀錄擬合：</span>${fitBtns}</div>${fitHtml}
  ${st.n?`<div class="alloc-table-wrap"><table class="alloc-table"><thead><tr><th scope="col">時間</th>${ALLOC_APP_KEYS.map(k=>`<th scope="col">${ALLOC_SHORT[k]}</th>`).join('')}<th scope="col" aria-label="操作"></th></tr></thead><tbody>${rows}</tbody></table><p class="muted alloc-line">每格：app／工具／誤差；持股誤差超過 ±${AllocCore.TOLERANCE} 整列標紅。</p></div>`:''}
 </details>`;
}
function allocAddRecord(){
 const r=allocResult(),app={};
 try{
  for(const k of ALLOC_APP_KEYS){const s=document.getElementById('allocApp_'+k).value.trim(),v=Number(s);if(s===''||!Number.isFinite(v)||v<0||v>100)throw Error(ALLOC_SHORT[k]+'需為 0–100');app[k]=v;}
  const at=document.getElementById('allocAt').value||allocNowLocal();
  const rec=AllocCore.makeRecord({at,date:r.date,app,result:r});
  allocSaveSettings(a=>{a.log.push(rec);if(a.log.length>AllocCore.LOG_MAX)a.log.splice(0,a.log.length-AllocCore.LOG_MAX);},`已新增：持股誤差 ${allocSigned(AllocCore.errors(rec).holding)}。`);
 }catch(e){allocMessage='✗ '+e.message;}
 allocOpen.calib=true;allocRerender();
}
function allocDeleteRecord(i){
 const x=allocSettings().log[i];if(!x||!confirm(`刪除 ${x.at.replace('T',' ')} 的校準紀錄？`))return;
 try{allocSaveSettings(a=>{a.log.splice(i,1);},'已刪除一筆校準紀錄。');}catch(e){allocMessage='✗ '+e.message;}
 allocOpen.calib=true;allocRerender();
}
function allocRunFit(key='social'){allocFit=AllocCore.fit(allocSettings().log,key);allocOpen.calib=true;allocRerender();}
function allocApplyFit(){
 if(!allocFit)return;const {a,b}=allocFit;
 const k=allocFit.key||'social',name={social:'社交',foreign:'外資',retail:'散戶'}[k];
 try{allocSaveSettings(x=>{x.params[k+'A']=Math.round(a*100)/100;x.params[k+'B']=Math.round(b*1000)/1000;},`已套用擬合的${name}參數。`);allocFit=null;}catch(e){allocMessage='✗ '+e.message;}
 allocOpen.calib=true;allocRerender();
}
/* ---------- settings block ---------- */
function allocSettingsHtml(){
 const p=allocSettings().params,n=k=>p[k]==null?'':p[k];
 const f=(k,label,attrs='step="any"')=>`<label>${label}<input id="allocP_${k}" type="number" ${attrs} value="${n(k)}"></label>`;
 return `<section class="setting-block" id="allocBlock"><h3>台股溫度</h3><p class="muted">台股溫度是用公開市場資料算出的近似估計，有誤差；校準紀錄（市場分頁的卡片裡）會顯示目前的平均誤差。一般使用不需要調整這些參數。</p>
 <form class="market-settings-form alloc-settings" onsubmit="event.preventDefault();allocSaveParams()">
  ${f('posDays','位階天數（含今日）','min="2" max="250" step="1"')}${f('volDays','量能均量天數（含今日）','min="2" max="250" step="1"')}
  ${f('volK','量能係數 k')}${f('volC','量能常數 c')}
  ${f('socialA','社交 a（留空＝未校準）')}${f('socialB','社交 b（留空＝未校準）')}
  ${f('socialFixed','社交固定值（未校準時）','min="0" max="100" step="any"')}${f('retail','散戶固定值（未校準時）','min="0" max="100" step="any"')}${f('foreign','外資固定值（未校準時）','min="0" max="100" step="any"')}
  ${f('retailA','散戶 a（＋ b × 融資變化，留空＝未校準）')}${f('retailB','散戶 b')}${f('foreignA','外資 a（＋ b × 外資動向，留空＝未校準）')}${f('foreignB','外資 b')}
  <div class="setup-actions"><button class="btn primary" type="submit">儲存參數</button><button class="text-btn" type="button" onclick="allocResetParams()">恢復預設參數</button></div><p id="allocParamsStatus" class="status-note" role="status"></p></form></section>`;
}
function allocSaveParams(){
 const status=document.getElementById('allocParamsStatus'),val=k=>{const s=document.getElementById('allocP_'+k).value.trim();return s===''?null:Number(s);};
 try{
  const next={...allocSettings().params};
  for(const k of Object.keys(AllocCore.defaultParams())){const v=val(k);if(v===null&&!/[AB]$/.test(k))throw Error(AllocCore.PARAM_NAMES[k]+'不能空白');next[k]=v;}
  AllocCore.validateParams(next);
  allocSaveSettings(a=>{a.params=next;},'');renderMarketSettings();renderMarketPage();
  document.getElementById('allocParamsStatus').textContent='已儲存。';
 }catch(e){status.textContent='✗ '+e.message;}
}
function allocResetParams(){
 if(!confirm('恢復預設的台股溫度參數？校準紀錄不變。'))return;
 allocSaveSettings(a=>{a.params=AllocCore.defaultParams();},'');renderMarketSettings();renderMarketPage();
}
// Demo mode blocks editing (interface.js wraps these at DOMContentLoaded).
if(typeof PRIVACY_GUARDED!=='undefined')PRIVACY_GUARDED.push('allocAddRecord','allocDeleteRecord','allocApplyFit','allocSaveParams','allocResetParams');
