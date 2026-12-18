/* 名詞說明（2026-12-10，第 1 批：文案與說明）
   - One source for every ⓘ bubble and the 設定 → 說明 名詞小辭典, so the same word is explained the same way everywhere.
   - tipHtml(key, extra) returns a small ⓘ button. Desktop: hover or click; phone: tap. One bubble at a time; Esc, a tap
     outside or scrolling closes it. extra is appended to the plain text (already-safe HTML only, e.g. a masked amount).
   - Each entry: term, short (plain words first), more (optional 「進階：怎麼算」), group (for the dictionary). */
// 2026-12-11: 散戶／外資／社交 wording follows allocation-core.js MODEL (the owner edits the coefficients there).
const ALLOC_APPROX=(()=>{const p=typeof AllocCore!=='undefined'?AllocCore.defaultParams():{},n=v=>typeof v==='number'&&Number.isFinite(v),sg=v=>v<0?'−':'＋',FIT='這是暫時的近似公式，用 2026/12/2～12/11 的 12 筆讀數擬合。';
 return {social:n(p.socialPosK)&&n(p.socialPosC)?`目前用位階換算：${p.socialPosK} × 位階 ${sg(p.socialPosC)} ${Math.abs(p.socialPosC)}（0–100）。${FIT}`:n(p.socialA)?'參考美股波動指數 VIX：VIX 越低（越安心），這項越高。':`目前先用固定值 ${p.socialFixed??''}。`,
  foreign:p.foreignFx===true?(()=>{const o=AllocCore.FOREIGN_OLD,span=p.fxWithToday===false?`前 ${p.fxDays} 日`:`近 ${p.fxDays} 日（含今日）`;return `暫定用新台幣兌美元匯率換算：${p.foreignFxA} ${sg(p.foreignFxB)} ${Math.abs(p.foreignFxB)} × z，z＝今天央行收盤匯率比${span}平均高幾個標準差（0–100）。舊的位階近似在 ${+o.date.slice(5,7)}/${+o.date.slice(8)} 大漲日差了 ${o.gap} 分，已停用。`;})()
   :n(p.foreignPosK)&&n(p.foreignPosC)?`目前用位階換算：${p.foreignPosC} ${sg(p.foreignPosK)} ${Math.abs(p.foreignPosK)} × 位階（0–100）。${FIT}`:n(p.foreignA)?'':`目前先用固定值 ${p.foreign??''}。`,
  retail:p.retailFng===true?'':n(p.retailA)?'':`目前先用固定值 ${p.retail??''}。`};})();
