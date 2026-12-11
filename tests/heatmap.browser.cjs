// Market P3: group heatmap (weights, colours, size toggle, jump to row) and the US zone with its settings.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const s=M.defaults();s.indexCode='^TWII';s.watch=[{code:'ABC',name:'自選測試',group:'自選',hidden:false}];
const fixture={live:[
 {_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1},
 {_id:'b',code:'1234',name:'測試 ETF',cls:'台股',shares:3000,price:50,fx:1},
 {_id:'u',code:'USX',name:'美元測試',cls:'美股',shares:20,price:400,fx:32},
 {_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:800000,fx:1}],market:s,archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const day=i=>new Date(Date.UTC(2025,0,1)+i*864e5).toISOString().slice(0,10);
const series=f=>Array.from({length:300},(_,i)=>[day(i),f(i),1000]);
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:[],foreignNet:[],foreignFutOI:[],margin:[]},
 history:{AAA:{source:'yahoo',rows:series(i=>50+i)},'1234':{source:'yahoo',rows:series(i=>400-i)},USX:{source:'yahoo',rows:series(i=>300+i*0.5)},'^TWII':{source:'yahoo',rows:series(i=>20000+i)},'^VIX':{source:'yahoo',rows:series(i=>40-i*0.1)},ABC:{source:'yahoo',rows:series(i=>10)}}};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));}},[fixture,cache]);
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
await page.evaluate(()=>{setTab('market');setMarketItemsView('heat');setMarketView('items');});await page.waitForTimeout(300);
// Heatmap: groups in watchlist order, weights from holdings (cash excluded), colours by position band.
const heat=page.locator('.market-heat-card');assert.equal(await heat.count(),1);
assert.deepEqual(await heat.locator('.heat-group h3 > span').allInnerTexts(),['台股','美股','自選'],'indices feed the temperatures and are not listed as items');
assert.match(await heat.locator('.heat-group').first().innerText(),/2 檔・位階 \d+・權重 \d+\.\d%/);
assert.match(await heat.locator('.heat-tile[data-code="AAA"]').getAttribute('class'),/heat-4/);
assert.match(await heat.locator('.heat-tile[data-code="1234"]').getAttribute('class'),/heat-0/);
const grow=c=>heat.locator(`.heat-tile[data-code="${c}"]`).evaluate(e=>parseFloat(e.style.flexGrow));
assert.ok(await grow('1234')>await grow('AAA'),'larger holding gets a larger tile');
await heat.getByRole('button',{name:'等大',exact:true}).click();
assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_market_heat_size')),'equal');assert.equal(await grow('1234'),await grow('AAA'));
// Clicking a tile switches the list to 全部 and highlights that row.
await page.evaluate(()=>setMarketGroup('美股'));
await page.locator('.market-heat-card .heat-tile[data-code="1234"]').click();
assert.equal(await page.evaluate(()=>marketGroup),'all');assert.equal(await page.locator('.market-list-card .market-row.is-flash[data-code="1234"]').count(),1);
// US temperature: a tile in the overview, only once codes are set; VIX never shows up as an item.
await page.evaluate(()=>setMarketView('temp'));let us=page.locator('.ov-tile[data-tile=us]');assert.equal(await us.count(),0);
await page.evaluate(()=>openMarketSettings('marketWatchBlock'));
await page.locator('#ms_us_index').fill('usx');await page.locator('#ms_us_vix').fill('^vix');
await page.locator('#marketWatchBlock').getByRole('button',{name:'儲存門檻',exact:true}).click();
assert.deepEqual(await page.evaluate(()=>marketSettings.us),{indexCode:'USX',vixCode:'^VIX'});
assert.equal(await page.evaluate(()=>MarketCore.watchlist(data,marketSettings).some(i=>i.code==='^VIX')),true,'VIX joins the service watchlist');
await page.evaluate(()=>setTab('market'));await page.waitForTimeout(200);us=page.locator('.ov-tile[data-tile=us]');
assert.match(await us.innerText(),/^美股\s*\d+\s*參考$/);assert.match(await us.getAttribute('aria-label'),/^美股溫度 \d+（參考）$/);   // 2026-12-11 介面精簡: the other temperatures are small pills in the heading
await us.click();assert.match(await page.locator('.ov-detail').innerText(),/VIX 百分位/);assert.match(await page.locator('.ov-tile.ov-main[data-tile=us] .alloc-scale').getAttribute('aria-label'),/^美股溫度 \d+\.\d，(低溫|偏冷|中性|偏熱|過熱)$/,'2026-12-11: same level scale as 台股溫度, on the main tile');assert.equal(await page.locator('.market-overview .market-row').count(),0,'no rows in the overview');
await page.evaluate(()=>setMarketView('items'));assert.equal(await page.locator('.heat-tile[data-code="^VIX"]').count(),0,'VIX is not an item');assert.equal(await page.locator('.heat-group h3 > span',{hasText:'美股大盤'}).count(),0);
// Settings and heat size survive reload; no overflow on a phone.
await page.reload();await page.evaluate(()=>{setTab('market');setMarketItemsView('heat');});await page.waitForTimeout(200);
assert.equal(await page.locator('.market-views button.on').innerText(),'標的','the last view is remembered');
assert.deepEqual(await page.evaluate(()=>marketSettings.us),{indexCode:'USX',vixCode:'^VIX'});assert.equal(await page.locator('.heat-size button.on').innerText(),'等大');
await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow at 390');
fs.mkdirSync(path.join(root,'work'),{recursive:true});await page.screenshot({path:path.join(root,'work','heatmap-390.png'),fullPage:true});
assert.deepEqual(errors,[]);console.log('PASS: heatmap groups, weights, colours, size toggle, jump; US temperature settings (no duplicate rows); 390 layout');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
