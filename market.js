/* Market page: position bands and labels from the user's own market data service.
   Connection (URL + token) and market data stay in this browser; only settings sync. */
const MARKET_CONN_KEY='portfolio_market_connection',MARKET_CACHE_KEY='portfolio_market_cache',MARKET_SIG_KEY='portfolio_market_watch_sig';
const MARKET_URL_RE=/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
function readMarketConnection(){try{const o=JSON.parse(localStorage.getItem(MARKET_CONN_KEY)||'null');return o&&MARKET_URL_RE.test(o.url)&&/^[a-f0-9]{64}$/.test(o.token)?o:null;}catch{return null;}}
function readMarketCache(){try{const o=JSON.parse(localStorage.getItem(MARKET_CACHE_KEY)||'null');return o?MarketCore.validateCache(o):null;}catch{return null;}}
let marketGroup='all',marketShowHidden=false,marketAddOpen=false,marketGroupsOpen=false,marketWatchNote='',marketConnNote='',marketFormOpen=false,marketConnection=readMarketConnection(),marketCache=readMarketCache(),marketSort='position',marketBusy=false,marketMessage='';
async function callMarketService(method,extra={},connection=marketConnection,timeout=30000){
 if(!connection)throw Error('尚未設定市場資料來源');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const response=await fetch(connection.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',cache:'no-store',signal:controller.signal,body:JSON.stringify({token:connection.token,method,...extra})});
  if(!response.ok)throw Error('市場服務 HTTP '+response.status);
  const result=await response.json();
  if(!result.ok)throw Error(result.error||'市場服務回傳錯誤');
  if(['info','getMarket'].includes(method)&&(result.service!=='stock-tracker-market'||result.api!==1))throw Error('這不是 StockTracker 市場資料服務');
  if(['info','getMarket'].includes(method))noteServiceCode(result,connection);
  return result;
 }catch(e){if(e.name==='AbortError')throw Error('市場服務連線逾時，請稍後再試');throw e;}finally{clearTimeout(timer);}
}
/* 市場服務程式版本（2026-12-11）：Code.gs 的 MARKET_CODE 由 node build-cloud.cjs 依程式內容自動蓋章，同時寫進下面的
   MARKET_CODE_LATEST。擁有者的 info／getMarket 回覆帶 code；不一樣（或沒帶＝12/11 以前的程式）→ 設定頁與市場工具列提示重新部署。
   只記在這台裝置（localStorage），唯讀連線不檢查（對方不能部署）。 */
const MARKET_CODE_LATEST='8b88aa30fe';
const MARKET_CODE_KEY='portfolio_market_code';
function noteServiceCode(result,connection){
 if(!result||!connection||connection.role==='guest'||result.role==='guest')return;
 try{localStorage.setItem(MARKET_CODE_KEY,JSON.stringify({code:typeof result.code==='string'?result.code:'',url:connection.url,at:new Date().toISOString()}));}catch(e){}
 setTimeout(paintServiceCodeNotice);
}
/* 2026-12-17：服務程式需要更新時，每一頁上方都有一條提示（可「明天再提醒」），設定分頁加紅點。
   開頁時若超過一天沒檢查過，背景問一次服務版本（只對自己的服務；唯讀連線不檢查）。 */
const MARKET_CODE_SNOOZE_KEY='portfolio_market_code_snooze';
function serviceCodeSnoozed(){try{return Date.now()<Number(localStorage.getItem(MARKET_CODE_SNOOZE_KEY)||0);}catch{return false;}}
function snoozeServiceCode(){try{localStorage.setItem(MARKET_CODE_SNOOZE_KEY,String(Date.now()+864e5));}catch{}paintServiceCodeNotice();}
function paintServiceCodeNotice(){
 const old=serviceCodeState()==='old'&&!globalThis.demoMode;
 const nav=document.querySelector('.app-nav'),btn=nav?.querySelector('button[data-page="settings"]');
 if(btn){btn.classList.toggle('has-dot',old);btn.title=old?'市場服務程式需要更新':'';if(old)btn.setAttribute('aria-label','設定（市場服務程式需要更新）');else btn.removeAttribute('aria-label');}
 let b=document.getElementById('serviceCodeBanner');
 if(!old||serviceCodeSnoozed()){b?.remove();return;}
 if(b||!nav)return;
 b=document.createElement('div');b.id='serviceCodeBanner';b.className='histbanner show service-code-banner';b.setAttribute('role','status');
 b.innerHTML='<span><b>市場服務程式需要更新</b>　把新程式貼回原本的專案、發布新版本，約 2 分鐘；網址與驗證碼不變。</span><span class="banner-actions"><button class="btn primary" type="button" onclick="focusSetting(\'marketPanel\');setTimeout(openMarketRedeploy,60)">看更新步驟</button><button class="text-btn" type="button" onclick="snoozeServiceCode()">明天再提醒</button></span>';
 nav.after(b);
}
async function autoCheckServiceCode(){
 if(!marketConnection||isMarketGuest()||globalThis.demoMode)return;
 let v=null;try{v=JSON.parse(localStorage.getItem(MARKET_CODE_KEY)||'null');}catch{}
 const fresh=v&&v.url===marketConnection.url&&Date.now()-Date.parse(v.at||0)<864e5;
 if(fresh)return;
 try{await callMarketService('info');}catch(e){}
 paintServiceCodeNotice();if(typeof renderMarketSettings==='function')renderMarketSettings();
}
// 'latest' | 'old' | 'unknown' (not checked for this service yet) | null (not connected, or a read-only connection)
function serviceCodeState(){
 if(!marketConnection||isMarketGuest())return null;
 let v=null;try{v=JSON.parse(localStorage.getItem(MARKET_CODE_KEY)||'null');}catch(e){}
 if(!v||v.url!==marketConnection.url)return 'unknown';
 return v.code&&v.code===MARKET_CODE_LATEST?'latest':'old';
}
let serviceCodeNote='';
async function checkMarketServiceCode(){
 serviceCodeNote='檢查中…';renderMarketSettings();
 try{await callMarketService('info');serviceCodeNote=serviceCodeState()==='latest'?'✓ 已是最新版。':'';}
 catch(e){serviceCodeNote='✗ '+e.message;}
 renderMarketSettings();renderMarketPage();
}
function serviceCodeHtml(){
 const st=serviceCodeState();if(!st)return '';
 const again=`<button class="text-btn link-btn" type="button" onclick="checkMarketServiceCode()">重新檢查</button>`;
 const note=serviceCodeNote?`<span class="service-code-note" role="status">${safeText(serviceCodeNote)}</span>`:'';
 if(st==='latest')return `<span class="service-code is-ok set-chip is-ok">${icon('code')}<span>服務程式：最新版 ✓</span></span>${note}`;
 if(st==='unknown')return `<span class="service-code set-chip">${icon('code')}<span>服務程式：還沒檢查</span></span>${again}${note}`;
 return `<span class="set-chip is-warn">${icon('alert')}<span>需要更新服務程式</span></span>`;
}
// 2026-12-11 設定頁改版：不是最新版時，步驟放在狀態列下面（整行寬）。
function serviceCodeWarnHtml(){
 if(serviceCodeState()!=='old')return '';
 const again=`<button class="text-btn link-btn" type="button" onclick="checkMarketServiceCode()">重新檢查</button>`;
 const note=serviceCodeNote?`<span class="service-code-note" role="status">${safeText(serviceCodeNote)}</span>`:'';
 return `<div class="service-code is-warn" role="note"><p><b>服務程式不是最新版，要更新一次</b>${again}${note}</p><p class="muted">把新程式貼回原本的專案、發布新版本即可，約 2 分鐘；網址、驗證碼、唯讀連線碼都不變。</p><div class="setup-actions"><button class="btn primary" type="button" onclick="openMarketRedeploy()">看更新步驟</button></div></div>`;
}
function openMarketRedeploy(){const row=document.getElementById('marketRedeployRow');if(row){row.open=true;row.scrollIntoView({block:'nearest'});}
}
function marketWatchlist(){return MarketCore.watchlist(data,marketSettings);}
// Sends the watchlist only when it changed since the last send; returns true when it did.
const isMarketGuest=()=>marketConnection?.role==='guest';
// Indices are marked so the service can share their history with family (guest) codes; holdings never are.
function sharedRole(code){const s=marketSettings;return code===s.indexCode?'tw':code===s.us?.indexCode?'us':code===s.us?.vixCode?'vix':null;}
async function syncMarketWatchlist(list=marketWatchlist()){
 if(isMarketGuest())return false;
 const items=list.map(({code,market})=>{const role=sharedRole(code);return role?{code,market,role}:{code,market};});
 const sig=MarketCore.signature(list)+'|'+JSON.stringify(items.filter(i=>i.role).map(i=>[i.code,i.role]));
 let stored='';try{stored=localStorage.getItem(MARKET_SIG_KEY)||'';}catch{}
 if(sig===stored)return false;
 await callMarketService('setWatchlist',{items});
 try{localStorage.setItem(MARKET_SIG_KEY,sig);}catch{}
 return true;
}
/* Quotes come from the market service only (2026-12-11; the old self-hosted Sheet quote service was removed).
   Owner: the service's GOOGLEFINANCE sheet (Yahoo／證交所 fallback; codes it cannot price come back close:true).
   Read-only code: the owner's service looks this device's codes up on Yahoo, at most GUEST_QUOTE_MAX per request. */
const GUEST_QUOTE_MAX=30;   // same limit as market-service/Code.gs
const guestQuoteItems=()=>marketWatchlist().filter(i=>i.source==='holding'&&(i.market==='TW'||i.market==='US')).map(({code,market})=>({code,market}));
async function fetchMarketQuotes(){
 let extra={},over=[];
 if(isMarketGuest()){
  // Family code: send this device's own codes; the service looks them up on Yahoo and stores nothing.
  const all=guestQuoteItems(),items=all.slice(0,GUEST_QUOTE_MAX);over=all.slice(GUEST_QUOTE_MAX).map(i=>i.code);
  if(!items.length)throw Error('沒有可以查報價的持倉');
  extra={items};
 }else await syncMarketWatchlist();
 const r=await callMarketService('getQuotes',extra,marketConnection,90000);
 if(!r.prices||typeof r.prices!=='object')throw Error('市場服務沒有回傳報價');
 // Over the limit: the rest keep their old price; the toast and the settings say why.
 if(over.length)r.overLimit=over.length;
 return r;
}
/* 2026-12-19: 「更新」 reads what the service has stored; when that is missing what 台股溫度 needs (指數高低、匯率、恐懼與貪婪
   for the latest trading day), it also asks the service to fetch (fill), at most once per MARKET_FILL_GAP. Before, only
   ⋯ →「請服務重新抓取」 fetched, and 「更新」 looked like it should. Opening the page never fetches this way. */