const GLOSSARY_GROUPS=['持倉','市場溫度','持股建議','連線'];
const GLOSSARY={
 netWorth:{group:'持倉',term:'淨資產',short:'所有持股市值加上現金，再扣掉貸款。只算記在這裡的資產。'},
 unrealized:{group:'持倉',term:'未實現損益',short:'現在的市值減掉投入本金。還沒賣出，所以是帳面上的賺賠；不含已領的股息。'},
 principal:{group:'持倉',term:'投入本金',short:'你記錄的買進金額加總。現金與貸款不算。'},
 returnRate:{group:'持倉',term:'報酬率',short:'未實現損益 ÷ 投入本金。例：投入 10 萬、現在帳面賺 1 萬，就是 +10%。'},
 weight:{group:'持倉',term:'權重',short:'這一檔占全部資產的比例（現金算在內，貸款不算）。用來看錢是不是太集中在少數幾檔。'},
 changeSince:{group:'持倉',term:'較快照漲跌',short:'現價旁的漲跌是跟最近一次快照比，不是今天的漲跌。'},
 snapshot:{group:'持倉',term:'快照',short:'把某一天的持倉與價格存一份，之後可以跟現在比較。每個月第一次打開時會自動存一份（可在快照管理關掉）；也可以隨時手動存。'},
 positionDot:{group:'持倉',term:'名稱旁的小圓點',short:'顏色代表這檔股價在近一年的位置（位階）：綠色接近低點、紅色接近高點、灰色在中間。點一下會跳到市場分頁。'},
 position:{group:'持倉',term:'位階（個股）',short:'股價在近一段時間（預設約一年）最高與最低之間的位置。0＝最低、100＝最高。',more:'用收盤價與還原權值價計算，會和看盤軟體略有差異。回看天數可在設定 → 市場與報價調整。'},
 zones:{group:'持倉',term:'價值區／升溫區',short:'價值區＝位階偏低；升溫區＝位階偏高，或短期漲多、量大。只是提醒，不代表接下來會漲或會跌。'},
 allocTemp:{group:'市場溫度',term:'台股溫度',short:'用五項指標（散戶、外資、位階、量能、社交）估出來的台股熱度（舊稱「持股溫度」）。持股建議就是看它。0 最冷、100 最熱。越熱代表市場越樂觀，追高的風險通常也越高。',more:'五項等權重平均。溫度換算持股＝100 − 溫度 ÷ 2（溫度 0 → 100%，溫度 100 → 50%）。這是用公開市場資料算出的近似估計，有誤差；校準紀錄會顯示目前的平均誤差。'},
 tempLevel:{group:'市場溫度',term:'冷熱分段',short:'0–20 低溫、20–40 偏冷、40–60 中性、60–80 偏熱、80–100 過熱。'},
 allocHolding:{group:'市場溫度',term:'溫度換算持股',short:'依目前溫度換算的一般持股比例：越冷越高、越熱越低（50–100%）。你自己的建議要看「持股建議」卡，會再依風格與現金調整。'},
 retail:typeof AllocCore!=='undefined'&&AllocCore.defaultParams().retailFng===true?(()=>{const c=AllocCore.FNG_CHECK,md=d=>`${+d.slice(5,7)}/${+d.slice(8)}`;
  return {group:'市場溫度',term:'散戶',short:`用 CNN 恐懼與貪婪指數（前一個美股交易日的收盤值），0–100 直接當溫度。越高代表投資人越貪婪、越積極。根據 ${md(c.from)}～${md(c.to)} 共 ${c.n} 筆讀數驗證，平均誤差約 ${c.mae} 分。`,more:`資料來源：CNN Fear & Greed（網頁直接抓取，失敗才用市場服務的資料；每天的值存在這台裝置）。當天要用的收盤值抓不到時沿用之前最近一個美股交易日的值（最多 ${AllocCore.FNG_MAX_AGE} 天前），也可在「台股溫度 → 明細 → 進階：計算資料」手動輸入；再沒有才用固定值 ${AllocCore.defaultParams().retail}。`};})()
  :{group:'市場溫度',term:'散戶',short:`散戶借錢買股（融資）的熱度。越高代表散戶越積極。${ALLOC_APPROX.retail}`},

 foreign:{group:'市場溫度',term:'外資',short:`外資買賣的方向。越高代表外資越偏向買進。${ALLOC_APPROX.foreign}`,...(typeof AllocCore!=='undefined'&&AllocCore.defaultParams().foreignFx===true?{more:`資料來源：央行「新臺幣/美元 銀行間收盤匯率」（由市場服務每天抓取）。當天抓不到時沿用前一日的 z（可信度會降低），也可在「台股溫度 → 明細 → 進階：計算資料」手動輸入；連前一日都沒有時改用固定值 ${AllocCore.defaultParams().foreign}。`}:{})},

 posIndex:{group:'市場溫度',term:'位階（大盤）',short:'加權指數的 KD 指標 K 值：收盤落在最近兩週最高與最低價之間的哪裡，再和前幾天平滑。越高代表近期漲得越多。',...(typeof AllocCore!=='undefined'?(()=>{const p=AllocCore.defaultParams();return {more:`K ＝ 前一日 K × 2/3 ＋ 今日 RSV × 1/3；RSV ＝（今日收盤 − ${p.kdDays} 日最低價）÷（${p.kdDays} 日最高價 − ${p.kdDays} 日最低價）× 100，最高／最低用盤中價，${p.kdDays} 日含今天，限制在 0–100。資料用證交所「發行量加權股價指數歷史資料」；抓不到最高／最低價時改用收盤價（備援，誤差較大：${AllocCore.kdBackupError()}）。`};})():{})},
 social:{group:'市場溫度',term:'社交',short:`市場整體的恐慌或樂觀程度。${ALLOC_APPROX.social}`},

 volume:{group:'市場溫度',term:'量能',short:'今天成交量跟最近一個月平均比，熱不熱絡。越高代表交易越熱。',...(typeof AllocCore!=='undefined'?(()=>{const p=AllocCore.defaultParams();return {more:`${p.volK} ×（當日成交金額 ÷ 前 ${p.volDays} 日平均成交金額）${p.volC<0?'−':'＋'} ${Math.abs(p.volC)}，限制在 0–100。`};})():{})},
 source:{group:'市場溫度',term:'資料／近似／固定／手動',short:'儀表名稱下的小標籤說明數字來源：沒有標籤＝資料（用市場資料算出）；「近似」＝用其他項目換算的暫時公式（弧線是虛線）；「固定」＝資料抓不到，暫用固定值（儀表變灰）；「沿用」＝今天的資料抓不到，沿用前一日的算法結果（儀表變灰）；「備援」＝位階抓不到指數最高／最低價，改用收盤價計算（儀表變灰）；「手動」＝自己輸入的值。固定、沿用、備援都是備援值，越多溫度越不準，可信度也會降低。'},

 riskTemp:{group:'市場溫度',term:'風控溫度',short:'另一套估台股熱度的舊算法，用四項指標（大盤位階、外資、融資、成交量）。目前只用來對照台股溫度準不準，持股建議不看它，所以新裝置預設隱藏（設定 → 市場與報價 → 進階可以打開）。'},
 longStyle:{group:'持股建議',term:'長期投入（風格）',short:'依你自己的級距表決定持股比例，通常設在比較高的水準，溫度只做小幅調整：冷的時候加碼，熱的時候暫停加碼。適合打算長期持有、很少出場的人。'},
 balanceStyle:{group:'持股建議',term:'溫度調節（風格）',short:'持股比例跟著溫度大幅調整（約 50–100%）：冷的時候多買，熱的時候賣一部分換回現金。操作次數比較多，也比較依賴溫度準不準。'},
 band:{group:'持股建議',term:'建議區間',short:'建議的持股比例範圍。在區間內就不用動；低於下緣才建議加碼，而且只加到下緣。'},
 currentRatio:{group:'持股建議',term:'目前持股比例',short:'股票市值 ÷（股票市值＋計入的現金）。債券算在股票裡，貸款不算。'},
 countedCash:{group:'持股建議',term:'計入現金',short:'只算你勾選的現金帳戶。生活費、緊急預備金這類不打算拿來投資的錢，不要勾。'},
 cashFloor:{group:'持股建議',term:'安全金',short:'加碼後至少要留下的現金（例如緊急預備金）。建議金額不會讓現金低於這條線，它也會限制持股最高能到多少。',more:'舊稱「禁買令」。可以用「每月生活費 × 6 個月」當參考。'},
 maxReach:{group:'持股建議',term:'可達上限',short:'保留安全金之後，持股比例最多只能到這裡。建議區間超過這條線的部分達不到。'},
 pace:{group:'持股建議',term:'分月補齊',short:'長期投入不建議一次補足差距。便宜（低溫、偏冷）時約 6 個月補齊，中性約 12 個月，偏熱以上不額外加碼；會先把每月定期定額算進去。月數可在設定調整。',more:'估算時假設定期定額用每月新進的錢，不動計入的現金；額外加碼只用安全金以上的現金。股價變動會讓實際月數不同。'},
 income:{group:'持股建議',term:'每月有固定收入嗎',short:'有固定收入（薪水等）的人，現金會自己補回來；沒有固定收入（靠存款、退休金）的人，生活費會一直扣，所以安全金要留多一點、加碼要慢一點。選了之後會帶出不同的預設，之後都能改。'},
 trust:{group:'持股建議',term:'可信度',short:'台股溫度有多可靠。高：公式回測的平均差在 2 以內，而且沒有項目因為抓不到資料而改用備援值（固定值或沿用前一日）；中：平均差在 4 以內，或還沒有回測；低：有項目缺資料、資料超過 5 天沒更新，或平均差超過 4。'},
 stability:{group:'持股建議',term:'穩定度',short:'把台股溫度可能的誤差算進去後，建議會不會變。誤差用公式回測的平均差換算（溫度誤差約為平均差的 2 倍）；沒有回測時假設 ±8。穩定就照建議；可能會變時可以先觀察一兩天。'},
 adviceDiff:{group:'持股建議',term:'跟上次比',short:'這台裝置每天記一筆建議（溫度、建議區間、目前持股比例、建議金額），和前一筆比較。只存在這台裝置，不會同步。'},
 noMove:{group:'持股建議',term:'不動區',short:'離建議區間的差距不到總資產的 1% 時，不建議為了這點差距買賣，等差距變大再說。'},
 batches:{group:'持股建議',term:'分批買進',short:'加碼金額達要投資現金的一成時，建議分 3 次買進，不必一次到位。每在「操作紀錄」記一筆買進就算完成一批；這個進度只存在這台裝置。'},
 runway:{group:'持股建議',term:'現金可支應幾個月',short:'所有現金帳戶（包含沒計入的）÷ 每月淨支出（投資計畫的固定支出與貸款，扣掉固定收入）。只是粗估，沒算到臨時開銷。'},
 hotAction:{group:'持股建議',term:'高於建議區間時',short:'預設只暫停加碼、不建議賣出：市場熱的時候常常會熱很久，長期持有的人不必急著賣。想要提示減碼，可以在設定 → 市場與報價改成「提示可以減碼」。'},
 addAmount:{group:'持股建議',term:'可加碼金額',short:'把持股比例補到建議區間下緣需要的金額，已扣掉安全金。可以分幾次買，不必一次到位。'},
 readonlyCode:{group:'連線',term:'唯讀連線碼',short:'別人分享的連線碼，只能讀大盤資料，用來看溫度與持股建議。你的持倉只在自己的裝置計算，不會送出去。'},
 deviceCode:{group:'連線',term:'連接我的其他裝置',short:'只用在自己的電腦與手機之間同步，裡面含可以讀寫資料的驗證碼，不要給別人。'}
};
const tipEsc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function tipHtml(key,extra){
 const g=GLOSSARY[key];if(!g)return '';
 return `<button type="button" class="tip-btn" data-tip="${key}" aria-label="說明：${tipEsc(g.term)}" aria-expanded="false"${extra?` data-tip-extra="${tipEsc(extra)}"`:''}>ⓘ</button>`;
}
// 2026-12-11 介面精簡: the label itself opens the bubble (no separate ⓘ) — for short chips such as 「溫度調節」「可信度 中」.
function tipChip(key,label,o={}){
 const g=GLOSSARY[key];if(!g)return label;
 return `<button type="button" class="tip-btn tip-chip${o.cls?' '+o.cls:''}" data-tip="${key}" aria-expanded="false"${o.aria?` aria-label="${tipEsc(o.aria)}"`:''}${o.extra?` data-tip-extra="${tipEsc(o.extra)}"`:''}>${label}</button>`;
}
let tipOpen=null,tipPinned=false,tipHoverTimer=0;
function tipBubble(){
 let b=document.getElementById('tipBubble');
 if(!b){b=document.createElement('div');b.id='tipBubble';b.className='tip-bubble';b.setAttribute('role','tooltip');b.hidden=true;document.body.appendChild(b);}
 return b;
}
function showTip(btn,pinned){
 const g=GLOSSARY[btn.dataset.tip];if(!g)return;
 if(tipOpen&&tipOpen!==btn)tipOpen.setAttribute('aria-expanded','false');
 const b=tipBubble(),extra=btn.dataset.tipExtra||'';
 b.innerHTML=`<b>${tipEsc(g.term)}</b><p>${tipEsc(g.short)}${extra?' '+extra:''}</p>${g.more?`<details><summary>進階：怎麼算</summary><p>${tipEsc(g.more)}</p></details>`:''}`;
 b.hidden=false;tipOpen=btn;tipPinned=!!pinned;btn.setAttribute('aria-expanded','true');
 const r=btn.getBoundingClientRect(),w=Math.min(300,innerWidth-24);b.style.width=w+'px';
 const left=Math.max(12,Math.min(innerWidth-w-12,r.left+r.width/2-w/2));
 b.style.left=left+'px';
 const below=r.bottom+8,h=b.offsetHeight;
 b.style.top=(below+h>innerHeight-8&&r.top-h-8>8?r.top-h-8:below)+'px';
}
function hideTip(){if(!tipOpen)return;tipOpen.setAttribute('aria-expanded','false');tipOpen=null;tipPinned=false;const b=document.getElementById('tipBubble');if(b)b.hidden=true;}
document.addEventListener('click',e=>{
 const btn=e.target.closest&&e.target.closest('.tip-btn');
 if(btn){e.preventDefault();e.stopPropagation();if(tipOpen===btn&&tipPinned)hideTip();else showTip(btn,true);return;}
 if(tipOpen&&!(e.target.closest&&e.target.closest('#tipBubble')))hideTip();
});
const tipHover=typeof matchMedia==='function'&&matchMedia('(hover:hover)').matches;
document.addEventListener('mouseover',e=>{
 if(!tipHover)return;
 if(e.target.closest&&e.target.closest('#tipBubble')){clearTimeout(tipHoverTimer);return;}
 const btn=e.target.closest&&e.target.closest('.tip-btn');
 if(btn&&!tipPinned){clearTimeout(tipHoverTimer);showTip(btn,false);}
});
document.addEventListener('mouseout',e=>{
 if(!tipHover||tipPinned||!tipOpen)return;const to=e.relatedTarget;
 if(to&&to.closest&&(to.closest('.tip-btn')===tipOpen||to.closest('#tipBubble')))return;
 clearTimeout(tipHoverTimer);tipHoverTimer=setTimeout(()=>{if(!tipPinned)hideTip();},150);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&tipOpen){const b=tipOpen;hideTip();b.focus();}});
