/* 新手導覽與分頁小提示（2026-12-03，家人使用第 B 批）
   - A brand-new device (no holdings, no sync or market connection) starts the tour automatically,
     with demo data so every step has something to point at. Devices that already hold data count
     as having seen it; anyone can replay it from 設定 → 說明.
   - Each tab shows a one-time tip card the first time it opens.
   - Preferences live in this browser only (portfolio_guide); nothing here touches the portfolio data. */
const GUIDE_KEY='portfolio_guide';
const GUIDE_TABS={hold:'持倉',analy:'比較分析',market:'市場',records:'操作紀錄',plans:'投資計畫',settings:'設定'};
const PAGE_TIPS={
 hold:'這裡列出所有持倉。上方四個按鈕：新增、更新報價、存快照、排序；點名稱可以看詳細與修改。',
 analy:'比較兩個時間點的價格與資產配置。要先在持倉頁按「快照」存一份（建議每月一次）。',
 market:'看大盤溫度，以及依你的持倉算出的持股建議（要不要加碼、加多少），只供參考。要先連上市場服務：自己部署，或貼上別人分享的唯讀連線碼。名詞旁的 ⓘ 可以看說明。',
 records:'每次買賣、餘額更新都會記在這裡，可以修改或刪除；上方可以依類型篩選。',
 plans:'定期定額、固定收支放在這裡，到期後打開網頁會自動記錄。',
 settings:'同步、報價、備份都在這裡。新手提示可以在「說明」關掉或重看。'};
const TOUR_STEPS=[
 {tab:'hold',target:'.sync-entry',title:'同步狀態',text:'這裡顯示同步狀態。沒設定同步時，資料只存在這台裝置；要電腦手機共用，再到設定連接。'},
 {tab:'hold',target:'#addPositionBtn',title:'新增持倉',text:'新增股票、現金或貸款。之後的買進、賣出也從每一列的＋、－記錄。'},
 {tab:'hold',target:'#syncBtn',title:'更新報價',text:'按一下抓最新股價與匯率（報價來自市場資料服務，要先在「設定 → 市場與報價」連上）。'},
 {tab:'market',target:'#marketBody .market-rebal-card, #marketBody .card',title:'市場',text:'「持股建議」依市場溫度與你的持倉，算出建議的持股比例與可加碼金額。名詞旁的 ⓘ 可以看說明；只供參考，不是投資建議。'},
 {tab:'records',target:'#page-records .card',title:'操作紀錄與投資計畫',text:'每次買賣都記在「操作紀錄」；定期定額放「投資計畫」，到期會自動記錄。'},
 {tab:'settings',target:'.settings-tabs',title:'設定',text:'同步、報價、備份都在這裡。新手提示可以在「說明」關掉或重看。連上市場資料後，在「持股建議」卡完成 3 步設定（要投資的現金、安全金、風格），才會顯示建議金額。'}];
