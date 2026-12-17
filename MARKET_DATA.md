# 市場觀測（P1–P3）資料與行為

- `market-core.js`：預設門檻、設定驗證、觀察清單推導、位階／乖離／標籤計算。node 與瀏覽器共用。
- `market.js`：「市場」分頁、設定頁「市場資料」面板、服務連線與本機快取。
- `market-service/Code.gs`：獨立 Apps Script 服務，排程抓歷史價格，寫入 Drive「StockTracker Market/market.json」。
- `build-cloud.cjs`：兩個新模組納入版本指紋；服務程式放進 `setup-assets.js` 供設定頁複製。

## 資料

備份與同步新增 `market`（只有設定，不含行情、網址或驗證碼）：

- `version: 1`、`indexCode`、`extraWatch`
- `position`：`lookback`（120–500）、`bands`（4 個遞增門檻）
- `labels`：`valueMaxPosition`、`heatMinPosition`、`heatMinReturn20`、`heatMinVolRatio`、`valueMaxPremium`、`premiumWarn`
- `rebalance`：`base: 'total'`、`cashFloor`（禁買令金額；新資料預設 0，2026-12-03 前存的設定沿用 500,000）、`cashFloorCurrency`、`cashIds`（計入再平衡的現金部位 `_id`；`null`＝全部）
- `temperature`：`weights`（index／foreign／margin／volume）、`window`、`minWindow`、`steps`（溫度級距，見下方「介面」）
- `us`：`indexCode`、`vixCode`（P3 美股溫度，空字串＝不顯示）

沒有 `market` 的資料（新使用者、市場模組之前的備份）使用中性預設；已有 `market` 的資料，缺的欄位用當時的預設（500,000、不對稱級距）補，存過的值不變。本機存的設定無效時改用預設值，頁面不中斷。匯入無效設定會被拒絕。

只存在此瀏覽器的 localStorage：

- `portfolio_market_connection`：服務網址與驗證碼
- `portfolio_market_cache`：最近一次讀到的 market.json
- `portfolio_market_watch_sig`：上次送出的觀察清單指紋

## 行為

- 觀察清單：所有持倉（排除現金、貸款與股數為 0），加上大盤代號與自選代號，同代號只列一次。幣別匯率大於 1.5 視為美股；含 `^`、`=`、`.` 的代號原樣查詢。
- 開啟市場分頁先顯示快取；距離上次讀取超過 1 小時才自動讀取服務。
- 觀察清單變動時先送 `setWatchlist`；有尚未快取的代號就請服務立即 `refresh`。
- 位階＝收盤價在近 `lookback` 日高低區間的位置。少於 120 日顯示「資料不足」。區間高低相同時為 50。
- 標籤可同時成立：價值區（位階低於門檻，有折溢價時另需不高於門檻）；升溫區（位階高於門檻，或 20 日漲幅與量比同時超過門檻）；溢價。P1 沒有折溢價資料來源，所以不會出現溢價標籤。
- 服務更新超過 4 天顯示「資料過期」。個別代號抓取失敗時保留舊資料並標示。

## 服務

- 驗證：指令碼屬性 `MARKET_TOKEN`（64 字元）。觀察清單存在指令碼屬性 `MARKET_WATCHLIST`，不寫入程式。
- 方法：`info`、`setWatchlist`、`getMarket`、`refresh`、`importMarket`。
- 來源：Yahoo Finance chart API（非官方，2 年日線，優先使用還原權值價）。台股先試 `.TW` 再試 `.TWO`；都失敗時，上市標的改用證交所個股日成交資料（每次最多 3 檔，首次約 13 個月）。
- 每檔保留最多 320 個交易日；不在清單內的代號保留 30 天後刪除。
- `installTriggers()` 建立每天 07:00 與 21:30 兩次排程（依 Apps Script 專案時區；07:00 補美股收盤，21:30 在證交所公布融資後），並立即更新一次。重新執行只會取代舊排程，不會重複。
- 更新後版本：`refresh` 回應另有 `marketErrors`、`marketPending`。

## 大盤資料（P2 風控溫度）

`market.json` 新增 `market`（全市場公開資料，不含個人資訊）：

| 欄位 | 內容 | 來源 | 單位 |
|---|---|---|---|
| `volume` | 集中市場成交金額 | 證交所 FMTQIK（每月一次請求） | 元 |
| `foreignNet` | 外資現貨買賣超（「外資」開頭各列加總） | 證交所 BFI82U（每日一次請求） | 元 |
| `margin` | 融資餘額（融資金額今日餘額，只有上市） | 證交所 MI_MARGN（每日一次請求） | 千元 |
| `foreignFutOI` | 外資台指期多空未平倉口數淨額 | 期交所 futContractsDateDown（區間一次 CSV，Big5） | 口 |

- 每個序列為 `[[YYYY-MM-DD, 數值], ...]`，保留最近 320 個交易日；回補範圍為今天往前 430 天。
- 另有 `pending`（尚未補齊的過去交易日數）、`errors`、`checkedEmpty`（已確認沒有資料的日期，不再重抓）、`updatedAt`。
- 對證交所保守：請求間隔 3.5 秒、每天最多 150 次（指令碼屬性 `TWSE_DAY_COUNT`）；遇到非 JSON 或非 200（例如 HTTP 307）就暫停 3 小時（`TWSE_BLOCKED_UNTIL`），期間不再請求證交所。期交所只有一次區間請求，不受影響。
- 網路請求在鎖外進行，只有合併寫檔時上鎖，抓資料期間 `getMarket` 不會被卡住。指令碼屬性 `MARKET_FETCHING` 防止兩個抓取同時進行（超過 6 分鐘視為過期）。
- 首次回補：**建議用 `work/seed-market.cjs` 從本機上傳**（方法 `importMarket`，每個序列最多 600 筆，依日期合併），讓服務不必從 Google 伺服器向證交所補一年資料。沒上傳時，還有過去交易日沒補齊且未被拒絕，會建立每 10 分鐘一次的 `backfillMarket`（每次最多約 4.5 分鐘），補齊或被拒絕時自動刪除。指令碼屬性 `MARKET_VOL_MONTHS` 記錄已抓過的月份。
- 網頁按「立即重新抓取」時，大盤資料最多只抓 20 秒，其餘交給排程。
- 當天的外資與融資資料在傍晚到晚上才公布，不計入 `pending`，由當天 21:30 或隔天 07:00 的排程補上。

## 驗證

`tests/market.test.cjs`（含溫度、級距、再平衡）、`tests/market-server.test.cjs`（模擬 Yahoo／證交所／期交所／Drive，含大盤資料解析、限流、回補排程）、`tests/market.browser.cjs`（連線、清單、首次抓取、快取、門檻、備份匯入、1440／768／390 版面）。尚未對真實 Yahoo／證交所端點與使用者的 Google 部署做端到端驗證。

## 觀察標的管理（2026-12）

設定 `market` 新增（進備份與同步）：

| 欄位 | 內容 |
|---|---|
| `watch` | 自選標的 `[{code,name,group,hidden,addedAt}]`，最多 40 檔，代號不可重複 |
| `holdingView` | 持倉與大盤的顯示覆寫 `{代號:{group?,hidden?}}`，只存使用者改過的 |
| `groups` | 使用者自訂分組的順序（最多 20 組，名稱 1–20 字） |
| `extraWatch` | 由 `watch` 自動產生（＝自選代號），讓舊版頁面照常運作 |