addEventListener('scroll',()=>{if(tipOpen)hideTip();},{passive:true});
addEventListener('resize',()=>{if(tipOpen)hideTip();});
// 設定 → 說明：名詞小辭典
const GLOSSARY_ICON={'持倉':'wallet','市場溫度':'thermo','持股建議':'sliders','連線':'link'};
function glossaryHtml(){
 // 2026-12-11 設定頁改版：搜尋框＋每組一列，點開看名詞。
 return `<section class="glossary"><div class="glossary-head"><h3>名詞小辭典</h3><span class="set-chip">＝畫面上的 ⓘ</span><label class="glossary-search">${icon('search')}<input type="search" id="glossaryQ" placeholder="搜尋名詞" aria-label="搜尋名詞" oninput="filterGlossary(this.value)"></label></div><div class="set-rows">${GLOSSARY_GROUPS.map(gr=>{const items=Object.values(GLOSSARY).filter(g=>g.group===gr);return `<details class="set-row glossary-group"><summary>${icon(GLOSSARY_ICON[gr]||'book')}<span class="set-row-name">${gr}</span><span class="set-row-val">${items.length} 個</span>${icon('chevron','set-row-ch')}</summary><div class="set-row-body"><dl>${items.map(g=>`<div><dt>${tipEsc(g.term)}</dt><dd>${tipEsc(g.short)}${g.more?`<small>${tipEsc(g.more)}</small>`:''}</dd></div>`).join('')}</dl></div></details>`;}).join('')}</div><p class="muted glossary-none" hidden>找不到這個名詞。</p></section>`;
}
function filterGlossary(q){
 q=String(q||'').trim().toLowerCase();let any=false;
 document.querySelectorAll('.glossary-group').forEach(d=>{
  let n=0;d.querySelectorAll('dl>div').forEach(x=>{const hit=!q||x.textContent.toLowerCase().includes(q);x.hidden=!hit;if(hit)n++;});
  d.hidden=!!q&&!n;d.open=!!q&&n>0;if(n)any=true;
 });
 const none=document.querySelector('.glossary-none');if(none)none.hidden=!q||any;
}
// Header ⓘ in static HTML (holdings table) are filled once this file loads.
document.querySelectorAll('.th-tip[data-tip-key]').forEach(el=>{el.innerHTML=tipHtml(el.dataset.tipKey);});
// The holdings summary is first drawn before this file loads; draw it again so its ⓘ appear.
if(typeof renderKPI==='function')try{renderKPI();}catch{}
// usTemp (2026-12-10): the US tile is reference only.
GLOSSARY.usTemp={group:'市場溫度',term:'美股溫度',short:'用美股指數（例如 VOO）的位階和 VIX 估出來的美股熱度，只供參考，不影響台股溫度與持股建議。美股指數選一個就好。'};
