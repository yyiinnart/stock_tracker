// 市場服務的家人訪客碼（2026-12-03）：只讀大盤資料與主人標成公開的指數；不能寫入、看不到觀察清單、個股歷史與錯誤訊息。
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const token='d'.repeat(64);
function service({watch=[],gf={},routes={},slowFirst=false}={}){
 const props={MARKET_TOKEN:token,MARKET_WATCHLIST:JSON.stringify(watch)};let content='',creates=0,writes=0,reads=0,sleeps=0;const calls=[],moved=[];
 const file={getId:()=>'file',isTrashed:()=>false,getBlob:()=>({getDataAsString:()=>content}),setContent:s=>{content=s;},moveTo:f=>moved.push(f.getId())};
 const folder={getId:()=>'folder',isTrashed:()=>false,getFilesByName:()=>({hasNext:()=>!!content,next:()=>file}),createFile:(n,s)=>{content=s;return file;}};
 // A tiny sheet: column A text, column B formulas evaluated through gf (formula string -> number or '').
 let cells=[],formulas=[],fmt=[];
 const rng=(r,c,nr,nc)=>({
  setNumberFormat:f=>{for(let i=0;i<nr;i++)fmt[r-1+i]=f;},
  setValues:v=>{writes++;v.forEach((row,i)=>{cells[r-1+i]=cells[r-1+i]||[];row.forEach((x,j)=>{cells[r-1+i][c-1+j]=fmt[r-1+i]==='@'&&j===0?String(x):x;});});},
  setFormulas:v=>{v.forEach((row,i)=>{formulas[r-1+i]=row[0];});},
  getValues:()=>{reads++;return Array.from({length:nr},(_,i)=>{const f=formulas[r-1+i];let val=f in gf?gf[f]:'';if(slowFirst&&reads===1)val='';return [cells[r-1+i]?.[0],val].slice(0,nc);});}
 });
 const sheet={clear:()=>{cells=[];formulas=[];fmt=[];},getRange:rng,getLastRow:()=>cells.length};
 const ss={getId:()=>'sheet',getSheets:()=>[sheet]};
 const c={PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;},deleteProperty:k=>{delete props[k];}})},
  DriveApp:{getFileById:()=>file,getFolderById:()=>folder,createFolder:()=>folder},MimeType:{PLAIN_TEXT:'text/plain'},
  SpreadsheetApp:{create:()=>{creates++;return ss;},openById:()=>ss,flush:()=>{}},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  Utilities:{sleep:()=>{sleeps++;},getUuid:()=>String(Math.random()),DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,s)=>[...require('node:crypto').createHash('sha256').update(s).digest()].map(b=>b>127?b-256:b)},
  UrlFetchApp:{fetch:u=>{calls.push(u);const k=Object.keys(routes).find(k=>u.includes(k));const r=k?routes[k]:{code:404,body:''};return {getResponseCode:()=>r.code??200,getContentText:()=>r.body};},
   fetchAll:reqs=>reqs.map(q=>{calls.push(q.url);const k=Object.keys(routes).find(k=>q.url.includes(k));const r=k?routes[k]:{code:404,body:''};return {getResponseCode:()=>r.code??200,getContentText:()=>r.body};})}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('market-service/Code.gs','utf8'),c);
 return {props,calls,moved,stats:()=>({creates,writes,reads,sleeps}),cells:()=>cells,formulas:()=>formulas,
  as:(tok,r)=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({token:tok,...r})}})),setContent:v=>{content=JSON.stringify(v);},
  call:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({token,...r})}})),raw:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify(r)}})),setWatch:w=>{props.MARKET_WATCHLIST=JSON.stringify(w);}};
}
const watch=[{code:'^TWII',market:'TW',role:'tw'},{code:'USX',market:'US',role:'us'},{code:'^VIX',market:'US',role:'vix'},{code:'AAA',market:'TW'},{code:'BBB',market:'US'}];
const market={api:1,updatedAt:'2026-12-03T00:00:00Z',market:{volume:[['2026-12-01',1]]},history:{'^TWII':{rows:[['2026-12-01',20000,null]]},USX:{rows:[['2026-12-01',500,null]]},'^VIX':{rows:[['2026-12-01',15,null]]},AAA:{rows:[['2026-12-01',10,null]]},BBB:{rows:[['2026-12-01',20,null]]}},errors:[{code:'AAA',error:'x'}]};
const yq=price=>({body:JSON.stringify({chart:{result:[{meta:{regularMarketPrice:price,regularMarketTime:1796200000,gmtoffset:28800}}]}})});
test('owner creates, reuses and rotates the guest token; guests cannot',()=>{
 const s=service({watch});assert.equal(s.call({method:'info'}).role,'owner');
 const g1=s.call({method:'guestToken'}).guestToken;assert.match(g1,/^[a-f0-9]{64}$/);assert.equal(s.call({method:'guestToken'}).guestToken,g1,'same token until rotated');
 assert.equal(s.as(g1,{method:'info'}).role,'guest');
 for(const method of ['guestToken','rotateGuestToken','setWatchlist','refresh','importMarket'])assert.equal(s.as(g1,{method,items:[]}).ok,false,method+' refused for a guest');
 assert.deepEqual(JSON.parse(s.props.MARKET_WATCHLIST),watch,'guest could not change the watchlist');
 const g2=s.call({method:'rotateGuestToken'}).guestToken;assert.notEqual(g2,g1);
 assert.equal(s.as(g1,{method:'info'}).ok,false,'old family code stops working');assert.equal(s.as(g2,{method:'info'}).role,'guest');
 assert.equal(s.as('e'.repeat(64),{method:'info'}).ok,false);
});
test('a guest reads market-wide data and shared indices only',()=>{
 const s=service({watch});s.setContent(market);const g=s.call({method:'guestToken'}).guestToken;
 const r=s.as(g,{method:'getMarket'});assert.equal(r.ok,true);
 assert.deepEqual(r.shared,{tw:'^TWII',us:'USX',vix:'^VIX'});
 assert.deepEqual(Object.keys(r.market.history).sort(),['USX','^TWII','^VIX']);
 assert.deepEqual(r.market.market,market.market);assert.deepEqual(r.market.errors,[]);
 assert.equal(r.watchlist,undefined);
 const text=JSON.stringify(r);assert.ok(!text.includes('AAA')&&!text.includes('BBB'),'no personal codes anywhere in the reply');
 const owner=s.call({method:'getMarket'});assert.equal(owner.watchlist.length,5);assert.ok(owner.market.history.AAA,'owner still gets everything');
});
test('a guest gets Yahoo quotes for its own codes; nothing is stored or written to the sheet',()=>{
 const s=service({watch,routes:{'/FAM.TW?':yq(55),'/USY?':yq(12.5),'TWD%3DX':yq(32.1)}});const g=s.call({method:'guestToken'}).guestToken;
 const before=JSON.stringify(s.props);
 const r=s.as(g,{method:'getQuotes',items:[{code:'FAM',market:'TW'},{code:'USY',market:'US'},{code:'NOPE',market:'TW'}]});
 assert.equal(r.ok,true);assert.equal(r.source,'yahoo');assert.deepEqual(r.prices.FAM,{price:55,fx:1,date:r.prices.FAM.date,source:'yahoo'});
 assert.equal(r.prices.USY.fx,32.1);assert.equal(r.fxUSD,32.1);assert.deepEqual(r.missing,['NOPE']);
 assert.equal(s.stats().creates,0,'no quote sheet created');assert.equal(JSON.stringify(s.props),before,'no property written');
 assert.equal(s.as(g,{method:'getQuotes',items:Array.from({length:31},(_,i)=>({code:'C'+i,market:'US'}))}).ok,false);
});
test('setWatchlist keeps only known shared roles',()=>{
 const s=service();s.call({method:'setWatchlist',items:[{code:'^TWII',market:'TW',role:'tw'},{code:'AAA',market:'TW',role:'evil'}]});
 assert.deepEqual(JSON.parse(s.props.MARKET_WATCHLIST),[{code:'^TWII',market:'TW',role:'tw'},{code:'AAA',market:'TW'}]);
});
