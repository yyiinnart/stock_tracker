const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:115,fx:1,avg:50,prin:50000,note:''}],archives:{261101:[{code:'AAA',name:'測試股票',cls:'台股',price:100}]},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));},fixture);
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);await page.getByText('▲ +15.00%',{exact:true}).waitFor();

let calls=0,remote={revision:1,payload:null};const sc=await browser.newContext();await sc.route('https://**/*',r=>r.abort());
const serviceUrl='https://script.google.com/macros/s/TEST/exec',secret='a'.repeat(64);
// The page talks to a mocked Drive sync service over the real HTTP transport (2026-12-08: the old google.script.run path was retired).
await sc.route(serviceUrl,async route=>{const body=route.request().postDataJSON();calls++;let result;if(body.method==='readPortfolio')result={ok:true,...JSON.parse(JSON.stringify(remote))};else {remote={revision:remote.revision+1,payload:body.payload};result={ok:true,revision:remote.revision,updatedAt:new Date().toISOString()};}await route.fulfill({contentType:'application/json',body:JSON.stringify(result)});});
await sc.addInitScript(([seed,conn])=>{localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_sync_connection',JSON.stringify(conn));/* 2026-12-11 第 5 批: the monthly auto snapshot is checked in ops.browser.cjs; off here so the upload counts stay exact */localStorage.setItem('portfolio_auto_snapshot','off');},[fixture,{url:serviceUrl,token:secret}]);
const sp=await sc.newPage();sp.on('dialog',d=>d.accept());sp.on('pageerror',e=>errors.push(e.message));await sp.clock.install();await sp.goto(url);await sp.clock.fastForward(35000);assert.equal(calls,1,'opening the page pulls once');
// Empty cloud on first open asks which copy to keep; choosing this device uploads once.
assert.equal(await sp.evaluate(()=>!!cloudConflict),true);await sp.evaluate(()=>resolveCloud('local'));assert.equal(calls,2);assert.equal(await sp.evaluate(()=>cloudConflict),null);
// Returning to the page pulls again only after 30 seconds since the last pull.
await sp.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await sp.waitForFunction(()=>!cloudBusy);assert.equal(calls,3);
await sp.clock.fastForward(10000);await sp.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await sp.clock.fastForward(1000);assert.equal(calls,3);
await sp.evaluate(()=>{for(const t of ['analy','records','plans','settings','hold'])setTab(t);window.dispatchEvent(new Event('online'));save();});await sp.clock.fastForward(35000);assert.equal(calls,3);
await sp.evaluate(()=>{notes='實際修改';save();});await sp.clock.fastForward(1700);await sp.waitForFunction(()=>!cloudBusy&&cloudMeta.ack?.includes('實際修改'));assert.equal(calls,5);
await sp.evaluate(()=>{openEdit(0);notes='編輯未關閉';save();});await sp.clock.fastForward(2500);assert.equal(calls,5);await sp.evaluate(()=>closeModal());await sp.clock.fastForward(600);await sp.waitForFunction(()=>!cloudBusy&&cloudMeta.ack?.includes('編輯未關閉'));assert.equal(calls,7);
await sp.evaluate(()=>{marketConnection={url:'https://example.com/market',token:'a'.repeat(64)};/* 2026-12-11: quotes come from the market service */fetchMarketQuotes=async()=>({prices:{AAA:{price:123,fx:1}}});});await sp.locator('#syncBtn').click();await sp.waitForFunction(()=>data[0].price===123);await sp.clock.fastForward(1800);await sp.waitForFunction(()=>!cloudBusy&&cloudMeta.ack?.includes('123'));assert.equal(calls,9);
await sp.evaluate(()=>{setTab('records');setTab('hold');});await sp.clock.fastForward(65000);assert.equal(calls,9);await sc.close();
assert.deepEqual(errors,[]);console.log('PASS: one pull on open and on return after 30s; no tab/poll sync; actual edits and quote updates sync once; pending edits resume after closing forms');
}finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
