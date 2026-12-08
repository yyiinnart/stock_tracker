/* Comparison and auditable position mutations. */
const safeText=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validatePortfolio=PortfolioCore.validate;
const rowId=()=>globalThis.crypto?.randomUUID?.()||`p${Date.now()}${Math.random().toString(36).slice(2)}`;
// Market prices and FX stay visible in presentation mode; every other number goes through numberText (masked).
function fieldText(k,v){return ['price','fx'].includes(k)?priceText(v):numberText(v);}
function ensureRowIds(){data.forEach(r=>{if(!r._id)r._id=rowId();});audit.forEach(a=>{if(!a.id)a.id=rowId();});}
ensureRowIds();
function latestBaseline(){return archLabels().filter(k=>/^\d{6}$/.test(k)&&k<=todayLabel()).sort().pop();}
function priceChange(r,key){const matches=(archives[key]||[]).filter(x=>x.code===r.code&&x.cls===r.cls);const old=matches.length===1?Number(matches[0].price):NaN,now=Number(r.price);return old>0&&now>0&&Number.isFinite(old)&&Number.isFinite(now)?{old,now,delta:now-old,rate:(now-old)/old}:null;}
function changeLabel(c){return !c?'—':c.delta===0?'— 持平':`${c.delta>0?'▲ +':'▼ '}${(c.rate*100).toFixed(2)}%`;}
function openExtra(title,html){let d=document.getElementById('extraDialog');if(!d){d=document.createElement('dialog');d.id='extraDialog';d.style.cssText='width:min(720px,94vw);max-height:85vh;overflow:auto;border:1px solid var(--line);border-radius:14px;padding:24px;background:var(--bg,#fff);color:var(--ink,#222)';document.body.append(d);}d.innerHTML=`<button class="mini-btn" style="float:right" onclick="document.getElementById('extraDialog').close()">關閉</button><h3 id="extraDialogTitle">${safeText(title)}</h3>${html}`;d.setAttribute('aria-labelledby','extraDialogTitle');if(!d.open)d.showModal();}
function showCompare(){const key=document.getElementById('compareDate').value,direction=document.getElementById('compareDirection').value;const rows=data.filter(r=>!['現金','貸款'].includes(r.cls)).map(r=>({r,c:priceChange(r,key)})).filter(x=>direction==='all'||x.c&&(direction==='up'?x.c.delta>0:x.c.delta<0)).sort((a,b)=>(b.c?.rate??-Infinity)-(a.c?.rate??-Infinity));document.getElementById('compareResults').innerHTML=rows.map(({r,c})=>`<tr><td>${safeText(r.code)} ${safeText(r.name)}</td><td>${c?c.old:'—'}</td><td>${safeText(r.price)}</td><td>${c?c.delta.toFixed(2):'—'}</td><td style="color:${c?.delta>0?'#d33':c?.delta<0?'#198754':'inherit'}">${changeLabel(c)}</td></tr>`).join('')||'<tr><td colspan="5">無符合資料</td></tr>';}
function openCompare(){const keys=archLabels().filter(k=>/^\d{6}$/.test(k)).reverse();openExtra('歷史價格比較',`<p>比較日期 <select id="compareDate" onchange="showCompare()">${keys.map(k=>`<option value="${k}">${fmtLabel(k)}</option>`).join('')}</select> <select id="compareDirection" onchange="showCompare()"><option value="all">全部（漲跌幅排序）</option><option value="up">上漲</option><option value="down">下跌</option></select></p><p>原幣價格比較，不含配息或分割調整。最近成功取得報價：${safeText(quoteUpdatedAt?new Date(quoteUpdatedAt).toLocaleString('zh-TW'):'尚無時間紀錄')}（部分標的可能未更新）</p><div style="overflow:auto"><table style="width:100%"><thead><tr><th>股票</th><th>歷史價格</th><th>目前價格</th><th>價差</th><th>漲跌幅</th></tr></thead><tbody id="compareResults"></tbody></table></div>`);showCompare();}
const fieldNames={code:'代碼',name:'名稱',cls:'類別',shares:'股數／餘額',prin:'本金 TWD',avg:'均價',price:'現價',fx:'匯率',note:'備註',lastUp:'更新月份'};
function auditDetails(a){const revision=a.revisionOf?`<b>交易內容修正</b><br>${auditInputChanges(a)}<br>`:'';if(!a.changes)return safeText(a.detail||'舊版紀錄');return revision+a.changes.map(c=>{const b=c.before||{},n=c.after||{};return `<b>${safeText(n.code||b.code)} ${safeText(n.name||b.name)}</b><br>`+Object.keys(fieldNames).filter(k=>JSON.stringify(b[k])!==JSON.stringify(n[k])).map(k=>`${fieldNames[k]}：${safeText(typeof b[k]==='number'?fieldText(k,b[k]):b[k]??'—')} → ${safeText(typeof n[k]==='number'?fieldText(k,n[k]):n[k]??'—')}`).join('<br>');}).join('<hr>')+ (a.input?`<br>${a.input.tradeDate?'交易日期：'+safeText(a.input.tradeDate)+'；':''}輸入方式：${safeText(a.input.source)}；股數 ${safeText(numberText(a.input.shares))}；成交價 ${safeText(priceText(a.input.price))}；金額 ${safeText(numberText(a.input.cost))} TWD${a.input.fee!=null?`；手續費 ${safeText(numberText(a.input.fee))} ${safeText(a.input.currency)}（${safeText(numberText(a.input.feeTWD))} TWD）；匯率 ${safeText(priceText(a.input.fx))}；成交金額 ${safeText(numberText(a.input.gross))} TWD`:''}${a.input.total!=null?`；總支出 ${safeText(numberText(a.input.total))} TWD`:''}${a.input.proceeds!=null?`；實收金額 ${safeText(numberText(a.input.proceeds))} TWD`:''}`:'');}
function openAudit(id){const entries=audit.filter(a=>!id||a.changes?.some(c=>c.id===id));openExtra('操作紀錄',`<button class="mini-btn" onclick="undoLastTrade()">撤銷最近一次操作</button>${entries.slice().reverse().map(a=>`<section style="padding:14px 0;border-bottom:1px solid #aaa"><b>${safeText(a.at)} · ${safeText(a.label)}</b>${a.undone?'（已撤銷）':''}<p>${auditDetails(a)}</p></section>`).join('')||'<p>尚無操作紀錄</p>'}`);}
const originalSaveRow=saveRow,originalDelRow=delRow;
function recordAction(fn,label,input){ensureRowIds();const before=clone(data),snapshot=auditSnapshot();fn();ensureRowIds();const changes=PortfolioCore.changes(before,data);if(!changes.length)return;audit=PortfolioCore.mergeAudit(audit,{id:rowId(),createdAt:new Date().toISOString(),at:new Date().toLocaleString('zh-TW'),label,changes,input},a=>auditLocalDay(a.createdAt));save();persistNow();renderTable();showToast('已儲存，可在操作紀錄核對',()=>restoreAuditSnapshot(snapshot));}
function numberInput(id,optional=false){const el=document.getElementById(id),value=el.value.trim();if(optional&&!value)return null;const n=Number(value);if(!value||!Number.isFinite(n)){const label=(document.querySelector(`label[for="${id}"]`)||el.closest('.fg')?.querySelector('label'))?.textContent.trim();throw Error(label?`請在「${label}」填寫有效的數字`:'請填寫有效的數字');}return n;}
saveRow=function(){
  if(!isLive())return;
  let input=null;
  try{
    if(mode==='add'&&editIdx>=0){const r=data[editIdx];
      if(['現金','貸款'].includes(r.cls)){if(numberInput('a_cash')<0)throw Error('請填非負數餘額');input={source:'直接更新餘額',cost:numberInput('a_cash')};}
      else{
        const trade=readTrade(r);
        const tradeDate=document.getElementById('a_date').value;if(!PortfolioCore.validDate(tradeDate))throw Error('請填寫有效交易日期');
        input={source:tradeSource(),shares:numberInput('a_shares'),...trade,kind:'trade',direction:document.getElementById('tradeDirection').value,fixed:document.getElementById('fgCost').style.display!=='none',tradeDate};
        delete input.result;
        commitTrade(r,trade,input);return;
      }
    }else{
      const code=document.getElementById('f_code').value.trim(),cls=document.getElementById('f_cls').value;
      var pricedFromAvg=preparePositionForm(cls);
      if(!code)throw Error('請填代碼');if(data.some((r,i)=>i!==editIdx&&r.code===code&&r.cls===cls))throw Error('已有同代碼及類別的部位，請編輯原部位');
      const shares=numberInput('f_shares'),fx=numberInput('f_fx'),price=numberInput('f_price',true),avg=numberInput('f_avg',true),principal=numberInput('f_prin',true);
      if(fx<=0||price<0||avg<0||(cls!=='貸款'&&(shares<0||principal<0)))throw Error('請確認股數、本金、價格及匯率範圍');
      if(editIdx>=0&&!confirm(`確認直接修改 ${data[editIdx].code}？\n股數：${data[editIdx].shares} → ${shares}\n本金：${data[editIdx].prin??'—'} → ${principal===null?'—':principal*(document.getElementById('f_prinCur').value==='USD'?fx:1)} TWD\n其他欄位也會記錄修改前後內容。`))return;
    }
    const newCode=editIdx<0?document.getElementById('f_code').value.trim():null;
    recordAction(originalSaveRow,mode==='add'?'加碼／餘額更新':editIdx<0?'新增部位':'編輯部位',input);
    if(pricedFromAvg&&newCode&&typeof quoteReady==='function'&&quoteReady()&&typeof autoPullNew==='function')autoPullNew(newCode);
  }catch(e){alert(e.message);}
};
delRow=function(){if(isLive())recordAction(originalDelRow,'刪除部位',null);};
/* 新增／直接編輯部位（2026-12-03 家人使用走查）：
   - 現金、貸款只填一個「餘額」，存法和「餘額更新」相同（股數＝餘額、價格 1、匯率 1）；貸款填正數、存成負數。
   - 股票的平均成本和本金填一個就好，另一個自動算；新增時兩個都沒填就提醒（否則本金會變 0，損益和之後的加碼都會算錯）。 */
