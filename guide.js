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
 {tab:'hold',target:'#syncBtn',title:'更新報價',text:'按一下抓最新股價與匯率（要先在「設定 → 報價」連好報價來源）。'},
 {tab:'market',target:'#marketBody .market-rebal-card, #marketBody .card',title:'市場',text:'「持股建議」依市場溫度與你的持倉，算出建議的持股比例與可加碼金額。名詞旁的 ⓘ 可以看說明；只供參考，不是投資建議。'},
 {tab:'records',target:'#page-records .card',title:'操作紀錄與投資計畫',text:'每次買賣都記在「操作紀錄」；定期定額放「投資計畫」，到期會自動記錄。'},
 {tab:'settings',target:'.settings-tabs',title:'設定',text:'同步、報價、備份都在這裡。新手提示可以在「說明」關掉或重看。連上市場資料後，在「持股建議」卡完成 3 步設定（要投資的現金、安全金、風格），才會顯示建議金額。'}];
function readGuide(){try{const g=JSON.parse(localStorage.getItem(GUIDE_KEY)||'null');return g&&typeof g==='object'&&!Array.isArray(g)?{enabled:g.enabled!==false,tourDone:!!g.tourDone,tips:g.tips&&typeof g.tips==='object'?g.tips:{}}:null;}catch{return null;}}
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
/* ---------- Settings: 說明 ---------- */
function renderGuideSettings(){
 const box=document.getElementById('guideSettingsBody');if(!box)return;
 box.innerHTML=`<label class="guide-toggle"><input type="checkbox" id="guideEnabled" ${guideState.enabled?'checked':''} onchange="setGuideEnabled(this.checked)"> 顯示新手提示</label>
 <p class="muted">關掉後不會再出現導覽與各分頁的小提示。只影響這台裝置。</p>
 <div class="setup-actions"><button class="btn" type="button" onclick="replayTour()">重新看一次導覽</button><button class="text-btn" type="button" onclick="resetPageTips()">重設分頁小提示</button></div>
 <p class="status-note" id="guideSettingsStatus" role="status"></p>${typeof glossaryHtml==='function'?glossaryHtml():''}`;
}
function setGuideEnabled(on){guideState.enabled=!!on;writeGuide();const st=document.getElementById('guideSettingsStatus');if(st)st.textContent=on?'已開啟新手提示。':'已關閉新手提示。';if(!on)document.querySelectorAll('.page-tip').forEach(el=>el.remove());}
function replayTour(){guideState.enabled=true;writeGuide();renderGuideSettings();startTour();}
function resetPageTips(){guideState.tips={};guideState.enabled=true;writeGuide();renderGuideSettings();const st=document.getElementById('guideSettingsStatus');if(st)st.textContent='已重設，各分頁的小提示會再出現一次。';}
const setTabBeforeGuide=setTab;
setTab=function(t){const r=setTabBeforeGuide.apply(this,arguments);showPageTip(t);if(t==='settings')renderGuideSettings();return r;};
renderGuideSettings();
// Auto start only on a fresh device, after the page settles.
if(guideFresh&&guideEnabled()&&!data.length&&!guideLinked()&&!globalThis.connectFromLink)setTimeout(()=>{if((!data.length||globalThis.demoMode)&&!guideLinked())startTour();},400);
else if(typeof tab!=='undefined')showPageTip(tab);