function readGuide(){try{const g=JSON.parse(localStorage.getItem(GUIDE_KEY)||'null');return g&&typeof g==='object'&&!Array.isArray(g)?{enabled:g.enabled!==false,tourDone:!!g.tourDone,startHidden:!!g.startHidden,tips:g.tips&&typeof g.tips==='object'?g.tips:{}}:null;}catch{return null;}}
function writeGuide(){try{localStorage.setItem(GUIDE_KEY,JSON.stringify(guideState));}catch{}}
const guideLinked=()=>(typeof syncConnection!=='undefined'&&!!syncConnection)||(typeof marketConnection!=='undefined'&&!!marketConnection);
let guideState=readGuide(),guideFresh=false,tourIndex=-1,tourLayer=null;
if(!guideState){
 // First visit in this browser. Existing data means an existing user: treat everything as seen.
 const seen=data.length>0||guideLinked();
 guideState={enabled:true,tourDone:seen,tips:seen?Object.fromEntries(Object.keys(GUIDE_TABS).map(k=>[k,true])):{}};
 guideFresh=!seen;writeGuide();
}
function guideEnabled(){return guideState.enabled&&!(typeof privacyMask!=='undefined'&&privacyMask);}
/* ---------- Page tips ---------- */
function showPageTip(tab){
 document.querySelectorAll('.page-tip').forEach(el=>el.remove());
 if(!guideEnabled()||tourIndex>=0||!PAGE_TIPS[tab]||guideState.tips[tab])return;
 const page=document.getElementById('page-'+tab);if(!page)return;
 page.insertAdjacentHTML('afterbegin',`<div class="page-tip" role="note"><p><b>${GUIDE_TABS[tab]}</b>　${PAGE_TIPS[tab]}</p><button class="btn" type="button" onclick="dismissPageTip('${tab}')">知道了</button></div>`);
}
function dismissPageTip(tab){guideState.tips[tab]=true;writeGuide();document.querySelectorAll('.page-tip').forEach(el=>el.remove());}
/* ---------- Tour ---------- */
function startTour(){
 if(typeof privacyMask!=='undefined'&&privacyMask)return;
 if(!data.length&&isLive()&&!guideLinked()&&typeof startDemo==='function'&&!globalThis.demoMode)startDemo();
 document.querySelectorAll('.page-tip').forEach(el=>el.remove());
 tourIndex=0;
 if(!tourLayer){
  tourLayer=document.createElement('div');tourLayer.id='guideLayer';
  tourLayer.innerHTML='<div class="guide-spot" aria-hidden="true"></div><div class="guide-bubble" role="dialog" aria-modal="false" aria-labelledby="guideTitle"><p class="guide-step" id="guideStep"></p><h3 id="guideTitle"></h3><p id="guideText"></p><div class="guide-actions"><button class="text-btn" type="button" onclick="endTour(false)">略過</button><span></span><button class="btn" type="button" id="guidePrev" onclick="tourGo(-1)">上一步</button><button class="btn primary" type="button" id="guideNext" onclick="tourGo(1)">下一步</button></div></div>';
  document.body.appendChild(tourLayer);
 }
 tourLayer.hidden=false;renderTourStep();
}
function tourGo(d){
 const next=tourIndex+d;
 if(next>=TOUR_STEPS.length){endTour(true);return;}
 tourIndex=Math.max(0,next);renderTourStep();
}
function tourTarget(step){return step.target.split(',').map(s=>document.querySelector(s.trim())).find(el=>el&&el.getClientRects().length);}
function renderTourStep(){
 const step=TOUR_STEPS[tourIndex];if(!step||!tourLayer)return;
 if(typeof tab!=='undefined'&&tab!==step.tab)setTab(step.tab);
 document.getElementById('guideStep').textContent=`${tourIndex+1}／${TOUR_STEPS.length}`;
 document.getElementById('guideTitle').textContent=step.title;
 document.getElementById('guideText').textContent=step.text;
 document.getElementById('guidePrev').hidden=tourIndex===0;
 document.getElementById('guideNext').textContent=tourIndex===TOUR_STEPS.length-1?'完成':'下一步';
 const el=tourTarget(step);
 if(el)el.scrollIntoView({block:'center',behavior:'instant'});
 placeTour();
 document.getElementById('guideNext').focus({preventScroll:true});
}
function placeTour(){
 if(tourIndex<0||!tourLayer)return;
 const el=tourTarget(TOUR_STEPS[tourIndex]),spot=tourLayer.querySelector('.guide-spot'),bubble=tourLayer.querySelector('.guide-bubble');
 const r=el?el.getBoundingClientRect():null,pad=6;
 if(r){Object.assign(spot.style,{display:'block',left:(r.left-pad)+'px',top:(r.top-pad)+'px',width:(r.width+pad*2)+'px',height:(Math.min(r.height,innerHeight*0.6)+pad*2)+'px'});}
 else spot.style.display='none';
 // Bubble goes in the half of the screen the target is not in.
 const lower=r&&r.top+r.height/2>innerHeight/2;
 bubble.classList.toggle('is-top',!!lower);bubble.classList.toggle('is-bottom',!lower);
}
function endTour(completed){
 if(tourIndex<0)return;
 tourIndex=-1;if(tourLayer)tourLayer.hidden=true;
 guideState.tourDone=true;
 if(completed)['hold','market','records','settings'].forEach(k=>{guideState.tips[k]=true;});
 writeGuide();
 if(completed&&globalThis.demoMode)setTimeout(()=>{if(confirm('導覽結束。要清除示範資料，開始記錄自己的持倉嗎？\n\n按「取消」可以繼續看示範資料，之後再按上方的「清除示範資料」。'))clearDemo();},50);
 else if(typeof tab!=='undefined')showPageTip(tab);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&tourIndex>=0)endTour(false);});