const BALANCE_CLS=['現金','貸款'];
function syncBalanceMode(){
  const ov=document.getElementById('ov'),cls=document.getElementById('f_cls');if(!ov||!cls)return;
  ov.classList.toggle('balance-mode',BALANCE_CLS.includes(cls.value));
  document.getElementById('balanceLabel').textContent=cls.value==='貸款'?'貸款餘額 (TWD，填正數)':'餘額 (TWD)';
}
const fillEditBeforeBalance=fillEdit;
fillEdit=function(r){
  const out=fillEditBeforeBalance.apply(this,arguments);
  const b=document.getElementById('f_balance');
  if(b)b.value=BALANCE_CLS.includes(r.cls)&&r.code?String(Math.abs(+((Number(r.shares)||0)*(Number(r.price)||0)*(Number(r.fx)||1)).toFixed(2))):'';
  syncBalanceMode();return out;
};
document.getElementById('f_cls')?.addEventListener('change',()=>{
  syncBalanceMode();
  // 匯率：美股的 1 一定不對，清空讓人填；換回台股時補回 1。
  const cls=document.getElementById('f_cls').value,fx=document.getElementById('f_fx');
  if(cls==='美股'&&fx.value.trim()==='1')fx.value='';
  else if(['台股','現金','貸款'].includes(cls)&&fx.value.trim()==='')fx.value='1';
  fx.placeholder=cls==='美股'?'美元匯率，例 32':'';
});
function preparePositionForm(cls){
  const val=id=>document.getElementById(id).value.trim(),set=(id,v)=>{document.getElementById(id).value=String(v);};
  if(BALANCE_CLS.includes(cls)){
    const b=numberInput('f_balance');if(b<0)throw Error(cls==='貸款'?'貸款餘額請填正數':'請填非負數餘額');
    const v=cls==='貸款'&&b?-b:b;
    set('f_shares',v);set('f_price',1);set('f_fx',1);set('f_avg',1);set('f_prin',v);set('f_prinCur','TWD');return false;
  }
  const shares=Number(val('f_shares')),fx=Number(val('f_fx'))||1,isNew=editIdx<0;
  if(!(shares>0))return false;
  const blank=v=>v===''||(isNew&&Number(v)===0),avgBlank=blank(val('f_avg')),prinBlank=blank(val('f_prin'));
  if(avgBlank&&prinBlank){if(isNew)throw Error('請填「平均成本」或「總投入本金」其中一項，用來計算損益。\n不確定的話，可以先填目前的價格。');return false;}
  if(prinBlank){set('f_prin',+(shares*Number(val('f_avg'))*fx).toFixed(2));set('f_prinCur','TWD');}
  else if(avgBlank){const prin=Number(val('f_prin'))*(val('f_prinCur')==='USD'?fx:1);set('f_avg',+(prin/(shares*fx)).toFixed(4));}
  // 新增時沒填現價：先用平均成本，損益從 0 開始；有報價來源時存檔後再自動抓一次。
  if(isNew&&!(Number(val('f_price'))>0)&&Number(val('f_avg'))>0){set('f_price',val('f_avg'));return true;}
  return false;
}
function undoLastTrade(){const i=audit.findLastIndex(a=>!a.checkpoint&&!a.undone&&!a.undoOf&&!a.revisionOf&&a.changes?.length);if(i>=0)undoAuditEntry(i);else alert('沒有可撤銷的操作');}
function localDate(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function commitTrade(row,t,input){
  ensureRowIds();const snapshot=auditSnapshot(),before=clone(data),next=clone(data),r=next.find(r=>r._id===row._id);
  const tradeMonth=input.tradeDate.slice(0,7);
  Object.assign(r,t.result);if(!r.lastUp||tradeMonth>=r.lastUp)r.lastUp=tradeMonth;
  const entry={id:rowId(),createdAt:new Date().toISOString(),at:new Date().toLocaleString('zh-TW'),label:input.direction==='sell'?'減碼':'加碼',tradeDate:input.tradeDate,input,changes:PortfolioCore.changes(before,next)};
  const plan=PortfolioCore.revise(next,[...audit,entry],audit.length,input);
  data=plan.rows;audit=plan.audit;if(input.fixed&&input.direction==='buy')linkManualRun(r.code,tradeMonth,entry.id);save();persistNow();closeModal();render();showToast('已儲存，可在操作紀錄核對',()=>restoreAuditSnapshot(snapshot));
}
function dcaDue(p){
  if(!p||!p.auto||!p.start||!(Number(p.amt)>0)||!Number.isInteger(p.day)||p.day<1||p.day>31)return [];
  const today=localToday(),out=[];let m=p.start;
  for(let i=0;i<240&&m<=today.slice(0,7);i++,m=monthNext(m)){
    if(dueDate(m,p.day)>today)continue;
    if(!(p.applied||[]).includes(m))out.push(m);
  }
  return out;
}
function dcaSharesForAmount(amt,price,fx,fee=0){
  const net=amt-fee*fx;
  if(!(net>0)||!(price>0)||!(fx>0))return 0;
  const raw=net/(price*fx);
  const rounded=Number(raw.toFixed(4));
  return rounded>0?rounded:Number(raw.toFixed(6));
}
/* Schedule runs: the position change and its audit entry are written together, or not at all.
   R3: each schedule keeps runs[month]={status,by,auditId,recordedAt,checkedAt,reason,candidateId}; applied[] is derived. */
function scheduleKey(type,s){return type==='dca'?'dca:'+s.code:s.id;}
function setRun(s,month,run){s.runs=PortfolioCore.scheduleRuns(s);if(run)s.runs[month]=run;else delete s.runs[month];PortfolioCore.syncApplied(s);}
function getRun(s,month){return PortfolioCore.runView(PortfolioCore.scheduleRuns(s)[month],audit);}
function scheduleRecorded(type,s,month){const key=scheduleKey(type,s);return audit.find(a=>!a.undone&&!a.undoOf&&!a.revisionOf&&a.auto&&a.scheduleType===type&&a.scheduleId===key&&String(a.dueDate||'').slice(0,7)===month);}
function scheduleEntry(type,s,month,before,next,extra){
  const now=new Date(),due=dueDate(month,s.day);
  return {id:rowId(),createdAt:now.toISOString(),at:now.toLocaleString('zh-TW'),auto:true,scheduleType:type,scheduleId:scheduleKey(type,s),dueDate:due,recordedAt:now.toISOString(),tradeDate:due,...extra,changes:PortfolioCore.changes(before,next)};
}
const RETRY_REASONS=['noTarget','noPrice','amount'];
// Due months that still need an automatic attempt.
function schedulePending(s,active){
  if(!active||!s.start||!/^\d{4}-\d{2}$/.test(s.start)||!Number.isInteger(Number(s.day))||s.day<1||s.day>31)return [];
  const today=localToday(),runs=PortfolioCore.scheduleRuns(s),out=[];let m=s.start;
  for(let i=0;i<240&&m<=today.slice(0,7);i++,m=monthNext(m)){
    if(dueDate(m,s.day)>today)continue;
    const run=runs[m];
    if(!run||run.status==='upcoming'||(run.status==='needsReview'&&RETRY_REASONS.includes(run.reason)))out.push(m);
  }
  return out;
}
const autoRun=(id,extra)=>({status:'recorded',by:'auto',auditId:id,recordedAt:new Date().toISOString(),...extra});
const reviewRun=(reason,extra)=>({status:'needsReview',reason,flaggedAt:new Date().toISOString(),...extra});
// Returns 'recorded' | 'marked' | 'review'.
function runRecurring(r,month){
  const target=data.find(x=>x.code===r.code&&x.cls===(r.type==='loan'?'貸款':'現金'));
  if(!target){setRun(r,month,reviewRun('noTarget'));return 'review';}
  const existing=scheduleRecorded('recurring',r,month);
  if(existing){setRun(r,month,autoRun(existing.id));return 'marked';}
  const before=clone(data),next=clone(data),row=next.find(x=>x._id===target._id),current=Number(row.shares)||0;
  const value=r.type==='loan'?Math.min(0,current+Number(r.amount)):current+(r.type==='income'?1:-1)*Number(r.amount);
  Object.assign(row,{shares:value,prin:value,price:1,avg:1,fx:1});
  if(!row.lastUp||month>=row.lastUp)row.lastUp=month;
  const kind=r.type==='loan'?'貸款自動還本':r.type==='income'?'固定收入':'固定支出';
  const entry=scheduleEntry('recurring',r,month,before,next,{label:`${kind}：${r.name||r.code}`});
  // A cleared loan has nothing to change: the period still counts as handled.
  if(!entry.changes.length){setRun(r,month,autoRun(null,{note:'noChange'}));return 'marked';}
  data=next;audit.push(entry);setRun(r,month,autoRun(entry.id));
  return 'recorded';
}
function manualBuyIn(target,month){return audit.find(a=>!a.undone&&!a.undoOf&&!a.revisionOf&&!a.auto&&a.changes?.some(c=>c.id===target._id)&&PortfolioCore.tradeInput(a)?.direction==='buy'&&(a.input?.tradeDate||a.tradeDate||'').slice(0,7)===month);}
// force: the user chose 補記自動扣款 even though a manual buy exists.
function runDca(p,month,{force=false}={}){
  const target=data.find(x=>x.code===p.code&&!['現金','貸款'].includes(x.cls));
  if(!target){setRun(p,month,reviewRun('noTarget'));return 'review';}
  if(!(target.price>0)||!(target.fx>0)||target.prin==null||!Number.isFinite(target.prin)){setRun(p,month,reviewRun('noPrice'));return 'review';}
  const existing=scheduleRecorded('dca',p,month);
  if(existing&&!force){setRun(p,month,autoRun(existing.id));return 'marked';}
  const manual=!force&&manualBuyIn(target,month);
  if(manual){setRun(p,month,reviewRun('manual',{candidateId:manual.id}));return 'review';}
  const amt=Number(p.amt),fee=Number(p.fee)||0,shares=dcaSharesForAmount(amt,target.price,target.fx,fee);
  if(!(shares>0)){setRun(p,month,reviewRun('amount'));return 'review';}
  const tradeDate=dueDate(month,p.day),trade=PortfolioCore.trade(target,{direction:'buy',shares,price:null,fee,total:amt});
  const before=clone(data),next=clone(data),r=next.find(x=>x._id===target._id);
  Object.assign(r,trade.result);if(!r.lastUp||month>=r.lastUp)r.lastUp=month;
  const input={source:'定期定額自動記錄',kind:'trade',direction:'buy',fixed:true,tradeDate,shares,fx:trade.fx,fee:trade.fee,feeTWD:trade.feeTWD,currency:trade.currency,gross:trade.gross,price:trade.price,total:trade.total,cost:trade.cost};
  const entry=scheduleEntry('dca',p,month,before,next,{label:'加碼',input});
  try{const plan=PortfolioCore.revise(next,[...audit,entry],audit.length,input);data=plan.rows;audit=plan.audit;}
  catch(e){data=next;audit.push(entry);}
  setRun(p,month,autoRun(entry.id));
  return 'recorded';
}
// A fixed-amount manual buy settles that month's DCA run (unless already recorded).
function linkManualRun(code,month,auditId){
  for(const p of dca.filter(p=>p.code===code)){const v=getRun(p,month);if(v.status==='upcoming'||v.status==='needsReview')setRun(p,month,{status:'recorded',by:'manual',auditId,recordedAt:new Date().toISOString()});}
}
// Both return the number of new records; other state changes are saved silently.
applyDueRecurring=function(){
  ensureRowIds();let count=0,dirty=false;
  for(const r of recurring)for(const month of schedulePending(r,r.enabled&&r.amount>0)){const result=runRecurring(r,month);dirty=true;if(result==='recorded')count++;}
  if(dirty)save();
  return count;
};
function applyDueDCA(){
  if(!isLive())return 0;
  ensureRowIds();let count=0,dirty=false;
  for(const p of dca)for(const month of schedulePending(p,p.auto&&Number(p.amt)>0)){const result=runDca(p,month);dirty=true;if(result==='recorded')count++;}
  if(dirty)save();
  return count;
}
/* R2: snapshots back the 10-second 復原 toast; restoring leaves no trace in the records. */
function auditLocalDay(iso){const d=new Date(iso||'');return isNaN(d)?'':`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function auditSnapshot(){return {data:clone(data),audit:clone(audit),dca:clone(dca),recurring:clone(recurring)};}
function restoreAuditSnapshot(s){data=clone(s.data);audit=clone(s.audit);dca=clone(s.dca);recurring=clone(s.recurring);save();persistNow();render();showToast('已復原',null);}
function deleteAuditEntry(index,keepNumbers=false){
  const a=audit[index];if(!a)return;
  const snapshot=auditSnapshot();
  try{const plan=PortfolioCore.removeEntry(data,audit,index,{keepNumbers});data=plan.rows;audit=plan.audit;}
  catch(e){alert(e.message);return;}
  save();persistNow();document.getElementById('extraDialog')?.close();render();
  showToast(PortfolioCore.tradeInput(a)?'已刪除這筆交易，後續交易已重算':keepNumbers?'已刪除紀錄，數字不變':'已還原到修改前',()=>restoreAuditSnapshot(snapshot));
}
function confirmDeleteAudit(index){
  const a=audit[index],t=a&&PortfolioCore.tradeInput(a);if(!a)return;
  const r=a.changes?.[0]?.after||a.changes?.[0]?.before||{};
  if(t){
    if(!confirm(`刪除這筆交易？\n${r.code||''} ${t.direction==='sell'?'減碼':'加碼'} ${numberText(t.shares)} 股（${t.tradeDate||'日期不明'}）\n之後的同標的交易會重新計算。清單會留一行灰色摘要。`))return;
    deleteAuditEntry(index);return;
  }
  const keep=PortfolioCore.canDropRecordOnly(audit,index);
  openExtra('刪除這筆紀錄',`<p>${safeText(r.code||'')} ${safeText(r.name||'')} · ${safeText(a.label||'')}</p><div class="audit-delete-choices"><button class="btn primary" onclick="deleteAuditEntry(${index})">還原到修改前</button><button class="btn" ${keep?'':'disabled title="這個部位之後還有其他紀錄"'} onclick="deleteAuditEntry(${index},true)">只刪紀錄、保留目前數字</button></div>${keep?'':'<p class="muted">這個部位之後還有其他紀錄，只能還原到修改前。</p>'}`);
}
function applyAuditRevision(index,replacement){
  const old=audit[index],before=clone(data),oldInput=clone(old.input||null),plan=PortfolioCore.revise(data,audit,index,replacement);
  const now=new Date(),entry={id:rowId(),createdAt:now.toISOString(),at:now.toLocaleString('zh-TW'),label:(replacement?'修改交易：':'撤銷：')+old.label,changes:PortfolioCore.changes(before,plan.rows),subjectId:plan.subjectId,settledAfter:plan.rows.find(r=>r._id===plan.subjectId)||null,beforeInput:oldInput,afterInput:replacement?clone(plan.audit[index].input):null};
  if(replacement){entry.revisionOf=old.id;plan.audit[index].revisedAt=now.toISOString();}else{entry.undoOf=old.id;entry.undone=true;plan.audit[index].undoneAt=now.toISOString();}
  data=plan.rows;audit=[...plan.audit,entry];save();persistNow();render();document.getElementById('extraDialog')?.close();showToast(replacement?'交易已修改，後續交易已重算':'已撤銷這筆，後續交易已重算',null);
}
function undoAuditEntry(index){
  try{const plan=PortfolioCore.revise(data,audit,index),a=audit[index];if(!confirm(`撤銷 ${a.label}（${a.input?.tradeDate||auditDay(a)}）？\n會重算此標的後續交易，保留最新報價。`))return;applyAuditRevision(index,null);}
  catch(e){alert(e.message);}
}

const originalRenderTable=renderTable;
renderTable=function(){originalRenderTable();if(!isLive())return;const key=latestBaseline();document.getElementById('hcount').textContent+=key?` · 較 ${fmtLabel(key)}`:' · 尚無快照';document.querySelectorAll('#hbody tr[data-idx]').forEach(tr=>{const r=data[Number(tr.dataset.idx)];const history=document.createElement('button');history.className='mini-btn';history.textContent='◷';history.title='查看此部位操作紀錄';history.setAttribute('aria-label',r.code+' 操作紀錄');history.onclick=e=>{e.stopPropagation();openAudit(r._id);};tr.cells[0].append(history);if(['現金','貸款'].includes(r.cls))return;const c=priceChange(r,key),b=document.createElement('button');b.className='mini-btn';b.style.cssText='display:block;margin-top:5px';b.style.color=c?.delta>0?'#d33':c?.delta<0?'#198754':'inherit';b.textContent=changeLabel(c);const quoted=`報價取得時間：${r.quoteUpdatedAt?new Date(r.quoteUpdatedAt).toLocaleString('zh-TW'):'尚無紀錄'}`;b.title=c?`${fmtLabel(key)}：${c.old} → ${c.now}，價差 ${c.delta.toFixed(2)}\n${quoted}`:`${key?`${fmtLabel(key)} 的快照沒有這檔的價格，下次拍快照後會顯示漲跌`:'還沒有快照可以比較漲跌'}\n${quoted}`;b.onclick=e=>{e.stopPropagation();alert(b.title);};tr.cells[0].append(b);});};


// Preview and save share the same fee-inclusive calculation.
const directionBox=document.createElement('input');directionBox.type='hidden';directionBox.id='tradeDirection';directionBox.value='buy';
document.getElementById('addNormal').prepend(directionBox);
function tradeSource(){return document.getElementById('tradeDirection').value==='sell'?'減碼；本金按原持股比例扣除':document.getElementById('fgCost').style.display!=='none'?'固定投入金額（含手續費）':document.getElementById('a_price').value.trim()===''?'現價估算':'自行輸入成交價';}
function readTrade(r){return PortfolioCore.trade(r,{direction:document.getElementById('tradeDirection').value,shares:numberInput('a_shares'),price:numberInput('a_price',true)??r.price,fee:numberInput('a_fee',true)??0,total:document.getElementById('fgCost').style.display!=='none'?numberInput('a_cost'):null});}
const basePrev=prev;
prev=function(){
  if(editIdx<0||['現金','貸款'].includes(data[editIdx].cls)){basePrev();return;}
  const r=data[editIdx],pv=document.getElementById('addPrev'),sell=document.getElementById('tradeDirection').value==='sell';
  if(!document.getElementById('a_shares').value){pv.textContent='填入股數後預覽';return;}
  try{
    const t=readTrade(r),n=t.result;
    const line=(label,value)=>`<div class="trade-preview-row"><span>${label}</span><strong>${value}</strong></div>`;
    pv.innerHTML=line('成交金額',numberText(t.gross)+' TWD')+line('手續費',numberText(t.fee)+' '+t.currency+(t.currency==='USD'?' ≈ '+numberText(t.feeTWD)+' TWD':''))+line(sell?'實收金額':'總支出',numberText(sell?t.proceeds:t.total)+' TWD')+line('股數',numberText(r.shares)+' → '+numberText(n.shares))+line('本金',numberText(r.prin)+' → '+numberText(n.prin)+' TWD')+line('平均成本',numberText(r.avg)+' → '+numberText(n.avg))+(tradeSource()==='現價估算'?'<small>以現價估算</small>':'')+(sell?'<small>本金按持股比例扣除；實收未自動加入現金。</small>':'');
  }catch(e){pv.textContent=e.message;}
};
function updateTradeDirection(){
  if(editIdx<0)return;const r=data[editIdx],sell=document.getElementById('tradeDirection').value==='sell',simple=['現金','貸款'].includes(r.cls);
  document.querySelector('#a_shares').previousElementSibling.textContent='股數';
  document.getElementById('mTitle').textContent=(simple?'':sell?'− ':'＋ ')+r.code+' '+r.name;
  document.getElementById('a_fee_label').textContent='手續費 · '+(r.fx>1.5?'USD':'TWD');
  if(sell){document.getElementById('fgCost').style.display='none';document.getElementById('fgPrice').style.display='block';}prev();
}
const baseOpenEdit=openEdit;
openEdit=function(i){document.getElementById('a_date').value=localDate();document.getElementById('tradeDirection').value='buy';document.getElementById('a_fee').value='0';baseOpenEdit(i);document.getElementById('modeSeg').style.display='none';document.getElementById('delBtn').style.display='none';updateTradeDirection();};
function openTrade(i,direction='buy'){openEdit(i);document.getElementById('tradeDirection').value=direction;updateTradeDirection();}
function openPositionEditor(i){if(!isLive()||!data[i])return;openEdit(i);setMode('edit');document.getElementById('mTitle').textContent=data[i].code+' '+data[i].name;document.querySelector('#ov .modal').scrollTop=0;document.getElementById('f_code').focus({preventScroll:true});}

function auditInputChanges(a){const labels={tradeDate:'交易日期',shares:'股數',price:'成交價',fee:'手續費',fx:'匯率',total:'總支出 TWD'},b=a.beforeInput||{},n=a.afterInput||{};return Object.keys(labels).filter(k=>JSON.stringify(b[k])!==JSON.stringify(n[k])).map(k=>`${labels[k]}：${safeText(typeof b[k]==='number'?fieldText(k,b[k]):b[k]??'—')} → ${safeText(typeof n[k]==='number'?fieldText(k,n[k]):n[k]??'—')}`).join('<br>')||'重新計算後續交易';}
