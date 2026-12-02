# 市場觀測（P1＋P2）資料與行為

- `market-core.js`：預設門檻、設定驗證、觀察清單推導、位階／乖離／標籤計算。node 與瀏覽器共用。
- `market.js`：「市場」分頁、設定頁「市場資料」面板、服務連線與本機快取。
- `market-service/Code.gs`：獨立 Apps Script 服務，排程抓歷史價格，寫入 Drive「StockTracker Market/market.json」。
- `build-cloud.cjs`：兩個新模組納入版本指紋與私人版；服務程式放進 `setup-assets.js` 供設定頁複製。

## 資料

備份與同步新增 `market`（只有設定，不含行情、網址或驗證碼）：

- `version: 1`、`indexCode`、`extraWatch`
- `position`：`lookback`（120–500）、`bands`（4 個遞增門檻）
- `labels`：`valueMaxPosition`、`heatMinPosition`、`heatMinReturn20`、`heatMinVolRatio`、`valueMaxPremium`、`premiumWarn`
- `rebalance`：`base: 'total'`、`cashFloor`（禁買令金額，P2 再平衡使用）、`cashFloorCurrency`

舊備份沒有 `market` 時使用預設值；本機存的設定無效時改用預設值，頁面不中斷。匯入無效設定會被拒絕。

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
