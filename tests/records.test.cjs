const test=require('node:test'),assert=require('node:assert/strict'),c=require('../portfolio-core.js');
const base={_id:'a',code:'AAA',name:'股票',cls:'台股',shares:100,price:100,fx:1,prin:5000,avg:50,note:''};
const cash={_id:'c',code:'CASH',name:'現金',cls:'現金',shares:1000,price:1,fx:1,prin:1000,avg:1,note:''};
function add(state,log,shares,price,date,id){const input={kind:'trade',direction:'buy',shares,price,fee:10,fx:1,fixed:false,tradeDate:date};const t=c.trade(state,input),after={...state,...t.result,lastUp:date.slice(0,7)};return {state:after,log:[...log,{id:id||'t'+log.length,createdAt:date+'T01:00:00Z',label:'加碼',input:{...input,...t},changes:c.changes([state],[after])}]};}
function edit(state,patch,label,at){const after={...state,...patch};return {after,entry:{id:'e'+at,createdAt:at,label,changes:c.changes([state],[after])}};}

test('同一天同部位的餘額更新合併成一筆；改回原值整筆消失',()=>{
  const a=edit(cash,{shares:1200,prin:1200},'加碼／餘額更新','2026-12-01T01:00:00Z');
  let log=c.mergeAudit([],a.entry);
  const b=edit(a.after,{shares:1500,prin:1500},'加碼／餘額更新','2026-12-01T05:00:00Z');
  log=c.mergeAudit(log,b.entry);
  assert.equal(log.length,1);assert.equal(log[0].changes[0].before.shares,1000);assert.equal(log[0].changes[0].after.shares,1500);assert.equal(log[0].mergedCount,2);
  const back=edit(b.after,{shares:1000,prin:1000},'加碼／餘額更新','2026-12-01T06:00:00Z');
  assert.equal(c.mergeAudit(log,back.entry).length,0);
});
test('不同天、或中間有交易，不合併',()=>{
  const a=edit(cash,{shares:1200},'加碼／餘額更新','2026-12-01T01:00:00Z'),b=edit(a.after,{shares:1300},'加碼／餘額更新','2026-12-02T01:00:00Z');
  assert.equal(c.mergeAudit(c.mergeAudit([],a.entry),b.entry).length,2);
  const t=add(base,[],10,100,'2026-12-01'),n=edit(t.state,{note:'x'},'編輯部位','2026-12-01T03:00:00Z'),m=edit(n.after,{note:'y'},'編輯部位','2026-12-01T04:00:00Z');
  const log=c.mergeAudit(c.mergeAudit(t.log,n.entry),m.entry);
  assert.equal(log.length,2,'交易後的兩筆編輯合併，但交易本身不動');assert.equal(log[1].changes[0].after.note,'y');
});
test('扣款狀態切過去又切回：整筆消失，且被辨識為狀態標記',()=>{
  const a=edit({...base,lastUp:'2026-11'},{lastUp:'2026-12'},'扣款狀態更新','2026-12-01T01:00:00Z');
  assert.equal(c.statusOnly(a.entry),true);
  const b=edit(a.after,{lastUp:'2026-11'},'扣款狀態更新','2026-12-01T01:01:00Z');
  assert.equal(c.mergeAudit(c.mergeAudit([],a.entry),b.entry).length,0);
});
test('刪除中間的交易：後續重算、只留一筆灰色摘要，摘要不參與重算',()=>{
  const a=add(base,[],100,100,'2026-10-01'),b=add(a.state,a.log,50,90,'2026-10-02'),x=add(b.state,b.log,10,80,'2026-10-03');
  const r=c.removeEntry([x.state],x.log,1,{now:'2026-12-01T00:00:00Z'});
  assert.equal(r.rows[0].shares,210);assert.equal(r.rows[0].prin,base.prin+10010+810);
  const del=r.audit.filter(e=>e.type==='deleted');
  assert.equal(del.length,1);assert.deepEqual([del[0].summary.side,del[0].summary.code,del[0].summary.shares,del[0].tradeDate],['buy','AAA',50,'2026-10-02']);
  assert.equal(r.audit.some(e=>e.id==='t1'||e.undoOf==='t1'),false);
  assert.equal(c.auditCategory(del[0]),'trade');assert.equal(c.auditFilterMatch(del[0],'auto'),false);
  c.validate({live:r.rows,audit:r.audit});
  const later=r.audit.findIndex(e=>e.id==='t2'),u=c.revise(r.rows,r.audit,later);
  assert.equal(u.rows[0].shares,200);
  const first=r.audit.findIndex(e=>e.id==='t0'),again=c.removeEntry(r.rows,r.audit,first);
  assert.equal(again.rows[0].shares,110);assert.equal(again.audit.filter(e=>e.type==='deleted').length,2);
});
test('非交易：還原到修改前不留摘要；只刪紀錄保留數字，但之後有紀錄時不允許',()=>{
  const a=edit(cash,{shares:1200,prin:1200},'加碼／餘額更新','2026-12-01T01:00:00Z');
  const log=[a.entry];
  const undo=c.removeEntry([a.after],log,0);
  assert.equal(undo.rows[0].shares,1000);assert.equal(undo.audit.some(e=>e.type==='deleted'),false);
  const keep=c.removeEntry([a.after],log,0,{keepNumbers:true});
  assert.equal(keep.rows[0].shares,1200);assert.equal(keep.audit.filter(e=>!e.checkpoint).length,0);
  const b=edit(a.after,{shares:1300,prin:1300},'加碼／餘額更新','2026-12-02T01:00:00Z');
  assert.equal(c.canDropRecordOnly([a.entry,b.entry],0),false);
  assert.throws(()=>c.removeEntry([b.after],[a.entry,b.entry],0,{keepNumbers:true}),/只能還原/);
});
test('刪除自動定期定額：摘要帶自動標記，不被當成缺紀錄',()=>{
  const a=add(base,[],10,100,'2026-11-16','auto1');a.log[0].auto=true;a.log[0].scheduleType='dca';a.log[0].scheduleId='dca:AAA';a.log[0].dueDate='2026-11-16';a.log[0].input.source='定期定額自動記錄';
  const r=c.removeEntry([a.state],a.log,0);
  const del=r.audit.find(e=>e.type==='deleted');
  assert.equal(c.auditFilterMatch(del,'auto'),true);
  assert.deepEqual(c.scheduleGaps({dca:[{code:'AAA',applied:['2026-11']}],audit:[...r.audit,{id:'z',createdAt:'2026-11-01T00:00:00Z',changes:[]}]}),[]);
});
test('壓平：移除編輯紀錄但數字不變；夾在交易之間改股數的保留；之後撤銷交易仍正確',()=>{
  const n1=edit(base,{note:'a'},'編輯部位','2026-10-01T00:00:00Z');n1.entry.id='n1';
  const t=add(n1.after,[n1.entry],10,100,'2026-10-02','t1');
  const mid=edit(t.state,{shares:t.state.shares+5,prin:t.state.prin+500},'編輯部位','2026-10-03T00:00:00Z');mid.entry.id='mid';
  const t2=add(mid.after,[...t.log,mid.entry],10,100,'2026-10-04','t2');
  const tail=edit(t2.state,{note:'z'},'編輯部位','2026-10-05T00:00:00Z');tail.entry.id='tail';
  const st=edit(tail.after,{lastUp:'2026-12'},'扣款狀態更新','2026-12-01T00:00:00Z');st.entry.id='st';
  const log=[...t2.log,tail.entry,st.entry],rows=[st.after];
  const r=c.flattenEdits(rows,log);
  assert.equal(r.removed,3);assert.equal(r.kept,1);
  assert.deepEqual(r.audit.filter(e=>!e.checkpoint).map(e=>e.id),['t1','mid','t2']);
  const idx=r.audit.findIndex(e=>e.id==='t2'),u=c.revise(rows,r.audit,idx);
  assert.equal(u.rows[0].shares,st.after.shares-10);assert.equal(u.rows[0].note,'z');
  const first=r.audit.findIndex(e=>e.id==='t1'),u1=c.revise(rows,r.audit,first),ref=c.revise(rows,log,log.findIndex(e=>e.id==='t1'));
  assert.equal(u1.rows[0].shares,ref.rows[0].shares,'壓平前後撤銷結果一致');assert.equal(u1.rows[0].prin,ref.rows[0].prin);
  const ref2=c.revise(rows,log,log.findIndex(e=>e.id==='t2'));assert.equal(u.rows[0].prin,ref2.rows[0].prin);
});
test('壓平：沒有交易的現金部位整串清掉，之後仍可新增並撤銷',()=>{
  const a=edit(cash,{shares:1200,prin:1200},'加碼／餘額更新','2026-11-01T00:00:00Z'),b=edit(a.after,{shares:1300,prin:1300},'加碼／餘額更新','2026-11-02T00:00:00Z');
  const r=c.flattenEdits([b.after],[a.entry,b.entry]);
  assert.equal(r.removed,2);assert.equal(r.audit.filter(e=>!e.checkpoint).length,0);
  const n=edit(b.after,{shares:1400,prin:1400},'加碼／餘額更新','2026-12-01T00:00:00Z'),u=c.revise([n.after],[...r.audit,n.entry],r.audit.length);
  assert.equal(u.rows[0].shares,1300);
  assert.equal(c.flattenEdits([b.after],[a.entry,b.entry],e=>c.auditCategory(e)==='edit').removed,0,'可用篩選限定範圍');
});
