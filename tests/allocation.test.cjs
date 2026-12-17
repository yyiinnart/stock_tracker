const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../allocation-core.js'),M=require('../market-core.js');
const day=i=>new Date(Date.UTC(2026,0,5)+i*864e5).toISOString().slice(0,10);
const series=vals=>vals.map((v,i)=>[day(i),v]);
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} ≈ ${b}`);

test('defaults validate, carry the agreed parameters and no codes',()=>{
 const d=A.defaults();A.validate(d);
 assert.deepEqual(d.params,{posDays:13,posA:9.85,posB:77.74,volK:87.6,volC:-20.3,volDays:20,socialPosK:0.751,socialPosC:-0.6,foreignPosK:null,foreignPosC:null,foreignFx:true,fxDays:11,fxWithToday:true,foreignFxA:37.3,foreignFxB:14.7,socialA:null,socialB:null,socialFixed:46,retail:33,foreign:38,retailA:null,retailB:null,foreignA:null,foreignB:null,retailFng:true},/* 2026-12-11: 社交／外資 from 位階, 散戶 33 */'2026-12-10: fixed values from the owner\'s back-test');
 assert.deepEqual(d.log,[]);
 assert.equal(A.ACCURACY.n,4);assert.equal(A.ACCURACY.holdingMae,1.0);assert.equal(A.ACCURACY.inSample,true);/* 2026-12-11 new formula's back-test */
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
test('position: posA + posB × (close − 13-day low) ÷ (13-day high − low), today included (2026-12-17); volume: today ÷ the 20 days before',()=>{
 const closes=[10,12,11,15,14,13,20,18,17,16,19,21,22,25,23];   // 15 days
 const amounts=Array.from({length:25},(_,i)=>100+i);
 const r=A.compute({index:series(closes),amount:series(amounts).slice(-25)});
 // index dates end at day 14, amount dates at day 24. 2026-12-11: the default is the last day with both (day 14), no longer day 24 with no close.
 assert.equal(r.date,day(14));assert.equal(r.latest,day(14));assert.ok(r.temps.position);
 const r1=A.compute({index:series(closes),amount:series(amounts).slice(-25),date:day(24)});
 assert.equal(r1.temps.position,null);assert.ok(r1.missing.includes('position'),'a chosen day without a close still reports it missing');
 const r2=A.compute({index:series(closes),amount:series(amounts),date:day(14)});
 const w=closes.slice(-13),lo=Math.min(...w),hi=Math.max(...w);
 assert.deepEqual([r2.inputs.lo,r2.inputs.hi],[11,25]);near(r2.inputs.posRatio,(23-lo)/(hi-lo));
 near(r2.temps.position.value,9.85+77.74*(23-11)/(25-11));
 assert.equal(r2.temps.volume,null,'only 14 amount days before day 14 → not enough for 20');
 const r3=A.compute({index:series(closes),amount:series(amounts),date:day(24),overrides:{inputs:{close:24}}});
 assert.equal(r3.sources.close,'manual');assert.ok(r3.temps.position,'manual close on a day without index data still uses the 12 days before');
 const avg=amounts.slice(4,24).reduce((a,b)=>a+b,0)/20;   // the 20 days before day 24, today not included
 near(r3.inputs.avg,avg);near(r3.temps.volume.value,Math.max(0,Math.min(100,87.6*124/avg-20.3)));
 const r4=A.compute({amount:series(amounts.slice(0,20)),date:day(19)});assert.equal(r4.temps.volume,null,'19 days before day 19 → not enough');
 const r5=A.compute({amount:series(amounts.slice(0,21)),date:day(20)});near(r5.inputs.avg,amounts.slice(0,20).reduce((a,b)=>a+b,0)/20);
});
test('position: flat window sits in the middle, parameters are adjustable, results clamp to 0–100',()=>{
 const flat=A.compute({index:series(Array(13).fill(10)),date:day(12)});
 near(flat.temps.position.value,9.85+77.74*0.5);
 const short=A.compute({index:series([1,2,3,4,5]),date:day(4),params:{posDays:5,posA:50,posB:10}});
 near(short.temps.position.value,60);
 near(A.compute({index:series([...Array(12).fill(10),20]),date:day(12)}).temps.position.value,9.85+77.74);   // a 13-day high is posA + posB
 near(A.compute({index:series([...Array(12).fill(10),5]),date:day(12)}).temps.position.value,9.85);   // a 13-day low is posA
 const man=A.compute({index:series(Array(13).fill(10)),date:day(12),overrides:{inputs:{hi:20,lo:0}}});
 assert.deepEqual([man.sources.hi,man.sources.lo],['manual','manual']);near(man.temps.position.value,9.85+77.74*0.5);
 const notEnough=A.compute({index:series([1,2,3,4,5]),date:day(4)});
 assert.equal(notEnough.temps.position,null);
 assert.equal(A.compute({index:series([...Array(12).fill(10),20]),date:day(12),params:{posA:50,posB:100}}).temps.position.value,100,'clamped');
 const hot=A.compute({amount:series([...Array(20).fill(100),500]),date:day(20)});
 assert.equal(hot.temps.volume.value,100);
 const cold=A.compute({amount:series([...Array(20).fill(100),1]),date:day(20)});
 assert.equal(cold.temps.volume.value,0);
 const k=A.compute({amount:series(Array(6).fill(100)),date:day(5),params:{volDays:5,volK:50,volC:10}});
 near(k.temps.volume.value,60);
});
test('social: fixed until calibrated, then a − b × VIX (last US close before the Taiwan date)',()=>{
 // 2026-12-11: this is the older rule, used only when the 位階 approximation is switched off (socialPosK/C null).
 const L={socialPosK:null,socialPosC:null};
 const vix=[[day(0),20],[day(2),25],[day(5),30]];
 assert.deepEqual(A.compute({vix,date:day(3),params:L}).temps.social,{value:46,source:'fixed'});
 const c=A.compute({vix,date:day(3),params:{...L,socialA:100,socialB:3}});
 near(c.temps.social.value,25);assert.equal(c.inputs.vix,25);assert.equal(c.inputs.vixDate,day(2));assert.equal(c.temps.social.source,'vix');
 assert.equal(A.compute({vix,date:day(3),params:{...L,socialA:10,socialB:3}}).temps.social.value,0);
 assert.equal(A.compute({vix,date:day(5),params:{...L,socialA:100,socialB:3}}).inputs.vix,25,'the same-day US close is not known yet in Taiwan');
 const m=A.compute({vix,date:day(3),params:{...L,socialA:100,socialB:3},overrides:{inputs:{vix:10}}});
 near(m.temps.social.value,70);assert.equal(m.sources.vix,'manual');
 const noVix=A.compute({date:day(3),params:{...L,socialA:100,socialB:3}});
 assert.equal(noVix.temps.social.source,'fixed');assert.ok(noVix.temps.social.note);
});
test('temperature overrides win and every key reports its source',()=>{
 const r=A.compute({date:day(0),overrides:{temps:{position:47.6,volume:120}}});
 assert.deepEqual(r.temps.position,{value:47.6,source:'manual'});
 assert.equal(r.temps.volume.value,100);
 // 2026-12-11: 社交 follows the manual 位階 (approx); 散戶 fixed 33. 2026-12-17: 外資 without an FX rate is fixed 38.
 assert.equal(r.temps.retail.source,'fixed');assert.equal(r.temps.retail.value,33);
 near(r.temps.social.value,0.751*47.6-0.6);assert.equal(r.temps.social.source,'approx');assert.deepEqual([r.temps.foreign.value,r.temps.foreign.source],[38,'fixed']);
 near(r.holding,100-(33+38+47.6+(0.751*47.6-0.6)+100)/5/2);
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
 assert.equal(n.params.retail,40);assert.equal(n.params.posDays,13);
 // Saved before the 2026-12-10 formulas: untouched old defaults move to the new ones, tuned values stay.
 const old=A.normalize({version:1,params:{posDays:14,volK:76,volC:-3.5,volDays:20,retail:40},log:[]});
 assert.deepEqual([old.params.posDays,old.params.posA,old.params.posB,old.params.volK,old.params.volC],[13,9.85,77.74,87.6,-20.3]);
 // Saved with the 2026-12-10／12-11 defaults: they move to the 2026-12-17 formulas (位階 range, 量能, 外資 FX).
 const d1210=A.normalize({version:1,params:{posDays:13,posA:55.7,posB:29.4,volK:107.6,volC:-31,volDays:20,foreignPosK:-0.385,foreignPosC:64.3},log:[]}).params;
 assert.deepEqual([d1210.posA,d1210.posB,d1210.volK,d1210.volC,d1210.foreignPosK,d1210.foreignPosC,d1210.foreignFx],[9.85,77.74,87.6,-20.3,null,null,true]);
 const tuned=A.normalize({version:1,params:{posDays:10,volK:80,volC:-5},log:[]});assert.deepEqual([tuned.params.posDays,tuned.params.volK,tuned.params.volC],[10,80,-5]);
 const nowSaved=A.normalize({version:1,params:{...A.defaultParams(),posDays:14},log:[]});assert.equal(nowSaved.params.posDays,14,'new-format params are kept as saved');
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
 // 2026-12-11: older rule, used only when the 外資 位階 approximation is switched off (foreignPosK/C null).
 const L={foreignPosK:null,foreignPosC:null,foreignFx:false,retailFng:false};   // 2026-12-15: 散戶 off CNN too; 2026-12-17: 外資 off FX
 const fixed=A.compute({date:day(0),raw:{foreign:80,retail:20},params:L});
 assert.deepEqual([fixed.temps.foreign.source,fixed.temps.retail.source],['fixed','fixed']);assert.equal(fixed.inputs.foreignRaw,80);
 const fitted=A.compute({date:day(0),raw:{foreign:80,retail:20},params:{...L,foreignA:10,foreignB:0.5,retailA:40,retailB:-1}});
 near(fitted.temps.foreign.value,50);near(fitted.temps.retail.value,20);assert.equal(fitted.temps.foreign.source,'data');
 const missing=A.compute({date:day(0),params:{...L,foreignA:10,foreignB:0.5}});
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
 assert.deepEqual(A.normalize(old).params,{...A.defaultParams(),socialFixed:23.8,retail:30.8,foreign:51.1},'saved values are kept in the data (the page ignores them since 2026-12-10)');
 assert.doesNotThrow(()=>M.validate({...M.defaults(),alloc:old}),'market settings from the cloud copy');
 assert.throws(()=>A.validate({...old,params:{...old.params,retailA:5}}),/散戶 a、b/,'half a pair is still refused');
 assert.throws(()=>A.validate({...old,params:{...old.params,posDays:'x'}}),/位階天數/);
});
test('parseQuick: one pasted line → time and the six app readings (2026-12-10)',()=>{
 const now=new Date(2026,11,10,15,0);
 assert.deepEqual(A.parseQuick('12/10 14:05  29.0/53.4/28.1/21.1/35.7 → 83.3',now),{at:'2026-12-10T14:05',app:{retail:29,foreign:53.4,position:28.1,social:21.1,volume:35.7,holding:83.3}});
 assert.equal(A.parseQuick('2025-12-31 09:30 1 2 3 4 5 6',now).at,'2025-12-31T09:30');
 assert.equal(A.parseQuick('12/31 09:30 1/2/3/4/5 -> 6',new Date(2027,0,2)).at,'2026-12-31T09:30','a later month means last year');
 for(const bad of ['','12/10 29/53/28/21/35 → 83','12/10 14:05 1/2/3/4 → 5','12/10 14:05 1/2/3/4/5/6 → 7','12/10 14:05 101/2/3/4/5 → 6','13/10 14:05 1/2/3/4/5 → 6'])assert.equal(A.parseQuick(bad,now),null,bad);
});
// 2026-12-11: today's intraday index bar without today's turnover → the temperature stays on the last finished day.
test('defaults to the last day with both index and turnover',()=>{
 const days=Array.from({length:30},(_,i)=>new Date(Date.UTC(2026,0,1)+i*864e5).toISOString().slice(0,10));
 const index=days.map((d,i)=>[d,1000+i]),amount=days.slice(0,-1).map(d=>[d,1e11]);
 const r=A.compute({index,amount,params:A.defaultParams()});
 assert.equal(r.date,days.at(-2));assert.equal(r.missing.includes('volume'),false);assert.equal(r.latest,days.at(-2));
 assert.equal(A.compute({index,amount:[],params:A.defaultParams()}).date,days.at(-1),'no turnover at all: the latest index day');
 assert.equal(A.compute({index,amount,params:A.defaultParams(),date:days.at(-1)}).date,days.at(-1),'a chosen date is kept');
});
// 2026-12-11: 社交 = 0.751 × 位階 − 0.6（0–100，暫時的近似）；位階缺時用固定值。外資的位階近似 2026-12-17 起停用（foreignFx false 且 foreignPosK/C 有值才用）。
test('社交 follows 位階; clamped; fixed when 位階 is missing; the old 外資 approximation only on request',()=>{
 const closes=[10,12,11,15,14,13,20,18,17,16,19,21,22,25,23],idx=closes.map((c,i)=>[day(i),c]);
 const r=A.compute({index:idx,date:day(14)}),pos=r.temps.position.value;
 near(r.temps.social.value,Math.max(0,Math.min(100,0.751*pos-0.6)));
 assert.deepEqual([r.temps.social.source,r.temps.foreign.source,r.temps.retail.source],['approx','fixed','fixed']);assert.equal(r.temps.retail.value,33);
 const lo=A.compute({date:day(0),overrides:{temps:{position:0}}});assert.equal(lo.temps.social.value,0,'0.751 × 0 − 0.6 → 0');
 const hi=A.compute({date:day(0),overrides:{temps:{position:100}}});near(hi.temps.social.value,74.5);
 const none=A.compute({date:day(0)});
 assert.deepEqual([none.temps.social.value,none.temps.social.source,none.temps.foreign.value,none.temps.foreign.source],[46,'fixed',38,'fixed']);assert.ok(none.temps.social.note);
 const old=A.compute({date:day(0),params:{foreignFx:false,foreignPosK:-0.385,foreignPosC:64.3},overrides:{temps:{position:100}}});
 near(old.temps.foreign.value,25.8);assert.equal(old.temps.foreign.source,'approx');
 const tuned=A.compute({date:day(0),params:{socialPosK:1,socialPosC:5,foreignFx:false,foreignPosK:-0.5,foreignPosC:70},overrides:{temps:{position:40}}});
 near(tuned.temps.social.value,45);near(tuned.temps.foreign.value,50);
 A.validateParams(A.defaultParams());assert.throws(()=>A.validateParams({...A.defaultParams(),socialPosK:'x'}));
});
// 2026-12-17: 外資（暫定）= 37.3 + 14.7 × z, z = (今日新台幣兌美元收盤 − 近 11 日平均) ÷ 近 11 日母體標準差（含今日）.
test('外資 uses the z of today\'s NTD/USD close; manual input; the previous day\'s z without today\'s rate, else fixed 38',()=>{
 const rates=[32.90,32.95,32.93,32.98,32.96,33.00,33.02,32.99,33.05,33.04,33.10,33.20],fx=rates.map((v,i)=>[day(i),v]);
 const zOf=w=>{const m=w.reduce((a,b)=>a+b,0)/w.length,sd=Math.sqrt(w.reduce((a,b)=>a+(b-m)**2,0)/w.length);return (33.2-m)/sd;};
 const r=A.compute({fx,date:day(11)});
 near(r.inputs.fxZ,zOf(rates.slice(1)));near(r.temps.foreign.value,Math.min(100,37.3+14.7*zOf(rates.slice(1))));assert.equal(r.temps.foreign.source,'data');
 const excl=A.compute({fx,date:day(11),params:{fxWithToday:false}});near(excl.inputs.fxZ,(33.2-rates.slice(0,11).reduce((a,b)=>a+b,0)/11)/Math.sqrt(rates.slice(0,11).reduce((a,b)=>a+(b-rates.slice(0,11).reduce((x,y)=>x+y,0)/11)**2,0)/11),1e-9);
 const tuned=A.compute({fx,date:day(11),params:{foreignFxA:50,foreignFxB:1}});near(tuned.temps.foreign.value,50+zOf(rates.slice(1)));
 const short=A.compute({fx:fx.slice(2),date:day(11)});assert.deepEqual([short.temps.foreign.value,short.temps.foreign.source],[38,'fixed'],'10 days are not enough for 11');assert.match(short.temps.foreign.note,/匯率/);
 const prev=A.compute({fx:fx.slice(0,11),date:day(11)});   // no rate on day 11 → day 10's z (window days 0–10)
 assert.equal(prev.temps.foreign.source,'prev');assert.equal(prev.inputs.fxZDate,day(10));near(prev.inputs.fxZ,(33.10-rates.slice(0,11).reduce((a,b)=>a+b,0)/11)/Math.sqrt(rates.slice(0,11).reduce((a,b)=>a+(b-rates.slice(0,11).reduce((x,y)=>x+y,0)/11)**2,0)/11));
 near(prev.temps.foreign.value,37.3+14.7*prev.inputs.fxZ);assert.match(prev.temps.foreign.note,/沿用 1\/15 的 z/);
 assert.equal(A.compute({fx:fx.slice(0,11),date:day(18)}).temps.foreign.source,'fixed','the previous rate is older than FX_MAX_AGE days');
 assert.deepEqual(A.FALLBACK_SOURCES,['fixed','prev']);
 const man=A.compute({fx:fx.slice(0,11),date:day(11),overrides:{inputs:{fx:33.2}}});assert.equal(man.sources.fx,'manual');near(man.inputs.fxZ,zOf(rates.slice(1)));
 const manAll=A.compute({date:day(11),overrides:{inputs:{fx:33.2,fxMean:33.0,fxSd:0.1}}});near(manAll.temps.foreign.value,37.3+14.7*2);
 const flat=A.compute({fx:series(Array(11).fill(33)),date:day(10)});near(flat.temps.foreign.value,37.3);   // no movement → z = 0
 assert.equal(A.makeRecord({at:'2026-12-17T21:05',app:{retail:23,foreign:67.4,position:30.7,social:29.7,volume:57.3,holding:79.1},result:r}).inputs.fx,33.2);
 assert.throws(()=>A.validateParams({...A.defaultParams(),fxDays:1}),/匯率天數/);
});
// 2026-12-15: 散戶 = CNN 恐懼與貪婪指數 (前一個美股交易日收盤, 0–100 as is); manual input; fixed 33 when missing or stale.
test('散戶 uses the CNN Fear & Greed close of the last US day before the date, else 33',()=>{
 const fng=[['2026-12-11',27.8],['2026-12-14',25.77],['2026-12-15',23.57]];
 const r=A.compute({date:'2026-12-15',fng});
 assert.equal(r.temps.retail.value,25.77);assert.equal(r.temps.retail.source,'data');assert.equal(r.inputs.fngDate,'2026-12-14');
 assert.equal(A.compute({date:'2026-12-14',fng}).temps.retail.value,27.8,'Monday in Taiwan uses Friday\'s US close');
 const none=A.compute({date:'2026-12-15'});assert.equal(none.temps.retail.value,33);assert.equal(none.temps.retail.source,'fixed');assert.match(none.temps.retail.note,/CNN/);
 assert.equal(A.compute({date:'2027-01-10',fng}).temps.retail.source,'fixed','a reading older than FNG_MAX_AGE days is not used');
 const man=A.compute({date:'2026-12-15',overrides:{inputs:{fng:40}}});assert.equal(man.temps.retail.value,40);assert.equal(man.temps.retail.source,'manual');
 assert.equal(A.compute({date:'2026-12-15',fng:[['2026-12-14',0]]}).temps.retail.value,0,'0 is a valid reading');
 assert.equal(A.compute({date:'2026-12-15',fng,params:{...A.defaultParams(),retailFng:false}}).temps.retail.value,33,'retailFng false → the old rule');
 assert.equal(A.makeRecord({at:'2026-12-15T14:00',app:{retail:25,foreign:40,position:50,social:40,volume:40,holding:75},result:r}).inputs.fng,25.77);
});
