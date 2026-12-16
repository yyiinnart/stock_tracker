# 投資計畫與操作紀錄：資料格式

## 資料格式版本（`schema`）與舊版頁面防護

本機儲存、同步資料與備份檔都帶 `schema`（目前為 6，定義在 `PortfolioCore.SCHEMA`；沒有此欄位視為 0）。

- 頁面讀到 `schema` 高於自己支援的資料（本機、雲端或匯入的備份），一律不採用、不覆寫：本機資料暫停儲存，雲端暫停同步，頁首顯示「重新載入」提示；備份直接匯入失敗。
- 同步服務（`sync-service/Code.gs`）在寫入時也檢查：送來的 `schema` 低於雲端現有資料就拒絕，擋住還沒有這段防護的舊頁面。
- **只有「舊版頁面讀寫會弄壞資料」的格式變更才把 `SCHEMA` 加 1**；一般新增欄位不需要。

本文件說明 `dca`、`recurring`、`audit` 三個欄位在 2026-12 改版（R1–R3）後的格式。舊備份可直接匯入，載入時自動相容。

## 排程（`dca[]`、`recurring[]`）

| 欄位 | 說明 |
|---|---|
| `dca[].code`、`amt`、`day`、`auto`、`start`、`fee` | 定期定額設定。`auto:false` 代表手動記錄。排程識別碼為 `dca:代碼`。 |
| `recurring[].id`、`name`、`type`（`loan`／`income`／`expense`）、`code`、`amount`、`day`、`start`、`enabled` | 固定收支與貸款還本。 |
| `dca[].lag` | 選填成交日延後天數（0–3）。到期判斷、自動紀錄的 `dueDate` 與交易日期都用「扣款日＋lag」；期數仍算在扣款月份，扣款紀錄維持扣款日。未設定時：對應持倉為美股或外幣計價（`fx>1.5`）預設 1，否則 0。 |
| `dca[].fromId`、`recurring[].fromId`、`recurring[].targetId` | 扣款帳戶與固定收支目標部位的 `_id`。現金部位可能同代碼（例如都叫 TWD），有 id 時只用 id 找，找不到就待確認（`noSource`／`noTarget`），不改用同代碼的其他部位；舊設定沒有 id 時才用 `from`／`code` 找第一個符合的部位。`from`、`code` 仍會寫入，供顯示與舊版頁面使用。 |
| `dca[].from`、`recurring[].from` | 選填扣款帳戶（現金部位代碼；`recurring` 只用於 `loan`）。到期記錄時另寫一筆扣款紀錄，見下方「排程扣款」。舊版頁面會忽略此欄位（只記主紀錄、不扣現金），不影響資料正確性，因此未調整 `schema`。 |
| `runs` | `{ "YYYY-MM": { status, by, auditId, recordedAt, checkedAt, reason, candidateId } }`，每個排程每月一個狀態。 |
| `applied` | 由 `runs` 推導的月份清單（所有非 `upcoming` 的月份），保留給舊版頁面判斷「已處理」，避免舊頁面重複扣款。 |

### `runs[月].status`

- `recorded`：已記錄。`by` 為 `auto`（自動）、`manual`（手動，例如固定金額加碼或「連結這筆」）、`legacy`（由舊 `applied` 轉來，或補說明紀錄）。
- `needsReview`：待確認。`reason`：
  - `manual`：當月已有手動買進，`candidateId` 指向那筆紀錄，等使用者選「連結這筆」或「補記自動扣款」。
  - `noPrice`／`noTarget`／`amount`：缺現價、找不到持倉、金額不足；開頁時會自動重試。
- `needsReview` 另有 `reason:'noSource'`：設定了扣款帳戶但找不到該現金部位；主紀錄也不寫入，修正後開頁自動重試。
- `skipped`：略過本期。
- `checkedAt`：選用的「已核對」時間，不影響任何計算。

畫面上的狀態由 `PortfolioCore.runView` 推導：`recorded` 但 `auditId` 指向的紀錄已刪除或撤銷 → 視為 `needsReview`（`reason:'deleted'`）；有 `checkedAt` → 顯示「已核對」；沒有 run 的月份依到期日顯示「尚未到期／待自動記錄／待記錄」。

## 操作紀錄（`audit[]`）

| 類型 | 識別方式 | 說明 |
|---|---|---|
| 一般紀錄 | 有 `changes` | 交易、餘額更新、部位編輯。同一部位同一天的非交易修改會合併（`mergedCount`）。 |
| 自動紀錄 | `auto:true`、`scheduleType`、`scheduleId`、`dueDate`、`recordedAt` | 排程自動產生。舊資料以 `input.source==='定期定額自動記錄'` 或 label 開頭為「貸款自動還本／固定收入／固定支出」辨識。 |
| 排程扣款 | `auto:true`、`scheduleType:'debit'`、`linkedTo`（主紀錄 id）、`debit`（扣款金額） | 只改扣款帳戶一個部位。主紀錄被刪除或撤銷時，不刪這筆，而是另寫「退回扣款」（`refundOf` 指向扣款紀錄，扣款紀錄加上 `refundedBy`）。現金紀錄重算時以餘額覆蓋，直接刪除較早的扣款不會改變後來的餘額，所以用退回而非刪除。 |
| 已刪除摘要 | `type:'deleted'`、`summary` | 刪除交易後留下的灰色一行，只供顯示，不含 `changes`，不參與重算。 |
| 補說明紀錄 | `type:'note'`、`summary`、`note` | 為「已套用但沒有紀錄」的期數補的說明，不改任何數字。 |
| 基準點 | `checkpoint:true` | 永久刪除紀錄後保留的起始狀態，不顯示。 |
| 舊撤銷歷程 | `undone`、`undoOf`、`revisionOf` | 舊版撤銷流程留下的紀錄；一般檢視顯示為灰色摘要，可在「⋯ 管理」清除。 |

「扣款狀態更新」（只改 `lastUp`）仍會寫入紀錄以保持重算一致，但同日切換會合併，且預設只在「部位編輯」篩選顯示。投資計畫頁已不再提供「本月已扣／未扣」切換。
