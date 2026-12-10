const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../market-core.js');
const day=i=>new Date(Date.UTC(2026,0,1)+i*864e5).toISOString().slice(0,10);
const series=(closes,vol=1000)=>closes.map((c,i)=>[day(i),c,typeof vol==='function'?vol(i):vol]);
const ramp=(n,from,to)=>Array.from({length:n},(_,i)=>from+(to-from)*i/(n-1));

test('defaults validate and contain no stock tickers (public indices only, 2026-12-10)',()=>{const d=M.defaults();M.validate(d);assert.equal(d.indexCode,'^TWII');assert.deepEqual(d.us,{indexCode:'',vixCode:'^VIX'});assert.deepEqual(d.extraWatch,[]);assert.deepEqual(d.watch,[]);});
test('normalize fills missing sections and keeps user values',()=>{const s=M.normalize({version:1,indexCode:'IDX',extraWatch:['ABC'],labels:{valueMaxPosition:25}});assert.equal(s.labels.valueMaxPosition,25);assert.equal(s.labels.heatMinPosition,70);assert.equal(s.position.lookback,250);assert.equal(s.rebalance.cashFloor,500000);assert.equal(s.rebalance.cashIds,null);});
test('validate rejects bad settings',()=>{
 const bad=[{...M.defaults(),version:2},{...M.defaults(),indexCode:'bad code!'},{...M.defaults(),position:{lookback:50,bands:[20,40,60,80]}},{...M.defaults(),position:{lookback:250,bands:[40,20,60,80]}},{...M.defaults(),rebalance:{base:'total',cashFloor:-1,cashFloorCurrency:'TWD'}}];
 for(const b of bad)assert.throws(()=>M.validate(b));
 assert.doesNotThrow(()=>M.validate(undefined));
});
test('watchlist includes every holding except cash, loans and sold rows; adds index and extras once',()=>{
 const live=[{code:'AAA',cls:'台股',shares:10,fx:1,name:'甲'},{code:'USX',cls:'美股',shares:1,fx:32},{code:'CASH',cls:'現金',shares:1},{code:'LOAN',cls:'貸款'},{code:'SOLD',cls:'台股',shares:0,fx:1},{code:'AAA',cls:'台股',shares:5,fx:1},{code:'NOSH',cls:'台股',fx:1}];
 const list=M.watchlist(live,{...M.defaults(),indexCode:'^IDX',us:{indexCode:'',vixCode:''},extraWatch:['AAA','1234']});
 assert.deepEqual(list.map(i=>[i.code,i.market,i.source]),[['AAA','TW','holding'],['USX','US','holding'],['NOSH','TW','holding'],['^IDX','RAW','index'],['1234','TW','extra']]);
 assert.equal(M.signature(list),M.signature([...list].reverse()));
});
test('position is null with too little history, then uses lookback window',()=>{
 assert.equal(M.metrics(series(ramp(50,10,20))).position,null);
 const m=M.metrics(series(ramp(300,10,40)));assert.equal(m.days,300);
 assert.equal(Math.round(m.position),100);assert.equal(m.band.name,'過熱');
 const low=M.metrics(series([...ramp(260,50,100),40]));assert.equal(Math.round(low.position),0);assert.equal(low.band.name,'低檔');
 const flat=M.metrics(series(Array(130).fill(10)));assert.equal(flat.position,50);
});
test('moving-average bias, 20-day return and volume ratio',()=>{
 const closes=[...Array(199).fill(100),110],m=M.metrics(series(closes,i=>i===199?3000:1000));
 assert.ok(Math.abs(m.ma200-100.05)<1e-9);assert.ok(Math.abs(m.bias200-(110/100.05-1)*100)<1e-9);
 assert.ok(Math.abs(m.return20-10)<1e-9);assert.equal(m.volRatio,3);
 const noVol=M.metrics(closes.map((c,i)=>[day(i),c]));assert.equal(noVol.volRatio,null);
});
test('metrics ignores invalid rows and sorts by date',()=>{
 const rows=series(ramp(130,10,20)).reverse();rows.push(['2027-01-01',0,1],['x',null],'bad');
 const m=M.metrics(rows);assert.equal(m.days,130);assert.equal(m.close,20);assert.equal(M.metrics([]),null);
});
test('band edges use >= threshold',()=>{assert.equal(M.band(20).name,'偏低');assert.equal(M.band(19.99).name,'低檔');assert.equal(M.band(80).name,'過熱');assert.equal(M.band(null),null);});
test('labels: value, heat by position or momentum, premium',()=>{
 const s=M.defaults();
 assert.deepEqual(M.labels({position:10},s).map(x=>x.key),['value']);
 assert.deepEqual(M.labels({position:10},s,0.5).map(x=>x.key),[]);
 assert.deepEqual(M.labels({position:75},s,1.5).map(x=>x.key),['heat','premium']);
 assert.deepEqual(M.labels({position:50,return20:20,volRatio:2},s).map(x=>x.key),['heat']);
 assert.deepEqual(M.labels({position:50,return20:20,volRatio:1.2},s).map(x=>x.key),[]);
 assert.deepEqual(M.labels({position:null},s),[]);
});
test('staleness and cache validation',()=>{
 const now=new Date('2026-12-07T12:00:00Z');
 assert.equal(M.isStale('2026-12-05T12:00:00Z',now),false);assert.equal(M.isStale('2026-12-01T00:00:00Z',now),true);assert.equal(M.isStale('',now),true);
 assert.doesNotThrow(()=>M.validateCache({history:{AAA:{rows:[]}}}));
 assert.throws(()=>M.validateCache({history:{'bad code':{rows:[]}}}));assert.throws(()=>M.validateCache({}));
});

