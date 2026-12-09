const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../allocation-core.js'),M=require('../market-core.js');
const day=i=>new Date(Date.UTC(2026,0,5)+i*864e5).toISOString().slice(0,10);
const series=vals=>vals.map((v,i)=>[day(i),v]);
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} ≈ ${b}`);

test('defaults validate, carry the agreed parameters and no codes',()=>{
 const d=A.defaults();A.validate(d);
 assert.deepEqual(d.params,{posDays:14,volK:76,volC:-3.5,volDays:20,socialA:null,socialB:null,socialFixed:23.8,retail:30.8,foreign:51.1,retailA:null,retailB:null,foreignA:null,foreignB:null});
 assert.deepEqual(d.log,[]);
 assert.doesNotThrow(()=>A.validate(undefined));
});
test('holding = 100 − mean ÷ 2, bands follow the formula edges',()=>{
 near(A.holdingOf({retail:46.5,foreign:42.2,position:77,social:54.5,volume:68.2}),100-288.4/5/2);
 assert.equal(A.holdingOf({retail:1,foreign:2,position:3,social:4}),null);
 assert.equal(A.holdingOf({retail:0,foreign:0,position:0,social:0,volume:0}),100);
 assert.equal(A.holdingOf({retail:100,foreign:100,position:100,social:100,volume:100}),50);
 assert.deepEqual(A.band(85).equity,[85,100]);assert.deepEqual(A.band(84.9).equity,[70,85]);
 assert.deepEqual(A.band(70).equity,[70,85]);assert.deepEqual(A.band(65).equity,[60,70]);assert.deepEqual(A.band(50).equity,[50,60]);
});
test('position uses the last N closes including today; volume uses N-day average including today',()=>{
 const closes=[10,12,11,15,14,13,20,18,17,16,19,21,22,25,23];   // 15 days
 const amounts=Array.from({length:25},(_,i)=>100+i);
 const r=A.compute({index:series(closes),amount:series(amounts).slice(-25)});
 // index dates end at day 14, amount dates at day 24 → latest date is day 24 with no close.
 assert.equal(r.date,day(24));assert.equal(r.temps.position,null);assert.ok(r.missing.includes('position'));
 const r2=A.compute({index:series(closes),amount:series(amounts),date:day(14)});
 const w=closes.slice(-14),hi=Math.max(...w),lo=Math.min(...w);
 near(r2.temps.position.value,(23-lo)/(hi-lo)*100);
 assert.equal(r2.inputs.hi,25);assert.equal(r2.inputs.lo,11);
 assert.equal(r2.temps.volume,null,'only 15 amount days before day 15 → not enough for 20');
 const r3=A.compute({index:series(closes),amount:series(amounts),date:day(24),overrides:{inputs:{close:24}}});
 assert.equal(r3.sources.close,'manual');assert.ok(r3.temps.position,'manual close on a day without index data still uses the 13 days before');
 const avg=amounts.slice(5,25).reduce((a,b)=>a+b,0)/20;
 near(r3.temps.volume.value,Math.max(0,Math.min(100,76*124/avg-3.5)));
});
test('position: flat range is 50, parameters are adjustable, results clamp to 0–100',()=>{
 const flat=A.compute({index:series(Array(14).fill(10)),date:day(13)});
 assert.equal(flat.temps.position.value,50);
 const short=A.compute({index:series([1,2,3,4,5]),date:day(4),params:{posDays:5}});
 assert.equal(short.temps.position.value,100);
 const notEnough=A.compute({index:series([1,2,3,4,5]),date:day(4)});
 assert.equal(notEnough.temps.position,null);
 const hot=A.compute({amount:series([...Array(19).fill(100),500]),date:day(19)});
 assert.equal(hot.temps.volume.value,100);
 const cold=A.compute({amount:series([...Array(19).fill(100),1]),date:day(19)});
 assert.equal(cold.temps.volume.value,0);
 const k=A.compute({amount:series(Array(5).fill(100)),date:day(4),params:{volDays:5,volK:50,volC:10}});
 near(k.temps.volume.value,60);
});
test('social: fixed until calibrated, then a − b × VIX (last US close before the Taiwan date)',()=>{
 const vix=[[day(0),20],[day(2),25],[day(5),30]];
 assert.deepEqual(A.compute({vix,date:day(3)}).temps.social,{value:23.8,source:'fixed'});
 const c=A.compute({vix,date:day(3),params:{socialA:100,socialB:3}});
 near(c.temps.social.value,25);assert.equal(c.inputs.vix,25);assert.equal(c.inputs.vixDate,day(2));assert.equal(c.temps.social.source,'vix');
 assert.equal(A.compute({vix,date:day(3),params:{socialA:10,socialB:3}}).temps.social.value,0);
 assert.equal(A.compute({vix,date:day(5),params:{socialA:100,socialB:3}}).inputs.vix,25,'the same-day US close is not known yet in Taiwan');
 const m=A.compute({vix,date:day(3),params:{socialA:100,socialB:3},overrides:{inputs:{vix:10}}});
 near(m.temps.social.value,70);assert.equal(m.sources.vix,'manual');
 const noVix=A.compute({date:day(3),params:{socialA:100,socialB:3}});
 assert.equal(noVix.temps.social.source,'fixed');assert.ok(noVix.temps.social.note);
});
test('temperature overrides win and every key reports its source',()=>{
 const r=A.compute({date:day(0),overrides:{temps:{position:47.6,volume:120}}});
 assert.deepEqual(r.temps.position,{value:47.6,source:'manual'});
 assert.equal(r.temps.volume.value,100);
 assert.equal(r.temps.retail.source,'fixed');assert.equal(r.temps.foreign.value,51.1);
 near(r.holding,100-(30.8+51.1+47.6+23.8+100)/5/2);
});
test('parseFmtqik reads one or two pasted months, ROC dates and comma numbers',()=>{
 const mk=(m,rows)=>JSON.stringify({stat:'OK',fields:['日期','成交股數','成交金額','成交筆數','發行量加權股價指數','漲跌點數'],data:rows.map(([d,a,x])=>[`115/${m}/${d}`,'1,000',a,'10',x,'0.00'])});
 const text=mk('11',[['28','900,000,000','30,000.50']])+'\n\n'+mk('12',[['01','1,000,000,000','30,100.00'],['02','1,100,000,000','30,050.25']]);
 const p=A.parseFmtqik(text);
 assert.deepEqual(p.months,['2026-11','2026-12']);
 assert.deepEqual(p.rows,[['2026-11-28',9e8,30000.5],['2026-12-01',1e9,30100],['2026-12-02',1.1e9,30050.25]]);
 assert.deepEqual(A.parseFmtqik(JSON.parse(mk('12',[['03','5','6']]))).rows,[['2026-12-03',5,6]]);
 assert.throws(()=>A.parseFmtqik('{"stat":"很抱歉，沒有符合條件的資料!"}'),/找不到/);
 assert.throws(()=>A.parseFmtqik('not json'),/找不到/);
 const merged=A.mergeRows([['2026-12-01',1],['2026-12-02',2]],[['2026-12-02',3,9]]);
 assert.deepEqual(merged,[['2026-12-01',1],['2026-12-02',3]]);
});
test('records, errors and statistics flag the item to fix first',()=>{
 const res=values=>({values,holding:A.holdingOf(values),inputs:{vix:20}});
 const app={retail:30,foreign:40,position:50,social:60,volume:70,holding:75};
 const a=A.makeRecord({at:'2026-12-04T21:00',date:'2026-12-04',app,result:res({retail:30,foreign:40,position:60,social:60,volume:70})});
 const b=A.makeRecord({at:'2026-12-08T21:00',date:'2026-12-08',app:{...app,holding:80},result:res({retail:30,foreign:40,position:44,social:60,volume:72})});
 assert.equal(a.inputs.vix,20);
 assert.deepEqual(A.errors(a),{retail:0,foreign:0,position:10,social:0,volume:0,holding:a.tool.holding-75});
 const s=A.stats([a,b]);
 assert.equal(s.n,2);assert.equal(s.worst,'position');near(s.per.position.mean,2);near(s.per.position.mae,8);
 assert.equal(s.over,1,'b is 80 vs about 74.8');near(s.holdingMax,b.tool.holding-80,1e-9);
 assert.throws(()=>A.makeRecord({at:'x',app:{...app,social:120},result:res(app)}),/0–100/);
 assert.deepEqual(A.stats([]).per.position,null);
});
test('fitSocial needs 5 records with VIX and recovers a line',()=>{
 const rec=(vix,social)=>({at:'t',app:{retail:0,foreign:0,position:0,social,volume:0,holding:100},tool:{retail:0,foreign:0,position:0,social:0,volume:0,holding:100},inputs:{vix}});
 const line=[15,18,20,24,30].map(v=>rec(v,130-4*v));
 assert.equal(A.fitSocial(line.slice(0,4)),null);
 const f=A.fitSocial(line);near(f.a,130,1e-9);near(f.b,4,1e-9);near(f.r2,1,1e-9);assert.equal(f.n,5);near(f.mae,0,1e-9);
 assert.equal(A.fitSocial([20,20,20,20,20].map(v=>rec(v,50))),null,'no VIX spread');
 assert.equal(A.fitSocial([...line.slice(0,4),{...rec(1,1),inputs:{vix:null}}]),null);
});
test('validate rejects bad parameters and records; normalize fills gaps',()=>{
 const d=A.defaults();
 for(const bad of [{...d,version:2},{...d,params:{...d.params,posDays:1}},{...d,params:{...d.params,posDays:14.5}},{...d,params:{...d.params,socialA:100}},{...d,params:{...d.params,retail:101}},{...d,log:'x'},{...d,log:[{at:'t'}]},{...d,log:Array(201).fill(null)}])
  assert.throws(()=>A.validate(bad));
 const n=A.normalize({version:1,params:{retail:40},log:[]});
 assert.equal(n.params.retail,40);assert.equal(n.params.posDays,14);
 assert.deepEqual(A.normalize(null),A.defaults());
});
test('market settings carry alloc through defaults, validate and normalize',()=>{
 const d=M.defaults();assert.deepEqual(d.alloc,A.defaults());M.validate(d);
 const kept=M.normalize({version:1,indexCode:'',extraWatch:[],alloc:{version:1,params:{...A.defaultParams(),retail:33},log:[]}});
 assert.equal(kept.alloc.params.retail,33);
 const old=M.normalize({version:1,indexCode:'',extraWatch:[]});
 assert.deepEqual(old.alloc,A.defaults(),'settings saved before the module get the defaults');
 assert.deepEqual(M.normalize({version:1,indexCode:'',extraWatch:[],alloc:{version:9}}).alloc,A.defaults(),'a broken section falls back without losing the rest');
 assert.throws(()=>M.validate({...M.defaults(),alloc:{version:1,params:{posDays:0},log:[]}}),/位階天數/);
});

test('外資／散戶 use a + b × the risk percentiles once fitted; otherwise the fixed values',()=>{
 const fixed=A.compute({date:day(0),raw:{foreign:80,retail:20}});
 assert.deepEqual([fixed.temps.foreign.source,fixed.temps.retail.source],['fixed','fixed']);assert.equal(fixed.inputs.foreignRaw,80);
 const fitted=A.compute({date:day(0),raw:{foreign:80,retail:20},params:{foreignA:10,foreignB:0.5,retailA:40,retailB:-1}});
 near(fitted.temps.foreign.value,50);near(fitted.temps.retail.value,20);assert.equal(fitted.temps.foreign.source,'data');
 const missing=A.compute({date:day(0),params:{foreignA:10,foreignB:0.5}});
 assert.equal(missing.temps.foreign.source,'fixed');assert.ok(missing.temps.foreign.note);
 assert.throws(()=>A.validateParams({...A.defaultParams(),retailA:1}),/散戶 a、b/);
 const rec=A.makeRecord({at:'t',app:{retail:1,foreign:2,position:3,social:4,volume:5,holding:90},result:fitted});
 assert.equal(rec.inputs.foreignRaw,80);assert.equal(rec.inputs.retailRaw,20);
});
test('fit works per item with its own sign; smoothing averages the days that exist',()=>{
 const rec=(x,y)=>({at:'t',app:{retail:0,foreign:y,position:0,social:0,volume:0,holding:100},tool:{retail:0,foreign:0,position:0,social:0,volume:0,holding:100},inputs:{foreignRaw:x}});
 const f=A.fit([10,20,30,40,50].map(x=>rec(x,5+0.8*x)),'foreign');near(f.a,5,1e-9);near(f.b,0.8,1e-9);assert.equal(f.key,'foreign');
 assert.equal(A.fitCount([rec(1,1),rec(2,2)],'foreign'),2);assert.equal(A.fit([rec(1,1)],'nope'),null);
 assert.deepEqual(A.smooth([40,null,50]),{value:45,n:2});assert.equal(A.smooth([null]),null);
 assert.equal(A.tempOf(80),40);assert.equal(A.tempOf(null),null);
});

test('settings saved by an older version (no 外資／散戶 a, b yet) still validate, sync and normalize',()=>{
 const old={version:1,params:{posDays:14,volK:76,volC:-3.5,volDays:20,socialA:null,socialB:null,socialFixed:23.8,retail:30.8,foreign:51.1},log:[]};
 assert.doesNotThrow(()=>A.validate(old));
 assert.deepEqual(A.normalize(old).params,A.defaultParams());
 assert.doesNotThrow(()=>M.validate({...M.defaults(),alloc:old}),'market settings from the cloud copy');
 assert.throws(()=>A.validate({...old,params:{...old.params,retailA:5}}),/散戶 a、b/,'half a pair is still refused');
 assert.throws(()=>A.validate({...old,params:{...old.params,posDays:'x'}}),/位階天數/);
});
