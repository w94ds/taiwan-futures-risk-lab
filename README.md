# 台指期風險觀測站｜三個月資料版

本版內含 2026/09/17 至 12/15 的 58 筆完整交易日資料。行情與籌碼與訊號驗證使用最近三個月區間，完整部署後可自動查詢及手動更新。

## 完整部署（Cloudflare Workers）

1. 解壓縮 ZIP，進入 `taiwan-futures-risk-lab` 資料夾。
2. 安裝 Node.js，使用自己的 Cloudflare 帳號登入 Wrangler。
3. 在該資料夾執行以下命令。若帳號下已有同名 Worker，可先在 wrangler.toml 修改 name。

```bash
npx wrangler login
npx wrangler deploy
```

部署後用終端機顯示的網址開啟。首頁、日期查詢、行情更新和歷史更新都使用同一網域。
即時查詢需要部署環境能連線至臺灣期貨交易所。若上游日報未齊，頁面會依現有規則回退至可用資料。
打包時未加入原 Sites 的登入與分享設定。請依你的部署環境設定存取權限。

## 修改內容後重建

- `public/` 包含 HTML、CSS、JavaScript、圖片及離線資料快照。
- `server/` 包含資料查詢程式與建置腳本。
- `worker.mjs` 是已建置的部署入口。修改 public 或 server 後，在專案根目錄執行 `node server/build.mjs`，再重新部署。
- 如需本機測試完整功能，可執行 `npx wrangler dev`。

## 只部署 HTML 靜態版

將 `public/` **裡的內容**放到靜態網站的根目錄，入口是 `index.html`。請使用 HTTP 網址預覽，直接用瀏覽器開啟本機 HTML 時，瀏覽器可能阻擋 JSON 讀取。

靜態版可使用壓力測試、資料快照圖表與訊號驗證。日期查詢和「更新至最新交易日」使用 `/api/market`、`/api/history` 等後端端點，需使用完整部署才能連線更新。