/* ---------- P2: risk temperature and rebalance ---------- */
const mseries=vals=>vals.map((v,i)=>[day(i),v]);
test('temperature defaults validate; P1 settings without temperature still load',()=>{
 const p1={...M.defaults()};delete p1.temperature;
 assert.doesNotThrow(()=>M.validate(p1));
 const saved=[{max:30,equity:[90,100],mode:'add'},{max:60,equity:[85,95],mode:'normal'},{max:80,equity:[80,95],mode:'normal'},{max:100,equity:[80,90],mode:'pause'}];
 const n=M.normalize(p1);assert.deepEqual(n.temperature,{...M.defaultTemperature(),steps:saved},'existing settings keep the steps that applied when saved');
 const partial=M.normalize({...p1,temperature:{weights:{index:50}}});
 assert.equal(partial.temperature.weights.index,50);assert.equal(partial.temperature.weights.margin,25);assert.deepEqual(partial.temperature.steps,saved);
 const legacy=[{max:20,equity:[90,100]},{max:40,equity:[80,90]},{max:60,equity:[70,80]},{max:80,equity:[60,70]},{max:100,equity:[50,60]}];
 assert.deepEqual(M.normalize({...p1,temperature:{...M.defaultTemperature(),steps:legacy}}).temperature.steps,saved,'untouched first-build default is upgraded');
 const custom=[{max:50,equity:[70,80]},{max:100,equity:[60,70]}];
 assert.deepEqual(M.normalize({...p1,temperature:{...M.defaultTemperature(),steps:custom}}).temperature.steps,custom,'user steps are kept');
});
test('validateTemperature rejects bad weights and steps',()=>{
 const t=M.defaultTemperature(),bad=[
  {...t,weights:{index:0,foreign:0,margin:0,volume:0}},
  {...t,weights:{...t.weights,index:-1}},
  {...t,window:30},
  {...t,minWindow:300},
  {...t,steps:[{max:50,equity:[80,90]},{max:40,equity:[70,80]}]},
  {...t,steps:[{max:50,equity:[80,90]},{max:90,equity:[70,80]}]},
  {...t,steps:[{max:50,equity:[90,80]},{max:100,equity:[70,80]}]},
  {...t,steps:[{max:50,equity:[80,90],mode:'sell'},{max:100,equity:[70,80]}]}
 ];
 for(const b of bad)assert.throws(()=>M.validateTemperature(b));
 assert.throws(()=>M.validate({...M.defaults(),temperature:bad[0]}));
});
test('percentile uses mid-rank and trailing window',()=>{
 assert.equal(M.percentileRank([1,2,3,4],4),87.5);
 assert.equal(M.percentileRank([5,5,5,5],5),50);
 assert.equal(M.percentileRank([],1),null);
 const s=mseries([...Array(300).keys()]);
 const p=M.trailingPercentile(s,250,60);assert.equal(p.n,250);assert.equal(p.short,false);assert.ok(p.value>99);
 assert.equal(M.trailingPercentile(mseries([1,2,3]),250,60),null);
 const short=M.trailingPercentile(mseries([...Array(100).keys()]),250,60);assert.equal(short.n,100);assert.equal(short.short,true);
});
test('derived series: rolling sum, change rate, ratio to average',()=>{
 assert.deepEqual(M.rollingSum(mseries([1,2,3,4]),2).map(r=>r[1]),[3,5,7]);
 assert.deepEqual(M.changeRate(mseries([100,110,121]),1).map(r=>Math.round(r[1]*100)),[10,10]);
 const r=M.ratioToAverage(mseries([10,10,10,40]),3);assert.equal(r.length,1);assert.equal(r[0][1],4);
 assert.deepEqual(M.cleanSeries([['2026-01-02',2],['2026-01-01',1],['x',null],['2026-01-02',3]]),[['2026-01-01',1],['2026-01-02',3]]);
});
test('subscores: each source normalised separately; missing data gives null',()=>{
 const n=300,up=mseries(Array.from({length:n},(_,i)=>i)),flat=mseries(Array(n).fill(100));
 const s=M.subscores({foreignNet:up,foreignFutOI:up,margin:up.map(([d,v])=>[d,1000+v]),volume:flat},72,M.defaults());
 assert.equal(s.index.value,72);
 assert.ok(s.foreign.value>99);assert.equal(s.foreign.partial,false);
 assert.ok(s.margin.value<5,'growth rate slows as the balance grows, so latest change is lowest');
 assert.equal(s.volume.value,50);
 const only=M.subscores({foreignNet:up},null,M.defaults());
 assert.equal(only.index,null);assert.equal(only.margin,null);assert.equal(only.volume,null);assert.equal(only.foreign.partial,true);
 assert.deepEqual(M.subscores(null,null,M.defaults()),{index:null,foreign:null,margin:null,volume:null});
});
test('temperature redistributes weights of missing parts and maps to a step',()=>{
 const s=M.defaults(),full={index:{value:80},foreign:{value:60},margin:{value:40},volume:{value:20}};
 const t=M.temperature(full,s);assert.equal(t.value,(80*30+60*25+40*25+20*20)/100);assert.deepEqual(t.missing,[]);
 assert.equal(t.step.index,1);assert.deepEqual(t.step.equity,[85,95]);assert.equal(t.step.mode,'normal');
 const part=M.temperature({index:{value:80},foreign:null,margin:{value:40},volume:null},s);
 assert.equal(part.value,(80*30+40*25)/55);assert.deepEqual(part.missing,['foreign','volume']);
 assert.ok(Math.abs(part.used.reduce((a,u)=>a+u.weight,0)-100)<1e-9);
 assert.equal(M.temperature({},s).value,null);
 const zeroW=M.normalize({...s,temperature:{weights:{index:0,foreign:100,margin:0,volume:0}}});
 assert.deepEqual(M.temperature(full,zeroW).missing,[]);assert.equal(M.temperature(full,zeroW).value,60);
});
test('tempStep edges are inclusive of max; default steps are a plain ladder',()=>{
 assert.equal(M.tempStep(30).index,0);assert.equal(M.tempStep(30.01).index,1);assert.equal(M.tempStep(100).index,2);assert.equal(M.tempStep(0).index,0);assert.equal(M.tempStep(null),null);
 assert.equal(M.tempStep(10).mode,'add');assert.equal(M.tempStep(90).mode,'pause');
 assert.equal(M.tempStep(50,[{max:100,equity:[50,60]}]).mode,'normal','steps without mode default to normal');
});
test('rebalance uses total assets; cash floor caps adding only',()=>{
 // total 1000, stocks 600 = 60%, target 70–80%
 const add=M.rebalance({stockValue:600,cash:400,equity:[70,80],cashFloor:0});
 assert.equal(add.total,1000);assert.equal(add.current,60);assert.equal(add.action,'add');assert.equal(add.amount,100);assert.equal(add.limited,false);
 assert.equal(add.toLow,100);assert.equal(add.toHigh,200);
 const capped=M.rebalance({stockValue:600,cash:400,equity:[70,80],cashFloor:350});
 assert.equal(capped.available,50);assert.equal(capped.amount,50);assert.equal(capped.limited,true);assert.equal(capped.shortfall,50);
 assert.equal(capped.current,60,'floor does not change the ratio');
 const below=M.rebalance({stockValue:600,cash:400,equity:[70,80],cashFloor:500});
 assert.equal(below.amount,0);assert.equal(below.floorHit,true);
 const trim=M.rebalance({stockValue:900,cash:100,equity:[70,80],cashFloor:5000});
 assert.equal(trim.action,'trim');assert.equal(trim.amount,100);
 const hold=M.rebalance({stockValue:750,cash:250,equity:[70,80]});assert.equal(hold.action,'hold');assert.equal(hold.amount,0);
 assert.equal(M.rebalance({stockValue:0,cash:0,equity:[70,80]}),null);
 const paused=M.rebalance({stockValue:600,cash:400,equity:[80,90],mode:'pause'});
 assert.equal(paused.action,'pause');assert.equal(paused.amount,0);assert.equal(paused.paused,true);assert.equal(paused.toLow,200);
 const pausedTrim=M.rebalance({stockValue:950,cash:50,equity:[80,90],mode:'pause'});assert.equal(pausedTrim.action,'trim');assert.equal(pausedTrim.amount,50);
 assert.equal(M.rebalance({stockValue:-1,cash:10,equity:[70,80]}),null);
});

