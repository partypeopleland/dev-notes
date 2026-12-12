# dev notes 端對端測試

在倉庫根目錄執行。需要 Node.js 24、npm 和 Python 3。

```sh
npm ci
npx playwright install chromium
# Build first in the source repository.
python3 build.py dist
npm run test:e2e
npm run test:e2e:live
BASE_URL=https://dev.missart.net npm run test:e2e
```

`test:e2e` 由 Playwright 在 `127.0.0.1:4173` 啟動靜態伺服器。原稿倉庫預設測試已建置的 `dist/`，公開倉庫直接測試根目錄。可用 `SITE_DIR` 指定其他建置目錄。`test:e2e:live` 預設測試 `dev.missart.net`。兩個指令都接受 `BASE_URL` 指定已啟動的站台，並使用同一套 Chromium 測試。

終端機的 Playwright `list` reporter 會逐項列出測試名稱及結果，格式類似 Mocha 的 spec reporter。HTML 報告在 `playwright-report/`。文章清單從受測站台的 `/llms.txt` 取得，個別文章的結果列在對應測試的步驟中。遇到沒有頁籤的文章，終端機會列出該路徑。

原稿倉庫的 GitHub Actions 先建置，再對輸出執行測試。公開倉庫的 E2E 工作以收到的靜態檔案在 localhost 執行相同測試。若公開倉庫測試失敗，可從該次執行下載 `playwright-report` 工件查看 HTML 報告及瀏覽器追蹤。

E2E 和 GitHub Pages 部署各自由 push 觸發。
