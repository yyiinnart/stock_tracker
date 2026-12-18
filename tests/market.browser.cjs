const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
// Existing user: market settings saved with the values that were the defaults before 2026-12-03
// (500k floor, asymmetric steps). New data now starts neutral; that case is in family.browser.cjs.
const savedMarket=(()=>{const M=require('../market-core.js');return M.normalize({version:1,indexCode:'',extraWatch:[],position:{lookback:250,bands:[20,40,60,80]},labels:M.defaults().labels,rebalance:{base:'total',cashFloor:0,cashFloorCurrency:'TWD'}});})();
const fixture={market:savedMarket,live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:115,fx:1,avg:50,prin:50000,note:''},{_id:'u',code:'USX',name:'美元測試',cls:'美股',shares:5,price:20,fx:32,avg:20,prin:3200},{_id:'c',code:'CASH',name:'現金',cls:'現金',shares:1,price:100000,fx:1}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const day=i=>new Date(Date.UTC(2026,0,1)+i*864e5).toISOString().slice(0,10);
const rows=(n,f)=>Array.from({length:n},(_,i)=>[day(i),f(i),1000]);
const serviceUrl='https://script.google.com/macros/s/TESTMARKET/exec',token='c'.repeat(64);
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900}});
const calls=[];let watch=[],market={api:1,updatedAt:new Date().toISOString(),history:{},errors:[]};
await context.route('https://**/*',r=>r.abort());
await context.route(serviceUrl,async r=>{const body=JSON.parse(r.request().postData()||'{}');calls.push(body.method);const reply=o=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(o)});
 if(body.token!==token)return reply({ok:false,error:'市場服務驗證碼不正確或服務尚未設定'});
 if(body.method==='info')return reply({ok:true,service:'stock-tracker-market',api:1});
 if(body.method==='setWatchlist'){watch=body.items;return reply({ok:true,count:watch.length});}
 if(body.method==='refresh'){market={api:1,updatedAt:new Date().toISOString(),history:{AAA:{source:'yahoo',rows:rows(260,i=>i<259?100+i*0.2:110)},USX:{source:'yahoo',rows:rows(40,i=>20+i)}},errors:[{code:'USX',error:'Yahoo HTTP 429'}],market:{volume:rows(300,i=>1e11+(i%7)*1e9).map(r=>r.slice(0,2)),foreignNet:rows(300,i=>(i%11)-5).map(r=>r.slice(0,2)),foreignFutOI:rows(300,i=>-i).map(r=>r.slice(0,2)),margin:rows(300,i=>1e6-i*100).map(r=>r.slice(0,2)),pending:0,
  // 2026-12-19: 匯率 and 恐懼與貪婪 for the latest day; the index high／low (taiex) is added before 「更新」 is tested.
  usdTwd:rows(300,()=>32).map(r=>r.slice(0,2)),fearGreed:rows(300,()=>50).map(r=>r.slice(0,2)),...(globalThis.__drop||{})}};return reply({ok:true,updatedAt:market.updatedAt,errors:market.errors});}
 if(body.method==='getMarket')return reply({ok:true,service:'stock-tracker-market',api:1,market,watchlist:watch});
 return reply({ok:false,error:'不支援的操作'});});
