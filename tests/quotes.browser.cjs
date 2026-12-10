// 報價改用市場服務（2026-12-03）：設定、測試連線、更新報價、收盤價與抓不到的提示；沒連市場服務時不能勾。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const serviceUrl='https://script.google.com/macros/s/TESTQUOTES/exec',token='e'.repeat(64);
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1},{_id:'u',code:'USX',name:'美元測試',cls:'美股',shares:10,price:20,fx:30},{_id:'n',code:'NEWX',name:'抓不到',cls:'台股',shares:1,price:7,fx:1},{_id:'c',code:'CASH',name:'現金',cls:'現金',shares:1,price:1000,fx:1}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 // 1. No market connection: the option is shown but cannot be ticked.
 {const context=await browser.newContext();await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));},fixture);
  const page=await context.newPage();await page.goto(url);await page.evaluate(()=>openSync());
  assert.equal(await page.locator('#s_useMarket').isDisabled(),true);assert.match(await page.locator('#s_marketHint').innerText(),/要先在「設定 → 市場與報價」連上市場服務/);
  assert.equal(await page.locator('#s_urlRow').isVisible(),true);await context.close();}
 // 2. Connected: tick, test, save, update.
 const context=await browser.newContext({viewport:{width:1280,height:900}});const calls=[];let watch=[];
 await context.route('https://**/*',r=>r.abort());
 await context.route(serviceUrl,async r=>{const body=JSON.parse(r.request().postData()||'{}');calls.push(body.method);const reply=o=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(o)});
  if(body.token!==token)return reply({ok:false,error:'市場服務驗證碼不正確或服務尚未設定'});
  if(body.method==='setWatchlist'){watch=body.items;return reply({ok:true,count:watch.length});}
  if(body.method==='getQuotes')return reply({ok:true,service:'stock-tracker-market',api:1,source:'googlefinance',fxUSD:31.5,updated:'2026-12-03T04:00:00Z',prices:{AAA:{price:123.4,fx:1},USX:{price:50,fx:31.5,close:true,date:'2026-12-02',source:'yahoo'}},fallback:['USX'],missing:['NEWX']});
  return reply({ok:false,error:'不支援的操作'});});
 await context.addInitScript(([seed,conn])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_connection',JSON.stringify(conn));}},[fixture,{url:serviceUrl,token}]);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
 await page.evaluate(()=>{setTab('settings');showSettingsPanel('quotePanel');});
 assert.equal(await page.locator('#quoteConnectionState').innerText(),'尚未設定報價來源');
 await page.locator('#syncCfgBtn').click();
 assert.equal(await page.locator('#s_useMarket').isDisabled(),false);
 await page.locator('#s_useMarket').check();assert.equal(await page.locator('#s_urlRow').isVisible(),false,'the URL field hides');
 await page.getByRole('button',{name:'測試連線'}).click();await page.locator('#syncStatus').getByText('連線成功').waitFor();
 assert.match(await page.locator('#syncStatus').innerText(),/抓到 2 檔報價　匯率 31.5/);
 assert.deepEqual(watch.map(i=>i.code).filter(c=>!c.startsWith('^')).sort(),['AAA','NEWX','USX'],'the watchlist goes out first (plus the default index codes)');
 await page.getByRole('button',{name:'儲存',exact:true}).click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_quote_source')),'market');
 assert.equal(await page.evaluate(()=>sheetUrl),'','the old URL field is untouched');
 await page.evaluate(()=>renderSettings());assert.equal(await page.locator('#quoteConnectionState').innerText(),'使用市場服務的報價');
 await page.evaluate(()=>setTab('hold'));await page.locator('#syncBtn').click();
 await page.waitForFunction(()=>data.find(r=>r.code==='AAA').price===123.4);
 const after=await page.evaluate(()=>Object.fromEntries(data.map(r=>[r.code,[r.price,r.fx]])));
 assert.deepEqual(after,{AAA:[123.4,1],USX:[50,31.5],NEWX:[7,1],CASH:[1000,1]},'missing codes keep their old price');
 assert.match(await page.locator('#toast_msg').innerText(),/1 檔用最近收盤價（USX）；1 檔抓不到報價（NEWX），已保留舊價/);
 assert.equal(calls.filter(m=>m==='setWatchlist').length,1,'watchlist is not resent when unchanged');
 // Reload keeps the choice; disconnecting the market service turns quotes back to "not set".
 await page.reload();assert.equal(await page.evaluate(()=>quoteFromMarket()),true);
 await page.evaluate(()=>{localStorage.removeItem('portfolio_market_connection');marketConnection=null;});assert.equal(await page.evaluate(()=>quoteReady()),false);
 assert.deepEqual(errors,[]);
 console.log('quotes browser checks passed');
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.close();}})();