const MARKET_FILL_KEY='portfolio_market_fill_at',MARKET_FILL_GAP=30*60e3;
function marketMissing(cache){
 const m=cache?.market||{},last=k=>(Array.isArray(m[k])?m[k]:[]).at(-1)?.[0]||'',day=last('volume');
 if(!day)return ['大盤資料'];
 const out=[];
 if(last('taiex')<day)out.push('指數高低');
 if(last('usdTwd')<day)out.push('匯率');
 // 2026-12-20: this page fetches CNN itself (allocation.js fngLocal); the service only needs to when neither has a recent day.
 const g=[last('fearGreed'),typeof fngLocal!=='undefined'?fngLocal.rows.at(-1)?.[0]||'':''].sort().at(-1);if(!g||(Date.parse(day)-Date.parse(g))/864e5>4)out.push('恐懼與貪婪指數');
 return out;
}
function marketFillDue(){try{return Date.now()-Number(localStorage.getItem(MARKET_FILL_KEY)||0)>=MARKET_FILL_GAP;}catch{return true;}}
async function loadMarket({refresh=false,fill=false}={}){
 if(marketBusy)return;
 if(!marketConnection){marketMessage='尚未設定市場資料來源。';renderMarketPage();return;}
 marketBusy=true;marketMessage=refresh?'正在請服務重新抓取資料，可能需要一分鐘…':'讀取中…';renderMarketPage();
 // 2026-12-20: CNN 恐懼與貪婪 straight from this page, alongside the service (forced by the buttons).
 const fngP=typeof fngFetch==='function'?fngFetch(refresh||fill).catch(()=>null):null;
 try{
  const list=marketWatchlist();
  if(isMarketGuest())refresh=false;
  else if(await syncMarketWatchlist(list)&&list.some(i=>!marketCache?.history?.[i.code]))refresh=true;
  if(refresh)await callMarketService('refresh',{},marketConnection,150000);
  let r=await callMarketService('getMarket');
  if(fngP)await fngP;
  if(isMarketGuest())applyGuestShared(r.shared);
  marketCache={...MarketCore.validateCache(r.market),fetchedAt:new Date().toISOString()};
  const missing=fill&&!refresh&&!isMarketGuest()?marketMissing(marketCache):[];
  if(missing.length&&marketFillDue()){
   try{localStorage.setItem(MARKET_FILL_KEY,String(Date.now()));}catch{}
   marketMessage=`資料不齊（缺${missing.join('、')}），正在請服務重新抓取，約 1 分鐘…`;renderMarketPage();
   await callMarketService('refresh',{},marketConnection,150000);
   r=await callMarketService('getMarket');
   marketCache={...MarketCore.validateCache(r.market),fetchedAt:new Date().toISOString()};
   const still=marketMissing(marketCache);
   marketMessage=still.length?`已請服務重新抓取，仍缺${still.join('、')}：原因見台股溫度的提示；服務每天 07:00、21:30 也會自動再抓。`:'';
  }else marketMessage='';
  try{localStorage.setItem(MARKET_CACHE_KEY,JSON.stringify(marketCache));}catch{marketMessage='資料已讀取，但此瀏覽器無法快取。';}
 }catch(e){marketMessage='讀取失敗：'+e.message+'。目前顯示上次快取的資料。';}
 finally{marketBusy=false;renderMarketPage();refreshHoldingDots();if(fngP)fngP.then(r=>{if(r&&!marketBusy)renderMarketPage();});}
}
const signed=(n,d=1)=>n==null||!Number.isFinite(n)?'—':(n>0?'+':'')+n.toFixed(d)+'%';
const marketDate=s=>s?s.slice(5).replace('-','/'):'—';
function marketRows(){
 const errors=new Map((marketCache?.errors||[]).map(e=>[e.code,e.error]));
 return marketWatchlist().map(item=>{
  const h=marketCache?.history?.[item.code],m=h?MarketCore.metrics(h.rows,marketSettings):null;
  return {item,h,m,labels:MarketCore.labels(m,marketSettings),error:errors.get(item.code)||h?.error||'',group:MarketCore.groupOf(item,marketSettings,data),hidden:MarketCore.isHidden(item,marketSettings)};
 });
}
/* ---------- Watchlist management (groups, hidden, extras) ---------- */
const WATCH_LIMIT=40;
function applyWatch(fn,note){
 try{marketSettings=fn(marketSettings);save();marketWatchNote=note||'';}catch(e){marketWatchNote='✗ '+e.message;}
 renderMarketPage();
}
const watchItem=code=>marketWatchlist().find(i=>i.code===code);
function toggleWatchAdd(){marketAddOpen=!marketAddOpen;marketGroupsOpen=false;marketWatchNote='';renderMarketPage();if(marketAddOpen)document.getElementById('watchCode')?.focus();}
function toggleWatchGroups(){marketGroupsOpen=!marketGroupsOpen;marketAddOpen=false;marketWatchNote='';renderMarketPage();}
function submitWatchAdd(){
 const v=id=>document.getElementById(id).value,code=v('watchCode').trim().toUpperCase();
 if(marketWatchlist().some(i=>i.code===code)&&!marketSettings.watch.some(w=>w.code===code)){marketWatchNote='✗ '+code+' 已在觀察清單（持倉或大盤）';renderMarketPage();return;}
 const before=marketSettings;
 applyWatch(s=>MarketCore.addWatch(s,{code,name:v('watchName'),group:v('watchGroup')}),'');
 if(marketSettings!==before){
  marketAddOpen=false;const n=marketWatchlist().length;
  marketWatchNote=`已加入 ${code}。按「讀取最新資料」讓服務開始抓取。`+(n>WATCH_LIMIT?`觀察清單已有 ${n} 檔，建議不超過 ${WATCH_LIMIT} 檔，避免服務更新太久。`:'');
  renderMarketPage();
 }
}
function watchSetGroup(code,value,sel){
 const item=watchItem(code);if(!item)return;
 let g=value;
 if(value==='__new'){g=(prompt('新分組名稱（1–20 字）')||'').trim();if(!g){if(sel)sel.value=MarketCore.groupOf(item,marketSettings,data);return;}}
 applyWatch(s=>MarketCore.setItemGroup(s,item,value==='__auto'?null:g),'');
}
function watchToggleHidden(code){const item=watchItem(code);if(!item)return;const hide=!MarketCore.isHidden(item,marketSettings);applyWatch(s=>MarketCore.setItemHidden(s,item,hide),hide?`已隱藏 ${code}，仍會繼續抓資料。`:'');}
function watchRename(code){const w=marketSettings.watch.find(x=>x.code===code);if(!w)return;const n=prompt('名稱（最多 40 字，可留空）',w.name);if(n===null)return;applyWatch(s=>MarketCore.renameWatch(s,code,n),'');}
function watchRemove(code){if(!confirm(`從自選移除 ${code}？服務會在 30 天後刪除它的歷史資料。`))return;applyWatch(s=>MarketCore.removeWatch(s,code),`已移除 ${code}。按「讀取最新資料」更新服務的觀察清單。`);}
function groupAdd(){const el=document.getElementById('newGroupName'),g=el.value.trim();if(!g)return;applyWatch(s=>MarketCore.addGroup(s,g),'');}
function groupRename(name){const n=prompt('新的分組名稱（1–20 字）',name);if(n===null||n.trim()===name)return;applyWatch(s=>MarketCore.renameGroup(s,name,n),'');}
function groupDelete(name){if(!confirm(`刪除分組「${name}」？自選標的會回到「自選」，持倉回到依類別的自動分組。`))return;applyWatch(s=>MarketCore.deleteGroup(s,name),'');}
function groupMove(name,dir){applyWatch(s=>MarketCore.moveGroup(s,name,dir),'');}
function setMarketGroup(g){marketGroup=g;renderMarketPage();}
function rowMenuHtml(r){
 const it=r.item,s=marketSettings,auto=it.source!=='extra',override=auto&&!!s.holdingView[it.code]?.group;
 const groups=MarketCore.groupOrder(marketWatchlist(),s,data);if(!groups.includes(r.group))groups.push(r.group);
 const autoName=auto?MarketCore.groupOf(it,{...s,holdingView:{...s.holdingView,[it.code]:{}}},data):'';
 const opts=(auto?`<option value="__auto" ${override?'':'selected'}>自動（${safeText(autoName)}）</option>`:'')+groups.filter(g=>!(auto&&!override&&g===autoName)).map(g=>`<option value="${safeText(g)}" ${(override||!auto)&&g===r.group?'selected':''}>${safeText(g)}</option>`).join('')+'<option value="__new">新分組…</option>';
 const c=safeText(it.code);
 return `<details class="market-more row-more"><summary class="icon-action" aria-label="${c} 的操作" title="操作">${typeof actionIcon==='function'?actionIcon('more'):'⋯'}</summary><div class="market-more-menu">
  <label class="row-more-group">分組<select onchange="watchSetGroup('${c}',this.value,this)">${opts}</select></label>
  <button class="text-btn" onclick="watchToggleHidden('${c}')">${r.hidden?'取消隱藏':'隱藏'}</button>
  ${it.source==='extra'?`<button class="text-btn" onclick="watchRename('${c}')">改名稱</button><button class="text-btn danger-text" onclick="watchRemove('${c}')">從自選移除</button>`:''}
 </div></details>`;
}
function watchAddHtml(groups){
 return `<form class="watch-add" onsubmit="event.preventDefault();submitWatchAdd()">
  <label>代號<input id="watchCode" required maxlength="20" autocomplete="off" placeholder="例如 0050、VOO、^TWII"></label>
  <label>名稱（選填）<input id="watchName" maxlength="40" autocomplete="off"></label>
  <label>分組<input id="watchGroup" list="watchGroupList" maxlength="20" value="${MarketCore.EXTRA_GROUP}"><datalist id="watchGroupList">${groups.map(g=>`<option value="${safeText(g)}">`).join('')}</datalist></label>
  <div class="setup-actions"><button class="btn primary" type="submit">加入觀察</button><button class="text-btn" type="button" onclick="toggleWatchAdd()">取消</button></div>
 </form>`;
}
function watchGroupsHtml(){
 const g=marketSettings.groups;
 return `<div class="watch-groups-panel"><h3>管理分組</h3><p class="muted">依持倉類別的分組（例如台股、美股）會自動產生，排在最前面；這裡管理你自己建立的分組。刪除分組時，自選標的回到「自選」，持倉回到自動分組。</p>
  ${g.length?`<ul>${g.map((x,i)=>`<li><span>${safeText(x)}</span><button class="icon-action" aria-label="${safeText(x)} 上移" ${i?'':'disabled'} data-group="${safeText(x)}" onclick="groupMove(this.dataset.group,-1)">↑</button><button class="icon-action" aria-label="${safeText(x)} 下移" ${i<g.length-1?'':'disabled'} data-group="${safeText(x)}" onclick="groupMove(this.dataset.group,1)">↓</button><button class="text-btn" data-group="${safeText(x)}" onclick="groupRename(this.dataset.group)">改名</button><button class="text-btn danger-text" data-group="${safeText(x)}" onclick="groupDelete(this.dataset.group)">刪除</button></li>`).join('')}</ul>`:'<p class="muted">還沒有自訂分組。</p>'}
  <form class="watch-group-add" onsubmit="event.preventDefault();groupAdd()"><input id="newGroupName" maxlength="20" placeholder="新分組名稱" aria-label="新分組名稱"><button class="btn" type="submit">新增分組</button><button class="text-btn" type="button" onclick="toggleWatchGroups()">完成</button></form>
 </div>`;
}
function watchListHtml(rowsIn){
 const all=rowsIn||itemRows(),visible=all.filter(r=>!r.hidden),hiddenN=all.length-visible.length;
 const order=MarketCore.groupOrder(all.map(r=>r.item),marketSettings,data).filter(g=>all.some(r=>r.group===g));
 if(marketGroup!=='all'&&!order.includes(marketGroup))marketGroup='all';
 const count=g=>visible.filter(r=>r.group===g).length;
 const chips=[['all','全部',visible.length],...order.map(g=>[g,g,count(g)])].filter(([k,,n])=>k==='all'||n||marketGroup===k);
 const shown=sortMarketRows(all.filter(r=>(marketShowHidden||!r.hidden)&&(marketGroup==='all'||r.group===marketGroup)));
 // Most rows share one data date; a row only shows its own date when it differs.
 const dates=shown.map(r=>r.m?.date).filter(Boolean),common=dates.sort((a,b)=>dates.filter(x=>x===b).length-dates.filter(x=>x===a).length)[0];
 const rowsHtml=r=>marketRowHtml(r,common);
 let list;
 if(marketGroup==='all'&&order.length>1)list=order.map(g=>{const rs=shown.filter(r=>r.group===g);return rs.length?`<h3 class="watch-group-title">${safeText(g)}<span>${rs.filter(r=>!r.hidden).length}</span></h3>${rs.map(rowsHtml).join('')}`:'';}).join('');
 else list=shown.map(rowsHtml).join('');
 return `<div class="card market-items-card market-list-card"><div class="section-heading"><h2>觀察標的<span class="tag">${visible.length} 檔</span>${watchTipHtml()}</h2>
  <div class="watch-actions">${itemsViewHtml('list')}<button class="btn" onclick="toggleWatchAdd()" aria-expanded="${marketAddOpen}">＋ 新增標的</button><label class="market-sort">排序 <select id="marketSort" onchange="marketSort=this.value;renderMarketPage()"><option value="position">位階低→高</option><option value="bias200">MA200 乖離低→高</option><option value="code">代號</option></select></label><button class="btn" onclick="toggleWatchGroups()" aria-expanded="${marketGroupsOpen}">管理分組</button></div></div>
  ${order.length>1?`<div class="seg watch-chips" role="tablist" aria-label="分組">${chips.map(([k,label,n])=>`<button role="tab" class="${marketGroup===k?'on':''}" aria-selected="${marketGroup===k}" data-group="${safeText(k)}" onclick="setMarketGroup(this.dataset.group)">${safeText(label)} <span>${n}</span></button>`).join('')}</div>`:''}
  ${marketAddOpen?watchAddHtml(order):''}${marketGroupsOpen?watchGroupsHtml():''}
  ${marketWatchNote?`<p class="status-note" role="status">${safeText(marketWatchNote)}</p>`:''}
  <div class="market-list">${list||'<p class="muted">沒有可觀察的標的。現金與貸款不列入；按「＋ 新增標的」加入想觀察的代號。</p>'}</div>
  ${hiddenN?`<button class="text-btn watch-hidden-toggle" onclick="marketShowHidden=!marketShowHidden;renderMarketPage()">${marketShowHidden?'收起已隱藏':'顯示已隱藏'}（${hiddenN}）</button>`:''}</div>`;
}
// One ⓘ for both views; the long legend used to sit under the list and the heatmap.
function watchTipHtml(){
 const s=marketSettings;
 return `<details class="term-tip"><summary aria-label="位階是什麼">ⓘ</summary><p>位階＝收盤價在近 ${s.position.lookback} 日高低區間的位置：0 是最低、100 是最高（用收盤價與還原權值價，會和看盤軟體的盤中高低點不同）；分級門檻 ${s.position.bands.join('／')}。乖離＝現價離長期均線多遠。熱力圖顏色＝位階；分組位階以持有市值加權（沒有持有就取平均）；權重＝占股票市值比例。隱藏的標的仍會抓資料。大盤、美股指數與 VIX 只用在溫度，不列在這裡。標籤僅供參考，不修改持倉或策略。</p></details>`;
}
function sortMarketRows(rows){
 const code=(a,b)=>a.item.code.localeCompare(b.item.code,'zh-TW',{numeric:true});
 const val=r=>marketSort==='bias200'?r.m?.bias200:marketSort==='code'?0:r.m?.position;
 return rows.sort((a,b)=>{const av=val(a),bv=val(b);if(av==null||bv==null)return av==null?(bv==null?code(a,b):1):-1;return marketSort==='code'?code(a,b):(av-bv)||code(a,b);});
}
// Price with sensible digits: data from Yahoo often carries long float tails.
const closeText=v=>!Number.isFinite(v)?'—':Math.abs(v)>=100?v.toLocaleString('zh-TW',{maximumFractionDigits:1}):v.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
function marketRowHtml(r,commonDate){
 const {item,h,m,labels,error}=r,menu=rowMenuHtml(r),hid=r.hidden?' is-hidden':'';
 const marks=[item.source==='extra'?'自選':'',r.hidden?'已隱藏':'',h?.source==='twse'?'證交所':''].filter(Boolean).map(t=>`<small>${t}</small>`).join('');
 const name=`<div class="market-name"><b>${safeText(item.code)}</b><span>${safeText(item.name||'')}</span>${marks}</div>`;
 if(!m||m.position==null){
  const why=!h?(error||'尚無資料'):(m?`資料不足（${m.days}／${MarketCore.MIN_HISTORY} 日）`:'尚無有效價格')+(error?`；本次更新失敗：${error}`:'');
  return `<div class="market-row is-empty${hid}" data-code="${safeText(item.code)}">${name}<div class="market-missing">${safeText(why)}</div>${menu}</div>`;
 }
 const pos=Math.max(0,Math.min(100,m.position));
 const tags=labels.map(l=>`<span class="market-label is-${l.key}">${l.name}</span>`).join('');
 const note=[m.date&&m.date!==commonDate?marketDate(m.date):'',error?'本次更新失敗':''].filter(Boolean).join(' · ');
 return `<div class="market-row${hid}" data-code="${safeText(item.code)}">${name}
  <div class="market-pos"><div class="pos-bar" role="img" aria-label="位階 ${pos.toFixed(0)}，${m.band.name}"><i style="left:${pos}%"></i></div><div class="pos-value"><b>${pos.toFixed(0)}</b><span class="band-${m.band.index}">${m.band.name}</span></div></div>
  <div class="market-bias"><span>MA100 <b>${signed(m.bias100)}</b></span><span>MA200 <b>${signed(m.bias200)}</b></span></div>
  <div class="market-tags">${tags}</div>
  <div class="market-close" title="收盤 ${safeText(String(m.close))}・${marketDate(m.date)}">${closeText(m.close)}${note?`<small>${safeText(note)}</small>`:''}</div>${menu}
 </div>`;
}
/* ---------- P3: group heatmap and US zone ---------- */
const HEAT_SIZE_KEY='portfolio_market_heat_size';
let marketHeatSize=(()=>{try{return localStorage.getItem(HEAT_SIZE_KEY)==='equal'?'equal':'weight';}catch{return 'weight';}})();
function setHeatSize(v){marketHeatSize=v;try{localStorage.setItem(HEAT_SIZE_KEY,v);}catch{}renderMarketPage();}
const heatBand=p=>p==null?'none':MarketCore.band(p,marketSettings.position.bands).index;
function heatmapHtml(rows){
 const order=MarketCore.groupOrder(rows.map(r=>r.item),marketSettings,data);
 const groups=MarketCore.heatmap(rows.map(r=>({code:r.item.code,name:r.item.name,group:r.group,position:r.m?.position??null,hidden:r.hidden})),data,order);
 if(!groups.length||!rows.some(r=>r.m?.position!=null))return '';
 const visible=rows.filter(r=>!r.hidden).length;
 const pct=n=>n>=0.05?n.toFixed(1)+'%':'';
 const tile=i=>{const g=marketHeatSize==='weight'?Math.max(i.weight,1.5):1,c=safeText(i.code),pos=i.position==null?'—':Math.round(Math.max(0,Math.min(100,i.position)));
  return `<button class="heat-tile heat-${heatBand(i.position)}" style="flex-grow:${g.toFixed(2)}" data-code="${c}" onclick="focusMarketRow(this.dataset.code)" title="${c}${i.name?' '+safeText(i.name):''}・位階 ${pos}${i.weight?'・權重 '+i.weight.toFixed(1)+'%':''}"><b>${c}</b><span>${pos}</span></button>`;};
 const body=groups.map(g=>`<section class="heat-group"><h3><span>${safeText(g.name)}</span><small>${g.count} 檔${g.position!=null?`・位階 <b class="band-${heatBand(g.position)}">${Math.round(g.position)}</b>`:''}${g.weight>=0.05?`・權重 ${pct(g.weight)}`:''}</small></h3><div class="heat-tiles">${g.items.map(tile).join('')}</div></section>`).join('');
 return `<div class="card market-items-card market-heat-card"><div class="section-heading"><h2>觀察標的<span class="tag">${visible} 檔</span>${watchTipHtml()}</h2><div class="watch-actions">${itemsViewHtml('heat')}<div class="seg heat-size" role="group" aria-label="格子大小"><button class="${marketHeatSize==='weight'?'on':''}" aria-pressed="${marketHeatSize==='weight'}" onclick="setHeatSize('weight')">依權重</button><button class="${marketHeatSize==='equal'?'on':''}" aria-pressed="${marketHeatSize==='equal'}" onclick="setHeatSize('equal')">等大</button></div><button class="btn" onclick="toggleWatchAdd()">＋ 新增標的</button></div></div>
  <div class="heat-groups">${body}</div>
  <p class="muted heat-legend"><span class="heat-keys"><span><i class="heat-key heat-0"></i>低檔</span><span><i class="heat-key heat-2"></i>中性</span><span><i class="heat-key heat-4"></i>過熱</span></span><span>點格子看該檔</span></p></div>`;
}
function focusMarketRow(code){
 marketGroup='all';setMarketPref(MARKET_ITEMS_KEY,marketItemsView='list');renderMarketPage();
 const el=[...document.querySelectorAll('.market-list-card .market-row')].find(x=>x.dataset.code===code);
 if(el){el.scrollIntoView({block:'center',behavior:'smooth'});el.classList.add('is-flash');setTimeout(()=>el.classList.remove('is-flash'),1600);}
}
/* ---------- Views (2026-12-09): 溫度｜標的, overview tiles, heatmap｜list ----------
   Remembered per device. Indices (大盤、美股指數、VIX) feed the temperatures only, so they are not listed as items. */