await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));},fixture);
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
// Empty state, then connect from settings.
await page.locator('[data-page=market]').click();assert.match(await page.locator('#marketBody').innerText(),/設定市場資料來源/);assert.equal(calls.length,0);
await page.locator('#marketBody').getByRole('button',{name:'設定市場資料來源'}).click();
assert.match(await page.locator('#marketSetupBody').innerText(),/我有唯讀連線碼[\s\S]*自己架設/);await page.evaluate(()=>openMarketForm());   // 2026-12-11 設定頁改版: entry cards; the form is in a row
await page.locator('#marketServiceUrl').fill(serviceUrl);await page.locator('#marketServiceToken').fill('d'.repeat(64));await page.getByRole('button',{name:'測試並儲存市場連線'}).click();
await page.getByText(/✗ 市場服務驗證碼不正確/).waitFor();
await page.locator('#marketServiceToken').fill(token);await page.getByRole('button',{name:'測試並儲存市場連線'}).click();await page.getByText('✓ 連線成功').waitFor();
assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem('portfolioDemo_v3'))).includes('TESTMARKET')),false);
// Opening the tab sends the holdings watchlist, triggers a first refresh and renders rows.
await page.locator('[data-page=market]').click();assert.equal(await page.locator('.market-views button.on').innerText(),'溫度','the tab opens on 溫度');
await page.evaluate(()=>{setMarketItemsView('list');setMarketView('items');});await page.locator('.market-list-card .market-row[data-code=AAA] .pos-value').waitFor();
assert.deepEqual(calls.slice(-3),['setWatchlist','refresh','getMarket']);assert.deepEqual(watch,[{code:'AAA',market:'TW'},{code:'USX',market:'US'}]);
const aaa=await page.locator('.market-list-card .market-row[data-code=AAA]').innerText();assert.match(aaa,/測試股票/);assert.match(aaa,/價值區/);assert.match(aaa,/低檔/);assert.match(aaa,/MA100/);
assert.match(await page.locator('.market-list-card .market-row[data-code=USX]').innerText(),/Yahoo HTTP 429/);assert.match(await page.locator('.market-status').innerText(),/1 檔更新失敗/);
// Watchlist groups: holdings group by class, chips filter, hidden items leave the count but stay in the service list.
const card=page.locator('.market-list-card');assert.match(await card.locator('h2').innerText(),/觀察標的\s*2 檔/);
assert.deepEqual(await card.locator('.watch-group-title').evaluateAll(e=>e.map(x=>x.firstChild.textContent)),['台股','美股']);
await card.locator('.watch-chips button[data-group=美股]').click();assert.deepEqual(await card.locator('.market-row').evaluateAll(e=>e.map(x=>x.dataset.code)),['USX']);await card.locator('.watch-chips button[data-group=all]').click();
await card.locator('.market-row[data-code=USX] .row-more > summary').click();await card.locator('.market-row[data-code=USX] .row-more').getByRole('button',{name:'隱藏'}).click();
assert.match(await card.locator('h2').innerText(),/1 檔/);assert.equal(await card.locator('.market-row[data-code=USX]').count(),0);
await card.getByRole('button',{name:/顯示已隱藏（1）/}).click();assert.equal(await card.locator('.market-row.is-hidden[data-code=USX]').count(),1);
assert.ok(await page.evaluate(()=>marketWatchlist().some(i=>i.code==='USX')),'hidden stays in the service list');
await card.locator('.market-row[data-code=USX] .row-more > summary').click();await card.locator('.market-row[data-code=USX] .row-more').getByRole('button',{name:'取消隱藏'}).click();
assert.deepEqual(await page.evaluate(()=>marketSettings.holdingView),{});
await card.getByRole('button',{name:'管理分組'}).click();await page.locator('#newGroupName').fill('核心');await page.getByRole('button',{name:'新增分組'}).click();assert.deepEqual(await page.evaluate(()=>marketSettings.groups),['核心']);
await card.locator('.market-row[data-code=AAA] .row-more > summary').click();await card.locator('.market-row[data-code=AAA] .row-more select').selectOption('核心');
assert.equal(await page.evaluate(()=>marketSettings.holdingView.AAA.group),'核心');assert.deepEqual(await card.locator('.watch-group-title').evaluateAll(e=>e.map(x=>x.firstChild.textContent)),['美股','核心']);
await card.locator('.market-row[data-code=AAA] .row-more > summary').click();await card.locator('.market-row[data-code=AAA] .row-more select').selectOption('__auto');assert.deepEqual(await page.evaluate(()=>marketSettings.holdingView),{});
assert.equal(await card.locator('.watch-groups-panel').isVisible(),true,'panel stays open while editing');await card.locator('.watch-groups-panel').getByRole('button',{name:'刪除'}).click();assert.deepEqual(await page.evaluate(()=>marketSettings.groups),[]);
// Page layout (2026-12-09): toolbar with 溫度｜標的; 標的 shows one card (heatmap or list), 溫度 one overview card.
assert.deepEqual(await page.locator('#marketBody > *').evaluateAll(els=>els.map(e=>e.className)),['market-toolbar','card market-items-card market-list-card'],'items view: toolbar → list');
await page.evaluate(()=>setMarketView('temp'));
assert.deepEqual(await page.locator('#marketBody > *').evaluateAll(els=>els.map(e=>e.className)),['market-toolbar','market-temp-grid'],'temperature view: toolbar → monitoring + rebalance');
assert.deepEqual(await page.locator('.market-temp-grid > *').evaluateAll(els=>els.map(e=>e.className)),['card market-rebal-card','card market-temp-card market-overview'],'2026-12-10 版面整理: the rebalance card first, then the monitoring card');
assert.equal(await page.locator('.market-overview .ov-tile.is-on').getAttribute('data-tile'),'alloc','台股溫度 opens by default');
await page.locator('.market-overview .ov-tile[data-tile=risk]').click();
assert.equal(await page.locator('.market-status-card').count(),0);assert.match(await page.locator('.market-toolbar .market-status').getAttribute('title'),/價格更新 .*・大盤資料至/);   // 2026-12-11 介面精簡: one time in the toolbar, both dates in the tooltip
await page.locator('.market-toolbar .market-more > summary').click();assert.equal(await page.getByRole('button',{name:/強制重新抓取全部/}).isVisible(),true);await page.locator('.market-toolbar .market-more > summary').click();
// Temperature card sits above the list; without an index code the index part is reported missing.
assert.equal(await page.locator('.market-temp-grid > .card').nth(1).evaluate(e=>e.classList.contains('market-temp-card')),true,'2026-12-10 版面整理: second, after the rebalance card');
const temp=await page.locator('.market-temp-card').innerText();assert.match(temp,/風控溫度/);assert.match(temp,/缺 大盤位階（設定頁填大盤代號）/);assert.match(temp,/風控溫度\s*對照\s*\d+\s*(低溫|偏冷|中性|偏熱|過熱)/);assert.match(temp,/四項指標（只供對照）/);
// Rebalance follows today's 台股溫度 (2026-12-11); without an index there is no range yet, but the current share still shows.
const rebal=await page.locator('.market-rebal-card').innerText();assert.match(rebal,/台股溫度資料不足，暫時沒有建議區間/);
// Rebalance uses stocks 118,200 and cash 100,000 → 54.2%; the 500k default floor blocks adding.
assert.match(rebal,/54\.2%/);assert.match(await page.locator('.market-rebal-card .rebal-mine').textContent(),/安全金 50 萬/);   // 2026-12-11 介面精簡: 我的設定 is the gear menu
// 2026-12-11: cash accounts are chosen in 我的設定 → step 1, saved directly.
const mine=page.locator('.market-rebal-card .rebal-mine');
await page.locator('.market-rebal-card .rebal-gear > summary').click();await mine.getByRole('button',{name:/^投資用現金/}).click();await page.locator('.rs-cash input').uncheck();await page.locator('.market-rebal-card').getByRole('button',{name:'儲存',exact:true}).click();
assert.match(await page.locator('.market-rebal-card').innerText(),/100\.0%/);assert.deepEqual(await page.evaluate(()=>marketSettings.rebalance.cashIds),[]);
await page.locator('.market-rebal-card .rebal-gear > summary').click();await mine.getByRole('button',{name:/^投資用現金/}).click();await page.locator('.rs-cash input').check();await page.locator('.market-rebal-card').getByRole('button',{name:'儲存',exact:true}).click();
assert.deepEqual(await page.evaluate(()=>marketSettings.rebalance.cashIds),['c']);assert.match(await page.locator('.market-rebal-card').innerText(),/54\.2%/);
await page.locator('.market-temp-card [aria-controls=tempHelp]').click();assert.equal(await page.locator('#tempHelp').isVisible(),true);
// Settings show one category at a time; the gear on the card opens the market panel.
await page.locator('.market-rebal-card [aria-label=持股建議設定]').click();await page.locator('.market-rebal-card .rebal-mine').getByRole('button',{name:'更多設定'}).click();   // 2026-12-11 介面精簡: the gear is a menu
assert.equal(await page.locator('#marketPanel').isVisible(),true);assert.equal(await page.locator('#cloudPanel').isVisible(),false);assert.equal(await page.locator('.settings-tab.on').innerText(),'市場與報價');assert.equal(await page.locator('#quotePanel').count(),0,'2026-12-11: quotes always come from the market service');assert.match(await page.locator('#marketSetupBody').innerText(),/報價 ✓/);assert.equal(await page.locator('#marketMinePanel').isVisible(),true);   // 2026-12-11: merged tab
assert.equal(await page.locator('#marketMineBody details.setup-guide').count(),2,'2026-12-17: 更新服務程式 and 從頭架設教學 are separate grey rows');assert.equal(await page.locator('#marketMineBody details.set-row[open]:not(#marketRedeployRow)').count(),0,'2026-12-11: rows start closed (2026-12-17: 更新服務程式 opens itself when the service is old)');assert.equal(await page.locator('#marketSetupBody details[open]').count(),0,'2026-12-10 第 3 批: 進階 sections start collapsed');assert.equal(await page.locator('#marketServiceUrl').count(),0,'connected: form hidden');
await page.locator('#marketSetupBody .set-menu summary').click();await page.locator('#marketSetupBody').getByRole('button',{name:'修改連線'}).click();   // 2026-12-11: in the ⋯ menu
assert.equal(await page.locator('#marketServiceUrl').inputValue(),serviceUrl);await page.locator('#marketSetupBody').getByRole('button',{name:'取消'}).click();
await page.locator('.settings-tab[data-panel=updatePanel]').click();assert.equal(await page.locator('#backupPanel').isVisible(),true);assert.equal(await page.locator('#updatePanel').isVisible(),true);assert.equal(await page.locator('#marketPanel').isVisible(),false);
await page.reload();await page.evaluate(()=>setTab('settings'));assert.equal(await page.locator('.settings-tab.on').innerText(),'備份與更新','last category is remembered');
// Temperature settings: invalid range refused, floor change saved and shown.
await page.evaluate(()=>openMarketSettings('marketTempBlock',true));
await page.locator('#ts_lo_0').fill('99');await page.locator('#ts_hi_0').fill('10');await page.getByRole('button',{name:'儲存溫度設定'}).click();assert.match(await page.locator('#temperatureSettingsStatus').innerText(),/✗/);
await page.locator('#ts_lo_0').fill('90');await page.locator('#ts_hi_0').fill('100');await page.locator('#ts_floor').fill('20000');await page.getByRole('button',{name:'儲存溫度設定'}).click();
assert.match(await page.locator('#temperatureSettingsStatus').innerText(),/已儲存/);assert.equal(await page.evaluate(()=>marketSettings.rebalance.cashFloor),20000);
await page.locator('[data-page=market]').click();assert.match(await page.locator('.market-rebal-card .rebal-mine').textContent(),/安全金 2 萬/);   // 2026-12-11 介面精簡
// Cached data shows after reload without another call within the hour.
const before=calls.length;await page.reload();await page.locator('[data-page=market]').click();await page.evaluate(()=>setMarketView('items'));await page.locator('.market-list-card .market-row[data-code=AAA] .pos-value').waitFor();assert.equal(calls.length,before);
// Unchanged watchlist does not resend; manual read only fetches (2026-12-19: when nothing 台股溫度 needs is missing).
market.market.taiex=market.market.volume.map(r=>[r[0],1010,990,1000]);
await page.getByRole('button',{name:'讀取最新資料'}).click();await page.waitForFunction(n=>window.__n===undefined&&document.querySelector('.market-status'),null);await page.waitForTimeout(200);assert.deepEqual(calls.slice(before),['getMarket']);
// 2026-12-19: 「更新」 also asks the service to fetch when the stored data lacks what 台股溫度 needs — once, then not again for 30 minutes.
{const stored=market;market={...market,market:{...market.market,usdTwd:[],taiex:market.market.taiex.slice(0,-1)}};globalThis.__drop={usdTwd:[]};const n=calls.length;
 await page.getByRole('button',{name:'讀取最新資料'}).first().click();await page.waitForFunction(()=>!marketBusy);
 assert.deepEqual(calls.slice(n),['getMarket','refresh','getMarket']);
 assert.match(await page.locator('.market-message').innerText(),/已請服務重新抓取，仍缺指數高低、匯率：原因見台股溫度的提示/);
 const m=calls.length;await page.getByRole('button',{name:'讀取最新資料'}).first().click();await page.waitForFunction(()=>!marketBusy);
 assert.deepEqual(calls.slice(m),['getMarket'],'not again within 30 minutes');
 globalThis.__drop=undefined;market=stored;await page.evaluate(()=>localStorage.removeItem('portfolio_market_fill_at'));}