/* ---------- P2 screen: cash selection, floor default, page temperature ---------- */
test('cash floor: old stored 0 becomes the 500k default; explicit choices are kept',()=>{
 const p1={...M.defaults(),rebalance:{base:'total',cashFloor:0,cashFloorCurrency:'TWD'}};delete p1.temperature;
 assert.equal(M.normalize(p1).rebalance.cashFloor,500000);
 assert.equal(M.normalize({...p1,rebalance:{...p1.rebalance,cashFloor:0,cashIds:null}}).rebalance.cashFloor,0,'user-set 0 after P2 stays 0');
 assert.equal(M.normalize({...p1,rebalance:{...p1.rebalance,cashFloor:120000}}).rebalance.cashFloor,120000);
 assert.deepEqual(M.normalize({...p1,rebalance:{...p1.rebalance,cashIds:['c1']}}).rebalance.cashIds,['c1']);
 assert.throws(()=>M.validate({...M.defaults(),rebalance:{...M.defaults().rebalance,cashIds:'c1'}}));
 assert.throws(()=>M.validate({...M.defaults(),rebalance:{...M.defaults().rebalance,cashIds:[1]}}));
});
test('portfolioSplit: stocks exclude cash and loans; cash follows the selection',()=>{
 const rows=[{_id:'a',code:'AAA',cls:'台股',shares:10,price:100,fx:1},{_id:'u',code:'USX',cls:'美股',shares:2,price:10,fx:32},{_id:'z',code:'ZERO',cls:'台股',shares:0,price:5,fx:1},
  {_id:'c1',code:'CASH',name:'甲帳戶',cls:'現金',shares:1,price:3000,fx:1},{_id:'c2',code:'CASH',name:'乙帳戶',cls:'現金',shares:1,price:700,fx:1},{_id:'l',code:'LOAN',cls:'貸款',shares:-5000,price:1,fx:1}];
 const all=M.portfolioSplit(rows,M.defaults());assert.equal(all.stockValue,1640);assert.equal(all.cash,3700);assert.equal(all.cashRows.length,2);assert.ok(all.cashRows.every(r=>r.included));
 const some=M.portfolioSplit(rows,{...M.defaults(),rebalance:{...M.defaults().rebalance,cashIds:['c2']}});
 assert.equal(some.cash,700);assert.deepEqual(some.cashRows.map(r=>[r.id,r.name,r.included]),[['c1','甲帳戶',false],['c2','乙帳戶',true]]);
 assert.equal(M.portfolioSplit(rows,{...M.defaults(),rebalance:{...M.defaults().rebalance,cashIds:[]}}).cash,0);
});
test('marketTemperature combines the index history with market series',()=>{
 const n=300,mk=f=>Array.from({length:n},(_,i)=>[day(i),f(i)]);
 const cache={history:{IDX:{rows:series(ramp(n,100,200))}},market:{volume:mk(()=>100),foreignNet:mk(i=>i),foreignFutOI:mk(i=>i),margin:mk(i=>1000+i),pending:3}};
 const s={...M.defaults(),indexCode:'IDX'};
 const t=M.marketTemperature(cache,s);
 assert.equal(Math.round(t.parts.index.value),100);assert.deepEqual(t.missing,[]);assert.equal(t.dataDate,day(n-1));assert.equal(t.days,n);assert.equal(t.pending,3);assert.equal(t.short,false);
 assert.ok(t.step&&['add','normal','pause'].includes(t.step.mode));
 const none=M.marketTemperature({history:{}},M.defaults());assert.equal(none.value,null);assert.deepEqual(none.missing,['index','foreign','margin','volume']);assert.equal(none.dataDate,null);
 const shortCache={history:{},market:{volume:mk(()=>100).slice(-100),foreignNet:[],margin:[],foreignFutOI:[]}};
 const sh=M.marketTemperature(shortCache,M.defaults());assert.equal(sh.short,true);assert.deepEqual(sh.missing,['index','foreign','margin']);
});

