// 2026-12-11：市場服務回報程式版本（MARKET_CODE）。不一樣或沒回報 → 設定頁說明怎麼重新部署、市場工具列提示；一樣 → 最新版。唯讀連線不檢查。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const latest=(fs.readFileSync(path.join(root,'market.js'),'utf8').match(/const MARKET_CODE_LATEST='([^']*)';/)||[])[1];
const serviceUrl='https://script.google.com/macros/s/TESTCODE/exec',token='c'.repeat(64);
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1,price:100,fx:1,avg:100,prin:100}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{assert.match(latest,/^[a-f0-9]{10}$/,'run node build-cloud.cjs first');
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const open=async({role='owner'}={})=>{
  const context=await browser.newContext({viewport:{width:1280,height:900}});const state={code:undefined};
  await context.route('https://**/*',r=>r.abort());
  await context.route(serviceUrl,async r=>{const body=JSON.parse(r.request().postData()||'{}');const reply=o=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(o)});
   const base={ok:true,service:'stock-tracker-market',api:1,...(state.code===undefined?{}:{code:state.code}),...(role==='guest'?{role:'guest'}:{})};
   if(body.method==='info')return reply({...base,role});
   if(body.method==='setWatchlist')return reply({ok:true,count:0});
   if(body.method==='refresh')return reply({ok:true});
   if(body.method==='getMarket')return reply({...base,market:{api:1,updatedAt:new Date().toISOString(),history:{},errors:[],market:{}},watchlist:[],shared:{}});
   return reply({ok:false,error:'不支援的操作'});});
  await context.addInitScript(([seed,conn])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_connection',JSON.stringify(conn));localStorage.setItem('portfolio_auto_snapshot','off');localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:1,analy:1,market:1,records:1,plans:1,settings:1}}));}},[fixture,role==='guest'?{url:serviceUrl,token,role:'guest'}:{url:serviceUrl,token}]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
  return {context,page,errors,state,status:page.locator('#marketSetupBody .setup-status')};
 };
 // The connection key must be the one market.js reads.
 const connKey=fs.readFileSync(path.join(root,'market.js'),'utf8').match(/MARKET_CONN_KEY='([^']+)'/)[1];assert.equal(connKey,'portfolio_market_connection');
 // 1. A service from before 12/11 (no code): not checked yet → after reading the market, it asks for a redeploy with steps.
 {const {context,page,errors,state,status}=await open();
  await page.evaluate(()=>focusSetting('marketPanel'));assert.match(await status.innerText(),/服務程式：還沒檢查/);   /* 2026-12-11 設定頁改版: shorter chip */
  await page.evaluate(()=>setTab('market'));await page.locator('.market-code-warn').waitFor();
  assert.equal(await page.locator('.market-code-warn').innerText(),'市場服務需要更新服務程式');
  await page.locator('.market-code-warn').click();assert.equal(await page.evaluate(()=>tab),'settings');
  const warn=await status.locator('.service-code.is-warn').innerText();
  assert.match(warn,/服務程式不是最新版，要更新一次/);assert.match(warn,/網址、驗證碼、唯讀連線碼都不變/);
  const row=page.locator('#marketRedeployRow');assert.equal(await row.evaluate(d=>d.open),true,'update steps open when the service is old');const steps=await row.innerText();
  assert.match(steps,/需要更新/);assert.match(steps,/複製服務程式/);assert.match(steps,/貼回原本的專案/);assert.match(steps,/不要開新專案/);assert.match(steps,/版本」選「新版本」/);assert.match(steps,/不要按「新增部署」/);assert.doesNotMatch(steps,/產生新驗證碼|installTriggers/);
  assert.equal(await page.locator('#marketMineBody .set-row', {hasText:'從頭架設教學'}).count(),1);
  // 2026-12-17: every page shows a banner and the 設定 tab gets a dot; 明天再提醒 hides the banner (the dot stays).
  await page.evaluate(()=>setTab('hold'));const banner=page.locator('#serviceCodeBanner');assert.match(await banner.innerText(),/市場服務程式需要更新/);
  assert.equal(await page.locator('.app-nav button[data-page=settings]').evaluate(b=>b.classList.contains('has-dot')),true);
  await banner.getByRole('button',{name:'看更新步驟'}).click();await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>tab),'settings');assert.equal(await page.locator('#marketRedeployRow').evaluate(d=>d.open),true);
  await banner.getByRole('button',{name:'明天再提醒'}).click();assert.equal(await page.locator('#serviceCodeBanner').count(),0);assert.equal(await page.locator('.app-nav button[data-page=settings]').evaluate(b=>b.classList.contains('has-dot')),true);
  await page.evaluate(()=>localStorage.removeItem('portfolio_market_code_snooze'));
  // After redeploying: 重新檢查 → 最新版; the toolbar warning goes away.
  state.code=latest;await status.getByRole('button',{name:'重新檢查'}).click();
  await status.locator('.service-code.is-ok').waitFor();assert.match(await status.innerText(),/服務程式：最新版 ✓/);assert.match(await status.innerText(),/已是最新版/);
  await page.evaluate(()=>setTab('market'));assert.equal(await page.locator('.market-code-warn').count(),0);
  assert.equal(await page.locator('#serviceCodeBanner').count(),0);assert.equal(await page.locator('.app-nav button[data-page=settings]').evaluate(b=>b.classList.contains('has-dot')),false);
  // An older stamp also counts as old.
  state.code='0000000000';await page.evaluate(()=>loadMarket());await page.locator('.market-code-warn').waitFor();
  assert.deepEqual(errors,[]);await context.close();}
 // 2. Read-only connections never see it (they cannot deploy).
 {const {context,page,errors}=await open({role:'guest'});
  await page.evaluate(()=>setTab('market'));await page.waitForTimeout(500);assert.equal(await page.locator('.market-code-warn').count(),0);
  await page.evaluate(()=>focusSetting('marketPanel'));assert.doesNotMatch(await page.locator('#marketSetupBody').innerText(),/服務程式/);
  assert.deepEqual(errors,[]);await context.close();}
 // 3. 2026-12-17: without opening the market tab, a background check a few seconds after load shows the banner; the latest code shows nothing; guests never.
 {const {context,page,errors}=await open();await page.locator('#serviceCodeBanner').waitFor({timeout:8000});assert.match(await page.locator('#serviceCodeBanner').innerText(),/需要更新/);assert.deepEqual(errors,[]);await context.close();}
 {const {context,page,state,errors}=await open();state.code=latest;await page.waitForTimeout(4000);assert.equal(await page.locator('#serviceCodeBanner').count(),0);assert.equal(await page.evaluate(()=>serviceCodeState()),'latest');assert.deepEqual(errors,[]);await context.close();}
 {const {context,page,errors}=await open({role:'guest'});await page.waitForTimeout(4000);assert.equal(await page.locator('#serviceCodeBanner').count(),0);assert.deepEqual(errors,[]);await context.close();}
 console.log('service code browser checks passed');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