// Threshold editing: invalid input is refused, valid input persists, syncs into backups.
await page.evaluate(()=>openMarketSettings('marketWatchBlock',true));
await page.locator('#ms_bands').fill('40, 20, 60, 80');await page.getByRole('button',{name:'儲存門檻'}).click();assert.match(await page.locator('#marketSettingsStatus').innerText(),/✗ 位階分級/);
await page.locator('#ms_bands').fill('10, 30, 70, 90');await page.getByRole('button',{name:'儲存門檻'}).click();assert.match(await page.locator('#marketSettingsStatus').innerText(),/已儲存/);
assert.equal(await page.locator('#ms_extra').count(),0);assert.match(await page.locator('.watch-moved').innerText(),/在「市場」分頁管理/);
// Extras are added from the market tab; the watchlist is only resent when the user reads data.
await page.locator('.watch-moved button').click();assert.equal(await page.locator('#watchCode').isVisible(),true);
await page.locator('#watchCode').fill('1234');await page.getByRole('button',{name:'加入觀察'}).click();assert.match(await page.locator('.market-list-card').innerText(),/已加入 1234/);
await page.getByRole('button',{name:'＋ 新增標的'}).click();await page.locator('#watchCode').fill(' abc ');await page.locator('#watchName').fill('自選測試');await page.getByRole('button',{name:'加入觀察'}).click();
await page.getByRole('button',{name:'＋ 新增標的'}).click();await page.locator('#watchCode').fill('AAA');await page.getByRole('button',{name:'加入觀察'}).click();assert.match(await page.locator('.market-list-card').innerText(),/✗ AAA 已在觀察清單/);
await page.getByRole('button',{name:'＋ 新增標的'}).click();
await page.evaluate(()=>persistNow());await page.reload();assert.deepEqual(await page.evaluate(()=>marketSettings.position.bands),[10,30,70,90]);assert.deepEqual(await page.evaluate(()=>marketWatchlist().map(i=>i.code)),['AAA','USX','1234','ABC']);assert.deepEqual(await page.evaluate(()=>marketSettings.watch.map(w=>[w.code,w.name,w.group])),[['1234','','自選'],['ABC','自選測試','自選']]);
const exp=page.waitForEvent('download');await page.evaluate(()=>exportJSON());const backup=JSON.parse(fs.readFileSync(await (await exp).path(),'utf8'));assert.deepEqual(backup.market.extraWatch,['1234','ABC']);assert.equal(JSON.stringify(backup).includes(token),false);assert.equal(JSON.stringify(backup).includes('history'),false);
await page.evaluate(()=>{const o=JSON.parse(JSON.stringify({live:data,archives,dca,audit,recurring,notes,yield:YIELD}));pendingImport=o;applyImport();});assert.deepEqual(await page.evaluate(()=>marketSettings),await page.evaluate(()=>MarketCore.defaults()));
await page.evaluate(o=>{pendingImport=o;applyImport();},backup);assert.deepEqual(await page.evaluate(()=>marketSettings.extraWatch),['1234','ABC']);
await page.evaluate(o=>{pendingImport={...o,market:{version:1,indexCode:'bad code!'}};try{applyImport();}catch(e){}},backup);assert.deepEqual(await page.evaluate(()=>marketSettings.extraWatch),['1234','ABC']);
// Corrupt stored settings fall back to defaults instead of breaking the page.
await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('portfolioDemo_v3'));s.market={version:9};localStorage.setItem('portfolioDemo_v3',JSON.stringify(s));});await page.reload();assert.equal(await page.evaluate(()=>marketSettings.version),1);
await page.evaluate(()=>{marketSettings=MarketCore.normalize({...marketSettings,extraWatch:['1234','ABC']});save();persistNow();});
// Changed watchlist is resent and new codes trigger a refresh.
await page.locator('[data-page=market]').click();await page.getByRole('button',{name:'讀取最新資料'}).click();await page.waitForFunction(()=>!document.querySelector('.market-actions button[disabled]'));
assert.deepEqual(watch.map(i=>i.code),['AAA','USX','1234','ABC']);assert.ok(calls.slice(-3).includes('refresh'));
assert.match(await page.locator('.market-list-card .market-row[data-code="1234"]').innerText(),/尚無資料/);
for(const width of [1440,768,390]){await page.setViewportSize({width,height:900});await page.screenshot({path:path.join(root,'work/market-'+width+'.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow at '+width);}
await page.evaluate(()=>focusSetting('marketPanel'));await page.screenshot({path:path.join(root,'work/market-settings-390.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
await page.setViewportSize({width:1280,height:900});
// Disconnect removes only local connection and cache.
await page.locator('#marketSetupBody .set-menu summary').click();await page.locator('#marketSetupBody').getByRole('button',{name:'中斷連線'}).click();   // 2026-12-11: in the ⋯ menu
assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_market_connection')),null);assert.equal(await page.evaluate(()=>data.length),3);
assert.deepEqual(errors,[]);console.log('PASS: market tab, watchlist from holdings, first refresh, cache, thresholds, backup/import, layout 1440/768/390');
}finally{await browser?.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
