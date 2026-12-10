// 持股溫度: card, overrides, pasted TWSE data, calibration log (stats, red rows, fit), settings, backup, demo mode, family mode, 390 layout.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js'),A=require('../allocation-core.js');
const s=M.defaults();s.indexCode='IDXT';s.us.vixCode='VIXT';s.rebalance.setupAt='2026-01-01'; // safety setup done (2026-12-10)
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1},{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:800000,fx:1}],market:s,archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
// 30 weekdays of synthetic data ending 2026-02-11.
const days=[];for(let d=new Date(Date.UTC(2026,0,1));days.length<30;d=new Date(+d+864e5))if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));
const closes=days.map((_,i)=>1000+((i*37)%50)),amounts=days.map((_,i)=>8e10+((i*13)%7)*1e9);
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:days.map((d,i)=>[d,amounts[i]]),foreignNet:[],foreignFutOI:[],margin:[]},
 history:{IDXT:{source:'yahoo',rows:days.map((d,i)=>[d,closes[i],0])},VIXT:{source:'yahoo',rows:days.map((d,i)=>[d,15+i*0.2,0])},AAA:{source:'yahoo',rows:[]}}};
const expected=A.compute({index:days.map((d,i)=>[d,closes[i]]),amount:days.map((d,i)=>[d,amounts[i]]),vix:days.map((d,i)=>[d,15+i*0.2])});
const fmt=(y,m,rows)=>JSON.stringify({stat:'OK',fields:['日期','成交股數','成交金額','成交筆數','發行量加權股價指數','漲跌點數'],data:rows.map(([d,a,x])=>[`${y-1911}/${m}/${d}`,'1',a,'1',x,'0'])});
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_guide','done');}},[fixture,cache]);
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
await page.evaluate(()=>setTab('market'));await page.waitForTimeout(300);
const card=page.locator('#allocCard');
// Card: ring + five gauges with numbers and their sources.
assert.equal(await card.count(),1);
assert.equal(await card.locator('.alloc-dial-text b').innerText(),expected.holding.toFixed(1)+'%');
assert.equal(await card.locator('.alloc-gauge').count(),5);
assert.deepEqual(await card.locator('.alloc-gauge span').allInnerTexts(),['散戶','外資','位階','社交','量能']);
assert.equal(await card.locator('.alloc-gauge[data-key="position"] b').innerText(),expected.temps.position.value.toFixed(1));
assert.equal(await card.locator('.alloc-gauge[data-key="retail"] small').innerText(),'固定');
assert.equal(await card.locator('.alloc-gauge[data-key="volume"] small').innerText(),'資料');
assert.equal(await card.locator('.alloc-ring line.is-on').count(),Math.round(expected.holding));
// Clicking a gauge opens the data panel at its override box; overrides stay on this device only.
await card.locator('.alloc-gauge[data-key="position"]').click();
assert.equal(await page.evaluate(()=>document.activeElement.id),'allocT_position');
await page.locator('#allocT_position').fill('47.6');await page.locator('#allocIn_amount').fill('900');
await card.getByRole('button',{name:'套用手動值',exact:true}).click();
assert.equal(await card.locator('.alloc-gauge[data-key="position"] b').innerText(),'47.6');
assert.equal(await card.locator('.alloc-gauge[data-key="position"] small').innerText(),'手動');
const local=await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_alloc_local')));
assert.deepEqual(local.ov[days.at(-1)],{inputs:{amount:9e10},temps:{position:47.6}});
assert.equal(await page.evaluate(()=>JSON.stringify(marketSettings).includes('47.6')),false,'overrides are not synced');
await card.getByRole('button',{name:'清除手動值',exact:true}).click();
assert.equal(await card.locator('.alloc-gauge[data-key="position"] small').innerText(),'資料');
// Pasting two FMTQIK months adds newer days and wins over the service data.
const paste=fmt(2026,'02',[['12','90,000,000,000','1,100.00'],['13','70,000,000,000','900.00']])+'\n'+fmt(2026,'01',[['30','85,000,000,000','1,020.00']]);
await page.locator('#allocPaste').fill(paste);await card.getByRole('button',{name:'讀取',exact:true}).click();
assert.match(await card.locator('.alloc-paste').innerText(),/已貼上 2026-01、2026-02，共 3 天/);
assert.equal(await card.locator('.alloc-facts dd').first().innerText(),'02/13');
assert.equal(await card.locator('.alloc-gauge[data-key="position"] b').innerText(),'0.0','900 is the lowest close of the window');
// Picking a date recomputes for that day.
await page.locator('#allocDate').fill(days.at(-1));await page.locator('#allocDate').dispatchEvent('change');
assert.equal(await card.locator('.alloc-facts dd').first().innerText(),days.at(-1).slice(5).replace('-','/'));
await card.getByRole('button',{name:'清除貼上的資料',exact:true}).click();
await page.locator('#allocDate').fill('');await page.locator('#allocDate').dispatchEvent('change');
// Calibration log: add records, statistics, red rows over ±4, "優先改這項".
const addRec=async(app,at,vix)=>{
 if(vix!=null){await page.evaluate(()=>{allocOpen.data=true;renderMarketPage();});await page.locator('#allocIn_vix').fill(String(vix));await card.getByRole('button',{name:'套用手動值',exact:true}).click();}
 await page.evaluate(()=>{allocOpen.calib=true;renderMarketPage();});
 await page.locator('#allocAt').fill(at);
 for(const [k,v] of Object.entries(app))await page.locator('#allocApp_'+k).fill(String(v));
 await card.getByRole('button',{name:'新增紀錄',exact:true}).click();
};
const tool=await page.evaluate(()=>{const r=allocResult();return {...r.values,holding:r.holding};});
const lineSocial=v=>+(100-3*v).toFixed(1),dataVix=15+28*0.2;   // app 社交 follows 100 − 3 × VIX in every record
await addRec({...tool,social:lineSocial(dataVix),holding:+(tool.holding+1).toFixed(1)},'2026-02-11T21:00');
assert.equal(await page.evaluate(()=>marketSettings.alloc.log.length),1);
assert.match(await card.locator('.alloc-message').innerText(),/持股誤差 −1\.0/);
await addRec({...tool,social:lineSocial(dataVix),position:Math.min(100,tool.position+30),holding:+(tool.holding-6).toFixed(1)},'2026-02-11T21:05');
assert.equal(await card.locator('.alloc-table tbody tr').count(),2);
assert.equal(await card.locator('.alloc-table tbody tr.is-over').count(),1);
assert.match(await card.locator('.alloc-chip.is-worst').innerText(),/位階.*優先改這項/);
assert.match(await card.locator('#allocCalib summary').innerText(),/2 筆・1 筆超過 ±4/);
assert.match(await card.locator('.alloc-stats').innerText(),/平均絕對誤差\s*3\.5/);
// Fit needs 5 records with VIX; social = a − b × VIX is recovered and applied.
assert.equal(await card.getByRole('button',{name:/^擬合社交/}).isDisabled(),true);
assert.equal(await card.getByRole('button',{name:/^擬合外資/}).isDisabled(),true,'no foreign-flow data in this fixture');
for(const [i,v] of [16,18,20,22,24].entries())await addRec({...tool,social:lineSocial(v)},`2026-02-1${i}T10:00`,v);
assert.equal(await page.evaluate(()=>marketSettings.alloc.log.length),7);
await card.getByRole('button',{name:/^擬合社交/}).click();
assert.match(await card.locator('.alloc-fit-result').innerText(),/社交 ＝ 100\.00 − 3\.000 × VIX/);
await card.locator('.alloc-fit-result').getByRole('button',{name:'套用',exact:true}).click();
assert.deepEqual(await page.evaluate(()=>[marketSettings.alloc.params.socialA,marketSettings.alloc.params.socialB]),[100,3]);
assert.equal(await card.locator('.alloc-gauge[data-key="social"] small').innerText(),'VIX');
// Rebalance: smoothed 持股溫度 and the style switch (new data defaults to 溫度調節; 2026-12-10 renamed from 再平衡).
const rebal=page.locator('.temp-rebal');
assert.match(await rebal.innerText(),/依持股溫度近 5 日平均 \d+\.\d（(低溫|偏冷|中性|偏熱|過熱)）ⓘ・目標 \d+\.\d%，上下各 6%/);
assert.match(await rebal.locator('.rebal-style-line').innerText(),/溫度調節風格的建議/);assert.equal(await rebal.locator('.rebal-style').count(),0,'2026-12-10 第 2 批: style switch moved out of the card');
const smooth=await page.evaluate(()=>allocSmoothed());assert.equal(smooth.n,5);
assert.deepEqual(await page.evaluate(()=>MarketCore.rebalanceBand(allocSmoothed().value,marketSettings).equity),await page.evaluate(()=>{const t=100-allocSmoothed().value/2;return [Math.round((t-6)*10)/10,Math.round((t+6)*10)/10];}));
await page.evaluate(()=>setRebalanceStyle('long'));
assert.equal(await page.evaluate(()=>marketSettings.rebalance.style),'long');
assert.match(await page.locator('.temp-rebal').innerText(),/套用級距表/);assert.match(await page.locator('.temp-rebal').innerText(),/建議區間/);
await page.evaluate(()=>setRebalanceStyle('balance'));
// Delete one record.
await card.locator('.alloc-table tbody tr').first().getByRole('button',{name:'刪除這筆校準紀錄'}).click();
assert.equal(await page.evaluate(()=>marketSettings.alloc.log.length),6);
// Smoothing days and tolerance are adjustable in the temperature settings.
await page.evaluate(()=>openMarketSettings('marketTempBlock',true));await page.locator('#ts_smooth').fill('3');await page.locator('#ts_tol').fill('2.5');
await page.getByRole('button',{name:'儲存溫度設定',exact:true}).click();
assert.deepEqual(await page.evaluate(()=>[marketSettings.rebalance.smoothDays,marketSettings.rebalance.tolerance]),[3,2.5]);
await page.evaluate(()=>setTab('market'));assert.match(await page.locator('.temp-rebal').innerText(),/近 3 日平均.*上下各 2\.5%/);
// Settings block: save, validation, reset keeps the log.
await page.evaluate(()=>openMarketSettings('allocBlock'));
const block=page.locator('#allocBlock');assert.equal(await block.count(),1);
await page.locator('#allocP_retail').fill('40');await block.getByRole('button',{name:'儲存參數',exact:true}).click();
assert.equal(await page.evaluate(()=>marketSettings.alloc.params.retail),40);
await page.locator('#allocP_socialB').fill('');await block.getByRole('button',{name:'儲存參數',exact:true}).click();
assert.match(await page.locator('#allocParamsStatus').innerText(),/同時填寫或同時留空/);
await block.getByRole('button',{name:'恢復預設參數',exact:true}).click();
assert.deepEqual(await page.evaluate(()=>marketSettings.alloc.params),A.defaultParams());
assert.equal(await page.evaluate(()=>marketSettings.alloc.log.length),6);
// Saved with the portfolio, in the sync payload, and validated on import.
await page.reload();await page.evaluate(()=>setTab('market'));await page.waitForTimeout(200);
assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolioDemo_v3')).market.alloc.log.length),6);
assert.equal(await page.evaluate(()=>portfolioPayload().market.alloc.log.length),6);
assert.equal(await page.evaluate(()=>{try{PortfolioCore.validate({...portfolioPayload(),market:{...marketSettings,alloc:{version:1,params:{posDays:0},log:[]}}});return 'accepted';}catch(e){return 'rejected';}}),'rejected');
// Demo mode blocks editing the log.
await page.evaluate(()=>togglePrivacy(true));await page.evaluate(()=>setTab('market'));
await page.evaluate(()=>allocAddRecord());
assert.equal(await page.evaluate(()=>marketSettings.alloc.log.length),6);
await page.evaluate(()=>togglePrivacy(false));
// 390 layout.
await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{setTab('market');allocOpen.data=true;allocOpen.calib=true;renderMarketPage();});await page.waitForTimeout(150);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow at 390');
fs.mkdirSync(path.join(root,'work'),{recursive:true});await page.locator('#allocCard').screenshot({path:path.join(root,'work','alloc-390.png')});
// Read-only (guest) devices see the card; the model parameters stay with the owner (2026-12-10).
await page.evaluate(()=>{marketConnection={url:'https://script.google.com/macros/s/TEST/exec',token:'a'.repeat(64),role:'guest'};setTab('market');});
assert.equal(await page.locator('#allocCard').count(),1);assert.equal(await page.locator('.market-heat-card').count(),0);
await page.evaluate(()=>{focusSetting('marketPanel');renderMarketSettings();});assert.equal(await page.locator('#allocBlock').count(),0,'2026-12-10 第 3 批: read-only devices do not see the model parameters');
assert.deepEqual(errors,[]);console.log('PASS: alloc card, overrides, paste, calibration stats/red rows/fit, settings, backup, demo mode, family, 390 layout');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
