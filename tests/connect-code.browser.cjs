// 連線碼（2026-12-03）：分享畫面（QR＋連線碼）、貼上連線、#connect= 連結、展示模式與示範資料的限制。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const C=require('../connect-code.js');
const syncUrl='https://script.google.com/macros/s/AKfycbxSYNC_test-0001/exec',marketUrl='https://script.google.com/macros/s/AKfycbxMKT_test-0002/exec';
const sync={url:syncUrl,token:'a'.repeat(64)},market={url:marketUrl,token:'b'.repeat(64)};
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:10,price:100,fx:1}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
async function services(context,calls){
 await context.route('https://**/*',r=>r.abort());
 await context.route(marketUrl,async r=>{const b=JSON.parse(r.request().postData()||'{}');calls.push('market:'+b.method);r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(b.token===market.token?{ok:true,service:'stock-tracker-market',api:1}:{ok:false,error:'市場服務驗證碼不正確或服務尚未設定'})});});
 await context.route(syncUrl+'*',async r=>{let b={};try{b=JSON.parse(r.request().postData()||'{}');}catch{}calls.push('sync:'+(b.method||b.action||'?'));r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(b.token===sync.token?{ok:true,service:'stock-tracker-sync',revision:null,payload:null,exists:false}:{ok:false,error:'驗證碼不正確'})});});
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 // 1. A connected device shares both connections.
 {const context=await browser.newContext({viewport:{width:390,height:844}});const calls=[];await services(context,calls);
  await context.addInitScript(([seed,s,m])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_connection',JSON.stringify(m));}},[fixture,sync,market]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('cloudPanel');});
  await page.getByRole('button',{name:'連接我的其他裝置'}).click();
  assert.match(await page.locator('.connect-warn').innerText(),/只用在你自己的裝置.*不要把這個碼給任何人/);
  const code=await page.locator('#connectCodeText').inputValue();
  assert.deepEqual(C.decode(code),{sync:null,market},'only the market connection exists on this device');
  await page.locator('#connectQr svg').waitFor();assert.ok(await page.locator('#connectQr svg rect, #connectQr svg path').count()>0,'QR code drawn');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // Privacy mode blocks sharing.
  await page.evaluate(()=>{document.getElementById('extraDialog')?.close?.();togglePrivacy();openConnectShare();});
  assert.equal(await page.locator('#connectCodeText').count()===0||!(await page.locator('#connectCodeText').isVisible()),true,'no code shown in privacy mode');
  assert.deepEqual(errors,[]);await context.close();}
 // 2. A new device pastes a code: market connects; sync goes through the normal flow.
 {const context=await browser.newContext({viewport:{width:1280,height:900}});const calls=[];await services(context,calls);
  await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));},fixture);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('cloudPanel');});
  await page.locator('#connectPasteInput').fill('壞掉的碼');await page.getByRole('button',{name:'連線',exact:true}).click();
  assert.match(await page.locator('#connectPasteStatus').innerText(),/不是 StockTracker 的連線碼/);
  await page.locator('#connectPasteInput').fill(C.encode({market}));await page.getByRole('button',{name:'連線',exact:true}).click();
  await page.waitForFunction(()=>!!marketConnection);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_market_connection'))),market);
  assert.ok(calls.includes('market:info'));
  // Sync part fills the usual form and calls connectDriveSync.
  await page.evaluate(()=>{globalThis.__connectArgs=null;const orig=connectDriveSync;connectDriveSync=function(){globalThis.__connectArgs=[document.getElementById('syncServiceUrl').value,document.getElementById('syncServiceToken').value];};});
  await page.evaluate(c=>applyConnectCode(c,{confirmFirst:false}),C.encode({sync}));
  assert.deepEqual(await page.evaluate(()=>globalThis.__connectArgs),[sync.url,sync.token]);
  assert.deepEqual(errors,[]);await context.close();}
 // 3. Opening a #connect= link: address bar is cleaned before anything else; cancelling stores nothing.
 {const context=await browser.newContext();const calls=[];await services(context,calls);
  await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));},fixture);
  const page=await context.newPage();const asked=[];page.on('dialog',d=>{asked.push(d.message());d.dismiss();});
  await page.goto(url+'/#connect='+C.encode({market}));
  assert.equal(await page.evaluate(()=>location.hash),'','code removed from the address bar');
  await page.waitForTimeout(600);
  assert.match(asked[0]||'',/要用這組連線碼連接市場資料嗎/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_market_connection')),null,'cancel stores nothing');
  assert.equal(calls.length,0);await context.close();}
 // 4. Demo data blocks connecting.
 {const context=await browser.newContext();const calls=[];await services(context,calls);
  const page=await context.newPage();page.on('dialog',d=>d.accept());await page.goto(url);
  await page.evaluate(()=>startDemo());
  await page.evaluate(c=>applyConnectCode(c,{confirmFirst:false}),C.encode({market}));
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_market_connection')),null);assert.equal(calls.length,0);await context.close();}
 console.log('connect code browser checks passed');
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.close();}})();