/* ---------- Watchlist management: watch / holdingView / groups ---------- */
const live=[{code:'AAA',name:'甲',cls:'台股',shares:10},{code:'USX',name:'乙',cls:'美股',shares:1,fx:32},{code:'BND',name:'丙',cls:'債券',shares:5},{code:'CASH',cls:'現金',shares:1}];
test('old extraWatch becomes watch in 自選 and stays derived on every change',()=>{
 const s=M.normalize({...M.defaults(),indexCode:'IDX',extraWatch:['ABC','XYZ']});
 assert.deepEqual(s.watch.map(w=>[w.code,w.group,w.hidden]),[['ABC','自選',false],['XYZ','自選',false]]);assert.deepEqual(s.extraWatch,['ABC','XYZ']);
 const back=M.normalize(JSON.parse(JSON.stringify(s)));assert.deepEqual(back.watch,s.watch,'round trip');
 const older={...s,extraWatch:['ABC','XYZ','NEW']};assert.deepEqual(M.normalize(older).watch.map(w=>w.code),['ABC','XYZ','NEW'],'codes an older page added are merged');
 const p1={...M.defaults()};delete p1.watch;delete p1.holdingView;delete p1.groups;assert.doesNotThrow(()=>M.validate(p1),'P1 settings still validate');
 const a=M.addWatch(s,{code:' def ',name:'丁',group:'觀察'});assert.deepEqual(a.extraWatch,['ABC','XYZ','DEF']);assert.deepEqual(a.groups,['觀察']);
 assert.deepEqual(M.removeWatch(a,'ABC').extraWatch,['XYZ','DEF']);
 assert.throws(()=>M.addWatch(a,{code:'DEF'}),/已在自選/);assert.throws(()=>M.addWatch(a,{code:'bad code'}),/格式/);assert.throws(()=>M.addWatch(a,{code:'IDX'}),/大盤/);
 assert.throws(()=>M.validate({...a,watch:[...a.watch,a.watch[0]]}),/重複/);
 assert.throws(()=>M.validate({...a,groups:['x','x']}));assert.throws(()=>M.validate({...a,holdingView:{AAA:{group:''}}}));
 assert.equal(s.watch.length,2,'helpers never mutate their input');
});
test('hidden items stay in the service watchlist; removed ones leave it',()=>{
 let s=M.addWatch(M.defaults(),{code:'ABC'});
 const extra=M.watchlist(live,s).find(i=>i.code==='ABC'),hold=M.watchlist(live,s).find(i=>i.code==='AAA');
 s=M.setItemHidden(s,extra,true);s=M.setItemHidden(s,hold,true);
 assert.ok(M.watchlist(live,s).some(i=>i.code==='ABC')&&M.watchlist(live,s).some(i=>i.code==='AAA'));
 assert.equal(M.isHidden(extra,s),true);assert.equal(M.isHidden(hold,s),true);
 s=M.setItemHidden(s,hold,false);assert.deepEqual(s.holdingView,{},'unhiding an untouched holding leaves no override');
 assert.equal(M.watchlist(live,M.removeWatch(s,'ABC')).some(i=>i.code==='ABC'),false);
 assert.equal(M.watchlist(live,M.removeWatch(s,'AAA')).some(i=>i.code==='AAA'),true,'holdings cannot be removed');
});
test('holdings group by class until moved; moved holdings ignore later class changes',()=>{
 let s=M.normalize({...M.defaults(),indexCode:'IDX',us:{indexCode:'',vixCode:''}});const items=M.watchlist(live,s),it=c=>items.find(i=>i.code===c);
 assert.deepEqual(items.map(i=>M.groupOf(i,s,live)),['台股','美股','債券','大盤']);
 s=M.setItemGroup(s,it('AAA'),'核心');assert.equal(M.groupOf(it('AAA'),s,live),'核心');assert.deepEqual(s.groups,['核心']);
 const moved=live.map(r=>r.code==='AAA'?{...r,cls:'美股'}:r);assert.equal(M.groupOf(it('AAA'),s,moved),'核心');
 s=M.setItemGroup(s,it('AAA'),null);assert.equal(M.groupOf(it('AAA'),s,moved),'美股','back to automatic');
 assert.deepEqual(M.groupOrder(items,M.addGroup(s,'觀察'),live),['台股','美股','債券','核心','觀察','大盤']);
});
test('groups: rename, delete puts items back, move reorders',()=>{
 let s=M.addWatch(M.defaults(),{code:'ABC',group:'主題'});const items=M.watchlist(live,s),aaa=items.find(i=>i.code==='AAA');
 s=M.setItemGroup(s,aaa,'主題');s=M.addGroup(s,'其他');
 s=M.renameGroup(s,'主題','科技');assert.equal(s.watch[0].group,'科技');assert.equal(s.holdingView.AAA.group,'科技');assert.deepEqual(s.groups,['科技','其他']);
 assert.deepEqual(M.moveGroup(s,'其他',-1).groups,['其他','科技']);assert.deepEqual(M.moveGroup(s,'其他',1).groups,['科技','其他'],'out of range is a no-op');
 s=M.deleteGroup(s,'科技');assert.equal(s.watch[0].group,'自選');assert.deepEqual(s.holdingView,{});assert.deepEqual(s.groups,['其他']);
 assert.throws(()=>M.renameGroup(s,'其他',''),/1–20/);
});
test('P3 熱力圖：依分組、權重與加權位階，隱藏不計',()=>{
 const live=[{code:'AAA',cls:'台股',shares:100,price:10,fx:1},{code:'ABC',cls:'台股',shares:300,price:10,fx:1},{code:'USX',cls:'美股',shares:1,price:100,fx:30},{code:'CASH',cls:'現金',shares:1,price:9999,fx:1}];
 const rows=[{code:'AAA',group:'台股',position:20},{code:'ABC',group:'台股',position:60},{code:'USX',group:'美股',position:90},{code:'1234',group:'自選',position:40},{code:'LOANX',group:'自選',position:10,hidden:true},{code:'ZZZ',group:'空組',position:null,hidden:true}];
 const g=M.heatmap(rows,live,['美股','台股','自選','空組']);
 assert.deepEqual(g.map(x=>x.name),['美股','台股','自選'],'順序照 order、空組略過');
 const tw=g[1];assert.equal(tw.count,2);assert.equal(Math.round(tw.weight),57);assert.equal(tw.position,50,'(20×1000+60×3000)/4000');
 assert.equal(g[2].position,40,'沒有持有時取平均');assert.equal(g[2].weight,0);assert.equal(g[2].count,1,'隱藏不計');
 assert.equal(Math.round(g.reduce((a,x)=>a+x.weight,0)),100,'現金不算權重');
});
test('P3 美股溫度：設定相容、觀察清單、簡化溫度',()=>{
 const old=M.defaults();delete old.us;const s=M.normalize(old);assert.deepEqual(s.us,{indexCode:'',vixCode:''});
 assert.throws(()=>M.validate({...s,us:{indexCode:'bad code',vixCode:''}}),/美股溫度/);
 s.indexCode='^TWII';s.us={indexCode:'USX',vixCode:'^VIX'};M.validate(s);
 const list=M.watchlist([],s);assert.deepEqual(list.map(i=>i.code),['^TWII','USX','^VIX']);
 assert.equal(M.groupOf(list[0],s,[]),M.INDEX_GROUP);assert.equal(M.groupOf(list[2],s,[]),M.US_GROUP);
 assert.equal(M.usTemperature({history:{}},s).value,null);
 const idx=series(ramp(250,100,200)),vix=series(ramp(250,40,10));   // index at its high, VIX at its low
 const t=M.usTemperature({history:{USX:{rows:idx},'^VIX':{rows:vix}}},s);
 assert.ok(Math.abs(t.value-(100*0.6+(100-0.2)*0.4))<0.5,'位階 100、VIX 最低 → 接近 100');assert.equal(t.level.name,'過熱');assert.deepEqual(t.missing,[]);
 const only=M.usTemperature({history:{USX:{rows:series(ramp(250,200,100))}}},s);assert.equal(Math.round(only.value),0);assert.deepEqual(only.missing,['vix']);assert.equal(only.level.name,'低溫');
});
test('new data gets neutral defaults; saved settings never change (2026-12-03)',()=>{
 const d=M.defaults();
 assert.equal(d.rebalance.cashFloor,0);assert.equal(d.temperature.steps.length,3,'2026-12-10: 3-step 長期投入 default');
 assert.deepEqual(d.temperature.steps.map(x=>x.mode),['add','normal','pause']);
 assert.deepEqual(M.normalize(null),d,'no market section: neutral defaults');
 const again=M.normalize(JSON.parse(JSON.stringify(M.normalize(null))));
 assert.deepEqual(again,d,'neutral defaults survive save and reload without migration');
 const mine={...M.defaults(),rebalance:{base:'total',cashFloor:500000,cashFloorCurrency:'TWD',cashIds:['c1']},temperature:{...M.defaultTemperature(),steps:[{max:30,equity:[90,100],mode:'add'},{max:60,equity:[85,95],mode:'normal'},{max:80,equity:[80,95],mode:'normal'},{max:100,equity:[80,90],mode:'pause'}]}};
 const before=JSON.stringify(mine);
 assert.equal(JSON.stringify(M.normalize(JSON.parse(before))),before,'existing full settings are unchanged');
});

