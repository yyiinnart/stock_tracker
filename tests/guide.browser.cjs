// 家人使用第 B 批（2026-12-03）：新手導覽與分頁小提示。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const withData={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1},{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:800000,fx:1}],market:M.defaults(),archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
const guide=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_guide')));
const tourOpen=page=>page.evaluate(()=>{const l=document.getElementById('guideLayer');return !!l&&!l.hidden;});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 // 1. Brand-new empty device: tour starts by itself with demo data, walks all 6 steps, then offers to clear the demo.
 {const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  const page=await context.newPage(),errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});await page.goto(url);
  // 2026-12-10 第 3 批: a fresh device first chooses how to start; the demo tour is one of three choices.
  await page.locator('#welcomeLayer').waitFor();const w=await page.locator('#welcomeLayer').innerText();
  assert.match(w,/有人分享連線碼給你嗎/);assert.match(w,/先看示範/);assert.match(w,/直接開始記錄/);assert.equal(await page.evaluate(()=>globalThis.demoMode||false),false,'no demo before choosing');
  await page.locator('#welcomeLayer').getByRole('button',{name:/先看示範/}).click();
  await page.locator('#guideLayer .guide-bubble').waitFor();
  assert.equal(await page.evaluate(()=>globalThis.demoMode),true,'tour brings demo data');
  assert.equal(await page.locator('#guideStep').innerText(),'1／6');assert.equal(await page.locator('#guidePrev').isVisible(),false);
  assert.equal(await page.locator('.page-tip').count(),0,'no tip card under the tour');
  const titles=[];
  for(let i=0;i<6;i++){titles.push(await page.locator('#guideTitle').innerText());
   const spot=await page.locator('.guide-spot').evaluate(s=>getComputedStyle(s).display);assert.equal(spot,'block','step '+(i+1)+' points at something');
   if(i<5)await page.locator('#guideNext').click();}
  assert.deepEqual(titles,['同步狀態','新增持倉','更新報價','市場','操作紀錄與投資計畫','設定']);
  assert.equal(await page.locator('#guideNext').innerText(),'完成');
  await page.locator('#guidePrev').click();assert.equal(await page.locator('#guideStep').innerText(),'5／6');await page.locator('#guideNext').click();
  await Promise.all([page.waitForEvent('load'),page.locator('#guideNext').click()]);
  assert.match(dialogs.at(-1),/清除示範資料/);
  await page.locator('#hbody .empty-note').waitFor();
  assert.equal(await page.evaluate(()=>globalThis.demoMode||false),false);
  assert.equal((await guide(page)).tourDone,true);
  await page.waitForTimeout(700);assert.equal(await tourOpen(page),false,'tour does not start again after reload');
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolioDemo_v3')),null,'demo data is never written');
  assert.deepEqual(errors,[]);await context.close();}
 // 2. Esc / click outside ends the tour; tab tips appear once and stay dismissed; settings can turn it all off and replay.
 {const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
  await page.locator('#welcomeLayer').waitFor();await page.locator('#welcomeLayer').getByRole('button',{name:/先看示範/}).click();
  await page.locator('#guideLayer .guide-bubble').waitFor();await page.keyboard.press('Escape');
  assert.equal(await tourOpen(page),false);assert.equal((await guide(page)).tourDone,true);
  const tip=page.locator('#page-hold .page-tip');assert.equal(await tip.isVisible(),true,'skipping the tour leaves the tab tip');
  await tip.getByRole('button',{name:'知道了'}).click();assert.equal(await page.locator('.page-tip').count(),0);assert.equal((await guide(page)).tips.hold,true);
  await page.evaluate(()=>setTab('records'));assert.equal(await page.locator('#page-records .page-tip').isVisible(),true);
  await page.evaluate(()=>setTab('hold'));assert.equal(await page.locator('.page-tip').count(),0,'dismissed tip stays away');
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('helpPanel');});
  const toggle=page.locator('#guideEnabled');assert.equal(await toggle.isChecked(),true);await toggle.uncheck();
  assert.equal((await guide(page)).enabled,false);
  await page.evaluate(()=>setTab('analy'));assert.equal(await page.locator('.page-tip').count(),0,'turned off: no tips');
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('helpPanel');});
  await page.getByRole('button',{name:'重新看一次導覽'}).click();assert.equal(await tourOpen(page),true);assert.equal(await page.locator('#guideStep').innerText(),'1／6');
  assert.equal((await guide(page)).enabled,true,'replaying turns tips back on');
  await page.locator('#guideTitle').click();assert.equal(await tourOpen(page),true,'clicks inside the bubble keep it open');
  await page.locator('h1, header').first().click({force:true});assert.equal(await tourOpen(page),false,'click outside ends it');
  assert.deepEqual(errors,[]);await context.close();}
 // 3. Device that already has data: counts as seen, nothing pops up.
 {const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));},withData);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.waitForTimeout(700);
  assert.equal(await tourOpen(page),false);assert.equal(await page.locator('.page-tip').count(),0);
  const g=await guide(page);assert.equal(g.tourDone,true);assert.equal(g.tips.market,true);
  await page.evaluate(()=>setTab('market'));assert.equal(await page.locator('.page-tip').count(),0);
  assert.equal(await page.evaluate(()=>globalThis.demoMode||false),false);
  assert.deepEqual(errors,[]);await context.close();}
 // 4. Opened from a connection-code link on a new phone: no tour, no demo (demo would block connecting).
 {const context=await browser.newContext({viewport:{width:390,height:844}});await context.route('https://**/*',r=>r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url+'/#connect=ST1.bad');await page.waitForTimeout(800);
  assert.equal(await tourOpen(page),false);assert.equal(await page.evaluate(()=>globalThis.demoMode||false),false);
  assert.deepEqual(errors,[]);await context.close();}
 // 5. Phone width: the bubble fits and the page does not scroll sideways.
 {const context=await browser.newContext({viewport:{width:390,height:844}});await context.route('https://**/*',r=>r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
  await page.locator('#welcomeLayer').waitFor();
  {const b=await page.locator('.welcome-box').boundingBox();assert.ok(b.x>=0&&b.x+b.width<=391,'welcome fits the phone');}
  await page.locator('#welcomeLayer').getByRole('button',{name:/先看示範/}).click();await page.locator('#guideLayer .guide-bubble').waitFor();
  for(let i=0;i<6;i++){const b=await page.locator('.guide-bubble').boundingBox();assert.ok(b.x>=0&&b.x+b.width<=391&&b.y>=0&&b.y+b.height<=845,'bubble inside the screen at step '+(i+1));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
   if(i<5)await page.locator('#guideNext').click();}
  assert.deepEqual(errors,[]);await context.close();}
 console.log('guide browser checks passed');
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.close();}})();
