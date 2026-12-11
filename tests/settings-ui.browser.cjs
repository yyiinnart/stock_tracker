// 2026-12-11 設定頁改版：常用＝卡片、不常調整＝灰色列（點開才編輯）、一次一步的設定精靈、儲存鈕有改動才亮、小辭典搜尋、備份狀態卡。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const market=M.defaults();market.indexCode='^TWII';market.us.vixCode='^VIX';
const fixture={market,live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:115,fx:1,avg:50,prin:50000,note:''},{_id:'c',code:'CASH',name:'現金',cls:'現金',shares:1,price:300000,fx:1,avg:0,prin:0,note:''}],archives:{},dca:[],audit:[],recurring:[],notes:'',yield:[]};
const serviceUrl='https://script.google.com/macros/s/TESTMARKET/exec',token='c'.repeat(64);
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':'text/html');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const open=async(conn,width=1280)=>{
  const context=await browser.newContext({viewport:{width,height:900}});await context.route('https://**/*',r=>r.abort());
  await context.route(serviceUrl,r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,service:'stock-tracker-market',api:1})}));
  await context.addInitScript(([seed,conn])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));if(conn)localStorage.setItem('portfolio_market_connection',JSON.stringify(conn));localStorage.setItem('portfolio_auto_snapshot','off');localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:1,analy:1,market:1,records:1,plans:1,settings:1}}));}},[fixture,conn]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
  return {context,page,errors};
 };
 // 1. Not connected: tab icons, entry cards, one step at a time, manual form in a closed row.
 {const {context,page,errors}=await open(null);
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('cloudPanel');});
  assert.equal(await page.locator('.settings-tab svg').count(),4,'each settings tab has an icon');
  assert.equal(await page.locator('.settings-tab.on').innerText(),'同步');
  const body=page.locator('#cloudSetupBody');
  assert.match(await body.locator('.set-entries').innerText(),/我有連線碼[\s\S]*自己架設/);
  assert.equal(await body.locator('.wiz-step:not([hidden])').count(),1,'one step shows at a time');
  assert.match(await body.locator('.wiz-step:not([hidden])').innerText(),/1 \/ 5/);
  await body.getByRole('button',{name:'下一步'}).click();assert.match(await body.locator('.wiz-step:not([hidden])').innerText(),/2 \/ 5[\s\S]*建立 Google 專案/);
  await body.getByRole('button',{name:'第 5 步：連線'}).click();assert.equal(await body.getByRole('button',{name:'下一步'}).isVisible(),false,'no next on the last step');
  assert.equal(await page.locator('#syncServiceUrl').isVisible(),false,'manual form starts closed');
  await body.getByRole('button',{name:'填入網址與驗證碼'}).click();assert.equal(await page.locator('#syncServiceUrl').isVisible(),true);
  await body.getByRole('button',{name:'上一步'}).click();assert.match(await body.locator('.wiz-step:not([hidden])').innerText(),/4 \/ 5/);
  // The generated token box only appears after generating.
  await body.getByRole('button',{name:'第 3 步：驗證碼'}).click();assert.equal(await page.locator('#generatedSyncToken').isVisible(),false);
  await body.getByRole('button',{name:'產生新驗證碼'}).click();assert.match(await page.inputValue('#generatedSyncToken'),/^[a-f0-9]{64}$/);assert.equal(await page.inputValue('#syncServiceToken'),await page.inputValue('#generatedSyncToken'));
  // Start list in settings is one line.
  assert.equal(await page.locator('#startListSettings .start-line').count(),1);assert.equal(await page.locator('#startListSettings li').count(),0);
  assert.deepEqual(errors,[]);await context.close();}
 // 2. Connected market: service on one line, rows closed, dirty save, menu.
 {const {context,page,errors}=await open({url:serviceUrl,token});
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('marketPanel');});
  const line=page.locator('#marketSetupBody .svc-line');assert.match(await line.innerText(),/市場服務[\s\S]*已連線[\s\S]*觀察 \d+ 檔[\s\S]*報價 ✓/);
  assert.equal(await page.locator('#marketMineBody details.set-row[open]').count(),0,'rows start closed');
  assert.equal(await page.locator('#ms_index').isVisible(),false,'觀察與標籤 is a closed row');
  assert.match(await page.locator('#marketWatchBlock>summary').innerText(),/觀察與標籤[\s\S]*\^TWII・\^VIX・自選 0/);
  const form=page.locator('.temp-settings-form');assert.equal(await form.evaluate(f=>f.classList.contains('is-dirty')),false);assert.equal(await page.locator('.ts-dirty-chip').isVisible(),false);
  await page.locator('#ts_floor').fill('50000');assert.equal(await page.locator('.ts-dirty-chip').isVisible(),true,'a change shows 有變更');
  await page.locator('.ts-style-opt',{hasText:'溫度調節'}).click();assert.equal(await page.inputValue('#ts_style'),'balance');assert.equal(await page.locator('.ts-style-opt.on').innerText(),'溫度調節\n冷加碼・熱暫停');
  await page.locator('#marketTempBlock summary',{hasText:'偏熱時'}).click();await page.selectOption('#ts_hot','trim');assert.match(await page.locator('#marketTempBlock summary',{hasText:'偏熱時'}).innerText(),/可以減碼/,'the row value follows the field');
  await page.getByRole('button',{name:'儲存溫度設定'}).click();assert.equal(await page.evaluate(()=>[marketSettings.rebalance.cashFloor,marketSettings.rebalance.style,marketSettings.rebalance.hotAction].join()),'50000,balance,trim');
  assert.equal(await page.locator('.temp-settings-form').evaluate(f=>f.classList.contains('is-dirty')),false,'saved: back to the quiet button');
  assert.equal(await page.locator('#marketTempBlock summary',{hasText:'偏熱時'}).locator('xpath=..').evaluate(d=>d.open),true,'an opened row stays open after saving');
  await page.locator('#marketSetupBody .set-menu summary').click();assert.equal(await page.locator('#marketSetupBody').getByRole('button',{name:'修改連線'}).isVisible(),true);
  await page.keyboard.press('Escape');
  // 390: no horizontal overflow on any settings tab.
  await page.setViewportSize({width:390,height:844});
  for(const id of ['cloudPanel','marketPanel','updatePanel','helpPanel']){await page.evaluate(i=>showSettingsPanel(i),id);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'overflow at 390 on '+id);}
  await page.evaluate(()=>showSettingsPanel('marketPanel'));await page.screenshot({path:path.join(root,'work/settings-market-390.png'),fullPage:true});
  assert.deepEqual(errors,[]);await context.close();}
 // 3. Backup status card, update row, help rows and glossary search.
 {const {context,page,errors}=await open(null);
  await page.evaluate(()=>{setTab('settings');showSettingsPanel('updatePanel');});
  assert.equal(await page.locator('#bkStatusTitle').innerText(),'這台裝置還沒有備份');
  await page.evaluate(()=>{localStorage.setItem('portfolio_lastBackup',new Date(Date.now()-3*864e5).toISOString());localStorage.setItem('portfolio_backupRemindDays','30');checkBackupReminder();});
  assert.equal(await page.locator('#bkStatusTitle').innerText(),'3 天前已備份');assert.match(await page.locator('#bkStatusChips').innerText(),/27 天後提醒/);
  assert.equal(await page.locator('#bkStatusCard').getAttribute('class'),'set-status is-ok');
  assert.match(await page.locator('#updatePanel').innerText(),/程式版本/);
  await page.evaluate(()=>showSettingsPanel('helpPanel'));
  assert.equal(await page.locator('#guideEnabled').isChecked(),true);
  assert.equal(await page.locator('.glossary-group[open]').count(),0);
  await page.locator('#glossaryQ').fill('安全金');assert.ok(await page.locator('.glossary-group[open]').count()>=1,'a search opens the matching groups');
  assert.equal(await page.locator('.glossary dl>div:not([hidden])').evaluateAll(xs=>xs.every(x=>x.textContent.includes('安全金'))),true);
  await page.locator('#glossaryQ').fill('不存在的名詞xyz');assert.equal(await page.locator('.glossary-none').isVisible(),true);
  await page.locator('#glossaryQ').fill('');assert.equal(await page.locator('.glossary-group[open]').count(),0);assert.equal(await page.locator('.glossary-group:not([hidden])').count(),4);
  assert.deepEqual(errors,[]);await context.close();}
 console.log('PASS: settings redesign — icons, entry cards, step guide, closed rows, dirty save, menu, backup card, glossary search, 390');
}finally{await browser?.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