test('rebalance band: 長期投入 uses the step table, 再平衡 uses 100 − T÷2 ± tolerance (2026-12-09)',()=>{
 const d=M.defaults();assert.equal(d.rebalance.style,'balance');assert.equal(d.rebalance.smoothDays,5);
 assert.deepEqual(M.rebalanceBand(40,d).equity,[74,86],'2026-12-10: default tolerance ±6');assert.equal(M.rebalanceBand(40,d).target,80);
 assert.deepEqual(M.rebalanceBand(40,{...d,rebalance:{...d.rebalance,tolerance:2.5}}).equity,[77.5,82.5]);
 assert.deepEqual(M.rebalanceBand(10,{...d,rebalance:{...d.rebalance,tolerance:10}}).equity,[85,100],'clamped to 100');
 const long=M.rebalanceBand(40,d,'long');assert.equal(long.style,'long');assert.deepEqual(long.equity,[85,95]);
 assert.equal(M.rebalanceBand(95,d,'long').mode,'pause');assert.equal(M.rebalanceBand(null,d),null);
 const saved=M.normalize({version:1,indexCode:'',extraWatch:[],rebalance:{base:'total',cashFloor:0,cashFloorCurrency:'TWD',cashIds:[]}});
 assert.equal(saved.rebalance.style,undefined,'settings saved before the style existed pick it at runtime');
 for(const bad of [{style:'x'},{smoothDays:0},{smoothDays:2.5},{tolerance:-1},{tolerance:30}])assert.throws(()=>M.validate({...d,rebalance:{...d.rebalance,...bad}}));
});

