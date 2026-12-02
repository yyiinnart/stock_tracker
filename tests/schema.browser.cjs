// Old-page guard: newer-format data (local, cloud or backup) is never adopted or overwritten by this page.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:10,price:50,fx:1,avg:40,prin:400}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
async function open(browser,url,seed,remote){
 const context=await browser.newContext({viewport:{width:1280,height:900}});const posts=[];
 await context.route('https://**/*',async r=>{const u=r.request().url();if(remote&&u.startsWith('https://script.google.com/')){const body=JSON.parse(r.request().postData()||'{}');posts.push(body.method);await r.fulfill({contentType:'application/json',body:JSON.stringify(body.method==='readPortfolio'?{ok:true,revision:7,updatedAt:new Date().toISOString(),payload:remote}:{ok:true,revision:8})});}else r.abort();});
 await context.addInitScript(([s,withSync])=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('portfolioDemo_v3',JSON.stringify(s));if(withSync)localStorage.setItem('portfolio_sync_connection',JSON.stringify({url:'https://script.google.com/macros/s/T/exec',token:'b'.repeat(64)}));}},[seed,!!remote]);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());await page.goto(url);await page.waitForTimeout(300);
 return {context,page,errors,posts};
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
// 1. Normal page stamps the schema into local storage, sync payload and backups.
{const {context,page,errors}=await open(browser,url,fixture);
 const schema=await page.evaluate(()=>PortfolioCore.SCHEMA);assert.ok(schema>=6);
 await page.evaluate(()=>{recordAction(()=>{data[0].shares=11;},'編輯部位');persistNow();});
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolioDemo_v3')).schema),schema);
 assert.equal(await page.evaluate(()=>portfolioPayload().schema),schema);
 assert.equal(await page.locator('#schemaBanner').count(),0);
 // A backup from a newer app is refused before anything is replaced.
 await page.evaluate(()=>setTab('settings'));
 await page.locator('#importFile').setInputFiles({name:'newer.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...fixture,schema:schema+1,notes:'newer'}))});
 await page.waitForTimeout(300);assert.match(await page.locator('#imp_title').innerText(),/匯入失敗/);assert.match(await page.locator('#imp_msg').innerText(),/較新版/);
 assert.equal(await page.locator('#imp_ok').isVisible(),false);assert.equal(await page.evaluate(()=>notes),'');
 assert.deepEqual(errors,[]);await context.close();}
// 2. Local data written by a newer app: banner shown, local storage is never overwritten.
{const newer={...fixture,schema:99,notes:'newer-local'};const {context,page,errors}=await open(browser,url,newer);
 assert.equal(await page.locator('#schemaBanner').count(),1);assert.match(await page.locator('#schemaBanner').innerText(),/重新載入/);
 await page.evaluate(()=>{recordAction(()=>{data[0].shares=999;},'編輯部位');persistNow();});
 const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('portfolioDemo_v3')));
 assert.equal(stored.schema,99);assert.equal(stored.live[0].shares,10);assert.equal(stored.notes,'newer-local');
 assert.deepEqual(errors,[]);await context.close();}
// 3. Cloud data written by a newer app: not adopted, never pushed over, sync paused with banner.
{const remote={...fixture,schema:99,notes:'newer-cloud',live:[{...fixture.live[0],shares:77}]};const {context,page,errors,posts}=await open(browser,url,{...fixture,cloudMeta:{revision:6,ack:'x',syncedAt:new Date().toISOString()}},remote);
 await page.waitForTimeout(800);await page.evaluate(()=>syncCloud(true));await page.waitForTimeout(400);
 assert.equal(await page.locator('#schemaBanner').count(),1);assert.equal(await page.evaluate(()=>cloudPaused),true);
 assert.equal(posts.includes('savePortfolio'),false,'old page must not push');assert.ok(posts.includes('readPortfolio'));
 assert.equal(await page.evaluate(()=>data[0].shares),10);assert.equal(await page.evaluate(()=>notes),'');
 assert.match(await page.locator('#cloudState').innerText(),/暫停/);
 assert.deepEqual(errors,[]);await context.close();}
console.log('PASS: schema stamped; newer local, cloud and backup data are never adopted or overwritten');
}finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
