const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const core=require('../portfolio-core.js');

// Load only the schedule-run block of enhancements.js, with the page globals it needs stubbed.
function scheduleSandbox({rows,recurring=[],dca=[],audit=[],today='2026-11-30'}){
  const src=fs.readFileSync(path.join(__dirname,'..','enhancements.js'),'utf8');
  const block=src.slice(src.indexOf('/* Schedule runs'),src.indexOf('function applyAuditRevision('));
  let n=0;const ctx={PortfolioCore:core,data:rows,recurring,dca,audit,saved:0,
    clone:x=>JSON.parse(JSON.stringify(x)),rowId:()=>'id'+(++n),ensureRowIds(){},isLive:()=>true,save(){ctx.saved++;},
    localToday:()=>today,
    monthNext:m=>{const [y,k]=m.split('-').map(Number);return k===12?`${y+1}-01`:`${y}-${String(k+1).padStart(2,'0')}`;},
    dueDate:(m,day)=>{const [y,k]=m.split('-').map(Number);return `${m}-${String(Math.min(day,new Date(y,k,0).getDate())).padStart(2,'0')}`;},
    applyDueRecurring:null};
  vm.createContext(ctx);
  vm.runInContext(`
    function dcaSharesForAmount(amt,price,fx,fee=0){const net=amt-fee*fx;if(!(net>0)||!(price>0)||!(fx>0))return 0;return Number((net/(price*fx)).toFixed(4));}
    ${block}
    this.applyDueRecurring=applyDueRecurring;this.applyDueDCA=applyDueDCA;this.revertDebit=revertDebit;
    this.state=()=>({data,audit,recurring,dca});`,ctx);
  return ctx;
}
const loanRow={_id:'L',code:'LOANX',name:'貸款',cls:'貸款',shares:-100000,prin:-100000,price:1,avg:1,fx:1,lastUp:'2026-10'};
const loanRule={id:'rec_1',name:'測試貸款',type:'loan',code:'LOANX',amount:5000,day:26,start:'2026-10',enabled:true,applied:['2026-10']};

test('貸款還本：餘額、lastUp、紀錄在同一步寫入，並帶自動欄位',()=>{
  const ctx=scheduleSandbox({rows:[{...loanRow}],recurring:[{...loanRule,applied:[...loanRule.applied]}],audit:[{id:'m',createdAt:'2026-11-06T00:00:00Z',label:'加碼／餘額更新',changes:[]}]});
  assert.equal(ctx.applyDueRecurring(),1);
  const s=ctx.state(),row=s.data[0],entry=s.audit.at(-1);
  assert.equal(row.shares,-95000);assert.equal(row.lastUp,'2026-11');
  assert.deepEqual(s.recurring[0].applied,['2026-10','2026-11']);
  assert.equal(entry.auto,true);assert.equal(entry.scheduleType,'recurring');assert.equal(entry.scheduleId,'rec_1');assert.equal(entry.dueDate,'2026-11-26');assert.ok(entry.recordedAt);
  assert.equal(entry.changes[0].after.shares,-95000);
  assert.deepEqual(core.scheduleGaps(s),[]);
  assert.equal(ctx.applyDueRecurring(),0,'同月不重複');
});

test('同步後 applied 遺失但紀錄還在：只補標，不重複扣',()=>{
  const ctx=scheduleSandbox({rows:[{...loanRow}],recurring:[{...loanRule,applied:['2026-10']}]});
  ctx.applyDueRecurring();
  const s=ctx.state(),shares=s.data[0].shares;
  s.recurring[0].applied=['2026-10'];delete s.recurring[0].runs;
  assert.equal(ctx.applyDueRecurring(),0);
  assert.equal(ctx.state().data[0].shares,shares);
  assert.equal(ctx.state().audit.filter(a=>a.auto).length,1);
  assert.deepEqual(ctx.state().recurring[0].applied,['2026-10','2026-11']);
});

test('舊版頁面只改餘額與 applied、沒寫紀錄 → scheduleGaps 標出那一期',()=>{
  const audit=[{checkpoint:true},{id:'a',createdAt:'2026-11-06T08:00:00Z',label:'加碼／餘額更新',changes:[]}];
  const gaps=core.scheduleGaps({recurring:[{...loanRule,applied:['2026-10','2026-11']}],audit});
  assert.deepEqual(gaps.map(g=>[g.type,g.id,g.month]),[['recurring','rec_1','2026-11']]);
});

