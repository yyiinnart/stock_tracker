// 台股溫度: card, overrides, pasted TWSE data, read-only formula note (2026-12-10: no calibration or parameter UI), rebalance basis, backup, family mode, 390 layout.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js'),A=require('../allocation-core.js');
const s=M.defaults();s.indexCode='IDXT';s.us.vixCode='VIXT';s.rebalance.setupAt='2026-01-01'; // safety setup done (2026-12-10)
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1},{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:800000,fx:1}],market:s,archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
// 30 weekdays of synthetic data ending 2026-02-11.
const days=[];for(let d=new Date(Date.UTC(2026,0,1));days.length<30;d=new Date(+d+864e5))if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));
const closes=days.map((_,i)=>1000+((i*37)%50)),amounts=days.map((_,i)=>8e10+((i*13)%7)*1e9);
// 2026-12-19 位階 (KD): the service's official TAIEX high／low (taiex) ends the day before; the last day's live high／low sits on the index row.
const hl=days.map((d,i)=>[d,closes[i]+5+(i%3),closes[i]-4-(i%2),closes[i]]);
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:days.map((d,i)=>[d,amounts[i]]),foreignNet:[],foreignFutOI:[],margin:[],taiex:hl.slice(0,-1)},
 history:{IDXT:{source:'yahoo',rows:days.map((d,i)=>i===days.length-1?[d,closes[i],0,hl[i][1],hl[i][2]]:[d,closes[i],0])},VIXT:{source:'yahoo',rows:days.map((d,i)=>[d,15+i*0.2,0])},AAA:{source:'yahoo',rows:[]}}};
