// 家人連線碼（2026-12-03）：主人產生只讀的家人碼；家人掃碼後只拿到大盤資料與公開指數，看溫度與「依自己持倉」算的建議持股比例。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const seen={enabled:true,tourDone:true,tips:{hold:true,analy:true,market:true,records:true,plans:true,settings:true}};
const serviceUrl='https://script.google.com/macros/s/TESTMARKET/exec',owner='c'.repeat(64);
const day=i=>new Date(Date.UTC(2025,0,1)+i*864e5).toISOString().slice(0,10);
const rows=(n,f)=>Array.from({length:n},(_,i)=>[day(i),f(i),1000]);
const series=(n,f)=>rows(n,f).map(r=>r.slice(0,2));
const ownerData={market:{...M.defaults(),indexCode:'^TWII',us:{indexCode:'USIDX',vixCode:'^VIX'}},live:[{_id:'a',code:'AAA',name:'主人的股票',cls:'台股',shares:1000,price:100,fx:1,avg:90,prin:90000},{_id:'c',code:'CASH',name:'現金',cls:'現金',shares:100000,price:1,fx:1,avg:1,prin:100000}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const familyData={live:[{_id:'f',code:'FAM',name:'家人的股票',cls:'台股',shares:100,price:50,fx:1,avg:40,prin:4000},{_id:'k',code:'CASH',name:'家人現金',cls:'現金',shares:15000,price:1,fx:1,avg:1,prin:15000}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const market={api:1,updatedAt:new Date().toISOString(),errors:[{code:'AAA',error:'x'}],
 history:{'^TWII':{source:'yahoo',rows:rows(300,i=>15000+i*10)},USIDX:{source:'yahoo',rows:rows(300,i=>400+i)},'^VIX':{source:'yahoo',rows:rows(300,i=>20-(i%10))},AAA:{source:'yahoo',rows:rows(300,i=>100)}},
 market:{volume:series(300,i=>1e11+(i%7)*1e9),foreignNet:series(300,i=>(i%11)-5),foreignFutOI:series(300,i=>-i),margin:series(300,i=>1e6-i*100)}};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 let guest=null,watch=[];const calls=[];
 // A fake market service with the same rules as market-service/Code.gs.
 const service=async r=>{const body=JSON.parse(r.request().postData()||'{}');const reply=o=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(o)});
  const base={ok:true,service:'stock-tracker-market',api:1};
  if(body.token===owner){calls.push('owner:'+body.method);
   if(body.method==='info')return reply({...base,role:'owner'});
   if(body.method==='setWatchlist'){watch=body.items;return reply({ok:true,count:watch.length});}
   if(body.method==='getMarket')return reply({...base,market,watchlist:watch});
   if(body.method==='refresh')return reply({ok:true,updatedAt:market.updatedAt,errors:[]});
   if(body.method==='guestToken'){guest=guest||'e'.repeat(64);return reply({ok:true,guestToken:guest});}
   if(body.method==='rotateGuestToken'){guest='f'.repeat(64);return reply({ok:true,guestToken:guest});}
   return reply({ok:false,error:'不支援的操作'});}
  if(guest&&body.token===guest){calls.push('guest:'+body.method+(body.items?':'+body.items.map(i=>i.code).join(','):''));
   if(body.method==='info')return reply({...base,role:'guest'});
   if(body.method==='getMarket'){const shared={};watch.forEach(i=>{if(i.role&&!shared[i.role])shared[i.role]=i.code;});const history={};Object.values(shared).forEach(c=>{if(market.history[c])history[c]=market.history[c];});
    return reply({...base,role:'guest',shared,market:{api:1,updatedAt:market.updatedAt,market:market.market,history,errors:[]}});}
   if(body.method==='getQuotes')return reply({...base,role:'guest',prices:Object.fromEntries((body.items||[]).map(i=>[i.code,{price:55,fx:1,source:'yahoo'}])),fxUSD:32,updated:new Date().toISOString(),source:'yahoo',fallback:[],missing:[]});
   return reply({ok:false,error:'唯讀連線碼只能讀取大盤資料'/* 2026-12-11: same sentence as Code.gs */});}
  calls.push('bad:'+body.method);return reply({ok:false,error:'市場服務驗證碼不正確或服務尚未設定'});};
 // 1. Owner: indices go to the service marked as shared; the family code comes from the service and can be rotated.
 let familyCode;
 {const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());await context.route(serviceUrl,service);
  await context.addInitScript(([d,g,u,t])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(d));localStorage.setItem('portfolio_guide',JSON.stringify(g));localStorage.setItem('portfolio_market_connection',JSON.stringify({url:u,token:t}));}},[ownerData,seen,serviceUrl,owner]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
  await page.evaluate(()=>{setTab('market');setMarketItemsView('list');setMarketView('items');});await page.locator('.market-list-card').waitFor();
  assert.deepEqual(watch.filter(i=>i.role),[{code:'^TWII',market:'RAW',role:'tw'},{code:'USIDX',market:'US',role:'us'},{code:'^VIX',market:'RAW',role:'vix'}]);
  assert.ok(watch.find(i=>i.code==='AAA')&&!watch.find(i=>i.code==='AAA').role,'holdings are never shared');
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('marketPanel');});
  await page.locator('#marketSetupBody').getByRole('button',{name:'分享唯讀碼'}).click();   // 2026-12-11 設定頁改版: a button on the service line
  await page.locator('#connectQr svg').waitFor();
  familyCode=await page.inputValue('#connectCodeText');assert.match(familyCode,/^STG1\.TESTMARKET\.[\w-]{43}$/);
  assert.deepEqual(ConnectCodeDecode(familyCode),{url:serviceUrl,token:'e'.repeat(64)});
  await page.getByRole('button',{name:/換一組/}).click();await page.getByText('已換新的唯讀連線碼').waitFor();
  const rotated=await page.inputValue('#connectCodeText');assert.notEqual(rotated,familyCode);familyCode=rotated;
  assert.deepEqual(errors,[]);await context.close();}
 // 2. Family: scans the QR on a new device with its own data.
 {calls.length=0;
  const context=await browser.newContext({viewport:{width:390,height:844}});await context.route('https://**/*',r=>r.abort());await context.route(serviceUrl,service);
  await context.addInitScript(([d,g])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(d));localStorage.setItem('portfolio_guide',JSON.stringify(g));}},[familyData,seen]);
  const page=await context.newPage(),errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
  await page.goto(url+'/#connect='+familyCode);
  await page.waitForFunction(()=>typeof marketConnection!=='undefined'&&marketConnection&&marketConnection.role==='guest');
  assert.match(dialogs[0],/唯讀連線碼/);assert.match(dialogs[0],/不會送出去/);assert.doesNotMatch(dialogs[0],/自己的另一台裝置/);
  assert.equal(await page.evaluate(()=>quoteFromMarket()),true,'quotes switched on for a device with no quote service');
  await page.waitForFunction(()=>tab==='hold'&&!document.getElementById('startListHold').hidden); // 2026-12-10 第 3 批: lands on 持倉頁 with the next steps
  assert.match(await page.locator('#startListHold').innerText(),/連上市場資料/);
  await page.evaluate(()=>setTab('market'));await page.locator('.market-temp-card .ov-tile').first().waitFor();
  assert.equal(await page.locator('.market-views').count(),0,'family devices have no 溫度｜標的 switch');await page.evaluate(()=>setMarketOverview('risk'));
  const body=await page.locator('#marketBody').innerText();
  assert.doesNotMatch(body,/風控溫度/,'2026-12-10 第 2 批: read-only devices hide 風控溫度');assert.doesNotMatch(body,/缺 位階/,'index history arrived through the shared code');
  assert.match(body,/唯讀連線碼只提供大盤溫度與持股建議/);
  assert.equal(await page.locator('.market-list-card').count(),0);assert.equal(await page.locator('.market-heat-card').count(),0);assert.equal(await page.locator('.market-more').count(),0);
  assert.doesNotMatch(body,/AAA|主人的股票/);
  // Suggested share uses the family's own holdings: 5,000 stock + 15,000 cash = 25%.
  assert.match(body,/25\.0%/);
  assert.deepEqual(await page.evaluate(()=>[marketSettings.indexCode,marketSettings.us.indexCode,marketSettings.us.vixCode]),['^TWII','USIDX','^VIX']);
  assert.ok(calls.every(c=>c.startsWith('guest:')),'a family device only ever uses the family code');
  assert.ok(!calls.some(c=>/setWatchlist|refresh/.test(c)),'and never writes or refreshes');
  // Quotes: only the family's own codes are sent.
  await page.evaluate(()=>setTab('hold'));await page.locator('#syncBtn').click();
  await page.waitForFunction(()=>data.find(r=>r.code==='FAM').price===55);
  assert.ok(calls.includes('guest:getQuotes:FAM'));
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('marketPanel');});
  const settings=await page.locator('#marketSetupBody').innerText();assert.match(settings,/已用唯讀連線碼連接/);assert.match(await page.locator('#marketMineBody').innerText(),/安全金/);   // 2026-12-11: 市場設定 is its own cardassert.equal(await page.locator('#marketSetupBody').getByRole('button',{name:'分享唯讀碼'}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);await context.close();}
 console.log('market guest browser checks passed');
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.close();}})();
function ConnectCodeDecode(code){const C=require('../connect-code.js');const d=C.decode(code);return d.market;}
