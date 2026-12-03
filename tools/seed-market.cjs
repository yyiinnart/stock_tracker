// 市場服務首次回補工具：在自己的電腦向證交所／期交所抓大盤歷史，一次上傳給自己的市場服務。
// 不跑也能用：服務會自己慢慢補，只是前幾天溫度會顯示「資料不足」。
//
// 用法（Windows PowerShell，在專案資料夾裡；需要 Node.js 18 以上）：
//   $env:MARKET_URL = "https://script.google.com/macros/s/……/exec"     # 設定頁「市場資料」的服務網址
//   $env:MARKET_TOKEN = "設定頁裡那組 64 字元市場驗證碼"
//   node tools/seed-market.cjs              # 抓資料（約 20–30 分鐘，可中斷，重跑會接續）＋上傳
//   Remove-Item Env:MARKET_TOKEN            # 用完清掉
//
// 其他參數：--fetch-only 只抓不傳；--upload-only 只傳已抓好的資料。
// 抓到的資料快取在 work/market-data/（已被 .gitignore 排除，不會提交）。這裡只有公開的大盤資料，沒有任何個人資料。
'use strict';
const fs = require('fs'), path = require('path');
const DIR = process.env.SEED_MARKET_DIR || path.join(__dirname, '..', 'work', 'market-data');
const DAYS = 430, KEEP = 320, DELAY = 2200;
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };
const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/, TOKEN_RE = /^[a-f0-9]{64}$/;