const expected=A.compute({hl,index:days.map((d,i)=>[d,closes[i]]),amount:days.map((d,i)=>[d,amounts[i]]),vix:days.map((d,i)=>[d,15+i*0.2])});
const fmt=(y,m,rows)=>JSON.stringify({stat:'OK',fields:['日期','成交股數','成交金額','成交筆數','發行量加權股價指數','漲跌點數'],data:rows.map(([d,a,x])=>[`${y-1911}/${m}/${d}`,'1',a,'1',x,'0'])});
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_guide','done');}},[fixture,cache]);
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);
await page.evaluate(()=>setTab('market'));await page.waitForTimeout(300);
const card=page.locator('#allocCard');
// Card: temperature scale + five gauges with numbers and their sources; gauges are not buttons (2026-12-10); the ring moved to 持股建議 (2026-12-11).
assert.equal(await card.count(),1);
const temp=(100-expected.holding)*2;
assert.equal(await card.locator('.alloc-dial').count(),0);assert.equal(await card.locator('.alloc-ring').count(),0);
const tile=page.locator('.ov-tile.ov-main[data-tile=alloc]');assert.equal(await card.locator('.alloc-scale').count(),0);   // 2026-12-11 介面精簡: the level scale and the date sit on the main tile
assert.match(await tile.locator('.alloc-scale').getAttribute('aria-label'),new RegExp(`^台股溫度 ${temp.toFixed(1)}，(低溫|偏冷|中性|偏熱|過熱)$`));
assert.equal(await tile.locator('.ov-val b').innerText(),String(Math.round(temp)),'one temperature: the tile (whole number) and the scale agree');
assert.equal(await card.locator('.alloc-gauge').count(),5);assert.equal(await card.locator('button.alloc-gauge').count(),0);
assert.deepEqual(await card.locator('.alloc-gauge span').allInnerTexts(),['散戶','外資','位階','社交','量能']);   // 2026-12-17: the source is a tag under the name (資料 has none)
assert.deepEqual(await card.locator('.alloc-gauge').evaluateAll(g=>g.map(x=>x.querySelector('.alloc-tag')?.textContent||'')),['固定','固定','','近似','']);assert.equal(await card.locator('.alloc-legend').count(),0);assert.equal(await card.locator('.alloc-g-value.is-approx').count(),1);   // 2026-12-17: 外資 without FX → 固定
assert.equal(await card.locator('.alloc-gauge[data-key="position"] b').innerText(),String(Math.round(expected.temps.position.value)));   // 2026-12-11 介面精簡: whole numbers; the source is the hub dot (data-src)
assert.equal(await card.locator('.alloc-gauge[data-key="retail"] b').innerText(),'33');   // 2026-12-11: 散戶 fixed 33; 社交 approximated from 位階
assert.equal(await card.locator('.alloc-gauge[data-key="social"]').getAttribute('data-src'),'approx');assert.equal(await card.locator('.alloc-gauge[data-key="foreign"]').getAttribute('data-src'),'fixed');assert.equal(await card.locator('.alloc-gauge[data-key="social"] .alloc-g-value.is-approx').count(),1);
assert.match(await card.locator('.alloc-gauge[data-key="social"]').getAttribute('aria-label'),/^社交 [\d.]+・近似/);
assert.equal(await card.locator('.alloc-gauge[data-key="social"] b').innerText(),String(Math.round(Math.max(0,Math.min(100,0.751*expected.temps.position.value-0.6)))));
assert.equal(await card.locator('.alloc-gauge[data-key="retail"]').getAttribute('data-src'),'fixed');assert.equal(await card.locator('.alloc-gauge[data-key="retail"].src-fixed').count(),1);
assert.equal(await card.locator('.alloc-gauge[data-key="volume"]').getAttribute('data-src'),'data');
assert.equal(await tile.locator('.ov-date').innerText(),days.at(-1).slice(5).replace('-','/'));
assert.equal(await card.locator('#allocCalib').count(),0,'2026-12-10: calibration left the page');
// 進階：計算資料 (owner only): overrides stay on this device only.
await page.evaluate(()=>{allocHelpOpen=true;allocOpen.data=true;renderMarketPage();});   // 2026-12-11 介面精簡: inside 明細
assert.match(await card.locator('#allocData > summary').innerText(),/^進階：計算資料/);
assert.notEqual(await page.locator('#allocIn_hi').getAttribute('placeholder'),'無資料','hi/lo placeholders come from the data');assert.equal(await page.locator('#allocIn_fx').getAttribute('placeholder'),'無資料');
await page.locator('#allocT_position').fill('47.6');await page.locator('#allocIn_amount').fill('900');
await card.getByRole('button',{name:'套用手動值',exact:true}).click();
assert.equal(await card.locator('.alloc-gauge[data-key="position"] b').innerText(),'48');
assert.equal(await card.locator('.alloc-gauge[data-key="position"]').getAttribute('data-src'),'manual');assert.equal(await card.locator('.alloc-gauge[data-key="position"] .alloc-tag').innerText(),'手動');
const local=await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_alloc_local')));
assert.deepEqual(local.ov[days.at(-1)],{inputs:{amount:9e10},temps:{position:47.6}});
assert.equal(await page.evaluate(()=>JSON.stringify(marketSettings).includes('47.6')),false,'overrides are not synced');
await card.getByRole('button',{name:'清除手動值',exact:true}).click();
assert.equal(await card.locator('.alloc-gauge[data-key="position"]').getAttribute('data-src'),'data');
assert.match(await card.locator('#allocData').innerText(),/位階 K：前一日 K [\d.]+・RSV [\d.]+ → K [\d.]+（最高／最低用盤中價）/);
assert.equal(await page.locator('#allocIn_hi').getAttribute('placeholder'),String(Math.max(...hl.slice(-9).map(r=>r[1]))),'hi = the 9-day intraday high, today\'s live high included');
// No official high／low (a service on older code): the K comes from closes — 備援 tag, a note, and it counts as a fallback.
await page.evaluate(()=>{window._taiex=marketCache.market.taiex;delete marketCache.market.taiex;renderMarketPage();});
assert.equal(await card.locator('.alloc-gauge[data-key="position"]').getAttribute('data-src'),'backup');assert.equal(await card.locator('.alloc-gauge[data-key="position"] .alloc-tag').innerText(),'備援');
assert.match(await card.locator('.temp-notes').innerText(),/位階抓不到加權指數的最高／最低價，改用收盤價算 K/);
assert.equal(await page.evaluate(()=>allocTrust().fallback.includes('position')),true);
// 2026-12-19: the service's own error for that source is shown with the note.
await page.evaluate(()=>{marketCache.market.errors=[{source:'twse',error:'證交所暫時限制或無回應（HTTP 307），暫停 3 小時'}];renderMarketPage();});
assert.match(await card.locator('.temp-notes').innerText(),/改用收盤價算 K[^・]*（市場服務回報：證交所暫時限制或無回應（HTTP 307），暫停 3 小時）/);
await page.evaluate(()=>{marketCache.market.errors=[];renderMarketPage();});
// Pasting the TWSE 指數高低 report brings the K back to data.
const hlPaste=JSON.stringify({stat:'OK',fields:['日期','開盤指數','最高指數','最低指數','收盤指數'],data:hl.map(r=>[`115/${r[0].slice(5,7)}/${r[0].slice(8)}`,String(r[3]),String(r[1]),String(r[2]),String(r[3])])});
await page.locator('#allocPaste').fill(hlPaste);await card.getByRole('button',{name:'讀取',exact:true}).click();
assert.match(await card.locator('.alloc-paste').innerText(),/市場成交資訊 0 天、指數高低 30 天/);
assert.equal(await card.locator('.alloc-gauge[data-key="position"]').getAttribute('data-src'),'data');
await card.getByRole('button',{name:'清除貼上的資料',exact:true}).click();
await page.evaluate(()=>{marketCache.market.taiex=window._taiex;renderMarketPage();});
// 2026-12-15: 散戶 = CNN 恐懼與貪婪. Without the series: fixed 33 and a note pointing to manual input; a manual value replaces it;
// the service series (last US close before the date) is used once it arrives.
assert.match(await card.locator('.temp-notes').innerText(),/散戶抓不到 CNN 恐懼與貪婪指數（要 \d\d\/\d\d 或之前 7 天內的收盤值），暫用固定值 33：[^・]*（網頁直接抓取失敗：無法連線）/);   // 2026-12-20: the page's own CNN fetch is aborted here
assert.match(await card.locator('#allocData').innerText(),/抓不到 CNN 恐懼與貪婪指數：可手動輸入/);
await page.locator('#allocIn_fng').fill('101');await card.getByRole('button',{name:'套用手動值',exact:true}).click();
assert.match(await card.locator('.alloc-message').innerText(),/CNN 恐懼與貪婪指數需為 0–100/);
await page.locator('#allocIn_fng').fill('25.8');await card.getByRole('button',{name:'套用手動值',exact:true}).click();
assert.equal(await card.locator('.alloc-gauge[data-key="retail"] b').innerText(),'26');assert.equal(await card.locator('.alloc-gauge[data-key="retail"]').getAttribute('data-src'),'manual');
assert.equal(await card.locator('.temp-notes').innerText().then(t=>/散戶抓不到/.test(t)),false);
await card.getByRole('button',{name:'清除手動值',exact:true}).click();
await page.evaluate(d=>{marketCache.market.fearGreed=[[d,61.4]];renderMarketPage();},days.at(-2));
assert.equal(await card.locator('.alloc-gauge[data-key="retail"] b').innerText(),'61');assert.equal(await card.locator('.alloc-gauge[data-key="retail"]').getAttribute('data-src'),'data');
assert.match(await card.locator('#allocData').innerText(),new RegExp('恐懼與貪婪取 '+days.at(-2).slice(5).replace('-','/')+' 美股收盤'));
// 2026-12-20: only an earlier US day → 沿用 (prev): grey 沿用 tag, a note with both dates and why.
await page.evaluate(d=>{marketCache.market.fearGreed=[[d,44.2]];renderMarketPage();},days.at(-3));
assert.equal(await card.locator('.alloc-gauge[data-key="retail"]').getAttribute('data-src'),'prev');assert.equal(await card.locator('.alloc-gauge[data-key="retail"] .alloc-tag').innerText(),'沿用');
const md=d=>d.slice(5).replace('-','/');
assert.match(await card.locator('.temp-notes').innerText(),new RegExp(`散戶沒有 ${md(days.at(-2))} 的 CNN 恐懼與貪婪指數收盤值，沿用 ${md(days.at(-3))} 的 44\\.2（網頁直接抓取失敗：無法連線）`));
await page.evaluate(()=>{marketCache.market.fearGreed=[];renderMarketPage();});
// 2026-12-17: 外資 = 37.3 + 14.7 × 匯率 z. Without the central bank series: fixed 38 and a note; manual rate; the service series once it arrives.
assert.match(await card.locator('.temp-notes').innerText(),/外資抓不到央行新臺幣\/美元收盤匯率，暫用固定值 38/);
assert.match(await card.locator('#allocData').innerText(),/抓不到央行新臺幣\/美元銀行間收盤匯率：可手動輸入/);
await page.locator('#allocIn_fx').fill('33.2');await page.locator('#allocIn_fxMean').fill('33');await page.locator('#allocIn_fxSd').fill('0.1');await card.getByRole('button',{name:'套用手動值',exact:true}).click();
assert.equal(await card.locator('.alloc-gauge[data-key="foreign"] b').innerText(),'67');assert.equal(await card.locator('.alloc-gauge[data-key="foreign"]').getAttribute('data-src'),'data');
await card.getByRole('button',{name:'清除手動值',exact:true}).click();
const fxRows=days.map((d,i)=>[d,33+((i*7)%5)*0.01]);
await page.evaluate(r=>{marketCache.market.usdTwd=r;renderMarketPage();},fxRows);
const fxExp=A.compute({fx:fxRows,date:days.at(-1)}).temps.foreign;
assert.equal(await card.locator('.alloc-gauge[data-key="foreign"] b').innerText(),String(Math.round(fxExp.value)));assert.equal(await card.locator('.alloc-gauge[data-key="foreign"]').getAttribute('data-src'),'data');
assert.match(await card.locator('#allocData').innerText(),/匯率 z -?[\d.]+/);
assert.equal(await card.locator('.temp-notes').innerText().then(t=>/外資抓不到/.test(t)),false);
// No rate today → the previous day's z (沿用, a fallback: grey, counted by 可信度).
await page.evaluate(r=>{marketCache.market.usdTwd=r;renderMarketPage();},fxRows.slice(0,-1));
const prevExp=A.compute({fx:fxRows.slice(0,-1),date:days.at(-1)}).temps.foreign;assert.equal(prevExp.source,'prev');
assert.equal(await card.locator('.alloc-gauge[data-key="foreign"]').getAttribute('data-src'),'prev');assert.equal(await card.locator('.alloc-gauge[data-key="foreign"] .alloc-tag').innerText(),'沿用');
assert.equal(await card.locator('.alloc-gauge[data-key="foreign"] b').innerText(),String(Math.round(prevExp.value)));
assert.match(await card.locator('.temp-notes').innerText(),new RegExp('外資今天抓不到新臺幣/美元收盤匯率，沿用 '));
assert.equal(await page.evaluate(()=>allocTrust().fallback.includes('foreign')),true);
await page.evaluate(()=>{marketCache.market.usdTwd=[];renderMarketPage();});
// Pasting two FMTQIK months adds newer days and wins over the service data.
const paste=fmt(2026,'02',[['12','90,000,000,000','1,100.00'],['13','70,000,000,000','900.00']])+'\n'+fmt(2026,'01',[['30','85,000,000,000','1,020.00']]);
await page.locator('#allocPaste').fill(paste);await card.getByRole('button',{name:'讀取',exact:true}).click();
assert.match(await card.locator('.alloc-paste').innerText(),/已貼上 2026-01、2026-02：市場成交資訊 3 天、指數高低 0 天/);
assert.equal(await tile.locator('.ov-date').innerText(),'02/13');
// Picking a date recomputes for that day.
await page.locator('#allocDate').fill(days.at(-1));await page.locator('#allocDate').dispatchEvent('change');
assert.equal(await tile.locator('.ov-date').innerText(),days.at(-1).slice(5).replace('-','/'));
await card.getByRole('button',{name:'清除貼上的資料',exact:true}).click();
await page.locator('#allocDate').fill('');await page.locator('#allocDate').dispatchEvent('change');
// Rebalance (2026-12-11): today's 台股溫度 (no smoothing) in one basis line; the ring shows the holding vs the band; new data defaults to 溫度調節.
const rebal=page.locator('.temp-rebal');
assert.match(await rebal.locator('.rebal-basis').innerText(),new RegExp(`^${Math.round(temp)} (低溫|偏冷|中性|偏熱|過熱)$`));assert.match(await rebal.locator('.rebal-basis').getAttribute('aria-label'),new RegExp(`^台股溫度 ${temp.toFixed(1)}，`));   // 2026-12-11 介面精簡: a chip   // 2026-12-11: range, gap and cap live on the ring
assert.equal(await rebal.locator('.rebal-ring').count(),1);assert.match(await rebal.locator('.rebal-ring').getAttribute('aria-label'),/^目前持股 \d+\.\d%，建議區間 /);
assert.match(await rebal.locator('.rebal-style-line').innerText(),/溫度調節/);assert.equal(await rebal.locator('.rebal-style').count(),0,'2026-12-10 第 2 批: style switch moved out of the card');
const smooth=await page.evaluate(()=>allocSmoothed());assert.equal(smooth.n,1);assert.ok(Math.abs(smooth.value-temp)<1e-9);
assert.deepEqual(await page.evaluate(()=>MarketCore.rebalanceBand(allocSmoothed().value,marketSettings).equity),await page.evaluate(()=>{const t=100-allocSmoothed().value/2;return [Math.round((t-6)*10)/10,Math.round((t+6)*10)/10];}));
await page.evaluate(()=>{rebalOpen.calc=true;renderMarketPage();});assert.match(await rebal.locator('.rebal-calc').innerText(),/目標持股 ＝ 100 − [\d.]+ ÷ 2 ＝ [\d.]+%；建議區間 ＝ [\d.]+ ± 6/);
await page.evaluate(()=>setRebalanceStyle('long'));
assert.equal(await page.evaluate(()=>marketSettings.rebalance.style),'long');
assert.match(await page.locator('.temp-rebal .rebal-calc').innerText(),/級距表/);assert.match(await page.locator('.temp-rebal .rebal-ring-text span').innerText(),/^\d+–\d+$/);   // 2026-12-11 介面精簡
await page.evaluate(()=>setRebalanceStyle('balance'));
// Tolerance stays adjustable; the smoothing setting is gone (2026-12-11).
await page.evaluate(()=>openMarketSettings('marketTempBlock',true));assert.equal(await page.locator('#ts_smooth').count(),0);await page.locator('#ts_tol').fill('2.5');
await page.getByRole('button',{name:'儲存溫度設定',exact:true}).click();
assert.equal(await page.evaluate(()=>marketSettings.rebalance.tolerance),2.5);
await page.evaluate(()=>setTab('market'));assert.match(await page.locator('.temp-rebal .rebal-calc').innerText(),/± 2\.5/);
// Settings: a read-only note about the formula; no parameter inputs (2026-12-10).
await page.evaluate(()=>openMarketSettings('allocBlock'));
const block=page.locator('#allocBlock');assert.equal(await block.count(),1);
assert.match(await block.innerText(),/公式版本 12\/19・回測 8 筆，換算持股平均差 0\.6、最大 1\.3 個百分點（樣本內/   /* 2026-12-19 measured back-test */);assert.equal(await block.locator('input').count(),0);
// Saved params and log from older versions stay in the data, validate, sync, and are not used.
await page.evaluate(()=>{const a=JSON.parse(JSON.stringify(marketSettings));a.alloc={version:1,params:{...AllocCore.defaultParams(),retail:99},log:[AllocCore.makeRecord({at:'2026-02-11T14:00',app:{retail:1,foreign:2,position:3,social:4,volume:5,holding:90},result:allocResult()})]};marketSettings=a;save();});
await page.reload();await page.evaluate(()=>setTab('market'));await page.waitForTimeout(200);
assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolioDemo_v3')).market.alloc.log.length),1);
assert.equal(await page.evaluate(()=>portfolioPayload().market.alloc.log.length),1);
assert.equal(await page.locator('#allocCard .alloc-gauge[data-key="retail"] b').innerText(),'33','saved params are ignored; the formula in the code wins (2026-12-11: 散戶 33)');
assert.equal(await page.evaluate(()=>{try{PortfolioCore.validate({...portfolioPayload(),market:{...marketSettings,alloc:{version:1,params:{kdDays:0},log:[]}}});return 'accepted';}catch(e){return 'rejected';}}),'rejected');
// 390 layout.
await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{setTab('market');allocHelpOpen=true;allocOpen.data=true;renderMarketPage();});await page.waitForTimeout(150);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow at 390');
fs.mkdirSync(path.join(root,'work'),{recursive:true});await page.locator('#allocCard').screenshot({path:path.join(root,'work','alloc-390.png')});
// Read-only (guest) devices see the card without 計算資料 or the settings note.
await page.evaluate(()=>{marketConnection={url:'https://script.google.com/macros/s/TEST/exec',token:'a'.repeat(64),role:'guest'};setTab('market');});
assert.equal(await page.locator('#allocCard').count(),1);assert.equal(await page.locator('.market-heat-card').count(),0);assert.equal(await page.locator('#allocData').count(),0);
await page.evaluate(()=>{focusSetting('marketPanel');renderMarketSettings();});assert.equal(await page.locator('#allocBlock').count(),0,'2026-12-10 第 3 批: read-only devices do not see the model note');
assert.deepEqual(errors,[]);console.log('PASS: alloc card, overrides, paste, formula note, rebalance basis, backup, family, 390 layout');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
