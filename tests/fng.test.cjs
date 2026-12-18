// 2026-12-20 散戶＝CNN 恐懼與貪婪：response parsing (previous_close, the moving session point), saved values, US trading days,
// and the page's order — its own fetch, then the market service, then saved values (沿用), then the fixed value.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../allocation-core.js'),M=require('../market-core.js');
const at=d=>Date.parse(d+'T00:00:00Z');
// A response as CNN sends it: daily points at 00:00 UTC, the latest one at the current time, timestamp and previous_close on top.
const body=({ts,prev,points})=>({fear_and_greed:{score:points.at(-1)[1],timestamp:ts,previous_close:prev},fear_and_greed_historical:{timestamp:Date.parse(ts),score:points.at(-1)[1],data:points.map(([x,y])=>({x:typeof x==='number'?x:at(x),y}))}});
// Friday 12/18 evening in New York: the session is 12/18, previous_close is Thursday 12/17's close.
const friday=body({ts:'2026-12-18T23:59:57+00:00',prev:22.06,points:[['2026-12-14',24.2],['2026-12-15',22.5],['2026-12-16',27.4],['2026-12-17',27.1],[at('2026-12-18')+20*3600e3,25.3]]});

test('US trading days: weekends and NYSE holidays',()=>{
 assert.equal(A.usTradingDayBefore('2026-12-21'),'2026-12-18','Monday → Friday');
 assert.equal(A.usTradingDayBefore('2026-12-20'),'2026-12-18','Sunday → Friday');
 assert.equal(A.usTradingDayBefore('2026-12-28'),'2026-12-24','Christmas (Friday) is skipped');
 assert.equal(A.usTradingDayBefore('2026-04-06'),'2026-04-02','Good Friday is skipped');
 assert.equal(A.usTradingDayBefore('2026-07-06'),'2026-07-02','July 4 on a Saturday closes Friday 7/3');
 assert.equal(A.isUsTradingDay('2027-12-31'),true,'New Year on a Saturday does not close the Friday before');
 assert.equal(A.usDate('2026-12-18T23:59:57+00:00'),'2026-12-18','read in New York time');
 assert.equal(A.usDate(Date.parse('2026-07-01T03:30:00Z')),'2026-06-30','daylight saving: UTC−4');
 assert.equal(A.usSession('2026-12-19T15:00:00Z'),'2026-12-18','a Saturday timestamp belongs to Friday');
});

test('previous_close replaces the array value of the trading day before the session',()=>{
 const p=A.parseFearGreed(friday);
 assert.equal(p.session,'2026-12-18');assert.deepEqual(p.close,['2026-12-17',22.06]);
 assert.deepEqual(p.rows,[['2026-12-14',24.2],['2026-12-15',22.5],['2026-12-16',27.4],['2026-12-17',22.06]],'12/17 from previous_close, not the array (27.1)');
});

test('the session point (still moving) is not stored as a close',()=>{
 const p=A.parseFearGreed(friday);
 assert.equal(p.rows.some(r=>r[0]>='2026-12-18'),false,'neither the 12/18 midnight point nor the intraday one');
 // A midnight point for the session itself is dropped too.
 const q=A.parseFearGreed(body({ts:'2026-12-18T19:00:00+00:00',prev:22.06,points:[['2026-12-17',27.1],['2026-12-18',30.2]]}));
 assert.deepEqual(q.rows,[['2026-12-17',22.06]]);
 // Without a timestamp the array's last day counts as the session.
 const r=A.parseFearGreed({fear_and_greed_historical:{data:[{x:at('2026-12-16'),y:27.4},{x:at('2026-12-17'),y:27.1}]}});
 assert.deepEqual([r.session,r.rows],['2026-12-17',[['2026-12-16',27.4]]]);
 assert.throws(()=>A.parseFearGreed({}),/沒有恐懼與貪婪指數/);
 assert.throws(()=>A.parseFearGreed({fear_and_greed_historical:{data:[{x:at('2026-12-16'),y:'bad'},{x:at('2026-12-17'),y:120}]}}),/沒有/);
});

