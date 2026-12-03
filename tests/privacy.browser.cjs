// Presentation mode: amounts, share counts and average costs are masked on every page; prices and percentages stay.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const fixture={live:[
 {_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1357,price:87.65,fx:1,avg:59.86,prin:81234,note:''},
 {_id:'u',code:'USX',name:'美元測試',cls:'美股',shares:23,price:41.5,fx:32,avg:30.25,prin:22264},
 {_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:456789,fx:1},
 {_id:'l',code:'LOANX',name:'測試貸款',cls:'貸款',shares:-321987,price:1,fx:1}],
 archives:{},dca:[{code:'AAA',amt:7531,day:6,auto:true}],cal:[],yield:[],recurring:[],notes:'',audit:[]};
// Strings that must never be visible while masked (values and derived totals use thousands separators).
const secrets=['1,400','85,000','457,900','1,357','81,234','456,789','321,987','118,941','59.86','30.25','7,531','22,264'];
const day=i=>new Date(Date.UTC(2026,0,1)+i*864e5).toISOString().slice(0,10);
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
const cache={api:1,updatedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),errors:[],history:{AAA:{source:'yahoo',rows:Array.from({length:260},(_,i)=>[day(i),80+i*0.03,1])}},market:{volume:[],foreignNet:[],foreignFutOI:[],margin:[]}};
await context.addInitScript(([seed,c])=>{if(!localStorage.getItem('portfolioDemo_v3')){localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_market_cache',JSON.stringify(c));localStorage.setItem('portfolio_market_connection',JSON.stringify({url:'https://script.google.com/macros/s/T/exec',token:'c'.repeat(64)}));}},[fixture,cache]);
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
const pages=['hold','analy','market','records','plans','settings'];
const visible=async()=>page.evaluate(()=>{document.querySelectorAll('details').forEach(d=>d.open=true);return document.body.innerText;});
// Baseline: real numbers are visible, including an edit record on the records page.
await page.evaluate(()=>recordAction(()=>{data[0].shares=1400;data[0].prin=85000;data[2].price=457900;},'編輯部位'));
await page.evaluate(()=>setTab('records'));await page.waitForTimeout(200);assert.match(await visible(),/85,000|1,400|457,900/);
await page.evaluate(()=>setTab('hold'));assert.match(await visible(),/1,400/);
await page.locator('#privacyBtn').click();assert.equal(await page.locator('#privacyBtn').getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>localStorage.getItem('portfolio_privacy_mask')),'1');
for(const p of pages){
 await page.evaluate(t=>setTab(t),p);await page.waitForTimeout(250);
 if(p==='settings')for(const id of ['cloudPanel','quotePanel','marketPanel','backupPanel','updatePanel']){await page.evaluate(i=>showSettingsPanel(i),id);const t=await visible();for(const s of secrets)assert.equal(t.includes(s),false,`${p}/${id} shows ${s}`);}
 const t=await visible();for(const s of secrets)assert.equal(t.includes(s),false,`${p} shows ${s}`);
}
await page.evaluate(()=>setTab('hold'));const hold=await visible();assert.match(hold,/＊＊＊＊/);assert.match(hold,/87\.65/,'market price stays visible');assert.match(hold,/%/,'percentages stay visible');
// Position detail (view only) stays available and masked.
await page.evaluate(()=>showPosition(0));const det=await page.locator('body').innerText();for(const x of secrets)assert.equal(det.includes(x),false,'detail shows '+x);await page.keyboard.press('Escape');
// Editing and exporting are blocked while masked.
await page.evaluate(()=>setTab('hold'));await page.evaluate(()=>openEdit(0));assert.equal(await page.locator('.ov.show').count(),0);
let downloaded=false;page.on('download',()=>{downloaded=true;});await page.evaluate(()=>exportJSON());await page.waitForTimeout(300);assert.equal(downloaded,false);
assert.match(await page.locator('body').innerText(),/展示模式中無法編輯/);
// Survives reload (local setting), then turning it off restores numbers; it is not part of synced data or backups.
await page.reload();await page.evaluate(()=>setTab('hold'));assert.equal(await page.locator('#privacyBtn').getAttribute('aria-pressed'),'true');assert.equal((await visible()).includes('1,400'),false);
assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem('portfolioDemo_v3'))).includes('privacy')),false);
// The header button is the only switch; the backup panel no longer repeats it (2026-12-03).
await page.evaluate(()=>{setTab('settings');showSettingsPanel('backupPanel');});assert.equal(await page.locator('#backupPanel').getByText('展示模式').count(),0);assert.equal(await page.locator('#backupPanel button[onclick*="togglePrivacy"]').count(),0);
await page.locator('#privacyBtn').click();await page.evaluate(()=>setTab('hold'));assert.match(await visible(),/1,400/);assert.equal(await page.locator('#privacyBtn').getAttribute('aria-pressed'),'false');
await page.evaluate(()=>openEdit(0));assert.equal(await page.locator('.ov.show').count(),1);
// Mobile header: no horizontal overflow with the extra button.
await page.evaluate(()=>document.querySelectorAll('.ov.show').forEach(o=>o.classList.remove('show')));await page.setViewportSize({width:390,height:844});await page.locator('#privacyBtn').click();
for(const p of pages){await page.evaluate(t=>setTab(t),p);await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'overflow on '+p);}
fs.mkdirSync(path.join(root,'work'),{recursive:true});await page.evaluate(()=>setTab('hold'));await page.screenshot({path:path.join(root,'work','privacy-390.png'),fullPage:true});
assert.deepEqual(errors,[]);console.log('PASS: privacy mask on all pages, edit/export blocked, local only, 390 layout');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
