// 第 3 批（2026-12-10）：第一次打開的分流、開始使用清單、示範資料的完整建議、代號快選與預設、進階摺疊、
// 現金流狀態（每月有固定收入嗎）、現金可支應幾個月、防呆提示。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const days=[];for(let d=new Date(Date.UTC(2026,0,1));days.length<30;d=new Date(+d+864e5))if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:days.map((d,i)=>[d,8e10+((i*13)%7)*1e9]),foreignNet:[],foreignFutOI:[],margin:[]},
 history:{IDXT:{source:'yahoo',rows:days.map((d,i)=>[d,1000+((i*37)%50),0])},VIXT:{source:'yahoo',rows:days.map((d,i)=>[d,15+i*0.2,0])}}};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const fresh=async(viewport={width:1280,height:900})=>{const context=await browser.newContext({viewport});await context.route('https://**/*',r=>r.abort());const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);return {context,page,errors};};
 // 1. Fresh device: welcome → 直接開始記錄 → the start list leads the way; hiding it sticks.
 {const {context,page,errors}=await fresh({width:390,height:844});
  await page.locator('#welcomeLayer').waitFor();
  await page.locator('#welcomeLayer').getByRole('button',{name:/直接開始記錄/}).click();
  assert.equal(await page.locator('#welcomeLayer').count(),0);assert.equal(await page.evaluate(()=>globalThis.demoMode||false),false);
  const list=page.locator('#startListHold');assert.match(await list.innerText(),/開始使用：還有 4 步/);
  assert.match(await list.innerText(),/新增至少一檔股票[\s\S]*新增要拿來投資的現金帳戶[\s\S]*連上市場資料[\s\S]*完成持股建議設定/);
  assert.match(await list.locator('li').nth(3).innerText(),/先連上市場資料/,'the setup step waits for market data');
  await page.evaluate(()=>{data.push({_id:'s1',code:'AAA',name:'測試',cls:'台股',shares:10,price:100,fx:1,avg:100,prin:1000});render();});
  assert.match(await list.innerText(),/還有 3 步/);assert.equal(await list.locator('li.is-done').count(),1);
  await page.evaluate(()=>setTab('settings'));assert.match(await page.locator('#startListSettings').innerText(),/還有 3 步/);
  await page.locator('#startListSettings').getByRole('button',{name:'隱藏'}).click();
  assert.equal(await page.locator('#startListSettings').isVisible(),false);await page.evaluate(()=>setTab('hold'));assert.equal(await list.isVisible(),false);
  assert.equal((await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_guide')))).startHidden,true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);await context.close();}
 // 2. Demo: the 持股建議 card shows a full example (index and VIX history, a finished setup — memory only).
 {const {context,page,errors}=await fresh();
  await page.locator('#welcomeLayer').getByRole('button',{name:/先看示範/}).click();await page.keyboard.press('Escape');
  await page.evaluate(()=>setTab('market'));const card=page.locator('.market-rebal-card');
  const text=await card.innerText();assert.doesNotMatch(text,/資料不足|先設定安全金/);assert.match(await card.locator('.rebal-mine').textContent(),/安全金/);   // 2026-12-11 介面精簡
  assert.equal(await page.locator('#startListHold').isVisible(),false,'no start list during the demo');
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolioDemo_v3')),null,'the demo stores nothing');
  assert.deepEqual(errors,[]);await context.close();}
 // 3. Settings: new data has the index codes filled in; chips fill or clear them; 進階 starts collapsed.
 {const {context,page,errors}=await fresh();await page.keyboard.press('Escape');
  await page.evaluate(()=>openMarketSettings('marketWatchBlock'));
  assert.equal(await page.inputValue('#ms_index'),'^TWII');assert.equal(await page.inputValue('#ms_us_vix'),'^VIX');assert.equal(await page.inputValue('#ms_us_index'),'');
  const watch=page.locator('#marketWatchBlock');
  await watch.locator('.code-field').nth(2).getByRole('button',{name:'不使用'}).click();assert.equal(await page.inputValue('#ms_us_vix'),'');
  await watch.getByRole('button',{name:/美股波動指數/}).click();assert.equal(await page.inputValue('#ms_us_vix'),'^VIX');
  await watch.getByRole('button',{name:/VOO/}).click();assert.equal(await page.inputValue('#ms_us_index'),'VOO');
  assert.equal(await page.locator('#ms_bands').isVisible(),false,'thresholds are under 進階');assert.equal(await page.locator('#ts_smooth').isVisible(),false);
  // 2026-12-11 設定頁改版: 每月收入 is a grey row showing its value; the select appears when the row opens.
  assert.equal(await page.locator('#ts_income').isVisible(),false);assert.match(await page.locator('#marketTempBlock summary',{hasText:'每月收入'}).innerText(),/未選/);
  await page.locator('#marketTempBlock summary',{hasText:'每月收入'}).click();assert.equal(await page.locator('#ts_income').isVisible(),true);
  // The first block is 我的持股建議.
  assert.equal(await page.locator('#marketMineBody .setting-block').first().getAttribute('id'),'marketTempBlock');   // 2026-12-11: 市場設定 card
  assert.deepEqual(errors,[]);await context.close();}
 // 4. 沒有固定收入: the setup brings 24 months, a slower pace and the 現金可支應 line; guards for unchecked cash.
 {const s=M.defaults();s.indexCode='IDXT';s.us.vixCode='VIXT';
  const fx={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1,price:700000,fx:1,avg:700000,prin:700000},{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:600000,fx:1}],market:s,archives:{},dca:[],cal:[],yield:[],recurring:[{id:'r1',name:'生活費',type:'expense',amount:30000,day:1,enabled:true},{id:'r2',name:'年金',type:'income',amount:10000,day:1,enabled:true}],notes:'',audit:[]};
  const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:1,analy:1,market:1,records:1,plans:1,settings:1}}));}},[fx,cache]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(url);await page.evaluate(()=>setTab('market'));const card=page.locator('.market-rebal-card');
  await card.getByRole('button',{name:'開始設定（3 步）'}).click();await card.getByRole('button',{name:'下一步'}).click();
  await card.getByText('沒有固定收入（靠存款、退休金）').click();
  assert.match(await card.innerText(),/建議先留 24 個月生活費/);assert.equal(await page.inputValue('#rsMonths'),'24');
  await page.fill('#rsMonthly','20000');await card.getByRole('button',{name:'算出金額'}).click();assert.equal(await page.inputValue('#rsFloor'),'480000');
  await card.getByRole('button',{name:'下一步'}).click();await card.getByText('不太願意，想長期持有').click();
  await card.getByRole('button',{name:'下一步'}).click();assert.match(await card.innerText(),/每月收入\s*沒有固定收入/);
  await card.getByRole('button',{name:'完成設定'}).click();
  const r=await page.evaluate(()=>marketSettings.rebalance);assert.equal(r.income,'none');assert.deepEqual(r.pace,{cold:12,neutral:24});
  // 600,000 ÷ (30,000 − 10,000) = 30 months.
  assert.match(await card.locator('.rebal-runway').innerText(),/現金可支應約 30 個月生活費/);
  assert.equal(await card.getByRole('button',{name:'建成定期定額'}).count(),0,'no DCA push without a fixed income');
  // Guard: no cash account checked.
  await card.locator('.rebal-gear > summary').click();await card.locator('.rebal-mine').getByRole('button',{name:/^投資用現金/}).click();await card.locator('.rs-cash input').first().uncheck();   // 2026-12-11: 我的設定 → step 1
  for(const el of await card.locator('.rs-cash input:checked').all())await el.uncheck();
  await card.getByRole('button',{name:'儲存',exact:true}).click();
  assert.match(await card.innerText(),/沒有勾選任何要投資的現金帳戶/);
  assert.deepEqual(errors,[]);await context.close();}
 console.log('onboarding browser checks passed');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