test('across a weekend: Monday’s session gives Friday’s close; Taiwan Monday uses Friday',()=>{
 const mon=A.parseFearGreed(body({ts:'2026-12-21T15:30:00+00:00',prev:21.4,points:[['2026-12-17',27.1],['2026-12-18',26.9],[at('2026-12-21')+15*3600e3,23]]}));
 assert.deepEqual(mon.close,['2026-12-18',21.4]);assert.deepEqual(mon.rows.at(-1),['2026-12-18',21.4]);
 const sat=A.parseFearGreed(body({ts:'2026-12-19T15:00:00+00:00',prev:22.06,points:[['2026-12-17',27.1],['2026-12-18',26.9]]}));
 assert.deepEqual([sat.session,sat.close],['2026-12-18',['2026-12-17',22.06]],'a weekend timestamp: previous_close is Thursday’s');
 const rows=A.mergeFearGreed(A.parseFearGreed(friday).rows,mon);
 const r=A.compute({date:'2026-12-21',fng:rows});
 assert.deepEqual([r.inputs.fngWant,r.inputs.fngDate,r.temps.retail.value,r.temps.retail.source],['2026-12-18','2026-12-18',21.4,'data']);
 // Saturday and Sunday in Taiwan also use Friday.
 assert.equal(A.compute({date:'2026-12-20',fng:rows}).inputs.fngDate,'2026-12-18');
});

test('saved values: previous_close wins its day, the array never overwrites a saved day',()=>{
 const saved=[['2026-12-15',22.5],['2026-12-16',23.1]];   // 12/16 saved from an earlier previous_close
 const merged=A.mergeFearGreed(saved,A.parseFearGreed(friday));
 assert.deepEqual(merged,[['2026-12-14',24.2],['2026-12-15',22.5],['2026-12-16',23.1],['2026-12-17',22.06]]);
 const again=A.mergeFearGreed([...merged.slice(0,-1),['2026-12-17',27.1]],A.parseFearGreed(friday));
 assert.equal(again.at(-1)[1],22.06,'previous_close replaces a saved array value of its day');
 assert.equal(A.mergeFearGreed(Array.from({length:200},(_,i)=>[new Date(at('2026-01-01')+i*864e5).toISOString().slice(0,10),50]),{rows:[]}).length,A.FNG_KEEP);
});

test('compute: the day it needs is data, an earlier saved day is 沿用 (prev), none is fixed',()=>{
 const fng=[['2026-12-16',23.1],['2026-12-17',22.06]];
 const d=A.compute({date:'2026-12-18',fng});
 assert.deepEqual([d.temps.retail.value,d.temps.retail.source,d.inputs.fngWant],[22.06,'data','2026-12-17']);
 const p=A.compute({date:'2026-12-21',fng});
 assert.deepEqual([p.temps.retail.value,p.temps.retail.source,p.inputs.fngDate,p.inputs.fngWant],[22.06,'prev','2026-12-17','2026-12-18']);
 assert.equal(p.temps.retail.note,'缺 12/18 收盤值，沿用 12/17 的值');
 assert.ok(A.FALLBACK_SOURCES.includes('prev'),'counts as a fallback for 可信度');
 const f=A.compute({date:'2026-12-28',fng});   // 11 days after 12/17 > FNG_MAX_AGE
 assert.deepEqual([f.temps.retail.value,f.temps.retail.source],[33,'fixed']);
 assert.equal(A.compute({date:'2026-12-21',fng,overrides:{inputs:{fng:40}}}).temps.retail.source,'manual');
});

