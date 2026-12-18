const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const token='b'.repeat(64);
function yahoo(days,start=100,step=1){const base=Date.UTC(2026,0,5)/1000;return JSON.stringify({chart:{result:[{meta:{gmtoffset:28800},timestamp:Array.from({length:days},(_,i)=>base+i*86400-28800+3600),indicators:{quote:[{close:Array.from({length:days},(_,i)=>start+i*step),volume:Array.from({length:days},()=>1000)}],adjclose:[{adjclose:Array.from({length:days},(_,i)=>i===1?null:start+i*step)}]}}]}});}
function service({routes={},watch=[]}={}){
 const props={MARKET_TOKEN:token,MARKET_WATCHLIST:JSON.stringify(watch)};let content='',trashed=false,locks=0;const calls=[],triggers=[],installed=[];
 const file={getId:()=>'file',isTrashed:()=>trashed,getBlob:()=>({getDataAsString:()=>content}),setContent:s=>{content=s;}};
 const folder={getId:()=>'folder',isTrashed:()=>false,getFilesByName:()=>({hasNext:()=>!!content,next:()=>file}),createFile:(n,s)=>{content=s;return file;}};
 const respond=(url,opt)=>{calls.push(url);const key=Object.keys(routes).find(k=>url.includes(k));let r=key?routes[key]:{code:404,body:''};if(typeof r==='function')r=r(url,opt);return {getResponseCode:()=>r.code??200,getContentText:()=>r.body};};
 const newTrigger=name=>{const t={name,spec:{}};const b={timeBased:()=>b,everyDays:d=>{t.spec.days=d;return b;},everyMinutes:m=>{t.spec.minutes=m;return b;},atHour:h=>{triggers.push(h);t.spec.hour=h;return b;},nearMinute:m=>{t.spec.minute=m;return b;},create:()=>{const o={getHandlerFunction:()=>name,spec:t.spec};installed.push(o);return o;}};return b;};
 const c={PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;}})},DriveApp:{getFileById:()=>file,getFolderById:()=>folder,createFolder:()=>folder},MimeType:{PLAIN_TEXT:'text/plain'},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})},LockService:{getScriptLock:()=>({waitLock(){locks++;},releaseLock(){locks--;}})},UrlFetchApp:{fetchAll:reqs=>reqs.map(r=>respond(r.url)),fetch:(url,opt)=>respond(url,opt)},Utilities:{sleep(){}},ScriptApp:{getProjectTriggers:()=>installed.slice(),deleteTrigger(t){const i=installed.indexOf(t);if(i>=0)installed.splice(i,1);},newTrigger}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('market-service/Code.gs','utf8'),c);
 return {c,props,calls,triggers,installed,call:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({token,...r})}})),raw:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify(r)}})),get content(){return content?JSON.parse(content):null;},setContent:v=>{content=JSON.stringify(v);},trash:()=>{trashed=true;},locks:()=>locks};
}
test('rejects wrong token and identifies itself',()=>{const s=service();assert.equal(s.raw({method:'getMarket',token:'x'}).ok,false);assert.equal(JSON.parse(s.c.doGet()).service,'stock-tracker-market');assert.equal(s.call({method:'info'}).api,1);delete s.props.MARKET_TOKEN;assert.equal(s.call({method:'info'}).ok,false);});
test('setWatchlist validates and de-duplicates',()=>{
 const s=service();assert.equal(s.call({method:'setWatchlist',items:[{code:'AAA',market:'TW'},{code:'AAA',market:'TW'},{code:'BBB',market:'US'}]}).count,2);
 assert.deepEqual(JSON.parse(s.props.MARKET_WATCHLIST).map(i=>i.code),['AAA','BBB']);
 assert.equal(s.call({method:'setWatchlist',items:[{code:'bad code',market:'TW'}]}).ok,false);
 assert.equal(s.call({method:'setWatchlist',items:[{code:'AAA',market:'XX'}]}).ok,false);
 assert.equal(s.call({method:'setWatchlist',items:Array.from({length:81},(_,i)=>({code:'C'+i,market:'US'}))}).ok,false);
 assert.equal(s.locks(),0);
});
test('update uses Yahoo, tries .TWO after .TW, prefers adjusted close and stores date rows',()=>{
 const s=service({watch:[{code:'AAA',market:'TW'},{code:'OTC',market:'TW'},{code:'USX',market:'US'}],routes:{'AAA.TW?':{body:yahoo(3)},'OTC.TWO?':{body:yahoo(2,50)},'/USX?':{body:yahoo(2,10)}}});
 const r=s.call({method:'refresh'});assert.equal(r.ok,true);assert.deepEqual(r.errors,[]);
 const h=s.content.history;assert.equal(h.AAA.symbol,'AAA.TW');assert.equal(h.OTC.symbol,'OTC.TWO');assert.equal(h.USX.source,'yahoo');
 assert.deepEqual(h.AAA.rows[0],['2026-01-05',100,1000]);assert.equal(h.AAA.rows[1][1],101);
 assert.ok(s.calls.some(u=>u.includes('OTC.TW?'))&&s.calls.some(u=>u.includes('OTC.TWO?')));
 const g=s.call({method:'getMarket'});assert.equal(g.market.history.AAA.rows.length,3);assert.equal(g.watchlist.length,3);
});
test('TWSE fallback parses ROC dates and commas when Yahoo fails',()=>{
 const body=JSON.stringify({stat:'OK',data:[['115/11/02','1,234,000','0','10','11','9','10.50','+0.1','5'],['115/11/03','2,000','0','10','11','9','11.00','+0.5','5']]});
 const s=service({watch:[{code:'0099',market:'TW'}],routes:{'STOCK_DAY':{body}}});
 s.call({method:'refresh'});const h=s.content.history['0099'];assert.equal(h.source,'twse');assert.deepEqual(h.rows.slice(0,2),[['2026-11-02',10.5,1234000],['2026-11-03',11,2000]]);
});
test('failures keep old history, record errors, and removed codes expire after 30 days',()=>{
 const old=new Date(Date.now()-40*864e5).toISOString(),recent=new Date(Date.now()-5*864e5).toISOString();
 const s=service({watch:[{code:'KEEP',market:'US'}]});
 s.setContent({api:1,history:{KEEP:{rows:[['2026-01-01',5,null]],lastSeen:recent},GONE:{rows:[],lastSeen:old},RECENT:{rows:[],lastSeen:recent}},errors:[]});
 const r=s.call({method:'refresh'});assert.equal(r.errors[0].code,'KEEP');
 const h=s.content.history;assert.deepEqual(h.KEEP.rows,[['2026-01-01',5,null]]);assert.ok(h.KEEP.error);assert.equal(h.GONE,undefined);assert.ok(h.RECENT);
});
test('merge replaces same-date rows and caps history length',()=>{const s=service();const rows=s.c.mergeRows_(Array.from({length:400},(_,i)=>['d'+String(i).padStart(3,'0'),1,null]),[['d399',9,null]]);assert.equal(rows.length,320);assert.deepEqual(rows.at(-1),['d399',9,null]);});
test('installTriggers schedules 07:00 and 21:30 and trashed file is reported',()=>{
 const s=service();s.c.installTriggers();s.c.installTriggers();
 const daily=s.installed.filter(t=>t.getHandlerFunction()==='updateMarket').map(t=>[t.spec.hour,t.spec.minute??null]);
 assert.deepEqual(daily,[[7,null],[21,30]],'reinstalling replaces, never duplicates');
 s.trash();assert.match(s.call({method:'getMarket'}).error,/垃圾桶/);
});

