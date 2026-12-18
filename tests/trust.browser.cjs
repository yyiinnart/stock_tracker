// 第 4 批（2026-12-10）：持股建議卡的可信度：資料狀態、穩定度、跟上次比、怎麼算、建議歷史；版面整理後放在標題徽章、註記行、提醒框與細節分頁。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const days=[];for(let d=new Date(Date.UTC(2026,0,1));days.length<30;d=new Date(+d+864e5))if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:days.map((d,i)=>[d,8e10+((i*13)%7)*1e9]),foreignNet:[],foreignFutOI:[],margin:[],
  taiex:days.map((d,i)=>[d,1006+((i*37)%50),995+((i*37)%50),1000+((i*37)%50)])},   // 2026-12-19: index high／low for 位階 (KD), so it is not a fallback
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

 // 1. 長期投入 (2026-12-11 layout): badge (可信度・穩定), ring, today's entry written to the device log, 最近變化 and 怎麼算出來的.
 {const {context,page,errors,card}=await open(fixture({steps:[{max:30,equity:[90,100],mode:'normal'},{max:70,equity:[85,95],mode:'normal'},{max:100,equity:[80,90],mode:'normal'}]}));
  const badge=await card.locator('.rebal-badge').innerText();
  assert.equal(badge,'低','old fixture data → 低');assert.equal(await card.locator('.rebal-badge [data-tip=trust]').getAttribute('aria-label'),'可信度 低');   // 2026-12-11 介面精簡: signal bars＋高／中／低
  // The stability text is in 明細 (and in the wave chip's bubble, which only shows when the suggestion may change); never in the alert box.
  const near1=await card.locator('.rebal-near').textContent();assert.match(near1,/(接近分段邊界|才會換區間).*估計誤差 ±2/);
  assert.equal(await card.locator('.rebal-badge [data-tip=stability]').count(),/^接近分段邊界/.test(near1)?1:0);
  if(/^接近分段邊界/.test(near1))assert.equal(await card.locator('.rebal-badge [data-tip=stability]').getAttribute('data-tip-extra'),near1);
  assert.equal(await card.locator('.rebal-alerts .rebal-stable').count(),0);
  assert.match(await card.locator('.rebal-ring').getAttribute('aria-label'),/^目前持股 70\.0%，建議區間 \d+–\d+%/);
  assert.equal(await card.locator('.rebal-ring line.is-on').count(),70);
  const log=await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_advice_log')));
  assert.equal(log.length,1);assert.equal(log[0].d,await page.evaluate(()=>localISODate()));assert.deepEqual([log[0].lo,log[0].hi].every(Number.isFinite),true);
  assert.equal(await card.locator('.rebal-diff').textContent(),'明天起會和前一天比較');
  assert.equal(await card.locator('.rebal-change').count(),0,'nothing changed yet');
  // An earlier entry → 最近變化 text in 明細, and a band change is a short chip on the 明細 row (2026-12-11 介面精簡; was the alert box).
  await page.evaluate(()=>{const l=JSON.parse(localStorage.getItem('portfolio_advice_log'));const t=l[0];
   localStorage.setItem('portfolio_advice_log',JSON.stringify([{...t,d:'2020-01-01',t:t.t+3,cur:t.cur+1,lo:t.lo-5,hi:t.hi-5,amt:t.amt==null?null:t.amt-5000},t]));renderMarketPage();});
  assert.match(await card.locator('.rebal-diff').textContent(),/^較 01\/01：溫度 −3\.0、區間 \d+–\d+% → \d+–\d+%/);
  assert.match(await card.locator('.rebal-foot .rebal-change').innerText(),/^01\/01 區間 \d+–\d+ → \d+–\d+$/);assert.equal(await card.locator('.rebal-alerts .rebal-change').count(),0);
  await card.locator('.rebal-calc > summary').click();
  assert.equal(await card.locator('.advice-chart svg polyline').count(),1);assert.match(await card.locator('.advice-chart figcaption').innerText(),/最近 2 天/);
  const calc=await card.locator('.rebal-calc').innerText();
  assert.match(calc,/台股溫度 ＝ 五項平均：（[\d. ＋]+）÷ 5 ＝ \d+\.\d/);assert.match(calc,/級距表：溫度落在「.+」那段 → 建議區間/);
  assert.match(calc,/目前持股比例 ＝ 股票市值 700,000 TWD ÷（股票市值 ＋ 要投資的現金 300,000 TWD）＝ 70\.0%/);
  // 2026-12-17: only fallbacks count (no CNN series → 散戶 33, no FX series → 外資 38); 社交 近似 is not a fallback
  assert.match(await card.locator('.rebal-calc-trust').innerText(),/5 項中 2 項抓不到資料、用備援值（散戶、外資）・公式回測 4 筆，平均差 1\.0 個百分點（樣本內）・可信度 低/);
  // One temperature on the page: the basis line, the market tile and the calc agree.
  const t=await page.locator('.ov-tile.ov-main[data-tile=alloc] .ov-val b').innerText(),exact=calc.match(/÷ 5 ＝ (\d+\.\d)/)[1];   // 2026-12-11 介面精簡: whole numbers on the cards
  assert.equal(String(Math.round(+exact)),t);assert.match(await card.locator('.rebal-basis').innerText(),new RegExp(`^${t} `));assert.match(await card.locator('.rebal-basis').getAttribute('aria-label'),new RegExp(`^台股溫度 ${exact.replace('.','\\.')}，`));
  // 2026-12-11: the safety-cash cap is a quiet note in the basis line; the alert box only says it when it cuts today's amount.
  await page.evaluate(()=>{const n=JSON.parse(JSON.stringify(marketSettings));n.rebalance.cashFloor=250000;marketSettings=n;renderMarketPage();});
  await page.evaluate(()=>{rebalOpen.calc=true;renderMarketPage();});assert.match(await card.locator('.rebal-calc').innerText(),/保留安全金 250,000 TWD 後，持股最多約 75%/);assert.doesNotMatch(await card.locator('.rebal-basis').innerText(),/安全金/);
  assert.doesNotMatch(await card.locator('.rebal-alerts').innerText(),/持股最多/);
  assert.equal(await card.locator('.rebal-ring line.is-cap').count(),1);
  // The demo never touches the device log.
  await page.evaluate(()=>{localStorage.removeItem('portfolio_advice_log');globalThis.demoMode=true;renderMarketPage();});
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_advice_log')),null);
  await page.evaluate(()=>{globalThis.demoMode=false;});
  assert.deepEqual(errors,[]);await context.close();}
 // 2. 溫度調節: the error range (2026-12-11: ±2 from the back-test's 1.0; was ±4 from 1.8) either keeps the action or goes to the alert box.
 {const {context,page,errors,card}=await open(fixture({style:'balance',stock:500000,cash:500000}));
  assert.equal(await card.locator('.rebal-badge [data-tip=trust]').getAttribute('aria-label'),'可信度 低');   // 2026-12-11 介面精簡
  assert.match(await card.locator('.rebal-near').textContent(),/^考慮估計誤差 ±2，/);assert.equal(await card.locator('.rebal-stable').count(),0);
  // 溫度調節: a band that moves with the temperature is not an alert; a style switch is not compared.
  await page.evaluate(()=>{const l=JSON.parse(localStorage.getItem('portfolio_advice_log'));const t=l.at(-1);
   localStorage.setItem('portfolio_advice_log',JSON.stringify([{...t,d:'2020-01-01',lo:t.lo-3,hi:t.hi-3},t]));renderMarketPage();});
  assert.equal(await card.locator('.rebal-change').count(),0);assert.match(await card.locator('.rebal-diff').textContent(),/^較 01\/01：.*區間/);
  await page.evaluate(()=>{const l=JSON.parse(localStorage.getItem('portfolio_advice_log'));const t=l.at(-1);
   localStorage.setItem('portfolio_advice_log',JSON.stringify([{...t,d:'2020-01-01',st:'long',lo:85,hi:95,act:'add'},t]));renderMarketPage();});
  assert.equal(await card.locator('.rebal-change').count(),0);assert.match(await card.locator('.rebal-diff').textContent(),/改了風格（長期投入 → 溫度調節），不比較/);
  assert.deepEqual(errors,[]);await context.close();}
 // 3. Read-only devices: simplified trust details.
 {const {context,page,errors,card}=await open(fixture());
  await page.evaluate(()=>{marketConnection={url:'https://script.google.com/macros/s/TEST/exec',token:'a'.repeat(64),role:'guest'};rebalOpen.calc=true;renderMarketPage();});
  assert.equal(await card.locator('.rebal-badge [data-tip=trust]').getAttribute('aria-label'),'可信度 低');
  assert.match(await card.locator('.rebal-calc-trust').innerText(),/^資料 \d\d\/\d\d 收盤（\d+ 天前）・可信度 低/);
  assert.doesNotMatch(await card.innerText(),/固定值|回測/);
  assert.deepEqual(errors,[]);await context.close();}
 console.log('trust browser checks passed');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
