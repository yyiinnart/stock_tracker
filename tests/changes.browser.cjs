const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../work/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const fixture={
  live:[
    {_id:'a',code:'0050',name:'台灣50',cls:'台股',shares:100,price:200,fx:1,avg:180,prin:18000,note:''},
    {_id:'b',code:'2330',name:'台積電',cls:'台股',shares:10,price:1000,fx:1,avg:900,prin:9000,note:''},
    {_id:'c',code:'CASH',name:'台幣現金',cls:'現金',shares:50000,price:1,fx:1,prin:50000,avg:1,note:''}
  ],
  archives:{261101:[{code:'0050',name:'台灣50',cls:'台股',price:190}]},
  dca:[{code:'2330',amt:3000,day:1}],
  cal:[],yield:[],recurring:[],notes:'',audit:[]
};
const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(req.url.split('?')[0]);
  const file=path.join(root,name==='/'?'index.html':name);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  try{
    res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');
    res.end(fs.readFileSync(file));
  }catch(e){res.writeHead(404).end();}
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port;
  let browser;
  try{
    browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
    const context=await browser.newContext({viewport:{width:1280,height:900}});
    await context.route('https://**/*',r=>r.abort());
    await context.addInitScript(seed=>{
      if(!localStorage.getItem('portfolioDemo_v3'))localStorage.setItem('portfolioDemo_v3',JSON.stringify(seed));
    },fixture);
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    await page.goto(url);
    await page.locator('#hbody tr[data-idx]').first().waitFor();

    // 1. Legacy DCA without auto=true does NOT auto-record; no unmodified mark shown on holdings.
    assert.equal(await page.evaluate(()=>audit.length),0);
    assert.equal(await page.locator('#hbody .month-modified-mark').count(),0);
    const initialCountText=await page.locator('#hcount').innerText();
    assert.equal(initialCountText.includes('已修改'),false);

    // 2. AI analysis card lives in 資產分析 (#analysisCharts), not 配息與筆記 (#analysisIncome).
    assert.equal(await page.locator('#analysisCharts #aiOutput').count(),1);
    assert.equal(await page.locator('#analysisIncome #aiOutput').count(),0);
    await page.evaluate(()=>{setTab('analy');showAnalysis('income');});
    assert.equal(await page.locator('#aiOutput').isVisible(),false);
    await page.evaluate(()=>{showAnalysis('charts');});
    assert.equal(await page.locator('#aiOutput').isVisible(),true);
    assert.match(await page.locator('#aiOutput').inputValue(),/台灣50/);

    // 3. Holdings outer mark: direct edit, sell, and cash update all mark 本月已修改 (icon only).
    await page.evaluate(()=>setTab('hold'));
    await page.locator('#hbody tr[data-idx="1"] [aria-label="更多操作"]').click();
    await page.locator('#f_note').fill('本月調整備註');
    await page.locator('#saveBtn').click();
    assert.equal(await page.locator('#hbody tr[data-idx="1"] .month-modified-mark').count(),1);
    assert.equal(await page.locator('#hbody tr[data-idx="1"] .month-modified-mark').innerText(),'✓');
    assert.equal(await page.locator('#hbody tr[data-idx="0"] .month-modified-mark').count(),0);
    // Stats line (#hcount) remains unchanged in format.
    assert.equal(await page.locator('#hcount').innerText(),initialCountText);

    // Sell also marks modified this month.
    await page.locator('#hbody tr[data-idx="0"] [aria-label="減碼"]').click();
    await page.locator('#a_shares').fill('5');
    await page.locator('#a_price').fill('200');
    await page.locator('#saveBtn').click();
    assert.equal(await page.locator('#hbody tr[data-idx="0"] .month-modified-mark').count(),1);
    await page.evaluate(()=>undoLastTrade());
    assert.equal(await page.locator('#hbody tr[data-idx="0"] .month-modified-mark').count(),0);

    // Snapshot view hides live monthly mark, returning to live restores it.
    await page.evaluate(()=>switchView('261101'));
    assert.equal(await page.locator('#hbody .month-modified-mark').count(),0);
    await page.evaluate(()=>switchView('live'));
    assert.equal(await page.locator('#hbody tr[data-idx="1"] .month-modified-mark').count(),1);

    // 4. Auto-DCA: default unchecked; enabling auto backfills due months with fractional shares + audit.
    await page.evaluate(()=>setTab('plans'));
    assert.equal(await page.locator('#planList .plan-item').count(),1);
    await page.locator('#planList [data-plan="dca:0"] summary').click();
    const rowActions=page.locator('#planList [data-plan="dca:0"] .plan-menu');assert.equal(await rowActions.isVisible(),true,'monthly actions sit in the expanded row');
    assert.equal(await rowActions.getByRole('button',{name:/改為手動記錄|啟用自動記錄|暫停/}).count(),0,'auto on/off lives in 編輯 only');assert.equal(await page.locator('#extraDialog[open]').count(),0,'no sub-panel');
    await page.locator('#planList [data-plan="dca:0"] [aria-label="編輯排程"]').click();
    assert.equal(await page.locator('#d_auto').isChecked(),false);
    assert.equal(await page.locator('#planDlgKind').isVisible(),false,'editing a DCA shows no type switch');
    // Unified dialog: editing a DCA cannot switch to a recurring type.
    assert.equal(await page.locator('#planDlgTitle').innerText(),'編輯定期定額');
    assert.equal(await page.locator('#planDlgKind [data-kind="loan"]').isVisible(),false);
    await page.locator('#ovPlan').getByRole('button',{name:'取消',exact:true}).click();

    // New schedules: one 新增 button, choose type first; DCA defaults to auto-record.
    await page.getByRole('button',{name:'＋ 新增',exact:true}).click();
    assert.equal(await page.locator('#planDlgKind [data-kind="dca"]').getAttribute('aria-checked'),'true');
    assert.equal(await page.locator('#d_auto').isChecked(),true);
    await page.locator('#d_code').fill('0050');
    await page.locator('#d_amt').fill('3000');
    await page.locator('#d_day').fill('1');
    await page.locator('#d_auto').check();
    const twoMonthsAgo=await page.evaluate(()=>{
      const d=new Date(); d.setMonth(d.getMonth()-1);
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    });
    await page.locator('#d_start').fill(twoMonthsAgo);
    await page.locator('#d_fee').fill('20');
    await page.locator('#ovPlan').getByRole('button',{name:'儲存',exact:true}).click();

    // Verify 2 months auto-recorded with fractional shares ((3000-20)/200 = 14.9 shares each -> 29.8 added).
    const afterAuto=await page.evaluate(()=>({
      shares:data[0].shares,
      prin:data[0].prin,
      lastUp:data[0].lastUp,
      applied:dca[1].applied,
      dcaEntries:audit.filter(a=>a.input?.source==='定期定額自動記錄').map(a=>({date:a.input.tradeDate,shares:a.input.shares,total:a.input.total}))
    }));
    assert.equal(afterAuto.dcaEntries.length,2);
    assert.equal(afterAuto.dcaEntries[0].shares,14.9);
    assert.equal(afterAuto.shares,129.8);
    assert.equal(afterAuto.prin,24000);
    assert.equal(afterAuto.applied.length,2);
    assert.equal(await page.evaluate(()=>Object.values(dca[1].runs).every(r=>r.status==='recorded'&&r.by==='auto'&&audit.some(e=>e.id===r.auditId))),true);
    assert.match(await page.locator('#planTitle').innerText(),/^\d+ 月排程$/);assert.match(await page.locator('#planOverview .plan-dots').innerText(),/^\d+\/\d+$/);   // 2026-12-11 介面精簡: the month summary is in the 排程 card
    assert.match(await page.locator('#planList [data-plan="dca:1"] summary .plan-status').innerText(),/^已記錄$/);assert.match(await page.locator('#planList [data-plan="dca:1"] summary .plan-status').getAttribute('title'),/已記錄 · 自動/);
    await page.getByRole('button',{name:'本月全部核對',exact:true}).click();
    assert.match(await page.locator('#planList [data-plan="dca:1"] summary .plan-status').innerText(),/已核對/);

    // Reloading does NOT double-record already applied months.
    await page.reload();
    assert.equal(await page.evaluate(()=>data[0].shares),129.8);
    assert.equal(await page.evaluate(()=>audit.filter(a=>a.input?.source==='定期定額自動記錄').length),2);

    // Auto-DCA creates normal holdings mark on outer table.
    await page.evaluate(()=>setTab('hold'));
    assert.equal(await page.locator('#hbody tr[data-idx="0"] .month-modified-mark').count(),1);

    // Auto-DCA entry appears in 操作紀錄 with the 自動 badge and supports 修改交易.
    await page.evaluate(()=>setTab('records'));
    const dcaAudit=page.locator('#auditList .audit-entry:not(.is-deleted):not(.is-note)').filter({hasText:'0050'}).first();
    await dcaAudit.locator(':scope > summary').click();
    await dcaAudit.locator('.audit-more > summary').click();
    assert.match(await dcaAudit.innerText(),/定期定額自動記錄/);
    await dcaAudit.getByRole('button',{name:'修改交易',exact:true}).click();
    await page.locator('#txShares').fill('15');
    await page.getByRole('button',{name:'確認修改交易',exact:true}).click();
    assert.equal(await page.evaluate(()=>data[0].shares),129.9);

    // Can undo an auto-DCA entry cleanly, and reload will NOT recreate it.
    await page.evaluate(()=>undoLastTrade());
    assert.equal(await page.evaluate(()=>data[0].shares),114.9);
    await page.reload();
    assert.equal(await page.evaluate(()=>data[0].shares),114.9);

    // Recurring auto-record ALSO creates audit entry and supports undo without re-triggering.
    await page.evaluate(()=>setTab('plans'));
    await page.getByRole('button',{name:'＋ 新增',exact:true}).click();
    await page.locator('#planDlgKind').getByRole('radio',{name:'固定支出',exact:true}).click();
    assert.equal(await page.locator('#planRecFields').isVisible(),true);assert.equal(await page.locator('#planDcaFields').isVisible(),false);
    await page.locator('#recName').fill('每月固定支出');
    await page.locator('#recCode').selectOption({label:await page.locator('#recCode option').evaluateAll(o=>o.map(x=>x.textContent).find(t=>t.includes('（CASH）')))});
    await page.locator('#recAmount').fill('5000');
    await page.locator('#recDay').fill('1');
    await page.locator('#ovPlan').getByRole('button',{name:'儲存',exact:true}).click();
    assert.equal(await page.evaluate(()=>data[2].shares),45000);
    await page.evaluate(()=>setTab('records'));
    const recAudit=page.locator('#auditList .audit-entry:not(.is-deleted):not(.is-note)').filter({hasText:'每月固定支出'}).first();
    assert.equal(await recAudit.count(),1);
    await recAudit.getByRole('button',{name:'刪除這筆',exact:true}).click();
    await page.locator('#extraDialog').getByRole('button',{name:'刪除並還原數字',exact:true}).click();
    assert.equal(await page.evaluate(()=>data[2].shares),50000);
    await page.reload();
    assert.equal(await page.evaluate(()=>data[2].shares),50000);

    // Manual openDCA on 2330 records fractional shares and adds month to applied (won't double-apply if auto enabled later).
    await page.evaluate(()=>{setTab('plans');openDCA('2330');});
    assert.equal(await page.locator('#a_shares').inputValue(),'3');
    await page.locator('#saveBtn').click();
    assert.equal(await page.evaluate(()=>dca[0].applied.includes(curMonth())),true);

    // Responsive check at 390px and 1440px.
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>setTab('hold'));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.evaluate(()=>{setTab('analy');showAnalysis('charts');});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.evaluate(()=>setTab('plans'));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }

    assert.deepEqual(errors,[]);
    console.log('PASS: auto-DCA backfill/fractional/no-dup/undo, outer monthly modified mark, and AI card in charts tab');
  }finally{
    if(browser)await browser.close();
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
