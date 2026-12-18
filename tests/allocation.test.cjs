const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../allocation-core.js'),M=require('../market-core.js');
const day=i=>new Date(Date.UTC(2026,0,5)+i*864e5).toISOString().slice(0,10);
const series=vals=>vals.map((v,i)=>[day(i),v]);
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} ≈ ${b}`);

test('defaults validate, carry the agreed parameters and no codes',()=>{
 const d=A.defaults();A.validate(d);
 assert.deepEqual(d.params,{kdDays:9,volK:87.6,volC:-20.3,volDays:20,socialPosK:0.751,socialPosC:-0.6,foreignPosK:null,foreignPosC:null,foreignFx:true,fxDays:11,fxWithToday:true,foreignFxA:37.3,foreignFxB:14.7,socialA:null,socialB:null,socialFixed:46,retail:33,foreign:38,retailA:null,retailB:null,foreignA:null,foreignB:null,retailFng:true},/* 2026-12-11: 社交／外資 from 位階, 散戶 33 */'2026-12-10: fixed values from the owner\'s back-test');
 assert.deepEqual(d.log,[]);
 assert.deepEqual([A.ACCURACY.n,A.ACCURACY.holdingMae,A.ACCURACY.holdingMax,A.ACCURACY.inSample],[8,0.6,1.3,true]);/* 2026-12-19: measured with the current formulas (work/backtest-alloc.cjs) */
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
// 2026-12-19: 位階＝加權指數 KD 的 K 值（9 日）。An independent reference: K = prev × 2/3 + RSV ÷ 3 from 50,
// RSV over the last 9 rows' intraday high／low (fewer at the start), 50 when high = low.
const hlSeries=rows=>rows.map((r,i)=>[day(i),...r]);
function refK(rows,n=9){let k=50;for(let i=0;i<rows.length;i++){const w=rows.slice(Math.max(0,i-n+1),i+1),hi=Math.max(...w.map(r=>r[1])),lo=Math.min(...w.map(r=>r[2]));k=k*2/3+(hi>lo?(rows[i][3]-lo)/(hi-lo)*100:50)/3;}return k;}
const wave=n=>Array.from({length:n},(_,i)=>{const c=100+10*Math.sin(i/3)+i*0.2;return [c+1+(i%4),c-1-(i%3),c];});
test('position: the K of KD over the index high／low／close (2026-12-19); volume: today ÷ the 20 days before',()=>{
 const hl=hlSeries(wave(40)),index=hl.map(r=>[r[0],r[3]]),amounts=Array.from({length:40},(_,i)=>100+i);
 const r=A.compute({hl,index,amount:series(amounts),date:day(39)});
 near(r.temps.position.value,refK(hl));assert.equal(r.temps.position.source,'data');assert.equal(r.inputs.kdMode,'hl');
 const w=hl.slice(-9);assert.deepEqual([r.inputs.hi,r.inputs.lo],[Math.max(...w.map(x=>x[1])),Math.min(...w.map(x=>x[2]))]);
 near(r.inputs.prevK,refK(hl.slice(0,-1)));near(r.inputs.rsv,(hl[39][3]-r.inputs.lo)/(r.inputs.hi-r.inputs.lo)*100);
 assert.equal(r.inputs.kdCount,40);
 // 25 trading days before the date are required (26 rows); fewer → none from high／low, and none from closes either.
 near(A.compute({hl:hl.slice(-26),index:index.slice(-26),date:day(39)}).temps.position.value,refK(hl.slice(-26)));
 const short=A.compute({hl:hl.slice(-25),index:index.slice(-25),date:day(39)});
 assert.equal(short.temps.position,null);assert.ok(short.missing.includes('position'));assert.equal(short.inputs.kdCount,25);
 // A chosen day without index data and no earlier day within KD_MAX_AGE: missing.
 const r1=A.compute({hl,index,amount:series(amounts),date:day(49)});
 assert.equal(r1.temps.position,null,'10 days after the last index day');
 // 量能 unchanged.
 const r3=A.compute({index,amount:series(amounts),date:day(30),overrides:{inputs:{amount:124}}});
 const avg=amounts.slice(10,30).reduce((a,b)=>a+b,0)/20;near(r3.inputs.avg,avg);near(r3.temps.volume.value,Math.max(0,Math.min(100,87.6*124/avg-20.3)));
 const r4=A.compute({amount:series(amounts.slice(0,20)),date:day(19)});assert.equal(r4.temps.volume,null,'19 days before day 19 → not enough');
 const r5=A.compute({amount:series(amounts.slice(0,21)),date:day(20)});near(r5.inputs.avg,amounts.slice(0,20).reduce((a,b)=>a+b,0)/20);
});
test('position: backup from closes, the previous day\'s K, manual inputs, flat days and clamping',()=>{
 const hl=hlSeries(wave(40)),index=hl.map(r=>[r[0],r[3]]);
 // No high／low: the same K from closes only (backup, a fallback source).
 const b=A.compute({index,date:day(39)});
 near(b.temps.position.value,refK(hl.map(r=>[r[0],r[3],r[3],r[3]])));assert.equal(b.temps.position.source,'backup');assert.match(b.temps.position.note,/收盤價/);
 assert.ok(A.FALLBACK_SOURCES.includes('backup'));
 // High／low history too short but closes long enough → backup as well.
 assert.equal(A.compute({hl:hl.slice(-10),index,date:day(39)}).temps.position.source,'backup');
 // Today missing from both: the previous trading day's K (prev), if no older than KD_MAX_AGE days.
 const p=A.compute({hl:hl.slice(0,-1),index:index.slice(0,-1),date:day(39)});
 assert.equal(p.temps.position.source,'prev');near(p.temps.position.value,refK(hl.slice(0,-1)));assert.match(p.temps.position.note,/沿用 2\/12 的 K/);
 assert.equal(A.compute({hl:hl.slice(0,-1),index:index.slice(0,-1),date:day(38+A.KD_MAX_AGE+1)}).temps.position,null);
 // Manual inputs: close, the 9-day high／low and the previous K.
 const m=A.compute({hl,index,date:day(39),overrides:{inputs:{close:105,hi:110,lo:100,prevK:40}}});
 near(m.temps.position.value,40*2/3+50/3);assert.deepEqual([m.sources.close,m.sources.hi,m.sources.lo,m.sources.prevK],['manual','manual','manual','manual']);
 const mAll=A.compute({date:day(0),overrides:{inputs:{close:110,hi:110,lo:100,prevK:70}}});near(mAll.temps.position.value,70*2/3+100/3);
 assert.equal(mAll.temps.position.source,'data');
 // Flat: high = low → RSV 50, K stays 50.
 near(A.compute({hl:hlSeries(Array(30).fill([10,10,10])),date:day(29)}).temps.position.value,50);
 // A close outside the window is impossible in clean data; a manual one clamps RSV and K to 0–100.
 assert.equal(A.compute({date:day(0),overrides:{inputs:{close:200,hi:110,lo:100,prevK:100}}}).temps.position.value,100);
 assert.equal(A.compute({date:day(0),overrides:{inputs:{close:1,hi:110,lo:100,prevK:0}}}).temps.position.value,0);
 // Rows that do not make sense (high below low, close outside) are dropped.
 assert.deepEqual(A.cleanHL([['2026-12-01',10,11,10.5],['2026-12-02',12,10,13],['2026-12-03',12,10,11],['bad',1,1,1]]),[['2026-12-03',12,10,11]]);
 // Volume clamping (unchanged).
 assert.equal(A.compute({amount:series([...Array(20).fill(100),500]),date:day(20)}).temps.volume.value,100);
 assert.equal(A.compute({amount:series([...Array(20).fill(100),1]),date:day(20)}).temps.volume.value,0);
 near(A.compute({amount:series(Array(6).fill(100)),date:day(5),params:{volDays:5,volK:50,volC:10}}).temps.volume.value,60);
});
// 2026-12-19: TWSE 發行量加權股價指數歷史資料, 2026/10/01–12/18 (最高、最低、收盤). Starting at 10/01, the K must match the
// agreed check values within ±0.5.
const TAIEX=[["1001",48353.49,47893.42,48353.49],["1002",48491.62,48205.81,48475.74],["1005",49770.66,48574.95,49712.04],["1006",49968.92,49479.69,49822.55],["1007",49966.89,49567.52,49806.37],["1008",49783.06,49189.77,49313.44],["1012",49412.9,48768.82,49301.96],["1013",49126.27,48066.36,48341.31],["1014",49059.12,48382.64,48625.83],["1015",48382.75,46795.38,46969.87],["1016",47520.6,46995.03,47111.26],["1019",46844.64,46170,46822.08],["1020",46967.91,46163.03,46292.93],["1021",47254.93,46454.33,46887.77],["1022",47332.18,46041.43,46041.43],["1027",46585.45,45676.67,46096.23],["1028",47060.46,46402.79,47035.58],["1029",47015.45,46055.07,46368.33],["1030",46139.79,44726.26,45211.83],["1102",45156.17,44399.1,44920.14],["1103",44614.64,43191.58,43307.54],["1104",43741.54,41855.82,42948.91],["1105",42873.81,41513.57,41574.72],["1106",40435.83,37837.05,39701.64],["1109",42349.36,40347.28,41661.7],["1110",43135.92,41930.03,42711.92],["1111",44257.15,42708.05,44257.15],["1112",44525.24,42943.5,43091.87],["1113",44489.48,43534.12,43675.12],["1116",43512.42,41040.08,41040.08],["1117",41533.84,39786.45,40092.11],["1118",40938.2,39260.99,40194.91],["1119",40315.53,38259.7,38426.89],["1120",37646.13,35738.68,36033.29],["1123",37108.2,35442.41,36811.89],["1124",40180.38,39148.91,40122.35],["1125",39983.91,36681.9,38195.43],["1126",39459.95,38435.99,39151.81],["1127",39495.41,38890.53,39308.08],["1130",41208.27,39904.07,41119.55],["1201",42291.2,41118.57,41540.04],["1202",42655.36,40884.15,41252.01],["1203",42212.98,41034.21,42043.09],["1204",42466.63,40937.9,40963.46],["1207",40456.67,38886.28,38886.28],["1208",39253.95,38243.98,38976.81],["1209",38967.33,38323.2,38633.29],["1210",39600.83,38738.29,38880.12],["1211",37758.85,36743.82,36814.39],["1214",37811.58,36908.37,37028.17],["1215",36694.53,35980.87,36102.06],["1216",36947.41,34847.88,36866.52],["1217",38411.45,37487.85,38267.23],["1218",39409.04,38131.29,38437.38]];
test('position: real TAIEX data from 10/01 reproduces the agreed K values; parseTaiexHL reads the monthly report',()=>{
 const hl=TAIEX.map(([md,h,l,c])=>[`2026-${md.slice(0,2)}-${md.slice(2)}`,h,l,c]);
 const check={'12-03':80.2,'12-04':77.3,'12-08':48.1,'12-09':35.0,'12-10':28.2,'12-14':14.4,'12-15':10.2,'12-17':30.7,'12-18':45.7};
 for(const [d,want] of Object.entries(check)){const t=A.compute({hl,date:'2026-'+d}).temps.position;assert.equal(t.source,'data');assert.ok(Math.abs(t.value-want)<=0.5,`${d}: ${t.value.toFixed(2)} vs ${want}`);}
 const roc=d=>`115/${d.slice(5,7)}/${d.slice(8)}`,fmt=v=>v.toLocaleString('en-US',{minimumFractionDigits:2});
 const month=m=>JSON.stringify({stat:'OK',fields:['日期','開盤指數','最高指數','最低指數','收盤指數'],data:hl.filter(r=>r[0].slice(5,7)===m).map(r=>[roc(r[0]),fmt(r[3]),fmt(r[1]),fmt(r[2]),fmt(r[3])])});
 const p=A.parseTaiexHL(month('11')+'\n'+month('12'));
 assert.deepEqual(p.months,['2026-11','2026-12']);assert.deepEqual(p.rows,hl.filter(r=>r[0]>='2026-11'));
 assert.throws(()=>A.parseTaiexHL('{"stat":"OK","fields":["日期","成交金額"],"data":[]}'),/找不到/);
 // The close-price backup's error shown on screen (KD_BACKUP_CHECK) is the measured one over the same data.
 const c=A.KD_BACKUP_CHECK,index=hl.map(r=>[r[0],r[3]]),days=hl.map(r=>r[0]).filter(d=>d>=c.from&&d<=c.to);
 const err=days.map(d=>Math.abs(A.compute({index,date:d}).temps.position.value-A.compute({hl,index,date:d}).temps.position.value));
 assert.equal(days.length,c.n);near(err.reduce((a,b)=>a+b,0)/err.length,c.mae,0.05);near(Math.max(...err),c.max,0.05);
 assert.equal(A.kdBackupError(),'12/1～12/18 共 14 天實測平均差 5.4、最大 9.5');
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
 assert.throws(()=>A.parseFmtqik(JSON.stringify({stat:'OK',fields:['日期','開盤指數','最高指數','最低指數','收盤指數'],data:[['115/12/01','1','2','1','1.5']]})),/找不到/,'2026-12-19: the 指數高低 report is not read as 市場成交資訊');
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
 for(const bad of [{...d,version:2},{...d,params:{...d.params,kdDays:1}},{...d,params:{...d.params,kdDays:9.5}},{...d,params:{...d.params,socialA:100}},{...d,params:{...d.params,retail:101}},{...d,log:'x'},{...d,log:[{at:'t'}]},{...d,log:Array(201).fill(null)}])
  assert.throws(()=>A.validate(bad));
 const n=A.normalize({version:1,params:{retail:40},log:[]});
 assert.equal(n.params.retail,40);assert.equal(n.params.kdDays,9);
 // Saved before the 2026-12-10 formulas: untouched old defaults move to the new ones, tuned values stay.
 const old=A.normalize({version:1,params:{posDays:14,volK:76,volC:-3.5,volDays:20,retail:40},log:[]});
 assert.deepEqual([old.params.kdDays,old.params.volK,old.params.volC],[9,87.6,-20.3]);
 // 2026-12-19: the 位階 range／z-score parameters (posDays, posA, posB) are dropped; 位階 is the KD K value.
 for(const k of ['posDays','posA','posB'])assert.equal(k in old.params,false,k);
 // Saved with the 2026-12-10／12-11 defaults: they move to the 2026-12-17 formulas (量能, 外資 FX).
 const d1210=A.normalize({version:1,params:{posDays:13,posA:55.7,posB:29.4,volK:107.6,volC:-31,volDays:20,foreignPosK:-0.385,foreignPosC:64.3},log:[]}).params;
 assert.deepEqual([d1210.posA,d1210.posB,d1210.volK,d1210.volC,d1210.foreignPosK,d1210.foreignPosC,d1210.foreignFx],[undefined,undefined,87.6,-20.3,null,null,true]);
 const d1217=A.normalize({version:1,params:{posDays:13,posA:9.85,posB:77.74,volK:87.6,volC:-20.3},log:[]}).params;assert.deepEqual([d1217.posA,d1217.kdDays],[undefined,9]);
 const tuned=A.normalize({version:1,params:{posDays:10,volK:80,volC:-5},log:[]});assert.deepEqual([tuned.params.volK,tuned.params.volC],[80,-5]);
 const nowSaved=A.normalize({version:1,params:{...A.defaultParams(),kdDays:14},log:[]});assert.equal(nowSaved.params.kdDays,14,'new-format params are kept as saved');
 assert.deepEqual(A.normalize(null),A.defaults());
});
test('market settings carry alloc through defaults, validate and normalize',()=>{
 const d=M.defaults();assert.deepEqual(d.alloc,A.defaults());M.validate(d);
 const kept=M.normalize({version:1,indexCode:'',extraWatch:[],alloc:{version:1,params:{...A.defaultParams(),retail:33},log:[]}});
 assert.equal(kept.alloc.params.retail,33);
 const old=M.normalize({version:1,indexCode:'',extraWatch:[]});
 assert.deepEqual(old.alloc,A.defaults(),'settings saved before the module get the defaults');
 assert.deepEqual(M.normalize({version:1,indexCode:'',extraWatch:[],alloc:{version:9}}).alloc,A.defaults(),'a broken section falls back without losing the rest');
 assert.throws(()=>M.validate({...M.defaults(),alloc:{version:1,params:{kdDays:0},log:[]}}),/位階天數/);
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
 assert.throws(()=>A.validate({...old,params:{...old.params,kdDays:'x'}}),/位階天數/);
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
 const hl=hlSeries(wave(30));
 const r=A.compute({hl,date:day(29)}),pos=r.temps.position.value;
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
 assert.deepEqual(A.FALLBACK_SOURCES,['fixed','prev','backup']);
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