- **持倉**自動納入、不能移除；預設分組＝持倉類別（`cls`），手動移組後寫入 `holdingView`，之後換類別也不會被搬回；「恢復自動分組」會清掉覆寫。大盤預設分組「大盤」，自選預設「自選」。
- **隱藏 ≠ 移除**：隱藏只是市場分頁不顯示、不計入檔數，服務照常抓資料；移除自選才會在下次「讀取最新資料」時從服務清單拿掉（服務 30 天後刪資料）。
- 分組顯示順序：依持倉類別自動產生的分組 → 使用者分組（`groups` 順序）→ 其他使用中的分組（例如大盤、自選）。刪除分組時，自選回到「自選」、持倉回到自動分組。
- 相容：舊資料只有 `extraWatch` 時轉成 `watch`（分組「自選」）；舊版頁面在 `extraWatch` 加的代號會併入 `watch`（舊頁面的移除不會反映）。
- 介面：市場分頁「觀察標的」卡片——分組切換、＋ 新增標的、管理分組、每列 ⋯（分組、隱藏、改名稱、從自選移除）、顯示已隱藏。設定頁不再有「自選觀察代號」欄位。
- 純函式：`MarketCore.addWatch`、`removeWatch`、`renameWatch`、`setItemGroup`、`setItemHidden`、`addGroup`、`renameGroup`、`deleteGroup`、`moveGroup`、`groupOf`、`isHidden`、`groupOrder`（都回傳新設定，不改原物件）。

## 介面（P2–P3，2026-12）

市場分頁的版面在 2026-12-09 改成「溫度｜標的」兩個檢視，見下方「版面（2026-12-09）」；本節描述各區塊的內容。

**工具列**：價格更新時間、大盤資料日期、過期／失敗標籤；「讀取最新資料」與 ⋯（請服務重新抓取、市場資料設定）。

**風控溫度卡**
- 溫度 0–100、級距與模式（偏冷・可加碼／正常／過熱・暫停加碼）、刻度條；「四項指標」展開看各子分數與實際權重。缺項時權重分給其他項並標示。
- 新資料的預設級距（2026-12-03 起，中性）：≤20 → 90–100%（加碼）；20–40 → 80–90%；40–60 → 70–80%；60–80 → 60–70%；>80 → 50–60%（暫停加碼）。
- 2026-12-03 前存的設定沿用不對稱級距（長期投入、很少出場）：≤30 → 90–100%（加碼）；30–60 → 85–95%；60–80 → 80–95%；>80 → 80–90%（暫停加碼）。「恢復預設」會改成新的中性預設。
- 用語：區間與門檻都是「依設定」，介面不寫「建議持股」；計算說明註明不是投資建議。
- 再平衡試算：持股比例＝股票市值 ÷（股票市值＋計入的現金）。債券類持倉算在股票市值內（使用者 12/03 確認不分開），貸款不計。
- `cashIds` 由卡片底部「計入的現金帳戶」勾選；新增現金帳戶在 `cashIds` 為陣列時預設不計入。
- 禁買令 `cashFloor` 只限制可動用加碼金額，不影響比例；建議減碼不受限制。
- 遷移：P2 第一版存進備份的舊級距（20/40/60/80/100 對稱）視為未自訂，改用不對稱級距；`rebalance` 沒有 `cashIds` 且 `cashFloor` 為 0 時視為舊預設，改成 500,000。這兩段只作用在已有 `market` 的資料；新資料存檔後一定帶 `cashIds`，不會被遷移。

**分組熱力圖（P3）**
- 每組一區，組別順序＝觀察標的的分組順序（`MarketCore.groupOrder`），隱藏的標的不列入。
- 格子顏色＝位階分級（低檔綠 → 過熱紅，沿用 `position.bands`）；沒有資料的格子為灰框。
- 組別標題：檔數、分組位階（以持有市值加權；組內沒有持有就取平均）、權重（占所有非現金、非貸款持倉市值的比例）。
- 格子大小可切換「依權重／等大」，存在本機 `portfolio_market_heat_size`（不同步）。點格子會切到「全部」並在清單中標示該檔。
- 純函式：`MarketCore.heatmap(rows, live, order)`。

**美股溫度（P3）**
- 只在設定了 `us.indexCode` 或 `us.vixCode` 時出現（溫度總覽的第三格），只有溫度，不另列標的。
- 美股溫度＝指數位階 × 60%＋（100 − VIX 近 `temperature.window` 日百分位）× 40%；缺一項時只用另一項並標示。分級 20／40／60／80：低溫、偏冷、中性、偏熱、過熱。只供參考，不影響台股溫度與再平衡。
- `us` 兩個代號會加入服務觀察清單（分組預設「美股大盤」，列表標示「指數」），服務不需要修改：含 `^` 的代號原樣查 Yahoo。
- 設定在設定頁「市場資料 → 觀察與標籤」。純函式：`MarketCore.usTemperature(cache, settings)`。

**設定頁**：一次顯示一個分類（同步｜報價｜市場資料｜備份｜程式更新），記住上次分類（`sessionStorage`）。市場分類：連線狀態 → 觀察與標籤（大盤、美股指數、VIX 代號、位階與標籤門檻）→ 風控溫度與再平衡（權重、級距表、禁買令）→ 設定教學。

**展示模式**：溫度卡、再平衡、熱力圖中的金額一律遮蓋；百分比、位階、溫度、收盤價照常顯示。

驗證：`tests/market.test.cjs`（含 P3 熱力圖與美股溫度）、`tests/heatmap.browser.cjs`（熱力圖分組、顏色、權重、切換、跳轉；美股溫度設定（不重複列標的）；390 版面）。

## 持倉頁位階小點（2026-12-03）

- 持倉表代碼旁的小圓點，顏色同熱力圖（位階分級）；滑過顯示「位階 n・分級」。點一下切到市場分頁並標示該列，不會打開持倉詳情。
- 沒有市場快取、歷史不滿 120 日、現金與貸款不顯示；讀取最新資料後自動更新。展示模式不影響（位階不是金額）。
- 程式：`market.js` 的 `marketDotHtml`、`openMarketRow`、`refreshHoldingDots`；`interface.js` 持倉列呼叫。測試：`tests/family.browser.cjs`。

## 報價（getQuotes，2026-12-03）

- 方法：`{token, method:'getQuotes'}`，回傳格式與舊報價服務相同：`{ok, prices:{code:{price,fx}}, fxUSD, updated}`，另加 `source:'googlefinance'`、`fallback`（改用收盤價的代號）、`missing`（抓不到的代號）。
- 來源：服務在 `StockTracker Market` 資料夾建一張 Google 試算表「StockTracker Market Quotes」（ID 存在 Script Property `MARKET_QUOTE_SHEET_ID`），每個觀察代號一列 `GOOGLEFINANCE("TPE:代號","price")` 或 `GOOGLEFINANCE("代號","price")`，第一列是 `CURRENCY:USDTWD`。指數（`RAW`）不報價。
- 只在觀察清單變動時重寫試算表（`MARKET_QUOTE_SIG`）；剛重寫時公式還在算，等 4 秒再讀一次。
- 公式抓不到的代號：先用 Yahoo `meta.regularMarketPrice`（未還原的最新價，`.TW` 再 `.TWO`），再用證交所當月日成交最後一筆收盤（每次最多 3 檔）；這些價格帶 `close:true`、`date`、`source`。**不會**拿歷史資料裡的還原權值價當現價。
- 前端：`設定 → 報價 → 設定報價連線` 勾選「使用市場資料服務的報價」，選擇存在這台裝置（`portfolio_quote_source`）。要求報價前先送觀察清單（`syncMarketWatchlist`，沒變就不送）。更新後若有收盤價或抓不到的代號，以提示列出；抓不到的保留舊價。
- 權限：服務多用到 Google 試算表；更新 Code.gs 後要在編輯器執行一次 `installTriggers` 完成授權，再「管理部署 → 新版本」。

