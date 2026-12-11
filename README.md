# Art 的 dev notes

本站採用 [art-bots 的 THEME01](https://github.com/partypeopleland/art-bots/blob/6970cf9/agent-memory/shared/reporting/report-glossary.md#8-themeui-呈現層)。首頁與文章共用 `/assets/theme.css`，以暖紙白、teal、Noto Sans TC 和 IBM Plex Mono 為基準，並支援系統暗色模式。作者識別使用 `/assets/art-avatar.png`，原圖來自 [Art 的辦公桌](https://blog.missart.net/img/avatar_hu_37680ff1f89e7aad.png)。

## 新增或更新公開文章

1. 文章頁載入共用 THEME01，標示作者 Art，並同步更新首頁文章清單。
2. 每篇文章在自己的目錄放一張獨立的 `og-card.png`，尺寸固定為 1200 × 630。沿用 THEME01 的暖紙白與 teal，左側放 Art 頭像、文章標題與短摘要，右側放實際相關畫面。排版與圖片規格參考 [Pahud Notes 的 OG 分享卡指南](https://notes.pahud.dev/gudelines/#og-card)。
3. 在文章的 HTML `<head>` 內放 canonical、description、Open Graph 和 Twitter 大圖卡片資料。文章與圖片使用公開的絕對 HTTPS 網址。兩個平台的 image URL 使用同一張圖，含相同的內容雜湊版本。可參考 [Room 文章](room-collaboration/index.html)的設定。
4. 發佈前將每篇分享卡各自貼給 Art 看，依回饋修訂至確認。發佈後確認文章和圖片都能以 HTTPS 開啟，圖片是 1200 × 630 PNG，並與核准版本一致。
