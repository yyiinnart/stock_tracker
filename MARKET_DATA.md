# 市場觀測（P1）資料與行為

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
- 方法：`info`、`setWatchlist`、`getMarket`、`refresh`。
- 來源：Yahoo Finance chart API（非官方，2 年日線，優先使用還原權值價）。台股先試 `.TW` 再試 `.TWO`；都失敗時，上市標的改用證交所個股日成交資料（每次最多 3 檔，首次約 13 個月）。
- 每檔保留最多 320 個交易日；不在清單內的代號保留 30 天後刪除。
- `installTriggers()` 建立每天 7 點、15 點兩次排程（依 Apps Script 專案時區），並立即更新一次。

## 驗證

`tests/market.test.cjs`、`tests/market-server.test.cjs`（模擬 Yahoo／證交所／Drive）、`tests/market.browser.cjs`（連線、清單、首次抓取、快取、門檻、備份匯入、1440／768／390 版面）。尚未對真實 Yahoo／證交所端點與使用者的 Google 部署做端到端驗證。