## 唯讀連線碼（2026-12-03）

- **用途**：唯讀使用者不用自己部署，就能看大盤風控溫度與「依自己持倉算」的建議持股比例。規劃與決策見專案文件 `claude/market-guest-plan.md`。
- **服務端**（`market-service/Code.gs`）：
  - 指令碼屬性 `MARKET_GUEST_TOKEN`（64 位十六進位），由擁有者的網頁呼叫 `guestToken`（沒有就產生）或 `rotateGuestToken`（換一組，舊碼立即失效）建立，不要手動貼。
  - 擁有者驗證碼的 `info` 回傳 `role:'owner'`；唯讀碼的請求走 `guestRequest_`，只接受：
    - `info` → `role:'guest'`
    - `getMarket` → 只有 `market`（大盤序列）、`updatedAt`、以及 `shared` 角色（`tw`／`us`／`vix`）那幾檔的歷史；`watchlist`、其他 `history`、`errors` 一律不給。
    - `getQuotes` → 請求帶自己的 `items`（最多 30 檔，TW／US），服務即時向 Yahoo 查價（匯率用 `TWD=X`），不寫試算表、不寫任何屬性。
  - 其他操作（`setWatchlist`、`refresh`、`importMarket`、`guestToken`、`rotateGuestToken`）一律拒絕。
  - `setWatchlist` 的項目可帶 `role`（只接受 `tw`／`us`／`vix`）；擁有者網頁只替大盤代號、美股指數、VIX 標上，持倉永遠不標。
- **網頁**（`market.js`、`connect-code.js`）：
  - 連線時依 `info.role` 存 `marketConnection.role='guest'`；唯讀模式不送觀察清單、不 `refresh`，大盤與美股代號自動改用服務給的 `shared`（`applyGuestShared`）。
  - 市場頁只顯示工具列、風控溫度（含再平衡試算）、美股溫度與一行說明；不顯示熱力圖、觀察標的、位階小點、「更多操作」。
  - 設定 → 市場資料：唯讀使用者看到「已用唯讀連線碼連接」與風控溫度設定（含禁買令說明）；擁有者多一塊「分享唯讀連線碼」（`openFamilyShare`）。
  - 連線碼格式 `STG1.<市場部署 ID>.<唯讀碼 base64url>`；`ConnectCode.decode` 回傳 `family:true`，確認視窗改用唯讀連線文字。唯讀使用者的裝置沒有其他報價來源時，自動改用「市場資料服務的報價」（`enableMarketQuotesIfNone`）。
- **測試**：`tests/market-guest.test.cjs`（服務端權限與過濾）、`tests/market-guest.browser.cjs`（擁有者產碼與換碼、對方掃碼後的畫面與請求）、`tests/connect-code.test.cjs`（STG1）。

## 版面（2026-12-09）

- **工具列**最前面是「溫度｜標的」切換（`marketView`，存本機 `portfolio_market_view`，預設溫度）。唯讀模式沒有切換，只看溫度。
- **溫度**（2026-12-09 晚改版，「A＋B」）：監測與操作分成兩張平面的卡，包在 `.market-temp-grid`；視窗 1200px 以上左右並排（左 1.35、右 1），以下上下排。擁有者與唯讀使用者同一套版面。
  - 「市場溫度」卡（`market-temp-card market-overview`）：底線分頁「持股溫度｜風控溫度（對照）｜美股溫度」（美股有設定才出現；`marketOverview`，存本機 `portfolio_market_overview`，預設持股溫度），分頁下方直接是細節，不再加框。卡片右上的設定圖示依目前分頁開對應設定。
  - 持股溫度細節：環形（中間顯示建議持股與溫度平均，不再顯示 app 級距，避免和再平衡區間混淆）、五個儀表、計算資料與校準紀錄兩條展開列。
  - 「再平衡」卡（`market-rebal-card`）：最上面是建議（最大字）與「長期投入｜再平衡」切換，再來是依據小字、比例條、四個數字、計入的現金帳戶；右上設定圖示開「再平衡與溫度」設定。
- **標的**：一張「觀察標的」卡，可切換熱力圖／清單（`marketItemsView`，存本機 `portfolio_market_items_view`，預設熱力圖）。點熱力圖格子、按「＋ 新增標的」或「管理分組」會切到清單。
  - 大盤、美股指數與 VIX 只用在溫度，不列在熱力圖與清單（服務的觀察清單照送）。
  - 清單一列一行：代號＋名稱（只有自選、已隱藏、證交所資料才加標記）｜位階條＋分級｜MA100、MA200｜標籤｜收盤（≥100 取 1 位、<100 取 2 位；資料日期和多數不同時才顯示）｜⋯。手機兩行，MA100 照常顯示。
  - 位階、熱力圖顏色、權重等說明收進標題旁的 ⓘ。
- 持倉頁的位階小點會切到「標的」清單並標示該列。
- 測試：`tests/market.browser.cjs`（兩個檢視、預設持股溫度）、`tests/heatmap.browser.cjs`（指數不列為標的、美股格子、記住檢視）、`tests/market-guest.browser.cjs`（唯讀使用者沒有切換）。

## 再平衡改看持股溫度（2026-12-09 晚）

- 再平衡不再看風控溫度；風控溫度格子保留「只供對照」（分級顯示低溫／偏冷／中性／偏熱／過熱），等校準穩定（持股誤差 ±4 內）再拿掉。
- **平滑**：取持股溫度（五項平均）近 `rebalance.smoothDays` 個交易日的平均（預設 5，1–20）；每天各自用當天資料計算，手動值只算在它的日期。網頁函式 `allocSmoothed()`。
- **風格** `rebalance.style`：
  - `long` 長期投入：用自己的級距表（`temperature.steps`）查平滑後的溫度，提示模式（可加碼／正常／暫停加碼）照級距表。
  - `balance` 再平衡：目標＝100 − 平滑溫度 ÷ 2，上下各 `rebalance.tolerance`%（預設 5，0–25）。
  - 新資料預設 `balance`；12/09 前存的設定沒有 `style`，擁有者用 `long`、唯讀連線碼的裝置用 `balance`（`rebalanceStyle()`）。舊設定也不會被補上 `smoothDays`／`tolerance`，執行時用預設值。
- 再平衡試算標題右側切換兩種風格（存進設定、跟著同步）；設定頁「再平衡與溫度」可調風格、平滑天數、容忍度、禁買令與長期投入的級距表；風控權重與回看天數改列為「只供對照」。
- 持股溫度資料不足時，仍顯示目前持股比例與現金，但沒有建議區間。
- 純函式：`MarketCore.rebalanceBand(temp, settings, style)`、`AllocCore.smooth`、`AllocCore.tempOf`。
- 獵殺協議（未實作）之後要接的是持股溫度，冷端門檻屆時重新定。

