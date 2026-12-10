// 給家人使用第 1 批（2026-12-03）：空資料的開始選項、示範資料不落地、新資料的中性市場預設、持倉位階小點、幣別提示。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const day=i=>new Date(Date.UTC(2025,0,1)+i*864e5).toISOString().slice(0,10);
const series=f=>Array.from({length:300},(_,i)=>[day(i),f(i),1000]);
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:[],foreignNet:[],foreignFutOI:[],margin:[]},
 history:{AAA:{source:'yahoo',rows:series(i=>50+i)},'1234':{source:'yahoo',rows:series(i=>400-i)},SHORT:{source:'yahoo',rows:series(i=>10).slice(0,30)}}};
const withData={live:[
 {_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1},
 {_id:'b',code:'1234',name:'測試 ETF',cls:'台股',shares:3000,price:50,fx:1},
 {_id:'s',code:'SHORT',name:'資料不足',cls:'台股',shares:10,price:10,fx:1},
 {_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:800000,fx:1}],market:M.defaults(),archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 // 1. Brand-new browser: start card, demo stays in memory, reload returns to empty.
 {const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  // 導覽另有 guide.browser.cjs 專門測，這裡當作已看過（2026-12-03）
  await context.addInitScript(()=>localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:true,analy:true,market:true,records:true,plans:true,settings:true}})));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
  const card=page.locator('#hbody .empty-note');assert.equal(await card.isVisible(),true,'empty state on an empty page');
  assert.deepEqual(await card.locator('button').allInnerTexts(),['新增第一筆','還原備份','先看示範資料']);
  assert.match(await card.innerText(),/都是選用/);assert.equal(await card.locator('.start-hint').count(),1);
  assert.equal(await page.locator('#demoBanner').isVisible(),false);
  // New data gets neutral market defaults.
  assert.equal(await page.evaluate(()=>marketSettings.rebalance.cashFloor),0);
  assert.equal(await page.evaluate(()=>marketSettings.temperature.steps.length),3,'2026-12-10: 3-step 長期投入 default');
  await card.getByRole('button',{name:'先看示範資料'}).click();
  assert.equal(await page.locator('#demoBanner').isVisible(),true);assert.equal(await page.locator('#hbody .empty-note').count(),0);
  assert.equal(await page.locator('#hbody tr[data-idx]').count(),6);
  await page.evaluate(()=>{save();persistNow();});await page.waitForTimeout(300);
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolioDemo_v3')),null,'demo data is never written');
  // Connecting sync is refused during the demo.
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('syncPanel');});
  const blocked=await page.evaluate(()=>{const el=document.getElementById('syncConnectionStatus');connectDriveSync();return el?el.textContent:'(no form)';});
  assert.match(blocked,/示範資料中不能連線同步|no form/);
  await page.evaluate(()=>setTab('hold'));
  await Promise.all([page.waitForNavigation(),page.locator('#demoBanner button').click()]);
  assert.equal(await page.locator('#hbody tr[data-idx]').count(),0);assert.equal(await page.locator('#hbody .empty-note button').count(),3);
  assert.equal(await page.locator('#demoBanner').isVisible(),false);
  // Currency hint in the add dialog.
  await page.locator('#hbody .empty-note').getByRole('button',{name:'新增第一筆'}).click();
  assert.match(await page.locator('#f_cls').locator('xpath=..').innerText(),/目前支援台股、美股（台幣／美元）/);
  assert.deepEqual(errors,[]);await context.close();}
 // 2. Existing data with a market cache: no start card, position dots, click jumps to the market row.
 {const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  // 導覽另有 guide.browser.cjs 專門測，這裡當作已看過（2026-12-03）
  await context.addInitScript(()=>localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:true,analy:true,market:true,records:true,plans:true,settings:true}})));
  await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));}},[withData,cache]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
  assert.equal(await page.locator('#hbody .empty-note').count(),0);
  const dot=c=>page.locator(`#hbody .pos-dot[data-code="${c}"]`);
  assert.match(await dot('AAA').getAttribute('class'),/heat-4/);assert.match(await dot('1234').getAttribute('class'),/heat-0/);
  assert.match(await dot('AAA').getAttribute('title'),/^位階 100・過熱/);
  assert.equal(await dot('SHORT').count(),0,'too little history: no dot');assert.equal(await dot('CASH').count(),0,'cash: no dot');
  await dot('1234').click();
  assert.equal(await page.evaluate(()=>tab),'market');
  assert.equal(await page.locator('.market-list-card .market-row.is-flash[data-code="1234"]').count(),1);
  assert.equal(await page.locator('.ov.show').count(),0,'the dot does not open the position detail');
  // Saved settings are untouched by the neutral defaults.
  assert.equal(await page.evaluate(()=>JSON.stringify(marketSettings.temperature.steps)),JSON.stringify(M.defaults().temperature.steps));
  // Mobile: dot still present, no horizontal overflow.
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>setTab('hold'));
  assert.equal(await dot('AAA').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  assert.deepEqual(errors,[]);await context.close();}
 console.log('family browser checks passed');
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.close();}})();