const deps = { fetch: (...a) => fetch(...a), sleep: ms => new Promise(r => setTimeout(r, ms)), log: (...a) => console.log(...a), now: () => Date.now() };
const n = s => Number(String(s).replace(/,/g, ''));
const roc = s => { const [y, m, d] = s.split('/'); return `${+y + 1911}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };
const compact = d => d.replace(/-/g, '');
const todayTW = () => new Date(deps.now() + 8 * 3600e3).toISOString().slice(0, 10);
const startDate = () => new Date(deps.now() + 8 * 3600e3 - DAYS * 864e5).toISOString().slice(0, 10);
function load(f) { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return {}; } }
function save(f, o) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, f), JSON.stringify(o)); }
function months(from, to) {
  const out = [], d = new Date(from.slice(0, 7) + '-01T00:00:00Z'), end = to.slice(0, 7);
  while (d.toISOString().slice(0, 7) <= end) { out.push(d.toISOString().slice(0, 10)); d.setUTCMonth(d.getUTCMonth() + 1); }
  return out;
}
async function twse(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await deps.fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      if (res.status === 200 && text.trim().startsWith('{')) { const j = JSON.parse(text); await deps.sleep(DELAY); return j; }
      deps.log(`  HTTP ${res.status}，可能被暫時限制，等 60 秒（第 ${attempt} 次）`);
    } catch (e) { deps.log(`  連線錯誤：${e.message}，等 60 秒（第 ${attempt} 次）`); }
    await deps.sleep(60000);
  }
  throw Error('證交所連續失敗，先停止；稍後重跑會從中斷處繼續');
}
async function fetchAll() {
  const start = startDate(), today = todayTW();
  const volume = load('volume.json'), doneMonths = load('volume-months.json');
  for (const m of months(start, today)) {
    const key = m.slice(0, 7);
    if (doneMonths[key] && key !== today.slice(0, 7)) continue;
    deps.log(`成交金額 ${key}`);
    const j = await twse(`https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${compact(m)}&response=json`);
    for (const r of j.data || []) volume[roc(r[0])] = { value: n(r[2]), index: n(r[4]) };
    doneMonths[key] = true; save('volume.json', volume); save('volume-months.json', doneMonths);
  }
  const days = Object.keys(volume).filter(d => d >= start).sort();
  const foreign = load('foreign.json'), margin = load('margin.json');
  const todo = days.filter(d => !(d in foreign) || !(d in margin));
  deps.log(`交易日 ${days.length} 天，待抓 ${todo.length} 天（約 ${Math.ceil(todo.length * 2 * DELAY / 60000)} 分鐘）`);
  for (const d of todo) {
    if (!(d in foreign)) {
      const j = await twse(`https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=${compact(d)}&response=json`);
      const rows = (j.data || []).filter(r => /^外資/.test(r[0]));
      foreign[d] = rows.length ? rows.reduce((a, r) => a + n(r[3]), 0) : null; save('foreign.json', foreign);
    }
    if (!(d in margin)) {
      const j = await twse(`https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN?date=${compact(d)}&selectType=MS&response=json`);
      const t = (j.tables || []).find(t => /信用交易統計/.test(t.title || '')) || {};
      const row = (t.data || []).find(r => /融資金額/.test(r[0]));
      margin[d] = row ? n(row[5]) : null; save('margin.json', margin);
    }
  }
  const res = await deps.fetch('https://www.taifex.com.tw/cht/3/futContractsDateDown', {
    method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ queryStartDate: start.replace(/-/g, '/'), queryEndDate: today.replace(/-/g, '/'), commodityId: 'TXF' }).toString()
  });
  const csv = new TextDecoder('big5').decode(await res.arrayBuffer());
  const fut = load('futoi.json');
  for (const line of csv.split(/\r?\n/)) {
    const c = line.split(',');
    if (c[2] === '外資及陸資' && /^\d{4}\/\d{2}\/\d{2}$/.test(c[0])) fut[c[0].replace(/\//g, '-')] = n(c[13]);
  }
  save('futoi.json', fut);
  deps.log(`抓取完成：期貨未平倉 ${Object.keys(fut).length} 天`);
}
function buildSeries() {
  const since = startDate();
  const toSeries = o => Object.entries(o).filter(([d, v]) => d >= since && typeof v === 'number' && isFinite(v)).sort((a, b) => a[0].localeCompare(b[0])).slice(-KEEP);
  const vol = load('volume.json');
  return {
    volume: toSeries(Object.fromEntries(Object.entries(vol).map(([d, v]) => [d, v && v.value]))),
    foreignNet: toSeries(load('foreign.json')),
    margin: toSeries(load('margin.json')),
    foreignFutOI: toSeries(load('futoi.json'))
  };
}
async function upload(url, token, series) {
  const res = await deps.fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, redirect: 'follow', body: JSON.stringify({ token, method: 'importMarket', series }) });
  const text = await res.text();
  let j; try { j = JSON.parse(text); } catch { throw Error('服務回應不是 JSON（HTTP ' + res.status + '），請確認網址正確、已部署新版本。'); }
  if (!j.ok) throw Error('上傳失敗：' + j.error);
  return j.imported;
}
async function main(argv = process.argv.slice(2), env = process.env) {
  const fetchOnly = argv.includes('--fetch-only'), uploadOnly = argv.includes('--upload-only');
  const url = env.MARKET_URL || '', token = env.MARKET_TOKEN || '';
  if (!fetchOnly && (!URL_RE.test(url) || !TOKEN_RE.test(token))) throw Error('請先設定環境變數 MARKET_URL（以 /exec 結尾的網址）與 MARKET_TOKEN（64 字元）。');
  if (!uploadOnly) await fetchAll();
  if (fetchOnly) return null;
  const series = buildSeries();
  for (const [k, s] of Object.entries(series)) deps.log(`${k.padEnd(13)} ${s.length} 筆  ${s[0]?.[0] ?? '—'} ～ ${s.at(-1)?.[0] ?? '—'}`);
  if (!series.volume.length) throw Error('沒有可上傳的資料，請先不加參數執行一次（會先抓資料）。');
  const imported = await upload(url, token, series);
  deps.log(`上傳完成：共 ${imported} 筆。`);
  return imported;
}
module.exports = { main, buildSeries, months, roc, deps, DIR };
if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