## 持股溫度（2026-12-09）

依外部 app 的持股建議讀數反推的近似公式（逆向工程版 v1，目標持股誤差 ±4 個百分點）。規劃見專案文件 `claude/allocation-temperature-plan.md`。

- `allocation-core.js`：純函式（node 與瀏覽器共用）；`allocation.js`：溫度總覽裡的持股溫度細節（`allocDetailHtml`）與設定頁區塊。載入順序：`market-core` → `alloc-core`；`market` → `alloc`。
- **第一層**：持股% ＝ 100 − 五項溫度平均 ÷ 2（等權重，溫度 0–100，持股 50–100%）。級距（溫度 ≤30｜85–100、≤60｜70–85、≤80｜60–70、≤100｜50–60）就是公式的邊界，只用來顯示所在區段（`AllocCore.BANDS`）。
- **第二層**（每項結果限制在 0–100；目前的算式，2026-12-17 晚更新，係數都在 `allocation-core.js` 的 `MODEL`）：
  - 位階＝`posA`＋`posB` ×（今日收盤 − 近 `posDays` 日最低收盤）÷（近 `posDays` 日最高收盤 − 近 `posDays` 日最低收盤），`posDays` 日含今日；預設 9.85、77.74、13；最高＝最低時區間位置以 0.5 計算。（沿革：12-09 高低區間 → 12-10 改 z 分數 `55.7 + 29.4 × z` → 12-17 回到高低區間、新係數。）
  - 量能＝`volK` ×（當日成交金額 ÷ 前 `volDays` 個交易日平均，不含當日）＋`volC`，預設 87.6、20、−20.3（12-17 改；12-10 為 107.6、−31.0；更早 76、−3.5、含當日）。成交金額用證交所 FMTQIK（含 ETF 等）。
  - 散戶＝CNN 恐懼與貪婪指數：台灣日期 D 用 D 之前最近一個美股收盤值，0–100 直接當溫度；抓不到（或最近一筆超過 7 天）時用固定值 `retail` 33（12-15 起）。
  - 外資（暫定）＝`foreignFxA`＋`foreignFxB` × z，z＝（今日新台幣兌美元收盤 − 近 `fxDays` 日平均）÷ 近 `fxDays` 日母體標準差，含今日；預設 37.3、14.7、11。匯率＝央行「新臺幣/美元 銀行間收盤匯率」（`market.usdTwd`）；當天抓不到時沿用前一個營業日的 z（最多 7 天前），再沒有才用固定值 `foreign` 38（12-17 起；取代 12-11 的 `64.3 − 0.385 × 位階`，該近似在 12/17 大漲日誤差 20 分，已停用）。
  - 社交＝`socialPosK` × 位階 ＋ `socialPosC`，預設 0.751、−0.6（12-11 起）；位階算不出來時用 `socialFixed` 46。
  - 以下 VIX、風控百分位的社交／散戶／外資規則是 12-09 的舊規則，只在上面的開關關掉時使用（`socialPosK/C` null、`retailFng` false、`foreignFx` false）。
  - 舊存檔的參數若還是舊預設（位階 14 日；量能 76、−3.5）會自動換成新預設；自己調過的值保留。資料格式仍是 `version:1`。
  - 校準紀錄：「快速貼上」一行 `MM/DD HH:MM 散戶/外資/位階/社交/量能 → 持股` 填表（日期有收盤資料時計算日期會切過去，新增後還原）；「用目前公式重算」用目前算法重算每筆的工具值，app 讀數不變，那天缺資料的保留原值。
  - 社交＝`socialA` − `socialB` × VIX；a、b 都留空＝未校準，用 `socialFixed`。VIX 取計算日期之前最近一個美股收盤（美股 D 日在台灣 D+1 清晨才收盤）。
  - 散戶、外資：校準後＝a ＋ b × 風控溫度的子分數百分位（散戶用融資 20 日變化，外資用外資現貨＋期貨），參數 `retailA/B`、`foreignA/B`；沒校準或缺資料時用固定值 `retail`、`foreign`。原始百分位由網頁 `allocRawAt(date)` 依當天以前的大盤資料計算，存進校準紀錄的 `inputs.retailRaw`、`foreignRaw`。
  - 預設固定值最早取 2026-12-09 14:05 的讀數（散戶 30.8、外資 51.1、社交 23.8）；目前的備援固定值為散戶 33、外資 38、社交 46。
- **資料來源**（優先順序：手動 → 貼上 → 服務）：加權指數＝`history[indexCode]`；成交金額＝`market.volume`（服務本來就從 FMTQIK 抓）；VIX＝`history[us.vixCode]`。服務不需要修改。唯讀連線碼讀得到這三種資料。
- **貼上證交所資料**：卡片「計算資料」可貼一或多份 FMTQIK 回應（`AllocCore.parseFmtqik`，民國日期、千分位），最多保留 80 天。
- **儲存**：
  - 參數與校準紀錄存在 `market.alloc`（`{version:1, params, log}`），跟著本機儲存、JSON 備份／還原與同步；舊資料沒有 `alloc` 時用預設；不需要升 `SCHEMA`。
  - 貼上的資料、計算日期、手動值只存在這台裝置的 `portfolio_alloc_local`（手動值依資料日期分開，保留最近 10 天）。
- **校準紀錄**（最多 200 筆）：`{at, date, app:{五項, holding}, tool:{五項, holding}, inputs:{close,hi,lo,amount,avg,vix}, note?}`。誤差＝工具 − app。統計：持股平均絕對誤差、最大誤差、超過 ±4 的筆數、各項平均誤差；平均絕對誤差最大的一項標「優先改這項」；持股誤差超過 ±4 的紀錄整列標紅。
- **擬合**：社交、外資、散戶各自在含對應原始值的紀錄 ≥5 筆時，可用最小平方法擬合 a、b（`AllocCore.fit(log, key)`），顯示 R² 與擬合後誤差，按「套用」才寫入。
- 展示模式：新增／刪除紀錄、擬合套用、參數儲存會被擋下（`PRIVACY_GUARDED`）。
- 測試：`tests/allocation.test.cjs`、`tests/allocation.browser.cjs`；`tests/market.browser.cjs` 的頁面順序加入這張卡。

## 安全設定（2026-12-10）

- **原則**：新資料的安全金（舊稱禁買令，欄位 `rebalance.cashFloor`）預設 0、現金預設全部計入；沒確認前不顯示建議金額，避免把生活費也算進去。
- `MarketCore.rebalanceReady(settings)`：`rebalance.setupAt`（`YYYY-MM-DD`，完成設定或在設定頁儲存「持股建議與溫度」時寫入）或 `cashFloor > 0`（這一步出現前就設過的資料）任一成立即可。舊資料 `normalize()` 會補成 50 萬，所以擁有者的裝置不受影響。
- 持股建議卡（`market.js`）：未完成 → `rebal-locked` 提示＋「開始設定（3 步）」；設定流程 `rebalSetup`（草稿只在記憶體）：①要投資的現金 ②安全金（每月生活費 × 3／6／12 個月的試算、「我不保留安全金」、即時顯示持股上限與最多可投入）③風格（問答標出建議、兩種風格用自己的資料預覽）④確認 → `finishRebalSetup()` 一次存 `cashIds`、`cashFloor`、`style`、`setupAt`。
- 完成後：卡片上「已保留安全金 X 萬・修改」（`editRebalFloor`／`saveRebalFloor`，就地編輯）；選 0 時常駐黃字提醒；加碼金額超過可用現金一半時提醒分 3 次以上。
- 展示模式：`startRebalSetup`、`finishRebalSetup`、`editRebalFloor`、`saveRebalFloor` 在 `PRIVACY_GUARDED`。
- 測試：`tests/market.test.cjs`（`rebalanceReady`、`setupAt` 格式）、`tests/safety-setup.browser.cjs`（整個流程、就地修改、重新整理、展示模式、390 寬、舊資料免設定）。

