// 家人使用走查（2026-12-03）：新增部位表單（現金／貸款只填餘額、平均成本與本金互推、匯率）、視窗開著時隱藏提示、匯入錯誤訊息、資產分析提醒句。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const seen={enabled:true,tourDone:true,tips:{hold:true,analy:true,market:true,records:true,plans:true,settings:true}};
const withData={live:[{_id:'a',code:'AAA',name:'測試股',cls:'台股',shares:100,price:10,fx:1,avg:9,prin:900}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 // 1. Empty device: the add form.
 {const context=await browser.newContext({viewport:{width:390,height:844}});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(g=>localStorage.setItem('portfolio_guide',JSON.stringify(g)),seen);
  const page=await context.newPage(),errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});await page.goto(url);
  const row=code=>page.evaluate(c=>data.find(r=>r.code===c)||null,code);
  const add=async fill=>{await page.evaluate(()=>openAdd());await fill();await page.locator('#saveBtn').click();await page.waitForTimeout(150);};
  await page.evaluate(()=>openAdd());
  assert.deepEqual(await page.evaluate(()=>[f_shares.value,f_price.value,f_avg.value,f_prin.value]),['','','',''],'new form starts blank, not 0');
  assert.equal(await page.locator('#f_balance').isVisible(),false);
  await page.evaluate(()=>closeModal());
  // Average cost only → principal filled in; blank price starts at the average cost.
  await add(async()=>{await page.fill('#f_code','AAA');await page.fill('#f_name','a');await page.fill('#f_shares','100');await page.fill('#f_avg','40');});
  let r=await row('AAA');assert.equal(r.prin,4000);assert.equal(r.avg,40);assert.equal(r.price,40);
  // Principal only (in USD) → average cost filled in; switching to 美股 clears the FX of 1.
  await add(async()=>{await page.fill('#f_code','USX');await page.selectOption('#f_cls','美股');assert.equal(await page.inputValue('#f_fx'),'');await page.fill('#f_name','u');await page.fill('#f_shares','10');await page.fill('#f_fx','32');await page.fill('#f_prin','1000');await page.selectOption('#f_prinCur','USD');await page.fill('#f_price','120');});
  r=await row('USX');assert.equal(r.prin,32000);assert.equal(r.avg,100);assert.equal(r.price,120);
  // Neither → asked, nothing saved, the form stays open.
  await add(async()=>{await page.fill('#f_code','BBB');await page.fill('#f_name','b');await page.fill('#f_shares','10');});
  assert.match(dialogs.at(-1),/平均成本.*總投入本金/);assert.equal(await row('BBB'),null);assert.equal(await page.evaluate(()=>document.getElementById('ov').classList.contains('show')),true);
  await page.evaluate(()=>closeModal());
  // Missing FX names the field.
  await add(async()=>{await page.fill('#f_code','USY');await page.selectOption('#f_cls','美股');await page.fill('#f_name','y');await page.fill('#f_shares','1');await page.fill('#f_avg','5');});
  assert.match(dialogs.at(-1),/請在「匯率/);await page.evaluate(()=>closeModal());
  // Cash and loan: one balance field; a loan is typed as a positive number and stored negative.
  await add(async()=>{await page.fill('#f_code','CASH');await page.selectOption('#f_cls','現金');assert.equal(await page.locator('#f_shares').isVisible(),false);await page.fill('#f_name','活存');await page.fill('#f_balance','200000');});
  r=await row('CASH');assert.deepEqual([r.shares,r.price,r.fx,r.prin],[200000,1,1,200000]);
  await add(async()=>{await page.fill('#f_code','LOANX');await page.selectOption('#f_cls','貸款');assert.match(await page.locator('#balanceLabel').innerText(),/填正數/);await page.fill('#f_name','貸款');await page.fill('#f_balance','50000');});
  r=await row('LOANX');assert.deepEqual([r.shares,r.prin],[-50000,-50000]);
  assert.equal(await page.evaluate(()=>totals(data).total),4000+38400+200000-50000,'a loan lowers net worth');
  // Direct edit of the loan shows the positive balance.
  await page.evaluate(()=>{openEdit(data.findIndex(r=>r.code==='LOANX'));setMode('edit');});assert.equal(await page.inputValue('#f_balance'),'50000');
  await page.fill('#f_balance','40000');await page.locator('#saveBtn').click();await page.waitForTimeout(150);assert.equal((await row('LOANX')).shares,-40000);
  // The undo toast never covers an open dialog's buttons.
  await page.evaluate(()=>openTrade(data.findIndex(r=>r.code==='AAA'),'buy'));await page.fill('#a_shares','1');await page.locator('#saveBtn').click();
  await page.waitForTimeout(400);assert.equal(await page.locator('#toast').isVisible(),true);
  await page.evaluate(()=>openAdd());assert.equal(await page.locator('#toast').isVisible(),false,'toast hidden while the form is open');
  await page.evaluate(()=>closeModal());await page.waitForTimeout(400);assert.equal(await page.locator('#toast').isVisible(),true,'and back afterwards');
  // Settings categories all visible on a phone (no sideways scrolling).
  await page.evaluate(()=>setTab('settings'));
  const tabs=await page.locator('.settings-tab').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return r.right<=innerWidth&&r.left>=0;}));assert.ok(tabs.every(Boolean),'every settings tab on screen');
  // Importing a file that is not a backup explains itself.
  await page.evaluate(()=>showSettingsPanel('backupPanel'));
  const bad=path.join(os.tmpdir(),'st-not-backup.json');fs.writeFileSync(bad,'{"hello":1}');
  await page.locator('input[type=file][accept*="json"], input[type=file]').first().setInputFiles(bad);
  await page.getByText('這不是 StockTracker 的備份檔',{exact:false}).waitFor();
  // A new device has no built-in analysis reminder: only the small add button.
  assert.deepEqual(await page.evaluate(()=>{const b=document.getElementById('analysisNote');return [b.hidden,b.classList.contains('is-empty'),document.getElementById('analysisNoteText').textContent,b.querySelector('button').textContent];}),[false,true,'','＋ 加上提醒']);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);await context.close();}
 // 2. Device that already had data: no built-in sentence (2026-12-08); it can add, keep and clear its own reminder.
 {const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
  await context.addInitScript(([s,g])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(s));localStorage.setItem('portfolio_guide',JSON.stringify(g));}},[withData,seen]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));let answer='測試提醒';page.on('dialog',d=>d.accept(d.type()==='prompt'?answer:undefined));await page.goto(url);
  await page.evaluate(()=>setTab('analy'));await page.getByRole('button',{name:'資產分析'}).click();
  assert.equal(await page.locator('#analysisNoteText').innerText(),'','no built-in reminder');
  await page.locator('#analysisNote').getByRole('button',{name:'＋ 加上提醒'}).click();
  assert.equal(await page.locator('#analysisNoteText').innerText(),'測試提醒');
  await page.reload();await page.evaluate(()=>setTab('analy'));assert.equal(await page.evaluate(()=>document.getElementById('analysisNoteText').textContent),'測試提醒','kept on this device');
  answer='';await page.evaluate(()=>editAnalysisNote());
  assert.equal(await page.evaluate(()=>document.getElementById('analysisNote').classList.contains('is-empty')),true,'cleared reminder leaves only the add button');
  assert.deepEqual(errors,[]);await context.close();}
 console.log('position form browser checks passed');
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.close();}})();