test('舊資料的自動紀錄（無 auto 欄位）以 label 或 source 辨識',()=>{
  const legacyLoan={id:'x',createdAt:'2026-11-26T01:00:00Z',label:'貸款自動還本：測試貸款',tradeDate:'2026-11-26',changes:[{id:'L',before:{...loanRow},after:{...loanRow,shares:-95000}}]};
  const legacyDca={id:'y',createdAt:'2026-11-30T13:00:00Z',label:'加碼',tradeDate:'2026-11-16',input:{source:'定期定額自動記錄',kind:'trade',direction:'buy',shares:1,tradeDate:'2026-11-16'},changes:[{id:'A',before:{code:'AAA',cls:'台股'},after:{code:'AAA',cls:'台股'}}]};
  assert.deepEqual(core.autoInfo(legacyLoan),{type:'recurring',scheduleId:null,dueDate:'2026-11-26',recordedAt:'2026-11-26T01:00:00Z'});
  assert.equal(core.autoInfo(legacyDca).type,'dca');assert.equal(core.autoInfo(legacyDca).dueDate,'2026-11-16');
  assert.equal(core.autoInfo({label:'加碼',input:{source:'現價估算'}}),null);
  assert.deepEqual(core.scheduleGaps({recurring:[{...loanRule,applied:['2026-11']}],audit:[legacyLoan]}),[]);
});

test('篩選分類：交易、現金與貸款、自動排程、部位編輯',()=>{
  const trade={label:'加碼',input:{kind:'trade',direction:'buy',shares:1,tradeDate:'2026-11-01'},changes:[{before:{code:'AAA',cls:'台股'},after:{code:'AAA',cls:'台股'}}]};
  const cash={label:'加碼／餘額更新',changes:[{before:{code:'CASH',cls:'現金',shares:1},after:{code:'CASH',cls:'現金',shares:2}}]};
  const edit={label:'編輯部位',changes:[{before:{code:'AAA',cls:'台股',note:''},after:{code:'AAA',cls:'台股',note:'x'}}]};
  const auto={label:'固定支出：房租',auto:true,changes:cash.changes};
  assert.equal(core.auditCategory(trade),'trade');assert.equal(core.auditCategory(cash),'cash');assert.equal(core.auditCategory(edit),'edit');
  assert.equal(core.auditFilterMatch(auto,'auto'),true);assert.equal(core.auditFilterMatch(auto,'cash'),true);assert.equal(core.auditFilterMatch(trade,'auto'),false);
  assert.equal(core.auditFilterMatch(edit,'all'),true);assert.equal(core.auditFilterMatch(edit,'trade'),false);
});

test('定期定額自動記錄：交易與 applied 同步，帶 scheduleId 與到期日',()=>{
  const row={_id:'A',code:'AAA',name:'測試',cls:'台股',shares:10,prin:1000,avg:100,price:100,fx:1,lastUp:'2026-10'};
  const ctx=scheduleSandbox({rows:[row],dca:[{code:'AAA',amt:1000,day:16,auto:true,start:'2026-11',fee:0,applied:[]}]});
  assert.equal(ctx.applyDueDCA(),1);
  const s=ctx.state(),entry=s.audit.at(-1);
  assert.equal(s.data[0].shares,20);assert.equal(entry.input.source,'定期定額自動記錄');
  assert.equal(entry.scheduleId,'dca:AAA');assert.equal(entry.dueDate,'2026-11-16');assert.deepEqual(s.dca[0].applied,['2026-11']);
  assert.equal(ctx.applyDueDCA(),0);
});