## 持股建議卡第 2 批（2026-12-10）

- **版面**：結論（風格一行＋大標題＋副標）→ 為什麼（溫度、比例條、差距）→ 怎麼做（安全金一行、做法）→ 細節（`<details class="rebal-details">`：金額、現金帳戶、一次補足的金額、「重新設定（3 步）」；開合記在 `rebalDetailsOpen`）。風格切換移出卡片：「改風格」＝`startRebalSetup(3)`；設定頁「持股建議與溫度」最上面也有「重新設定（3 步）」（`rerunRebalSetup`）。
- **長期投入每月節奏**：`MarketCore.pacePlan({stockValue,cash,lo,cashFloor,monthlyDca,months})`；定期定額每月總額＝`monthlyDcaTotal()`（`dca[]` 已開始、`amt`>0，單位 TWD），假設用每月新進的錢（不扣計入現金）。月數 `paceMonths(level)`：低溫、偏冷＝`rebalance.pace.cold`（預設 6）、中性＝`pace.neutral`（12）、偏熱以上 0（不額外加碼）；級距表該段是 `pause` 也不額外加碼。沒有定期定額時給「建成定期定額」（`openPlanAdd()`）。
- **高於區間**：`rebalance.hotAction`（`pause` 預設／`trim`）；`MarketCore.rebalance(...,hotAction)` 在 `pause` 時回 `action:'hot'`（舊呼叫不帶參數仍是 `trim`）。
- **長期投入遲滯**：`MarketCore.stepWithHysteresis(values,steps,2)`，`rebalanceBand(temp,settings,'long',history)` 帶 `allocSmoothedHistory(20)`（近 20 日平滑溫度）；沿用舊區間時 `band.held=true`，畫面寫「剛過分段邊界，先沿用原本的區間」。
- **溫度調節**：預設容忍度 ±6（舊資料沒填照舊 ±5 的存檔值）；離區間邊緣不到 2 個百分點時加註「誤差範圍內，可以先不動」；加碼時「建議分 3 次以上買進」。
- **新預設**：`defaults().temperature.steps` 改 3 段（≤30 → 90–100 加碼、≤70 → 85–95、>70 → 80–90 暫停加碼）；存檔中原封不動的舊 5 段預設由 `normalize()` 換成新預設；擁有者的不對稱表不受影響。
- **風控溫度**：`showRisk`（新資料 `false`；舊存檔沒有這欄 → 顯示；唯讀連線只有明確 `true` 才顯示），`riskVisible()`；設定頁勾選。
- 測試：`tests/market.test.cjs`（遲滯、`hot`、`pacePlan`、舊預設搬移、驗證）、`tests/advice-card.browser.cjs`。

## 第 3 批：新手流程與現金流狀態（2026-12-10）

- **代號預設**：`defaults()` 的 `indexCode='^TWII'`、`us.vixCode='^VIX'`（公開指數，持股溫度需要）；美股指數仍空白（選用）。存檔中的設定不補（`normalize()` 對舊存檔用空白當底）。設定頁用 `codeField()`：輸入框＋一鍵選（^TWII、VOO、QQQ、^VIX、不使用）。美股溫度格只在有美股指數代號時出現（只有 VIX 不算）。
- **市場設定版面**：已連線時依序「我的持股建議」（重新設定、收入狀態、風格、安全金、高於區間時、補齊月數、補生活費提示；`進階` 摺疊：平滑天數、容忍度、風控溫度顯示、級距表、風控權重）→「觀察與標籤」（代號；`進階`：位階與標籤門檻）→「進階：持股溫度參數」（摺疊）→ 連線 → 教學 → 分享唯讀連線碼。摺疊狀態在頁面開著時記在 `marketAdvOpen`；`openMarketSettings(id, adv)` 帶 `adv` 才打開該區塊的進階。唯讀使用者看不到模型參數與風控權重。
- **現金流狀態**：`rebalance.income`（`salary`／`irregular`／`none`）、`MarketCore.INCOME_DEFAULTS`（安全金試算月數 6／12／24；補齊月數 {6,12}／{6,12}／{12,24}）。設定流程第 2 步必答；完成時寫入 `income`，`pace` 若仍是某個預設就換成該收入的預設。`none`：卡片顯示「現金可支應約 N 個月生活費」（所有現金帳戶 ÷ `MarketCore.monthlyNetOutflow(recurring)`）、不推定期定額；`irregular`：定期定額提示加「金額設保守一點」。`rebalance.refillHot`（預設關）：`none`＋偏熱以上＋所有現金低於安全金時提示可從股票補生活費。
- **防呆**：沒勾任何現金帳戶、持倉沒有現金帳戶、安全金不低於計入現金時，卡片「怎麼做」區顯示提示。資料不足時，唯讀使用者看到「分享者的服務還在補資料」，擁有者看到檢查代號／讀取資料。
- **第一次打開**（`guide.js`）：新裝置先出現 `showWelcome()`：貼唯讀連線碼（`welcomeConnect` → `applyConnectCode`）／先看示範（`startTour`）／直接開始記錄。唯讀連線成功（貼上或 QR）後 `afterReadonlyConnect()` 回持倉頁。
- **開始使用清單**：`startItems()`（股票、現金帳戶、市場資料、持股建議設定），顯示在持倉頁 KPI 上方（`#startListHold`）與設定分類上方（`#startListSettings`，精簡版）；全部完成、示範中、展示模式或按「隱藏」（`portfolio_guide.startHidden`，設定 → 說明「重設小提示」會恢復）時不顯示。
- **示範資料**：示範市場快取加 `^TWII`、`^VIX` 歷史；示範時（只在記憶體）補一份已完成的持股建議設定，示範卡片能看到完整建議。
- 測試：`tests/onboarding.browser.cjs`；`guide.browser.cjs` 改成先選「先看示範」。

## 命名與溫度格（2026-12-10 晚）

- 畫面上的「持股溫度」全部改名「**台股溫度**」（程式模組仍叫 `alloc`／`allocation`）。溫度格的大字一律是溫度：台股溫度格＝「49.8 中性・換算持股 75.1%」；美股溫度格加「參考」標記。
- 美股溫度缺資料時直接說怎麼補（擁有者：讀取最新資料或等 07:00／21:30；唯讀使用者：等分享者的服務補上）。
- 美股指數只選一個（VOO 代表大盤、QQQ 偏科技股）；快選按鈕文字不再重複代號。
- 風控溫度新裝置預設隱藏的理由寫進名詞說明（舊算法、只用來對照台股溫度準不準）。

## 第 4 批：可信度（2026-12-10 晚）

