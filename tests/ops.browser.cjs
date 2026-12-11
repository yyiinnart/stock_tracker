// 第 5 批（2026-12-11）高效與操作：持倉頁一句持股建議、市場分頁小圓點、分批進度、不動區、每月自動快照。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const M=require('../market-core.js');
const days=[];for(let d=new Date(Date.UTC(2026,0,1));days.length<30;d=new Date(+d+864e5))if(d.getUTCDay()%6)days.push(d.toISOString().slice(0,10));
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],market:{volume:days.map((d,i)=>[d,8e10+((i*13)%7)*1e9]),foreignNet:[],foreignFutOI:[],margin:[]},
 history:{IDXT:{source:'yahoo',rows:days.map((d,i)=>[d,1000+((i*37)%50),0])},VIXT:{source:'yahoo',rows:days.map((d,i)=>[d,15+i*0.2,0])}}};
const FLAT=[{max:40,equity:[85,95],mode:'normal'},{max:70,equity:[85,95],mode:'normal'},{max:100,equity:[85,95],mode:'normal'}];
const now=new Date(),ym=String(now.getFullYear()).slice(2)+String(now.getMonth()+1).padStart(2,'0');
const lastMonth=(()=>{const d=new Date(now.getFullYear(),now.getMonth()-1,15);return String(d.getFullYear()).slice(2)+String(d.getMonth()+1).padStart(2,'0')+'15';})();
function fixture({style='balance',stock=100000,cash=900000,archives={},ready=true}={}){
 const s=M.defaults();s.indexCode='IDXT';s.us.vixCode='VIXT';s.rebalance.cashFloor=50000;s.rebalance.style=style;if(ready)s.rebalance.setupAt='2026-01-01';else s.rebalance.cashFloor=0;s.temperature.steps=FLAT;
 return {live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1,price:stock,fx:1,avg:stock,prin:stock},{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:cash,fx:1}],market:s,archives,dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
}
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const open=async(fx,{viewport={width:1280,height:900},prefs={}}={})=>{
  const context=await browser.newContext({viewport});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(([seed,c,p])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:1,analy:1,market:1,records:1,plans:1,settings:1}}));for(const [k,v] of Object.entries(p))localStorage.setItem(k,v);}},[fx,cache,prefs]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(url);
  return {context,page,errors,line:page.locator('#holdAdvice'),card:page.locator('.market-rebal-card'),dot:page.locator('.app-nav button[data-page=market]')};
 };
 const off={portfolio_auto_snapshot:'off'};
 // 1. 持倉頁一句結論 → 查看 opens the card; 溫度調節 with a big gap suggests 3 buys; each recorded buy moves the progress.
 {const {context,page,errors,line,card}=await open(fixture(),{prefs:off});
  await line.waitFor();
  // 2026-12-11 方案 B: the line sits at the bottom of the KPI card; the dot is green (add).
  assert.match(await line.innerText(),/持股建議\s*可加碼約 [\d.]+ 萬\s*· 建議分 3 次、每次約 [\d.]+ 萬・依 \d\d\/\d\d 收盤\s*查看 ›/);
  assert.equal(await line.evaluate(e=>e.parentElement.id),'kpis');assert.equal(await line.evaluate(e=>e.classList.contains('is-add')),true);
  // renderKPI rebuilds the card; the line comes back, and the net-worth figures have no decimals.
  await page.evaluate(()=>renderKPI());assert.equal(await line.isVisible(),true);
  assert.doesNotMatch(await page.locator('#kpis').innerText(),/\d\.\d{3,}/);
  await line.getByRole('button',{name:'查看'}).click();
  assert.equal(await page.evaluate(()=>tab),'market');await card.waitFor();
  assert.match(await card.locator('.rebal-sub').innerText(),/^加碼後約 \d+%，建議分 3 次、每次約 [\d.]+ 萬/);   // 2026-12-11 介面精簡: shorter headline, whole percent
  const plan=await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_add_batches')));
  assert.equal(plan.st,'balance');assert.equal(plan.n,3);assert.ok(plan.total>0);
  // Record one buy (through the real trade dialog's core), then the card and the holdings line show 1／3.
  await page.evaluate(()=>{const r=data.find(x=>x.code==='AAA'),before=clone(r),buy=Math.round(JSON.parse(localStorage.getItem('portfolio_add_batches')).total/3);
   r.price=before.price+buy;r.prin=before.prin+buy;data.find(x=>x.code==='CASH').price-=buy;
   audit.push({id:'t1',createdAt:new Date(Date.now()+1000).toISOString(),at:'',label:'加碼',changes:[{id:'a',index:0,before,after:clone(r)}],input:{kind:'trade',direction:'buy',shares:1,price:buy,fee:0,fx:1,total:buy}});
   save();renderMarketPage();});
  assert.match(await card.locator('.rebal-sub').innerText(),/^已完成第 1／3 批，下一批約 [\d.]+ 萬/);
  await page.evaluate(()=>setTab('hold'));assert.match(await line.innerText(),/已完成第 1／3 批/);
  // A schedule (auto) entry does not count as a batch.
  await page.evaluate(()=>{audit.push({...clone(audit.at(-1)),id:'t2',auto:true,createdAt:new Date(Date.now()+2000).toISOString()});renderTable();});
  assert.match(await line.innerText(),/已完成第 1／3 批/);
  // Switching style clears the plan.
  await page.evaluate(()=>{marketSettings.rebalance.style='long';save();renderTable();});
  assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_add_batches')),null);
  assert.doesNotMatch(await line.innerText(),/批/);
  assert.deepEqual(errors,[]);await context.close();}
 // 2. 不動區: 長期投入 0.5 point below the band → 差距很小，不用動 (card and holdings line).
 {const {context,page,errors,line,card}=await open(fixture({style:'long',stock:845000,cash:155000}),{prefs:off});
  await line.waitFor();assert.match(await line.innerText(),/不用動/);assert.equal(await line.evaluate(e=>e.classList.contains('is-hold')),true);
  await page.evaluate(()=>setTab('market'));
  assert.match(await card.locator('.rebal-head').innerText(),/^不用動\s*差 [\d.,]+ (萬|千|元)・不到總資產 1%/);   // 2026-12-11 介面精簡
  assert.equal(await card.locator('.rebal-head .tip-btn[data-tip=noMove]').count(),1);
  assert.deepEqual(errors,[]);await context.close();}
 // 3. Market-tab dot: first sight records the suggestion; a change since then shows a dot until the card is seen.
 {const {context,page,errors,line,dot}=await open(fixture({style:'long'}),{prefs:off});
  await line.waitFor();
  assert.equal(await dot.evaluate(b=>b.classList.contains('has-dot')),false,'nothing seen yet → no dot');
  const seen=await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolio_advice_seen')));assert.equal(seen.st,'long');
  await page.evaluate(s=>{localStorage.setItem('portfolio_advice_seen',JSON.stringify({...s,lo:s.lo-5,hi:s.hi-5}));renderTable();},seen);
  assert.equal(await dot.evaluate(b=>b.classList.contains('has-dot')),true);assert.equal(await dot.getAttribute('aria-label'),'市場（持股建議有變）');
  await page.evaluate(()=>setTab('market'));
  assert.equal(await dot.evaluate(b=>b.classList.contains('has-dot')),false,'seeing the card clears it');
  assert.deepEqual(await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('portfolio_advice_seen'));return [s.lo,s.hi];}),[seen.lo,seen.hi]);
  // The 標的 view does not count as seeing the card.
  await page.evaluate(s=>{localStorage.setItem('portfolio_advice_seen',JSON.stringify({...s,act:'hold'}));setMarketView('items');setTab('hold');},seen);
  assert.equal(await dot.evaluate(b=>b.classList.contains('has-dot')),true);
  await page.evaluate(()=>setTab('market'));assert.equal(await dot.evaluate(b=>b.classList.contains('has-dot')),true);
  assert.deepEqual(errors,[]);await context.close();}
 // 4. No line before the 3-step setup (the start list covers it), and none in a past snapshot view.
 {const {context,page,errors,line}=await open(fixture({ready:false,archives:{[lastMonth]:[]}}),{prefs:off});
  await page.waitForTimeout(300);assert.equal(await line.count()&&await line.isVisible(),false);
  assert.deepEqual(errors,[]);await context.close();}
 {const {context,page,errors,line}=await open(fixture({archives:{[lastMonth]:[{code:'AAA',name:'測試股票',cls:'台股',shares:1,price:90000,fx:1}]}}),{prefs:off});
  await line.waitFor();await page.evaluate(k=>switchView(k),lastMonth);assert.equal(await line.isVisible(),false,'a past snapshot has no suggestion line');
  await page.evaluate(()=>switchView('live'));await line.waitFor();
  assert.deepEqual(errors,[]);await context.close();}
 // 5. 每月自動快照: last month only → this month's snapshot after the page settles, with undo; the switch is in 快照管理.
 {const {context,page,errors}=await open(fixture({archives:{[lastMonth]:[{code:'AAA',name:'測試股票',cls:'台股',shares:1,price:90000,fx:1}]}}));
  await page.waitForFunction(()=>Object.keys(archives).some(k=>k.startsWith(todayLabel().slice(0,4))),null,{timeout:9000});
  const keys=await page.evaluate(()=>Object.keys(archives).sort());assert.equal(keys.length,2);assert.ok(keys[1].startsWith(ym));
  assert.match(await page.locator('#toast_msg').innerText(),/已自動存本月快照（.+），可在比較分析使用/);
  await page.waitForFunction(()=>Object.keys(JSON.parse(localStorage.getItem('portfolioDemo_v3')).archives||{}).length===2,null,{timeout:3000});   // saved
  await page.locator('#toast_undo').click();assert.equal(await page.evaluate(()=>Object.keys(archives).length),1);
  // Once this month has a snapshot (any), returning to the page does not add another.
  await page.evaluate(()=>{archives[todayLabel()]=clone(data);autoMonthlySnapshot();});assert.equal(await page.evaluate(()=>Object.keys(archives).length),2);
  await page.evaluate(()=>{setTab('analy');openSnap();});assert.equal(await page.locator('#snap_auto').isChecked(),true);
  await page.locator('#snap_auto').uncheck();assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_auto_snapshot')),'off');
  await page.evaluate(()=>{closeSnap();delete archives[todayLabel()];});assert.equal(await page.evaluate(()=>autoMonthlySnapshot()),false,'turned off');
  assert.deepEqual(errors,[]);await context.close();}
 // 6. The demo never snapshots or writes the seen/plan keys; phone layout fits.
 {const context=await browser.newContext({viewport:{width:390,height:844}});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(()=>localStorage.setItem('portfolio_guide',JSON.stringify({enabled:true,tourDone:true,tips:{hold:1,analy:1,market:1,records:1,plans:1,settings:1}})));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(url);await page.evaluate(()=>startDemo());
  const mine=()=>page.evaluate(()=>Object.keys(archives).filter(k=>k.startsWith(todayLabel().slice(0,4))).length),before=await mine();
  await page.evaluate(()=>autoMonthlySnapshot());await page.waitForTimeout(4600);
  assert.equal(await page.evaluate(()=>[localStorage.getItem('portfolio_advice_seen'),localStorage.getItem('portfolio_add_batches')].every(v=>v==null)),true);
  assert.equal(await mine(),before,'no auto snapshot in the demo');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);await context.close();}
 // 7. Phone: the holdings line wraps without overflow.
 {const {context,page,errors,line}=await open(fixture(),{viewport:{width:390,height:844},prefs:off});
  await line.waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await page.screenshot({path:path.join(root,'work','ops-390.png')});
  assert.deepEqual(errors,[]);await context.close();}
 console.log('ops browser checks passed');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
