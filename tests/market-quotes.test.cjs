// 市場服務 getQuotes（2026-12-03）：GOOGLEFINANCE 試算表、Yahoo／證交所備援、只在清單變動時重寫。
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const token='c'.repeat(64);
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
  Utilities:{sleep:()=>{sleeps++;}},
  UrlFetchApp:{fetch:u=>{calls.push(u);const k=Object.keys(routes).find(k=>u.includes(k));const r=k?routes[k]:{code:404,body:''};return {getResponseCode:()=>r.code??200,getContentText:()=>r.body};},
   fetchAll:reqs=>reqs.map(q=>{calls.push(q.url);const k=Object.keys(routes).find(k=>q.url.includes(k));const r=k?routes[k]:{code:404,body:''};return {getResponseCode:()=>r.code??200,getContentText:()=>r.body};})}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('market-service/Code.gs','utf8'),c);
 return {props,calls,moved,stats:()=>({creates,writes,reads,sleeps}),cells:()=>cells,formulas:()=>formulas,
  call:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({token,...r})}})),raw:r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify(r)}})),setWatch:w=>{props.MARKET_WATCHLIST=JSON.stringify(w);}};
}
const FX='=IFERROR(GOOGLEFINANCE("CURRENCY:USDTWD"),"")',tw=c=>`=IFERROR(GOOGLEFINANCE("TPE:${c}","price"),"")`,us=c=>`=IFERROR(GOOGLEFINANCE("${c}","price"),"")`;
const yq=(price,t=1796200000)=>({body:JSON.stringify({chart:{result:[{meta:{regularMarketPrice:price,regularMarketTime:t,gmtoffset:28800}}]}})});
test('getQuotes needs the token and returns the same shape as the old quote service',()=>{
 const s=service({watch:[{code:'0050',market:'TW'},{code:'USX',market:'US'},{code:'^TWII',market:'RAW'}],gf:{[FX]:32.15,[tw('0050')]:180.5,[us('USX')]:212.3456789}});
 assert.equal(s.raw({method:'getQuotes',token:'x'}).ok,false);
 const r=s.call({method:'getQuotes'});
 assert.equal(r.ok,true);assert.equal(r.fxUSD,32.15);assert.equal(r.source,'googlefinance');
 assert.deepEqual(r.prices,{'0050':{price:180.5,fx:1},USX:{price:212.3457,fx:32.15}});
 assert.deepEqual(r.missing,[]);assert.deepEqual(r.fallback,[]);
 assert.equal(s.cells()[1][0],'0050','codes stay text, leading zeros kept');assert.equal(s.formulas().length,3,'index codes (RAW) are not priced');
 assert.equal(s.stats().creates,1);assert.deepEqual(s.moved,['folder'],'sheet lives in the StockTracker Market folder');
});
test('the sheet is only rewritten when the watchlist changes; a fresh sheet waits once for formulas',()=>{
 const s=service({watch:[{code:'AAA',market:'TW'}],gf:{[FX]:32,[tw('AAA')]:10},slowFirst:true});
 assert.equal(s.call({method:'getQuotes'}).prices.AAA.price,10);assert.equal(s.stats().sleeps,1);
 const w=s.stats().writes;s.call({method:'getQuotes'});assert.equal(s.stats().writes,w,'same list: no rewrite');assert.equal(s.stats().sleeps,1);
 s.setWatch([{code:'AAA',market:'TW'},{code:'BBB',market:'TW'}]);s.call({method:'getQuotes'});assert.equal(s.stats().writes,w+1);assert.equal(s.stats().creates,1);
});
test('codes GOOGLEFINANCE cannot price fall back to Yahoo raw price, then TWSE close; the rest are reported missing',()=>{
 const twseDay=JSON.stringify({stat:'OK',data:[['115/12/01','1,000','0','10','11','9','12.30','+0.1','5'],['115/12/02','1,000','0','10','11','9','12.60','+0.3','5']]});
 const s=service({watch:[{code:'OTC1',market:'TW'},{code:'LIST',market:'TW'},{code:'USX',market:'US'},{code:'NONE',market:'US'}],gf:{[FX]:31.9},
  routes:{'OTC1.TWO?':yq(45.67),'STOCK_DAY':{body:twseDay},'/USX?':yq(99.5)}});
 const r=s.call({method:'getQuotes'});
 assert.deepEqual(r.prices.OTC1,{price:45.67,fx:1,close:true,date:'2026-12-02',source:'yahoo'});
 assert.deepEqual(r.prices.LIST,{price:12.6,fx:1,close:true,date:'2026-12-02',source:'twse'});
 assert.equal(r.prices.USX.fx,31.9);assert.deepEqual(r.missing,['NONE']);assert.deepEqual(r.fallback.sort(),['LIST','OTC1','USX']);
 assert.ok(s.calls.some(u=>u.includes('OTC1.TW?'))&&s.calls.some(u=>u.includes('OTC1.TWO?')),'tries .TW then .TWO');
 assert.ok(s.calls.every(u=>!u.includes('range=2y')),'fallback never uses the adjusted history request');
});
test('an empty watchlist answers with no prices instead of failing',()=>{
 const r=service({gf:{[FX]:32}}).call({method:'getQuotes'});assert.equal(r.ok,true);assert.deepEqual(r.prices,{});assert.equal(r.fxUSD,32);
});