- **資料狀態列**（持股建議卡「為什麼」下方，`allocTrust()`＋`MarketCore.trustLevel`）：資料日期與「收盤」、幾天前、5 項中幾項是固定值、最近 10 筆校準的持股平均差、可信度。唯讀使用者只看「可信度 高／中／低・資料日期」。
  - 高：有校準、平均差 ≤2、沒有固定值；中：平均差 ≤4，或還沒有校準紀錄；低：缺項、資料超過 5 天，或平均差 >4。
- **穩定度**：溫度誤差＝校準平均差 × 2（最少 2），沒有紀錄時 ±8。長期投入列出換段的溫度（含 2 點遲滯，`MarketCore.stepBounds`）；溫度調節用 溫度 ± 誤差 重算，列出金額範圍或可能的不同建議。
- **跟上次比**：每台裝置在 `localStorage` 的 `portfolio_advice_log` 每天存一筆 `{d,t,lo,hi,cur,act,kind,amt}`（最多 120 筆，不同步；示範模式不讀不寫），和前一天以前最近一筆比較溫度、區間、建議與同類金額（`MarketCore.adviceUpsert`／`adviceDiff`）。
- **怎麼算（用你的數字）**與**建議歷史小圖**（持股比例線 vs 建議區間帶，最近 90 筆）放在卡片「細節」裡；金額在展示模式會遮。
- 台股溫度缺項的說明改白話並依身分：擁有者「大盤歷史還不夠…先按讀取最新資料；還是不夠可貼證交所資料（進階）」；唯讀使用者「分享者的服務還在補，通常 1–2 天」。

## 版面整理、拿掉校準（2026-12-10 晚；上面「校準紀錄」「擬合」「參數」「資料狀態列」的說明以這節為準）

- **校準與參數不在畫面上**：擁有者私下回測，公式更新時直接改 `allocation-core.js` 最上面的 `MODEL`（公式參數）與 `ACCURACY`（回測筆數、持股平均絕對誤差、是否樣本內）。目前 `MODEL` 固定值：散戶 36、外資 38、社交 46；`ACCURACY`：4 筆、平均差 1.8、最大 2.6、樣本內。
  - 移除：校準紀錄、快速貼上、用目前公式重算、擬合、「優先改這項」、設定頁參數表單。設定頁「台股溫度」只剩一行唯讀說明（唯讀使用者看不到）。
  - 已存的 `market.alloc.params`／`log` 留在資料裡（照樣驗證、同步、備份），畫面一律用 `AllocCore.defaultParams()`。
  - 五個儀表不再是按鈕；手動值、貼上證交所資料收在「進階：計算資料」，只有擁有者看得到。
- **可信度**：誤差來源改為 `ACCURACY.holdingMae`；規則不變（高＝平均差 ≤2 且沒有固定值；中＝≤4 或沒有回測；低＝缺項、資料 >5 天或 >4）。穩定度的溫度誤差＝平均差 × 2（最少 2），沒有回測 ±8；目前 ±4。
- **持股建議卡版面**：① 結論（風格＋改風格、右上「可信度 X・建議穩定／可能會變」徽章、標題、一行補充）② 依據（三小格：台股溫度近 N 日平均、建議區間、目前持股；比例條；一行註記：資料日期、較上次）③ 提醒框（沒有安全金、沒勾現金、安全金上限、接近邊界、安全金限制加碼等，沒有就不出現）④ 怎麼做（按鈕、生活費月數、安全金一行）⑤「細節」展開列，內有分頁「金額｜怎麼算｜歷史｜現金帳戶」（`rebalDetailTab`），一次一頁。
- **市場溫度卡**：放在持股建議卡之後（桌機右邊、手機下面）；分頁格選中有框與底色、未選變淡；大數字只有溫度與分級；切換時才淡入，內容區最小高度固定；缺資料改成提醒框（擁有者有「讀取最新資料」按鈕）；說明收進「這怎麼算」展開列。
- 可點的東西三種樣子：按鈕（改資料的動作）、文字連結（`text-btn link-btn`，底線）、展開列（`summary.disclosure-row`，▸／▾、hover 底色）。

## 單日溫度、圓環搬到持股建議（2026-12-11；上一節的卡片版面以這節為準）

- **台股溫度只有一個值＝今天的單日溫度**：持股建議、市場溫度格、五項儀表、跟上次比都用它。`allocSmoothed()`／`allocSmoothedHistory()` 名稱保留、改成單日（`n:1`）；設定頁的「平滑天數」拿掉，已存的 `rebalance.smoothDays` 留在資料裡不使用。長期投入照樣用近 20 日的單日溫度做 2 點遲滯；溫度調節靠 ±`tolerance`。
- **持股建議卡**：上方一行「風格 ⓘ・可信度 X・建議穩定／可能會變」→ 圓環（`rebalRingHtml`：100 格＝0–100% 持股；亮到目前持股，建議區間綠色，安全金上限一格橘色；中心「目前持股 X%／建議 a–b%」）＋右側結論（標題、補充、「依台股溫度 T（分級）→ 建議 a–b%・差距」、建成定期定額連結、生活費月數）→ 提醒框（區間或建議改變、沒有安全金、沒選現金、安全金上限、接近邊界…）→「我的設定」一列（風格｜投資用現金 N 個帳戶｜安全金，各自打開 3 步設定的那一步）→ 展開列「怎麼算出來的」（五項平均 → 區間 → 持股比例 → 金額、一次補足、可信度細節）與「最近變化」（摘要在標題列；內容是歷史圖）。手機圓環在上、文字在下。
- **3 步設定的編輯模式**（從「我的設定」打開，`rebalSetup.edit`）：每一步都有「儲存」直接存（`rebalSetupSave`，先檢查該步必填），「下一步」仍可用，「取消」不存。卡片上的安全金直接編輯拿掉。修正：第 2 步沒選收入時的錯誤訊息會被安全金欄位的即時說明清掉。
- **市場溫度卡**：沒有圓環；台股溫度細節＝標題「台股溫度・五項（MM/DD）」→ 0–100 溫度分級尺（低溫／偏冷／中性／偏熱／過熱，標出今天的溫度）→ 五個儀表 → 這怎麼算 → 進階：計算資料。「溫度換算持股」（100 − 溫度 ÷ 2）不再顯示在一般畫面。
- 美股溫度細節也有同一條溫度分級尺（`allocScaleHtml(value,'美股溫度')`）。安全金上限（持股最多到約 X%）改成依據那行的小字＋圓環橘色刻度；提醒框只在安全金真的讓今天的建議金額變少時出現（12/11 00:3x）。
- 提醒框再收斂（12/11 00:4x）：估計誤差的說明（可能會變／金額範圍）只放在「可信度・建議穩定／可能會變」的 ⓘ；建議歷史每筆記風格 `st`，換了風格（或舊紀錄沒有風格）不比較；長期投入換一段級距、或建議動作改變才進提醒框，溫度調節的區間每天移動不提醒。

## 分頁順序與設定合併（2026-12-11 00:5x）

