// Old-page guard: data written by a newer app (higher schema) cannot be adopted or overwritten by an older page.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const Core=require('../portfolio-core.js');
const base={live:[{code:'AAA',cls:'台股',shares:1,price:1,fx:1}],audit:[]};
test('schemaOf 與 validate：舊資料視為 0，較新格式被拒絕',()=>{
 assert.equal(Core.schemaOf(base),0);assert.equal(Core.schemaOf({...base,schema:'9'}),0);
 assert.doesNotThrow(()=>Core.validate({...base,schema:Core.SCHEMA}));
 assert.throws(()=>Core.validate({...base,schema:Core.SCHEMA+1}),e=>e.code==='schema'&&/重新載入/.test(e.message));
});
function drive(){
 const props={SYNC_TOKEN:'a'.repeat(64)};let content='';
 const file={getId:()=>'f',isTrashed:()=>false,getBlob:()=>({getDataAsString:()=>content}),setContent:s=>{content=s;}};
 const folder={getId:()=>'d',isTrashed:()=>false,getFilesByName:()=>({hasNext:()=>!!content,next:()=>file}),createFile:(n,s)=>{content=s;return file;}};
 const c={PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;}})},DriveApp:{getFileById:()=>file,getFolderById:()=>folder,createFolder:()=>folder},MimeType:{PLAIN_TEXT:'text/plain'},ContentService:{MimeType:{JSON:'application/json'},createTextOutput:s=>({setMimeType:()=>s})},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('sync-service/Code.gs','utf8'),c);
 return r=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({token:'a'.repeat(64),...r})}}));
}
test('Drive 同步服務：舊頁面（無 schema）不能覆寫新格式資料',()=>{
 const call=drive();
 assert.equal(call({method:'savePortfolio',revision:0,payload:base}).revision,1,'舊資料照常可存');
 assert.equal(call({method:'savePortfolio',revision:1,payload:{...base,schema:6,notes:'new'}}).revision,2,'新頁面可升級格式');
 const stale=call({method:'savePortfolio',revision:2,payload:{...base,notes:'old'}});
 assert.equal(stale.ok,false);assert.match(stale.error,/舊版/);
 assert.equal(call({method:'readPortfolio'}).payload.notes,'new');
 assert.equal(call({method:'savePortfolio',revision:2,payload:{...base,schema:6,notes:'same'}}).revision,3,'同格式照常');
});
test('私人版 Apps Script：同樣擋下舊格式寫入',()=>{
 let rows=[];const sheet={getLastRow:()=>rows.length,getMaxRows:()=>1000,getRange:(s,col,n)=>({getValues:()=>rows.slice(s-1,s-1+n),setValues:v=>{rows=v;}})};
 const c={Session:{getActiveUser:()=>({getEmail:()=>'o@example.test'}),getEffectiveUser:()=>({getEmail:()=>'o@example.test'})},PropertiesService:{getScriptProperties:()=>({getProperty:()=>'s'})},SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush(){}},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Utilities:{Charset:{UTF_8:'utf8'},base64Encode:s=>Buffer.from(s).toString('base64'),base64Decode:s=>Buffer.from(s,'base64'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')})}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('apps-script/Code.gs','utf8'),c);
 c.savePortfolio(0,{...base,schema:6,notes:'new'});
 assert.throws(()=>c.savePortfolio(1,{...base,notes:'old'}),/舊版/);
 assert.equal(c.readPortfolio().payload.notes,'new');
});