test('R3：當月已有手動買進 → 待確認，不自動扣；舊版頁面看到的 applied 也已包含該月',()=>{
  const row={_id:'A',code:'AAA',name:'測試',cls:'台股',shares:10,prin:1000,avg:100,price:100,fx:1,lastUp:'2026-11'};
  const manual={id:'m1',createdAt:'2026-11-05T01:00:00Z',label:'加碼',tradeDate:'2026-11-05',input:{kind:'trade',direction:'buy',shares:5,price:100,fee:0,fx:1,tradeDate:'2026-11-05'},changes:[{id:'A',before:{...row,shares:5},after:row}]};
  const ctx=scheduleSandbox({rows:[row],audit:[manual],dca:[{code:'AAA',amt:1000,day:16,auto:true,start:'2026-11',applied:[]}]});
  assert.equal(ctx.applyDueDCA(),0);
  const p=ctx.state().dca[0];
  assert.deepEqual([p.runs['2026-11'].status,p.runs['2026-11'].reason,p.runs['2026-11'].candidateId],['needsReview','manual','m1']);
  assert.deepEqual(p.applied,['2026-11']);
  assert.equal(ctx.state().data[0].shares,10);
  assert.equal(ctx.applyDueDCA(),0,'待確認不會每次開頁重問或自動扣');
});
test('R3：缺現價先標待確認，有價後自動重試',()=>{
  const row={_id:'A',code:'AAA',name:'測試',cls:'台股',shares:10,prin:1000,avg:100,price:0,fx:1};
  const ctx=scheduleSandbox({rows:[row],dca:[{code:'AAA',amt:1000,day:16,auto:true,start:'2026-11',applied:[]}]});
  ctx.applyDueDCA();assert.equal(ctx.state().dca[0].runs['2026-11'].reason,'noPrice');assert.equal(ctx.saved,1);
  // 2026-12-19: re-checking on every open with the same reason keeps the first mark and saves nothing,
  // so just opening the app on a phone no longer looks like a local edit to cloud sync.
  const mark=JSON.stringify(ctx.state().dca[0].runs);
  assert.equal(ctx.applyDueDCA(),0);assert.equal(ctx.saved,1);assert.equal(JSON.stringify(ctx.state().dca[0].runs),mark);
  ctx.state().data[0].price=100;
  assert.equal(ctx.applyDueDCA(),1);assert.equal(ctx.state().dca[0].runs['2026-11'].status,'recorded');
});
test('R3：舊 applied 轉成 runs；紀錄被刪除時本期回到待確認',()=>{
  const c=core,s={applied:['2026-10']};
  assert.deepEqual(c.scheduleRuns(s),{'2026-10':{status:'recorded',by:'legacy'}});
  const run={status:'recorded',by:'auto',auditId:'x'};
  assert.equal(c.runView(run,[{id:'x'}]).status,'recorded');
  assert.equal(c.runView(run,[]).status,'needsReview');assert.equal(c.runView(run,[]).reason,'deleted');
  assert.equal(c.runView(run,[{id:'x',undone:true}]).status,'needsReview');
  assert.equal(c.runView({...run,checkedAt:'t'},[{id:'x'}]).status,'checked');
  assert.equal(c.runView(undefined).status,'upcoming');
  const skipped={runs:{'2026-11':{status:'skipped'}},applied:[]};c.syncApplied(skipped);assert.deepEqual(skipped.applied,['2026-11']);
});
test('R3：補說明紀錄讓 scheduleGaps 不再報缺',()=>{
  const rule={id:'rec_1',code:'LOANX',applied:['2026-11']},base=[{id:'a',createdAt:'2026-11-06T00:00:00Z',changes:[]}];
  assert.equal(core.scheduleGaps({recurring:[rule],audit:base}).length,1);
  const note={id:'n',type:'note',summary:{scheduleId:'rec_1',dueDate:'2026-11-26',cls:'貸款',auto:true}};
  assert.equal(core.scheduleGaps({recurring:[rule],audit:[...base,note]}).length,0);
  assert.equal(core.auditFilterMatch(note,'auto'),true);assert.equal(core.auditCategory(note),'cash');
});

test('扣款帳戶：定期定額同步從現金扣款，另寫一筆連結紀錄；刪除主紀錄時一併還原',()=>{
  const row={_id:'A',code:'AAA',name:'測試',cls:'台股',shares:10,prin:1000,avg:100,price:100,fx:1,lastUp:'2026-10'};
  const cash={_id:'C',code:'BANK',name:'扣款帳戶',cls:'現金',shares:50000,prin:50000,price:1,avg:1,fx:1};
  const ctx=scheduleSandbox({rows:[row,cash],dca:[{code:'AAA',amt:1000,day:16,auto:true,start:'2026-11',fee:0,from:'BANK',applied:[]}]});
  assert.equal(ctx.applyDueDCA(),1);
  let s=ctx.state();const main=s.audit.find(a=>a.scheduleType==='dca'),debit=s.audit.find(a=>a.linkedTo===main.id);
  assert.equal(s.data.find(r=>r._id==='C').shares,49000);assert.equal(s.data.find(r=>r._id==='A').shares,20);
  assert.equal(debit.changes.length,1);assert.equal(debit.debit,1000);assert.equal(core.auditCategory(debit),'cash');
  assert.equal(s.dca[0].runs['2026-11'].auditId,main.id);
  assert.equal(ctx.applyDueDCA(),0,'不重複扣款');
  assert.equal(ctx.revertDebit(main.id),'');
  s=ctx.state();assert.equal(s.data.find(r=>r._id==='C').shares,50000);
  assert.ok(s.audit.some(e=>e.refundOf===debit.id));ctx.revertDebit(main.id);assert.equal(ctx.state().data.find(r=>r._id==='C').shares,50000,'不重複退回');
});

