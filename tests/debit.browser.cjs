// 2026-12-17：扣款帳戶。同代碼的現金帳戶以部位 id 辨識；操作紀錄的主紀錄與排程扣款互相標示；刪除主紀錄會退回扣款。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const fixture={live:[{_id:'a',code:'VOO',name:'VOO',cls:'美股',shares:1,price:500,fx:32,avg:500,prin:16000},{_id:'c1',code:'TWD',name:'國泰',cls:'現金',shares:50000,price:1,fx:1,avg:1,prin:50000},{_id:'c2',code:'TWD',name:'凱基',cls:'現金',shares:30000,price:1,fx:1,avg:1,prin:30000},{_id:'l',code:'LOAN',name:'信貸',cls:'貸款',shares:-100000,price:1,fx:1,avg:1,prin:-100000}],
 archives:{},dca:[{code:'VOO',amt:16000,day:1,auto:false,start:'2026-12',fee:0,applied:[]}],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const context=await browser.newContext({viewport:{width:1100,height:900}});await context.route('https://**/*',r=>r.abort());
 await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_guide',JSON.stringify({enabled:false,tourDone:true}));localStorage.setItem('portfolio_auto_snapshot','off');}},fixture);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);await page.waitForTimeout(600);
 const cash=id=>page.evaluate(id=>data.find(r=>r._id===id).shares,id);
 // DCA: pick 凱基 although both accounts are coded TWD.
 await page.evaluate(()=>openDCAEdit(0));await page.locator('#d_auto').check();await page.locator('#d_start').fill('2026-12');await page.locator('#d_from').selectOption({label:'凱基（TWD）'});await page.evaluate(()=>planDialogSave());
 assert.equal(await page.evaluate(()=>dca[0].fromId),'c2');assert.equal(await cash('c2'),14000);assert.equal(await cash('c1'),50000);
 await page.evaluate(()=>openDCAEdit(0));assert.equal(await page.locator('#d_from option:checked').innerText(),'凱基（TWD）');await page.evaluate(()=>closePlanDialog());
 // Loan repayment from 凱基.
 await page.evaluate(()=>openPlanDialog('loan'));await page.locator('#recAmount').fill('5000');await page.locator('#recDay').fill('1');await page.locator('#recStart').fill('2026-12');await page.locator('#recFrom').selectOption({label:'凱基（TWD）'});await page.evaluate(()=>planDialogSave());
 assert.equal(await cash('c2'),9000);assert.equal(await cash('l'),-95000);
 // Records: the main entries say where the money came from; debits say what they belong to — also under 交易.
 await page.evaluate(()=>setTab('records'));let list=await page.locator('#auditList').innerText();
 assert.match(list,/從 凱基（TWD） 扣款 16,000 · 餘額 30,000 → 14,000/);assert.match(list,/從 凱基（TWD） 扣款 5,000 · 餘額 14,000 → 9,000/);assert.match(list,/對應：VOO 加碼/);assert.match(list,/對應：貸款自動還本 · 信貸/);
 await page.evaluate(()=>setAuditKind('trade'));assert.match(await page.locator('#auditList').innerText(),/從 凱基（TWD） 扣款 16,000/);await page.evaluate(()=>setAuditKind('all'));
 // Deleting the DCA record refunds the debit and the debit is marked 已退回.
 await page.evaluate(()=>deleteAuditEntry(audit.findIndex(a=>a.scheduleType==='dca')));
 assert.equal(await cash('c2'),25000);list=await page.locator('#auditList').innerText();assert.match(list,/退回扣款/);assert.match(list,/已退回/);
 assert.deepEqual(errors,[]);await context.close();
 console.log('PASS: debit account by id, linked cash lines in records, refund on delete');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
