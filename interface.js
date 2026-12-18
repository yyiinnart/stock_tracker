/* Workspace navigation, responsive data views and guided setup. */
let analysisSection='compare',comparisonAscending=false;
const pageNames={hold:'我的持倉',analy:'比較與分析',market:'市場',records:'操作紀錄',plans:'投資計畫',settings:'設定'};
function setTab(t){
  if(!pageNames[t])t='hold';tab=t;
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('on',p.id==='page-'+t));
  document.querySelectorAll('.app-nav button').forEach(b=>{if(b.dataset.page===t)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  document.getElementById('pageTitle').textContent=pageNames[t];
  document.getElementById('histBanner').classList.toggle('show',!isLive()&&t==='analy'&&analysisSection==='charts');
  if(t==='analy'){showAnalysis(analysisSection);refreshAiPreview();}
  if(t==='records')renderAuditPage();
  if(t==='market'&&typeof showMarketPage==='function')showMarketPage();
  if(t==='settings')renderSettings();
  if(t==='plans'){if(!isLive())switchView('live');renderPlans();}
  window.scrollTo({top:0,behavior:'instant'});
}
function showAnalysis(name){
  analysisSection=name;
  document.getElementById('histBanner').classList.toggle('show',!isLive()&&tab==='analy'&&name==='charts');
  for(const [key,id] of Object.entries({compare:'comparisonPanel',charts:'analysisCharts',income:'analysisIncome'}))document.getElementById(id).hidden=key!==name;
  document.querySelectorAll('[data-analysis]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.analysis===name)));
  if(name==='compare')refreshComparison();
  if(name==='charts'){refreshAiPreview();if(typeof Chart!=='undefined')requestAnimationFrame(()=>renderCharts());}
}
/* ---------- 共用圖示與設定頁元件（2026-12-11 設定頁改版） ----------
   icon(name) 回傳線條 SVG（跟著文字顏色）。設定頁兩層：常用＝卡片（.set-card／狀態卡），不常調整＝灰色列（.set-row，點開才編輯）。
   wizHtml(key,steps)＝一次一步的設定精靈（步驟條＋目前這步＋上一步／下一步），切換不會重畫整頁，填到一半的欄位不會清掉。 */
const ICONS={
 sync:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
 chart:'<path d="M3 17l5-6 4 4 8-9"/><path d="M15 6h5v5"/>',
 download:'<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
 upload:'<path d="M12 21V9M7 14l5-5 5 5M4 4h16"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
 check:'<path d="M5 12l5 5L20 7"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 drive:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
 device:'<rect x="2" y="5" width="13" height="10" rx="1"/><path d="M1 18h15"/>',
 devices:'<rect x="2" y="5" width="13" height="10" rx="1"/><path d="M1 18h15"/><rect x="17" y="8" width="6" height="12" rx="1"/>',
 qr:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v1M14 20h1M17 20h4"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
 link:'<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
 wrench:'<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>',
 code:'<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>',
 external:'<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
 copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
 alert:'<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17h.01"/>',
 shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
 bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
 table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M10 4v16"/>',
 box:'<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
 sliders:'<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
 thermo:'<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/><path d="M12 9v7"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 coin:'<circle cx="12" cy="12" r="9"/><path d="M12 6v12M15 9h-4a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3H9"/>',
 flame:'<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z"/>',
 bars:'<path d="M3 20h18M6 16v-4M10 16V8M14 16v-6M18 16V5"/>',
 eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/>',
 more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 chevron:'<path d="M9 6l6 6-6 6"/>',
 back:'<path d="M15 6l-6 6 6 6"/>',
 bulb:'<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
 book:'<path d="M4 19V5a2 2 0 0 1 2-2h14v14H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h14"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 wallet:'<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 15h2"/>',
 flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
 edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/>',
 globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
 pulse:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
 tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="7.5" r="1"/>',
 lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 power:'<path d="M12 3v9"/><path d="M6.3 7a8 8 0 1 0 11.4 0"/>'
};
function icon(name,cls){return `<svg class="svg-i${cls?' '+cls:''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]||''}</svg>`;}
function setChip(ic,text,tone){return `<span class="set-chip${tone?' is-'+tone:''}">${ic?icon(ic):''}<span>${text}</span></span>`;}
// Status card: round icon + one-line state + chips + (at most) one main action.
function setStatusHtml(o){
 return `<div class="set-status is-${o.tone||'idle'}"${o.id?` id="${o.id}"`:''}><span class="set-status-ic">${icon(o.ic||'check')}</span><div class="set-status-main"><h3>${o.title}</h3>${o.chips?`<div class="set-chips">${o.chips}</div>`:''}</div>${o.actions?`<div class="set-status-act">${o.actions}</div>`:''}</div>`;
}
// Entry card for a first-time choice (有連線碼／自己架設).
function setEntryHtml(o){
 return `<div class="set-entry${o.accent?' is-accent':''}"${o.id?` id="${o.id}"`:''}><div class="set-entry-head"><span class="set-tile">${icon(o.ic)}</span><div><h3>${o.title}</h3>${o.sub?`<small>${o.sub}</small>`:''}</div></div>${o.body||''}</div>`;
}
/* 2026-12-17：第一次架設與「更新服務程式」分開。已經在用的服務只要把新程式貼回原本的專案、發布新版本；
   網址、驗證碼、排程、連線碼都不變。從頭架設（開新專案）另放一列，只有換新專案才需要。 */
function redeployGuideHtml(o){
 return `<ol class="redeploy-steps">
  <li><b>複製新版程式</b><div class="setup-actions"><button class="btn" type="button" onclick="${o.copy}">${icon('copy')}複製服務程式</button><button class="text-btn" type="button" onclick="${o.download}">下載 Code.gs</button></div><p id="${o.statusId}" class="status-note" role="status"></p></li>
  <li><b>貼回原本的專案</b><p class="wiz-p">到 Apps Script 打開原本的${o.project}專案（<b>不要開新專案</b>），在 Code.gs 全選、貼上取代，按儲存。</p><div class="setup-actions"><a class="btn" href="https://script.google.com/home" target="_blank" rel="noopener noreferrer">${icon('external')}開啟 Apps Script</a></div></li>
  <li><b>發布新版本</b><p class="wiz-p">部署 → 管理部署 → 按鉛筆（編輯）→「版本」選「新版本」→ 部署。<b>不要按「新增部署」</b>，那會產生新網址。</p></li>
  ${o.check?`<li><b>回來確認</b><div class="setup-actions"><button class="btn primary" type="button" onclick="${o.check}">重新檢查</button></div></li>`:''}
 </ol><p class="set-note">${icon('shield')}網址、驗證碼、每天的排程都不變，不用重新產生驗證碼或連線碼，其他裝置也不用重連。Google 若要求重新授權，照畫面允許即可。</p>`;
}
function setupAgainNote(where){return `<p class="set-note">${icon('info')}已經架設過了？不用重做：${where}</p>`;}
// Grey row: icon + name + current value + ›; opens to edit.
function setRowHtml(o){
 return `<details class="set-row${o.cls?' '+o.cls:''}"${o.id?` id="${o.id}"`:''}${o.open?' open':''}${o.attrs||''}><summary>${icon(o.ic)}<span class="set-row-name">${o.label}</span><span class="set-row-val">${o.value||''}</span>${icon('chevron','set-row-ch')}</summary><div class="set-row-body">${o.body||''}</div></details>`;
}
// Grey row that runs an action instead of opening.
function setActRowHtml(o){
 return `<button type="button" class="set-row set-row-btn${o.cls?' '+o.cls:''}" onclick="${o.onclick}">${icon(o.ic)}<span class="set-row-name">${o.label}</span><span class="set-row-val">${o.value||''}</span>${icon('chevron','set-row-ch')}</button>`;
}
// One-step-at-a-time setup guide.
const wizStep={};
function wizHtml(key,steps){
 const i=Math.min(wizStep[key]||0,steps.length-1);
 return `<div class="wiz" data-wiz="${key}"><ol class="wiz-bar">${steps.map((s,n)=>`<li class="${n<i?'is-done':n===i?'is-on':''}"><button type="button" onclick="wizGo('${key}',${n})" aria-label="第 ${n+1} 步：${s.label}"${n===i?' aria-current="step"':''}><span class="wiz-dot">${icon(s.ic,'wiz-ic')}${icon('check','wiz-ok')}</span><span class="wiz-lb">${s.label}</span></button></li>`).join('')}</ol>${steps.map((s,n)=>`<div class="wiz-step" data-step="${n}"${n===i?'':' hidden'}><div class="wiz-title"><span class="wiz-n">${n+1} / ${steps.length}</span><h4>${s.title}</h4></div>${s.body}</div>`).join('')}<div class="wiz-nav"><button class="btn" type="button" data-wiz-prev onclick="wizGo('${key}',-1,true)"${i===0?' disabled':''}>${icon('back')}上一步</button><button class="btn primary" type="button" data-wiz-next onclick="wizGo('${key}',1,true)"${i===steps.length-1?' hidden':''}>下一步${icon('chevron')}</button></div></div>`;
}
function wizGo(key,n,rel){
 const root=document.querySelector(`.wiz[data-wiz="${key}"]`);if(!root)return;
 const steps=[...root.querySelectorAll('.wiz-step')],last=steps.length-1;
 const i=Math.max(0,Math.min(last,rel?(wizStep[key]||0)+n:n));wizStep[key]=i;
 steps.forEach((s,k)=>{s.hidden=k!==i;});
 root.querySelectorAll('.wiz-bar li').forEach((li,k)=>{li.className=k<i?'is-done':k===i?'is-on':'';const b=li.querySelector('button');if(k===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
 root.querySelector('[data-wiz-prev]').disabled=i===0;root.querySelector('[data-wiz-next]').hidden=i===last;
}
// Settings tabs get their icons once (the HTML stays plain text for old tests and screen readers).
(function(){const m={cloudPanel:'sync',marketPanel:'chart',updatePanel:'download',helpPanel:'info'};document.querySelectorAll('.settings-tab').forEach(b=>{if(!b.querySelector('svg')&&m[b.dataset.panel])b.insertAdjacentHTML('afterbegin',icon(m[b.dataset.panel]));});
 document.querySelectorAll('[data-ic]').forEach(el=>{el.outerHTML=icon(el.dataset.ic,el.dataset.icCls);});if(typeof renderRemindSel==='function')renderRemindSel();})();
// Relative time for status chips: 剛剛／N 分鐘前／N 小時前／N 天前／日期.
function agoText(iso){
 const t=Date.parse(iso||'');if(!Number.isFinite(t))return '';
 const m=Math.round((Date.now()-t)/60000);
 if(m<1)return '剛剛';if(m<60)return m+' 分鐘前';const h=Math.round(m/60);if(h<24)return h+' 小時前';const d=Math.floor(h/24);if(d<31)return d+' 天前';
 return new Date(t).toLocaleDateString('zh-TW');
}
function focusSetting(id){setTab('settings');showSettingsPanel(id);const el=document.getElementById(id);el.scrollIntoView({block:'start',behavior:'instant'});el.focus({preventScroll:true});}
// Settings show one category at a time; the last one viewed is remembered for this browser session.
const SETTINGS_PANEL_KEY='portfolio_settings_panel';
function settingsPanels(){return [...document.querySelectorAll('#page-settings > .setting-row[id]')];}
// 2026-12-11: four tabs; a tab shows its group of sections (old section ids still work, e.g. focusSetting('backupPanel')).
const SETTINGS_GROUPS={cloudPanel:['cloudPanel'],marketPanel:['marketPanel','marketMinePanel'],updatePanel:['updatePanel','backupPanel'],helpPanel:['helpPanel']};
const settingsGroupOf=id=>Object.keys(SETTINGS_GROUPS).find(k=>SETTINGS_GROUPS[k].includes(id))||id;
function showSettingsPanel(id){
 const panels=settingsPanels();if(!panels.some(p=>p.id===id))id=panels[0]?.id;if(!id)return;
 const tab=settingsGroupOf(id),group=SETTINGS_GROUPS[tab]||[id];
 panels.forEach(p=>p.classList.toggle('is-off',!group.includes(p.id)));
 document.querySelectorAll('.settings-tab').forEach(t=>{const on=t.dataset.panel===tab;t.classList.toggle('on',on);t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;});
 try{sessionStorage.setItem(SETTINGS_PANEL_KEY,id);}catch{}
}
function restoreSettingsPanel(){let id='';try{id=sessionStorage.getItem(SETTINGS_PANEL_KEY)||'';}catch{}showSettingsPanel(id||'cloudPanel');}
document.querySelector('.settings-tabs')?.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;const tabs=[...document.querySelectorAll('.settings-tab')],i=tabs.indexOf(document.activeElement);if(i<0)return;const n=tabs[(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length];showSettingsPanel(n.dataset.panel);n.focus();e.preventDefault();});
function openCloud(){focusSetting('cloudPanel');}
function openCompare(){analysisSection='compare';setTab('analy');}
function refreshComparison(){
  const select=document.getElementById('compareDate'),previous=select.value;
  const keys=archLabels().filter(k=>/^\d{6}$/.test(k)).reverse();
  select.innerHTML=keys.length?keys.map(k=>`<option value="${k}">${fmtLabel(k)}</option>`).join(''):'<option value="">尚無快照</option>';
  if(keys.includes(previous))select.value=previous;
  const target=document.getElementById('compareTargetDate'),targetPrevious=target.value;
  target.innerHTML='<option value="live">目前報價</option>'+keys.map(k=>`<option value="${k}">${fmtLabel(k)}</option>`).join('');
  target.value=keys.includes(targetPrevious)?targetPrevious:'live';
  select.disabled=!keys.length;showCompare();
}
function showCompare(){
  const startSelect=document.getElementById('compareDate'),endSelect=document.getElementById('compareTargetDate');
  if(endSelect.value!=='live'&&startSelect.value&&endSelect.value<startSelect.value){
    const previousStart=startSelect.value;startSelect.value=endSelect.value;endSelect.value=previousStart;
  }
  updateSnapshotNav('compareDate');updateSnapshotNav('compareTargetDate');
  const targetKey=document.getElementById('compareTargetDate').value,targetLive=targetKey==='live',targetDate=targetLive?'目前報價':fmtLabel(targetKey),targetLabel=targetLive?'目前報價':targetDate+' 快照價',positionLabel=targetLive?'目前':targetDate;
  const key=document.getElementById('compareDate').value,direction=document.getElementById('compareDirection').value,sort=document.getElementById('compareSort').value;
  document.getElementById('compareEmpty').hidden=!!key;
  document.querySelectorAll('[data-direction]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.direction===direction)));
  const order=document.getElementById('compareSortOrder'),orderLabel=sort==='code'?(comparisonAscending?'代碼遞增':'代碼遞減'):(comparisonAscending?'低到高':'高到低');
  order.textContent=(comparisonAscending?'↑ ':'↓ ')+orderLabel;order.setAttribute('aria-label','排序方向：'+orderLabel);
  const date=fmtLabel(key),rows=PortfolioCore.sortComparisons(PortfolioCore.comparisonRows(targetLive?data:archives[targetKey]||[],archives[key]||[],/^\d{6}$/.test(key)?'20'+key.slice(0,2)+'-'+key.slice(2,4)+'-'+key.slice(4,6):'',!targetLive),sort,comparisonAscending).filter(x=>direction==='all'||x.c&&(direction==='up'?x.c.delta>0:x.c.delta<0));
  document.getElementById('compareResults').innerHTML=!key?'':!rows.length?'<p class="empty-note">無符合資料</p>':`<div class="compare-heading"><span>標的／狀態</span><span>起點價<br>${safeText(date)}</span><span>終點價<br>${safeText(targetLabel)}</span><span>價格漲跌幅</span><span>持倉相對損益 · TWD</span></div>`+rows.map(({r,c,pnl,status,oldPrice,currentPrice,shares,fx})=>{
    const missing=oldPrice==null&&currentPrice==null?'缺少兩端報價':oldPrice==null?'缺少起點價':'缺少'+targetLabel;
    return `<article class="compare-row" data-code="${safeText(r.code)}" data-status="${status}" style="--category:${CLR[r.cls]||'#c9ced8'}"><div class="compare-identity"><strong>${safeText(r.name||r.code)}</strong>${status?`<span class="comparison-position-status ${status}">${status==='sold'?'已賣出':'新增持倉'}</span>`:''}<small>${safeText(r.code)} · ${(fx??r.fx)>1.5?'USD':'TWD'}</small></div><div class="old"><span class="label">起點價 · ${safeText(date)}</span><span class="compare-price">${priceText(oldPrice)}</span></div><div class="now"><span class="label">終點價 · ${safeText(targetLabel)}</span><span class="compare-price">${priceText(currentPrice)}</span>${currentPrice==null?'<small class="comparison-price-time">終點無可用報價</small>':''}</div><div class="delta ${c?.delta>0?'pos':c?.delta<0?'neg':''}">${c?changeLabel(c):'—'}<small>${c?'價差 '+signedNumber(c.delta):missing}</small></div><div class="comparison-pnl ${pnl>0?'pos':pnl<0?'neg':''}"><span class="label">持倉相對損益 · TWD</span>${pnl==null?'—':signedNumber(Math.round(pnl))+' 元'}<small>${status==='sold'?'終點已無持股':`${positionLabel} ${numberText(shares)} 股 · 匯率 ${priceText(fx)}`}</small></div></article>`;
  }).join('');
}
function toggleComparisonOrder(){comparisonAscending=!comparisonAscending;showCompare();}

// numberText = amounts and share counts (masked in presentation mode); priceText = market prices and FX (never masked).
function priceText(value){return value==null||!Number.isFinite(Number(value))?'—':Number(value).toLocaleString('zh-TW',{maximumFractionDigits:4});}
function numberText(value){return value==null||!Number.isFinite(Number(value))?'—':(typeof privacyMask!=='undefined'&&privacyMask?MASK:priceText(value));}
function signedNumber(value){return (value>0?'+':'')+numberText(Math.round(value*10000)/10000);}
renderKPI=function(){const kpis=document.getElementById('kpis');kpis.hidden=isLive()&&!data.length;if(kpis.hidden){kpis.innerHTML='';return;}const t=totals(curData()),tp=k=>typeof tipHtml==='function'?tipHtml(k):'',pl=Math.round(t.pl)||0,rate=t.prin>0?(Math.round(pl/t.prin*1e4)/1e4||0):null;/* 2026-12-11: whole TWD, no -0 */kpis.innerHTML=`<div class="kpi"><div class="lbl">淨資產 · TWD${tp('netWorth')}</div><div class="val">${fmt(t.total)}</div><div class="delta">含現金，已扣除貸款</div></div><div class="kpi"><div class="lbl">未實現損益${tp('unrealized')}</div><div class="val ${pl>0?'pos':pl<0?'neg':''}">${pl>0?'+':''}${fmt(pl)}</div><div class="delta">${rate==null?'':`報酬率 <b class="${rate>0?'pos':rate<0?'neg':''}">${rate>0?'+':''}${(rate*100).toFixed(2)}%</b>・`}不含息</div></div><div class="kpi"><div class="lbl">投入本金 · TWD${tp('principal')}</div><div class="val">${fmt(t.prin)}</div><div class="delta">投資部位，不含現金</div></div>`;};
renderTable=function(){
  originalRenderTable();const arr=curData(),key=latestBaseline();
  document.getElementById('hcount').textContent=`${arr.filter(r=>filter==='全部'||r.cls===filter).length} 檔${isLive()?(key?' · 較 '+fmtLabel(key):' · 尚無快照'):''}`;
  document.querySelector('#htable thead th:nth-child(4)').textContent=isLive()?'現價':'快照價';
  document.getElementById('holdingsTitle').textContent='持倉明細'+(isLive()?'':' · '+fmtLabel(viewKey));
  document.querySelector('.holding-actions').hidden=!isLive();document.getElementById('holdReturnLive').hidden=isLive();
  document.getElementById('syncBtn').disabled=!isLive()||document.getElementById('syncBtn').getAttribute('aria-busy')==='true';
  document.getElementById('quoteStamp').textContent=isLive()?(quoteUpdatedAt?'報價取得 '+new Date(quoteUpdatedAt).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}):'還沒更新過報價'):'歷史快照 · 唯讀';
  { // 2026-12-10: say what the ▲▼ next to prices compares against, and what the dots are.
    const since=document.getElementById('sinceNote'),dots=document.getElementById('dotLegend'),tp=k=>typeof tipHtml==='function'?tipHtml(k):'';
    if(since){since.hidden=!(isLive()&&key);since.innerHTML=isLive()&&key?`漲跌：較 ${key.slice(2,4)}/${key.slice(4,6)} 快照${tp('changeSince')}`:'';}
    if(dots){const on=isLive()&&typeof marketDotHtml==='function'&&arr.some(r=>!['現金','貸款'].includes(r.cls)&&marketDotHtml(r.code));dots.hidden=!on;dots.innerHTML=on?`圓點＝位階${tp('positionDot')}`:'';}
  }
  document.getElementById('addPositionBtn').disabled=!isLive();
  document.getElementById('archiveBtn').disabled=!isLive();document.getElementById('reorderBtn').disabled=!isLive();
  document.querySelectorAll('#hbody tr[data-idx]').forEach(tr=>{
    const i=Number(tr.dataset.idx),r=arr[i],simple=['現金','貸款'].includes(r.cls),c=isLive()&&!simple?priceChange(r,key):null;
    tr.style.setProperty('--category',CLR[r.cls]||'#c9ced8');tr.removeAttribute('onclick');tr.classList.remove('clickable');
    tr.cells[0].innerHTML=`<button class="position-name" onclick="showPosition(${i})" aria-label="${safeText(r.code)} 詳情"><span class="code">${safeText(r.name||r.code)}</span><small><span class="position-code">${safeText(r.code)}</span><span class="category-label">${safeText(r.cls)}</span>${isLive()&&!simple&&typeof marketDotHtml==='function'?marketDotHtml(r.code):''}${isLive()&&upThisMonth(r)?'<span class="month-modified-mark" title="本月已修改" aria-label="本月已修改">✓</span>':''}</small></button>${isLive()?`<div class="position-actions">${simple?iconAction('edit','更新餘額',`openEdit(${i})`):iconAction('plus','加碼',`openTrade(${i},'buy')`)+iconAction('minus','減碼',`openTrade(${i},'sell')`)}${iconAction('more','更多操作',`positionMore(${i})`)}</div>`:''}`;

    tr.cells[3].innerHTML=simple?'<span class="price-unit">'+safeText(r.cls)+'</span>':`<span class="cell-label">${isLive()?'現價':'快照價'} · ${r.fx>1.5?'USD':'TWD'}</span><span class="price-main">${priceText(r.price)}</span>${isLive()?`${c&&key?`<small class="price-since">較 ${key.slice(2,4)}/${key.slice(4,6)}</small>`:''}<span class="price-change ${c?.delta>0?'pos':c?.delta<0?'neg':''}">${changeLabel(c)}</span>`:''}`;
    tr.cells[4].insertAdjacentHTML('afterbegin',`<span class="cell-label">${r.cls==='貸款'?'剩餘欠款':r.cls==='現金'?'餘額':'市值'} · TWD</span>`);
    tr.cells[8].insertAdjacentHTML('afterbegin','<span class="cell-label">損益 · TWD</span>');
    const profit=pnl(r);if(profit==null||profit===0){tr.cells[8].className='';tr.cells[9].className='';}
    if(reorderMode&&isLive()){tr.cells[0].insertAdjacentHTML('afterbegin','<span class="drag-handle" title="拖曳排列" aria-label="拖曳排列">↕</span>');}
  });
  if(!arr.length){document.getElementById('hbody').innerHTML=isLive()?'<tr><td colspan="10"><div class="empty-note">從第一筆持倉開始，或還原你已有的資料。<div class="empty-actions"><button class="btn primary" onclick="openAdd()">新增第一筆</button><button class="btn" onclick="focusSetting(\'backupPanel\')">還原備份</button></div></div></td></tr>':'<tr><td colspan="10"><div class="empty-note">這份快照沒有持倉資料。</div></td></tr>';}
  if(tab==='records')renderAuditPage();
  if(tab==='analy'&&analysisSection==='compare')refreshComparison();
};
function showPosition(i){const r=curData()[i];if(!r)return;const c=priceChange(r,latestBaseline());openExtra(r.code+' '+r.name+(isLive()?'':' · '+fmtLabel(viewKey)),`<p>${isLive()?'現價':'快照價'} ${priceText(r.price)} ${r.fx>1.5?'USD':'TWD'}${isLive()&&c?' · '+changeLabel(c):''}</p><dl class="position-detail">${[['股數／餘額',r.shares],['平均成本',r.avg],['本金 TWD',r.prin],['匯率',r.fx],['市值 TWD',mv(r)],['損益 TWD',pnl(r)]].map(([k,v])=>`<div><dt>${k}</dt><dd>${numberText(v)}</dd></div>`).join('')}</dl><p class="muted">${safeText(r.note||'尚無備註')}</p><p class="muted">報價取得：${safeText(r.quoteUpdatedAt?new Date(r.quoteUpdatedAt).toLocaleString('zh-TW'):'尚無時間紀錄')}</p>${isLive()&&upThisMonth(r)?'<p class="muted">本月狀態：✓ 本月已修改</p>':''}${isLive()?`<div class="detail-actions">${['現金','貸款'].includes(r.cls)?iconAction('edit','更新餘額',`closeExtra();openEdit(${i})`):iconAction('plus','加碼',`closeExtra();openTrade(${i},'buy')`)+iconAction('minus','減碼',`closeExtra();openTrade(${i},'sell')`)}${iconAction('more','更多操作',`positionMore(${i})`)}</div>`:''}`);}
function openAuditForRow(i){openAudit(data[i]?._id);}
function openAudit(id){setTab('records');document.getElementById('auditSearch').value=id?(data.find(r=>r._id===id)?.code||audit.flatMap(a=>a.changes||[]).find(c=>c.id===id)?.after?.code||''):'';document.getElementById('auditDate').value='';renderAuditPage();}
function clearAuditFilters(){document.getElementById('auditSearch').value='';document.getElementById('auditDate').value='';renderAuditPage();}
function auditDay(a){const day=a.input?.tradeDate||a.tradeDate;if(PortfolioCore.validDate(day))return day;if(a.createdAt){const d=new Date(a.createdAt);if(!isNaN(d))return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}const m=(a.at||'').match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);return m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:'';}
let showCancelledAudit=false;
function cancelledAudit(a){if(a.undone)return true;const seen=new Set();let ref=a.revisionOf||a.undoOf;while(ref&&!seen.has(ref)){seen.add(ref);const parent=audit.find(e=>e.id===ref);if(!parent)return false;if(parent.undone)return true;ref=parent.revisionOf||parent.undoOf;}return false;}
function auditMatches(a){const q=document.getElementById('auditSearch').value.trim().toLowerCase(),day=document.getElementById('auditDate').value;return (!q||JSON.stringify(a).toLowerCase().includes(q))&&(!day||auditDay(a)===day);}
function cancelledRoots(){return audit.filter(a=>!a.checkpoint&&a.type!=='deleted'&&a.undone&&!a.undoOf&&!a.revisionOf&&auditMatches(a));}
function toggleCancelledAudit(){showCancelledAudit=!showCancelledAudit;renderAuditPage();}
function auditPosition(a){const parent=a.revisionOf||a.undoOf?audit.find(e=>e.id===(a.revisionOf||a.undoOf)):null;const c=a.changes?.[0]||parent?.changes?.[0];return c?.after||c?.before||data.find(r=>r._id===a.subjectId)||{};}
function auditSummary(a){
  const t=PortfolioCore.tradeInput(a),i=a.input||{};
  if(t){const amount=t.direction==='sell'?i.proceeds:i.total??i.cost;const price=t.price??((i.gross??(t.total-t.fee*t.fx))/(t.shares*t.fx));return `${numberText(t.shares)} 股 × ${priceText(price)}　｜　${t.direction==='sell'?'實收':'支出'} ${numberText(amount)} TWD`;}
  if(a.revisionOf){const names={tradeDate:'日期',shares:'股數',price:'成交價',fx:'匯率',total:'總支出'},keys=Object.keys(names).filter(k=>JSON.stringify(a.beforeInput?.[k])!==JSON.stringify(a.afterInput?.[k]));return '修改了'+(keys.map(k=>names[k]).join('、')||'交易內容');}
  if(a.undoOf)return '已撤銷原操作，後續交易已重算';
  const c=a.changes?.[0];if(!c)return '舊版紀錄';
  if(!c.before)return '新增持倉';if(!c.after)return '刪除持倉';
  if(['現金','貸款'].includes(c.after.cls)&&c.before.shares!==c.after.shares)return `餘額 ${numberText(c.before.shares)} → ${numberText(c.after.shares)} TWD`;
  return Object.keys(fieldNames).filter(k=>k!=='lastUp'&&JSON.stringify(c.before[k])!==JSON.stringify(c.after[k])).map(k=>fieldNames[k]).join('、')||'扣款狀態更新';
}
const AUDIT_KINDS=[['all','全部'],['trade','交易'],['cash','現金與貸款'],['auto','自動排程'],['edit','部位編輯']];
let auditKindFilter='all';
function setAuditKind(kind){auditKindFilter=AUDIT_KINDS.some(([k])=>k===kind)?kind:'all';renderAuditPage();}
function auditRoot(a){let root=a;const seen=new Set();while((root.revisionOf||root.undoOf)&&!seen.has(root.id)){seen.add(root.id);const parent=audit.find(e=>e.id===(root.revisionOf||root.undoOf));if(!parent)break;root=parent;}return root;}
function shortDate(day){const [y,m,d]=day.split('-');return (y===localDate().slice(0,4)?'':y+'/')+Number(m)+'/'+Number(d);}
function auditDayLabel(day){
  if(!day)return '日期不明';
  const today=localDate(),y=new Date(today+'T12:00:00');y.setDate(y.getDate()-1);
  const yesterday=`${y.getFullYear()}-${String(y.getMonth()+1).padStart(2,'0')}-${String(y.getDate()).padStart(2,'0')}`;
  const week='日一二三四五六'[new Date(day+'T12:00:00').getDay()];
  return (day===today?'今天 · ':day===yesterday?'昨天 · ':'')+shortDate(day)+'（週'+week+'）';
}
function localDay(iso){const d=new Date(iso||'');return isNaN(d)?'':`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function autoMeta(info){
  if(!info?.dueDate)return '自動記錄';
  const recorded=localDay(info.recordedAt);
  return shortDate(info.dueDate)+' 到期 · '+(!recorded||recorded===info.dueDate?'自動記錄':shortDate(recorded)+' 開啟時補記');
}
function auditGapNote(){
  if(!isLive()||!['all','auto','cash'].includes(auditKindFilter))return '';
  const gaps=PortfolioCore.scheduleGaps({recurring,dca,audit}).filter(g=>g.type==='recurring');
  if(!gaps.length)return '';
  const items=gaps.map(g=>`<li><span>${safeText(g.name)} ${Number(g.month.slice(5))} 月</span><button type="button" class="text-btn" onclick="planAddNote('${g.type}','${safeText(g.type==='dca'?g.code:g.id)}','${g.month}')">補說明紀錄</button></li>`).join('');
  return `<div class="status-note audit-gap"><p>${gaps.length} 期自動排程已套用但沒有紀錄<button type="button" class="audit-info" onclick="alert(this.title)" title="通常是另一台裝置開著舊版頁面時套用的。餘額已變動，但當時的頁面沒有寫紀錄。補說明紀錄只留一筆說明，不改任何數字。" aria-label="說明：為什麼沒有紀錄">ⓘ</button></p><ul class="audit-gap-list">${items}</ul></div>`;
}
// 2026-12-17：排程扣款與主紀錄互相標示。主紀錄（定期定額、貸款還本）多一行「從哪個帳戶扣了多少、餘額變化」，
// 扣款／退回紀錄標出對應哪一筆，篩「交易」時也看得到現金的變動。
function auditCashLine(a){
 const cash=e=>{const c=e.changes?.[0],r=c?.after||c?.before||{};return {name:`${r.name||r.code||'扣款帳戶'}（${r.code||''}）`,from:c?.before?.shares,to:c?.after?.shares};};
 const parentText=e=>{if(!e)return '已刪除的紀錄';const t=PortfolioCore.tradeInput(e),r=e.changes?.[0]?.after||e.changes?.[0]?.before||{};return t?`${r.code||''} ${t.direction==='sell'?'減碼':'加碼'} ${numberText(t.shares)} 股`:String(e.label||'').replace('：',' · ');};
 if(a.debit>0&&a.linkedTo){const p=audit.find(e=>e.id===a.linkedTo);return `對應：${parentText(p)}${a.refundedBy?' · 已退回':''}`;}
 if(a.refundOf){const d=audit.find(e=>e.id===a.refundOf),p=d&&audit.find(e=>e.id===d.linkedTo);return `對應：${parentText(p)}（已刪除或撤銷）`;}
 const d=audit.find(e=>e.linkedTo===a.id&&e.debit>0&&!e.refundOf);if(!d)return '';
 const c=cash(d);return `從 ${c.name} 扣款 ${numberText(d.debit)} · 餘額 ${numberText(c.from)} → ${numberText(c.to)}${d.refundedBy?' · 已退回':''}`;
}
function renderAuditRow(a,index){
  const root=auditRoot(a),info=PortfolioCore.autoInfo(root);
  const actionable=!a.undone&&!a.undoOf&&!a.revisionOf&&a.changes?.length===1,editable=actionable&&!!PortfolioCore.tradeInput(a),r=auditPosition(a),t=PortfolioCore.tradeInput(a);
  const kind=t?(t.direction==='sell'?'−':'＋'):a.revisionOf?'修改':a.undoOf?'撤銷':info?String(a.label||'').replace('：',' · '):a.label;
  const title=`${safeText(kind)} <span class="audit-code">${safeText(r.code||'')}</span> ${safeText(r.name||'')}`;
  const status=a.undone&&!a.undoOf?'已撤銷':a.revisedAt?'已修改':a.mergedCount>1?`同日 ${a.mergedCount} 次合併`:'';
  const badge=info?'<span class="audit-badge" title="排程自動記錄">自動</span>':'';
  const action=(icon,label,fn)=>iconAction(icon,label,`event.preventDefault();event.stopPropagation();${fn}`);
  return `<details class="audit-entry${info?' is-auto':''}" data-audit-index="${index}"><summary><span class="audit-row-copy"><strong style="--category:${CLR[r.cls]||'var(--ink)'}">${title}${badge}${status?`<span class="audit-status">${status}</span>`:''}</strong><small>${safeText(auditSummary(a))}</small>${(cl=>cl?`<small class="audit-cash">${safeText(cl)}</small>`:'')(auditCashLine(a))}${info&&!a.undoOf&&!a.revisionOf?`<small class="audit-meta">${safeText(autoMeta(info))}</small>`:''}</span><span class="audit-row-actions">${editable?action('edit','修改交易',`editAuditTrade(${index})`):''}${actionable?action('trash','刪除這筆',`confirmDeleteAudit(${index})`):''}</span></summary><div class="audit-detail">${auditCompactDetails(a)}<div class="audit-detail-footer"><span>交易日 ${safeText(auditDay(a)||'—')} · 登錄 ${safeText(a.at||a.createdAt||'—')}</span>${a.undone&&!a.undoOf&&!a.revisionOf?iconAction('trash','永久刪除這筆紀錄',`purgeAuditEntry(${index})`):''}</div></div></details>`;
}
/* R2: deleted trades (and legacy cancelled entries) show as one grey line. */
let showDeletedAudit=(()=>{try{return localStorage.getItem('audit_show_deleted')!=='0';}catch{return true;}})();
function toggleDeletedAudit(){showDeletedAudit=!showDeletedAudit;try{localStorage.setItem('audit_show_deleted',showDeletedAudit?'1':'0');}catch{}renderAuditPage();}
function legacyRoot(a){return !!a.undone&&!a.undoOf&&!a.revisionOf;}
function deletedView(a){return a.type==='deleted'?a:PortfolioCore.deletedSummary(a,a.undoneAt||'');}
function deletedText(d){
  const s=d.summary||{},label=String(d.label||'').replace(/：.*$/,'');
  const what=s.kind==='trade'?`${s.side==='sell'?'減碼':'加碼'} ${s.code} ${numberText(s.shares)} 股`:`${label} ${s.code}`;
  const day=localDay(d.deletedAt);
  return `已刪除（數字已還原）· ${what}${s.auto?' · 自動':''}${day?' · '+shortDate(day)+' 刪除':''}`;
}
function renderNoteRow(a){const s=a.summary||{},text=`補記說明 · ${s.name||s.code||''} ${s.dueDate?Number(s.dueDate.slice(5,7))+' 月':''} · ${a.note||''}`;return `<div class="audit-entry is-note"><div class="audit-note-row" title="${safeText(text)}">${safeText(text)}</div></div>`;}
function renderDeletedRow(d){return `<div class="audit-entry is-deleted"><div class="audit-deleted-row" title="這筆交易已刪除，持股與本金已扣回，之後的交易也已重算。這行只是摘要，可在「⋯ 管理」清除，清除不會改數字。">${safeText(deletedText(d))}</div></div>`;}
function purgeDeletedAudit(){
  const n=audit.filter(a=>a.type==='deleted').length;if(!n)return;
  if(!confirm(`清除 ${n} 行已刪除摘要？\n只移除灰色摘要，持倉數字與其他紀錄不變。這項清除無法復原。`))return;
  audit=audit.filter(a=>a.type!=='deleted');save();persistNow();renderAuditPage();showToast(`已清除 ${n} 行已刪除摘要`,null);
}
function flattenAccept(e){const k=PortfolioCore.auditCategory(e);return (auditKindFilter==='all'?['edit','cash'].includes(k):k===auditKindFilter)&&auditMatches(e);}
function flattenAuditRecords(){
  const plan=PortfolioCore.flattenPlan(audit,flattenAccept);
  if(!plan.ids.length){alert(plan.kept.length?`符合篩選的 ${plan.kept.length} 筆都夾在交易之間且改過股數或本金，為了之後撤銷交易仍算得對，無法壓平。`:'目前篩選沒有可壓平的編輯紀錄。');return;}
  if(!confirm(`壓平 ${plan.ids.length} 筆編輯紀錄？\n只移除紀錄，所有持倉數字維持現狀；交易與自動排程紀錄不受影響。${plan.kept.length?`\n另有 ${plan.kept.length} 筆夾在交易之間、改過股數或本金，會保留。`:''}\n10 秒內可復原。`))return;
  const snap=auditSnapshot(),r=PortfolioCore.flattenEdits(data,audit,flattenAccept);
  audit=r.audit;save();persistNow();renderAuditPage();showToast(`已壓平 ${r.removed} 筆紀錄`,()=>restoreAuditSnapshot(snap));
}
function renderAuditManage(){
  const set=(id,text,disabled)=>{const el=document.getElementById(id);if(!el)return;el.textContent=text;if(disabled!==undefined)el.disabled=disabled;};
  const deleted=audit.filter(a=>a.type==='deleted').length,cancelled=cancelledRoots().length,total=audit.filter(a=>!a.checkpoint&&a.type!=='deleted').length;
  set('toggleDeletedAudit',showDeletedAudit?'隱藏已刪除摘要':'顯示已刪除摘要');
  const toggle=document.getElementById('showCancelledAudit');if(toggle){toggle.setAttribute('aria-pressed',String(showCancelledAudit));toggle.textContent=showCancelledAudit?'隱藏舊撤銷歷程':'顯示舊撤銷歷程';}
  const flat=PortfolioCore.flattenPlan(audit,flattenAccept).ids.length;set('flattenAudit',`壓平編輯紀錄（${flat}）`,!flat);
  set('purgeDeletedAudit',`清除已刪除摘要（${deleted}）`,!deleted);
  set('purgeCancelledAudit',`清除舊撤銷紀錄（${cancelled}）`,!cancelled);
  set('purgeAllAudit',`清空全部紀錄（${total}）`,!total);
}
function renderAuditPage(){
  const kindBox=document.getElementById('auditKind');
  if(kindBox)kindBox.innerHTML=AUDIT_KINDS.map(([k,label])=>`<button type="button" class="${k===auditKindFilter?'on':''}" aria-pressed="${k===auditKindFilter}" onclick="setAuditKind('${k}')">${label}</button>`).join('');
  renderAuditManage();
  const rows=[];
  audit.forEach((a,index)=>{
    if(a.checkpoint||!auditMatches(a))return;
    if(a.type==='note'){if(PortfolioCore.auditFilterMatch(a,auditKindFilter))rows.push({a,index,note:true});return;}
    if(a.type==='deleted'||(!showCancelledAudit&&cancelledAudit(a))){
      if(!showDeletedAudit||!(a.type==='deleted'||legacyRoot(a)))return;
      const d=deletedView(a);if(PortfolioCore.auditFilterMatch(d,auditKindFilter))rows.push({a,index,deleted:d});return;
    }
    if(PortfolioCore.statusOnly(a)&&auditKindFilter!=='edit')return;
    if(PortfolioCore.auditFilterMatch(auditRoot(a),auditKindFilter,auditPosition(a).cls))rows.push({a,index});
  });
  rows.sort((x,y)=>auditDay(y.a).localeCompare(auditDay(x.a))||y.index-x.index);
  let html='',lastDay=null;
  for(const {a,index,deleted} of rows){const day=auditDay(a);if(day!==lastDay){html+=`<h3 class="audit-day">${safeText(auditDayLabel(day))}</h3>`;lastDay=day;}html+=a.type==='note'?renderNoteRow(a):deleted?renderDeletedRow(deleted):renderAuditRow(a,index);}
  document.getElementById('auditList').innerHTML=auditGapNote()+(html||'<p class="empty-note">'+(audit.some(a=>!a.checkpoint)?'沒有符合的紀錄。可調整篩選。':'尚無操作紀錄。')+'</p>');
}
/* ===== R3 投資計畫：本月總覽＋單一排程清單 ===== */
let planKindFilter='all';
const PLAN_KINDS=[['all','全部'],['dca','定期定額'],['recurring','貸款與收支']];
function setPlanKind(k){planKindFilter=PLAN_KINDS.some(([x])=>x===k)?k:'all';renderPlans();}
function planRef(type,idx){return type==='dca'?dca[idx]:recurring[idx];}
function planItems(){
  return [...dca.map((p,idx)=>({type:'dca',idx,s:p,name:p.code,detail:data.find(x=>x.code===p.code&&!['現金','貸款'].includes(x.cls))?.name||'找不到對應持倉',kind:'定期定額',mode:p.auto?'自動':'手動',amount:Number(p.amt)||0,day:p.day,active:!!p.auto,code:p.code})),
    ...recurring.map((r,idx)=>({type:'recurring',idx,s:r,name:r.name||r.code,detail:r.code,kind:r.type==='loan'?'貸款還本':r.type==='income'?'固定收入':'固定支出',mode:r.enabled===false?'已暫停':'自動',amount:Number(r.amount)||0,day:r.day,active:r.enabled!==false,code:r.code,loan:r.type==='loan',sign:r.type==='income'?1:-1}))];
}
function monthLabel(m){return Number(m.slice(5))+' 月';}
function planMonthState(item,m){
  const v=getRun(item.s,m);if(v.status!=='upcoming')return v;
  if(item.s.start&&m<item.s.start)return {status:'notStarted'};
  if(!Number.isInteger(Number(item.day))||!item.day)return {status:'noDay'};
  const due=scheduleDue(item.type,item.s,m);
  return due>localToday()?{status:'upcoming',due}:{status:item.active?'pending':'due',due};
}
function planReviewMonths(item){const runs=PortfolioCore.scheduleRuns(item.s);return Object.keys(runs).sort().filter(m=>getRun(item.s,m).status==='needsReview');}
function planFocusMonth(item){return planReviewMonths(item)[0]||curMonth();}
function planStatusText(v){
  switch(v.status){
    case 'upcoming':return shortDate(v.due)+' 到期';
    case 'pending':return '待自動記錄';
    case 'due':return '已到期 · 待記錄';
    case 'recorded':return v.by==='auto'?'已記錄 · 自動':v.by==='manual'?'已記錄 · 手動':'已記錄';
    case 'checked':return '已核對';
    case 'needsReview':return '待確認';
    case 'skipped':return '已略過';
    case 'notStarted':return '尚未開始';
    case 'noDay':return '未設定日期';
    default:return '—';
  }
}
function planReviewHtml(item,m,v){
  const btn=(label,fn,primary)=>`<button type="button" class="btn${primary?' primary':''}" onclick="${fn}">${label}</button>`;
  const args=`'${item.type}',${item.idx},'${m}'`,skip=btn('略過本期',`planSkip(${args})`);
  let msg='',actions='';
  if(v.reason==='manual'){
    const e=audit.find(a=>a.id===v.candidateId),t=e&&PortfolioCore.tradeInput(e);
    msg=`${monthLabel(m)}已有一筆手動買進${t?`（${shortDate(t.tradeDate||auditDay(e))} · ${numberText(t.shares)} 股）`:''}。這筆就是定期定額嗎？`;
    actions=(e?btn('是，連結這筆',`planLink(${args})`,true):'')+btn('不是，補記自動扣款',`planRecordNow(${args})`)+skip;
  }else if(v.reason==='deleted'){msg=`${monthLabel(m)}的紀錄已刪除，數字已還原。要重新記錄這期嗎？`;actions=btn('重新記錄',`planRecordNow(${args})`,true)+skip;}
  else if(v.reason==='noPrice'){msg=`${monthLabel(m)}：缺少現價，更新報價後會自動重試。`;actions=skip;}
  else if(v.reason==='noTarget'){msg=`${monthLabel(m)}：找不到對應持倉，代碼需與持倉一致。`;actions=btn('編輯',`planEdit('${item.type}',${item.idx})`)+skip;}
  else if(v.reason==='noSource'){msg=`${monthLabel(m)}：找不到扣款帳戶「${item.s.from||''}」，請確認現金部位代碼。`;actions=btn('編輯',`planEdit('${item.type}',${item.idx})`)+skip;}
  else if(v.reason==='amount'){msg=`${monthLabel(m)}：扣款金額扣除手續費後不足以買進。`;actions=btn('編輯',`planEdit('${item.type}',${item.idx})`)+skip;}
  else{msg=`${monthLabel(m)}需要確認。`;actions=btn('重新記錄',`planRecordNow(${args})`,true)+skip;}
  return `<div class="plan-review" role="group" aria-label="${safeText(item.name)} 待確認"><p>${safeText(msg)}</p><div class="plan-review-actions">${actions}</div></div>`;
}
function planHistoryHtml(item){
  const months=[];let m=curMonth();for(let i=0;i<6;i++){if(item.s.start&&m<item.s.start)break;months.push(m);const [y,n]=m.split('-').map(Number);m=n===1?`${y-1}-12`:`${y}-${String(n-1).padStart(2,'0')}`;}
  if(!months.length)return '<p class="muted">尚未開始。</p>';
  return `<ol class="plan-history">${months.map(m=>{const v=planMonthState(item,m),linked=v.auditId&&audit.some(a=>a.id===v.auditId);return `<li><span>${m.replace('-','/')}</span><span class="plan-status s-${v.status}">${planStatusText(v)}</span>${linked?`<button type="button" class="text-btn" onclick="planOpenRecords('${safeText(item.code)}')">紀錄</button>`:'<span></span>'}</li>`;}).join('')}</ol>`;
}
// 2026-12-11 介面精簡: short status with an icon (the full text is the tooltip); upcoming = 「N 天後」.
const PLAN_STATUS_ICON={upcoming:'clock',pending:'clock',due:'alert',recorded:'check',checked:'check',needsReview:'alert',skipped:'minus'};
function planStatusShort(v){
  if(v.status==='upcoming'&&v.due){const d=Math.round((Date.parse(v.due)-Date.parse(localToday()))/864e5);if(d>0)return `${d} 天後`;}
  if(v.status==='recorded')return '已記錄';
  if(v.status==='due')return '待記錄';
  return planStatusText(v);
}
function planRowHtml(item){
  const m=planFocusMonth(item),v=planMonthState(item,m),focusOther=m!==curMonth();
  // 2026-12-11 介面精簡: type icon instead of 「貸款還本・自動」; no 「/月」「每月」 (the whole page is monthly).
  const ico=item.type==='dca'?'calendar':item.loan?'bank':'swap';
  const mode=item.mode==='自動'?`<span class="plan-auto" title="自動" role="img" aria-label="自動">${actionIcon('repeat')}</span>`:`<small class="plan-mode">${safeText(item.mode)}</small>`;
  const st=PLAN_STATUS_ICON[v.status];
  return `<div class="plan-item" data-plan="${item.type}:${item.idx}"><details class="plan-row"><summary><span class="plan-ico" title="${safeText(item.kind)}" role="img" aria-label="${safeText(item.kind)}">${actionIcon(ico)}</span><span class="plan-name"><strong><span>${safeText(item.name)}</span>${mode}</strong>${item.type==='dca'?`<small>${safeText(item.detail)}</small>`:''}</span><span class="plan-amt">${fmt(item.amount)}</span><span class="plan-day">${item.day?`${item.day} 日`:'—'}</span><span class="plan-status s-${v.status}" title="${safeText((focusOther?monthLabel(m)+' ':'')+planStatusText(v))}">${st?actionIcon(st):''}<span>${focusOther?monthLabel(m)+' ':''}${planStatusShort(v)}</span></span><span class="plan-actions">${iconAction('edit','編輯排程',`event.preventDefault();event.stopPropagation();planEdit('${item.type}',${item.idx})`)}</span></summary><div class="plan-detail">${planActionsHtml(item,m,v)}<h4>近 6 期</h4>${planHistoryHtml(item)}</div></details>${v.status==='needsReview'?planReviewHtml(item,m,v):''}</div>`;
}
function planGapsHtml(){
  const gaps=PortfolioCore.scheduleGaps({recurring,dca,audit});if(!gaps.length)return '';
  return `<div class="plan-gaps status-note"><p>${gaps.length} 期已套用但沒有紀錄（通常是舊版頁面套用的）。數字不會被改動，可補一筆說明紀錄。</p><ul>${gaps.map(g=>`<li><span>${safeText(g.name)} · ${monthLabel(g.month)}</span><button type="button" class="text-btn" onclick="planAddNote('${g.type}','${safeText(g.type==='dca'?g.code:g.id)}','${g.month}')">補說明紀錄</button></li>`).join('')}</ul></div>`;
}
function renderPlans(){
  const overview=document.getElementById('planOverview'),list=document.getElementById('planList');if(!overview||!list)return;
  if(!isLive()){list.innerHTML='<p class="muted">歷史快照為唯讀，排程只作用於即時持倉。</p>';overview.innerHTML='';return;}
  const items=planItems(),m=curMonth(),count={recorded:0,review:0,upcoming:0,skipped:0,due:0};
  let invest=0,principal=0,cash=0;
  for(const item of items){
    const v=planMonthState(item,m);
    if(['recorded','checked'].includes(v.status))count.recorded++;else if(['upcoming','pending'].includes(v.status))count.upcoming++;else if(v.status==='skipped')count.skipped++;else if(v.status==='due')count.due++;
    count.review+=planReviewMonths(item).length;
    if(item.type==='dca')invest+=item.amount;else if(item.active){if(item.loan)principal+=item.amount;else cash+=item.sign*item.amount;}
  }
  const checkable=items.some(item=>planMonthState(item,m).status==='recorded');
  // 2026-12-11 介面精簡: the month summary sits in the 排程 card — one dot per schedule (filled = recorded), amount chips;
  // 「本月全部核對」 only appears when something can be checked.
  const title=document.getElementById('planTitle');if(title)title.textContent=`${Number(m.slice(5))} 月排程`;
  const dot=item=>{const v=planMonthState(item,m),k=planReviewMonths(item).length||['due','needsReview'].includes(v.status)?'warn':['recorded','checked'].includes(v.status)?'done':v.status==='skipped'?'skip':'todo';return `<i class="plan-dot is-${k}"></i>`;};
  const chip=(icon,text,cls='')=>`<span class="plan-chip${cls}">${actionIcon(icon)}${text}</span>`;
  overview.innerHTML=items.length?`<div class="plan-overview"><span class="plan-dots" role="img" aria-label="本月已記錄 ${count.recorded}／${items.length} 項">${items.map(dot).join('')}<b>${count.recorded}/${items.length}</b></span>${invest?chip('trendUp',`投入 ${fmt(invest)}`):''}${principal?chip('bank',`還本 ${fmt(principal)}`):''}${cash?chip('swap',`收支 ${cash>0?'+':'−'}${fmt(Math.abs(cash))}`):''}${count.review?chip('alert',`待確認 ${count.review}`,' is-warn'):''}${count.due?chip('alert',`待記錄 ${count.due}`,' is-warn'):''}${checkable?`<button type="button" class="text-btn plan-check-all" onclick="planCheckAll()" title="已記錄只代表這裡記了帳，不代表銀行已扣款成功。對完銀行明細後按「核對」，核對與否不影響任何計算。">本月全部核對</button>`:''}</div>`:'';
  // The type filter only shows up when the list is long (more than 8 schedules).
  const kindBox=document.getElementById('planKind'),many=items.length>8;
  if(!many)planKindFilter='all';
  if(kindBox){kindBox.hidden=!many;kindBox.innerHTML=many?PLAN_KINDS.map(([k,label])=>`<button type="button" class="${k===planKindFilter?'on':''}" aria-pressed="${k===planKindFilter}" onclick="setPlanKind('${k}')">${label}</button>`).join(''):'';}
  const shown=items.filter(i=>planKindFilter==='all'||i.type===planKindFilter);
  list.innerHTML=planGapsHtml()+(shown.length?shown.map(planRowHtml).join(''):'<p class="empty-note">尚未設定排程。按「＋ 新增」建立定期定額或固定收支。</p>');
  if(typeof renderStrat==='function')renderStrat();   // 2026-12-11: 操作策略 moved to this page
}
renderDCA=renderPlans;renderRecurring=function(){};
function planCommit(msg,snapshot){save();persistNow();render();document.getElementById('extraDialog')?.close();if(msg)showToast(msg,snapshot?()=>restoreAuditSnapshot(snapshot):null);}
function planLink(type,idx,m){const s=planRef(type,idx),v=getRun(s,m);if(!v.candidateId)return;const snap=auditSnapshot();setRun(s,m,{status:'recorded',by:'manual',auditId:v.candidateId,recordedAt:new Date().toISOString()});planCommit('已連結這筆手動買進',snap);}
function planRecordNow(type,idx,m){
  const s=planRef(type,idx),snap=auditSnapshot();ensureRowIds();
  const result=type==='dca'?runDca(s,m,{force:true}):runRecurring(s,m);
  if(result==='review'){planCommit(null);alert(planStatusText(getRun(s,m))+'：'+({noPrice:'缺少現價',noTarget:'找不到對應持倉',amount:'金額不足',noSource:'找不到扣款帳戶'}[getRun(s,m).reason]||'無法記錄'));return;}
  planCommit(`已記錄 ${monthLabel(m)}`,snap);
}
function planManual(type,idx,m){if(type==='dca'){document.getElementById('extraDialog')?.close();openDCA(dca[idx].code);}else planRecordNow(type,idx,m);}
function planSkip(type,idx,m){const s=planRef(type,idx),snap=auditSnapshot();setRun(s,m,{status:'skipped',skippedAt:new Date().toISOString()});planCommit(`已略過 ${monthLabel(m)}`,snap);}
function planUnskip(type,idx,m){const s=planRef(type,idx),snap=auditSnapshot();setRun(s,m,null);if(type==='dca')applyDueDCA();else applyDueRecurring();planCommit(`已取消略過 ${monthLabel(m)}`,snap);}
function planCheck(type,idx,m,on=true){const s=planRef(type,idx),runs=PortfolioCore.scheduleRuns(s),run=runs[m];if(!run)return;if(on)run.checkedAt=new Date().toISOString();else delete run.checkedAt;setRun(s,m,run);planCommit(on?`已核對 ${monthLabel(m)}`:'已取消核對');}
function planCheckAll(){
  const m=curMonth(),now=new Date().toISOString();let n=0;
  for(const item of planItems()){if(planMonthState(item,m).status!=='recorded')continue;const runs=PortfolioCore.scheduleRuns(item.s);runs[m].checkedAt=now;setRun(item.s,m,runs[m]);n++;}
  if(n)planCommit(`已核對 ${n} 項`);
}
function planTogglePause(type,idx){
  const s=planRef(type,idx);
  if(type==='dca'){if(!s.auto&&!(Number.isInteger(Number(s.day))&&s.day>=1)){alert('啟用自動記錄前，請先設定每月扣款日');planEdit(type,idx);return;}s.auto=!s.auto;if(s.auto&&!s.start)s.start=curMonth();if(s.auto)applyDueDCA();}
  else{s.enabled=s.enabled===false;if(s.enabled)applyDueRecurring();}
  planCommit(type==='dca'?(s.auto?'已啟用自動記錄':'已改為手動記錄'):(s.enabled?'已恢復自動記帳':'已暫停'));
}
function planEdit(type,idx){document.getElementById('extraDialog')?.close();if(type==='dca')openDCAEdit(idx);else openRecurring(idx);}
function planOpenRecords(code){setTab('records');document.getElementById('auditSearch').value=code;document.getElementById('auditDate').value='';renderAuditPage();}
/* 2026-12-17 方案 A：拿掉「⋯」子面板。編輯在列上（✎），每月操作在展開區最上面；待確認時處理方式已列在列下方，這裡不重複。 */
function planActionsHtml(item,m,v){
  const type=item.type,idx=item.idx,args=`'${type}',${idx},'${m}'`,b=(label,fn)=>`<button type="button" class="btn" onclick="${fn}">${label}</button>`;
  const can=['upcoming','due','pending'].includes(v.status),review=v.status==='needsReview',when=m!==curMonth()?monthLabel(m):'本期';
  const actions=[
    can?b(type==='dca'?`手動記錄${when}`:`立即記錄${when}`,`planManual(${args})`):'',
    review?'':v.status==='skipped'?b(`取消略過${when}`,`planUnskip(${args})`):['recorded','checked'].includes(v.status)?'':b(`略過${when}`,`planSkip(${args})`),
    v.status==='recorded'?b(`核對${when}`,`planCheck(${args})`):v.status==='checked'?b('取消核對',`planCheck(${args},false)`):'',
    b('查看紀錄',`planOpenRecords('${safeText(item.code)}')`)
  ].filter(Boolean).join('');
  return `<div class="plan-menu" role="group" aria-label="${safeText(item.name)} 操作">${actions}</div>`;
}
// 舊入口保留：展開該排程列。
function openPlanMenu(type,idx){const row=document.querySelector(`#planList [data-plan="${type}:${idx}"] details`);if(row){row.open=true;row.scrollIntoView({block:'nearest'});}}
function openPlanAdd(){openPlanDialog('dca');}
function planAddNote(type,id,m){
  const s=type==='dca'?dca.find(p=>p.code===id):recurring.find(r=>r.id===id);if(!s)return;
  const target=type==='dca'?data.find(x=>x.code===s.code&&!['現金','貸款'].includes(x.cls)):data.find(x=>x.code===s.code&&x.cls===(s.type==='loan'?'貸款':'現金'));
  const now=new Date(),due=dueDate(m,s.day||1),name=type==='dca'?s.code:(s.name||s.code);
  const entry={id:rowId(),type:'note',createdAt:now.toISOString(),at:now.toLocaleString('zh-TW'),tradeDate:due,label:'補記說明：'+name,note:'這期已在舊版頁面套用，當時沒有留下紀錄；數字未變動。',summary:{kind:'note',code:s.code,name,cls:target?.cls||'',auto:true,scheduleType:type,scheduleId:type==='dca'?'dca:'+s.code:s.id,dueDate:due}};
  const snap=auditSnapshot();audit.push(entry);setRun(s,m,{status:'recorded',by:'legacy',auditId:entry.id,recordedAt:now.toISOString()});planCommit(`已補 ${name} ${monthLabel(m)}說明紀錄`,snap);
}
function planReviewCount(){return planItems().reduce((n,item)=>n+planReviewMonths(item).length,0);}
function auditCompactDetails(a){
  const value=v=>safeText(typeof v==='number'?numberText(v):v??'—');
  const table=rows=>rows.length?`<table class="audit-change-table"><thead><tr><th>項目</th><th>變更前</th><th>變更後</th></tr></thead><tbody>${rows.map(([label,b,n])=>`<tr><td>${label}</td><td>${value(b)}</td><td>${value(n)}</td></tr>`).join('')}</tbody></table>`:'';
  if(a.revisionOf){const labels={tradeDate:'交易日期',shares:'股數',price:'成交價',fee:'手續費',fx:'匯率',total:'總支出 TWD'},b=a.beforeInput||{},n=a.afterInput||{};return table(Object.keys(labels).filter(k=>JSON.stringify(b[k])!==JSON.stringify(n[k])).map(k=>[labels[k],b[k],n[k]]));}
  const t=PortfolioCore.tradeInput(a),keys=t?['shares','prin','avg']:Object.keys(fieldNames).filter(k=>k!=='lastUp');
  let html=(a.changes||[]).map(c=>table(keys.filter(k=>JSON.stringify(c.before?.[k])!==JSON.stringify(c.after?.[k])).map(k=>[fieldNames[k],c.before?.[k],c.after?.[k]]))).join('');
  if(!html&&!t){const c=a.changes?.[0];html=c&&c.before?.lastUp!==c.after?.lastUp?table([['扣款狀態',c.before?.lastUp,c.after?.lastUp]]):safeText(a.detail||'沒有持倉數值變動');}
  if(t){const i=a.input;html+=`<div class="audit-fee">手續費 <span>${numberText(i.fee??0)} ${safeText(i.currency||(t.fx>1.5?'USD':'TWD'))}</span></div><details class="audit-more"><summary>詳細資料</summary><dl><div><dt>交易日期</dt><dd>${value(t.tradeDate||'未提供')}</dd></div><div><dt>成交金額</dt><dd>${value(i.gross)} TWD</dd></div><div><dt>交易匯率</dt><dd>${value(t.fx)}</dd></div><div><dt>輸入方式</dt><dd>${safeText(i.source||'—')}</dd></div></dl></details>`;}
  return html;
}
function purgeAuditEntry(index){const a=audit[index];if(a)purgeAuditRecords([a.id]);}
function purgeCancelledAudit(){purgeAuditRecords(cancelledRoots().map(a=>a.id));}
function purgeAllAudit(){
  const n=audit.filter(a=>!a.checkpoint).length;
  if(!n){alert('目前沒有操作紀錄');return;}
  if(!confirm(`將永久刪除全部 ${n} 筆操作紀錄（包含尚未撤銷的交易）。\n持倉數字不變，但這些交易之後將無法再修改或撤銷。\n這項刪除無法復原。`))return;
  if(!confirm('再確認一次：真的要清空所有操作紀錄嗎？\n系統會先自動下載一份備份檔。'))return;
  try{download(new Blob([JSON.stringify({...portfolioPayload(),exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}),`清空操作紀錄前備份_${stamp()}.json`);}
  catch(e){alert('備份下載失敗，已停止清空：'+e.message);return;}
  audit=[];save();persistNow();renderAuditPage();showToast(`已永久刪除 ${n} 筆紀錄`,null);
}
function purgeAuditRecords(ids){try{const plan=PortfolioCore.purge(data,audit,ids);if(!confirm(`永久刪除 ${plan.roots} 筆已撤銷紀錄及相關歷程，共 ${plan.removed} 筆？\n持倉數字不變，其餘交易仍可修改或撤銷。這項刪除無法復原。`))return;audit=plan.audit;save();persistNow();renderAuditPage();showToast(`已永久刪除 ${plan.removed} 筆紀錄`,null);}catch(e){alert(e.message);}}

function renderSettings(){if(!document.querySelector('#page-settings > .setting-row.is-off'))restoreSettingsPanel();renderCloudSetup();if(typeof renderMarketSettings==='function')renderMarketSettings();}
let cloudFormOpen=false;
function cloudNote(t){const el=document.getElementById('syncConnectionStatus')||document.getElementById('settingsCloudStatus');if(el)el.textContent=t;}
// 2026-12-11 設定頁改版：已連線＝狀態卡＋灰色列（連線設定、設定教學）；未連線＝兩個入口卡（連線碼由 connect-code.js 放進來）＋一次一步的精靈＋「手動輸入網址與驗證碼」。
function cloudTone(){const s=document.getElementById('cloudState')?.dataset.state;return s==='synced'?'ok':s==='error'?'warn':'idle';}
function openCloudForm(){cloudFormOpen=true;const row=document.getElementById('cloudConnRow');if(row){row.open=true;row.scrollIntoView({block:'nearest'});document.getElementById('syncServiceUrl')?.focus();}}
function renderCloudSetup(){
 const connected=!!syncConnection,state=document.getElementById('cloudState').textContent;
 const form=`<form class="private-link-form" onsubmit="event.preventDefault();connectDriveSync()"><label for="syncServiceUrl">同步服務網址</label><input id="syncServiceUrl" type="url" value="${safeText(syncConnection?.url||'')}" placeholder="https://script.google.com/macros/s/…/exec" required><label for="syncServiceToken">同步驗證碼</label><input id="syncServiceToken" type="password" autocomplete="off" spellcheck="false" placeholder="${connected?'沒改網址可留空，沿用已存的驗證碼':'貼上 64 字元驗證碼'}"><p class="set-note">${icon('shield')}驗證碼只給自己的裝置，不會放進備份檔。</p><div class="setup-actions"><button id="connectDriveBtn" class="btn primary" type="submit">測試並儲存連線</button></div><p id="syncConnectionStatus" class="status-note" role="status"></p></form>`;
 const guide=wizHtml('sync',[
  {ic:'download',label:'備份',title:'先備份目前資料',body:`<div class="setup-actions"><button class="btn" type="button" onclick="exportJSON()">${icon('download')}下載備份</button></div>`},
  {ic:'code',label:'建專案',title:'建立 Google 專案',body:`<div class="set-chips">${setChip('alert','開新專案，別覆蓋舊的','warn')}${setChip('code','只要 Code.gs')}</div><div class="setup-actions"><a class="btn" href="https://script.google.com/home/start" target="_blank" rel="noopener noreferrer">${icon('external')}開啟 Apps Script</a><button class="btn" type="button" onclick="copySetupFile('server')">${icon('copy')}複製服務程式</button><button class="text-btn" type="button" onclick="downloadSetupFile('server')">下載 Code.gs</button></div><p id="setupCopyStatus" class="status-note" role="status"></p><details class="instructions"><summary>無法複製時，展開程式內容</summary><select id="setupCodeType" onchange="showSetupCode()" aria-label="部署檔案"><option value="server">Code.gs</option></select><textarea id="setupCodePreview" readonly aria-label="部署程式內容" onclick="this.select()"></textarea></details>`},
  {ic:'key',label:'驗證碼',title:'設定同步驗證碼',body:`<div class="setup-actions"><button class="btn" type="button" onclick="generateSyncToken()">${icon('key')}產生新驗證碼</button></div><input id="generatedSyncToken" readonly hidden aria-label="新產生的同步驗證碼" onclick="this.select()"><p class="wiz-p">專案設定 → 指令碼屬性 → 新增 <code>SYNC_TOKEN</code>，貼上驗證碼。</p>`},
  {ic:'upload',label:'部署',title:'部署成網頁應用程式',body:`<p class="wiz-p">部署 → 新增部署 → 網頁應用程式，完成授權後複製 /exec 網址。</p><div class="set-chips">${setChip('','執行身分：我')}${setChip('','存取：任何人')}</div>`},
  {ic:'link',label:'連線',title:'連接電腦與手機',body:`<p class="wiz-p">這台填網址與驗證碼，選「建立我的雲端資料」；手機用「連接我的其他裝置」掃 QR。</p><div class="setup-actions"><button class="btn primary" type="button" onclick="openCloudForm()">填入網址與驗證碼</button></div>`}]);
 const body=document.getElementById('cloudSetupBody');
 if(connected){
  const tone=cloudTone();
  body.innerHTML=`<div class="set-card">${setStatusHtml({id:'cloudStatusCard',tone,ic:tone==='ok'?'check':'sync',title:`<span id="settingsCloudStatus">${safeText(state)}</span>`,chips:setChip('clock',`<span id="lastCloudTime">${safeText(agoText(cloudMeta.syncedAt)||'尚未完成')}</span>`)+setChip('drive','Google Drive'),actions:'<button class="btn primary" type="button" onclick="syncCloud(true)">立即同步</button>'})}</div>
 <div class="set-rows" id="cloudRows">${setRowHtml({id:'cloudConnRow',ic:'link',label:'連線設定',value:'修改・中斷',open:cloudFormOpen,attrs:' ontoggle="cloudFormOpen=this.open"',body:form+`<div class="setup-actions"><button class="btn danger" type="button" onclick="disconnectDriveSync()">${icon('power')}中斷連線</button></div>`})}${setRowHtml({id:'syncRedeployRow',ic:'upload',label:'更新服務程式',value:'程式有更新時',cls:'setup-guide',body:redeployGuideHtml({copy:"copySetupFile('server','syncRedeployStatus')",download:"downloadSetupFile('server','syncRedeployStatus')",statusId:'syncRedeployStatus',project:'同步服務'})})}${setRowHtml({ic:'book',label:'從頭架設教學',value:'換新專案才需要',cls:'setup-guide',body:guide})}</div>`;
 }else{
  body.innerHTML=`<div class="set-entries" id="cloudEntry">${setEntryHtml({ic:'wrench',title:'自己架設',sub:'資料存在你的 Google Drive',body:`<div class="set-chips">${setChip('clock','約 10 分鐘')}${setChip('check','免費')}</div>`})}</div>
 <div class="set-card setup-guide">${setupAgainNote('其他裝置已連線的話，在那台按「連接我的其他裝置」產生連線碼貼上；或用下方「手動輸入網址與驗證碼」填原本的網址與驗證碼。')}${guide}</div>
 <div class="set-rows" id="cloudRows">${setRowHtml({id:'cloudConnRow',ic:'edit',label:'手動輸入網址與驗證碼',open:cloudFormOpen,attrs:' ontoggle="cloudFormOpen=this.open"',body:form})}</div>`;
 }
}
function generateSyncToken(){const bytes=crypto.getRandomValues(new Uint8Array(32));const token=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');const out=document.getElementById('generatedSyncToken');out.hidden=false;out.value=token;document.getElementById('syncServiceToken').value=token;}
async function connectDriveSync(){
 const status=document.getElementById('syncConnectionStatus'),url=validServiceUrl(document.getElementById('syncServiceUrl').value),token=document.getElementById('syncServiceToken').value.trim()||(url===syncConnection?.url?syncConnection.token:'');
 if(!url||!/^[a-f0-9]{64}$/.test(token)){status.textContent='請填入 /exec 服務網址與 64 字元驗證碼。';return;}
 if(cloudBusy){status.textContent='目前正在同步，請稍後再試。';return;}
 cloudBusy=true;document.getElementById('connectDriveBtn').disabled=true;status.textContent='正在測試連線…';
 try{
 const connection={url,token};await callDriveService(connection,'info');
 const changed=JSON.stringify(connection)!==JSON.stringify(syncConnection);
 if(changed){cloudMeta={revision:null,ack:null,syncedAt:null};saveDirty=true;persistNow();if(saveDirty)throw Error('本機無法保存設定，請先備份');}
 localStorage.setItem(SYNC_CONFIG_KEY,JSON.stringify(connection));syncConnection=connection;cloudConflict=null;cloudPaused=false;cloudStatus('連線成功 · 準備檢查雲端版本');cloudFormOpen=false;renderCloudSetup();
 }catch(e){const el=document.getElementById('syncConnectionStatus');if(el)el.textContent='連線未儲存：'+e.message;return;}
 finally{cloudBusy=false;const button=document.getElementById('connectDriveBtn');if(button)button.disabled=false;}
 await syncCloud(true);
}
function disconnectDriveSync(){
 if(cloudBusy){cloudNote('請等待同步完成後再中斷。');return;}
 if(!confirm('中斷這台裝置的自動同步？本機及 Google Drive 資料都會保留。'))return;
 try{localStorage.removeItem(SYNC_CONFIG_KEY);}catch{cloudNote('瀏覽器無法移除設定，請稍後再試。');return;}
 syncConnection=null;cloudConflict=null;clearTimeout(cloudTimer);cloudMeta={revision:null,ack:null,syncedAt:null};persistCloudMeta();cloudStatus('僅此裝置 · 已中斷連線');renderCloudSetup();
}

function setupFile(kind){const files=globalThis.CLOUD_INSTALL_FILES;if(!files)throw Error('部署檔案載入中，請稍候再按一次。');if(!files[kind])throw Error('找不到這個部署檔案，請重新載入頁面後再試。');return files[kind];}
/* The service source code (setup-assets.js, ~1 MB) is only needed for the setup steps, so it loads
   when the settings tab shows the sync or market panel instead of on every page view (2026-12-03). */
let setupAssetsPromise=null;
function ensureSetupAssets(){
 if(globalThis.CLOUD_INSTALL_FILES)return Promise.resolve();
 if(!setupAssetsPromise)setupAssetsPromise=new Promise((ok,fail)=>{
  const s=document.createElement('script'),v=document.querySelector('meta[name=app-version]')?.content;
  s.src='setup-assets.js'+(v?'?v='+encodeURIComponent(v):'');
  s.onload=()=>ok();
  s.onerror=()=>{setupAssetsPromise=null;s.remove();fail(Error('部署檔案載入失敗，請檢查網路後再試。'));};
  document.head.appendChild(s);
 });
 return setupAssetsPromise;
}
async function copySetupFile(kind,statusId='setupCopyStatus'){const status=document.getElementById(statusId);try{await navigator.clipboard.writeText(setupFile(kind));status.textContent='已複製 Code.gs，請到 Google 專案貼上。';}catch(e){status.textContent='無法自動複製，請改按「下載」，再打開檔案全選複製。';}}
function downloadSetupFile(kind,statusId='setupCopyStatus'){try{download(new Blob([setupFile(kind)],{type:'text/plain;charset=utf-8'}),'Code.gs');document.getElementById(statusId).textContent='已開始下載，請開啟檔案並貼入 Google 專案。';}catch(e){alert(e.message);}}
function validServiceUrl(raw){try{const u=new URL(raw.trim());if(u.protocol!=='https:'||u.hostname!=='script.google.com'||u.username||u.password||u.port||!/^\/macros\/s\/[\w-]+\/exec$/.test(u.pathname))return null;return u.origin+u.pathname;}catch{return null;}}
// Keep overlays reachable and return keyboard focus to the invoking control.
const overlayFocus=new WeakMap();
for(const ov of document.querySelectorAll('.ov')){
  const panel=ov.querySelector('.modal');if(!panel)continue;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');const title=panel.querySelector('h3');if(title){if(!title.id)title.id='title-'+ov.id;panel.setAttribute('aria-labelledby',title.id);}
  new MutationObserver(()=>{if(ov.classList.contains('show')){overlayFocus.set(ov,document.activeElement);const target=panel.querySelector('input:not([type=hidden]),select,button');target?.focus();}else{const prior=overlayFocus.get(ov);if(prior?.isConnected)prior.focus();}}).observe(ov,{attributes:true,attributeFilter:['class']});
}
document.addEventListener('keydown',e=>{const ov=document.querySelector('.ov.show');if(!ov)return;const focusables=[...ov.querySelectorAll('button,input,select,textarea,a[href]')].filter(x=>!x.disabled&&x.getClientRects().length);if(e.key==='Escape'){e.preventDefault();ov.classList.remove('show');if(ov.id==='ovImport')pendingImport=null;}if(e.key==='Tab'&&focusables.length){const first=focusables[0],last=focusables.at(-1);if(e.shiftKey&&(document.activeElement===first||!ov.contains(document.activeElement))){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
const statusBeforeUI=cloudStatus;
cloudStatus=function(message){statusBeforeUI(message);const badge=document.getElementById('cloudState');if(badge)badge.dataset.state=/^已同步/.test(message)?'synced':/未完成|失敗|版本|離線|逾時/.test(message)?'error':/同步中|待同步|等待/.test(message)?'pending':'local';const detail=document.getElementById('settingsCloudStatus');if(detail)detail.textContent=message;const time=document.getElementById('lastCloudTime');if(time)time.textContent=agoText(cloudMeta.syncedAt)||'尚未完成';const card=document.getElementById('cloudStatusCard');if(card){const t=cloudTone();card.className='set-status is-'+t;card.querySelector('.set-status-ic').innerHTML=icon(t==='ok'?'check':'sync');}};
const archiveBeforeUI=archiveNow;archiveNow=function(){archiveBeforeUI();if(tab==='analy')refreshComparison();};
// Keep all five pages initialized without changing their data.
/* 開頁的排程自動記錄：有連雲端時，等開頁同步讀完雲端再跑（cloud-sync.js 的 syncOnOpen 呼叫），
   先拿到其他裝置已記好的扣款，避免同一期在兩台各記一次、手機只是打開就和雲端衝突。 */
let startupSchedulesDone=false;
function runStartupSchedules(){
 if(startupSchedulesDone)return;startupSchedulesDone=true;
 const autoRecCount=applyDueRecurring(),autoDcaCount=applyDueDCA(),reviewCount=planReviewCount();
 if(autoRecCount||autoDcaCount){render();showToast(`已自動記錄 ${autoRecCount+autoDcaCount} 筆排程${reviewCount?`，另有 ${reviewCount} 期待確認`:''}`,null);}
 else if(reviewCount)showToast(`有 ${reviewCount} 期排程待確認，請到投資計畫查看`,null);
}
renderKPI();renderTable();
if(!cloudAvailable()||globalThis.demoMode||cloudPaused)runStartupSchedules();
renderSettings();setTab('hold');
if(!cloudAvailable())cloudStatus('僅此裝置 · 未啟用同步');

// Cache-busting is only used during navigation; keep the address bar/bookmarks clean.
if(!cloudAvailable()&&/^https?:$/.test(location.protocol)){
 const clean=new URL(location.href);
 if(clean.searchParams.has('_app')||clean.searchParams.has('_refresh')){
  clean.searchParams.delete('_app');clean.searchParams.delete('_refresh');
  history.replaceState(history.state,'',clean.pathname+clean.search+clean.hash);
 }
}
let appUpdateUserEditing=false;
document.addEventListener('input',()=>{appUpdateUserEditing=true;},true);
document.addEventListener('change',()=>{appUpdateUserEditing=true;},true);
function appUpdateAttemptKey(){return 'tracker-update:'+location.pathname;}
function canAutoUpdate(){
 if(appUpdateUserEditing||document.visibilityState!=='visible'||document.querySelector('.ov.show')||document.getElementById('extraDialog')?.open||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')||cloudBusy)return false;
 try{return sessionStorage.getItem(appUpdateAttemptKey())!==availableAppVersion;}catch{return false;}
}
// Probe without cache; never reload automatically twice for the same deployed version.
const runningAppVersion=document.querySelector('meta[name="app-version"]')?.content||'';
let availableAppVersion='',appUpdateChecking=false,lastAppUpdateCheck=0;
function updateAppMessage(message){document.getElementById('appUpdateStatus').textContent=message;}
async function checkAppUpdate(manual=false){
 if(appUpdateChecking)return;
 if(!/^https?:$/.test(location.protocol)){updateAppMessage('本機檔案請更新專案後重新開啟；GitHub 網頁版可線上檢查更新。');return;}
 appUpdateChecking=true;lastAppUpdateCheck=Date.now();const button=document.getElementById('checkUpdateBtn');button.disabled=true;if(manual)updateAppMessage('正在檢查…');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{const url=new URL('version.json',location.href);url.searchParams.set('_check',Date.now());const response=await fetch(url,{cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('版本資訊尚未發布');const manifest=await response.json();if(!/^[a-f0-9]{16}$/.test(manifest.version))throw Error('版本資訊格式錯誤');
 availableAppVersion=manifest.version;const changed=availableAppVersion!==runningAppVersion;document.getElementById('reloadUpdateBtn').hidden=!changed;updateAppMessage(changed?'發現新版。完成目前編輯後，可保存資料並重新載入。':'目前已是最新版本。');const vs=document.getElementById('appVersionState');if(vs)vs.innerHTML=changed?setChip('alert','有新版','warn'):setChip('check','最新版','ok');
 renderUpdateNotes(manifest,changed);
 let banner=document.getElementById('appUpdateBanner');if(changed&&!banner){banner=document.createElement('div');banner.id='appUpdateBanner';banner.className='histbanner show';banner.setAttribute('role','status');banner.innerHTML='<span>程式有新版可用；資料會保留。</span><button class="btn" onclick="focusSetting(\'updatePanel\')">查看更新</button>';document.querySelector('.app-nav').after(banner);}else if(!changed)banner?.remove();
 if(changed&&!manual&&canAutoUpdate())reloadAppUpdate(true);
 }catch(e){if(manual)updateAppMessage('無法檢查更新，請確認網路與網站部署後重試。現有資料不受影響。');}
 finally{clearTimeout(timer);appUpdateChecking=false;button.disabled=false;}
}
function reloadAppUpdate(automatic=false){
 if(!availableAppVersion||availableAppVersion===runningAppVersion)return;
 if(automatic&&!canAutoUpdate())return;
 if(document.querySelector('.ov.show')||document.getElementById('extraDialog')?.open){updateAppMessage('請先儲存或關閉目前的編輯視窗，再更新。');return;}
 if(typeof cloudBusy!=='undefined'&&cloudBusy){updateAppMessage('資料正在同步，請完成後再更新。');return;}
 saveDirty=true;persistNow();if(saveDirty){updateAppMessage('本機資料未能保存，已停止重新載入。請先下載備份。');return;}
 try{sessionStorage.setItem(appUpdateAttemptKey(),availableAppVersion);}catch{if(automatic)return;}
 const url=new URL(location.href);url.searchParams.set('_app',availableAppVersion);url.searchParams.set('_refresh',Date.now());location.replace(url.href);
}
document.getElementById('appVersionLabel').textContent=runningAppVersion?runningAppVersion.slice(0,8):'開發版本';
setTimeout(()=>checkAppUpdate(),2500);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastAppUpdateCheck>300000)checkAppUpdate();});

// Current inventory exposure at today's exchange rate, relative to the selected price snapshot.

// A single outline icon family; labels stay available to assistive technology and tooltips.
function actionIcon(name){const paths={chevronLeft:'<path d="m15 6-6 6 6 6"/>',chevronRight:'<path d="m9 6 6 6-6 6"/>',undo:'<path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/>',camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',sort:'<path d="M8 3v18m-4-4 4 4 4-4M16 21V3m-4 4 4-4 4 4"/>',check:'<path d="m5 12 4 4L19 6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.1"/>',folder:'<path d="M3 6h7l2 3h9v11H3Z"/>',plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',edit:'<path d="m4 16-1 5 5-1L20 8l-4-4Z M13 7l4 4"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',thermo:'<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0Z"/>',arrowUp:'<path d="M12 19V5m-6 6 6-6 6 6"/>',arrowDown:'<path d="M12 5v14m-6-6 6 6 6-6"/>',pause:'<path d="M9 5v14M15 5v14"/>',shield:'<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6Z"/>',wallet:'<path d="M4 6a2 2 0 0 1 2-2h11v3"/><path d="M4 6v12a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2"/><path d="M16 13h.1"/>',sliders:'<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',repeat:'<path d="m17 2 3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/>',bank:'<path d="M3 21h18M5 21V10M19 21V10M9.5 21V10M14.5 21V10M3 10l9-6 9 6Z"/>',calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',trendUp:'<path d="m3 17 6-6 4 4 8-8M15 7h6v6"/>',swap:'<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',alert:'<path d="M12 9v4M12 17v.1M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',wave:'<path d="M3 9c3-3 6 3 9 0s6-3 9 0M3 15c3-3 6 3 9 0s6-3 9 0"/>',history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>',signal:'<path d="M6 20v-4M12 20v-9M18 20V6"/>'};return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]||paths.more}</svg>`;}
function iconAction(icon,label,handler){return `<button type="button" class="icon-action" title="${label}" aria-label="${label}" onclick="${handler}">${actionIcon(icon)}</button>`;}
function closeExtra(){document.getElementById('extraDialog')?.close();}
function positionMore(i){if(!isLive()||!data[i])return;closeExtra();openPositionEditor(i);}
function positionEditorAudit(){if(!isLive()||editIdx<0||!data[editIdx])return;const i=editIdx;closeModal();openAuditForRow(i);}
// Touch users can hold an icon to read its label without triggering its action.
let iconHoldTimer,heldIcon=null;
document.addEventListener('pointerdown',e=>{const b=e.target.closest('.icon-action');if(!b||e.pointerType!=='touch')return;iconHoldTimer=setTimeout(()=>{heldIcon=b;let tip=document.getElementById('iconHint');if(!tip){tip=document.createElement('div');tip.id='iconHint';tip.setAttribute('role','status');document.body.append(tip);}tip.textContent=b.getAttribute('aria-label');const r=b.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(innerWidth-140,r.left))+'px';tip.style.top=Math.max(8,r.top-38)+'px';tip.hidden=false;},500);});
for(const event of ['pointerup','pointercancel','pointermove'])document.addEventListener(event,()=>clearTimeout(iconHoldTimer));
document.addEventListener('click',e=>{if(heldIcon){const b=e.target.closest('.icon-action');if(b===heldIcon){e.preventDefault();e.stopImmediatePropagation();}heldIcon=null;}const tip=document.getElementById('iconHint');if(tip)tip.hidden=true;},true);
const baseExtra=openExtra;
openExtra=function(title,html){baseExtra(title,html);const b=document.querySelector('#extraDialog > button');b.innerHTML=actionIcon('close');b.className='icon-action';b.title='關閉';b.setAttribute('aria-label','關閉');};

function setCompareDirection(value){document.getElementById('compareDirection').value=value;showCompare();}
function toggleComparisonHelp(button){const help=document.getElementById('comparisonHelp');help.hidden=!help.hidden;button.setAttribute('aria-expanded',String(!help.hidden));}
function setQuoteButton(label,busy=false,done=false){const b=document.getElementById('syncBtn');b.innerHTML=actionIcon(done?'check':'refresh');b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-busy',String(busy));}
document.querySelectorAll('[data-icon]').forEach(b=>b.innerHTML=actionIcon(b.dataset.icon));

let auditEditId=null;
function editAuditTrade(index){
  const entry=audit[index],t=PortfolioCore.tradeInput(entry);if(!t||entry.undone)return;
  auditEditId=entry.id;const c=entry.changes[0],code=c.after?.code||c.before.code;
  openExtra((t.direction==='sell'?'− ':'＋ ')+code+' · 修改交易',`<div class="audit-trade-form"><div class="frow"><label>交易日期<input id="txDate" type="date" value="${safeText(t.tradeDate||auditDay(entry))}" oninput="previewAuditTrade()"></label><label>股數<input id="txShares" type="number" step="any" min="0" value="${safeText(t.shares)}" oninput="previewAuditTrade()"></label></div><div class="frow"><label>${t.fixed?'總支出（含手續費）· TWD':'成交價'}<input id="txPrice" type="number" step="any" min="0" value="${safeText(t.fixed?t.total:t.price)}" oninput="previewAuditTrade()"></label><label>手續費 · ${t.fx>1.5?'USD':'TWD'}<input id="txFee" type="number" step="any" min="0" value="${safeText(t.fee)}" oninput="previewAuditTrade()"></label></div><label>交易匯率<input id="txFx" type="number" step="any" min="0" value="${safeText(t.fx)}" oninput="previewAuditTrade()"></label><div id="auditTradePreview" class="preview" aria-live="polite"></div><p id="auditTradeError" role="alert"></p><div class="audit-trade-actions">${iconAction('close','取消修改','closeExtra()')}${iconAction('check','確認修改交易','saveAuditTrade()')}</div></div>`);
  document.getElementById('txDate').focus();previewAuditTrade();
}
function auditTradeDraft(){
  const index=audit.findIndex(a=>a.id===auditEditId),entry=audit[index],t=PortfolioCore.tradeInput(entry);
  if(!t||entry.undone)throw Error('這筆紀錄已變更，請重新開啟');
  const tradeDate=document.getElementById('txDate').value;if(!PortfolioCore.validDate(tradeDate))throw Error('請填寫有效交易日期');
  return {index,input:{...entry.input,...t,kind:'trade',tradeDate,shares:numberInput('txShares'),fee:numberInput('txFee',true)??0,fx:numberInput('txFx'),...(t.fixed?{total:numberInput('txPrice')}:{price:numberInput('txPrice')})}};
}
function previewAuditTrade(){
  const box=document.getElementById('auditTradePreview'),error=document.getElementById('auditTradeError');
  try{const {index,input}=auditTradeDraft(),plan=PortfolioCore.revise(data,audit,index,input),old=data.find(r=>r._id===plan.subjectId),next=plan.rows.find(r=>r._id===plan.subjectId);
    box.innerHTML=`股數：${numberText(old?.shares)} → ${numberText(next?.shares)}<br>本金：${numberText(old?.prin)} → ${numberText(next?.prin)} TWD<br>平均成本：${numberText(old?.avg)} → ${numberText(next?.avg)}<br><small>按交易日期重算後續交易；最新報價保留。</small>`;error.textContent='';
  }catch(e){box.textContent='';error.textContent=e.message;}
}
function saveAuditTrade(){try{const {index,input}=auditTradeDraft();applyAuditRevision(index,input);}catch(e){document.getElementById('auditTradeError').textContent=e.message;}}
/* ---------- Presentation mode (privacy mask; local only, never synced) ---------- */
// Editing, deleting, exporting and AI reports would reveal or change real numbers, so they pause while masked.
const PRIVACY_GUARDED=['archiveNow','deleteSnapshot','openSnap','deleteSelected','removeSnapshots','undoSnapshots','markDCA','toggleMarkRow','editYield','setYield','editDivCell','setDiv','toggleYieldMark','openYieldEdit','toggleReorder','openAdd','openEdit','toggleMark','openDCA','saveRow','delRow','openDCAEdit','openSync','download','exportJSON','importJSON','exportXLSX','openRecurring','saveRecurring','deleteRecurring','makeAiReport','copyAiReport','downloadAiReport',
 'purgeDeletedAudit','flattenAuditRecords','planLink','planRecordNow','planManual','planSkip','planUnskip','planCheck','planCheckAll','planTogglePause','planEdit','openPlanMenu','openPlanAdd','planAddNote','openPlanDialog','planDialogSave','planDialogDelete','purgeAuditEntry','purgeCancelledAudit','purgeAllAudit','purgeAuditRecords','editAuditTrade','saveAuditTrade',
 'undoLastTrade','deleteAuditEntry','confirmDeleteAudit','undoAuditEntry','openTrade','openPositionEditor',
 'removeIncomeMonth','deleteIncomeTracking','saveIncomeActual','addIncomeMonth','manageIncomeMonth','openIncomeImport','toggleIncomeTracking',
 'deleteStrategyCard','addRuleEditor','editStrategyGroup','saveStrategyGroup','editStrategyCard','saveStrategyCard'];
function privacyBlocked(){
 if(!privacyMask)return false;
 const msg='展示模式中無法編輯、刪除或匯出。按頁首的「展示模式」關閉後再操作。';
 if(typeof showToast==='function')showToast(msg);else alert(msg);
 return true;
}
function renderPrivacyUi(){
 document.body.classList.toggle('privacy',privacyMask);
 const b=document.getElementById('privacyBtn');
 if(b){b.setAttribute('aria-pressed',String(privacyMask));b.title=privacyMask?'關閉展示模式，顯示實際數字':'展示模式：遮蓋金額與股數';const l=b.querySelector('.privacy-label');if(l)l.textContent=privacyMask?'展示中':'展示模式';}
}
function togglePrivacy(on){
 privacyMask=on==null?!privacyMask:!!on;
 try{localStorage.setItem(PRIVACY_KEY,privacyMask?'1':'0');}catch{}
 document.querySelectorAll('.ov.show').forEach(o=>o.classList.remove('show'));
 renderPrivacyUi();
 const page=document.querySelector('.app-nav [aria-current=page]')?.dataset.page||'hold';
 if(typeof render==='function')render();
 setTab(page);
}
window.addEventListener('DOMContentLoaded',()=>{
 for(const name of PRIVACY_GUARDED){const f=window[name];if(typeof f!=='function'||f.privacyGuarded)continue;const g=function(...a){if(privacyBlocked())return;return f.apply(this,a);};g.privacyGuarded=true;window[name]=g;}
 // The AI preview is regenerated by render(); while masked it shows a note instead of numbers.
 const preview=window.refreshAiPreview;
 if(typeof preview==='function')window.refreshAiPreview=function(){if(privacyMask){const el=document.getElementById('aiOutput');if(el)el.value='展示模式中不產生 AI 報告。';return;}return preview.apply(this,arguments);};
 renderPrivacyUi();
});

/* ---------- 開始使用卡與示範資料（2026-12-03，給家人使用第 1 批） ----------
   Shown on the holdings page while there is no data. Demo rows live in memory only:
   persistNow() and syncCloud() skip while demoMode is on, and clearing reloads the page. */
globalThis.demoMode=false;
const DEMO_ROWS=[
 {code:'AAA',name:'示範股票',cls:'台股',shares:2000,price:128.5,fx:1,avg:96.2,prin:192400,note:''},
 {code:'BBB',name:'示範 ETF',cls:'台股',shares:5000,price:34.8,fx:1,avg:31.5,prin:157500,note:''},
 {code:'USX',name:'示範美股',cls:'美股',shares:40,price:212.3,fx:32,avg:175,prin:224000,note:''},
 {code:'BDX',name:'示範債券 ETF',cls:'債券',shares:3000,price:33.1,fx:1,avg:35.6,prin:106800,note:''},
 {code:'CASH',name:'示範活存',cls:'現金',shares:1,price:380000,fx:1,note:''},
 {code:'LOANX',name:'示範貸款',cls:'貸款',shares:-150000,price:1,fx:1,note:''}];
// The existing empty state (新增第一筆／還原備份) gains the demo button and one line about the optional services.
function renderStartCard(){
 if(!isLive()||globalThis.demoMode||data.length)return;
 const note=document.querySelector('#hbody .empty-note');if(!note||note.querySelector('.start-hint'))return;
 const linked=(typeof syncConnection!=='undefined'&&syncConnection)||(typeof marketConnection!=='undefined'&&marketConnection);
 if(!linked)note.querySelector('.empty-actions')?.insertAdjacentHTML('beforeend','<button class="btn" type="button" onclick="startDemo()">先看示範資料</button>');
 note.insertAdjacentHTML('beforeend','<span class="start-hint">資料只存在這個瀏覽器。跨裝置同步、自動更新報價、市場資料都是選用，之後可以到「設定」連接自己的 Google 服務。</span>');
}
function renderDemoUi(){const b=document.getElementById('demoBanner');if(b)b.hidden=!globalThis.demoMode;document.body.classList.toggle('demo',globalThis.demoMode);}
/* Every tab gets something to look at in the demo (2026-12-03, 第 A 批): one month-old snapshot,
   a monthly schedule, two records and a made-up market cache. All of it stays in memory. */
function demoExtras(rows){
 const day=n=>new Date(Date.now()-n*864e5),iso=n=>day(n).toISOString();
 const key=n=>{const d=day(n);return String(d.getFullYear()).slice(2)+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');};
 const by=c=>rows.find(r=>r.code===c),aaa=by('AAA'),cash=by('CASH');
 const snap=rows.map(r=>({...r,price:r.cls==='現金'||r.cls==='貸款'?r.price:Math.round(r.price*(r.code==='BDX'?1.03:0.92)*100)/100}));
 const beforeBuy={...aaa,shares:1500,prin:144300},beforeCash={...cash,price:428100};
 const audit=[
  {id:'demo-buy',createdAt:iso(12),at:day(12).toLocaleString('zh-TW'),label:'加碼',changes:[{id:aaa._id,index:0,before:beforeBuy,after:{...aaa}}],input:{kind:'trade',direction:'buy',shares:500,price:96.2,fee:0,fx:1,total:48100,tradeDate:iso(12).slice(0,10)}},
  {id:'demo-cash',createdAt:iso(12),at:day(12).toLocaleString('zh-TW'),label:'餘額更新',changes:[{id:cash._id,index:rows.indexOf(cash),before:beforeCash,after:{...cash}}]}];
 const wave=(n,base,amp,period,trend=0)=>Array.from({length:300},(_,i)=>[day(299-i).toISOString().slice(0,10),Math.round((base+trend*i+amp*Math.sin(i/period))*100)/100]);
 const hist=(base,amp,period,trend)=>({source:'demo',rows:wave(0,base,amp,period,trend).map(([d,v])=>[d,v,1000])});
 const market={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],
  history:{AAA:hist(90,12,25,0.13),BBB:hist(33,2,30,0.004),USX:hist(170,20,40,0.15),BDX:hist(36,1.5,35,-0.01),
   // 2026-12-10 第 3 批: index and VIX so 台股溫度 and the 持股建議 card show a full example.
   '^TWII':hist(22000,900,11,3),'^VIX':hist(17,3,13,0)},
  market:{volume:wave(0,4e11,1e11,9),foreignNet:wave(0,0,2e10,7),margin:wave(0,3e8,2e7,40,1e5),foreignFutOI:wave(0,-2e4,1.5e4,20)}};
 return {archives:{[key(30)]:snap},audit,dca:[{code:'BBB',amt:5000,day:6,auto:true}],market};
}
function startDemo(){
 if(data.length||!isLive())return;
 globalThis.demoMode=true;data=JSON.parse(JSON.stringify(DEMO_ROWS));ensureRowIds();
 const x=demoExtras(data);archives=x.archives;audit=x.audit;dca=x.dca;
 if(typeof marketConnection!=='undefined'&&!marketConnection&&typeof MarketCore!=='undefined'){try{marketCache=MarketCore.validateCache(x.market);}catch{}
  // Demo-only settings (memory only; saving is off in the demo): codes for the fake history and a finished setup.
  try{const m=JSON.parse(JSON.stringify(marketSettings));m.indexCode=m.indexCode||'^TWII';m.us.vixCode=m.us.vixCode||'^VIX';if(!MarketCore.rebalanceReady(m)){m.rebalance.cashFloor=150000;m.rebalance.style='long';m.rebalance.income='salary';m.rebalance.setupAt='2026-01-01';}MarketCore.validate(m);marketSettings=m;}catch{}}
 renderDemoUi();render();
 if(typeof renderMarketPage==='function')renderMarketPage();
 if(typeof refreshHoldingDots==='function')refreshHoldingDots();
}
// Nothing from the demo was stored, so reloading returns to the empty page.
function clearDemo(){if(!globalThis.demoMode)return;location.reload();}
const renderTableBeforeStart=renderTable;
renderTable=function(){renderTableBeforeStart();renderStartCard();};
// Importing a backup replaces the demo with real data, which must then be saved.
const applyImportBeforeDemo=applyImport;
applyImport=function(){if(globalThis.demoMode&&pendingImport){globalThis.demoMode=false;renderDemoUi();}return applyImportBeforeDemo.apply(this,arguments);};
const connectDriveSyncBeforeDemo=connectDriveSync;
connectDriveSync=function(){if(globalThis.demoMode){const st=document.getElementById('syncConnectionStatus');if(st)st.textContent='示範資料中不能連線同步：請先按上方的「清除示範資料」。';return;}return connectDriveSyncBeforeDemo.apply(this,arguments);};
renderStartCard();


/* Release notes from version.json (built from CHANGELOG.md, 2026-12-03). The settings panel lists them;
   after an update a one-time toast says what changed. The first visit on a device only records the version. */
const SEEN_VERSION_KEY='portfolio_seen_version';
function releaseNotes(manifest){return Array.isArray(manifest?.notes)?manifest.notes.filter(n=>typeof n==='string'&&n.trim()).slice(0,5).map(n=>n.slice(0,120)):[];}
function renderUpdateNotes(manifest,changed){
 const notes=releaseNotes(manifest),panel=document.getElementById('updatePanel');
 let box=document.getElementById('appUpdateNotes');
 if(!notes.length){box?.remove();}
 else if(panel){
  // 2026-12-11 設定頁改版：版本內容收成一列，點開才看。
  if(!box){box=document.createElement('details');box.id='appUpdateNotes';box.className='set-row update-notes';document.querySelector('#updatePanel .upd-extra')?.after(box);}
  box.innerHTML=`<summary>${icon('book')}<span class="set-row-name">${changed?'新版更新了什麼':'這一版更新了什麼'}</span><span class="set-row-val">${notes.length} 項</span>${icon('chevron','set-row-ch')}</summary><div class="set-row-body"><ul>${notes.map(n=>`<li>${safeText(n)}</li>`).join('')}</ul></div>`;
 }
 if(changed)return;
 let seen='';try{seen=localStorage.getItem(SEEN_VERSION_KEY)||'';}catch{}
 if(seen!==manifest.version){
  try{localStorage.setItem(SEEN_VERSION_KEY,manifest.version);}catch{}
  if(seen&&notes.length&&typeof showToast==='function')showToast('已更新到新版：'+notes[0]+(notes.length>1?'（其他內容見 設定 → 備份與更新）':''),null);
 }
}
const showSettingsPanelBeforeAssets=showSettingsPanel;
showSettingsPanel=function(id){const r=showSettingsPanelBeforeAssets.apply(this,arguments);if((id==='cloudPanel'||id==='marketPanel')&&typeof tab!=='undefined'&&tab==='settings')ensureSetupAssets().catch(()=>{});return r;};
/* 資產分析頁上方的提醒句：每台裝置自己的提醒（portfolio_analysis_note），預設空白（2026-12-08，不再內建句子）。
   空白時只留「＋ 加上提醒」小按鈕；有內容時按「修改」可改掉或清空。 */
const ANALYSIS_NOTE_KEY='portfolio_analysis_note';
function readAnalysisNote(){try{return localStorage.getItem(ANALYSIS_NOTE_KEY);}catch{return null;}}
function renderAnalysisNote(){
  const box=document.getElementById('analysisNote');if(!box)return;
  const v=readAnalysisNote()||'';
  document.getElementById('analysisNoteText').textContent=v;
  box.hidden=false;box.classList.toggle('is-empty',!v);
  const btn=box.querySelector('button');if(btn)btn.textContent=v?'修改':'＋ 加上提醒';
}
function editAnalysisNote(){
  const v=prompt('資產分析頁上方的提醒（只存在這台裝置；清空就不顯示）：',readAnalysisNote()||'');
  if(v===null)return;try{localStorage.setItem(ANALYSIS_NOTE_KEY,v.trim());}catch{}
  renderAnalysisNote();
}
renderAnalysisNote();
/* ---------- 每月自動快照（2026-12-11 第 5 批）----------
   每個月第一次打開時（等開頁同步跑完），這個月還沒有任何快照就自動存一份；預設開，快照管理可關（只影響這台裝置）。
   示範、歷史檢視、資料鎖住、同步衝突或沒有持倉時不存。 */
const AUTO_SNAP_KEY='portfolio_auto_snapshot';
function autoSnapshotOn(){try{return localStorage.getItem(AUTO_SNAP_KEY)!=='off';}catch(e){return true;}}
function setAutoSnapshot(on){try{localStorage.setItem(AUTO_SNAP_KEY,on?'on':'off');}catch(e){}showToast(on?'已開啟每月自動快照':'已關閉每月自動快照（這台裝置）',null);}
function monthHasSnapshot(label){return Object.keys(archives||{}).some(k=>/^\d{6}$/.test(k)&&k.slice(0,4)===label.slice(0,4));}
let autoSnapTries=0;
function autoMonthlySnapshot(){
 if(!autoSnapshotOn()||globalThis.demoMode||globalThis.storeLocked||!isLive()||!data.length)return false;
 if(typeof cloudConflict!=='undefined'&&cloudConflict)return false;
 if(typeof cloudBusy!=='undefined'&&cloudBusy){if(++autoSnapTries<10)setTimeout(autoMonthlySnapshot,3000);return false;}
 const lbl=todayLabel();if(monthHasSnapshot(lbl))return false;
 archives[lbl]=clone(data);save();renderViewSel();
 const after=()=>{if(tab==='analy')refreshComparison();if(document.getElementById('ovSnap')?.classList.contains('show'))renderSnap();};after();
 showToast(`已自動存本月快照（${fmtLabel(lbl)}），可在比較分析使用`,()=>{delete archives[lbl];save();renderViewSel();after();showToast('已取消這份快照',null);});
 return true;
}
window.addEventListener('load',()=>setTimeout(autoMonthlySnapshot,4000));   // after the open-page sync and the missing-quote retry
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(autoMonthlySnapshot,4000);});
{const openSnapBeforeAuto=openSnap;openSnap=function(){const r=openSnapBeforeAuto.apply(this,arguments);const el=document.getElementById('snap_auto');if(el)el.checked=autoSnapshotOn();return r;};}
