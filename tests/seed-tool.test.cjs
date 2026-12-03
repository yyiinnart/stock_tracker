// tools/seed-market.cjs：抓取（模擬證交所／期交所）→ 組序列 → 上傳 importMarket；不連網。
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'seed-'));process.env.SEED_MARKET_DIR=dir;
const tool=require('../tools/seed-market.cjs');
const url='https://script.google.com/macros/s/TESTSEED/exec',token='d'.repeat(64);
test('rejects missing URL or token before any network call',async()=>{
 let calls=0;tool.deps.fetch=async()=>{calls++;};
 await assert.rejects(tool.main([],{}),/MARKET_URL/);
 await assert.rejects(tool.main([],{MARKET_URL:'https://example.com/exec',MARKET_TOKEN:token}),/MARKET_URL/);
 assert.equal(calls,0);
});
test('fetches, caches, uploads the four series, and resumes without refetching',async()=>{
 const now=Date.UTC(2026,11,3,4);tool.deps.now=()=>now;tool.deps.sleep=async()=>{};tool.deps.log=()=>{};
 const seen=[];let uploaded=null;
 tool.deps.fetch=async(u,opt={})=>{
  seen.push(u.split('?')[0]);
  const json=o=>({status:200,text:async()=>JSON.stringify(o)});
  if(u.includes('FMTQIK')){const m=u.match(/date=(\d{4})(\d{2})/);const roc=`${+m[1]-1911}/${m[2]}/05`;return json({data:[[roc,'1','300,000,000','1','20,000']]});}
  if(u.includes('BFI82U'))return json({data:[['外資及陸資(不含外資自營商)','1','1','1,000'],['外資自營商','0','0','10']]});
  if(u.includes('MI_MARGN'))return json({tables:[{title:'信用交易統計',data:[['融資金額(仟元)','1','1','1','1','5,000']]}]});
  if(u.includes('taifex')){const csv=['日期,商品,身份別'+',x'.repeat(11),'2026/12/01,TXF,外資及陸資'+',0'.repeat(10)+',-1234'].join('\n');
   return {status:200,arrayBuffer:async()=>Buffer.from(csv,'utf8')};}
  if(u===url){uploaded=JSON.parse(opt.body);return {status:200,text:async()=>JSON.stringify({ok:true,imported:42})};}
  throw Error('unexpected '+u);
 };
 // The real CSV is Big5; the fixture is UTF-8, so TextDecoder is swapped for this run.
 const RealTD=global.TextDecoder;global.TextDecoder=class{decode(b){return Buffer.from(b).toString('utf8');}};
 try{assert.equal(await tool.main([],{MARKET_URL:url,MARKET_TOKEN:token}),42);}finally{global.TextDecoder=RealTD;}
 assert.equal(uploaded.method,'importMarket');assert.equal(uploaded.token,token);
 const s=uploaded.series;assert.deepEqual(Object.keys(s).sort(),['foreignFutOI','foreignNet','margin','volume']);
 assert.ok(s.volume.length>=12,'one trading day per month for about 14 months');assert.deepEqual(s.volume.at(-1),['2026-12-05',300000000]);
 assert.equal(s.foreignNet[0][1],1010);assert.equal(s.margin[0][1],5000);assert.deepEqual(s.foreignFutOI,[['2026-12-01',-1234]]);
 assert.ok(s.volume.every(([d])=>d>='2025-09-29'),'only the last 430 days');
 // Second run: past months and days are cached; only the current month, the futures range and the upload go out.
 seen.length=0;global.TextDecoder=class{decode(b){return Buffer.from(b).toString('utf8');}};
 try{await tool.main([],{MARKET_URL:url,MARKET_TOKEN:token});}finally{global.TextDecoder=RealTD;}
 assert.deepEqual(seen,['https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK','https://www.taifex.com.tw/cht/3/futContractsDateDown',url]);
 // --upload-only touches nothing but the service.
 seen.length=0;await tool.main(['--upload-only'],{MARKET_URL:url,MARKET_TOKEN:token});assert.deepEqual(seen,[url]);
});
test('service errors are reported in plain words',async()=>{
 tool.deps.fetch=async()=>({status:200,text:async()=>JSON.stringify({ok:false,error:'市場服務驗證碼不正確或服務尚未設定'})});
 await assert.rejects(tool.main(['--upload-only'],{MARKET_URL:url,MARKET_TOKEN:token}),/上傳失敗：市場服務驗證碼不正確/);
 tool.deps.fetch=async()=>({status:302,text:async()=>'<html>'});
 await assert.rejects(tool.main(['--upload-only'],{MARKET_URL:url,MARKET_TOKEN:token}),/不是 JSON/);
});