test('扣款帳戶：貸款還本只扣實際還掉的本金；找不到帳戶時待確認、不動貸款',()=>{
  const cash={_id:'C',code:'BANK',name:'扣款帳戶',cls:'現金',shares:20000,prin:20000,price:1,avg:1,fx:1};
  const ctx=scheduleSandbox({rows:[{...loanRow,shares:-3000,prin:-3000},cash],recurring:[{...loanRule,from:'BANK',applied:['2026-10']}]});
  assert.equal(ctx.applyDueRecurring(),1);
  const s=ctx.state();
  assert.equal(s.data[0].shares,0);assert.equal(s.data[1].shares,17000);
  const missing=scheduleSandbox({rows:[{...loanRow}],recurring:[{...loanRule,from:'NOPE',applied:['2026-10']}]});
  assert.equal(missing.applyDueRecurring(),0);
  assert.equal(missing.state().recurring[0].runs['2026-11'].reason,'noSource');
  assert.equal(missing.state().data[0].shares,-100000);
});

test('成交日延後：美股預設晚 1 天才到期，交易日期記成交日，扣款紀錄維持扣款日',()=>{
  const us={_id:'U',code:'VOO',name:'VOO',cls:'美股',shares:1,prin:16000,avg:500,price:500,fx:32,lastUp:'2026-10'};
  const cash={_id:'C',code:'BANK',name:'扣款帳戶',cls:'現金',shares:50000,prin:50000,price:1,avg:1,fx:1};
  const plan=()=>[{code:'VOO',amt:16000,day:16,auto:true,start:'2026-11',fee:0,from:'BANK',applied:[]}];
  const early=scheduleSandbox({rows:[{...us},{...cash}],dca:plan(),today:'2026-11-16'});
  assert.equal(early.applyDueDCA(),0,'台灣 16 號美股還沒成交');
  const ctx=scheduleSandbox({rows:[{...us},{...cash}],dca:plan(),today:'2026-11-17'});
  assert.equal(ctx.applyDueDCA(),1);
  const s=ctx.state(),main=s.audit.find(a=>a.scheduleType==='dca'),debit=s.audit.find(a=>a.scheduleType==='debit');
  assert.equal(main.input.tradeDate,'2026-11-17');assert.equal(main.dueDate,'2026-11-17');
  assert.equal(debit.tradeDate,'2026-11-16');
  const tw=scheduleSandbox({rows:[{_id:'A',code:'AAA',name:'測試',cls:'台股',shares:10,prin:1000,avg:100,price:100,fx:1}],dca:[{code:'AAA',amt:1000,day:16,auto:true,start:'2026-11',applied:[]}],today:'2026-11-16'});
  assert.equal(tw.applyDueDCA(),1,'台股當天');
  const manual=scheduleSandbox({rows:[{...us}],dca:[{...plan()[0],from:undefined,lag:0}],today:'2026-11-16'});
  assert.equal(manual.applyDueDCA(),1,'手動設定 0 天時當天記錄');
  const monthEnd=scheduleSandbox({rows:[{...us}],dca:[{...plan()[0],from:undefined,day:31}],today:'2026-12-01'});
  assert.equal(monthEnd.applyDueDCA(),1);assert.equal(monthEnd.state().audit[0].input.tradeDate,'2026-12-01');assert.ok(monthEnd.state().dca[0].runs['2026-11'],'仍算 11 月那期');
});

test('同代碼的現金部位：以 fromId／targetId 辨識，扣到選的那個帳戶',()=>{
  const a={_id:'C1',code:'TWD',name:'國泰',cls:'現金',shares:50000,prin:50000,price:1,avg:1,fx:1},b={_id:'C2',code:'TWD',name:'凱基',cls:'現金',shares:30000,prin:30000,price:1,avg:1,fx:1};
  const row={_id:'A',code:'AAA',name:'測試',cls:'台股',shares:10,prin:1000,avg:100,price:100,fx:1};
  const ctx=scheduleSandbox({rows:[row,a,b],dca:[{code:'AAA',amt:1000,day:16,auto:true,start:'2026-11',from:'TWD',fromId:'C2',applied:[]}],recurring:[{id:'r1',name:'房租',type:'expense',code:'TWD',targetId:'C2',amount:500,day:1,start:'2026-11',enabled:true}]});
  ctx.applyDueDCA();ctx.applyDueRecurring();
  const s=ctx.state();assert.equal(s.data.find(r=>r._id==='C1').shares,50000);assert.equal(s.data.find(r=>r._id==='C2').shares,28500);
  const gone=scheduleSandbox({rows:[row,a],dca:[{code:'AAA',amt:1000,day:16,auto:true,start:'2026-11',from:'TWD',fromId:'C2',applied:[]}]});
  assert.equal(gone.applyDueDCA(),0,'選的帳戶不在了不會改扣同代碼的另一個');assert.equal(gone.state().dca[0].runs['2026-11'].reason,'noSource');
});