/* ---------- P2 market-wide data ---------- */
const tpe=n=>new Date(Date.now()+8*3600e3-n*864e5).toISOString().slice(0,10);
const roc=d=>`${+d.slice(0,4)-1911}/${d.slice(5,7)}/${d.slice(8,10)}`;
const D1=tpe(12),D2=tpe(11);
const fmtqik=JSON.stringify({stat:'OK',data:[[roc(D1),'1','400,000,000,000','1','20,000.5','1'],[roc(D2),'1','500,000,000,000','1','20,100','1']]});
const bfi=JSON.stringify({stat:'OK',data:[['自營商(自行買賣)','1','1','-5'],['投信','1','1','7'],['外資及陸資(不含外資自營商)','1','1','1,000'],['外資自營商','1','1','-200'],['合計','1','1','802']]});
const margn=JSON.stringify({stat:'OK',tables:[{title:'信用交易統計',data:[['融資(交易單位)','1','1','1','1','8,000'],['融券(交易單位)','1','1','1','1','9'],['融資金額(仟元)','1','1','1','1','430,000,000']]},{title:'融資融券彙總',data:[]}]});
const csv=['日期,商品名稱,身份別,a,b,c,d,e,f,g,h,i,j,多空未平倉口數淨額,k',`${D1.replace(/-/g,'/')},臺股期貨,外資及陸資,1,1,1,1,1,1,1,1,1,1,-90000,1`,`${D1.replace(/-/g,'/')},臺股期貨,投信,1,1,1,1,1,1,1,1,1,1,5,1`,`${D2.replace(/-/g,'/')},臺股期貨,外資及陸資,1,1,1,1,1,1,1,1,1,1,-80000,1`].join('\r\n');
const fngX=d=>Date.parse(d+'T00:00:00Z');
const fngBody=JSON.stringify({fear_and_greed:{score:23.5},fear_and_greed_historical:{data:[{x:fngX(D1),y:31.2857},{x:fngX(D2),y:29.28571},{x:fngX(D2)+15*3600e3,y:28.5},{x:fngX(D2)+864e5,y:'bad'}]}});
const cbcRow=(d,v)=>`<tr>\n <td data-th="標題(日期)"><span>${d.replace(/-/g,'/')}</span></td>\n <td data-th="NTD/USD"><span>${v}</span></td>\n</tr>`;
const cbcBody=`<table class="rwd-table"><tr><th>標題(日期)</th><th>NTD/USD</th></tr>${cbcRow(D2,'33.120')}${cbcRow(D1,'33.098')}<tr><td><span>2026/01/01</span></td><td><span>999</span></td></tr></table>`;
// 2026-12-19: 發行量加權股價指數歷史資料 (位階 KD). The last row is inconsistent (high below low) and is skipped.
const hlBody=JSON.stringify({stat:'OK',fields:['日期','開盤指數','最高指數','最低指數','收盤指數'],data:[[roc(D1),'20,000.00','20,300.50','19,900.00','20,000.50'],[roc(D2),'20,000.00','20,200.00','20,050.00','20,100.00'],['115/01/02','1','1','2','1']]});
const marketRoutes=extra=>({fearandgreed:{body:fngBody},'lp-645-1.html':{body:cbcBody},FMTQIK:{body:fmtqik},MI_5MINS_HIST:{body:hlBody},BFI82U:{body:bfi},MI_MARGN:{body:margn},futContractsDateDown:{body:csv},...extra});
test('market data: turnover, foreign net, margin and futures OI are parsed into date series',()=>{
 const s=service({routes:marketRoutes()});const r=s.call({method:'refresh'});
 assert.equal(r.ok,true);assert.deepEqual(r.marketErrors,[]);assert.equal(r.marketPending,0);
 const m=s.content.market;
 assert.deepEqual(m.volume,[[D1,400e9],[D2,500e9]]);
 assert.deepEqual(m.foreignNet,[[D1,800],[D2,800]],'only rows starting with 外資 are summed');
 assert.deepEqual(m.margin,[[D1,430e6],[D2,430e6]]);
 assert.deepEqual(m.foreignFutOI,[[D1,-90000],[D2,-80000]]);
 assert.equal(s.installed.filter(t=>t.getHandlerFunction()==='backfillMarket').length,0);
 const calls=s.calls.length;s.call({method:'refresh'});
 const again=s.calls.slice(calls);
 assert.equal(again.filter(u=>u.includes('BFI82U')||u.includes('MI_MARGN')).length,0,'known days are not refetched');
 assert.ok(again.filter(u=>u.includes('FMTQIK')).length<=2,'only the last two months are refreshed');
 assert.equal(s.content.history&&typeof s.content.history,'object','price history kept alongside');
});
test('market data: the TAIEX daily high／low (位階 KD) — 3 months once, then the last two; failures keep old rows',()=>{
 const s=service({routes:marketRoutes()});s.call({method:'refresh'});
 assert.deepEqual(s.content.market.taiex,[[D1,20300.5,19900,20000.5],[D2,20200,20050,20100]]);
 assert.equal(s.calls.filter(u=>u.includes('/TAIEX/MI_5MINS_HIST?date=')).length,3,'first run: the last 3 months');
 let n=s.calls.length;s.call({method:'refresh'});
 assert.equal(s.calls.slice(n).filter(u=>u.includes('MI_5MINS_HIST')).length,2,'later: the current and previous month');
 const t=service({routes:marketRoutes({MI_5MINS_HIST:{body:JSON.stringify({stat:'OK',data:[]})}})});
 t.setContent({api:1,history:{},errors:[],market:{taiex:[[D1,2,1,1.5]]}});t.call({method:'refresh'});
 assert.deepEqual(t.content.market.taiex,[[D1,2,1,1.5]],'an empty month keeps the stored rows');
});
test('Yahoo rows of the 大盤 index (role tw) also carry the day high and low; other codes do not',()=>{
 const body=d=>{const j=JSON.parse(yahoo(2));const q=j.chart.result[0].indicators.quote[0];q.high=[110,111];q.low=[90,null];return JSON.stringify(j);};
 const s=service({watch:[{code:'^TWII',market:'RAW',role:'tw'},{code:'AAA',market:'TW'}],routes:{'%5ETWII?':{body:body()},'AAA.TW?':{body:body()}}});
 s.call({method:'refresh'});const h=s.content.history;
 assert.deepEqual(h['^TWII'].rows[0],['2026-01-05',100,1000,110,90]);
 assert.deepEqual(h['^TWII'].rows[1],['2026-01-06',101,1000],'no low that day: close and volume only');
 assert.deepEqual(h.AAA.rows[0],['2026-01-05',100,1000]);
});
// 2026-12-19: CNN and 央行 run first and outside the time budget, so a short refresh from the page still gets them.
test('market data: CNN and the 央行 rate are fetched even when no time is left for TWSE',()=>{
 const s=service({routes:marketRoutes()});s.c.updateMarketData_(-1000);
 const m=s.content.market;assert.ok(m.fearGreed.length>0,'散戶 source');assert.deepEqual(m.usdTwd,[[D1,33.098],[D2,33.12]],'外資 source');
 assert.equal(s.calls.filter(u=>u.includes('twse')).length,0,'no TWSE request without budget');
});
test('market data: a TWSE refusal pauses TWSE for 3 hours and stops the backfill polling',()=>{
 let blocked=true;
 const s=service({routes:marketRoutes({BFI82U:()=>blocked?{code:307,body:''}:{body:bfi}})});
 const r=s.call({method:'refresh'});
 assert.match(r.marketErrors[0].error,/暫停 3 小時/);assert.ok(r.marketPending>0);
 assert.equal(s.calls.filter(u=>u.includes('MI_MARGN')).length,0,'no further TWSE calls after a refusal');
 assert.equal(s.installed.filter(t=>t.getHandlerFunction()==='backfillMarket').length,0,'no polling while refused');
 blocked=false;const n=s.calls.length;s.call({method:'refresh'});
 assert.equal(s.calls.slice(n).filter(u=>u.includes('twse')).length,0,'still paused');
 assert.match(s.content.market.errors[0].error,/暫停到/);
 s.props.TWSE_BLOCKED_UNTIL=String(Date.now()-1);
 const r3=s.call({method:'refresh'});assert.equal(r3.marketPending,0);assert.equal(s.content.market.foreignNet.length,2);
});
test('market data: backfill trigger is created for pending days and removes itself',()=>{
 const s=service({routes:marketRoutes()});
 s.props.TWSE_DAY_COUNT=JSON.stringify({day:new Date(Date.now()+8*3600e3).toISOString().slice(0,10),n:149});
 const r=s.call({method:'refresh'});
 assert.match(r.marketErrors.at(-1).error,/上限/);
 assert.equal(s.installed.filter(t=>t.getHandlerFunction()==='backfillMarket').length,0,'cap counts as refused: no polling');
 s.props.TWSE_DAY_COUNT='{}';
 s.c.ensureBackfill_();s.c.ensureBackfill_();
 assert.equal(s.installed.filter(t=>t.getHandlerFunction()==='backfillMarket').length,1,'never duplicated');
 assert.equal(s.installed.find(t=>t.getHandlerFunction()==='backfillMarket').spec.minutes,10);
 const b=s.c.backfillMarket();assert.equal(b.pending,0);
 assert.equal(s.installed.filter(t=>t.getHandlerFunction()==='backfillMarket').length,0);
 assert.ok(JSON.parse(s.props.TWSE_DAY_COUNT).n>0,'requests are counted per day');
});
test('importMarket merges locally fetched history and is validated',()=>{
 const s=service({routes:marketRoutes()});
 s.setContent({api:1,history:{},errors:[],market:{volume:[[D1,1]],foreignNet:[],margin:[],foreignFutOI:[]}});
 const r=s.call({method:'importMarket',series:{volume:[[D1,400e9],[D2,500e9]],foreignNet:[[D1,800]],margin:[],foreignFutOI:[[D2,-1]]}});
 assert.equal(r.ok,true);assert.equal(r.imported,4);
 const m=s.content.market;assert.deepEqual(m.volume,[[D1,400e9],[D2,500e9]]);assert.deepEqual(m.foreignNet,[[D1,800]]);assert.ok(m.importedAt);
 assert.equal(s.call({method:'importMarket',series:{volume:[['bad',1]]}}).ok,false);
 assert.equal(s.call({method:'importMarket',series:{volume:[[D1,'1']]}}).ok,false);
 assert.equal(s.raw({method:'importMarket',token:'x',series:{}}).ok,false);
 const n=s.calls.length;s.call({method:'refresh'});
 assert.equal(s.calls.slice(n).filter(u=>u.includes('BFI82U')&&u.includes(D1.replace(/-/g,''))).length,0,'imported days are not refetched');
});
test('market data: old days with no data are remembered and not refetched',()=>{
 const s=service({routes:marketRoutes({BFI82U:{body:JSON.stringify({stat:'很抱歉，沒有符合條件的資料!'})}})});
 s.call({method:'refresh'});
 assert.deepEqual(s.content.market.checkedEmpty.foreignNet,[D1,D2]);assert.deepEqual(s.content.market.foreignNet,[]);
 const n=s.calls.length;s.call({method:'refresh'});
 assert.equal(s.calls.slice(n).filter(u=>u.includes('BFI82U')).length,0);
});
test('market data: a run already in progress is skipped and prices still update',()=>{
 const s=service({watch:[{code:'USX',market:'US'}],routes:marketRoutes({'/USX?':{body:yahoo(2,10)}})});
 s.props.MARKET_FETCHING=String(Date.now());
 const r=s.call({method:'refresh'});assert.equal(r.ok,true);assert.ok(s.content.history.USX);
 assert.equal(s.calls.filter(u=>u.includes('FMTQIK')).length,0);
 s.props.MARKET_FETCHING=String(Date.now()-7*60e3);s.call({method:'refresh'});
 assert.ok(s.calls.some(u=>u.includes('FMTQIK')),'a stale guard older than 6 minutes is ignored');
 assert.equal(s.props.MARKET_FETCHING,'0');
});
test('market data: futures failure is reported without losing TWSE series',()=>{
 const s=service({routes:marketRoutes({futContractsDateDown:{code:500,body:''}})});
 const r=s.call({method:'refresh'});assert.match(r.marketErrors[0].error,/期交所/);
 assert.equal(s.content.market.volume.length,2);assert.deepEqual(s.content.market.foreignFutOI,[]);
});
// 2026-12-11: the program version stamped by build-cloud.cjs is reported by info/getMarket/doGet and matches the app's copy.
test('reports the stamped program version',()=>{
 const crypto=require('node:crypto'),gs=fs.readFileSync('market-service/Code.gs','utf8'),code=(gs.match(/var MARKET_CODE='([^']*)';/)||[])[1];
 assert.match(code,/^[a-f0-9]{10}$/,'run node build-cloud.cjs first');
 assert.equal(crypto.createHash('sha256').update(gs.replace(/var MARKET_CODE='[^']*';/,"var MARKET_CODE='';")).digest('hex').slice(0,10),code,'the stamp matches the content');
 assert.equal((fs.readFileSync('market.js','utf8').match(/const MARKET_CODE_LATEST='([^']*)';/)||[])[1],code,'market.js has the same version');
 const s=service();assert.equal(s.call({method:'info'}).code,code);assert.equal(s.call({method:'getMarket'}).code,code);assert.equal(JSON.parse(s.c.doGet()).code,code);
});
// 2026-12-15: CNN Fear & Greed for the 台股溫度 散戶 item.
test('market data: CNN Fear & Greed is stored by US date; a failure keeps the old series',()=>{
 const s=service({routes:marketRoutes()});s.call({method:'refresh'});
 assert.deepEqual(s.content.market.fearGreed,[[D1,31.29],[D2,28.5]],'a later intraday point replaces that day; bad values are skipped');
 assert.ok(s.calls.some(u=>u.includes('fearandgreed/graphdata/')));
 const t=service({routes:marketRoutes({fearandgreed:{code:418,body:''}})});t.setContent({api:1,history:{},errors:[],market:{fearGreed:[[D1,40]]}});
 const r=t.call({method:'refresh'});assert.ok(r.marketErrors.some(e=>e.source==='cnn'&&/418/.test(e.error)));
 assert.deepEqual(t.content.market.fearGreed,[[D1,40]]);
 assert.equal(t.c.fearGreedDate_(Date.parse('2026-12-15T20:30:00Z')),'2026-12-15','non-midnight points read in US Eastern time');
});
// 2026-12-17: 央行新臺幣/美元銀行間收盤匯率 for the 台股溫度 外資 item.
test('market data: the central bank NTD/USD closing rates are stored by date; a failure keeps the old series',()=>{
 const s=service({routes:marketRoutes()});s.call({method:'refresh'});
 assert.deepEqual(s.content.market.usdTwd,[[D1,33.098],[D2,33.12]],'rows parsed from the table; out-of-range values skipped');
 assert.ok(s.calls.some(u=>u.includes('cbc.gov.tw/tw/lp-645-1.html')));
 const t=service({routes:marketRoutes({'lp-645-1.html':{code:503,body:''}})});t.setContent({api:1,history:{},errors:[],market:{usdTwd:[[D1,33]]}});
 const r=t.call({method:'refresh'});assert.ok(r.marketErrors.some(e=>e.source==='cbc'&&/503/.test(e.error)));
 assert.deepEqual(t.content.market.usdTwd,[[D1,33]]);
 const g=service({routes:marketRoutes({'lp-645-1.html':{body:'<html>維護中</html>'}})});assert.ok(g.call({method:'refresh'}).marketErrors.some(e=>e.source==='cbc'));
});