// Pressing anything outside the bubble ends the tour, so the page never feels locked.
document.addEventListener('click',e=>{if(tourIndex>=0&&tourLayer&&!tourLayer.querySelector('.guide-bubble').contains(e.target))endTour(false);},true);
addEventListener('resize',()=>placeTour());addEventListener('scroll',()=>placeTour(),{passive:true});
/* ---------- 2026-12-10 第 3 批：第一次打開的分流、開始使用清單 ----------
   - A fresh device sees a welcome with three ways in (a shared read-only code / the demo / start recording)
     instead of jumping straight into the demo tour.
   - 持倉頁 (and the top of 設定) lists the first steps until they are done: a stock, a cash account, market data,
     and the 持股建議 setup. It hides itself once everything is done, or when the user hides it. */
function showWelcome(){
 if(document.getElementById('welcomeLayer'))return;
 const el=document.createElement('div');el.id='welcomeLayer';el.className='welcome-layer';
 el.innerHTML=`<div class="welcome-box" role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
  <h2 id="welcomeTitle">歡迎使用</h2><p class="muted">記錄自己的持股，並依市場溫度給持股建議。資料只存在這個瀏覽器。要從哪裡開始？</p>
  <div class="welcome-choice welcome-code"><b>有人分享連線碼給你嗎？</b><span class="muted">貼上唯讀連線碼，就能看大盤溫度與持股建議，不用自己部署。用手機相機掃對方給的 QR 也可以。</span>
   <div class="connect-code-row"><input id="welcomeCode" placeholder="STG1.… 或整段連結" autocomplete="off" spellcheck="false" aria-label="貼上唯讀連線碼"><button class="btn primary" type="button" onclick="welcomeConnect()">連接</button></div><p class="status-note" id="welcomeStatus" role="status"></p></div>
  <button class="welcome-choice" type="button" onclick="welcomeDemo()"><b>先看示範</b><span class="muted">用假資料走一遍畫面，大約 1 分鐘。</span></button>
  <button class="welcome-choice" type="button" onclick="welcomeStart()"><b>直接開始記錄</b><span class="muted">新增自己的股票與現金；下一步會列在持倉頁上方。</span></button>
 </div>`;
 document.body.appendChild(el);el.querySelector('#welcomeCode').focus();
}
function closeWelcome(){document.getElementById('welcomeLayer')?.remove();guideState.tourDone=true;writeGuide();}
function welcomeDemo(){document.getElementById('welcomeLayer')?.remove();startTour();}
function welcomeStart(){closeWelcome();setTab('hold');renderStartList();}
async function welcomeConnect(){
 const v=(document.getElementById('welcomeCode')?.value||'').trim(),st=document.getElementById('welcomeStatus');
 if(!v){if(st)st.textContent='請貼上對方給的連線碼。';return;}
 closeWelcome();if(typeof focusSetting==='function')focusSetting('cloudPanel');
 if(typeof applyConnectCode==='function')await applyConnectCode(v);
}
// After a read-only code connects (pasted or from a QR link): show the next steps on 持倉頁.
function afterReadonlyConnect(){guideState.tourDone=true;writeGuide();setTab('hold');renderStartList();}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('welcomeLayer'))welcomeStart();});
function startItems(){
 const rows=typeof data!=='undefined'&&Array.isArray(data)?data:[];
 const market=typeof marketConnection!=='undefined'&&!!marketConnection;
 const ready=typeof MarketCore!=='undefined'&&typeof marketSettings!=='undefined'&&MarketCore.rebalanceReady(marketSettings);
 const add="setTab('hold');document.getElementById('addPositionBtn')?.click()";
 return [
  {done:rows.some(r=>!['現金','貸款'].includes(r.cls)),text:'新增至少一檔股票',act:'新增',fn:add},
  {done:rows.some(r=>r.cls==='現金'),text:'新增要拿來投資的現金帳戶',note:'持股建議要知道你有多少現金',act:'新增',fn:add},
  {done:market,text:'連上市場資料',note:'已經架設過：填原本的網址與驗證碼即可，不用重新部署；也可以貼別人分享的唯讀連線碼',act:'前往',fn:"focusSetting('marketPanel')"},
  {done:ready,text:'完成持股建議設定（安全金、風格）',act:'開始',fn:"setTab('market');if(typeof setMarketView==='function')setMarketView('temp');startRebalSetup(1)",wait:!market}];
}
function startListHtml(compact){
 const items=startItems(),left=items.filter(i=>!i.done).length;
 // 2026-12-11 設定頁改版：設定頁上方只留一行（進度條＋查看＋隱藏），完整清單在持倉頁。
 if(compact)return `<div class="start-list is-compact start-line" role="region" aria-label="開始使用"><b>開始使用：還有 ${left} 步</b><span class="start-bar" aria-hidden="true">${items.map(i=>`<i class="${i.done?'on':''}"></i>`).join('')}</span><span class="start-count">${items.length-left} / ${items.length}</span><button class="text-btn" type="button" onclick="setTab('hold')">查看 ›</button><button class="text-btn" type="button" onclick="hideStartList()">隱藏</button></div>`;
 return `<div class="start-list${compact?' is-compact':''}" role="region" aria-label="開始使用"><div class="start-list-head"><b>開始使用：還有 ${left} 步</b><button class="text-btn" type="button" onclick="hideStartList()">隱藏</button></div><ol>${items.map(i=>`<li class="${i.done?'is-done':''}"><span class="start-mark" aria-hidden="true">${i.done?'✓':''}</span><span class="start-text">${i.text}${i.note&&!i.done?`<small>${i.note}</small>`:''}</span>${i.done?'<small class="muted">完成</small>':i.wait?'<small class="muted">先連上市場資料</small>':`<button class="btn" type="button" onclick="${i.fn}">${i.act}</button>`}</li>`).join('')}</ol></div>`;
}
function startListVisible(){
 return guideEnabled()&&!guideState.startHidden&&typeof isLive==='function'&&isLive()&&!globalThis.demoMode&&startItems().some(i=>!i.done);
}
function renderStartList(){
 const on=startListVisible();
 for(const [id,before,compact] of [['startListHold','#kpis',false],['startListSettings','#page-settings .settings-tabs',true]]){
  let el=document.getElementById(id);const anchor=document.querySelector(before);if(!anchor)continue;
  if(!el){el=document.createElement('div');el.id=id;anchor.parentNode.insertBefore(el,anchor);}
  el.hidden=!on;el.innerHTML=on?startListHtml(compact):'';
 }
}
function hideStartList(){guideState.startHidden=true;writeGuide();renderStartList();}
/* ---------- Settings: 說明 ---------- */
function renderGuideSettings(){
 const box=document.getElementById('guideSettingsBody');if(!box)return;
 // 2026-12-11 設定頁改版：全部是灰色列（開關、重新看導覽、重設小提示）＋名詞小辭典。
 box.innerHTML=`<div class="set-rows"><label class="set-row set-row-switch">${icon('bulb')}<span class="set-row-name">顯示新手提示</span><span class="set-row-val">這台裝置</span><input type="checkbox" id="guideEnabled" class="switch" ${guideState.enabled?'checked':''} onchange="setGuideEnabled(this.checked)"></label>
 ${setActRowHtml({ic:'compass',label:'重新看一次導覽',onclick:'replayTour()'})}${setActRowHtml({ic:'sync',label:'重設分頁小提示',onclick:'resetPageTips()'})}</div>
 <p class="status-note" id="guideSettingsStatus" role="status"></p>${typeof glossaryHtml==='function'?glossaryHtml():''}`;
}
function setGuideEnabled(on){guideState.enabled=!!on;writeGuide();const st=document.getElementById('guideSettingsStatus');if(st)st.textContent=on?'已開啟新手提示。':'已關閉新手提示。';if(!on)document.querySelectorAll('.page-tip').forEach(el=>el.remove());}
function replayTour(){guideState.enabled=true;writeGuide();renderGuideSettings();startTour();}
function resetPageTips(){guideState.tips={};guideState.enabled=true;guideState.startHidden=false;writeGuide();renderGuideSettings();const st=document.getElementById('guideSettingsStatus');if(st)st.textContent='已重設，各分頁的小提示會再出現一次。';}
const setTabBeforeGuide=setTab;
setTab=function(t){const r=setTabBeforeGuide.apply(this,arguments);showPageTip(t);if(t==='settings')renderGuideSettings();renderStartList();return r;};
if(typeof renderTable==='function'){const renderTableBeforeStartList=renderTable;renderTable=function(){const r=renderTableBeforeStartList.apply(this,arguments);renderStartList();return r;};}
renderGuideSettings();
// Auto start only on a fresh device, after the page settles.
// 2026-12-10 第 3 批: a fresh device first chooses how to start (welcome) instead of the demo tour.
if(guideFresh&&guideEnabled()&&!data.length&&!guideLinked()&&!globalThis.connectFromLink)setTimeout(()=>{if(!data.length&&!globalThis.demoMode&&!guideLinked())showWelcome();},400);
else if(typeof tab!=='undefined')showPageTip(tab);
renderStartList();
