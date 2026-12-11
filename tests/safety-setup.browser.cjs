// 安全設定（2026-12-10）：新資料沒設定安全金與風格前不顯示建議金額；持股建議卡裡的 3 步設定；卡片上直接改安全金；展示模式擋編輯。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const days=[];for(let d=new Date(Date.UTC(2026,0,1));days.length<30;d=new Date(+d+864e5))if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:days.map((d,i)=>[d,8e10+((i*13)%7)*1e9]),foreignNet:[],foreignFutOI:[],margin:[]},
 history:{IDXT:{source:'yahoo',rows:days.map((d,i)=>[d,1000+((i*37)%50),0])},VIXT:{source:'yahoo',rows:days.map((d,i)=>[d,15+i*0.2,0])}}};
const market=M.defaults();market.indexCode='IDXT';market.us.vixCode='VIXT';
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1,avg:80,prin:80000},{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:300000,fx:1},{_id:'d',code:'CASH2',name:'生活費',cls:'現金',shares:1,price:100000,fx:1}],market,archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:1,analy:1,market:1,records:1,plans:1,settings:1}}));}},[fixture,cache]);
  const page=await context.newPage(),errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
  await page.goto(url);await page.evaluate(()=>setTab('market'));
  const card=page.locator('.market-rebal-card');
  // 1. New data (floor 0, never confirmed): no amount, no style switch, one clear button.
  let text=await card.innerText();
  assert.match(text,/先設定安全金與風格，才會顯示建議金額/);assert.doesNotMatch(text,/可加碼|在區間內|高於區間/);
  assert.equal(await card.locator('.rebal-style').count(),0);
  // 2. Step 1: cash accounts (draft only, nothing saved yet).
  await card.getByRole('button',{name:'開始設定（3 步）'}).click();
  assert.match(await card.innerText(),/哪些現金要拿來投資/);
  await card.locator('.rs-cash input').nth(1).uncheck();
  await card.getByRole('button',{name:'下一步'}).click();
  assert.equal(await page.evaluate(()=>marketSettings.rebalance.cashIds),null,'nothing saved halfway');
  // 3. Step 2: an amount (or an explicit "no safety cash") is required; the helper fills months × monthly.
  await card.getByRole('button',{name:'下一步'}).click();
  assert.match(await card.locator('.rs-error').innerText(),/請先選每月有沒有固定收入/);
  await card.getByText('有固定收入（薪水等）').click();
  await card.getByRole('button',{name:'下一步'}).click();
  assert.match(await card.locator('.rs-error').innerText(),/請填安全金金額/);
  await page.fill('#rsMonthly','20000');await page.selectOption('#rsMonths','6');await card.getByRole('button',{name:'算出金額'}).click();
  assert.equal(await page.inputValue('#rsFloor'),'120000');
  assert.match(await page.locator('#rsEffect').innerText(),/持股最多約 \d+%/);
  assert.equal(await card.locator('.rs-error').count(),0,'the error goes away once an amount is there');
  await card.getByRole('button',{name:'下一步'}).click();
  // 4. Step 3: a style is required; the answer marks the suggested one.
  await card.getByRole('button',{name:'下一步'}).click();assert.match(await card.locator('.rs-error').innerText(),/請選一種持股風格/);
  await card.getByText('不太願意，想長期持有').click();
  assert.match(await card.locator('.rs-style.is-on').innerText(),/長期投入\s*建議/);
  await card.getByRole('button',{name:'下一步'}).click();
  // 5. Summary, then saved.
  text=await card.innerText();assert.match(text,/1 個帳戶/);assert.match(text,/120,000 TWD/);assert.match(text,/長期投入/);
  await card.getByRole('button',{name:'完成設定'}).click();
  const r=await page.evaluate(()=>marketSettings.rebalance);
  assert.deepEqual([r.cashIds,r.cashFloor,r.style],[['c'],120000,'long']);assert.match(r.setupAt,/^\d{4}-\d{2}-\d{2}$/);
  text=await card.innerText();assert.match(await card.locator('.rebal-mine').textContent(),/安全金 12 萬/);assert.match(text,/(每月|定期定額|在區間內|高於上緣|接近區間|可加碼|不用動|暫停加碼|暫不加碼|偏熱)/);   // 2026-12-11 介面精簡: 我的設定 is the gear menu; shorter headlines
  // 6. Edit the safety cash from 我的設定 (2026-12-11: opens step 2, saved directly); 0 shows a standing warning (but amounts stay, since it was a choice).
  await card.locator('.rebal-gear > summary').click();await card.locator('.rebal-mine').getByRole('button',{name:/^安全金/}).click();await page.locator('#rsNone').check();
  await card.getByRole('button',{name:'儲存',exact:true}).click();
  assert.equal(await page.evaluate(()=>marketSettings.rebalance.cashFloor),0);
  assert.match(await card.locator('.rebal-floor.is-warn').innerText(),/目前沒有保留安全金/);
  // 7. Survives a reload (it is in the saved market settings).
  await page.reload();await page.evaluate(()=>setTab('market'));
  assert.equal(await card.locator('.rebal-floor.is-warn').count(),1);
  // 8. 展示模式 blocks editing.
  await page.evaluate(()=>{privacyMask=true;renderMarketPage();});
  await card.locator('.rebal-alerts').getByRole('button',{name:'設定',exact:true}).click();
  assert.equal(await page.locator('.rebal-setup').count(),0,'privacy mode blocks the edit');
  assert.ok(dialogs.some(m=>/展示模式/.test(m))||await page.getByText(/展示模式中無法編輯/).count()>0);
  if(viewport.width<500)assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow at 390');
  assert.deepEqual(errors,[]);
  await context.close();
 }
 // 9. Settings saved before this step with a floor above 0 count as done (no setup prompt).
 {const s=M.defaults();s.indexCode='IDXT';s.us.vixCode='VIXT';s.rebalance.cashFloor=50000;const fx={...fixture,market:s};
  const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_guide','done');}},[fx,cache]);
  const page=await context.newPage();await page.goto(url);await page.evaluate(()=>setTab('market'));
  const text=await page.locator('.market-rebal-card').innerText();
  assert.doesNotMatch(text,/先設定安全金/);assert.match(await page.locator('.market-rebal-card .rebal-mine').textContent(),/安全金 5 萬/);
  await context.close();}
 console.log('safety setup browser checks passed');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
