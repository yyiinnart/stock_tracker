const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../market-core.js');
const day=i=>new Date(Date.UTC(2026,0,1)+i*864e5).toISOString().slice(0,10);
const series=(closes,vol=1000)=>closes.map((c,i)=>[day(i),c,typeof vol==='function'?vol(i):vol]);
const ramp=(n,from,to)=>Array.from({length:n},(_,i)=>from+(to-from)*i/(n-1));

test('defaults validate and contain no tickers',()=>{const d=M.defaults();M.validate(d);assert.equal(d.indexCode,'');assert.deepEqual(d.extraWatch,[]);});
test('normalize fills missing sections and keeps user values',()=>{const s=M.normalize({version:1,indexCode:'IDX',extraWatch:['ABC'],labels:{valueMaxPosition:25}});assert.equal(s.labels.valueMaxPosition,25);assert.equal(s.labels.heatMinPosition,70);assert.equal(s.position.lookback,250);assert.equal(s.rebalance.cashFloor,0);});
test('validate rejects bad settings',()=>{
 const bad=[{...M.defaults(),version:2},{...M.defaults(),indexCode:'bad code!'},{...M.defaults(),position:{lookback:50,bands:[20,40,60,80]}},{...M.defaults(),position:{lookback:250,bands:[40,20,60,80]}},{...M.defaults(),rebalance:{base:'total',cashFloor:-1,cashFloorCurrency:'TWD'}}];
 for(const b of bad)assert.throws(()=>M.validate(b));
 assert.doesNotThrow(()=>M.validate(undefined));
});
test('watchlist includes every holding except cash, loans and sold rows; adds index and extras once',()=>{
 const live=[{code:'AAA',cls:'台股',shares:10,fx:1,name:'甲'},{code:'USX',cls:'美股',shares:1,fx:32},{code:'CASH',cls:'現金',shares:1},{code:'LOAN',cls:'貸款'},{code:'SOLD',cls:'台股',shares:0,fx:1},{code:'AAA',cls:'台股',shares:5,fx:1},{code:'NOSH',cls:'台股',fx:1}];
 const list=M.watchlist(live,{...M.defaults(),indexCode:'^IDX',extraWatch:['AAA','1234']});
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
