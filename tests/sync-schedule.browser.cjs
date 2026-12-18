const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
// 2026-12-19: a phone that was only opened kept hitting "同步版本需要確認". The page ran the due schedules before
// reading the cloud, so a deduction another device had already recorded was recorded again here and the two copies
// conflicted. Now the open-page pull comes first and the schedule pass sees the other device's record.
const fixture={live:[{_id:'a',code:'AAA',name:'測試股票',cls:'台股',shares:1000,price:100,fx:1,avg:50,prin:50000,note:''}],archives:{},dca:[{code:'AAA',amt:10000,day:15,auto:true,start:'2026-12',applied:[],runs:{}}],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const serviceUrl='https://script.google.com/macros/s/TEST/exec',secret='a'.repeat(64),errors=[];let remote={revision:1,payload:null},saves=0;
const sc=await browser.newContext({viewport:{width:1280,height:900}});await sc.route('https://**/*',r=>r.abort());
await sc.route(serviceUrl,async route=>{const body=route.request().postDataJSON();let result;if(body.method==='readPortfolio')result={ok:true,...JSON.parse(JSON.stringify(remote))};else if(body.revision!==remote.revision)result={ok:true,conflict:true,...remote};else{saves++;remote={revision:remote.revision+1,payload:body.payload};result={ok:true,revision:remote.revision,updatedAt:new Date().toISOString()};}await route.fulfill({contentType:'application/json',body:JSON.stringify(result)});});
await sc.addInitScript(([seed,conn])=>{if(localStorage.getItem('portfolioDemo_v3'))return;localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_sync_connection',JSON.stringify(conn));localStorage.setItem('portfolio_auto_snapshot','off');},[fixture,{url:serviceUrl,token:secret}]);
const sp=await sc.newPage();sp.on('dialog',d=>d.accept());sp.on('pageerror',e=>errors.push(e.message));
await sp.clock.install({time:new Date('2026-12-10T10:00:00')});await sp.goto(url);await sp.clock.fastForward(3000);
// Before the due day nothing is recorded; this device creates the cloud copy.
await sp.waitForFunction(()=>!!cloudConflict);await sp.evaluate(()=>resolveCloud('local'));await sp.waitForFunction(()=>!cloudBusy&&!cloudConflict&&cloudMeta.revision===2);
assert.equal(await sp.evaluate(()=>audit.length),0);

// Another device records the 12/15 deduction and uploads it.
const other=JSON.parse(JSON.stringify(remote.payload)),entry={id:'other1',createdAt:'2026-12-15T02:00:00.000Z',at:'2026/12/15',auto:true,scheduleType:'dca',scheduleId:'dca:AAA',dueDate:'2026-12-15',tradeDate:'2026-12-15',recordedAt:'2026-12-15T02:00:00.000Z',label:'加碼',changes:[{id:'a',code:'AAA',before:{shares:1000},after:{shares:1100}}]};
other.live[0].shares=1100;other.live[0].prin=60000;other.audit.push(entry);other.dca[0].runs={'2026-12':{status:'recorded',by:'auto',auditId:'other1',recordedAt:entry.recordedAt}};other.dca[0].applied=['2026-12'];other.modifiedAt=entry.createdAt;
remote={revision:remote.revision+1,payload:other};const savesBefore=saves;

// This device opens after the due day without having changed anything.
await sp.clock.setSystemTime(new Date('2026-12-16T10:00:00'));await sp.reload();await sp.clock.fastForward(3000);
await sp.waitForFunction(()=>typeof startupSchedulesDone!=='undefined'&&startupSchedulesDone&&!cloudBusy);await sp.clock.fastForward(2000);
assert.equal(await sp.evaluate(()=>cloudConflict),null,'只是打開不會跳版本衝突');
assert.equal(await sp.evaluate(()=>data[0].shares),1100,'載入另一台的扣款');
assert.equal(await sp.evaluate(()=>audit.filter(a=>a.auto&&a.scheduleType==='dca').length),1,'同一期不重複記錄');
assert.equal(saves,savesBefore,'沒有修改就不上傳');
assert.deepEqual(errors,[]);console.log('PASS: open-page pull runs before the schedule pass; a deduction another device recorded is loaded, not recorded again, and no conflict shows');
}finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
