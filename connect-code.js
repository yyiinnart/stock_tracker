/* 連線碼（2026-12-03，家人使用第 C 批）
   One short code carries this device's sync and/or market connection to another device:
     ST1.<sync deployment id>.<sync token>.<market deployment id>.<market token>
   (ids are the part between /macros/s/ and /exec; tokens are the 32-byte keys in base64url;
   a missing connection leaves its two parts empty). The QR code holds <this page>#connect=<code>,
   so a phone camera opens the page and starts the normal connection flow. The part after # never
   reaches the web server, and the page removes it from the address bar right away.
   Family codes (2026-12-03): STG1.<market deployment id>.<family token> — the read-only code the owner's
   market service hands out. Only market data; the page shows a different confirmation for it. */
(function(root){
 const ID_RE=/^[\w-]{10,200}$/,HEX_RE=/^[a-f0-9]{64}$/,URL_RE=/^https:\/\/script\.google\.com\/macros\/s\/([\w-]{10,200})\/exec$/;
 const hexToB64=hex=>{let bin='';for(let i=0;i<64;i+=2)bin+=String.fromCharCode(parseInt(hex.slice(i,i+2),16));return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
 const b64ToHex=s=>{if(!/^[\w-]{43}$/.test(s))return null;let bin;try{bin=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'=');}catch{return null;}if(bin.length!==32)return null;return [...bin].map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');};
 function part(conn){
  if(!conn)return ['',''];
  const m=URL_RE.exec(conn.url||'');if(!m||!HEX_RE.test(conn.token||''))throw Error('連線資料格式不正確');
  return [m[1],hexToB64(conn.token)];
 }
 function encode({sync=null,market=null}={}){
  if(!sync&&!market)throw Error('沒有可分享的連線');
  return ['ST1',...part(sync),...part(market)].join('.');
 }
 function encodeFamily(market){return ['STG1',...part(market)].join('.');}
 function decode(raw){
  const text=String(raw||'').replace(/\s+/g,'').replace(/^.*#connect=/,'');
  const p=text.split('.');
  const one=(id,tok,name)=>{
   if(!id&&!tok)return null;
   const token=b64ToHex(tok);
   if(!ID_RE.test(id)||!token)throw Error(name+'的連線資料不完整，請重新複製一次');
   return {url:`https://script.google.com/macros/s/${id}/exec`,token};
  };
  if(p.length===3&&p[0]==='STG1'){const market=one(p[1],p[2],'唯讀連線碼');if(!market)throw Error('連線碼裡沒有任何連線');return {sync:null,market,family:true};}
  if(p.length!==5||p[0]!=='ST1')throw Error('這不是 StockTracker 的連線碼');
  const out={sync:one(p[1],p[2],'同步'),market:one(p[3],p[4],'市場資料')};
  if(!out.sync&&!out.market)throw Error('連線碼裡沒有任何連線');
  return out;
 }
 const api={encode,encodeFamily,decode};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 root.ConnectCode=api;
})(typeof globalThis!=='undefined'?globalThis:this);

/* ---------- Browser part: functions are global so onclick handlers can reach them. ---------- */
/* ---------- Share (device that is already connected) ---------- */
let qrLoading=null;
function loadQrLib(){
 if(typeof qrcode==='function')return Promise.resolve();
 if(!qrLoading)qrLoading=new Promise((ok,fail)=>{const s=document.createElement('script'),v=document.querySelector('meta[name=app-version]')?.content;s.src='qrcode.js'+(v?'?v='+encodeURIComponent(v):'');s.onload=ok;s.onerror=()=>{qrLoading=null;s.remove();fail(Error('QR code 元件載入失敗'));};document.head.appendChild(s);});
 return qrLoading;
}
function connectShareLink(code){return location.origin+location.pathname+'#connect='+code;}
function openConnectShare(){
 if(typeof privacyBlocked==='function'&&privacyBlocked())return;
 const hasSync=!!syncConnection,hasMarket=typeof marketConnection!=='undefined'&&!!marketConnection;
 if(!hasSync&&!hasMarket){alert('這台裝置還沒有連線可以分享。');return;}
 openExtra('連接我的其他裝置',`<div class="connect-share">
  <p class="connect-warn">⚠ 只用在你自己的裝置。拿到連線碼的人可以看到並修改你全部的持倉、快照、筆記和紀錄。不要把這個碼給任何人；其他人要用，請各自建立自己的同步。萬一外流，到 Apps Script 換一組驗證碼，舊的連線碼就會失效。</p>
  <div class="connect-pick">${hasSync?'<label><input type="checkbox" id="shareSync" checked onchange="renderConnectShare()"> 同步</label>':''}${hasMarket?'<label><input type="checkbox" id="shareMarket" checked onchange="renderConnectShare()"> 市場資料</label>':''}</div>
  <div id="connectQr" class="connect-qr" aria-label="連線用 QR code"></div>
  <p class="muted">用另一台手機的相機掃描，或複製下面的連線碼，到那台裝置的「設定 → 同步 → 有連線碼？」貼上。</p>
  <div class="connect-code-row"><input id="connectCodeText" readonly aria-label="連線碼" onclick="this.select()"><button class="btn" type="button" onclick="copyConnectCode()">複製連線碼</button></div>
  <p class="status-note" id="connectShareStatus" role="status"></p></div>`);
 renderConnectShare();
}
function renderConnectShare(){
 const s=document.getElementById('shareSync'),m=document.getElementById('shareMarket'),box=document.getElementById('connectQr'),text=document.getElementById('connectCodeText');
 if(!box||!text)return;
 const pick={sync:s?.checked?syncConnection:null,market:m?.checked?marketConnection:null};
 if(!pick.sync&&!pick.market){text.value='';box.innerHTML='<p class="muted">至少勾選一項。</p>';return;}
 const code=ConnectCode.encode(pick);text.value=code;box.innerHTML='<p class="muted">產生中…</p>';
 loadQrLib().then(()=>{const qr=qrcode(0,'M');qr.addData(connectShareLink(code));qr.make();box.innerHTML=qr.createSvgTag({cellSize:4,margin:4,scalable:true});}).catch(e=>{box.innerHTML=`<p class="muted">${safeText(e.message)}；可以改用複製連線碼。</p>`;});
}
async function copyConnectCode(){
 const v=document.getElementById('connectCodeText')?.value,st=document.getElementById('connectShareStatus');if(!v)return;
 try{await navigator.clipboard.writeText(v);st.textContent='已複製。傳給對方後，建議把聊天訊息刪掉。';}catch{document.getElementById('connectCodeText').select();st.textContent='無法自動複製，請長按或按 Ctrl+C 複製。';}
}
/* ---------- Use (new device) ---------- */
async function applyConnectCode(raw,{confirmFirst=true}={}){
 const status=document.getElementById('connectPasteStatus');
 const say=t=>{if(status)status.textContent=t;else if(typeof cloudNote==='function')cloudNote(t);};
 if(globalThis.demoMode){say('示範資料中不能連線：請先按上方的「清除示範資料」。');return false;}
 let parsed;try{parsed=ConnectCode.decode(raw);}catch(e){say('✗ '+e.message);return false;}
 const what=[parsed.sync&&'同步',parsed.market&&'市場資料'].filter(Boolean).join('與');
 const ask=parsed.family?'要用這組唯讀連線碼連接市場資料嗎？\n\n連上後可以看大盤溫度與持股建議；你的持倉只在這台裝置計算，不會送出去。':`要用這組連線碼連接${what}嗎？\n\n只在連線碼是你從自己的另一台裝置產生的時候按確定。`;
 if(confirmFirst&&!confirm(ask))return false;
 if(parsed.market){
  say('正在連接市場資料…');
  try{const info=await callMarketService('info',{},parsed.market);marketConnection=info.role==='guest'?{...parsed.market,role:'guest'}:parsed.market;localStorage.setItem(MARKET_CONN_KEY,JSON.stringify(marketConnection));
   if(marketConnection.role==='guest'&&typeof enableMarketQuotesIfNone==='function')enableMarketQuotesIfNone();try{localStorage.removeItem(MARKET_SIG_KEY);}catch{}if(typeof renderMarketSettings==='function')renderMarketSettings();if(typeof renderMarketPage==='function')renderMarketPage();}
  catch(e){say('✗ 市場資料連線失敗：'+e.message);return false;}
 }
 if(parsed.sync){
  // Same path as typing the URL and token by hand, including the 「載入我的雲端資料」 choice.
  cloudFormOpen=true;renderCloudSetup();
  document.getElementById('syncServiceUrl').value=parsed.sync.url;document.getElementById('syncServiceToken').value=parsed.sync.token;
  await connectDriveSync();
 }else say(marketConnection?.role==='guest'?'✓ 已用唯讀連線碼連接。到「市場」分頁看溫度與持股建議。':'✓ 已連接市場資料。');
 // 2026-12-10 第 3 批: a read-only connection lands on 持倉頁 with the next steps listed.
 if(!parsed.sync&&marketConnection?.role==='guest'&&typeof afterReadonlyConnect==='function')setTimeout(afterReadonlyConnect,50);
 return true;
}
// 2026-12-11 設定頁改版：連線碼不再是一塊說明框。
// 未連同步：「我有連線碼」入口卡（貼上＋連線）放在「自己架設」前面；有任何連線：灰色列「連接我的其他裝置」。
function renderConnectPanel(){
 const body=document.getElementById('cloudSetupBody');if(!body)return;
 body.querySelectorAll('.connect-box').forEach(el=>el.remove());
 const linked=!!syncConnection||(typeof marketConnection!=='undefined'&&!!marketConnection);
 if(!syncConnection){
  const entry=document.getElementById('cloudEntry');
  const paste=`<div class="connect-code-row"><input id="connectPasteInput" placeholder="ST1.… 或整段連結" autocomplete="off" spellcheck="false" aria-label="貼上連線碼"><button class="btn primary" type="button" onclick="applyConnectCode(document.getElementById('connectPasteInput').value)">連線</button></div><p class="status-note" id="connectPasteStatus" role="status"></p>`;
  const html=setEntryHtml({ic:'key',title:'我有連線碼',sub:'自己的裝置或別人分享的唯讀碼',accent:true,body:paste}).replace('class="set-entry','class="connect-box set-entry');
  if(entry)entry.insertAdjacentHTML('afterbegin',html);
 }
 if(linked){
  const rows=document.getElementById('cloudRows');
  if(rows)rows.insertAdjacentHTML('afterbegin',setActRowHtml({ic:'qr',label:'連接我的其他裝置',value:'QR・連線碼',onclick:'openConnectShare()',cls:'connect-box'}));
 }
}
if(typeof document!=='undefined'){
const renderCloudSetupBeforeConnect=renderCloudSetup;
renderCloudSetup=function(){const r=renderCloudSetupBeforeConnect.apply(this,arguments);renderConnectPanel();return r;};
renderConnectPanel();
// Opened from a QR code: take the code out of the address bar first, then ask.
(function(){
 const m=/^#connect=(.+)$/.exec(location.hash||'');if(!m)return;
 const code=decodeURIComponent(m[1]);
 globalThis.connectFromLink=true; // guide.js skips the auto tour (its demo data would block connecting)
 try{history.replaceState(null,'',location.pathname+location.search);}catch{}
 setTimeout(()=>{if(typeof focusSetting==='function')focusSetting('cloudPanel');applyConnectCode(code);},300);
})();
}

/* ---------- Family code (owner's device) ---------- */
let familyCode='';
async function openFamilyShare(){
 if(typeof privacyBlocked==='function'&&privacyBlocked())return;
 if(typeof marketConnection==='undefined'||!marketConnection||marketConnection.role==='guest'){alert('要先連上你自己的市場資料服務。');return;}
 openExtra('分享唯讀連線碼',`<div class="connect-share">
  <p class="muted">對方用相機掃描，或在他的「設定 → 同步 → 有連線碼？」貼上。連上後對方看得到大盤溫度，以及依他自己的持倉算出的持股建議。</p>
  <p class="connect-note">這組碼只能讀大盤資料：看不到你的持倉、觀察清單與熱力圖，也不能修改任何東西。想停用時按「換一組」，舊的唯讀碼會全部失效。</p>
  <div id="connectQr" class="connect-qr" aria-label="唯讀連線碼 QR code"><p class="muted">產生中…</p></div>
  <div class="connect-code-row"><input id="connectCodeText" readonly aria-label="唯讀連線碼" onclick="this.select()"><button class="btn" type="button" onclick="copyConnectCode()">複製</button></div>
  <div class="setup-actions"><button class="text-btn" type="button" onclick="rotateFamilyCode()">換一組（舊的唯讀碼失效）</button></div>
  <p class="status-note" id="connectShareStatus" role="status"></p></div>`);
 await renderFamilyShare('guestToken');
}
async function renderFamilyShare(method){
 const box=document.getElementById('connectQr'),text=document.getElementById('connectCodeText'),st=document.getElementById('connectShareStatus');
 try{
  const r=await callMarketService(method);
  if(!/^[a-f0-9]{64}$/.test(r.guestToken||''))throw Error('市場服務沒有回傳唯讀連線碼');
  familyCode=ConnectCode.encodeFamily({url:marketConnection.url,token:r.guestToken});
 }catch(e){
  const old=/不支援的操作/.test(e.message);
  if(box)box.innerHTML=`<p class="muted">${old?'你的市場服務還是舊版：請先更新服務程式並重新部署（設定 → 市場與報價 → 更新服務程式）。':safeText('✗ '+e.message)}</p>`;
  return;
 }
 if(text)text.value=familyCode;
 if(st&&method==='rotateGuestToken')st.textContent='已換新的唯讀連線碼，舊的已失效。請把新的 QR 給對方重新連線。';
 loadQrLib().then(()=>{const qr=qrcode(0,'M');qr.addData(connectShareLink(familyCode));qr.make();if(box)box.innerHTML=qr.createSvgTag({cellSize:4,margin:4,scalable:true});}).catch(e=>{if(box)box.innerHTML=`<p class="muted">${safeText(e.message)}；可以改用複製連線碼。</p>`;});
}
async function rotateFamilyCode(){
 if(!confirm('換一組唯讀連線碼？\n\n舊的碼會立刻失效，已連上的人要重新掃新的 QR。'))return;
 const box=document.getElementById('connectQr');if(box)box.innerHTML='<p class="muted">產生中…</p>';
 await renderFamilyShare('rotateGuestToken');
}