const MARKET_VIEW_KEY='portfolio_market_view',MARKET_OVERVIEW_KEY='portfolio_market_overview',MARKET_ITEMS_KEY='portfolio_market_items_view';
function readMarketPref(key,allowed,fallback){try{const v=localStorage.getItem(key);return allowed.includes(v)?v:fallback;}catch{return fallback;}}
function setMarketPref(key,value){try{localStorage.setItem(key,value);}catch{}}
let marketView=readMarketPref(MARKET_VIEW_KEY,['temp','items'],'temp'),marketOverview=readMarketPref(MARKET_OVERVIEW_KEY,['risk','alloc','us'],'alloc'),marketItemsView=readMarketPref(MARKET_ITEMS_KEY,['heat','list'],'heat');
function setMarketView(v){setMarketPref(MARKET_VIEW_KEY,marketView=v==='items'?'items':'temp');renderMarketPage();}
// 2026-12-10 版面整理: the detail fades in only when the tab really changed (not on every re-render).
let marketOverviewSwitched=false;
function setMarketOverview(k){marketOverviewSwitched=k!==marketOverview;setMarketPref(MARKET_OVERVIEW_KEY,marketOverview=k);renderMarketPage();}
function setMarketItemsView(v){setMarketPref(MARKET_ITEMS_KEY,marketItemsView=v==='list'?'list':'heat');renderMarketPage();}
function itemRows(){return marketRows().filter(r=>r.item.source!=='index');}
function itemsViewHtml(v){return `<div class="seg items-view" role="group" aria-label="標的檢視"><button class="${v==='heat'?'on':''}" aria-pressed="${v==='heat'}" onclick="setMarketItemsView('heat')">熱力圖</button><button class="${v==='list'?'on':''}" aria-pressed="${v==='list'}" onclick="setMarketItemsView('list')">清單</button></div>`;}
function itemsCardHtml(){
 const rows=itemRows();
 return (marketItemsView==='heat'&&!marketAddOpen&&!marketGroupsOpen&&heatmapHtml(rows))||watchListHtml(rows);
}
function usDetailHtml(t){
 const u=marketSettings.us||{};
 const part=(name,p,extra)=>`<div class="temp-part${p?'':' is-missing'}"><span>${name}</span><div class="temp-part-bar"><i style="width:${p?Math.max(2,p.value):0}%"></i></div><b>${p?p.value.toFixed(0):'—'}</b><small>${p?'權重 '+p.weight+'%'+(extra||''):'未計入'}</small></div>`;
 const head='';   // 2026-12-11 介面精簡: the tile carries the name and the level scale
 const how=`<details class="ov-how"><summary class="card-foot"><span class="rebal-more">明細${mIcon('chevronRight','more-ico')}</span></summary><p class="muted">指數位階 60%＋VIX 百分位反向 40%（VIX 越高越冷）；只供參考，不影響台股溫度與持股建議。</p></details>`;
 const fixBtn=isMarketGuest()?'':`<button class="btn" type="button" onclick="loadMarket({fill:true})" ${typeof marketBusy!=='undefined'&&marketBusy?'disabled':''}>讀取最新資料</button>`;
 if(t.value==null)return `${head}<div class="ov-alert" role="note"><p>${isMarketGuest()?'指數或 VIX 的資料還不夠，分享者的市場服務補上後會自動出現。':`指數或 VIX 的資料還不夠（需要約 ${MarketCore.MIN_HISTORY} 個交易日）。`}</p>${fixBtn}</div>${how}`;
 const fix=isMarketGuest()?'分享者的市場服務還沒有這份資料，補上後會自動出現':'讀取最新資料，或等下次自動更新（07:00、21:30）';
 const notes=[t.missing.length?`還沒有${t.missing.map(k=>k==='index'?'美股指數':'VIX').join('、')}的歷史資料：${fix}`:'',t.short?'VIX 資料未滿一年，以較短期間計算':''].filter(Boolean);
 return `${head}<div class="us-parts">${part('指數位階 '+safeText(u.indexCode||''),t.parts.index)}${part('VIX（反向）',t.parts.vix,t.parts.vix?`・VIX 百分位 ${t.parts.vix.raw.toFixed(0)}`:'')}</div>${notes.length?`<div class="ov-alert" role="note"><p class="temp-notes">${notes.join('・')}</p>${t.missing.length?fixBtn:''}</div>`:''}${how}`;
}
/* ---------- Risk temperature and rebalance (P2) ---------- */
const SLIDERS_ICON='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>';
// Opens the settings page on the market panel, optionally scrolled to one block.
function openMarketSettings(blockId,adv){
 if(typeof focusSetting==='function')focusSetting('marketPanel');
 const b=blockId&&document.getElementById(blockId);
 // 2026-12-10 第 3 批: advanced parts are collapsed; jumping to a block opens the sections around it (adv: also its 進階 part).
 if(b){for(let p=b;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;if(adv)b.querySelectorAll('details.adv-settings').forEach(d=>{d.open=true;marketAdvOpen[d.dataset.adv]=true;});b.scrollIntoView({block:'start',behavior:'instant'});}
}
const MODE_TEXT={add:'偏冷・可加碼',normal:'正常',pause:'過熱・暫停加碼'};
const ntd=n=>(typeof privacyMask!=='undefined'&&privacyMask?MASK:Math.round(Math.abs(n)).toLocaleString('zh-TW'))+' TWD';
let marketHelpOpen=false;
function toggleMarketHelp(){marketHelpOpen=!marketHelpOpen;renderMarketPage();}
function tempScaleHtml(t,steps){
 let from=0;const segs=steps.map(st=>{const w=st.max-from,html=`<span class="temp-seg is-${st.mode||'normal'}" style="width:${w}%" title="${from}–${st.max}：設定持股 ${st.equity[0]}–${st.equity[1]}%"></span>`;from=st.max;return html;}).join('');
 const v=t.value==null?null:Math.max(0,Math.min(100,t.value));
 return `<div class="temp-scale" role="img" aria-label="${v==null?'溫度無法計算':'溫度 '+v.toFixed(0)}">${segs}${v==null?'':`<i style="left:${v}%"></i>`}</div><div class="temp-ticks"><span style="left:0">0</span>${steps.map(st=>`<span style="left:${st.max}%">${st.max}</span>`).join('')}</div>`;
}
// Rebalance (2026-12-09): driven by the smoothed 台股溫度 and the chosen style; 風控溫度 is only shown for comparison.
const STYLE_TEXT={long:'長期投入',balance:'溫度調節'};
function rebalanceStyle(){return marketSettings.rebalance?.style||(isMarketGuest()?'balance':'long');}
function setRebalanceStyle(style){
 if(!MarketCore.REBAL_STYLES.includes(style)||style===rebalanceStyle())return;
 const next=JSON.parse(JSON.stringify(marketSettings));next.rebalance.style=style;
 try{MarketCore.validate(next);marketSettings=next;save();}catch(e){alert(e.message);}
 renderMarketPage();
}
// 2026-12-10 第 1 批：rounded amounts for the headline (the exact figure stays in the ⓘ), level words, ⓘ on every term.
function approxMoney(n){
 if(typeof privacyMask!=='undefined'&&privacyMask)return MASK;
 const v=Math.abs(n);if(v>=10000){const w=v/10000;return (w>=100?Math.round(w):Math.round(w*10)/10).toLocaleString('zh-TW')+' 萬';}
 return (Math.round(v/100)*100).toLocaleString('zh-TW')+' 元';
}
const mTip=(k,extra)=>typeof tipHtml==='function'?tipHtml(k,extra):'';
// 2026-12-11 介面精簡: icons and tappable chips instead of sentences; whole numbers on the cards (decimals stay in 明細).
const mChip=(k,label,o)=>typeof tipChip==='function'?tipChip(k,label,o):label;
const mIcon=(n,cls='')=>`<span class="m-ico${cls?' '+cls:''}" aria-hidden="true">${typeof actionIcon==='function'?actionIcon(n):''}</span>`;
const ACT_ICON={add:'arrowUp',hold:'check',pause:'pause',hot:'pause',trim:'arrowDown',setup:'sliders'};
const int0=v=>String(Math.round(v));
function signalHtml(level){const n={high:3,mid:2,low:1}[level]||0;return `<svg class="m-signal is-${level}" viewBox="0 0 18 14" aria-hidden="true">${[0,1,2].map(i=>`<rect x="${i*6+1}" y="${9-i*4}" width="4" height="${5+i*4}" rx="1"${i<n?' class="on"':''}/>`).join('')}</svg>`;}
function longRangeNote(){
 const st=marketSettings.temperature?.steps||[];if(!st.length)return '';
 const lo=Math.min(...st.map(x=>x.equity[0])),hi=Math.max(...st.map(x=>x.equity[1]));
 return `目前的級距表：持股約 ${lo}–${hi}%。`;
}
// 2026-12-10 第 2 批: monthly DCA total (TWD) from 投資計畫 — schedules that have started.
// Collapsed 進階 sections remember being open while the page stays open (saving re-renders the panel).
const marketAdvOpen={};
function advAttr(k){return ` data-adv="${k}"${marketAdvOpen[k]?' open':''} ontoggle="marketAdvOpen['${k}']=this.open"`;}
const INCOME_TEXT={salary:'有固定收入（薪水等）',irregular:'收入不固定',none:'沒有固定收入（靠存款、退休金）'};
// A code input with one-tap suggestions (2026-12-10 第 3 批): no need to remember Yahoo-style codes.
function codeField(id,label,value,tag,presets,placeholder,ic){
 return `<div class="code-field"><label for="${id}">${ic?icon(ic):''}${label}</label><input id="${id}" value="${safeText(value||'')}" placeholder="${safeText(placeholder)}" autocomplete="off" spellcheck="false"><div class="code-chips">${presets.map(([c,n])=>`<button class="chip" type="button" onclick="document.getElementById('${id}').value='${c}'">${safeText(n)} ${safeText(c)}</button>`).join('')}<button class="chip" type="button" onclick="document.getElementById('${id}').value=''">不使用</button></div>${tag?`<span class="set-chip code-tag">${safeText(tag)}</span>`:''}</div>`;
}
// 風控溫度 tile (2026-12-10 第 2 批): hidden for read-only connections and new data unless turned on in settings.
function riskVisible(){const v=marketSettings.showRisk;return isMarketGuest()?v===true:v!==false;}
function rerunSetupHtml(){return `<button class="text-btn rerun-setup" type="button" onclick="rerunRebalSetup()">${icon('sync')}重新設定（3 步）</button>`;}
function rerunRebalSetup(){setTab('market');if(typeof setMarketView==='function')setMarketView('temp');startRebalSetup(1);}
function monthlyDcaTotal(){
 const m=localISODate().slice(0,7);
 return (typeof dca!=='undefined'&&Array.isArray(dca)?dca:[]).filter(p=>Number(p.amt)>0&&(!p.start||String(p.start).slice(0,7)<=m)).reduce((a,p)=>a+Number(p.amt),0);
}
// Months to reach the lower edge (長期投入) by temperature level: cold → pace.cold, neutral → pace.neutral, warm/hot → no extra.
function paceMonths(level){const p=marketSettings.rebalance.pace||{cold:6,neutral:12};return level<=1?p.cold:level===2?p.neutral:0;}
function rebalanceHtml(){
 if(rebalSetup)return rebalSetupHtml();
 rebalLast=null;   // 第 5 批: set again below only when there is a real suggestion (the holdings line and the tab dot use it)
 const s=marketSettings,split=MarketCore.portfolioSplit(data,s),style=rebalanceStyle();
 const sm=typeof allocSmoothed==='function'?allocSmoothed():null;
 const hist=style==='long'&&sm&&typeof allocSmoothedHistory==='function'?allocSmoothedHistory(20):null;
 const band=sm?MarketCore.rebalanceBand(sm.value,s,style,hist):null;
 const tol=Number.isFinite(s.rebalance.tolerance)?s.rebalance.tolerance:6,floor=s.rebalance.cashFloor,hotAction=s.rebalance.hotAction||'pause';
  const lv=sm?riskLevel(sm.value):null;
 const picked=split.cashRows.filter(c=>c.included).length;
 // 2026-12-10 安全設定: no amounts until the safety cash and style were confirmed (new data starts with 0 and every cash row counted).
 if(!MarketCore.rebalanceReady(s)){
  const now=split.stockValue+split.cash>0?`<p class="muted rebal-basis">目前持股比例 <b>${(split.stockValue/(split.stockValue+split.cash)*100).toFixed(1)}%</b>${mTip('currentRatio')}${sm?`・台股溫度近 ${sm.n} 日平均 <b>${sm.value.toFixed(1)}</b>（${lv.name}）`:''}</p>`:'';
  return `<div class="temp-rebal rebal-locked"><p class="temp-action is-setup">先設定安全金與風格，才會顯示建議金額</p>
   <p class="rebal-locked-why">為了避免把生活費、緊急預備金也算進去，第一次使用要先完成 3 步：選要投資的現金、設定安全金${mTip('cashFloor')}、選持股風格。大約 30 秒。</p>
   <div class="setup-actions"><button class="btn primary" type="button" onclick="startRebalSetup()">開始設定（3 步）</button></div>${now}</div>`;
 }
 // 2026-12-11 版面：上方一行（風格・可信度）→ 圓環（目前持股 vs 建議區間）＋結論文字 → 提醒框 → 我的設定 → 兩個展開列（怎麼算出來的、最近變化）.
 const head=(action,cls='hold',sub='')=>`<div class="rebal-head"><p class="temp-action is-${cls}">${ACT_ICON[cls]?mIcon(ACT_ICON[cls],'act-ico'):''}<span>${action}</span></p>${sub?`<p class="rebal-sub">${sub}</p>`:''}</div>`;
 // 2026-12-11 介面精簡: style and 可信度 are chips (tap = explanation); the three settings moved to the card's gear menu.
 const top=badge=>`<div class="rebal-top"><span class="rebal-style-line">${mChip(style==='balance'?'balanceStyle':'longStyle',STYLE_TEXT[style],{cls:'rebal-chip',extra:style==='long'?longRangeNote():''})}</span>${badge||''}</div>`;
 // 提醒框: every warning in one place; the links open the 3-step settings at the matching step.
 const alerts=[];
 const fix=(step,label='調整')=>`<button class="text-btn link-btn" type="button" onclick="startRebalSetup(${step})">${label}</button>`;
 if(!(floor>0))alerts.push(`<p class="rebal-floor is-warn">目前沒有保留安全金：建議金額會用到所有計入的現金${mTip('cashFloor')}${fix(2,'設定')}</p>`);
 if(split.cashRows.length&&!picked)alerts.push(`<p>沒有勾選任何要投資的現金帳戶，建議只看股票、不會建議加碼。${fix(1,'選帳戶')}</p>`);
 else if(!split.cashRows.length)alerts.push('<p>持倉裡還沒有現金帳戶，持股比例會是 100%。到持倉頁新增要拿來投資的現金，建議才算得準。</p>');
 if(picked&&floor>0&&floor>=split.cash)alerts.push(`<p>安全金（${approxMoney(floor)}）不低於要投資的現金（${approxMoney(split.cash)}），所以不會建議加碼。${fix(2)}</p>`);
 // 沒有固定收入: how long the cash lasts, from 投資計畫's fixed expenses (all cash rows, counted or not).
 const allCash=split.cashRows.reduce((a,c)=>a+c.value,0),out=MarketCore.monthlyNetOutflow(typeof recurring!=='undefined'?recurring:[]);
 const runway=s.rebalance.income==='none'?(out>0?`<p class="rebal-runway">現金可支應約 <b>${Math.floor(allCash/out)}</b> 個月生活費${mTip('runway')}</p>`:`<p class="rebal-runway muted">到「投資計畫」填每月固定支出，就能看到現金可以撐幾個月。<button class="text-btn link-btn" type="button" onclick="setTab('plans')">前往</button></p>`):'';
 const alertsHtml=()=>alerts.length?`<div class="rebal-alerts" role="note">${alerts.join('')}</div>`:'';
 const total=split.stockValue+split.cash;
 const pctText=v=>Number.isInteger(v)?String(v):v.toFixed(1);
 const range=band?`${pctText(band.equity[0])}–${pctText(band.equity[1])}%`:'—';
 const plain=(action,extra='')=>`<div class="temp-rebal">${top('')}${head(action,'none')}${extra}${alertsHtml()}${runway}</div>`;
 if(!(total>0))return plain('沒有股票或要投資的現金，無法試算');
 if(!band)return plain('等台股溫度有資料後再給建議',`<p class="muted rebal-basis">${isMarketGuest()?'分享者的市場服務還在補資料，通常 1–2 天內會好；不用另外做什麼。':'台股溫度資料不足，暫時沒有建議區間。到「設定 → 市場與報價」確認大盤與 VIX 代號，或按「讀取最新資料」。'}</p><p class="rebal-basis">目前持股比例 <b>${(split.stockValue/total*100).toFixed(1)}%</b></p>`);
 const r=MarketCore.rebalance({stockValue:split.stockValue,cash:split.cash,equity:band.equity,cashFloor:floor,mode:band.mode,hotAction});
 const lo=band.equity[0],nearEdge=style==='balance'&&(Math.abs(r.current-lo)<2||Math.abs(r.current-band.equity[1])<2);
 const M=monthlyDcaTotal();
 let action,sub='',how='',lump='',kind='',amt=null,months=0,plan=null,limitNote='';
 if(r.action==='add'&&r.floorHit){action='低於下緣，現金已到安全金，暫不加碼';sub=`安全金 ${approxMoney(floor)}`;}
 else if(r.action==='add'&&style==='long'){
  // 長期投入: pace the gap over months, counting the monthly DCA first (2026-12-10).
  months=band.mode==='pause'?0:paceMonths(lv.index);
  lump=`<p class="rebal-lump">一次補足約 ${approxMoney(r.amount)}（長期投入不建議一次投入）</p>`;
  if(!months){action=M>0?'偏熱，只維持定期定額':'偏熱，暫不加碼';sub=`還差約 ${approxMoney(r.amount)}，降溫後再分月補`;}
  else{
   const p=plan=MarketCore.pacePlan({stockValue:split.stockValue,cash:split.cash,lo,cashFloor:floor,monthlyDca:M,months});
   if(p.covered){action=`定期定額約 ${p.dcaMonths} 個月補到目標`;sub='不用額外加碼'+mTip('pace');}
   else{
    kind='monthly';amt=M+p.extraMonthly;
    action=M>0?`每月投入約 <b>${approxMoney(M+p.extraMonthly)}</b>・約 ${months} 個月補齊`:`每月加碼約 <b>${approxMoney(p.extraMonthly)}</b>・分 ${months} 個月補齊`;
    const inc=s.rebalance.income;
    sub=(M>0?`定期定額 ${approxMoney(M)}＋額外約 ${approxMoney(p.extraMonthly)}`:'還沒有定期定額')+mTip('pace')+(!M&&inc!=='none'?`<button class="text-btn link-btn" type="button" onclick="setTab('plans');openPlanAdd()">建成定期定額</button>`:'');
    if(p.limited)limitNote='<p>受安全金限制，每月額外加碼只算到安全金以上的現金。</p>';
   }
  }
 }
 else if(r.action==='add'){
  kind='add';amt=r.amount;
  action=`可加碼約 <b>${approxMoney(r.amount)}</b>${mTip('addAmount','精確計算為 '+ntd(r.amount)+'。')}`;
  if(r.limited)limitNote=`<p>受安全金限制：保留 ${ntd(floor)} 現金，還差約 ${approxMoney(r.shortfall)} 才到下緣。</p>`;
  // 2026-12-11: one short line; splitting is only suggested for a sizable amount (≥ 10% of the cash to invest).
  // 2026-12-11 第 5 批: splitting (≥ 10% of the cash to invest) and its progress are filled in below, after 不動區.
  sub=`加碼後約 ${int0((split.stockValue+r.amount)/total*100)}%`;
 }
 else if(r.action==='pause'){action='過熱，暫停加碼';sub=`離下緣約 ${approxMoney(r.toLow)}，降溫再說`;}
 else if(r.action==='hot'){action='高於上緣，暫停加碼';sub='熱時不賣（依你的設定）'+mTip('hotAction');}
 else if(r.action==='trim'){kind='trim';amt=r.amount;action=`高於上緣約 <b>${approxMoney(r.amount)}</b>`;sub='可考慮減碼（依你的設定）'+mTip('hotAction');}
 else action='在區間內，維持';
 if(s.rebalance.refillHot&&s.rebalance.income==='none'&&lv.index>=3&&floor>0&&allCash<floor)alerts.push(`<p class="is-refill">市場偏熱、現金低於安全金：可以考慮賣一點股票，把生活費補回來（還差約 ${approxMoney(floor-allCash)}）。</p>`);
 // 2026-12-11: within 2 points of an edge the headline says so (no 「可加碼」 next to 「先不動」); the amount becomes the second line.
 let shown=r;
 // 2026-12-11 第 5 批 不動區: a gap under 1% of total assets is not worth a trade (both styles).
 if(MarketCore.noMove(r,total)){
  action='不用動';sub=`差 ${approxMoney(r.amount)}・不到總資產 1%`+mTip('noMove');
  kind='';amt=null;shown={...r,action:'hold'};limitNote='';
 }
 else if(nearEdge&&(r.action==='add'&&!r.floorHit||r.action==='trim')){
  action='接近區間，先不動';
  sub=r.action==='add'?`到下緣約 ${approxMoney(r.amount)}`:`超出上緣約 ${approxMoney(r.amount)}`;
  kind='';amt=null;shown={...r,action:'hold'};
 }
 // 2026-12-11 第 5 批 分批進度 (溫度調節 add): 「建議分 3 次」→ after recording buys 「已完成第 1／3 批」.
 const batchNote=rebalBatch({style,r,shown,kind,cash:split.cash});
 if(batchNote)sub=(/^建議分/.test(batchNote)?sub+'，':'')+batchNote+mTip('batches');
 const trust=typeof allocTrust==='function'?allocTrust():null;
 const sig=rebalSignals({sm,band,style,s,split,floor,hotAction,r:shown,trust,range,kind,amt});
 // Highest ratio reachable while keeping the safety cash (安全金) (only shown when it cuts into the band).
 const reach=floor>0?(split.stockValue+Math.max(0,split.cash-floor))/total*100:100,capped=reach<band.equity[1]-0.05;
 // 2026-12-11: the cap is a standing fact (the ring's orange tick and the basis line show it); the alert box only gets it when it
 // changes today's suggestion (the add amount is cut by the safety cash).
 if(limitNote)alerts.push(limitNote.replace('</p>',`${fix(2)}</p>`));
 const gap=r.current<band.equity[0]?`差 ${(band.equity[0]-r.current).toFixed(1)} 個百分點到下緣`:r.current>band.equity[1]?`高出上緣 ${(r.current-band.equity[1]).toFixed(1)} 個百分點`:'在建議區間內';
 // 2026-12-11: the range, gap and safety-cash cap are on the ring (and in 怎麼算出來的); the text keeps only the temperature.
 const basis=`<button type="button" class="rebal-basis" aria-label="台股溫度 ${sm.value.toFixed(1)}，${lv.name}" onclick="document.querySelector('.market-temp-card')?.scrollIntoView({behavior:'smooth',block:'start'})">${mIcon('thermo')}<span>${int0(sm.value)} ${lv.name}</span></button>`;
 const ring=rebalRingHtml({current:r.current,lo:band.equity[0],hi:band.equity[1],cap:capped?reach:null,range});
 rebalLast={text:action,cls:shown.action,note:batchNote,date:trust?trust.date:null,entry:sig.entry};
 return `<div class="temp-rebal">${top(sig.badge)}
  <div class="rebal-main">${ring}<div class="rebal-text">${head(action,shown.action,sub)}${basis}${how}${runway}</div></div>
  ${alertsHtml()}
  ${rebalCalcHtml({sm,band,style,tol,split,r,floor,M,months,plan,range,trust,lump,gap,cap:capped?reach:null,steps:s.temperature&&s.temperature.steps,sig})}
 </div>`;
}
const rebalOpen={calc:false,changes:false};
/* ---------- 持股建議：可信度、跟上次比、怎麼算、建議歷史（2026-12-10 第 4 批；2026-12-11 版面：圓環＋兩個展開列） ---------- */
const ADVICE_KEY='portfolio_advice_log';
const ADVICE_ACT={add:'加碼',hold:'維持',pause:'暫停加碼',hot:'暫停加碼',trim:'減碼'};
const TRUST_TEXT={high:'高',mid:'中',low:'低'};
function readAdviceLog(){try{const v=JSON.parse(localStorage.getItem(ADVICE_KEY)||'[]');return Array.isArray(v)?v:[];}catch(e){return [];}}
function writeAdviceLog(log){try{localStorage.setItem(ADVICE_KEY,JSON.stringify(log));}catch(e){}}
const signed1=v=>(v>0?'+':v<0?'−':'±')+Math.abs(v).toFixed(1);
const trustWhen=t=>t.age===0?'今天':t.age===1?'昨天':`${t.age} 天前`;
// Badge (可信度・穩定), the alert lines (may change / band changed since last time), the 最近變化 texts;
// writes today's entry to the device log (not in the demo).
function rebalSignals({sm,band,style,s,split,floor,hotAction,r,trust,range,kind,amt}){
 const T=sm.value,err=trust&&Number.isFinite(trust.mae)?Math.max(2,Math.round(trust.mae*2)):8;
 const errText=`估計誤差 ±${err}`;
 let stable=null,near='';
 if(style==='long'&&band.step){
  const b=MarketCore.stepBounds(band.step.index,s.temperature&&s.temperature.steps);
  if(b&&(b.down!=null||b.up!=null)){
   stable=(b.down==null||T-err>b.down)&&(b.up==null||T+err<=b.up);
   const edge=[b.down!=null?`降到 ${b.down} 以下`:'',b.up!=null?`升到 ${b.up} 以上`:''].filter(Boolean).join('或');
   near=stable?`台股溫度要${edge}才會換區間；目前 ${T.toFixed(1)}、${errText}，不會因此改變。`:`接近分段邊界：台股溫度${edge}就會換區間（目前 ${T.toFixed(1)}、${errText}），建議可能會變，可以先觀察一兩天。`;
  }
 }else if(style==='balance'){
  const alt=[T-err,T+err].map(t=>{const bb=MarketCore.rebalanceBand(Math.max(0,Math.min(100,t)),s,'balance');return MarketCore.rebalance({stockValue:split.stockValue,cash:split.cash,equity:bb.equity,cashFloor:floor,mode:bb.mode,hotAction});});
  const all=[r,...alt];stable=all.every(x=>x.action===r.action);
  if(!stable)near=`考慮${errText}，建議可能在${[...new Set(all.map(x=>`「${ADVICE_ACT[x.action]||'維持'}」`))].join('和')}之間，可以先少量或先觀察。`;
  else if((r.action==='add'||r.action==='trim')&&!r.floorHit){const a=all.map(x=>x.amount).filter(Number.isFinite),lo=Math.min(...a),hi=Math.max(...a);
   near=hi-lo>=1000?`考慮${errText}，金額約 ${approxMoney(lo)}–${approxMoney(hi)}；可以先照下限做。`:`考慮${errText}，建議不變。`;}
  else near=`考慮${errText}，建議不變。`;
 }
 // 2026-12-11 介面精簡: 可信度 = signal bars＋高／中／低; 「可能會變」 is a wave icon shown only when it may change (the text is in the bubble and in 明細).
 const lv=trust?mChip('trust',`${signalHtml(trust.level)}<b class="trust-${trust.level}">${TRUST_TEXT[trust.level]}</b>`,{cls:'rebal-chip',aria:`可信度 ${TRUST_TEXT[trust.level]}`}):'';
 const st=stable===false?mChip('stability',mIcon('wave'),{cls:'rebal-chip is-near',aria:'建議可能會變',extra:near}):'';
 const badge=lv||st?`<span class="rebal-badge${trust?' is-'+trust.level:''}">${lv}${st}</span>`:'';
 const today=localISODate(),r1=v=>Math.round(v*10)/10;
 const entry={d:today,st:style,t:r1(T),lo:band.equity[0],hi:band.equity[1],cur:r1(r.current),act:r.action,kind,amt:Number.isFinite(amt)?Math.round(amt):null};
 const log=MarketCore.adviceUpsert(globalThis.demoMode?[]:readAdviceLog(),entry);   // the demo never reads or writes the real log
 if(!globalThis.demoMode)writeAdviceLog(log);
 const prev=log.filter(x=>x.d<today).at(-1),d=MarketCore.adviceDiff(prev,entry);
 let diff='',change='';
 if(d){
  const parts=[d.dt==null?'':Math.abs(d.dt)<0.05?'溫度持平':`溫度 ${signed1(d.dt)}`,d.bandSame?'區間不變':`區間 ${d.band[0]}–${d.band[1]}% → ${range}`];
  if(!d.actSame)parts.push(`建議從「${ADVICE_ACT[d.prevAct]||'—'}」變成「${ADVICE_ACT[r.action]||'—'}」`);
  else if(d.damt!=null&&Math.abs(d.damt)>=1000)parts.push(`金額${d.damt>0?'多':'少'}約 ${approxMoney(Math.abs(d.damt))}`);
  const restyled=prev.st&&prev.st!==style;
  diff=restyled?`較 ${allocMD(d.date)}：改了風格（${STYLE_TEXT[prev.st]||prev.st} → ${STYLE_TEXT[style]}），不比較`:`較 ${allocMD(d.date)}：${parts.filter(Boolean).join('、')}`;
  // 2026-12-11: only a market-driven change goes to the alert box — same style (entries without a style are not compared),
  // 長期投入 when the step changes, 溫度調節 only when the action changes (its band moves with the temperature every day).
  if(prev.st===style&&(!d.actSame||(style==='long'&&!d.bandSame))){
   // 2026-12-11 介面精簡: one short chip on the card's footer (the full comparison is in 明細).
   const txt=!d.actSame?`${ADVICE_ACT[d.prevAct]||'—'} → ${ADVICE_ACT[r.action]||'—'}`:`區間 ${int0(d.band[0])}–${int0(d.band[1])} → ${int0(band.equity[0])}–${int0(band.equity[1])}`;
   change=`<span class="rebal-change" title="${safeText(diff)}">${mIcon('history')}${allocMD(d.date)} ${txt}</span>`;
  }
 }
 return {badge,change,diff,log,entry,near};
}
// The ring: 100 ticks for 0–100% held in stocks; lit up to the current ratio, the band in green, the safety-cash cap as one orange tick.
// 2026-12-11 介面精簡: the band ticks stick out, the current tick is longer (like a needle tip), the gap up to the band is faintly lit;
// the centre keeps only the number and the band (green = suggested).
function rebalRingHtml({current,lo,hi,cap,range}){
 const on=Math.round(Math.max(0,Math.min(100,current))),c0=cap==null?-1:Math.min(99,Math.max(0,Math.round(cap))),b0=Math.floor(lo),b1=Math.ceil(hi);
 const ticks=Array.from({length:100},(_,i)=>{const a=(i*3.6-90)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),capTick=i===c0,now=on>0&&i===on-1,band=i>=b0&&i<b1;
  const r0=now?86:capTick?91:97,r1=now||band?117:111;
  const cls=[i<on?'is-on':'',band?'is-band':'',capTick?'is-cap':'',now?'is-now':'',i>=on&&i<b0?'is-gap':''].filter(Boolean).join(' ');
  return `<line x1="${(120+r0*c).toFixed(1)}" y1="${(120+r0*s).toFixed(1)}" x2="${(120+r1*c).toFixed(1)}" y2="${(120+r1*s).toFixed(1)}"${cls?` class="${cls}"`:''}/>`;}).join('');
 return `<div class="rebal-ring" role="img" aria-label="目前持股 ${current.toFixed(1)}%，建議區間 ${range}${cap!=null?`，受安全金限制最多約 ${cap.toFixed(0)}%`:''}"><svg viewBox="0 0 240 240" aria-hidden="true">${ticks}</svg>
  <div class="rebal-ring-text"><b>${int0(current)}<i>%</i></b><span>${int0(lo)}–${int0(hi)}</span></div></div>`;
}
function rebalCalcHtml({sm,band,style,tol,split,r,floor,M,months,plan,range,trust,lump,gap,cap,steps,sig}){
 const S=split.stockValue,C=split.cash,total=S+C,T=sm.value,pct=v=>Number.isInteger(v)?v+'%':v.toFixed(1)+'%',rows=[];
 const ar=typeof allocResult==='function'?allocResult():null,five=ar?AllocCore.KEYS.map(k=>ar.values[k]):[];
 rows.push(five.every(Number.isFinite)?`台股溫度 ＝ 五項平均：（${five.map(v=>v.toFixed(1)).join(' ＋ ')}）÷ 5 ＝ <b>${T.toFixed(1)}</b>`:`台股溫度：<b>${T.toFixed(1)}</b>`);
 if(style==='balance')rows.push(`目標持股 ＝ 100 − ${T.toFixed(1)} ÷ 2 ＝ ${band.target.toFixed(1)}%；建議區間 ＝ ${band.target.toFixed(1)} ± ${tol} ＝ <b>${range}</b>`);
 else if(band.step&&Array.isArray(steps)){const i=band.step.index,seg=i===0?`${steps[0].max} 以下`:i===steps.length-1?`高於 ${steps[i-1].max}`:`${steps[i-1].max}–${steps[i].max}`;
  rows.push(`級距表：溫度落在「${seg}」那段 → 建議區間 <b>${range}</b>${band.held?'（剛跨過邊界不到 2 點，先沿用原本那段）':''}`);}
 rows.push(`目前持股比例 ＝ 股票市值 ${ntd(S)} ÷（股票市值 ＋ 要投資的現金 ${ntd(C)}）＝ <b>${r.current.toFixed(1)}%</b>${gap?`（${gap}）`:''}`);
 if(cap!=null)rows.push(`保留安全金 ${ntd(floor)} 後，持股最多約 ${cap.toFixed(0)}%`);
 if(r.action==='add'||r.action==='pause'){
  const lo=band.equity[0],need=Math.max(0,lo/100*total-S);
  rows.push(`補到下緣 ＝ ${pct(lo)} × ${ntd(total)} − ${ntd(S)} ＝ ${ntd(need)}`);
  if(floor>0)rows.push(`安全金以上可用的現金 ＝ ${ntd(C)} − 安全金 ${ntd(floor)} ＝ ${ntd(Math.max(0,C-floor))}${style==='balance'?'；建議金額取兩者較小的':''}`);
  if(plan&&!plan.covered&&months>0)rows.push(`分 ${months} 個月：額外總額 ＝ ${pct(lo)} ×（${ntd(total)} ＋ 定期定額 ${ntd(M)} × ${months}）− ${ntd(S)} − ${ntd(M)} × ${months} ＝ ${ntd(plan.extraTotal)}，每月約 ${ntd(plan.extraMonthly)}`);
  else if(plan&&plan.covered&&plan.dcaMonths)rows.push(`只靠定期定額 ${ntd(M)}：約 ${plan.dcaMonths} 個月補到下緣（新投入的錢也會算進總資產）`);
 }
 if(r.action==='add'&&!r.floorHit&&style==='balance')rows.push(`加碼 ${ntd(r.amount)} 後持股約 ${((S+r.amount)/total*100).toFixed(1)}%，剩現金約 ${ntd(C-r.amount)}${floor>0?`（安全金 ${ntd(floor)}）`:''}`);
 if(r.action==='trim'||r.action==='hot')rows.push(`超出上緣 ＝ ${ntd(S)} − ${pct(band.equity[1])} × ${ntd(total)} ＝ ${ntd(Math.max(0,S-band.equity[1]/100*total))}`);
 const tr=trust&&isMarketGuest()?`資料 ${allocMD(trust.date)} 收盤（${trustWhen(trust)}）・可信度 ${TRUST_TEXT[trust.level]}`:trust?[`資料 ${allocMD(trust.date)} 收盤（${trustWhen(trust)}）`,trust.missing?`${trust.missing} 項缺資料`:'',trust.fixed?`5 項中 ${trust.fixed} 項抓不到資料、用備援值（${trust.fallback.map(k=>AllocCore.NAMES[k]).join('、')}）`:'5 項都有資料',
  Number.isFinite(trust.mae)?`公式回測 ${trust.n} 筆，平均差 ${trust.mae.toFixed(1)} 個百分點${trust.inSample?'（樣本內）':''}`:'公式還沒有回測資料',`可信度 ${TRUST_TEXT[trust.level]}`].filter(Boolean).join('・'):'';
 // 2026-12-11 介面精簡: one 明細 row = 最近變化 (chip on the summary, full text and chart inside) ＋ 怎麼算出來的.
 return `<details class="rebal-calc rebal-detail"${rebalOpen.calc?' open':''} ontoggle="rebalOpen.calc=this.open"><summary class="rebal-foot">${sig&&sig.change||''}<span class="rebal-more">明細${mIcon('chevronRight','more-ico')}</span></summary>
  <div class="rebal-changes"><h4>最近變化</h4><p class="rebal-diff">${sig&&sig.diff||'明天起會和前一天比較'}</p>${sig?adviceChartHtml(sig.log):''}</div>
  <h4>怎麼算出來的</h4><ol>${rows.map(x=>`<li>${x}</li>`).join('')}</ol>${lump||''}${sig&&sig.near?`<p class="rebal-near">${sig.near}</p>`:''}${tr?`<p class="rebal-calc-trust">${tr}${mTip('trust')}</p>`:''}<p class="muted">卡片上的金額取整到千或萬、比例取整數；這裡是精確值。</p></details>`;
}
/* ---------- 第 5 批（2026-12-11）：高效與操作 ----------
   - 分批進度：溫度調節建議加碼、金額達要投資現金一成時，建議分 3 次；之後每記一筆手動買進（操作紀錄）算一批。
     計畫存在這台裝置（localStorage，不同步；示範只在記憶體），建議不再是加碼或換風格就清掉。
   - 持倉頁頂端一句持股建議（點「查看」跳到卡片）；市場分頁小圓點＝上次看過之後建議改變了（這台裝置）。 */
