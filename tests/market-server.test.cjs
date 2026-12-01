const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const token='b'.repeat(64);
function yahoo(days,start=100,step=1){const base=Date.UTC(2026,0,5)/1000;return JSON.stringify({chart:{result:[{meta:{gmtoffset:28800},timestamp:Array.from({length:days},(_,i)=>base+i*86400-28800+3600),indicators:{quote:[{close:Array.from({length:days},(_,i)=>start+i*step),volume:Array.from({length:days},()=>1000)}],adjclose:[{adjclose:Array.from({length:days},(_,i)=>i===1?null:start+i*step)}]}}]}});}
function service({routes={},watch=[]}={}){
 const props={MARKET_TOKEN:token,MARKET_WATCHLIST:JSON.stringify(watch)};let content='',trashed=false,locks=0;const calls=[],triggers=[];
 const file={getId:()=>'file',isTrashed:()=>trashed,getBlob:()=>({getDataAsString:()=>content}),setContent:s=>{content=s;}};
 const folder={getId:()=>'folder',isTrashed:()=>false,getFilesByName:()=>({hasNext:()=>!!content,next:()=>file}),createFile:(n,s)=>{content=s;return file;}};
 const respond=url=>{calls.push(url);const key=Object.keys(routes).find(k=>url.includes(k));const r=key?routes[key]:{code:404,body:''};return {getResponseCode:()=>r.code??200,getContentText:()=>r.body};};
 const builder={timeBased:()=>builder,everyDays:()=>builder,atHour:h=>{triggers.push(h);return builder;},create:()=>({})};
 const c={PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;}})},DriveApp:{getFileById:()=>file,getFolderById:()=>folder,createFolder:()=>folder},MimeType:{PLAIN_TEXT:'text/plain'},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})},LockService:{getScriptLock:()=>({waitLock(){locks++;},releaseLock(){locks--;}})},UrlFetchApp:{fetchAll:reqs=>reqs.map(r=>respond(r.url)),fetch:url=>respond(url)},Utilities:{sleep(){}},ScriptApp:{getProjectTriggers:()=>[],deleteTrigger(){},newTrigger:()=>builder}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('market-service/Code.gs','utf8'),c);
 return {c,props,calls,triggers,call:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({token,...r})}})),raw:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify(r)}})),get content(){return content?JSON.parse(content):null;},setContent:v=>{content=JSON.stringify(v);},trash:()=>{trashed=true;},locks:()=>locks};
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
test('installTriggers schedules two daily runs and trashed file is reported',()=>{const s=service();s.c.installTriggers();assert.deepEqual(s.triggers,[7,15]);s.trash();assert.match(s.call({method:'getMarket'}).error,/垃圾桶/);});