test('safety setup: amounts wait for setupAt or a floor above 0 (2026-12-10)',()=>{
 const d=M.defaults();assert.equal(M.rebalanceReady(d),false,'new data: floor 0, not confirmed');
 d.rebalance.setupAt='2026-12-10';M.validate(d);assert.equal(M.rebalanceReady(d),true,'confirmed, even with floor 0');
 const old=M.defaults();old.rebalance.cashFloor=20000;assert.equal(M.rebalanceReady(old),true,'a floor set before the setup step counts');
 assert.equal(M.rebalanceReady(M.normalize({rebalance:{base:'total',cashFloor:0,cashFloorCurrency:'TWD'}})),true,'old owner data keeps its saved floor');
 assert.throws(()=>{const x=M.defaults();x.rebalance.setupAt='12/10';M.validate(x);},/設定日期/);
});

test('第 2 批: hysteresis, hot action, monthly pacing, migration (2026-12-10)',()=>{
 const d=M.defaults(),st=d.temperature.steps;
 assert.equal(M.stepWithHysteresis([25,31,31.9],st),0,'stays until 2 points past the boundary');assert.equal(M.stepWithHysteresis([25,32.1],st),1);
 assert.equal(M.stepWithHysteresis([35,28.5],st),1);assert.equal(M.stepWithHysteresis([35,27.9],st),0);
 const b=M.rebalanceBand(31,d,'long',[25,29,31]);assert.deepEqual(b.equity,[90,100]);assert.equal(b.held,true);
 assert.equal(M.rebalance({stockValue:97,cash:3,equity:[85,95],hotAction:'pause'}).action,'hot');assert.equal(M.rebalance({stockValue:97,cash:3,equity:[85,95],hotAction:'trim'}).action,'trim');
 assert.equal(M.rebalance({stockValue:97,cash:3,equity:[85,95]}).action,'trim','old callers keep trim');
 const none=M.pacePlan({stockValue:600,cash:400,lo:70,cashFloor:0,monthlyDca:0,months:10});
 assert.equal(none.dcaMonths,null);assert.equal(none.covered,false);assert.ok(Math.abs(none.extraTotal-100)<1e-9);assert.ok(Math.abs(none.extraMonthly-10)<1e-9);
 const dcaOnly=M.pacePlan({stockValue:600,cash:400,lo:70,monthlyDca:100,months:12});assert.equal(dcaOnly.covered,true);assert.equal(dcaOnly.dcaMonths,4,'100 ÷ (100 × 0.3) → 4 months');
 const mixed=M.pacePlan({stockValue:600,cash:400,lo:70,monthlyDca:10,months:6});assert.equal(mixed.covered,false);assert.ok(Math.abs(mixed.extraTotal-(0.7*1060-660))<1e-9);
 const floor=M.pacePlan({stockValue:600,cash:400,lo:90,cashFloor:350,months:6});assert.equal(floor.limited,true);assert.equal(floor.extraTotal,50);
 assert.equal(M.pacePlan({stockValue:800,cash:200,lo:70}).covered,true);
 const old=M.normalize({rebalance:{base:'total',cashFloor:0,cashFloorCurrency:'TWD',cashIds:null},temperature:{...M.defaultTemperature(),steps:[{max:20,equity:[90,100],mode:'add'},{max:40,equity:[80,90],mode:'normal'},{max:60,equity:[70,80],mode:'normal'},{max:80,equity:[60,70],mode:'normal'},{max:100,equity:[50,60],mode:'pause'}]}});
 assert.equal(old.temperature.steps.length,3,'untouched old 5-step default moves to the new default');assert.equal(old.showRisk,undefined,'older settings keep showing 風控溫度');
 assert.equal(d.showRisk,false);
 for(const bad of [{hotAction:'sell'},{pace:{cold:0,neutral:12}},{pace:{cold:6}}])assert.throws(()=>M.validate({...d,rebalance:{...d.rebalance,...bad}}));
 assert.throws(()=>M.validate({...d,showRisk:'yes'}));
});
test('第 4 批 可信度：stepBounds, trustLevel, adviceUpsert, adviceDiff (2026-12-10)',()=>{
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ≈ ${b}`);
 const steps=[{max:30,equity:[90,100]},{max:70,equity:[85,95]},{max:100,equity:[80,90]}];
 assert.deepEqual(M.stepBounds(0,steps),{down:null,up:32});assert.deepEqual(M.stepBounds(1,steps),{down:28,up:72});assert.deepEqual(M.stepBounds(2,steps),{down:68,up:null});
 assert.equal(M.stepBounds(5,steps),null);
 assert.equal(M.trustLevel({missing:1,age:0}),'low');assert.equal(M.trustLevel({age:6}),'low');assert.equal(M.trustLevel({age:null}),'low');
 assert.equal(M.trustLevel({age:1,fixed:0,mae:1.5}),'high');assert.equal(M.trustLevel({age:1,fixed:2,mae:1.5}),'mid');
 assert.equal(M.trustLevel({age:1,fixed:0,mae:4}),'mid');assert.equal(M.trustLevel({age:1,mae:4.1}),'low');assert.equal(M.trustLevel({age:0,fixed:3}),'mid');
 let log=M.adviceUpsert([],{d:'2026-12-09',t:50,lo:85,hi:95,cur:80,act:'add',kind:'monthly',amt:30000});
 log=M.adviceUpsert(log,{d:'2026-12-10',t:47,lo:85,hi:95,cur:79,act:'add',kind:'monthly',amt:32000});
 log=M.adviceUpsert(log,{d:'2026-12-10',t:46.5,lo:85,hi:95,cur:79,act:'add',kind:'monthly',amt:33000});
 assert.deepEqual(log.map(x=>x.d),['2026-12-09','2026-12-10'],'one entry per day, the last write wins');
 assert.equal(M.adviceUpsert(Array.from({length:130},(_,i)=>({d:`2026-${String(1+Math.floor(i/28)).padStart(2,'0')}-${String(1+i%28).padStart(2,'0')}`})),{d:'2026-12-31'}).length,120);
 const d=M.adviceDiff(log[0],log[1]);
 assert.equal(d.date,'2026-12-09');near(d.dt,-3.5);assert.equal(d.bandSame,true);assert.equal(d.actSame,true);assert.equal(d.damt,3000);near(d.dcur,-1);
 assert.equal(M.adviceDiff(log[0],{...log[1],kind:'add'}).damt,null,'different kinds of amount are not compared');
 assert.equal(M.adviceDiff(null,log[1]),null);
});
// 2026-12-11 第 5 批：不動區、分批進度、市場分頁小圓點
test('noMove, batchStep and adviceChanged',()=>{
 assert.equal(M.noMove({action:'add',amount:9000},1000000),true,'under 1% of total assets');
 assert.equal(M.noMove({action:'add',amount:10000},1000000),false,'exactly 1% is a real gap');
 assert.equal(M.noMove({action:'trim',amount:5000},1000000),true);
 assert.equal(M.noMove({action:'add',amount:5000,floorHit:true},1000000),false,'the safety cash stops it anyway');
 assert.equal(M.noMove({action:'hold',amount:0},1000000),false);
 // A small amount (< 10% of the cash) does not start a plan.
 assert.deepEqual(M.batchStep(null,{at:'T0',st:'balance',amount:20000,cash:300000}),{plan:null});
 const s1=M.batchStep(null,{at:'T0',st:'balance',amount:180000,cash:300000});
 assert.deepEqual(s1.plan,{at:'T0',st:'balance',total:180000,n:3});assert.equal(s1.done,0);assert.equal(s1.per,60000);
 // Nothing bought yet and the gap grew: follow it. Once a buy is recorded, the total stays.
 assert.equal(M.batchStep(s1.plan,{at:'T1',st:'balance',amount:210000,cash:300000,buys:0}).plan.total,210000);
 const s2=M.batchStep(s1.plan,{at:'T1',st:'balance',amount:125000,cash:240000,buys:1});
 assert.equal(s2.plan,s1.plan,'the plan keeps its start time');assert.equal(s2.done,1);assert.equal(s2.remain,125000);
 assert.equal(M.batchStep(s1.plan,{at:'T1',st:'balance',amount:130000,cash:240000,buys:1}).plan.total,180000);
 // Progress continues even when the rest is under 10% of the cash; more buys than batches count as all done.
 const s3=M.batchStep(s1.plan,{at:'T2',st:'balance',amount:8000,cash:200000,buys:5});assert.equal(s3.done,3);assert.equal(s3.n,3);
 assert.deepEqual(M.batchStep(s1.plan,{at:'T2',st:'balance',amount:0,cash:200000,buys:2}),{plan:null},'nothing left to add clears it');
 assert.equal(M.batchStep(s1.plan,{at:'T2',st:'long',amount:180000,cash:300000}).plan.st,'long','another style starts over');
 const seen={st:'long',act:'add',lo:85,hi:95};
 assert.equal(M.adviceChanged(seen,{...seen}),false);
 assert.equal(M.adviceChanged(seen,{...seen,lo:90,hi:100}),true,'長期投入: a new step');
 assert.equal(M.adviceChanged({...seen,st:'balance'},{...seen,st:'balance',lo:70,hi:82}),false,'溫度調節: the band moves daily');
 assert.equal(M.adviceChanged({...seen,st:'balance'},{...seen,st:'balance',act:'hold'}),true,'any style: the action changed');
 assert.equal(M.adviceChanged(seen,{...seen,st:'balance',act:'hold'}),false,'a style change is not a market change');
 assert.equal(M.adviceChanged(null,seen),false);
});
