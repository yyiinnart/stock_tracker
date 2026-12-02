/* Market page: position bands and labels from the user's own market data service.
   Connection (URL + token) and market data stay in this browser; only settings sync. */
const MARKET_CONN_KEY='portfolio_market_connection',MARKET_CACHE_KEY='portfolio_market_cache',MARKET_SIG_KEY='portfolio_market_watch_sig';
const MARKET_URL_RE=/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
function readMarketConnection(){try{const o=JSON.parse(localStorage.getItem(MARKET_CONN_KEY)||'null');return o&&MARKET_URL_RE.test(o.url)&&/^[a-f0-9]{64}$/.test(o.token)?o:null;}catch{return null;}}
function readMarketCache(){try{const o=JSON.parse(localStorage.getItem(MARKET_CACHE_KEY)||'null');return o?MarketCore.validateCache(o):null;}catch{return null;}}
let marketConnection=readMarketConnection(),marketCache=readMarketCache(),marketSort='position',marketBusy=false,marketMessage='';
async function callMarketService(method,extra={},connection=marketConnection,timeout=30000){
 if(!connection)throw Error('尚未設定市場資料來源');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const response=await fetch(connection.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',cache:'no-store',signal:controller.signal,body:JSON.stringify({token:connection.token,method,...extra})});
  if(!response.ok)throw Error('市場服務 HTTP '+response.status);
  const result=await response.json();
  if(!result.ok)throw Error(result.error||'市場服務回傳錯誤');
  if(['info','getMarket'].includes(method)&&(result.service!=='stock-tracker-market'||result.api!==1))throw Error('這不是 StockTracker 市場資料服務');
  return result;
 }catch(e){if(e.name==='AbortError')throw Error('市場服務連線逾時，請稍後再試');throw e;}finally{clearTimeout(timer);}
}
function marketWatchlist(){return MarketCore.watchlist(data,marketSettings);}
async function loadMarket({refresh=false}={}){
 if(marketBusy)return;
 if(!marketConnection){marketMessage='尚未設定市場資料來源。';renderMarketPage();return;}
 marketBusy=true;marketMessage=refresh?'正在請服務重新抓取資料，可能需要一分鐘…':'讀取中…';renderMarketPage();
 try{
  const list=marketWatchlist(),sig=MarketCore.signature(list);
  let stored='';try{stored=localStorage.getItem(MARKET_SIG_KEY)||'';}catch{}
  if(sig!==stored){
   await callMarketService('setWatchlist',{items:list.map(({code,market})=>({code,market}))});
   try{localStorage.setItem(MARKET_SIG_KEY,sig);}catch{}
   if(list.some(i=>!marketCache?.history?.[i.code]))refresh=true;
  }
  if(refresh)await callMarketService('refresh',{},marketConnection,150000);
  const r=await callMarketService('getMarket');
  marketCache={...MarketCore.validateCache(r.market),fetchedAt:new Date().toISOString()};
  try{localStorage.setItem(MARKET_CACHE_KEY,JSON.stringify(marketCache));}catch{marketMessage='資料已讀取，但此瀏覽器無法快取。';}
  marketMessage=marketMessage.startsWith('資料已讀取')?marketMessage:'';
 }catch(e){marketMessage='讀取失敗：'+e.message+'。目前顯示上次快取的資料。';}
 finally{marketBusy=false;renderMarketPage();}
}
const signed=(n,d=1)=>n==null||!Number.isFinite(n)?'—':(n>0?'+':'')+n.toFixed(d)+'%';
const marketDate=s=>s?s.slice(5).replace('-','/'):'—';
function marketRows(){
 const errors=new Map((marketCache?.errors||[]).map(e=>[e.code,e.error]));
 return marketWatchlist().map(item=>{
  const h=marketCache?.history?.[item.code],m=h?MarketCore.metrics(h.rows,marketSettings):null;
  return {item,h,m,labels:MarketCore.labels(m,marketSettings),error:errors.get(item.code)||h?.error||''};
 });
}
function sortMarketRows(rows){
 const code=(a,b)=>a.item.code.localeCompare(b.item.code,'zh-TW',{numeric:true});
 const val=r=>marketSort==='bias200'?r.m?.bias200:marketSort==='code'?0:r.m?.position;
 return rows.sort((a,b)=>{const av=val(a),bv=val(b);if(av==null||bv==null)return av==null?(bv==null?code(a,b):1):-1;return marketSort==='code'?code(a,b):(av-bv)||code(a,b);});
}
function marketRowHtml({item,h,m,labels,error}){
 const sourceName={holding:'持倉',index:'大盤',extra:'自選'}[item.source];
 const name=`<div class="market-name"><b>${safeText(item.code)}</b><span>${safeText(item.name||'')}</span><small>${sourceName}${h?.source==='twse'?' · 證交所':''}</small></div>`;
 if(!m||m.position==null){
  const why=!h?(error||'尚無資料'):(m?`資料不足（${m.days}／${MarketCore.MIN_HISTORY} 日）`:'尚無有效價格')+(error?`；本次更新失敗：${error}`:'');
  return `<div class="market-row is-empty" data-code="${safeText(item.code)}">${name}<div class="market-missing">${safeText(why)}</div></div>`;
 }
 const pos=Math.max(0,Math.min(100,m.position));
 const tags=labels.map(l=>`<span class="market-label is-${l.key}">${l.name}</span>`).join('');
 return `<div class="market-row" data-code="${safeText(item.code)}">${name}
  <div class="market-pos"><div class="pos-bar" role="img" aria-label="位階 ${pos.toFixed(0)}，${m.band.name}"><i style="left:${pos}%"></i></div><div class="pos-value"><b>${pos.toFixed(0)}</b><span class="band-${m.band.index}">${m.band.name}</span></div></div>
  <div class="market-bias"><span>MA100 <b>${signed(m.bias100)}</b></span><span>MA200 <b>${signed(m.bias200)}</b></span></div>
  <div class="market-tags">${tags||'<span class="market-label">—</span>'}</div>
  <div class="market-close">收盤 ${safeText(String(m.close))}<small>${marketDate(m.date)}${error?' · 本次更新失敗':''}</small></div>
 </div>`;
}
function renderMarketPage(){
 const el=document.getElementById('marketBody');if(!el)return;
 if(!marketConnection&&!marketCache){
  el.innerHTML=`<div class="card market-empty"><h2>市場觀測</h2><p>依持倉自動建立觀察清單，顯示近 250 日位階、均線乖離與價值區／升溫區標籤。需要先部署你自己的市場資料服務。</p><button class="btn primary" onclick="focusSetting('marketPanel')">設定市場資料來源</button></div>`;return;
 }
 const rows=sortMarketRows(marketRows()),stale=MarketCore.isStale(marketCache?.updatedAt),failed=(marketCache?.errors||[]).length;
 const status=marketCache?.updatedAt?`服務更新：${new Date(marketCache.updatedAt).toLocaleString('zh-TW')}`:'尚未取得資料';
 el.innerHTML=`<div class="card market-status-card"><div class="section-heading"><h2>市場觀測</h2><div class="market-actions"><button class="btn" onclick="loadMarket()" ${marketBusy?'disabled':''}>讀取最新資料</button><button class="text-btn" onclick="loadMarket({refresh:true})" ${marketBusy?'disabled':''} title="請服務立即重新抓取全部標的，約需一分鐘">立即重新抓取</button></div></div>
  <p class="market-status">${safeText(status)}${marketCache?.updatedAt&&stale?' <span class="market-label is-stale">資料過期</span>':''}${failed?` <span class="market-label is-warn">${failed} 檔更新失敗</span>`:''}</p>
  ${marketMessage?`<p class="status-note" role="status">${safeText(marketMessage)}</p>`:''}</div>
 <div class="card"><div class="section-heading"><h2>位階與標籤<span class="tag">${rows.length} 檔</span></h2><label class="market-sort">排序 <select id="marketSort" onchange="marketSort=this.value;renderMarketPage()"><option value="position">位階低→高</option><option value="bias200">MA200 乖離低→高</option><option value="code">代號</option></select></label></div>
  <div class="market-list">${rows.map(marketRowHtml).join('')||'<p class="muted">沒有可觀察的持倉。現金與貸款不列入。</p>'}</div>
  <p class="muted market-legend">位階＝收盤價在近 ${marketSettings.position.lookback} 日高低區間的位置（0 最低、100 最高），使用還原權值價。分級門檻 ${marketSettings.position.bands.join('／')}。標籤僅供參考，不修改持倉或策略。</p></div>`;
 const sel=document.getElementById('marketSort');if(sel)sel.value=marketSort;
}
/* ---------- Settings panel ---------- */
function renderMarketSettings(){
 const el=document.getElementById('marketSetupBody');if(!el)return;
 const s=marketSettings,l=s.labels,list=marketWatchlist(),held=list.filter(i=>i.source==='holding').length,connected=!!marketConnection;
 el.innerHTML=`<div class="setup-status"><strong>${connected?'已連接市場資料服務':'尚未連接市場資料服務'}</strong><p>觀察清單自動包含 ${held} 檔持倉${s.indexCode?'、大盤 1 檔':''}${s.extraWatch.length?`、自選 ${s.extraWatch.length} 檔`:''}。代號只傳給你自己的 Google 服務。</p></div>
 <form class="private-link-form" onsubmit="event.preventDefault();connectMarketService()"><label for="marketServiceUrl">市場服務網址</label><input id="marketServiceUrl" type="url" value="${safeText(marketConnection?.url||'')}" placeholder="https://script.google.com/macros/s/…/exec" required><label for="marketServiceToken">市場服務驗證碼</label><input id="marketServiceToken" type="password" autocomplete="off" spellcheck="false" placeholder="${connected?'未變更網址時，可留空沿用已保存驗證碼':'貼上 64 字元驗證碼'}"><div class="setup-actions"><button class="btn primary" type="submit">測試並儲存市場連線</button>${connected?'<button class="btn" type="button" onclick="disconnectMarketService()">中斷連線</button>':''}</div><p id="marketConnectionStatus" class="status-note" role="status"></p></form>
 <details class="instructions" ${connected?'':'open'}><summary>第一次設定市場資料服務</summary><ol class="setup-steps">
  <li><h3>建立專用 Google 專案</h3><p>另開一個新的 Apps Script 專案，不要覆蓋報價服務或同步服務。只需要 Code.gs。</p><a class="btn" href="https://script.google.com/home/start" target="_blank" rel="noopener noreferrer">開啟 Google Apps Script</a><div class="code-copy"><button class="btn" onclick="copyMarketCode()">複製服務程式</button><button class="text-btn" onclick="downloadMarketCode()">下載 Code.gs</button></div><p id="marketCopyStatus" class="status-note" role="status"></p></li>
  <li><h3>設定驗證碼</h3><button class="btn" onclick="generateMarketToken()">產生新驗證碼</button><input id="generatedMarketToken" readonly aria-label="新產生的市場服務驗證碼" onclick="this.select()"><p>到「專案設定 → 指令碼屬性」新增 MARKET_TOKEN，值貼上驗證碼。不要貼進程式碼。</p></li>
  <li><h3>授權並排程</h3><p>在編輯器上方選擇函式 installTriggers 並按「執行」，完成授權。它會建立每天 7 點與 21:30 的自動更新（依專案時區），並立即抓第一次資料。第一次會在背景分批補一年多的大盤資料，約 1–2 小時完成。</p></li>
  <li><h3>部署</h3><p>「部署 → 新增部署 → 網頁應用程式」，執行身分選「我」，誰可以存取選「任何人」。複製 /exec 網址填到上方。電腦與手機各填一次。</p></li></ol></details>
 <details class="instructions"><summary>觀察與標籤門檻</summary><form class="market-settings-form" onsubmit="event.preventDefault();saveMarketSettings()">
  <label>大盤代號<input id="ms_index" value="${safeText(s.indexCode)}" placeholder="例：^TWII（留空則不顯示）"></label>
  <label>自選觀察代號（逗號分隔）<input id="ms_extra" value="${safeText(s.extraWatch.join(', '))}" placeholder="未持有但想觀察的代號"></label>
  <label>位階回看天數<input id="ms_lookback" type="number" min="120" max="500" step="1" value="${s.position.lookback}"></label>
  <label>位階分級門檻（4 個遞增數字）<input id="ms_bands" value="${s.position.bands.join(', ')}"></label>
  <label>價值區：位階低於<input id="ms_value" type="number" step="any" value="${l.valueMaxPosition}"></label>
  <label>升溫區：位階高於<input id="ms_heat" type="number" step="any" value="${l.heatMinPosition}"></label>
  <label>升溫區：20 日漲幅高於（%）<input id="ms_ret" type="number" step="any" value="${l.heatMinReturn20}"></label>
  <label>升溫區：量比高於<input id="ms_vol" type="number" step="any" value="${l.heatMinVolRatio}"></label>
  <div class="setup-actions"><button class="btn primary" type="submit">儲存門檻</button><button class="text-btn" type="button" onclick="resetMarketSettings()">恢復預設</button></div><p id="marketSettingsStatus" class="status-note" role="status"></p></form></details>`;
}
async function connectMarketService(){
 const status=document.getElementById('marketConnectionStatus'),url=document.getElementById('marketServiceUrl').value.trim();
 let token=document.getElementById('marketServiceToken').value.trim();
 if(!token&&marketConnection&&marketConnection.url===url)token=marketConnection.token;
 if(!MARKET_URL_RE.test(url)||!/^[a-f0-9]{64}$/.test(token)){status.textContent='請填入 /exec 服務網址與 64 字元驗證碼。';return;}
 status.textContent='測試中…';
 try{
  await callMarketService('info',{},{url,token});
  marketConnection={url,token};localStorage.setItem(MARKET_CONN_KEY,JSON.stringify(marketConnection));
  try{localStorage.removeItem(MARKET_SIG_KEY);}catch{}
  renderMarketSettings();document.getElementById('marketConnectionStatus').textContent='✓ 連線成功。到「市場」分頁讀取資料。';
 }catch(e){status.textContent='✗ '+e.message;}
}
function disconnectMarketService(){
 if(!confirm('只移除此裝置的市場服務連線與快取，不影響持倉。確定？'))return;
 marketConnection=null;marketCache=null;
 try{[MARKET_CONN_KEY,MARKET_CACHE_KEY,MARKET_SIG_KEY].forEach(k=>localStorage.removeItem(k));}catch{}
 renderMarketSettings();renderMarketPage();
}
function generateMarketToken(){const token=[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('');document.getElementById('generatedMarketToken').value=token;document.getElementById('marketServiceToken').value=token;}
function marketCode(){const code=globalThis.CLOUD_INSTALL_FILES?.market;if(!code)throw Error('此版本沒有附市場服務程式，請從專案 market-service/Code.gs 取得。');return code;}
async function copyMarketCode(){const status=document.getElementById('marketCopyStatus');try{await navigator.clipboard.writeText(marketCode());status.textContent='已複製 Code.gs，請到 Google 專案貼上。';}catch(e){status.textContent=e.message.includes('市場服務')?e.message:'無法自動複製，請改用下載。';}}
function downloadMarketCode(){try{download(new Blob([marketCode()],{type:'text/plain;charset=utf-8'}),'Code.gs');}catch(e){alert(e.message);}}
function saveMarketSettings(){
 const status=document.getElementById('marketSettingsStatus'),v=id=>document.getElementById(id).value.trim(),n=id=>Number(v(id));
 try{
  const next=JSON.parse(JSON.stringify(marketSettings));
  next.indexCode=v('ms_index');next.extraWatch=[...new Set(v('ms_extra').split(/[,，\s]+/).filter(Boolean))];
  next.position.lookback=n('ms_lookback');next.position.bands=v('ms_bands').split(/[,，\s]+/).filter(Boolean).map(Number);
  Object.assign(next.labels,{valueMaxPosition:n('ms_value'),heatMinPosition:n('ms_heat'),heatMinReturn20:n('ms_ret'),heatMinVolRatio:n('ms_vol')});
  MarketCore.validate(next);marketSettings=next;save();renderMarketSettings();renderMarketPage();
  document.getElementById('marketSettingsStatus').textContent='已儲存。新增代號會在下次讀取資料時自動抓取。';
  document.querySelector('.market-settings-form')?.closest('details')?.setAttribute('open','');
 }catch(e){status.textContent='✗ '+e.message;}
}
function resetMarketSettings(){if(!confirm('恢復預設門檻？大盤與自選代號也會清空。'))return;marketSettings=MarketCore.defaults();save();renderMarketSettings();renderMarketPage();}
// Opening the tab reads the service at most once an hour; cached data shows immediately.
function showMarketPage(){
 renderMarketPage();
 const age=Date.parse(marketCache?.fetchedAt||'');
 if(marketConnection&&(!Number.isFinite(age)||Date.now()-age>36e5))loadMarket();
}
window.addEventListener('portfoliochange',()=>{if(typeof tab!=='undefined'&&tab==='market')renderMarketPage();});
renderMarketSettings();renderMarketPage();
