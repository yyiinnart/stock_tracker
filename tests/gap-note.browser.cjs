// Records page: periods applied by an old page without a record get a 「補說明紀錄」 button right in the notice.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const now=new Date(),ym=d=>d.toISOString().slice(0,7),last=ym(new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,15)));
const fixture={live:[{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:50000,fx:1}],archives:{},dca:[],cal:[],yield:[],notes:'',
 recurring:[{id:'r1',name:'測試支出',type:'expense',code:'CASH',amount:100,day:1,start:last,enabled:true,applied:[last],runs:{}}],
 audit:[{id:'e1',createdAt:last+'-01T01:00:00.000Z',at:'',label:'餘額更新',changes:[{id:'c',index:0,before:{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:50100,fx:1},after:{_id:'c',code:'CASH',name:'測試現金',cls:'現金',shares:1,price:50000,fx:1}}]}]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900}});await context.route('https://**/*',r=>r.abort());
await context.addInitScript(seed=>{if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));},fixture);
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);
await page.evaluate(()=>setTab('records'));await page.waitForTimeout(200);
const gap=page.locator('#auditList .audit-gap');assert.equal(await gap.count(),1);assert.match(await gap.innerText(),/1 期自動排程已套用但沒有紀錄/);
const before=await page.evaluate(()=>data[0].price);
await gap.getByRole('button',{name:'補說明紀錄',exact:true}).click();await page.waitForTimeout(200);
assert.equal(await page.locator('#auditList .audit-gap').count(),0,'notice disappears');
assert.equal(await page.evaluate(()=>audit.filter(a=>a.type==='note'&&a.summary?.scheduleId==='r1').length),1);
assert.equal(await page.evaluate(()=>data[0].price),before,'numbers unchanged');
assert.equal(await page.evaluate(m=>recurring[0].runs[m]?.status,last),'recorded');
await page.reload();await page.evaluate(()=>setTab('records'));assert.equal(await page.locator('#auditList .audit-gap').count(),0);
assert.deepEqual(errors,[]);console.log('PASS: gap notice has a 補說明紀錄 button that records a note without changing numbers');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
