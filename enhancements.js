/* Comparison and auditable position mutations. */
const safeText=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validatePortfolio=PortfolioCore.validate;
const rowId=()=>globalThis.crypto?.randomUUID?.()||`p${Date.now()}${Math.random().toString(36).slice(2)}`;
// Market prices and FX stay visible in presentation mode; every other number goes through numberText (masked).
function ensureRowIds(){data.forEach(r=>{if(!r._id)r._id=rowId();});audit.forEach(a=>{if(!a.id)a.id=rowId();});}
ensureRowIds();
function latestBaseline(){return archLabels().filter(k=>/^\d{6}$/.test(k)&&k<=todayLabel()).sort().pop();}
function priceChange(r,key){const matches=(archives[key]||[]).filter(x=>x.code===r.code&&x.cls===r.cls);const old=matches.length===1?Number(matches[0].price):NaN,now=Number(r.price);return old>0&&now>0&&Number.isFinite(old)&&Number.isFinite(now)?{old,now,delta:now-old,rate:(now-old)/old}:null;}
function changeLabel(c){return !c?'—':c.delta===0?'— 持平':`${c.delta>0?'▲ +':'▼ '}${(c.rate*100).toFixed(2)}%`;}
function openExtra(title,html){let d=document.getElementById('extraDialog');if(!d){d=document.createElement('dialog');d.id='extraDialog';d.style.cssText='width:min(720px,94vw);max-height:85vh;overflow:auto;border:1px solid var(--line);border-radius:14px;padding:24px;background:var(--bg,#fff);color:var(--ink,#222)';document.body.append(d);}d.innerHTML=`<button class="mini-btn" style="float:right" onclick="document.getElementById('extraDialog').close()">關閉</button><h3 id="extraDialogTitle">${safeText(title)}</h3>${html}`;d.setAttribute('aria-labelledby','extraDialogTitle');if(!d.open)d.showModal();}
const fieldNames={code:'代碼',name:'名稱',cls:'類別',shares:'股數／餘額',prin:'本金 TWD',avg:'均價',price:'現價',fx:'匯率',note:'備註',lastUp:'更新月份'};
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
function dcaSharesForAmount(amt,price,fx,fee=0){
  const net=amt-fee*fx;
  if(!(net>0)||!(price>0)||!(fx>0))return 0;
  const raw=net/(price*fx);
  const rounded=Number(raw.toFixed(4));
  return rounded>0?rounded:Number(raw.toFixed(6));
}
/* Schedule runs: the position change and its audit entry are written together, or not at all.
   R3: each schedule keeps runs[month]={status,by,auditId,recordedAt,checkedAt,reason,candidateId}; applied[] is derived. */
/* 成交日延後（dca[].lag）：台灣扣款、美股隔天（台灣時間）才成交。未設定時美股（或外幣計價）預設 1 天，其他 0 天。
   排程仍以扣款月份為準；到期判斷與交易日期改用成交日，扣款紀錄維持扣款日。 */