/* ---------- the page (allocation.js) in a sandbox: fetch, the service cache and localStorage are stubs ---------- */
function page({fetch,market,saved}){
 const store=new Map(saved?[['portfolio_fng',JSON.stringify(saved)]]:[]);
 const ctx=vm.createContext({AllocCore:A,MarketCore:M,console,setTimeout,clearTimeout,AbortController,Date,Intl,
  localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},
  fetch,marketSettings:M.defaults(),marketCache:market?{api:1,history:{},errors:[],market}:null});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..','allocation.js'),'utf8'),ctx);
 return {ctx,store,run:code=>vm.runInContext(code,ctx)};
}
const ok=j=>async()=>({ok:true,status:200,json:async()=>j});
const refused=async()=>({ok:false,status:418,json:async()=>{throw Error('x');}});
const retail=(pg,date)=>pg.run(`(()=>{const r=allocComputeAt(${JSON.stringify(date)});return {v:r.temps.retail.value,src:r.temps.retail.source,date:r.inputs.fngDate,want:r.inputs.fngWant,why:allocFngWhy(r.inputs.fngWant)};})()`);
// The service's series from the old array (no previous_close, so 12/17 is 27.1); it ran Saturday, so 12/18 is still its session.
const service=(extra={})=>({updatedAt:'2026-12-19T13:00:00Z',fearGreed:[['2026-12-16',27.4],['2026-12-17',27.1],['2026-12-18',26.9]],errors:[],...extra});

test('order (a): the page’s own fetch wins over the service, and its values are saved on this device',async()=>{
 const pg=page({fetch:ok(friday),market:service()});
 const res=await pg.run('fngFetch(true)');assert.deepEqual({...res},{ok:true,error:''});
 assert.deepEqual({...retail(pg,'2026-12-18')},{v:22.06,src:'data',date:'2026-12-17',want:'2026-12-17',why:''});
 const saved=JSON.parse(pg.store.get('portfolio_fng'));
 assert.deepEqual(saved.rows.at(-1),['2026-12-17',22.06]);assert.equal(saved.session,'2026-12-18');assert.equal(saved.error,'');
 assert.equal(await pg.run('fngFetch()'),null,'within an hour it does not fetch again');
});

test('order (b): when the page cannot fetch, the service’s series (its own session left out)',async()=>{
 const pg=page({fetch:refused,market:service()});
 assert.deepEqual({...await pg.run('fngFetch(true)')},{ok:false,error:'HTTP 418'});
 assert.deepEqual({...retail(pg,'2026-12-18')},{v:27.1,src:'data',date:'2026-12-17',want:'2026-12-17',why:'（網頁直接抓取失敗：HTTP 418）'});
 assert.equal(pg.run('allocFngRows().some(r=>r[0]==="2026-12-18")'),false,'the service’s 12/18 point was still moving when it ran');
});

test('order (c): both fail → the saved day before, 沿用 with the dates and both reasons',async()=>{
 const saved={rows:[['2026-12-16',23.1],['2026-12-17',22.06]],at:null,okAt:'2026-12-18T02:00:00Z',error:'',session:'2026-12-18'};
 const pg=page({fetch:async()=>{throw TypeError('Failed to fetch');},market:service({fearGreed:[],errors:[{source:'cnn',error:'CNN 恐懼與貪婪指數 HTTP 418'}]}),saved});
 assert.deepEqual({...await pg.run('fngFetch(true)')},{ok:false,error:'無法連線'});
 const r=retail(pg,'2026-12-21');
 assert.deepEqual([r.v,r.src,r.date,r.want],[22.06,'prev','2026-12-17','2026-12-18']);
 assert.equal(r.why,'（網頁直接抓取失敗：無法連線；市場服務回報：CNN 恐懼與貪婪指數 HTTP 418）');
 assert.deepEqual(JSON.parse(pg.store.get('portfolio_fng')).rows,saved.rows,'a failed fetch keeps the saved values');
 // The page fetched fine but CNN has not published the close yet (the day is still CNN’s session).
 const early=page({fetch:ok(friday),saved:{rows:[]}});await early.run('fngFetch(true)');
 const e=retail(early,'2026-12-19');
 assert.deepEqual([e.src,e.date,e.want],['prev','2026-12-17','2026-12-18']);assert.match(e.why,/CNN 還沒公布 12\/18 的收盤值/);
});

test('order (d): nothing within FNG_MAX_AGE days → the fixed value 33',async()=>{
 const pg=page({fetch:refused,market:service({fearGreed:[]}),saved:{rows:[['2026-12-01',40]]}});
 await pg.run('fngFetch(true)');
 assert.deepEqual([retail(pg,'2026-12-21').v,retail(pg,'2026-12-21').src],[33,'fixed']);
});