- 頂端分頁：持倉｜市場｜比較分析｜操作紀錄｜投資計畫｜設定。
- 設定 4 個分類（`SETTINGS_GROUPS`，一個分類顯示多個區塊；舊區塊 id 照用，`focusSetting('quotePanel')` 會開到「市場與報價」並捲到報價）：同步｜**市場與報價**（市場資料服務 `marketPanel`：連線狀態、修改連線、設定教學、分享唯讀連線碼 → 報價來源 `quotePanel` → 市場設定 `marketMinePanel`／`#marketMineBody`：我的持股建議、觀察與標籤、台股溫度說明）｜**備份與更新**（程式更新 `updatePanel` → 備份與還原 `backupPanel`）｜說明。手機上四個分類排成一排。
- 畫面文字的路徑改成「設定 → 市場與報價」「設定 → 備份與更新」。`sync-service/Code.gs` 裡的「設定 → 程式更新」要等下次改 `.gs` 再換。
- 持股建議文字精簡（12/11 01:0x）：右側最多三行＝標題、一行補充、「台股溫度 T・分級」。差距不到 2 個百分點（溫度調節）時標題為「接近建議區間，暫不需調整」、第二行「補足至下緣約需 X／超出上緣約 X」，建議歷史記為維持；一般加碼第二行「加碼後約 Y%」，金額達要投資現金的一成才加「建議分 3 次買進」。建議區間、差距、安全金上限、加碼後剩餘現金移到圓環與「怎麼算出來的」。

## 報價只走市場服務（2026-12-11 01:2x）

- 移除自建 Google Sheet 報價服務：設定頁「報價來源」卡、「設定報價連線」對話框（`openSync`／`saveSync`／`testSync`／`fetchSheet`）、抓不到現價視窗的「改用市場服務」與「教我在 Sheet 加一列」。`quoteFromMarket()`＝有市場服務連線；`fetchQuotes()`＝`fetchMarketQuotes()`。資料裡的 `sheetUrl` 欄位保留不用（同步與備份格式不變）；`portfolio_quote_source` 不再讀。
- 沒連市場服務時按「更新報價」：跳到「設定 → 市場與報價」並提示先連線；新增部位不跳抓不到現價視窗。
- 唯讀連線碼：由擁有者的服務代抓 Yahoo 報價，一次最多 `GUEST_QUOTE_MAX`＝30 檔（跟 Code.gs 相同）；超過的保留舊價，提示「另 N 檔保留舊價」，唯讀使用者的設定頁也說明並建議自己部署。擁有者的「分享唯讀連線碼」區塊寫明 30 檔上限與用量算在擁有者的 Google 帳號。
- 修正：唯讀裝置開頁時 `GUEST_NOTE` 尚未宣告就被使用（market.js 第一次繪製移到檔尾）。

## 第 5 批：高效與操作（2026-12-11 02:xx）

- **持倉頁一句持股建議**：`#holdAdvice`（插在 `#kpis` 前）顯示持股建議卡的結論＋小字（分批進度、資料日期），「查看」→ `openAdviceCard()` 切到市場 → 溫度並捲到 `.market-rebal-card`（閃一下）。只在目前持倉、已完成 3 步設定且有台股溫度時出現。`rebalanceHtml()` 每次算完寫 `rebalLast`（`text`、`cls`、`note`、`date`、`entry`）；持倉頁用 `refreshAdviceSummary()` 在不顯示市場頁時算一次（設定精靈開著時沿用上一次）。
- **市場分頁小圓點**：`localStorage.portfolio_advice_seen`（這台裝置）記上次在市場 → 溫度看到的建議（`st`／`act`／`lo`／`hi`）。`MarketCore.adviceChanged(seen,cur)`：同風格下建議動作改變，或長期投入的區間換段 → `.app-nav button[data-page=market]` 加 `has-dot`（aria-label「市場（持股建議有變）」）；溫度調節的區間每天移動不算；換風格不算。第一次沒有紀錄時直接記下、不顯示。示範不讀不寫。
- **不動區**：`MarketCore.noMove(r,total)`＝加碼（沒被安全金擋住）或減碼金額不到總資產 1%（`NO_MOVE`）→ 結論「差距很小，不用動」＋「離下緣／超出上緣約 X，不到總資產的 1%」。兩種風格都適用，優先於「接近建議區間」。
- **分批進度（溫度調節加碼）**：`MarketCore.batchStep(prev,{at,st,amount,cash,buys,n:3})`。金額達要投資現金一成時開始計畫（`localStorage.portfolio_add_batches`：`at`、`st`、`total`、`n`；示範只在記憶體），小字「加碼後約 X%，建議分 3 次、每次約 Y」；之後每記一筆手動買進（操作紀錄裡 `at` 之後、不含排程自動紀錄、復原與修訂）算一批 →「已完成第 k／3 批，下一批約 Y」；3 批都買了還有差距 →「3 批都買了，還差約 X，可以再補一次」。還沒買時差距變大就跟著放大總額。建議不再是加碼、被安全金擋住、或換風格就清掉。
- **每月自動快照**：`autoMonthlySnapshot()`（interface.js）在開頁 4 秒後與回到頁面時執行；這個月還沒有任何快照（`YYMM` 開頭的 key）就存一份並提示（10 秒內可取消）。預設開；快照管理的「每個月第一次打開時自動存一份快照」關掉＝`localStorage.portfolio_auto_snapshot='off'`（只影響這台裝置）。示範、歷史檢視、資料鎖住、同步衝突、沒有持倉時不存；開頁同步還在跑時每 3 秒重試，最多 10 次。
- 名詞說明新增 `noMove`、`batches`；`snapshot` 說明改成會自動存。

## 市場服務回報程式版本（2026-12-11 02:xx）

- `market-service/Code.gs` 多一行 `var MARKET_CODE='…';`：**由 `node build-cloud.cjs` 自動蓋章**（把這行清空後整份 Code.gs 的 sha256 前 10 碼），同時寫進 `market.js` 的 `MARKET_CODE_LATEST`。連跑兩次結果相同；手動改 Code.gs 後一定要建置，`market-server.test` 會檢查兩邊一致。
- 服務在 `doGet`、擁有者 `info`／`getMarket`、唯讀連線的所有回覆帶 `code`。前端每次 `info`／`getMarket` 成功後記在這台裝置 `localStorage.portfolio_market_code`（`code`、`url`、`at`）；唯讀連線不記、不顯示（對方不能部署）。
- `serviceCodeState()`：`latest`（一樣）／`old`（不一樣或沒帶 code＝12/11 以前的程式）／`unknown`（這個網址還沒檢查過）。設定 → 市場與報價的狀態區顯示「服務程式：最新版 ✓」或重新部署步驟（複製服務程式 → 貼上取代 Code.gs → 管理部署 → 編輯 → 新版本 → 部署；網址與驗證碼不變），旁邊「重新檢查」＝呼叫一次 `info`。`old` 時市場分頁工具列多一個「市場服務需要重新部署」文字連結，點了到設定。
- 錯誤訊息「家人連線碼只能讀取大盤資料」改成「唯讀連線碼只能讀取大盤資料」。

## 台股溫度的預設日期（2026-12-11 13:5x）

- `AllocCore.compute` 沒指定日期時，改用**加權指數收盤與成交金額都有的最後一天**（收完盤、資料齊的交易日）；兩者沒有共同日期才退回任一邊的最新日期。原因：盤中市場服務的指數歷史已經有今天的盤中價，但證交所當天成交金額要收盤後才有，舊算法會選今天 → 量能「缺資料」、位階用盤中價。使用者在「進階：計算資料」指定的日期不受影響。

## 台股溫度：社交、外資改用位階近似（2026-12-11 14:xx）