let rebalLast=null,demoBatch=null;
const BATCH_KEY='portfolio_add_batches',ADVICE_SEEN_KEY='portfolio_advice_seen';
function readBatch(){if(globalThis.demoMode)return demoBatch;try{const v=JSON.parse(localStorage.getItem(BATCH_KEY)||'null');return v&&typeof v==='object'?v:null;}catch(e){return null;}}
function writeBatch(b){if(globalThis.demoMode){demoBatch=b;return;}try{if(b)localStorage.setItem(BATCH_KEY,JSON.stringify(b));else localStorage.removeItem(BATCH_KEY);}catch(e){}}
// Manual buys recorded after a time (the same filter as 投資計畫's manual-buy check: no schedules, undone or revised entries).
function manualBuysSince(at){
 const t=Date.parse(at||'');if(!Number.isFinite(t)||typeof audit==='undefined'||!Array.isArray(audit))return 0;
 return audit.filter(a=>!a.undone&&!a.undoOf&&!a.revisionOf&&!a.auto&&Date.parse(a.createdAt||'')>t&&PortfolioCore.tradeInput(a)?.direction==='buy').length;
}
function rebalBatch({style,r,shown,kind,cash}){
 const prev=readBatch(),eligible=style==='balance'&&shown.action==='add'&&kind==='add'&&!r.floorHit;
 const b=MarketCore.batchStep(prev,{at:new Date().toISOString(),st:style,amount:eligible?r.amount:0,cash,buys:prev?manualBuysSince(prev.at):0});
 if(JSON.stringify(b.plan)!==JSON.stringify(prev))writeBatch(b.plan);
 if(!b.plan)return '';
 if(b.done>=b.n)return `${b.n} 批都買了，還差約 ${approxMoney(b.remain)}，可以再補一次`;
 if(b.done)return `已完成第 ${b.done}／${b.n} 批，下一批約 ${approxMoney(Math.min(b.per,b.remain))}`;
 return `建議分 ${b.n} 次、每次約 ${approxMoney(b.per)}`;
}
function readAdviceSeen(){try{return JSON.parse(localStorage.getItem(ADVICE_SEEN_KEY)||'null');}catch(e){return null;}}
function writeAdviceSeen(e){try{localStorage.setItem(ADVICE_SEEN_KEY,JSON.stringify({st:e.st,act:e.act,lo:e.lo,hi:e.hi,d:e.d}));}catch(err){}}
const plainAdvice=h=>String(h||'').replace(/<button[\s\S]*?<\/button>/g,'').replace(/<[^>]+>/g,'').trim();
// Work out today's suggestion without showing the market page (the setup steps being open = keep the last one).
function refreshAdviceSummary(){
 if(rebalSetup)return rebalLast;
 try{rebalanceHtml();}catch(e){rebalLast=null;}
 return rebalLast;
}
function paintHoldAdvice(a){
 // 2026-12-11 方案 B: one line at the bottom of the KPI card (inside #kpis, spanning all columns); the dot's color is the action.
 const kpis=document.getElementById('kpis');if(!kpis)return;
 let el=document.getElementById('holdAdvice');
 if(!el){el=document.createElement('div');el.id='holdAdvice';}
 if(el.parentNode!==kpis)kpis.appendChild(el);
 const show=!!a&&typeof isLive==='function'&&isLive()&&!kpis.hidden;
 const tone=!a?'hold':a.cls==='add'?'add':['pause','hot','trim'].includes(a.cls)?'warn':'hold';
 el.hidden=!show;el.className=show?`kpi-advice is-${tone}`:'';el.setAttribute('role','status');
 const small=[a&&a.note,a&&a.date?`依 ${allocMD(a.date)} 收盤`:''].filter(Boolean).join('・');
 el.innerHTML=show?`<span class="kpi-advice-dot" aria-hidden="true"></span><span class="kpi-advice-label">持股建議</span><span class="kpi-advice-text"><b>${plainAdvice(a.text)}</b>${small?`<small>· ${small}</small>`:''}</span><button class="text-btn link-btn" type="button" onclick="openAdviceCard()">查看 ›</button>`:'';
 paintMarketDot(a);
}
function paintMarketDot(a){
 const btn=document.querySelector('.app-nav button[data-page="market"]');if(!btn)return;
 let on=false;const cur=a&&a.entry;
 if(cur&&!globalThis.demoMode){const seen=readAdviceSeen();if(!seen)writeAdviceSeen(cur);else on=MarketCore.adviceChanged(seen,cur);}
 btn.classList.toggle('has-dot',on);
 if(on)btn.setAttribute('aria-label','市場（持股建議有變）');else btn.removeAttribute('aria-label');
 btn.title=on?'持股建議有變，點進去看':'';
}
function renderHoldAdvice(){paintHoldAdvice(typeof marketSettings!=='undefined'&&(marketCache||marketConnection)?refreshAdviceSummary():null);}
function openAdviceCard(){
 setMarketPref(MARKET_VIEW_KEY,marketView='temp');setTab('market');
 const card=document.querySelector('.market-rebal-card');if(!card)return;
 card.scrollIntoView({block:'start',behavior:'instant'});card.classList.remove('is-flash');void card.offsetWidth;card.classList.add('is-flash');
}
window.addEventListener('DOMContentLoaded',()=>renderHoldAdvice());   // the first table render runs before allocation.js loads
// renderKPI rebuilds #kpis → put the line back (no recompute).
if(typeof renderKPI==='function'){const renderKPIBeforeAdvice=renderKPI;renderKPI=function(){const r=renderKPIBeforeAdvice.apply(this,arguments);paintHoldAdvice(rebalLast);return r;};}
if(typeof renderTable==='function'){const renderTableBeforeAdvice=renderTable;renderTable=function(){const r=renderTableBeforeAdvice.apply(this,arguments);renderHoldAdvice();return r;};}
function adviceChartHtml(log){
 const L=(log||[]).filter(x=>[x.cur,x.lo,x.hi].every(Number.isFinite)).slice(-90);
 if(L.length<2)return `<p class="muted advice-empty">建議歷史：這台裝置每天會記一筆，累積 2 天以上就會畫出「持股比例 vs 建議區間」。</p>`;
 const W=320,H=110,l=34,rr=8,t=8,b=20,vals=L.flatMap(x=>[x.cur,x.lo,x.hi]);
 let y0=Math.floor(Math.min(...vals)/10)*10,y1=Math.ceil(Math.max(...vals)/10)*10;if(y1-y0<10)y1=y0+10;
 const X=i=>l+(W-l-rr)*i/(L.length-1),Y=v=>t+(H-t-b)*(1-(v-y0)/(y1-y0)),f=v=>v.toFixed(1);
 const band=L.map((x,i)=>`${f(X(i))},${f(Y(x.hi))}`).concat(L.map((x,i)=>`${f(X(i))},${f(Y(x.lo))}`).reverse()).join(' ');
 const line=L.map((x,i)=>`${f(X(i))},${f(Y(x.cur))}`).join(' '),last=L.at(-1),w=(W-l-rr)/(L.length-1);
 const hits=L.map((x,i)=>`<rect x="${f(X(i)-w/2)}" y="${t}" width="${f(w)}" height="${H-t-b}" fill="transparent"><title>${allocMD(x.d)}：持股 ${x.cur.toFixed(1)}%・區間 ${x.lo}–${x.hi}%${Number.isFinite(x.t)?`・溫度 ${x.t.toFixed(1)}`:''}</title></rect>`).join('');
 const label=`建議歷史，最近 ${L.length} 天：持股比例從 ${L[0].cur.toFixed(1)}% 到 ${last.cur.toFixed(1)}%，最新建議區間 ${last.lo}–${last.hi}%`;
 return `<figure class="advice-chart"><figcaption>建議歷史（這台裝置，最近 ${L.length} 天）${mTip('adviceDiff')}</figcaption>
  <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><line class="ac-grid" x1="${l}" x2="${W-rr}" y1="${f(Y(y0))}" y2="${f(Y(y0))}"/><line class="ac-grid" x1="${l}" x2="${W-rr}" y1="${f(Y(y1))}" y2="${f(Y(y1))}"/>
  <text class="ac-axis" x="${l-4}" y="${f(Y(y1)+4)}" text-anchor="end">${y1}%</text><text class="ac-axis" x="${l-4}" y="${f(Y(y0)+4)}" text-anchor="end">${y0}%</text>
  <polygon class="ac-band" points="${band}"/><polyline class="ac-line" points="${line}"/><circle class="ac-dot" cx="${f(X(L.length-1))}" cy="${f(Y(last.cur))}" r="4"/>
  <text class="ac-axis" x="${l}" y="${H-5}">${allocMD(L[0].d)}</text><text class="ac-axis" x="${W-rr}" y="${H-5}" text-anchor="end">${allocMD(last.d)}</text>${hits}</svg>
  <p class="advice-legend"><span class="ac-key-line"></span>目前持股比例<span class="ac-key-band"></span>建議區間</p></figure>`;
}
/* ---------- 2026-12-10 安全設定：3 步（現金 → 安全金 → 風格）＋確認，畫在持股建議卡裡 ----------
   The draft lives in memory until 完成設定; nothing is saved halfway. */