function dcaLag(p){
  if(Number.isInteger(p.lag)&&p.lag>=0)return p.lag;
  const t=data.find(x=>x.code===p.code&&!['現金','貸款'].includes(x.cls));
  return t&&(t.cls==='美股'||t.fx>1.5)?1:0;
}
function addDays(date,n){if(!n)return date;const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function scheduleDue(type,s,month){const due=dueDate(month,s.day);return type==='dca'?addDays(due,dcaLag(s)):due;}
function scheduleKey(type,s){return type==='dca'?'dca:'+s.code:s.id;}
// A period still waiting for review for the same reason keeps its first mark, so re-checking it on every open changes nothing.
const sameReview=(a,b)=>a?.status==='needsReview'&&b?.status==='needsReview'&&a.reason===b.reason&&(a.candidateId||'')===(b.candidateId||'');
function setRun(s,month,run){s.runs=PortfolioCore.scheduleRuns(s);if(run&&sameReview(s.runs[month],run))return;if(run)s.runs[month]=run;else delete s.runs[month];PortfolioCore.syncApplied(s);}
function getRun(s,month){return PortfolioCore.runView(PortfolioCore.scheduleRuns(s)[month],audit);}
function scheduleRecorded(type,s,month){const key=scheduleKey(type,s);return audit.find(a=>!a.undone&&!a.undoOf&&!a.revisionOf&&a.auto&&a.scheduleType===type&&a.scheduleId===key&&String(a.dueDate||'').slice(0,7)===month);}
function scheduleEntry(type,s,month,before,next,extra){
  const now=new Date(),due=scheduleDue(type,s,month);
  return {id:rowId(),createdAt:now.toISOString(),at:now.toLocaleString('zh-TW'),auto:true,scheduleType:type,scheduleId:scheduleKey(type,s),dueDate:due,recordedAt:now.toISOString(),tradeDate:due,...extra,changes:PortfolioCore.changes(before,next)};
}
const RETRY_REASONS=['noTarget','noPrice','amount','noSource'];
/* 扣款帳戶（選填 from）：定期定額與貸款還本到期時，另寫一筆連結的現金扣款紀錄（linkedTo 指向主紀錄）。
   主紀錄與扣款紀錄各只改一個部位，才能各自重算、刪除；刪除主紀錄時一併還原扣款。 */
// 現金部位可能同代碼（例如都叫 TWD），以 fromId／targetId（部位 _id）辨識；只有舊設定才退回用代碼找。
function sourceRow(rows,s){
  if(s.fromId)return rows.find(x=>x._id===s.fromId&&x.cls==='現金')||null;
  return s.from?rows.find(x=>x.code===s.from&&x.cls==='現金')||null:null;
}
function recurringTarget(rows,r){
  const cls=r.type==='loan'?'貸款':'現金';
  if(r.targetId)return rows.find(x=>x._id===r.targetId&&x.cls===cls)||null;
  return rows.find(x=>x.code===r.code&&x.cls===cls)||null;
}
function debitEntry(type,s,month,rows,amount,parent){
  const src=sourceRow(rows,s),before=clone(rows),next=clone(rows),row=next.find(x=>x._id===src._id),value=(Number(row.shares)||0)-amount;
  Object.assign(row,{shares:value,prin:value,price:1,avg:1,fx:1});
  if(!row.lastUp||month>=row.lastUp)row.lastUp=month;
  const paidOn=dueDate(month,s.day),entry=scheduleEntry(type,s,month,before,next,{dueDate:paidOn,tradeDate:paidOn,label:`排程扣款：${type==='dca'?s.code+' 定期定額':(s.name||s.code)+' 還本'}`,linkedTo:parent.id,debit:amount});
  entry.scheduleType='debit';
  return {rows:next,entry};
}
function linkedDebit(id){return audit.findIndex(a=>a.linkedTo===id&&a.debit>0&&!a.refundedBy&&!a.refundOf&&!a.undone&&!a.undoOf&&a.type!=='deleted');}
// Due months that still need an automatic attempt.
function schedulePending(s,active,type){
  if(!active||!s.start||!/^\d{4}-\d{2}$/.test(s.start)||!Number.isInteger(Number(s.day))||s.day<1||s.day>31)return [];
  const today=localToday(),runs=PortfolioCore.scheduleRuns(s),out=[];let m=s.start;
  for(let i=0;i<240&&m<=today.slice(0,7);i++,m=monthNext(m)){
    if(scheduleDue(type,s,m)>today)continue;
    const run=runs[m];
    if(!run||run.status==='upcoming'||(run.status==='needsReview'&&RETRY_REASONS.includes(run.reason)))out.push(m);
  }
  return out;
}
const autoRun=(id,extra)=>({status:'recorded',by:'auto',auditId:id,recordedAt:new Date().toISOString(),...extra});
const reviewRun=(reason,extra)=>({status:'needsReview',reason,flaggedAt:new Date().toISOString(),...extra});
// Returns 'recorded' | 'marked' | 'review'.
function runRecurring(r,month){
  const target=recurringTarget(data,r);
  if(!target){setRun(r,month,reviewRun('noTarget'));return 'review';}
  const debit=r.type==='loan'&&(r.from||r.fromId);
  if(debit&&!sourceRow(data,r)){setRun(r,month,reviewRun('noSource'));return 'review';}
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
  data=next;audit.push(entry);
  const paid=value-current;
  if(debit&&paid>0){const d=debitEntry('recurring',r,month,data,paid,entry);data=d.rows;audit.push(d.entry);}
  setRun(r,month,autoRun(entry.id));
  return 'recorded';
}
function manualBuyIn(target,month){return audit.find(a=>!a.undone&&!a.undoOf&&!a.revisionOf&&!a.auto&&a.changes?.some(c=>c.id===target._id)&&PortfolioCore.tradeInput(a)?.direction==='buy'&&(a.input?.tradeDate||a.tradeDate||'').slice(0,7)===month);}
// force: the user chose 補記自動扣款 even though a manual buy exists.
function runDca(p,month,{force=false}={}){
  const target=data.find(x=>x.code===p.code&&!['現金','貸款'].includes(x.cls));
  if(!target){setRun(p,month,reviewRun('noTarget'));return 'review';}
  if(!(target.price>0)||!(target.fx>0)||target.prin==null||!Number.isFinite(target.prin)){setRun(p,month,reviewRun('noPrice'));return 'review';}
  if((p.from||p.fromId)&&!sourceRow(data,p)){setRun(p,month,reviewRun('noSource'));return 'review';}
  const existing=scheduleRecorded('dca',p,month);
  if(existing&&!force){setRun(p,month,autoRun(existing.id));return 'marked';}
  const manual=!force&&manualBuyIn(target,month);
  if(manual){setRun(p,month,reviewRun('manual',{candidateId:manual.id}));return 'review';}
  const amt=Number(p.amt),fee=Number(p.fee)||0,shares=dcaSharesForAmount(amt,target.price,target.fx,fee);
  if(!(shares>0)){setRun(p,month,reviewRun('amount'));return 'review';}
  const tradeDate=scheduleDue('dca',p,month),trade=PortfolioCore.trade(target,{direction:'buy',shares,price:null,fee,total:amt});
  const before=clone(data),next=clone(data),r=next.find(x=>x._id===target._id);
  Object.assign(r,trade.result);if(!r.lastUp||month>=r.lastUp)r.lastUp=month;
  const input={source:'定期定額自動記錄',kind:'trade',direction:'buy',fixed:true,tradeDate,shares,fx:trade.fx,fee:trade.fee,feeTWD:trade.feeTWD,currency:trade.currency,gross:trade.gross,price:trade.price,total:trade.total,cost:trade.cost};
  const entry=scheduleEntry('dca',p,month,before,next,{label:'加碼',input});
  try{const plan=PortfolioCore.revise(next,[...audit,entry],audit.length,input);data=plan.rows;audit=plan.audit;}
  catch(e){data=next;audit.push(entry);}
  if(p.from||p.fromId){const d=debitEntry('dca',p,month,data,amt,entry);data=d.rows;audit.push(d.entry);}
  setRun(p,month,autoRun(entry.id));
  return 'recorded';
}
// A fixed-amount manual buy settles that month's DCA run (unless already recorded).
function linkManualRun(code,month,auditId){
  for(const p of dca.filter(p=>p.code===code)){const v=getRun(p,month);if(v.status==='upcoming'||v.status==='needsReview')setRun(p,month,{status:'recorded',by:'manual',auditId,recordedAt:new Date().toISOString()});}
}
// Both return the number of new records; other state changes are saved silently, and only when something changed.
const scheduleState=s=>JSON.stringify([s.runs,s.applied]);
function applyDueRecurring(){
  ensureRowIds();let count=0,dirty=false;
  for(const r of recurring){const was=scheduleState(r);for(const month of schedulePending(r,r.enabled&&r.amount>0,'recurring')){if(runRecurring(r,month)==='recorded')count++;}if(scheduleState(r)!==was)dirty=true;}
  if(dirty)save();
  return count;
}
function applyDueDCA(){
  if(!isLive())return 0;
  ensureRowIds();let count=0,dirty=false;
  for(const p of dca){const was=scheduleState(p);for(const month of schedulePending(p,p.auto&&Number(p.amt)>0,'dca')){if(runDca(p,month)==='recorded')count++;}if(scheduleState(p)!==was)dirty=true;}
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
  const debitNote=keepNumbers?'':revertDebit(a.id);
  save();persistNow();document.getElementById('extraDialog')?.close();render();
  if(debitNote)alert(debitNote);
  const moved=effectLines(snapshot.data,data);
  showToast(keepNumbers?'已刪除紀錄，數字未變動':'已刪除並還原數字'+(moved.length?'：'+moved[0]:''),()=>restoreAuditSnapshot(snapshot));
}
// 主紀錄被刪除或撤銷時，把扣款金額加回扣款帳戶，另寫一筆「退回扣款」。
// 不直接刪除扣款紀錄：現金紀錄重算時以餘額覆蓋，之後若還有其他扣款，刪除舊扣款不會改變餘額。
function revertDebit(id){
  const i=linkedDebit(id);if(i<0)return '';
  const d=audit[i],cashId=d.changes?.[0]?.id,before=clone(data),next=clone(data),row=next.find(x=>x._id===cashId);
  if(!row)return '扣款帳戶已不存在，'+numberText(d.debit)+' 元沒有退回，請手動校正現金餘額。';
  const value=(Number(row.shares)||0)+d.debit;Object.assign(row,{shares:value,prin:value});
  const now=new Date(),entry={id:rowId(),createdAt:now.toISOString(),at:now.toLocaleString('zh-TW'),label:d.label.replace('排程扣款：','退回扣款：'),linkedTo:id,refundOf:d.id,changes:PortfolioCore.changes(before,next)};
  data=next;audit=[...audit,entry];audit[i]={...audit[i],refundedBy:entry.id};
  return '';
}
/* 刪除／撤銷前先試算，提示裡列出實際會變動的數字，分清「刪除並還原數字」與「只刪紀錄」。 */
function effectLines(before,after){
  const val=r=>['現金','貸款'].includes(r.cls)?`餘額 ${numberText(r.shares)}`:`股數 ${numberText(r.shares)}`;
  return PortfolioCore.changes(before,after).map(c=>{
    const b=c.before,n=c.after,code=(n||b).code;
    if(!b)return `${code} 部位恢復`;if(!n)return `${code} 部位移除`;
    if(b.shares===n.shares&&b.prin===n.prin)return `${code} ${val(n)} 不變（之後的紀錄已決定目前數字）`;
    if(['現金','貸款'].includes(n.cls))return `${code} 餘額 ${numberText(b.shares)} → ${numberText(n.shares)}`;
    return `${code} 股數 ${numberText(b.shares)} → ${numberText(n.shares)}，本金 ${numberText(b.prin)} → ${numberText(n.prin)}`;
  });
}
function restoreEffects(index,undo=false){
  const a=audit[index],plan=undo?PortfolioCore.revise(data,audit,index):PortfolioCore.removeEntry(data,audit,index);
  const lines=effectLines(data,plan.rows),i=linkedDebit(a.id),info=PortfolioCore.autoInfo(a);
  if(i>=0){const d=audit[i],cash=data.find(x=>x._id===d.changes?.[0]?.id);lines.push(`${cash?.code||'扣款帳戶'} 退回扣款 +${numberText(d.debit)}`);}
  if(PortfolioCore.tradeInput(a)&&audit.slice(index+1).some(e=>!e.undone&&!e.undoOf&&e.type!=='deleted'&&PortfolioCore.tradeInput(e)&&e.changes?.[0]?.id===a.changes[0].id))lines.push('之後同標的的交易會依序重算');
  if(info&&['dca','recurring'].includes(info.type)&&info.dueDate)lines.push(`${Number(info.dueDate.slice(5,7))} 月這期排程會變成「待確認」，可在投資計畫重新記錄`);
  return lines;
}
function entryTitle(a){
  const t=PortfolioCore.tradeInput(a),r=a.changes?.[0]?.after||a.changes?.[0]?.before||{};
  return t?`${r.code||''} ${t.direction==='sell'?'減碼':'加碼'} ${numberText(t.shares)} 股（${t.tradeDate||'日期不明'}）`:`${r.code||''} ${r.name||''} · ${a.label||''}`;
}
function confirmDeleteAudit(index){
  const a=audit[index],t=a&&PortfolioCore.tradeInput(a);if(!a)return;
  let lines=null,why='';try{lines=restoreEffects(index);}catch(e){why=e.message;}
  if(t){
    if(!lines){alert('這筆交易無法刪除並還原數字：'+why);return;}
    if(!confirm(`刪除這筆交易，並把數字還原？\n${entryTitle(a)}\n\n會變動：\n${lines.map(x=>'・'+x).join('\n')}\n\n清單會留一行灰色「已刪除（數字已還原）」；刪除後 10 秒內可按「復原」。`))return;
    deleteAuditEntry(index);return;
  }
  const keep=PortfolioCore.canDropRecordOnly(audit,index),list=x=>x.length?`<ul class="audit-effects">${x.map(l=>`<li>${safeText(l)}</li>`).join('')}</ul>`:'';
  openExtra('刪除這筆紀錄',`<p>${safeText(entryTitle(a))}</p>
    <div class="audit-delete-option"><button class="btn primary" ${lines?'':'disabled'} onclick="deleteAuditEntry(${index})">刪除並還原數字</button><p class="muted">回到這筆之前的數字。</p>${lines?list(lines.length?lines:['數字不會變動']):'<p class="muted">無法自動還原：${safeText(why)}</p>'}</div>
    <div class="audit-delete-option"><button class="btn" ${keep?'':'disabled'} onclick="deleteAuditEntry(${index},true)">只刪紀錄，數字不變</button><p class="muted">${keep?'只把這行從清單拿掉，目前的持倉數字完全不動。':'這個部位之後還有其他紀錄，不能只刪紀錄。'}</p></div>
    <p class="muted">刪除後 10 秒內可按「復原」。</p>`);
}
function applyAuditRevision(index,replacement){
  const old=audit[index],before=clone(data),oldInput=clone(old.input||null),plan=PortfolioCore.revise(data,audit,index,replacement);
  const now=new Date(),entry={id:rowId(),createdAt:now.toISOString(),at:now.toLocaleString('zh-TW'),label:(replacement?'修改交易：':'撤銷：')+old.label,changes:PortfolioCore.changes(before,plan.rows),subjectId:plan.subjectId,settledAfter:plan.rows.find(r=>r._id===plan.subjectId)||null,beforeInput:oldInput,afterInput:replacement?clone(plan.audit[index].input):null};
  if(replacement){entry.revisionOf=old.id;plan.audit[index].revisedAt=now.toISOString();}else{entry.undoOf=old.id;entry.undone=true;plan.audit[index].undoneAt=now.toISOString();}
  const prior=clone(data);data=plan.rows;audit=[...plan.audit,entry];const debitNote=replacement?'':revertDebit(old.id);save();persistNow();render();document.getElementById('extraDialog')?.close();if(debitNote)alert(debitNote);
  const moved=effectLines(prior,data);showToast((replacement?'交易已修改':'已撤銷並還原數字')+(moved.length?'：'+moved[0]:''),null);
}
function undoAuditEntry(index){
  try{const plan=PortfolioCore.revise(data,audit,index),a=audit[index];const lines=restoreEffects(index,true);if(!confirm(`撤銷這筆，並把數字還原？\n${entryTitle(a)}\n\n會變動：\n${lines.map(x=>'・'+x).join('\n')||'・沒有數字變動'}\n\n最新報價保留。`))return;applyAuditRevision(index,null);}
  catch(e){alert(e.message);}
}

const originalRenderTable=renderTable;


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