- 擁有者指定（`allocation-core.js` 的 `MODEL`，擁有者在程式裡調）：
  - 社交 ＝ `socialPosK` × 位階 ＋ `socialPosC`，預設 0.751、−0.6。
  - 外資 ＝ `foreignPosC` ＋ `foreignPosK` × 位階，預設 64.3、−0.385。
  - 散戶 ＝ 固定值 `retail`，預設 33（原 36）。
- 位階＝工具算出的位階溫度（有手動位階時用手動值）；結果都限制在 0–100。位階算不出來時，社交、外資改用固定值（`socialFixed` 46、`foreign` 38），小標註記「缺位階，用固定值」。
- 這是**暫時的近似公式**，用 2026/12/2～12/11 的 12 筆讀數擬合；ⓘ（名詞說明 `social`、`foreign`）與「這怎麼算 → 進階」都有註明，文字依 `MODEL` 自動產生。
- 儀表小標新增來源「近似」（`approx`）。可信度與穩定度把「近似」也算成估計值：資料狀態列寫「5 項中 1 項固定值、2 項近似」。
- 舊規則保留：`socialPosK`／`socialPosC` 設成 null 回到 VIX 或固定值；`foreignPosK`／`foreignPosC` 設成 null 回到風控百分位或固定值。
- `ACCURACY`（回測 4 筆、平均差 1.8，2026-12-10）是舊公式的數字，還沒更新。

## 台股溫度：散戶改用 CNN 恐懼與貪婪指數（2026-12-15）

- 擁有者指定：散戶 ＝ CNN Fear & Greed，取計算日期 D **之前**最後一個美股交易日的收盤值（同 VIX 規則：美股 D−1 在台北 D 日 05:00 收盤），0–100 直接當溫度。`MODEL.retailFng=true`；設成 false 回到舊規則（融資百分位 a、b 或固定值）。
- 驗證：2026/12/2～12/15 共 10 筆讀數，散戶項目平均誤差約 2 分（`AllocCore.FNG_CHECK`，ⓘ 名詞說明 `retail` 依它產生文字）。
- 資料：市場服務 `fetchFearGreed_()` 每次 `fetchMarketData_` 抓 `https://production.dataviz.cnn.io/index/fearandgreed/graphdata/<起始日>`（需瀏覽器 User-Agent），存成 `market.fearGreed` `[[美國日期, 值]]`；每日點位在該日 00:00 UTC，其他時間點用美東時間換日期（`fearGreedDate_`），同日後者覆蓋。抓不到時保留舊序列、`marketErrors` 記 `source:'cnn'`。唯讀連線一併拿到（在 `market.market` 裡）。
- 缺資料：最近一筆比 D 早超過 `FNG_MAX_AGE`（7）天、或沒有序列 → 散戶用固定值 `retail` 33，儀表註記「缺 CNN 恐懼與貪婪指數，用固定值」，卡片提示可到「明細 → 進階：計算資料」手動輸入。
- 手動輸入：計算資料多一格「CNN 恐懼與貪婪指數」（0–100，只存這台裝置、只算那個日期）；有手動值時散戶來源為「手動」。校準紀錄的 `inputs.fng` 會記下當時用的值。
- Code.gs 有改，`MARKET_CODE` 已重新蓋章：已部署的服務要重新部署才會開始抓。

## 台股溫度：位階改高低區間、量能新係數、外資改用匯率（2026-12-17 晚；上面「持股溫度（2026-12-09）」的第二層已同步成目前算式）

- 擁有者指定，係數都在 `allocation-core.js` 的 `MODEL`（畫面上不能調）：
  - 散戶 ＝ CNN 恐懼與貪婪指數（台灣日期 D 用 D 之前最近一個美股收盤值，0–100 直接當溫度）；抓不到時固定值 `retail` 33。不變。
  - 位階 ＝ `posA` ＋ `posB` ×（今日收盤 − 近 `posDays` 日最低收盤）÷（近 `posDays` 日最高收盤 − 最低收盤），預設 9.85、77.74、13 日（含今天）；最高＝最低時區間位置以 0.5 計算；限制在 0–100。取代 12-10 的 z 分數公式。計算資料的手動欄位由「近期收盤平均／標準差」改成「最高收盤／最低收盤」（`inputs.hi`、`lo`；區間位置存在 `inputs.posRatio`）。
  - 量能 ＝ `volK` ×（當日成交金額 ÷ 前 `volDays` 日平均，不含當日）＋ `volC`，預設 87.6、−20.3、20 日，限制在 0–100。
  - 外資（暫定，`foreignFx:true`）＝ `foreignFxA` ＋ `foreignFxB` × z，預設 37.3、14.7；z ＝（今日新台幣兌美元收盤 − 近 `fxDays` 日平均）÷ 近 `fxDays` 日母體標準差，`fxDays` 11、含今天（`fxWithToday:true`；設成 false 改用今天之前的 11 日）。
    - 當天沒有匯率（或歷史不足 11 日）且沒有手動值 → 沿用前一個營業日的 z（來源 `prev`，儀表標「沿用」、變灰；`inputs.fxZDate` 記是哪一天），前一日超過 `FX_MAX_AGE`（7）天或也算不出來 → 固定值 `foreign` 38。
    - 手動輸入：計算資料多三格「新台幣兌美元收盤」「匯率平均」「匯率標準差」（只存這台裝置、只算那個日期）。
    - 取代 12-11 的「64.3 − 0.385 × 位階」（`foreignPosK/C` 改成 null 停用；ⓘ 註明 12/17 大漲日誤差 20 分，`AllocCore.FOREIGN_OLD`）。`foreignFx:false` 且 `foreignPosK/C` 有值時才回到舊近似。
  - 社交 ＝ 0.751 × 位階 − 0.6，不變。
- **可信度的「固定值」**：只有資料抓不到、用了備援值才算（`AllocCore.FALLBACK_SOURCES`＝`fixed`、`prev`）；社交的「近似」是公式本身，不再算進去。資料狀態列寫「5 項中 N 項抓不到資料、用備援值（散戶、外資）」；`MarketCore.trustLevel` 的 `fixed` 就是這個數。
- 資料：市場服務 `fetchUsdTwd_()` 每次 `fetchMarketData_` 讀央行「新臺幣/美元 銀行間收盤匯率」頁 `https://www.cbc.gov.tw/tw/lp-645-1.html`（列出最近約 20 個營業日），存成 `market.usdTwd` `[[台北日期, 匯率]]`，與舊序列合併；抓不到時保留舊序列、`marketErrors` 記 `source:'cbc'`。唯讀連線一併拿到。Code.gs 有改，`MARKET_CODE` 已重新蓋章：已部署的服務要重新部署。
- 已存的 `market.alloc.params` 若還是 12-10／12-11 的預設值（posA 55.7／posB 29.4、volK 107.6／volC −31、foreignPosK −0.385／foreignPosC 64.3），`normalize` 換成新預設；調過的值保留（畫面本來就只用 `defaultParams()`）。
- 校準紀錄（擁有者本機 `work/alloc-readings.csv`）新增 12/17 21:05 收盤後讀數：散戶 23.0、外資 67.4、位階 30.7、社交 29.7、量能 57.3 → 持股 79.1。用真實資料算新公式：散戶 25.4、外資 57.8、位階 38.2、社交 28.1、量能 62.2 → 持股 78.8（差 −0.3）。`ACCURACY` 還是 12-11 舊公式的回測數字，沒有更新。