let rebalSetup=null;
function localISODate(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function rebalDraftSettings(){const n=JSON.parse(JSON.stringify(marketSettings));n.rebalance.cashIds=rebalSetup.cashIds.slice();n.rebalance.cashFloor=rebalSetup.none?0:(Number(rebalSetup.floor)||0);if(rebalSetup.style)n.rebalance.style=rebalSetup.style;return n;}
// step: where to open (1 = from the start; 3 = 改風格). Redoing the setup starts from the current values (2026-12-10 第 2 批).
function startRebalSetup(step=1){
 const split=MarketCore.portfolioSplit(data,marketSettings),r=marketSettings.rebalance,done=MarketCore.rebalanceReady(marketSettings);
 rebalSetup={step:[1,2,3].includes(step)?step:1,cashIds:split.cashRows.filter(c=>c.included).map(c=>c.id),floor:r.cashFloor>0?r.cashFloor:'',none:done&&!(r.cashFloor>0),monthly:'',months:MarketCore.INCOME_DEFAULTS[r.income]?.floorMonths||6,income:r.income||null,answer:null,style:done?rebalanceStyle():null,edit:done,error:''};   // edit: opened from 我的設定 → every step can be saved directly
 renderMarketPage();rebalSetupFocus();
}
function rebalSetupFocus(){const el=document.querySelector('.rebal-setup');if(el){el.scrollIntoView({block:'nearest'});el.querySelector('h3')?.focus({preventScroll:true});}}
function cancelRebalSetup(){rebalSetup=null;renderMarketPage();}
const RS_FLOOR_ERR='請填安全金金額，或勾選「我不保留安全金」。';
function rebalSetupCheck(w){
 if(w.step===2&&!w.income)return '請先選每月有沒有固定收入。';
 if(w.step===2&&!w.none&&!(Number(w.floor)>0))return RS_FLOOR_ERR;
 if(w.step===3&&!w.style)return '請選一種持股風格。';
 return '';
}
// 2026-12-11: opened from 我的設定, change one step and save without walking through the rest.
function rebalSetupSave(){const w=rebalSetup;if(!w)return;const e=rebalSetupCheck(w);if(e){w.error=e;renderMarketPage();return;}finishRebalSetup();}
function rebalSetupGo(d){
 const w=rebalSetup;if(!w)return;w.error='';
 if(d>0&&w.step===2&&!w.income){w.error='請先選每月有沒有固定收入。';renderMarketPage();return;}
 if(d>0&&w.step===2&&!w.none&&!(Number(w.floor)>0)){w.error=RS_FLOOR_ERR;renderMarketPage();return;}
 if(d>0&&w.step===3&&!w.style){w.error='請選一種持股風格。';renderMarketPage();return;}
 w.step=Math.min(4,Math.max(1,w.step+d));renderMarketPage();rebalSetupFocus();
}
function rebalSetupCash(id,on){const w=rebalSetup;if(!w)return;w.cashIds=on?[...new Set([...w.cashIds,id])]:w.cashIds.filter(x=>x!==id);}
function rebalSetupFloor(v){const w=rebalSetup;if(!w)return;w.floor=v;if(Number(v)>0)w.none=false;const nb=document.getElementById('rsNone');if(nb&&Number(v)>0)nb.checked=false;rebalSetupEffect();}
function rebalSetupNone(on){const w=rebalSetup;if(!w)return;w.none=!!on;rebalSetupEffect();}
function rebalSetupMonthly(){const w=rebalSetup;if(!w)return;w.monthly=document.getElementById('rsMonthly').value;w.months=Number(document.getElementById('rsMonths').value)||6;
 const v=Math.round((Number(w.monthly)||0)*w.months);if(v>0){w.floor=v;w.none=false;const f=document.getElementById('rsFloor');if(f)f.value=v;const nb=document.getElementById('rsNone');if(nb)nb.checked=false;}rebalSetupEffect();}
function rebalSetupEffect(){
 const el=document.getElementById('rsEffect');if(!el||!rebalSetup)return;
 if(rebalSetup.error===RS_FLOOR_ERR&&(rebalSetup.none||Number(rebalSetup.floor)>0)){rebalSetup.error='';document.querySelector('.rebal-setup .rs-error')?.remove();}
 const split=MarketCore.portfolioSplit(data,rebalDraftSettings()),floor=rebalSetup.none?0:(Number(rebalSetup.floor)||0),total=split.stockValue+split.cash;
 if(!(total>0)){el.textContent='還沒有股票或計入的現金，完成後新增持倉就會開始計算。';return;}
 if(floor>=split.cash&&floor>0){el.innerHTML=`安全金比計入的現金（${approxMoney(split.cash)}）還多，建議會一直是「暫不加碼」。`;el.className='rs-effect is-warn';return;}
 const avail=Math.max(0,split.cash-floor);
 el.className='rs-effect'+(floor>0?'':' is-warn');
 el.innerHTML=`這樣設定，持股最多約 <b>${((split.stockValue+avail)/total*100).toFixed(0)}%</b>，最多可以再投入約 <b>${approxMoney(avail)}</b>。${floor>0?'':'（不保留安全金：所有計入的現金都可能被建議拿來投資）'}`;
}
function rebalSetupIncome(k){const w=rebalSetup;if(!w||!MarketCore.INCOMES.includes(k))return;w.income=k;w.months=MarketCore.INCOME_DEFAULTS[k].floorMonths;w.error='';renderMarketPage();}
function rebalSetupAnswer(a){const w=rebalSetup;if(!w)return;w.answer=a;if(!w.style)w.style=a==='yes'?'balance':'long';renderMarketPage();}
function rebalSetupStyle(k){const w=rebalSetup;if(!w||!MarketCore.REBAL_STYLES.includes(k))return;w.style=k;w.error='';renderMarketPage();}
function rebalStylePreview(k){
 const n=rebalDraftSettings();n.rebalance.style=k;
 const sm=typeof allocSmoothed==='function'?allocSmoothed():null;if(!sm)return '溫度資料還不足，有資料後才會顯示建議。';
 const hist=k==='long'&&typeof allocSmoothedHistory==='function'?allocSmoothedHistory(20):null;
 const band=MarketCore.rebalanceBand(sm.value,n,k,hist),split=MarketCore.portfolioSplit(data,n);
 const r=MarketCore.rebalance({stockValue:split.stockValue,cash:split.cash,equity:band.equity,cashFloor:n.rebalance.cashFloor,mode:band.mode,hotAction:n.rebalance.hotAction||'pause'});
 if(!r)return '還沒有股票或計入的現金。';
 const act=r.action==='add'?(r.floorHit?'現金已不高於安全金，暫不加碼':k==='long'?`離目標約 ${approxMoney(r.amount)}，會建議分月慢慢補上`:`可加碼約 ${approxMoney(r.amount)}，建議分 3 次`):r.action==='trim'?`高於上緣約 ${approxMoney(r.amount)}，可考慮減碼`:r.action==='hot'?'高於上緣，暫停加碼':r.action==='pause'?'過熱，暫停加碼':'在區間內，維持即可';
 const f=v=>Number.isInteger(v)?v:v.toFixed(1);
 return `以現在的溫度（${sm.value.toFixed(1)}・${riskLevel(sm.value).name}）：建議區間 ${f(band.equity[0])}–${f(band.equity[1])}%，${act}。`;
}
function rebalSetupHtml(){
 const w=rebalSetup,split=MarketCore.portfolioSplit(data,rebalDraftSettings()),g=typeof GLOSSARY!=='undefined'?GLOSSARY:{};
 const stepNames=['要投資的現金','安全金','持股風格','確認'];
 const prog=`<ol class="rs-progress" aria-label="設定進度">${stepNames.map((n,i)=>`<li class="${i+1===w.step?'is-on':i+1<w.step?'is-done':''}">${i+1<4?i+1+'. ':''}${n}</li>`).join('')}</ol>`;
 const err=w.error?`<p class="rs-error" role="alert">${safeText(w.error)}</p>`:'';
 const editing=w.edit&&w.step<4;
 const nav=(next,nextLabel='下一步')=>`<div class="setup-actions rs-nav">${editing?'<button class="btn primary" type="button" onclick="rebalSetupSave()">儲存</button>':''}${w.step>1?'<button class="btn" type="button" onclick="rebalSetupGo(-1)">上一步</button>':''}<button class="btn${editing?'':' primary'}" type="button" onclick="${next}">${nextLabel}</button><button class="text-btn" type="button" onclick="cancelRebalSetup()">${w.edit?'取消':'稍後再說'}</button></div>`;
 let body='';
 if(w.step===1){
  const rows=split.cashRows.map(c=>`<label class="temp-cash"><input type="checkbox" ${w.cashIds.includes(c.id)?'checked':''} onchange="rebalSetupCash('${safeText(c.id)}',this.checked)"><span>${safeText(c.name||c.code)}</span><b>${ntd(c.value)}</b></label>`).join('');
  body=`<h3 tabindex="-1">哪些現金要拿來投資？</h3><p class="muted">只勾選打算拿來買股票的帳戶。生活費、緊急預備金不要勾，它們不會被算進建議。</p>
   ${rows?`<div class="rs-cash">${rows}</div>`:'<p class="rs-effect is-warn">持倉裡還沒有現金帳戶。建議先到持倉頁新增要拿來投資的現金（例如證券戶的交割帳戶），持股建議才算得準。也可以先完成設定，之後再加。</p>'}${err}${nav('rebalSetupGo(1)')}`;
 }else if(w.step===2){
  const inc=k=>`<label><input type="radio" name="rsIncome" ${w.income===k?'checked':''} onchange="rebalSetupIncome('${k}')"> ${INCOME_TEXT[k]}</label>`;
  body=`<h3 tabindex="-1">安全金要留多少？</h3>
   <fieldset class="rs-question"><legend>你每月有固定收入嗎？${mTip('income')}</legend>${MarketCore.INCOMES.map(inc).join('')}</fieldset>
   <p class="muted">${safeText(g.cashFloor?.short||'')}${w.income?`建議先留 ${MarketCore.INCOME_DEFAULTS[w.income].floorMonths} 個月生活費${w.income==='none'?'（可先扣掉每月退休金）':''}。`:''}</p>
   <label class="rs-field">安全金（TWD）<input id="rsFloor" type="number" min="0" step="1000" inputmode="numeric" placeholder="例：300000" value="${w.none?'':safeText(w.floor)}" oninput="rebalSetupFloor(this.value)"></label>
   <div class="rs-calc"><span>不知道要留多少？</span><label>每月生活費<input id="rsMonthly" type="number" min="0" step="1000" inputmode="numeric" value="${safeText(w.monthly)}"></label><label>×<select id="rsMonths">${[3,6,12,24].map(m=>`<option value="${m}" ${w.months===m?'selected':''}>${m} 個月</option>`).join('')}</select></label><button class="btn" type="button" onclick="rebalSetupMonthly()">算出金額</button></div>
   <label class="rs-none"><input id="rsNone" type="checkbox" ${w.none?'checked':''} onchange="rebalSetupNone(this.checked)"> 我不保留安全金（所有計入的現金都可以拿來投資）</label>
   <p id="rsEffect" class="rs-effect" role="status"></p>${err}${nav('rebalSetupGo(1)')}`;
 }else if(w.step===3){
  const rec=w.answer==='yes'?'balance':w.answer==='no'?'long':null;
  const card=k=>`<button type="button" class="rs-style${w.style===k?' is-on':''}" aria-pressed="${w.style===k}" onclick="rebalSetupStyle('${k}')"><b>${STYLE_TEXT[k]}${rec===k?'<em>建議</em>':''}</b><span>${safeText((k==='balance'?g.balanceStyle:g.longStyle)?.short||'')}</span><small>${safeText(rebalStylePreview(k))}</small></button>`;
  body=`<h3 tabindex="-1">選擇持股風格</h3>
   <fieldset class="rs-question"><legend>市場很熱時，你願意賣掉一部分股票嗎？</legend><label><input type="radio" name="rsAnswer" ${w.answer==='yes'?'checked':''} onchange="rebalSetupAnswer('yes')"> 願意，想跟著溫度調整</label><label><input type="radio" name="rsAnswer" ${w.answer==='no'?'checked':''} onchange="rebalSetupAnswer('no')"> 不太願意，想長期持有</label></fieldset>
   <div class="rs-styles">${card('long')}${card('balance')}</div>${err}${nav('rebalSetupGo(1)')}`;
 }else{
  const cash=split.cashRows.filter(c=>w.cashIds.includes(c.id)),floor=w.none?0:Number(w.floor)||0;
  body=`<h3 tabindex="-1">確認設定</h3><dl class="rs-summary"><div><dt>每月收入</dt><dd>${INCOME_TEXT[w.income]||'—'}</dd></div><div><dt>要投資的現金</dt><dd>${cash.length} 個帳戶，共 ${ntd(cash.reduce((a,c)=>a+c.value,0))}</dd></div><div><dt>安全金</dt><dd>${floor>0?ntd(floor):'不保留'}</dd></div><div><dt>持股風格</dt><dd>${STYLE_TEXT[w.style]||'—'}</dd></div></dl>
   <p class="muted">之後可以從卡片右上的設定圖示改其中一項。</p>${nav('finishRebalSetup()','完成設定')}`;
 }
 const html=`<div class="temp-rebal rebal-setup">${prog}${body}</div>`;
 if(w.step===2)setTimeout(rebalSetupEffect,0);
 return html;
}
function finishRebalSetup(){
 const w=rebalSetup;if(!w||!w.style){rebalSetupGo(0);return;}
 const next=rebalDraftSettings();next.rebalance.style=w.style;next.rebalance.setupAt=localISODate();
 if(w.income){next.rebalance.income=w.income;const p=JSON.stringify(next.rebalance.pace||null);if(!next.rebalance.pace||Object.values(MarketCore.INCOME_DEFAULTS).some(x=>JSON.stringify(x.pace)===p))next.rebalance.pace={...MarketCore.INCOME_DEFAULTS[w.income].pace};}
 try{MarketCore.validate(next);marketSettings=next;save();rebalSetup=null;}catch(e){w.error=e.message;}
 renderMarketPage();
}
if(typeof PRIVACY_GUARDED!=='undefined')PRIVACY_GUARDED.push('startRebalSetup','finishRebalSetup','rebalSetupSave','rerunRebalSetup');
// 風控溫度 details inside the overview card: scale, notes, four parts and the explanation.
function riskDetailHtml(t,ok){
 const s=marketSettings,steps=s.temperature.steps;
 const help=`<p class="muted temp-help" id="tempHelp" ${marketHelpOpen?'':'hidden'}>四項指標各自換算成「在自己近 ${s.temperature.window} 個交易日中的百分位」，再依權重加權平均：大盤位階、外資動向（現貨 20 日累計＋期貨未平倉）、融資 20 日變化、成交量比。缺資料的項目權重會分給其他項。回測顯示偏冷（低溫）多出現在回檔低點附近；過熱常持續很久，所以預設只暫停加碼、不大幅減碼。持股比例以「股票市值 ÷（股票＋計入現金）」計算；這裡的「持股」包含債券類持倉，貸款不計。安全金＝加碼後至少要保留的現金，用來保護緊急預備金，可在持股建議卡或設定頁修改。區間與門檻都依你的設定計算，僅供參考，不是投資建議，也不會修改持倉。</p>`;
 const head=`<div class="ov-detail-head"><h3>風控溫度・四項指標（只供對照）<button class="icon-action" data-icon="info" title="計算說明" aria-label="計算說明" aria-expanded="${marketHelpOpen}" aria-controls="tempHelp" onclick="toggleMarketHelp()">${typeof actionIcon==='function'?actionIcon('info'):'ⓘ'}</button></h3></div>`;
 if(!ok)return `${head}${help}<p class="muted">${marketCache?.market?'大盤資料不足，暫時無法計算溫度。':'尚未取得大盤資料。按「讀取最新資料」，或等服務排程更新。'}</p>`;
 const notes=[];
 if(t.missing.length)notes.push('缺 '+t.missing.map(k=>MarketCore.TEMP_NAMES[k]).join('、')+(t.missing.includes('index')&&!s.indexCode?'（設定頁填大盤代號）':''));
 if(t.short)notes.push(`資料未滿 ${s.temperature.window} 日，以較短期間計算`);
 if(t.pending>0)notes.push(`服務回補中，尚缺 ${t.pending} 天`);
 const parts=MarketCore.TEMP_KEYS.map(k=>{const p=t.parts[k],u=t.used.find(x=>x.key===k);return `<div class="temp-part${p?'':' is-missing'}"><span>${MarketCore.TEMP_NAMES[k]}</span><div class="temp-part-bar"><i style="width:${p?Math.max(2,p.value):0}%"></i></div><b>${p?p.value.toFixed(0):'—'}</b><small>${u?'權重 '+u.weight.toFixed(0)+'%':'未計入'}${p?.partial?'・僅一項':''}</small></div>`;}).join('');
 return `${head}${help}<div class="temp-gauge">${tempScaleHtml(t,steps)}</div>${notes.length?`<p class="temp-notes">${notes.map(safeText).join('・')}</p>`:''}<div class="temp-parts">${parts}</div>`;
}
// One card for the three temperatures: tiles on top, the open tile's details, then the rebalance (driven by 風控溫度 only).
const RISK_LEVELS=['低溫','偏冷','中性','偏熱','過熱'];
function riskLevel(v){const i=Math.min(4,Math.max(0,Math.floor((v>=100?99.9:v)/20)));return {index:i,name:RISK_LEVELS[i]};}
// 2026-12-09 (A＋B): monitoring card (tabs: 台股溫度｜風控 對照｜美股) and the rebalance card; side by side on wide screens.
function overviewCardHtml(){
 const s=marketSettings,t=MarketCore.marketTemperature(marketCache,s),u=s.us||{},hasUs=!!u.indexCode;
 const us=hasUs?MarketCore.usTemperature(marketCache,s):null,ar=typeof allocResult==='function'?allocResult():null;
 const ok=!!(marketCache?.market&&t.value!=null);
 let open=marketOverview;if(open==='us'&&!hasUs)open='alloc';if(open==='alloc'&&!ar)open='risk';if(open==='risk'&&!riskVisible())open=ar?'alloc':hasUs?'us':'risk';
 // 2026-12-11 介面精簡: the open temperature is one wide tile (number, level, level scale, data date); the others are small
 // pills next to the heading (tap = switch). Whole numbers on the card; decimals stay in 明細.
 const avg=ar&&!ar.missing.length?(100-ar.holding)*2:null,lv=ok?riskLevel(t.value):null;
 const info={alloc:ar?{label:'台股溫度',short:'台股',v:avg,lv:avg==null?null:riskLevel(avg),scale:typeof allocScaleHtml==='function'?allocScaleHtml(avg):'',date:ar.date?allocMD(ar.date):''}:null,
  risk:riskVisible()?{label:'風控溫度',short:'風控',v:ok?t.value:null,lv,ref:'對照'}:null,
  us:hasUs?{label:'美股溫度',short:'美股',v:us.value,lv:us.level,ref:'參考',scale:us.value==null||typeof allocScaleHtml!=='function'?'':allocScaleHtml(us.value,'美股溫度')}:null};
 const main=k=>{const x=info[k];return `<div class="ov-tile ov-main is-on" data-tile="${k}"><div class="ov-main-top"><span class="ov-label">${x.label}${x.ref?`<em class="ov-ref">${x.ref}</em>`:''}</span>${x.date?`<span class="ov-date" title="大盤資料日期">${mIcon('clock')}${x.date}</span>`:''}</div><span class="ov-val"><b class="${k==='risk'?'temp-value':''}">${x.v==null?'—':int0(x.v)}</b><small class="us-level-${x.lv?x.lv.index:'none'}">${x.v==null?'資料不足':x.lv.name}</small></span>${x.scale||''}</div>`;};
 const pill=k=>{const x=info[k];return `<button type="button" role="tab" class="ov-tile ov-pill" data-tile="${k}" aria-selected="false" aria-label="${x.label} ${x.v==null?'資料不足':int0(x.v)}${x.ref?'（'+x.ref+'）':''}" onclick="setMarketOverview('${k}')"><span class="ov-label">${x.short}</span><b>${x.v==null?'—':int0(x.v)}</b>${x.ref?`<em class="ov-ref">${x.ref}</em>`:''}</button>`;};
 const pills=['alloc','risk','us'].filter(k=>info[k]&&k!==open).map(pill).join('');
 const detail=open==='risk'?riskDetailHtml(t,ok):open==='alloc'?allocDetailHtml():usDetailHtml(us);
 const gearTo={alloc:'allocBlock',risk:'marketTempBlock',us:'marketWatchBlock'}[open];
 const switched=marketOverviewSwitched;marketOverviewSwitched=false;
 // 2026-12-10 版面整理: 持股建議 first (left and wider on desktop, top on phones), then 市場溫度.
 return `<div class="market-temp-grid"><div class="card market-rebal-card"><div class="section-heading"><h2>持股建議</h2>${rebalGearHtml()}</div>${rebalanceHtml()}</div>
 <div class="card market-temp-card market-overview"><div class="section-heading"><h2>市場溫度</h2><div class="ov-pills" role="tablist" aria-label="切換溫度">${pills}</div><button class="icon-action" title="溫度設定" aria-label="溫度設定" onclick="openMarketSettings('${gearTo}')">${SLIDERS_ICON}</button></div>
  ${info[open]?main(open):''}
  <div class="ov-detail${switched?' is-switched':''}" data-open="${open}" role="tabpanel">${detail}</div>
 </div></div>`;
}
// 2026-12-11 介面精簡: 我的設定 (style, cash accounts, safety cash) live in the card's gear menu; each opens that step.
function rebalGearHtml(){
 const s=marketSettings,split=MarketCore.portfolioSplit(data,s),picked=split.cashRows.filter(c=>c.included).length,floor=s.rebalance.cashFloor;
 const item=(icon,label,fn)=>`<button class="text-btn" type="button" onclick="this.closest('details').open=false;${fn}">${mIcon(icon)}<span>${label}</span></button>`;
 return `<details class="rebal-gear"><summary class="icon-action" title="持股建議設定" aria-label="持股建議設定">${SLIDERS_ICON}</summary><div class="market-more-menu rebal-mine" role="group" aria-label="我的設定">
  ${item('sliders',STYLE_TEXT[rebalanceStyle()],'startRebalSetup(3)')}${item('wallet',`投資用現金 ${picked} 個帳戶`,'startRebalSetup(1)')}${item('shield',floor>0?`安全金 ${approxMoney(floor)}`:'不保留安全金','startRebalSetup(2)')}
  <button class="text-btn" type="button" onclick="this.closest('details').open=false;openMarketSettings('marketTempBlock')">更多設定</button></div></details>`;
}
// The gear menu closes when tapping elsewhere.
document.addEventListener('click',e=>{document.querySelectorAll('details.rebal-gear[open]').forEach(d=>{if(!d.contains(e.target))d.open=false;});});
function toggleMarketCash(id,on){
 const next=JSON.parse(JSON.stringify(marketSettings)),all=data.filter(r=>r.cls==='現金').map(r=>r._id);
 let ids=next.rebalance.cashIds==null?all.slice():next.rebalance.cashIds.filter(x=>all.includes(x));
 ids=on?[...new Set([...ids,id])]:ids.filter(x=>x!==id);
 next.rebalance.cashIds=ids;
 try{MarketCore.validate(next);marketSettings=next;save();}catch(e){alert(e.message);}
 renderMarketPage();
 document.querySelector('.temp-cash-list')?.setAttribute('open','');
}
function renderMarketPage(){
 const el=document.getElementById('marketBody');if(!el)return;
 if(!marketConnection&&!marketCache){
  el.innerHTML=`<div class="card market-empty"><h2>市場觀測</h2><p>依持倉自動建立觀察清單，顯示近 250 日位階、均線乖離與價值區／升溫區標籤。需要連上市場資料服務：自己部署一個，或貼上別人分享的唯讀連線碼（只看大盤溫度與持股建議）。</p><button class="btn primary" onclick="focusSetting('marketPanel')">設定市場資料來源</button></div>`+overviewCardHtml();return;
 }
 const guest=isMarketGuest(),view=guest?'temp':marketView;
 const stale=MarketCore.isStale(marketCache?.updatedAt),failed=(marketCache?.errors||[]).length;
 const when=marketCache?.updatedAt?new Date(marketCache.updatedAt).toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'',status=when||'尚未取得資料';
 const mdate=MarketCore.marketTemperature(marketCache,marketSettings).dataDate;
 const views=guest?'':`<div class="seg market-views" role="tablist" aria-label="市場檢視"><button role="tab" class="${view==='temp'?'on':''}" aria-selected="${view==='temp'}" onclick="setMarketView('temp')">溫度</button><button role="tab" class="${view==='items'?'on':''}" aria-selected="${view==='items'}" onclick="setMarketView('items')">標的</button></div>`;
 el.innerHTML=`<div class="market-toolbar">${views}<p class="market-status" title="${when?`價格更新 ${safeText(when)}`:'尚未取得資料'}${mdate?`・大盤資料至 ${marketDate(mdate)}`:''}">${when?mIcon('clock'):''}<span>${safeText(status)}</span>${marketCache?.updatedAt&&stale?' <span class="market-label is-stale">資料過期</span>':''}${failed?` <span class="market-label is-warn">${failed} 檔更新失敗</span>`:''}${!guest&&serviceCodeState()==='old'?` <button class="text-btn link-btn market-code-warn" type="button" onclick="focusSetting('marketPanel');setTimeout(openMarketRedeploy,60)">市場服務需要更新服務程式</button>`:''}</p>
  <div class="market-actions"><button class="btn market-refresh" title="讀取最新資料（缺資料時會自動請服務重新抓取）" aria-label="讀取最新資料" onclick="loadMarket({fill:true})" ${marketBusy?'disabled':''}>${mIcon('refresh')}<span>更新</span></button>${guest?`<button class="btn" onclick="openMarketSettings()">設定</button>`:`<details class="market-more"><summary class="icon-action" aria-label="更多操作" title="更多操作">${typeof actionIcon==='function'?actionIcon('more'):'⋯'}</summary><div class="market-more-menu"><button class="text-btn" onclick="this.closest('details').open=false;loadMarket({refresh:true})" ${marketBusy?'disabled':''}>強制重新抓取全部（約 1 分鐘）</button><button class="text-btn" onclick="this.closest('details').open=false;openMarketSettings()">市場資料設定</button></div></details>`}</div>
  ${marketMessage?`<p class="status-note market-message" role="status">${safeText(marketMessage)}</p>`:''}</div>`+(view==='items'?itemsCardHtml():overviewCardHtml()+(guest?guestNoteHtml():''));
 const sel=document.getElementById('marketSort');if(sel)sel.value=marketSort;
 // 第 5 批: the card is on screen → this suggestion has been seen (clears the tab dot); the holdings line follows too.
 if(view==='temp'&&typeof tab!=='undefined'&&tab==='market'&&rebalLast&&rebalLast.entry&&!globalThis.demoMode)writeAdviceSeen(rebalLast.entry);
 paintHoldAdvice(rebalLast);
}
/* ---------- Settings panel ---------- */
// 2026-12-11 設定頁改版：市場服務縮成一行（狀態 chip＋分享＋⋯）；常用＝「我的持股建議」卡；
// 不常調整＝灰色列（觀察與標籤、台股溫度怎麼算、設定教學），點開才編輯。所有欄位 id 不變，存檔函式照舊。
function svcMenu(items){
 return `<details class="set-menu"><summary class="btn icon-only" aria-label="更多：${items.map(i=>i[0]).join('、')}">${icon('more')}</summary><div class="set-menu-list">${items.map(([t,f])=>`<button type="button" onclick="this.closest('details').open=false;${f}">${t}</button>`).join('')}</div></details>`;
}
function marketWizardHtml(){
 return wizHtml('market',[
  {ic:'code',label:'建專案',title:'建立 Google 專案',body:`<div class="set-chips">${setChip('alert','另開新專案，別覆蓋同步服務','warn')}${setChip('code','只要 Code.gs')}</div><div class="setup-actions"><a class="btn" href="https://script.google.com/home/start" target="_blank" rel="noopener noreferrer">${icon('external')}開啟 Apps Script</a><button class="btn" type="button" onclick="copyMarketCode()">${icon('copy')}複製服務程式</button><button class="text-btn" type="button" onclick="downloadMarketCode()">下載 Code.gs</button></div><p id="marketCopyStatus" class="status-note" role="status"></p>`},
  {ic:'key',label:'驗證碼',title:'設定驗證碼',body:`<div class="setup-actions"><button class="btn" type="button" onclick="generateMarketToken()">${icon('key')}產生新驗證碼</button></div><input id="generatedMarketToken" readonly hidden aria-label="新產生的市場服務驗證碼" onclick="this.select()"><p class="wiz-p">專案設定 → 指令碼屬性 → 新增 <code>MARKET_TOKEN</code>，貼上驗證碼。</p>`},
  {ic:'clock',label:'排程',title:'授權並排程',body:`<p class="wiz-p">函式選 <code>installTriggers</code> → 執行 → 完成授權。</p><div class="set-chips">${setChip('clock','每天 07:00・21:30 自動更新')}${setChip('info','第一次補資料約 1–2 小時')}</div>`},
  {ic:'upload',label:'部署',title:'部署成網頁應用程式',body:`<p class="wiz-p">部署 → 新增部署 → 網頁應用程式，複製 /exec 網址。</p><div class="set-chips">${setChip('','執行身分：我')}${setChip('','存取：任何人')}</div>`},
  {ic:'link',label:'連線',title:'填入網址與驗證碼',body:`<p class="wiz-p">電腦與手機各填一次；之後持倉頁的「更新報價」也走這個服務。</p><div class="setup-actions"><button class="btn primary" type="button" onclick="openMarketForm()">填入網址與驗證碼</button></div>`},
  {ic:'download',label:'補歷史',title:'（選用）一次補齊大盤歷史',body:`<p class="wiz-p">不做也能用，服務會在背景慢慢補。想一次補齊：在自己的電腦執行 <code>tools/seed-market.cjs</code>（步驟寫在檔案開頭），約 20–30 分鐘。</p>`}]);
}
function openMarketForm(){marketFormOpen=true;const row=document.getElementById('marketConnRow');if(row){row.open=true;row.scrollIntoView({block:'nearest'});document.getElementById('marketServiceUrl')?.focus();}else renderMarketSettings();}
function marketConnForm(connected){
 return `<form class="private-link-form" onsubmit="event.preventDefault();connectMarketService()"><label for="marketServiceUrl">市場服務網址</label><input id="marketServiceUrl" type="url" value="${safeText(marketConnection?.url||'')}" placeholder="https://script.google.com/macros/s/…/exec" required><label for="marketServiceToken">市場服務驗證碼</label><input id="marketServiceToken" type="password" autocomplete="off" spellcheck="false" placeholder="${connected?'沒改網址可留空，沿用已存的驗證碼':'貼上 64 字元驗證碼'}"><div class="setup-actions"><button class="btn primary" type="submit">測試並儲存市場連線</button>${connected?'<button class="btn" type="button" onclick="marketFormOpen=false;renderMarketSettings()">取消</button>':''}</div><p id="marketConnectionStatus" class="status-note" role="status"></p></form>`;
}
function marketStatusLine(){
 const list=marketWatchlist(),note=marketConnNote?`<p class="status-note svc-note" role="status">${safeText(marketConnNote)}</p>`:'';
 if(isMarketGuest()){
  const n=guestQuoteItems().length,over=n-GUEST_QUOTE_MAX;
  return `<div class="setup-status svc-line"><span class="svc-dot" aria-hidden="true"></span><h3>市場服務</h3><div class="set-chips">${setChip('key','已用唯讀連線碼連接','ok')}${setChip('clock','每天 07:00・21:30')}${setChip('chart','報價最多 '+GUEST_QUOTE_MAX+' 檔')}</div><div class="svc-act">${svcMenu([['中斷連線','disconnectMarketService()']])}</div>${over>0?`<p class="set-warn guest-over">${icon('alert')}<span>報價由分享者的服務代抓，一次最多 ${GUEST_QUOTE_MAX} 檔。你有 ${n} 檔，超過的 ${over} 檔不會自動更新；建議自己部署市場資料服務（請分享者協助）。</span></p>`:''}${note}</div>`;
 }
 return `<div class="setup-status svc-line"><span class="svc-dot" aria-hidden="true"></span><h3>市場服務</h3><div class="set-chips">${setChip('check','已連線','ok')}${serviceCodeHtml()}${setChip('clock','每天 07:00・21:30')}${setChip('eye','觀察 '+list.length+' 檔')}${setChip('chart','報價 ✓')}</div><div class="svc-act"><button class="btn svc-share" type="button" onclick="openFamilyShare()">${icon('share')}分享唯讀碼</button>${svcMenu([['修改連線','marketFormOpen=true;renderMarketSettings()'],['中斷連線','disconnectMarketService()']])}</div>${serviceCodeWarnHtml()}${note}</div>`;
}
function renderMarketSettings(){
 const el=document.getElementById('marketSetupBody');if(!el)return;
 const mineEl=document.getElementById('marketMineBody');
 const mine=`<section class="setting-block set-card" id="marketTempBlock"><div class="set-card-head"><span class="set-tile">${icon('sliders')}</span><h3>我的持股建議</h3>${rerunSetupHtml()}</div>${isMarketGuest()?`<p class="set-note">${icon('shield')}安全金＝一定要保留、不拿去投資的現金（例如緊急預備金），加碼建議會扣掉。</p>`:''}${temperatureSettingsForm()}</section>`;
 if(isMarketGuest()){el.innerHTML=marketStatusLine();if(mineEl)mineEl.innerHTML=mine;return;}
 const s=marketSettings,l=s.labels,connected=!!marketConnection;
 if(connected)el.innerHTML=marketStatusLine()+(marketFormOpen?`<div class="set-card">${marketConnForm(true)}</div>`:'');
 else el.innerHTML=`<div class="set-entries">${setEntryHtml({ic:'key',accent:true,title:'我有唯讀連線碼',sub:'別人分享的，不用自己架設',body:`<div class="setup-actions"><button class="btn primary" type="button" onclick="focusSetting('cloudPanel');document.getElementById('connectPasteInput')?.focus()">到「同步」貼上</button></div>`})}${setEntryHtml({ic:'wrench',title:'自己架設',sub:'多了個股位階、熱力圖與報價',body:`<div class="set-chips">${setChip('clock','約 15 分鐘')}${setChip('check','免費')}</div>`})}</div>
  <div class="set-card setup-guide">${setupAgainNote('用下方「手動輸入網址與驗證碼」填原本的市場服務網址與驗證碼；其他裝置已連線的話，也可以用那台產生的連線碼。')}${marketWizardHtml()}</div>
  <div class="set-rows">${setRowHtml({id:'marketConnRow',ic:'edit',label:'手動輸入網址與驗證碼',open:marketFormOpen,attrs:' ontoggle="marketFormOpen=this.open"',body:marketConnForm(false)})}</div>${marketConnNote?`<p class="status-note" role="status">${safeText(marketConnNote)}</p>`:''}`;
 const codes=[s.indexCode,s.us?.indexCode,s.us?.vixCode].filter(Boolean);
 const watch=setRowHtml({id:'marketWatchBlock',cls:'setting-block',ic:'eye',label:'觀察與標籤',value:safeText([...codes,'自選 '+s.watch.length].join('・')),attrs:advRowAttr('watchRow'),body:`<form class="market-settings-form" onsubmit="event.preventDefault();saveMarketSettings()">
  ${codeField('ms_index','大盤',s.indexCode,'溫度用',[['^TWII','台股加權指數']],'^TWII','flag')}
  ${codeField('ms_us_index','美股指數',s.us.indexCode,'選用',[['VOO','標普 500'],['QQQ','那斯達克 100']],'例：VOO','globe')}
  ${codeField('ms_us_vix','VIX',s.us.vixCode,'溫度用',[['^VIX','美股波動指數']],'^VIX','pulse')}
  <p class="watch-moved">${icon('eye')}<span>自選觀察標的 ${s.watch.length} 檔，在「市場」分頁管理</span><button class="text-btn" type="button" onclick="setTab('market');toggleWatchAdd()">前往 ›</button></p>
  <details class="adv-settings set-sub"${advAttr('watch')}><summary>${icon('bars')}位階與標籤門檻</summary><div class="adv-grid">
  <label>位階回看天數<input id="ms_lookback" type="number" min="120" max="500" step="1" value="${s.position.lookback}"></label>
  <label>位階分級門檻（4 個遞增數字）<input id="ms_bands" value="${s.position.bands.join(', ')}"></label>
  <label>價值區：位階低於<input id="ms_value" type="number" step="any" value="${l.valueMaxPosition}"></label>
  <label>升溫區：位階高於<input id="ms_heat" type="number" step="any" value="${l.heatMinPosition}"></label>
  <label>升溫區：20 日漲幅高於（%）<input id="ms_ret" type="number" step="any" value="${l.heatMinReturn20}"></label>
  <label>升溫區：量比高於<input id="ms_vol" type="number" step="any" value="${l.heatMinVolRatio}"></label></div></details>
  <div class="setup-actions set-foot"><button class="text-btn" type="button" onclick="resetMarketSettings()">恢復預設</button><button class="btn primary" type="submit" aria-label="儲存門檻">儲存</button></div><p id="marketSettingsStatus" class="status-note" role="status"></p></form>`});
 const alloc=typeof allocSettingsHtml==='function'?allocSettingsHtml():'';   // 2026-12-10: read-only note, the formula lives in allocation-core.js
 const old=serviceCodeState()==='old';
 const tutorial=connected?setRowHtml({id:'marketRedeployRow',ic:'upload',label:'更新服務程式',value:old?'需要更新':'程式有更新時',open:old,cls:'setup-guide',body:redeployGuideHtml({copy:"copyMarketCode('marketRedeployStatus')",download:"downloadMarketCode('marketRedeployStatus')",statusId:'marketRedeployStatus',project:'市場服務',check:'checkMarketServiceCode()'})})+setRowHtml({ic:'book',label:'從頭架設教學',value:'換新專案才需要',cls:'setup-guide',body:marketWizardHtml()}):'';
 const mineHtml=mine+`<div class="set-rows">${watch}${alloc}${tutorial}</div>`;
 if(mineEl)mineEl.innerHTML=mineHtml;else el.insertAdjacentHTML('beforeend',mineHtml);
}
const marketRowOpen={};
function advRowAttr(k){return `${marketRowOpen[k]?' open':''} ontoggle="marketRowOpen['${k}']=this.open"`;}
const STYLE_SUB={long:'每月固定節奏',balance:'冷加碼・熱暫停'};
const HOT_SHORT={pause:'只暫停加碼',trim:'可以減碼'};
function tsPickStyle(btn,k){
 const f=btn.closest('form');document.getElementById('ts_style').value=k;
 f.querySelectorAll('.ts-style-opt').forEach(b=>{const on=b===btn;b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on));});
 tsDirty(f);
}
// 「有改動才亮」：改了任何欄位，儲存鈕變主要按鈕、旁邊出現「有變更」；灰色列右側的值跟著更新。
function tsDirty(f){
 if(!f)return;f.classList.add('is-dirty');
 const v=id=>document.getElementById(id)?.value,set=(id,t)=>{const el=document.getElementById(id);if(el)el.textContent=t;};
 set('tsv_income',INCOME_SHORT[v('ts_income')]||'未選');set('tsv_hot',HOT_SHORT[v('ts_hot')]||'');set('tsv_pace',`偏冷 ${v('ts_pace_cold')}・中性 ${v('ts_pace_neutral')}`);
}
const INCOME_SHORT={salary:'有固定收入',irregular:'收入不固定',none:'沒有固定收入'};
function temperatureSettingsForm(){
 const t=marketSettings.temperature,r=marketSettings.rebalance,w=t.weights,style=rebalanceStyle(),hot=r.hotAction||'pause';
 const stepRows=t.steps.map((st,i)=>`<div class="temp-step-row"><input id="ts_max_${i}" type="number" min="1" max="100" step="1" value="${st.max}" aria-label="第 ${i+1} 段溫度上限" ${i===t.steps.length-1?'readonly':''}><input id="ts_lo_${i}" type="number" min="0" max="100" step="1" value="${st.equity[0]}" aria-label="第 ${i+1} 段持股下緣"><input id="ts_hi_${i}" type="number" min="0" max="100" step="1" value="${st.equity[1]}" aria-label="第 ${i+1} 段持股上緣"><select id="ts_mode_${i}" aria-label="第 ${i+1} 段提示">${MarketCore.STEP_MODES.map(m=>`<option value="${m}" ${(st.mode||'normal')===m?'selected':''}>${MODE_TEXT[m]}</option>`).join('')}</select></div>`).join('');
 return `<form class="temp-settings-form" oninput="tsDirty(this)" onchange="tsDirty(this)" onsubmit="event.preventDefault();saveTemperatureSettings()">
  <div class="ts-top"><div class="ts-style" role="radiogroup" aria-label="風格">${MarketCore.REBAL_STYLES.map(k=>`<button type="button" role="radio" class="ts-style-opt${style===k?' on':''}" aria-checked="${style===k}" onclick="tsPickStyle(this,'${k}')">${icon(k==='balance'?'thermo':'calendar')}<span><b>${STYLE_TEXT[k]}</b><small>${STYLE_SUB[k]}</small></span></button>`).join('')}</div><input type="hidden" id="ts_style" value="${style}">
  <div class="ts-floor"><label class="set-lb" for="ts_floor">${icon('shield')}安全金</label><div class="ts-money"><span aria-hidden="true">TWD</span><input id="ts_floor" type="number" min="0" step="1000" value="${r.cashFloor}"></div></div></div>
  <div class="set-rows ts-rows">
  ${setRowHtml({ic:'coin',label:'每月收入',value:`<span id="tsv_income">${INCOME_SHORT[r.income]||'未選'}</span>`,body:`<label class="set-field">每月有固定收入嗎？<select id="ts_income"><option value="">（未選）</option>${MarketCore.INCOMES.map(k=>`<option value="${k}" ${r.income===k?'selected':''}>${INCOME_TEXT[k]}</option>`).join('')}</select></label>`,attrs:advRowAttr('income')})}
  ${setRowHtml({ic:'flame',label:'偏熱時',value:`<span id="tsv_hot">${HOT_SHORT[hot]}</span>`,body:`<label class="set-field">高於建議區間時<select id="ts_hot"><option value="pause" ${hot==='pause'?'selected':''}>只暫停加碼，不建議賣出</option><option value="trim" ${hot==='trim'?'selected':''}>提示可以減碼</option></select></label>`,attrs:advRowAttr('hot')})}
  ${setRowHtml({ic:'calendar',label:'幾個月補齊',value:`<span id="tsv_pace">偏冷 ${r.pace?.cold??6}・中性 ${r.pace?.neutral??12}</span>`,body:`<div class="ts-pace"><label class="set-field">偏冷時<input id="ts_pace_cold" type="number" min="1" max="60" step="1" value="${r.pace?.cold??6}"></label><label class="set-field">中性時<input id="ts_pace_neutral" type="number" min="1" max="60" step="1" value="${r.pace?.neutral??12}"></label></div><p class="set-note">${icon('info')}長期投入用：低於建議區間時，幾個月內補到下緣。</p>`,attrs:advRowAttr('pace')})}
  <label class="set-row set-row-switch" title="沒有固定收入時：市場偏熱、現金低於安全金，提示可以從股票補一點生活費">${icon('bell')}<span class="set-row-name">缺現金提醒</span><span class="set-row-val">偏熱＋低於安全金</span><input id="ts_refill" type="checkbox" class="switch" ${r.refillHot?'checked':''}></label>
  <details class="set-row adv-settings"${advAttr('temp')}><summary>${icon('bars')}<span class="set-row-name">級距與權重</span><span class="set-row-val">進階</span>${icon('chevron','set-row-ch')}</summary><div class="set-row-body"><div class="adv-grid">
  <label>溫度調節的容忍度（目標上下各 ±%）<input id="ts_tol" type="number" min="0" max="25" step="0.5" value="${r.tolerance??6}"></label>
  <label class="ts-check ts-wide"><input id="ts_risk" type="checkbox" ${riskVisible()?'checked':''}> 在市場溫度卡顯示風控溫度（對照用）</label>
  <fieldset class="temp-steps"><legend>長期投入的級距表（台股溫度由低到高，最後一段上限固定 100）</legend><p class="muted temp-steps-note">「持股」包含債券類持倉（現金與貸款以外的投資都算）。</p><div class="temp-step-row temp-step-head" aria-hidden="true"><span>溫度上限</span><span>持股下緣 %</span><span>持股上緣 %</span><span>提示</span></div>${stepRows}</fieldset>
  <fieldset class="temp-weights"${isMarketGuest()?' hidden':''}><legend>風控溫度（只供對照）：權重與回看天數</legend>${MarketCore.TEMP_KEYS.map(k=>`<label>${MarketCore.TEMP_NAMES[k]}<input id="ts_w_${k}" type="number" min="0" max="100" step="1" value="${w[k]}"></label>`).join('')}<label>回看天數<input id="ts_window" type="number" min="60" max="500" step="1" value="${t.window}"></label></fieldset></div>
  <div class="setup-actions"><button class="text-btn" type="button" onclick="resetTemperatureSettings()">恢復預設級距與權重</button></div></div></details>
  </div>
  <div class="setup-actions set-foot"><span class="set-chip is-warn ts-dirty-chip">${icon('edit')}<span>有變更</span></span><button class="btn ts-save" type="submit" aria-label="儲存溫度設定">儲存</button></div><p id="temperatureSettingsStatus" class="status-note" role="status"></p></form>`;
}
function saveTemperatureSettings(){
 const status=document.getElementById('temperatureSettingsStatus'),n=id=>Number(document.getElementById(id).value);
 try{
  const next=JSON.parse(JSON.stringify(marketSettings)),t=next.temperature;
  next.rebalance.cashFloor=n('ts_floor');t.window=n('ts_window');t.minWindow=Math.min(t.minWindow,t.window);
  next.rebalance.style=document.getElementById('ts_style').value;next.rebalance.tolerance=n('ts_tol');
  next.rebalance.hotAction=document.getElementById('ts_hot').value;next.rebalance.pace={cold:n('ts_pace_cold'),neutral:n('ts_pace_neutral')};next.showRisk=document.getElementById('ts_risk').checked;
  const inc=document.getElementById('ts_income').value;if(inc)next.rebalance.income=inc;else delete next.rebalance.income;next.rebalance.refillHot=document.getElementById('ts_refill').checked;
  MarketCore.TEMP_KEYS.forEach(k=>{t.weights[k]=n('ts_w_'+k);});
  t.steps=t.steps.map((st,i)=>({max:n('ts_max_'+i),equity:[n('ts_lo_'+i),n('ts_hi_'+i)],mode:document.getElementById('ts_mode_'+i).value}));
  if(!('cashIds' in next.rebalance))next.rebalance.cashIds=null;
  next.rebalance.setupAt=next.rebalance.setupAt||localISODate(); // saving this form confirms the floor and style
  MarketCore.validate(next);marketSettings=next;save();renderMarketSettings();renderMarketPage();
  document.getElementById('temperatureSettingsStatus').textContent='已儲存。';
 }catch(e){status.textContent='✗ '+e.message;}
}
function resetTemperatureSettings(){
 if(!confirm('恢復預設的溫度權重、級距與回看天數？安全金與現金帳戶選擇不變。'))return;
 marketSettings={...marketSettings,temperature:MarketCore.defaultTemperature()};save();renderMarketSettings();renderMarketPage();
}
async function connectMarketService(){
 const status=document.getElementById('marketConnectionStatus'),url=document.getElementById('marketServiceUrl').value.trim();
 let token=document.getElementById('marketServiceToken').value.trim();
 if(!token&&marketConnection&&marketConnection.url===url)token=marketConnection.token;
 if(!MARKET_URL_RE.test(url)||!/^[a-f0-9]{64}$/.test(token)){status.textContent='請填入 /exec 服務網址與 64 字元驗證碼。';return;}
 status.textContent='測試中…';
 try{
  const info=await callMarketService('info',{},{url,token});
  marketConnection=info.role==='guest'?{url,token,role:'guest'}:{url,token};marketFormOpen=false;if(isMarketGuest())enableMarketQuotesIfNone();localStorage.setItem(MARKET_CONN_KEY,JSON.stringify(marketConnection));
  try{localStorage.removeItem(MARKET_SIG_KEY);}catch{}
  marketConnNote=isMarketGuest()?'✓ 已用唯讀連線碼連接（只讀大盤資料）。到「市場」分頁看溫度與持股建議。':'✓ 連線成功。到「市場」分頁讀取資料。';renderMarketSettings();if(typeof renderStartList==='function')renderStartList();
 }catch(e){status.textContent='✗ '+e.message;}
}
function disconnectMarketService(){
 if(!confirm('只移除此裝置的市場服務連線與快取，不影響持倉。確定？'))return;
 marketConnection=null;marketCache=null;
 try{[MARKET_CONN_KEY,MARKET_CACHE_KEY,MARKET_SIG_KEY].forEach(k=>localStorage.removeItem(k));}catch{}paintServiceCodeNotice();
 renderMarketSettings();renderMarketPage();
}
function generateMarketToken(){const token=[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('');const out=document.getElementById('generatedMarketToken');out.hidden=false;out.value=token;document.getElementById('marketServiceToken').value=token;}
function marketCode(){if(!globalThis.CLOUD_INSTALL_FILES){if(typeof ensureSetupAssets==='function')ensureSetupAssets().catch(()=>{});throw Error('市場服務程式載入中，請稍候再按一次。');}const code=globalThis.CLOUD_INSTALL_FILES.market;if(!code)throw Error('此版本沒有附市場服務程式，請從專案 market-service/Code.gs 取得。');return code;}
async function copyMarketCode(statusId='marketCopyStatus'){const status=document.getElementById(statusId);try{await navigator.clipboard.writeText(marketCode());status.textContent='已複製 Code.gs，請到 Google 專案貼上。';}catch(e){status.textContent=e.message.includes('市場服務')?e.message:'無法自動複製，請改用下載。';}}
function downloadMarketCode(statusId){try{download(new Blob([marketCode()],{type:'text/plain;charset=utf-8'}),'Code.gs');const st=statusId&&document.getElementById(statusId);if(st)st.textContent='已開始下載，請開啟檔案並貼回原本的專案。';}catch(e){alert(e.message);}}
function saveMarketSettings(){
 const status=document.getElementById('marketSettingsStatus'),v=id=>document.getElementById(id).value.trim(),n=id=>Number(v(id));
 try{
  const next=JSON.parse(JSON.stringify(marketSettings));
  next.indexCode=v('ms_index');next.us={indexCode:v('ms_us_index').toUpperCase(),vixCode:v('ms_us_vix').toUpperCase()};
  next.position.lookback=n('ms_lookback');next.position.bands=v('ms_bands').split(/[,，\s]+/).filter(Boolean).map(Number);
  Object.assign(next.labels,{valueMaxPosition:n('ms_value'),heatMinPosition:n('ms_heat'),heatMinReturn20:n('ms_ret'),heatMinVolRatio:n('ms_vol')});
  MarketCore.validate(next);marketSettings=next;save();renderMarketSettings();renderMarketPage();
  document.getElementById('marketSettingsStatus').textContent='已儲存。新增代號會在下次讀取資料時自動抓取。';
 }catch(e){status.textContent='✗ '+e.message;}
}
function resetMarketSettings(){if(!confirm('恢復預設門檻？大盤與自選代號也會清空。'))return;marketSettings=MarketCore.defaults();save();renderMarketSettings();renderMarketPage();}
// Opening the tab reads the service at most once an hour; cached data shows immediately.
function showMarketPage(){
 renderMarketPage();
 const age=Date.parse(marketCache?.fetchedAt||'');
 if(marketConnection&&(!Number.isFinite(age)||Date.now()-age>36e5))loadMarket();
 else if(typeof fngFetch==='function')fngFetch().then(r=>{if(r&&typeof tab!=='undefined'&&tab==='market')renderMarketPage();});
}
window.addEventListener('portfoliochange',()=>{if(typeof tab!=='undefined'&&tab==='market')renderMarketPage();});
paintServiceCodeNotice();setTimeout(autoCheckServiceCode,3000);
// 2026-12-20: refresh CNN 恐懼與貪婪 (散戶) at start for the holdings advice, at most once an hour (fngFetch).
setTimeout(()=>{if((marketConnection||marketCache)&&typeof fngFetch==='function')fngFetch().then(r=>{if(!r)return;renderHoldAdvice();if(typeof tab!=='undefined'&&tab==='market')renderMarketPage();});},3500);
/* Holdings table: a small position dot beside each code (2026-12-03). Colour matches the heatmap;
   clicking it opens the market tab at that row. No market data or too little history = no dot. */
function marketDotHtml(code){
 const h=marketCache?.history?.[code],m=h?MarketCore.metrics(h.rows,marketSettings):null;
 if(!m||m.position==null)return '';
 const b=MarketCore.band(m.position,marketSettings.position.bands),p=Math.round(m.position),c=safeText(code);
 return `<span class="pos-dot heat-${b.index}" title="位階 ${p}・${b.name}（點一下看市場）" aria-label="位階 ${p}，${b.name}" data-code="${c}" onclick="event.stopPropagation();openMarketRow(this.dataset.code)"></span>`;
}
function openMarketRow(code){setMarketPref(MARKET_VIEW_KEY,marketView='items');setTab('market');focusMarketRow(code);}
function refreshHoldingDots(){if(typeof renderTable==='function'&&typeof isLive==='function'&&isLive())renderTable();}

/* ---------- Family (guest) codes (2026-12-03) ----------
   The owner's service hands out one read-only family code. A family device sees market-wide data and the
   shared indices only, so it gets the temperature and a suggested stock share computed from its OWN
   holdings, bands and cash floor; nothing about the owner's holdings or watchlist reaches it. */
const GUEST_NOTE='唯讀連線碼只提供大盤溫度與持股建議；個股位階、熱力圖與觀察標的需要自己的市場服務。';
function guestNoteHtml(){return `<div class="card market-guest-note"><p class="muted">${GUEST_NOTE}</p></div>`;}
// Uses the owner's shared index codes, so a family member never types 大盤代號.
function applyGuestShared(shared){
 if(!shared||typeof shared!=='object')return;
 const next=JSON.parse(JSON.stringify(marketSettings));
 next.indexCode=shared.tw||'';next.us={indexCode:shared.us||'',vixCode:shared.vix||''};
 if(next.indexCode===marketSettings.indexCode&&next.us.indexCode===marketSettings.us?.indexCode&&next.us.vixCode===marketSettings.us?.vixCode)return;
 try{MarketCore.validate(next);marketSettings=next;save();}catch{}
}
// 2026-12-11: quotes always come from the market service now; kept as a no-op for callers.
function enableMarketQuotesIfNone(){}
// First render at the end, so every const above (e.g. GUEST_NOTE) is initialized (2026-12-11 fix).
renderMarketSettings();renderMarketPage();refreshHoldingDots();
