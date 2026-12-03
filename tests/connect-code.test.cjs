// 連線碼（2026-12-03）：編碼與解碼、容錯、拒絕壞資料。
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../connect-code.js');
const sync={url:'https://script.google.com/macros/s/AKfycbxSYNC_test-0001/exec',token:'0123456789abcdef'.repeat(4)};
const market={url:'https://script.google.com/macros/s/AKfycbxMKT_test-0002/exec',token:'fedcba9876543210'.repeat(4)};
test('round trip with both, sync only and market only',()=>{
 assert.deepEqual(C.decode(C.encode({sync,market})),{sync,market});
 assert.deepEqual(C.decode(C.encode({sync})),{sync,market:null});
 assert.deepEqual(C.decode(C.encode({market})),{sync:null,market});
 assert.ok(C.encode({sync,market}).length<200,'short enough for a small QR code');
});
test('pasted text is forgiven: spaces, line breaks and the whole #connect link',()=>{
 const code=C.encode({sync,market});
 assert.deepEqual(C.decode(' '+code.slice(0,40)+'\n'+code.slice(40)+'  '),{sync,market});
 assert.deepEqual(C.decode('https://example.github.io/stock_tracker/#connect='+code),{sync,market});
});
test('bad codes are refused with a plain message',()=>{
 assert.throws(()=>C.decode('hello'),/不是 StockTracker 的連線碼/);
 assert.throws(()=>C.decode('ST1....'),/沒有任何連線/);
 const p=C.encode({sync}).split('.');
 assert.throws(()=>C.decode([p[0],p[1],p[2].slice(0,-3),'',''].join('.')),/同步的連線資料不完整/);
 assert.throws(()=>C.decode([p[0],'bad id!',p[2],'',''].join('.')),/同步的連線資料不完整/);
 assert.throws(()=>C.decode([p[0],p[1],'',p[1],p[2]].join('.')),/同步的連線資料不完整/);
 assert.throws(()=>C.encode({}),/沒有可分享的連線/);
 assert.throws(()=>C.encode({sync:{url:'https://example.com/exec',token:sync.token}}),/格式不正確/);
 assert.throws(()=>C.encode({sync:{url:sync.url,token:'XYZ'}}),/格式不正確/);
});
test('family codes (STG1) carry only a market connection and are marked as family',()=>{
 const C=require('../connect-code.js'),market={url:'https://script.google.com/macros/s/AKfycbFamily_123-x/exec',token:'9'.repeat(64)};
 const code=C.encodeFamily(market);assert.match(code,/^STG1\.AKfycbFamily_123-x\.[\w-]{43}$/);
 assert.deepEqual(C.decode(code),{sync:null,market,family:true});
 assert.deepEqual(C.decode('https://x.example/#connect='+code),{sync:null,market,family:true});
 assert.throws(()=>C.decode('STG1..'),/沒有任何連線/);assert.throws(()=>C.decode('STG1.AKfycbFamily_123-x.short'),/家人連線碼/);
 assert.equal(C.decode(C.encode({market})).family,undefined,'own-device codes are not family codes');
});
