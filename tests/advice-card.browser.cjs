// 第 2 批（2026-12-10）：持股建議卡重排；長期投入改「每月節奏」（算進定期定額）；高於區間只暫停加碼；溫度調節靠近邊緣提示；
// 風格切換移出卡片（改風格／重新設定）；風控溫度預設隱藏、可在設定打開。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const days=[];for(let d=new Date(Date.UTC(2026,0,1));days.length<30;d=new Date(+d+864e5))if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:days.map((d,i)=>[d,8e10+((i*13)%7)*1e9]),foreignNet:[],foreignFutOI:[],margin:[]},
 history:{IDXT:{source:'yahoo',rows:days.map((d,i)=>[d,1000+((i*37)%50),0])},VIXT:{source:'yahoo',rows:days.map((d,i)=>[d,15+i*0.2,0])}}};
// A table with the same range at every temperature keeps these checks independent of the synthetic temperature.
const FLAT=[{max:40,equity:[85,95],mode:'normal'},{max:70,equity:[85,95],mode:'normal'},{max:100,equity:[85,95],mode:'normal'}];
function fixture({style='long',stock=700000,cash=300000,dca=[],hotAction,steps=FLAT}={}){
 const s=M.defaults();s.indexCode='IDXT';s.us.vixCode='VIXT';s.rebalance.cashFloor=50000;s.rebalance.style=style;s.rebalance.setupAt='2026-01-01';s.temperature.steps=steps;if(hotAction)s.rebalance.hotAction=hotAction;
 // DCA starts next year so nothing is auto-recorded during the test.
 return {live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1,price:stock,fx:1,avg:stock,prin:stock},{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:cash,fx:1}],market:s,archives:{},dca,cal:[],yield:[],recurring:[],notes:'',audit:[]};
}
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const open=async(fx,viewport={width:1280,height:900})=>{
  const context=await browser.newContext({viewport});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:1,analy:1,market:1,records:1,plans:1,settings:1}}));}},[fx,cache]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(url);await page.evaluate(()=>setTab('market'));
  return {context,page,errors,card:page.locator('.market-rebal-card'),head:()=>page.locator('.market-rebal-card .rebal-head').innerText()};
 };
 const level=async page=>page.evaluate(()=>riskLevel(allocSmoothed().value).index);
 // 1. 長期投入, no DCA: a monthly amount, not a lump sum; the lump sum sits under 細節; a link to set up DCA.
 {const {context,page,errors,card,head}=await open(fixture());
  const lv=await level(page);
  if(lv>=3){assert.match(await head(),/偏熱/);}
  else{
   const months=lv<=1?6:12;
   assert.match(await head(),new RegExp(`每月加碼約 [\\d.]+ 萬・分 ${months} 個月補齊`));assert.match(await head(),/還沒有定期定額/);
   assert.doesNotMatch(await head(),/可加碼約/,'no lump-sum headline for 長期投入');
   await card.locator('.rebal-calc > summary').click();assert.match(await card.locator('.rebal-lump').innerText(),/一次補足約 15 萬/);   // 2026-12-11: under 怎麼算出來的
   await card.getByRole('button',{name:'建成定期定額'}).click();
   assert.equal(await page.evaluate(()=>tab),'plans');assert.equal(await page.locator('#ovPlan').evaluate(el=>el.classList.contains('show')),true,'the DCA dialog opens');
  }
  // 2026-12-11 我的設定: each item opens the settings at its step with the current values, and can be saved there.
  await page.evaluate(()=>{closePlanDialog();setTab('market');});
  assert.equal(await card.locator('.rebal-style').count(),0);
  await card.locator('.rebal-gear > summary').click();assert.match(await card.locator('.rebal-mine').innerText(),/^長期投入\s*投資用現金 1 個帳戶\s*安全金 5 萬\s*更多設定$/);   // 2026-12-11 介面精簡: 我的設定 is the gear menu
  await card.locator('.rebal-mine').getByRole('button',{name:'長期投入'}).click();
  assert.match(await card.innerText(),/選擇持股風格/);assert.match(await card.locator('.rs-style.is-on').innerText(),/長期投入/);
  await card.getByRole('button',{name:'取消',exact:true}).click();assert.match(await card.locator('.rebal-top').innerText(),/長期投入/);
  await card.locator('.rebal-gear > summary').click();await card.locator('.rebal-mine').getByRole('button',{name:/^投資用現金/}).click();
  assert.match(await card.innerText(),/哪些現金要拿來投資/);assert.equal(await card.locator('.rs-cash input:checked').count(),1);
  await card.getByRole('button',{name:'下一步'}).click();assert.equal(await page.inputValue('#rsFloor'),'50000');
  await page.fill('#rsFloor','60000');await page.dispatchEvent('#rsFloor','input');
  await card.getByRole('button',{name:'儲存',exact:true}).click();assert.match(await card.locator('.rs-error').innerText(),/請先選每月有沒有固定收入/);
  await card.getByText('有固定收入（薪水等）').click();await page.fill('#rsFloor','60000');await page.dispatchEvent('#rsFloor','input');
  await card.getByRole('button',{name:'儲存',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>[marketSettings.rebalance.cashFloor,marketSettings.rebalance.income,rebalSetup]),[60000,'salary',null]);
  assert.match(await card.locator('.rebal-mine').textContent(),/安全金 6 萬/);
  // 重新設定 from the settings page lands on the market card's step 1.
  await page.evaluate(()=>openMarketSettings('marketTempBlock'));await page.locator('#marketTempBlock').getByRole('button',{name:'重新設定（3 步）'}).click();
  assert.equal(await page.evaluate(()=>tab),'market');assert.match(await card.innerText(),/哪些現金要拿來投資/);
  assert.deepEqual(errors,[]);await context.close();}
 // 2. 長期投入 with a large DCA: the DCA alone closes the gap, so no extra.
 {const {context,page,errors,head}=await open(fixture({dca:[{code:'AAA',amt:100000,day:6,auto:true,start:'2099-01'}]}));
  // start in the future: not counted yet → behaves like no DCA.
  assert.equal(await page.evaluate(()=>monthlyDcaTotal()),0);
  await page.evaluate(()=>{dca[0].start='2026-01';dca[0].auto=false;renderMarketPage();});
  assert.equal(await page.evaluate(()=>monthlyDcaTotal()),100000);
  if(await level(page)<3)assert.match(await head(),/定期定額約 \d+ 個月補到目標\s*不用額外加碼/);   // 2026-12-11 介面精簡
  assert.deepEqual(errors,[]);await context.close();}
 // 3. Above the range: by default only pause adding; the settings can switch to a trim hint.
 {const {context,page,errors,head}=await open(fixture({stock:990000,cash:10000}));
  assert.match(await head(),/高於上緣，暫停加碼\s*熱時不賣（依你的設定）/);   // 2026-12-11 介面精簡
  await page.evaluate(()=>openMarketSettings('marketTempBlock'));await page.locator('#marketTempBlock summary',{hasText:'偏熱時'}).click();await page.selectOption('#ts_hot','trim');   // 2026-12-11 設定頁改版: 偏熱時 is a row, opened first
  await page.getByRole('button',{name:'儲存溫度設定',exact:true}).click();assert.equal(await page.evaluate(()=>marketSettings.rebalance.hotAction),'trim');
  await page.evaluate(()=>setTab('market'));assert.match(await head(),/高於上緣約 [\d.]+ 萬/);
  assert.deepEqual(errors,[]);await context.close();}
 // 4. 溫度調節: lump sum with a 3-part hint, and a note near the edge.
 {const {context,page,errors,card,head}=await open(fixture({style:'balance',stock:500000,cash:500000}));
  const lo=await page.evaluate(()=>MarketCore.rebalanceBand(allocSmoothed().value,marketSettings).equity[0]);
  if(lo>52){assert.match(await head(),/可加碼約/);assert.match(await card.locator('.rebal-sub').innerText(),/^加碼後約 \d+%，建議分 3 次、每次約 [\d.]+ (萬|千)/);}   // 2026-12-11 介面精簡: whole percent   // 2026-12-11: one short line; 第 5 批 adds the per-buy amount
  await page.evaluate(l=>{const s=data.find(r=>r.code==='AAA');s.price=Math.round(10000*(l-1));data.find(r=>r.code==='CASH').price=1000000-s.price;renderMarketPage();},lo);
  assert.match(await head(),/^接近區間，先不動\s*到下緣約 [\d.]+ (萬|千)/);assert.doesNotMatch(await head(),/可加碼/,'2026-12-11: no 「可加碼」 next to 「先不動」');   // 2026-12-11 介面精簡
  assert.deepEqual(errors,[]);await context.close();}
 // 5. 風控溫度 is hidden for new data and can be turned on in settings; 390 layout has no overflow.
 {const {context,page,errors}=await open(fixture(),{width:390,height:844});
  assert.equal(await page.locator('.ov-tile[data-tile=risk]').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await page.evaluate(()=>openMarketSettings('marketTempBlock',true));await page.locator('#ts_risk').check();
  await page.getByRole('button',{name:'儲存溫度設定',exact:true}).click();await page.evaluate(()=>setTab('market'));
  assert.equal(await page.locator('.ov-tile[data-tile=risk]').count(),1);
  assert.deepEqual(errors,[]);await context.close();}
 console.log('advice card browser checks passed');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
