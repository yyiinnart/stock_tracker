// 抓不到現價視窗（2026-12-08）：新增部位後抓不到報價，不再跳瀏覽器 alert，改開 App 內視窗。
// 已記錄但沒抓到報價的部位：開頁自動重抓；換報價來源時馬上重抓。
// 2026-12-11：報價一律來自市場服務（舊 Sheet 報價服務已移除）：請使用者檢查代號；市場服務是舊版：提示重新部署；手動填現價；沒連市場服務時不跳視窗。
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const sheet='https://script.google.com/macros/s/TESTSHEET/exec',market='https://script.google.com/macros/s/TESTMARKET/exec',token='f'.repeat(64);
const seen={enabled:true,tourDone:true,tips:{hold:true,analy:true,market:true,records:true,plans:true,settings:true}};
const fixture={live:[{_id:'a',code:'AAA',name:'測試股',cls:'台股',shares:100,price:10,fx:1,avg:9,prin:900}],archives:{},dca:[],cal:[],yield:[],recurring:[],notes:'',audit:[]};
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.join(root,name==='/'?'index.html':name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(fs.readFileSync(file));}catch(e){res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 // marketMode: null = not connected, 'ok' = getQuotes knows NEWX, 'old' = service not redeployed, 'miss' = nobody knows NEWX
 const open=async({marketMode=null,source='',width=1280,live=fixture.live}={})=>{
  const context=await browser.newContext({viewport:{width,height:900}});const calls=[];
  await context.route('https://**/*',r=>r.abort());
  await context.route(market,async r=>{const body=JSON.parse(r.request().postData()||'{}');calls.push(body.method);const reply=o=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(o)});
   if(body.method==='setWatchlist')return reply({ok:true,count:body.items.length});
   if(body.method==='getQuotes'){if(marketMode==='old')return reply({ok:false,error:'不支援的操作'});return reply({ok:true,service:'stock-tracker-market',api:1,fxUSD:31.5,updated:'x',prices:marketMode==='ok'?{AAA:{price:11,fx:1},NEWX:{price:25.5,fx:1,source:'yahoo'}}:{AAA:{price:11,fx:1}},missing:marketMode==='ok'?[]:['NEWX']});}
   return reply({ok:false,error:'不支援的操作'});});
  await context.addInitScript(([seed,g,conn,src])=>{if(localStorage.getItem('portfolioDemo_v3'))return;localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));localStorage.setItem('portfolio_guide',JSON.stringify(g));if(conn)localStorage.setItem('portfolio_market_connection',JSON.stringify(conn));if(src)localStorage.setItem('portfolio_quote_source',src);},[{...fixture,live},seen,marketMode?{url:market,token}:null,source]);
  const page=await context.newPage(),errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
  await page.goto(url);return {context,page,errors,dialogs,calls};
 };
 const addNew=async(page,cls='台股')=>{await page.evaluate(()=>openAdd());await page.fill('#f_code','NEWX');if(cls!=='台股'){await page.selectOption('#f_cls',cls);await page.fill('#f_fx','32');}await page.fill('#f_name','新股');await page.fill('#f_shares','10');await page.fill('#f_avg','20');await page.locator('#saveBtn').click();await page.locator('#ovQuoteMiss.show').waitFor();};
 const visible=(page,id)=>page.locator('#'+id).isVisible();
 const price=page=>page.evaluate(()=>data.find(r=>r.code==='NEWX')?.price);

 // 1. Market service, code unknown: check-the-code note, manual price works; no native alert.
 {const {context,page,errors,dialogs}=await open({marketMode:'miss'});
  await addNew(page);
  assert.equal(await page.locator('#qm_title').innerText(),'抓不到 NEWX 的現價');
  assert.match(await page.locator('#qm_sub').innerText(),/市場服務目前查不到/);
  assert.equal(await visible(page,'qm_check'),true);
  assert.equal(await page.locator('#qm_market, #qm_sheet').count(),0,'2026-12-11: no Sheet guide or source switch any more');
  await page.fill('#qm_price','abc');await page.getByRole('button',{name:'填入'}).click();
  assert.match(await page.locator('#qm_status').innerText(),/大於 0/);
  await page.fill('#qm_price','21.3');await page.locator('#qm_price').press('Enter');
  assert.equal(await page.locator('#ovQuoteMiss').evaluate(o=>o.classList.contains('show')),false);
  assert.equal(await price(page),21.3);
  assert.deepEqual(dialogs,[],'no native alert');assert.deepEqual(errors,[]);await context.close();}

 // 2. The phone layout has no sideways scroll; closing keeps the average-cost price.
 {const {context,page,errors}=await open({marketMode:'miss',width:390});
  await addNew(page,'美股');
  assert.equal(await page.locator('#ovQuoteMiss .modal').evaluate(m=>m.scrollWidth<=m.clientWidth),true,'no sideways scroll at 390');
  await page.getByRole('button',{name:'稍後再說'}).click();
  assert.equal(await price(page),20,'closing keeps the average-cost price');
  assert.deepEqual(errors,[]);await context.close();}

 // 3. Market service not redeployed: the error itself says to redeploy.
 {const {context,page,errors}=await open({marketMode:'old'});
  await addNew(page);
  assert.match(await page.locator('#qm_status').innerText(),/更新服務程式[\s\S]*發布新版本/);
  assert.equal(await visible(page,'qm_check'),false);
  assert.deepEqual(errors,[]);await context.close();}

 // 4. Already recorded without a quote: refetched automatically on open; holdings that already have a quote are left alone.
 {const stamped={_id:'a',code:'AAA',name:'測試股',cls:'台股',shares:100,price:10,fx:1,avg:9,prin:900,quoteUpdatedAt:'2026-12-01T00:00:00Z'};
  const {context,page,errors,calls}=await open({marketMode:'ok',live:[stamped,{_id:'n',code:'NEWX',name:'新股',cls:'台股',shares:10,price:20,fx:1,avg:20,prin:200}]});
  await page.waitForFunction(()=>data.find(r=>r.code==='NEWX').price===25.5,null,{timeout:15000});
  assert.equal(await page.evaluate(()=>data.find(r=>r.code==='AAA').price),10,'rows that already have a quote are not touched');
  assert.ok(await page.evaluate(()=>!!data.find(r=>r.code==='NEWX').quoteUpdatedAt));
  await page.locator('#toast').waitFor({state:'visible'});assert.match(await page.locator('#toast_msg').innerText(),/已自動補抓 NEWX 的現價/);
  const n=calls.filter(m=>m==='getQuotes').length;
  await page.evaluate(()=>retryMissingQuotes());assert.equal(calls.filter(m=>m==='getQuotes').length,n,'nothing left to retry, no extra call');
  assert.deepEqual(errors,[]);await context.close();}

 // 5. No market service: adding a holding keeps the average cost quietly (no dialog, no request).
 {const {context,page,errors,dialogs,calls}=await open();
  await page.evaluate(()=>openAdd());await page.fill('#f_code','NEWX');await page.fill('#f_name','新股');await page.fill('#f_shares','10');await page.fill('#f_avg','20');await page.locator('#saveBtn').click();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#ovQuoteMiss').evaluate(o=>o.classList.contains('show')),false);assert.equal(await price(page),20);assert.deepEqual(calls,[]);
  assert.deepEqual(dialogs,[]);assert.deepEqual(errors,[]);await context.close();}

 console.log('quote-miss browser checks passed');
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server.close();}})();
