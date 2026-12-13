# robots.txt 明明寫對了，Facebook 還是說你擋住它

- 作者：art + aris
- 日期：2026-12-12
- 標籤：Open Graph、Facebook、robots.txt、GitHub Pages
- 原文：<https://dev.missart.net/facebook-og-403-robots-cache/>
- AI HTML：<https://dev.missart.net/ai/facebook-og-403-robots-cache/>
- 摘要：dev.missart.net 加上 OG 卡片後，LINE、curl 與外部爬蟲全回 200，只有 Facebook Sharing Debugger 死咬 403 robots.txt block。記錄從逐項排除、隔離測試到繞過網域級快取的完整證據鏈。
- [聽重點 MP3](<https://dev.missart.net/facebook-og-403-robots-cache/audio.mp3>) · [朗讀稿](<https://dev.missart.net/facebook-og-403-robots-cache/audio-script.txt>)

幫 dev.missart.net 補上 OG 卡片那天，LINE 跟 curl 全部回 200，只有 Facebook Sharing Debugger 死咬 403。把 11 輪無效修改、7 組隔離測試跟最後的繞法一次攤開。

這篇是 2026-12-12 一整天的除錯紀錄。本來只是幫 `dev.missart.net`（GitHub Pages 託管的純 HTML 筆記站）補好 Open Graph 預覽卡片，LINE 丟出去立刻長得漂漂亮亮，結果轉頭丟進 Facebook Sharing Debugger，畫面直接跳 `403`，理由寫著「可能是你的 `robots.txt` 擋住了 `facebookexternalhit`」。

如果照著錯誤訊息一路改下去，你會跟我一樣把 `robots.txt` 改四遍、對照範本修 OG 標籤、開 Enforce HTTPS、查 DNS 跟 Pages 設定，每一次用 `curl` 帶 Facebook 爬蟲 User-Agent 去抓都回 `200`，回頭按 Scrape Again 還是 `403`。直到晚上我們做了一輪隔離測試，才把真正的卡點抓出來——問題根本不在我們站上，而是 Facebook 那邊對整個 `dev.missart.net` 子網域留著一份網域層級的 `robots.txt` 封鎖快取。

## 全貌

### 三條路徑，決定 Facebook 看得到還是回 403

本頁籤回答的問題：為什麼同一個網站、同一份 HTML，Facebook 直接抓就 403，換條路走卻能 206？

[SVG 圖](<https://dev.missart.net/ai/facebook-og-403-robots-cache/#diagram-1>) · Facebook 爬蟲抓取 dev.missart.net 的三條路徑全貌。圖中列出五個實體：Facebook 爬蟲與 Sharing Debugger、robots.txt 快取、partypeopleland.github.io、dev.missart.net、raw.githubusercontent.com。情境一直接抓取 dev.missart.net 會命中 robots.txt 快取並回傳 403；情境二改抓 partypeopleland.github.io 後經 301 轉址到 dev.missart.net 回傳 206 並讀到標題與描述；情境三將圖片指向 raw.githubusercontent.com 則直接回傳 206 與正常 1200x630 圖片。

- 直接抓 dev.missart.net
- 任何路徑（含全新 /og-test/ 與圖片）
- 回傳 403
- robots.txt block
- 網域級快取攔截
- 實際站台對 curl 回 200
- robots.txt 快取
- FB 端保留的網域級封鎖狀態
- 抓 github.io
- 301 轉址
- 206 成功解析 og:title / og:description（更新快取預覽）
- partypeopleland.github.io
- GitHub Pages 預設網域
- 抓 og:image（raw 路徑）
- 206 圖片正常（1200×630，無警告）
- raw.githubusercontent.com
- GitHub Raw 圖片直連路徑
- Facebook 爬蟲
- Sharing Debugger / 抓取器
- dev.missart.net
- GitHub Pages 自訂網域

五個節點就是整起事件的全貌。你可以點上方按鈕個別切換三條路徑：直接打 `dev.missart.net` 會撞上 Facebook 端的 `robots.txt` 快取回 403；從 `partypeopleland.github.io` 起手跟著 301 轉進來卻能 206 拿到文字；圖片改指 `raw.githubusercontent.com` 則直接 206 正常出圖。

#### 怎麼讀這張全貌圖？

這張圖刻意把 `robots.txt 快取` 單獨畫成一個節點，擺在 Facebook 爬蟲和 `dev.missart.net` 中間。讀圖時不用一次看完全部箭頭，直接點上方的情境按鈕，把三條路徑拆開來看最清楚：切到「直接抓取（403）」，你會看到請求還沒真正採信我們站上的新內容，就被快取層擋下來；切到「經 github.io（206）」跟「圖片走 raw（206）」，則可以看到同一份網頁文字和圖片檔案，換個入口就被 Facebook 完整收下來了。

#### 先看三條路徑各自發生了什麼

#### 路徑一：直接抓取（403）

只要在 Sharing Debugger 直接輸入 `dev.missart.net` 底下任何網址——不管是舊文、新文、從未分享過的 `/og-test/` 還是圖片檔——一律回 `403`，理由固定指稱 `robots.txt` 封鎖。

#### 路徑二：經 github.io（206）

改把對應的 `partypeopleland.github.io/dev-notes/...` 網址丟進 Debugger，Facebook 會正常拿到 `206` 並跟著 `301` 轉到 `dev.missart.net`，完整讀出標題與描述，同時把這份結果寫進快取預覽。

#### 路徑三：圖片走 raw（206）

文章裡的 `og:image` 如果留在 `dev.missart.net`，圖片一樣會吃 `403`；把圖片網址換成 `raw.githubusercontent.com` 對應路徑後，Debugger 直接回 `206`，`1200×630` 縮圖完整出現。

#### 圖裡的四種節點顏色

- **紫色**：抓取端（Facebook 爬蟲／Sharing Debugger）與 GitHub Pages 預設網域（`partypeopleland.github.io`）。
- **粉紅色**：卡點所在——Facebook 端的 `robots.txt` 快取，直接對整個子網域回 403。
- **青色**：我們的目標站台 `dev.missart.net`，實際線上回 200，OG 與 robots.txt 皆正常。
- **黃色**：`raw.githubusercontent.com`，用來承接 `og:image` 靜態圖檔的繞過路徑。

整件事最折騰人的地方，不是某一行設定寫錯，而是錯誤訊息把你往「站台端 `robots.txt` 沒寫對」的方向帶。你越認真改 `robots.txt`、越頻繁按 Scrape Again，畫面還是一成不變地甩你一個 `403`。接下來四個頁籤，我就照當天實際發生的順序，把怎麼開始、排除掉哪 11 件事、怎麼做隔離測試、最後怎麼繞過去，以及目前還沒驗證的假設，一條一條記清楚。

## 現象與排除

### 現象與 11 輪排除：為什麼站上越改越像見鬼

本頁籤回答的問題：一開始看到什麼畫面？我們改了哪些東西、怎麼驗證，為什麼全部無效？

#### 起點與現象（2026-12-12 01:39 CST）

`dev.missart.net` 是放在 GitHub Pages 上的純 HTML 靜態站。那天我們剛幫站上的文章補齊 Open Graph 卡片與 `robots.txt`——最初的 `robots.txt` 裡只寫了 `facebookexternalhit` 對應 `Allow: /`。改完先丟到 LINE 測試，分享預覽正常出圖、標題和摘要都對。

接著在 2026-12-12 01:39 CST，把網址丟進 Facebook Sharing Debugger 檢查。畫面跳出警告，Response Code 是 403，原因寫得很明確：

`This response code could be due to a robots.txt block. Please allowlist facebookexternalhit...`

底下的預覽卡片完全沒有圖，也沒有文章標題，只剩光禿禿的 `DEV.MISSART.NET / dev.missart.net`。

看到這行訊息，任誰第一反應都是「是不是我 `robots.txt` 寫法不對、或是 Facebook 換規則了」。於是從凌晨一點多一路查到晚上九點多，我們總共做了 11 輪修改與環境核對。每一輪改完，我們都不是盲猜，而是直接用 `curl` 帶上 `facebookexternalhit` User-Agent 打線上網址確認回傳 200，再回頭測 Sharing Debugger。

#### 排除清單（每一輪都先驗證線上正常，但 Debugger 仍回 403）

| 嘗試的修正或檢查項目 | 驗證方式與時間點 | 線上結果 vs. FB Debugger |
| --- | --- | --- |
| 1. 擴充 `robots.txt` 成 6 行 | 將 `*`、`facebookexternalhit`、`Facebot` 全設 `Allow: /`（commit `bea8d96`），01:58 以 `curl` 帶 `facebookexternalhit` UA 驗證。 | `curl` 回 200；Debugger 仍 403。 |
| 2. 群組間加空行＋`Allow: /*?*` | 補上群組空行並明確放行查詢參數路徑（commit `e581dcc`，16:01），`curl` 帶 FB UA 確認線上檔案已更新。 | `curl` 回 200；Debugger 仍 403。 |
| 3. 套用 Darkthread 文章格式 | 參考 Darkthread 記錄（2026-04-01 起 FB 爬蟲需明確 `Allow` `facebookexternalhit`），把 `facebookexternalhit` 放第一組並在 `User-agent` 與 `Allow` 間加空行（commit `ee4635f`，16:45），`curl` 確認生效。 | `curl` 回 200；Debugger 仍 403。 |
| 4. 觀察同日發佈的第二篇文章 | 約 16:36 發佈站上第二篇文章，第一次丟進 FB 抓預覽就失敗。 | 新文章首次抓取也失敗 → 當時我們立下初步**假設**：這不是單一 URL 的舊快取，而是網域層級問題。 |
| 5. 網址加查詢參數 `?v=2` | 用帶查詢參數的新網址測試，嘗試繞過單一網址快取。 | 一樣失敗，沒有繞過去。 |
| 6. 逐項對照 pahud 的 OG 範本 | 比對 [pahud 範本](<https://notes.pahud.dev/gudelines/>)，結構幾乎完全相同。21:35 修掉細節差異（commit `4419f58`）：移除 `og:image` 上的 `?v=`、同步第二篇 `og:description`、補上首頁 OG 標籤。 | HTML 標籤對齊範本；Debugger 仍 403。 |
| 7. `robots.txt` 改回標準無空行格式 | 把 `User-agent` 與 `Allow` 之間的空行拿掉，對齊 Darkthread 目前線上實際檔案格式（commit `863cc4e`，約 21:49），`curl` 確認更新。 | `curl` 回 200；Debugger 仍 403。 |
| 8. 開啟 GitHub Pages Enforce HTTPS | 發現原本 Enforce HTTPS 沒打勾（`http://` 直接回 `200` 沒轉址），約 21:49 勾選開啟，再用 `curl` 驗證 `http://` 已轉 `301` 到 HTTPS。 | `http://` 正常 `301`；Debugger 仍 403。 |
| 9. 檢查 GitHub Pages 專案設定 | 唯讀核對設定：status `built`、cname `dev.missart.net`、source `main /`、public、`https_enforced: true`、憑證核准效期至 `2027-03-11`。 | 全部正常；GitHub Pages 設定裡也沒有按路徑或 UA 擋人的功能。 |
| 10. 檢查 DNS 與網路路徑 | 核對 DNS 紀錄：`dev` CNAME 指向 `partypeopleland.github.io`，為 DNS-only 灰雲，A/AAAA 皆為 GitHub Pages IP。 | 路徑上沒有 Cloudflare proxy 或 WAF 介入，不可能被中繼防火牆擋掉。 |
| 11. 多組 User-Agent 與第三方爬蟲交叉驗證 | `curl` 輪流帶 `facebookexternalhit`、`Facebot`、`Twitterbot`、`LinkedInBot`、`Slackbot`、`Discordbot` UA；另用 Microlink 外部爬蟲與 LINE 實測。 | 6 組 UA 全回 200；Microlink 正確解析兩篇標題／摘要／`1200×630` 圖；LINE 正常；唯獨 FB Debugger 仍 403。 |

**做到第 11 步時，站台端已經沒有任何可疑項目了。** 從凌晨 01:39 第一張截圖算起，一路改到晚上 21:49，橫跨 `bea8d96`、`e581dcc`、`ee4635f`、`4419f58`、`863cc4e` 這幾個 commit，我們把 `robots.txt` 寫法、OG 標籤細節、Enforce HTTPS、GitHub Pages 設定和 DNS 路徑全部翻過一輪。

關鍵轉折點是第 11 輪的外部交叉驗證：六組常見爬蟲 User-Agent 用 `curl` 打全部回 `200`，Microlink 外部爬蟲正常抓出兩篇文章的標題、描述跟 `1200×630` 圖片，LINE 分享預覽也從頭到尾都正常。這些獨立證據擺在一起，已經足以證明問題不在我們站台這邊；再繼續改 `robots.txt` 只是在原地打轉，接下來必須直接測 Facebook 自己的行為。

## 隔離測試

### 隔離測試：12 分鐘內把卡點鎖死在網域級快取

本頁籤回答的問題：怎麼證明不是網址問題、不是圖片損壞、也不是整個 missart.net 被封，而是 dev.missart.net 的網域級快取？

既然站上已經排乾，22:03 到 22:15 這段時間，我們直接在瀏覽器裡打開 Facebook Sharing Debugger，設計了一組控制變因的隔離測試。每一組只動一個條件：換成全新沒分享過的路徑、換成同主網域的另一個子網域、換成 GitHub Pages 預設網域、再把 HTML 跟圖片拆開單獨測。

#### 隔離測試怎麼一步步縮小範圍

[SVG 圖](<https://dev.missart.net/ai/facebook-og-403-robots-cache/#diagram-2>) · 隔離測試縮小範圍的證據邏輯。測試一用全新的 /og-test/ 仍回 403，排除單一網址記憶；測試二用同主網域的 blog.missart.net 回 206，排除整個主網域或 GitHub Pages 問題；測試三改走 partypeopleland.github.io 經 301 回 206，證明 HTML 沒問題；測試四把圖片拆出來改走 raw.githubusercontent.com 回 206，證明圖檔沒壞，卡點就是 dev.missart.net 的網域級快取。

- ① 全新 /og-test/ → 403
- 排除「單一 URL 舊快取」
- ② blog.missart.net → 206
- 排除主網域與 GitHub Pages
- ③ github.io 301 → 206
- 證明文章 HTML 與 OG 標籤正常
- ④ raw 圖片直連 → 206
- 證明 PNG 無損，只是網域被擋
- 證據收斂結論
- 卡點鎖死在 FB 對 dev.missart.net 的網域級 403 robots 快取

四組對照把所有其他可能性逐一剪掉：不是單一網址、不是主網域、不是 HTML、也不是圖檔。

#### 完整隔離測試證據表（22:03–22:15）

| 測試網址 | 回傳碼與觀察結果 | 這一步證明了什麼 |
| --- | --- | --- |
| `https://dev.missart.net/`<br>（首頁，前後對照） | 21:42 的舊抓取是 206 且標題正確；22:09 按 Scrape Again 變成 403，但 `og:description` 卻還停在**舊版首頁文案**。 | Facebook 回傳的是過期快取；按下 Scrape Again 只更新了抓取時間戳，內容根本沒重新拉進來。 |
| `https://dev.missart.net/og-test/`<br>（全新未分享過的測試頁） | 點 Fetch new information 直接回 403（同樣的 robots.txt 理由）；再按 Scrape Again 仍是 403。 | 不是針對舊網址的單一 URL 記憶，而是整個 `dev.missart.net` 子網域都被套用封鎖；就算幫文章改新網址也沒用。 |
| `https://blog.missart.net/`<br>（同主網域、同為 GitHub Pages） | 206（抓取紀錄約 20 小時前），標題與描述都正確。 | 不是整個 `missart.net` 主網域出事，也不是 GitHub Pages 整個平台被 Facebook 擋掉。 |
| `https://partypeopleland.github.io/dev-notes/room-collaboration/` | 206，Facebook 跟著 `301` 轉址到 `dev.missart.net/room-collaboration/`，成功解析正確的 `og:title` 與 `og:description`（圖片因非同步暫時無法取得）。 | 同一份網頁內容與 OG 標籤完全正常；只要抓取起點不是直接打 `dev.missart.net`，Facebook 讀得到整頁內容。 |
| `https://dev.missart.net/room-collaboration/`<br>（接續上一步再查快取預覽） | 快取預覽立刻變成 206（4 分鐘前），標題與描述正確，但警告 `image corrupted: og:image https://dev.missart.net/room-collaboration/og-card.png could not be processed`。一按 Scrape Again 又變回 403，不過標題與描述仍保留在預覽裡。第二篇文章重跑完全一樣。 | 經由 `github.io` 的 `301` 轉址可以把文章文字預覽寫進快取；但 `og:image` 只要還指在 `dev.missart.net`，圖還是抓不下來。 |
| `https://dev.missart.net/og-card.png`<br>（單獨測圖片網址） | 403，理由一樣是 robots.txt block。 | 剛剛看到的「image corrupted」並不是圖檔真的壞掉，而是圖片網址位在 `dev.missart.net` 底下，一樣撞上同一個網域級封鎖。 |
| `https://raw.githubusercontent.com/partypeopleland/dev-notes/main/room-collaboration/og-card.png` | 206，圖片預覽完全正常，尺寸 `1200×630`、大小 `329316 bytes`，沒有任何警告。 | 同一張 PNG 檔案本身完全沒問題，只要換成沒被快取封鎖的網域，Facebook 就能順利讀圖並產出預覽。 |

#### 過程中三個最有決定性的瞬間

回頭看這 12 分鐘的測試紀錄，有三個結果一出來，原本霧裡看花的狀況就瞬間明朗：

- **第一個瞬間：全新 `/og-test/` 第一次抓就吃 403。** 這個頁面從沒貼過、沒分享過，不可能有舊的單頁快取，卻照樣在 Fetch new information 時跳出 `robots.txt` 封鎖。這一下就打消了「要不要幫文章換個網址重發」的念頭——整個 `dev.missart.net` 子網域都在同一份封鎖狀態裡。
- **第二個瞬間：從 `github.io` 起手竟然拿到 206。** 同一篇文章，改填 `partypeopleland.github.io/dev-notes/room-collaboration/`，Facebook 跟著 `301` 轉到 `dev.missart.net` 後居然把標題和描述全讀出來了，連帶把 `dev.missart.net` 的快取預覽也更新成 `206`。雖然一按 Scrape Again 又被打回 `403`，但這已經鐵證如山地說明 HTML 本身沒有任何問題。
- **第三個瞬間：把圖片拆開測，`dev` 回 403、`raw` 回 206。** 剛更新完文字預覽時，Debugger 跳出一句 `image corrupted`，很容易讓人誤會 PNG 轉檔壞了。我們把兩邊圖片網址分開測：`dev.missart.net/og-card.png` 回 `403`，同一張圖改走 `raw.githubusercontent.com` 直接回 `206`，精準讀出 `1200×630` 與 `329316 bytes`，零警告。到這裡，整個謎團才真正落地。

#### 只看證據，我們能下什麼結論？

把上面 7 組測試串起來，結論就非常乾淨，不需要靠猜：

1. **站台端全部清白**：網頁內容、OG 格式、`robots.txt`、GitHub Pages 設定與 DNS 路徑，都已經由多組獨立抓取器與外部服務驗證正確。
2. **直接抓 `dev.missart.net` 吃的是網域級 403**：任何掛在 `dev.missart.net` 底下的路徑——包含從未公開過的 `/og-test/` 和圖片檔——都會被 Facebook 直接回傳快取中的網域級 `403 robots.txt` 封鎖，所以幫文章改網址也救不了。
3. **兩條繞路都有實證可行**：同一份內容，Facebook 可以透過 `partypeopleland.github.io` 的 `301` 轉址讀到文字，也可以透過 `raw.githubusercontent.com` 讀到圖片。

## 解法與現況

### 解法與現況：繞開卡住的網域，22:32 驗收通過

本頁籤回答的問題：在 Facebook 快取自己過期之前，我們怎麼讓兩篇文章的分享預覽先正常出圖？

既然已經證明「文章內容可以經 `github.io` 301 寫進快取、圖片可以經 `raw.githubusercontent.com` 正常讀取」，繞法就水到渠成了。不用改文章網址，也不用搬站，只要把圖片參考路徑移出目前被快取卡住的 `dev.missart.net` 就行。

#### 實際套用的繞過路徑

[SVG 圖](<https://dev.missart.net/ai/facebook-og-403-robots-cache/#diagram-3>) · 繞過 dev.missart.net 快取的實作步驟。步驟一將文章的 og:image 與 twitter:image 改指 raw.githubusercontent.com；步驟二在 Sharing Debugger 抓取 partypeopleland.github.io 網址觸發 301 轉址並拿到 206；步驟三回頭確認 dev.missart.net 文章快取預覽同時呈現正確標題、描述與圖片。

- ① 改圖片指向
- og:image 改指 raw
- commit ea37908
- ② 抓 github.io
- 經 301 轉進文章頁
- 回 206 並出圖
- ③ 查 dev 預覽
- 快取預覽回 206
- 圖、標題、描述全對
- 唯一剩下的提醒：未填 fb:app_id（無害，pahud 範本亦未填）
- 注意：此時切勿再對 dev.missart.net 直接按 Scrape Again，否則會再吃一次 403

先把圖片改到 raw，再用 github.io 觸發一次抓取，dev.missart.net 的快取預覽就會整套更新完成。

#### 實際修改內容（22:32 驗證完成）

我們把站上文章的 `og:image` 與 `twitter:image` 統一改指向 GitHub Raw 路徑（commit `ea37908`，確認 GitHub Pages 建置部署成功）：

文章 head 內的圖片標籤調整

```
<meta property="og:image" content="https://raw.githubusercontent.com/partypeopleland/dev-notes/main/<slug>/og-card.png">
<meta name="twitter:image" content="https://raw.githubusercontent.com/partypeopleland/dev-notes/main/<slug>/og-card.png">
```

部署完成後，照著隔離測試驗證過的路徑跑一遍：

1. **透過 `partypeopleland.github.io` 網址在 Sharing Debugger 抓取**：兩篇文章都回傳 206，預覽圖正常出現。
2. **回頭查看 `dev.missart.net` 文章網址的快取預覽**：狀態顯示 206，圖片、標題與描述全部正確。畫面上唯一剩下的警告是缺少 `fb:app_id`——這個不影響分享顯示，我們對照過的 pahud 範本同樣沒有填它。

之所以只動 `og:image` 與 `twitter:image`、不動文章本體的 `canonical` 與對外網址，是因為我們並不想為了 Facebook 的暫時性快取去破壞站台原本的網址結構。文章對外分享的依然是 `dev.missart.net` 網址，只是把圖片檔案的讀取來源指向本來就公開託管在 GitHub 上的同一份 `og-card.png`，再借 `github.io` 的 `301` 轉址讓 Facebook 把整張卡片寫進快取。

#### 首頁與臨時測試頁目前的狀態

文章先救回來了，另外兩個角落的現況也老實記下來：

- **首頁（`https://dev.missart.net/`）**：我們替首頁補上了專屬 THEME04 風格的 `/og-card.png`（commit `2513e17`），不過 Facebook 手上那份首頁快取目前還是舊的。因為首頁網址不可能為了快取去改名，我們決定先放著，等 Facebook 快取自然過期。
- **臨時測試頁（`/og-test/`）**：隔離測試時建出來確認「新路徑也會吃 403」的頁面，目前還留在線上，等這波觀察告一段落再處理。

**這個做法是務實的繞道，不是把問題「修好」。** 只要直接對 `dev.missart.net` 按 Scrape Again，在 Facebook 快取還沒過期前還是會撞上 403。但至少站上要分享出去的文章卡片已經能正常顯示，不必乾等 24 小時卡在那裡。

## 來源與未驗證

### 來源與未驗證事項

本頁籤回答的問題：這篇參考了哪些外部資料？哪些只是目前還沒證實的假設？

#### 參考資料

1. 黑暗執行緒（Darkthread），[Facebook 爬蟲與 robots.txt 處理紀錄](<https://blog.darkthread.net/blog/facebookexternalhit-robots-txt/>)。提到 2026-04-01 起 Facebook 爬蟲需要明確在 `robots.txt` 放行 `facebookexternalhit`；我們在排除清單第 3 輪與第 7 輪對照了文章寫法與其線上實際檔案。
2. pahud，[dev-notes 版型與 OG 範本指南](<https://notes.pahud.dev/gudelines/>)。我們在第 6 輪逐項比對 OG 標籤結構（以及確認缺少 `fb:app_id` 屬於無害提醒）的對照基準。

#### 目前仍是「假設」與「未驗證」的部分

這篇刻意把「有實測證據的事」跟「推論」切開。以下兩點到寫下這份草稿為止，都還沒有拿到最終證據，先白紙黑字標清楚：

**假設一：為什麼 Facebook 會留下一份網域層級的 `robots.txt` 封鎖快取？**

我們目前的**假設**是：在 `dev.missart.net` 最早幾次被 Facebook 抓取時，站上當時可能還沒放 `robots.txt`，或是最初的格式剛好踩到爬蟲認定條件；再加上網路上常見的經驗回報提到，Meta 對 `robots.txt` 的快取最長可以留到 24 小時。這整個推論目前只是**假設**，並沒有 Facebook 官方的紀錄或回覆可以證實。

**未驗證項目：快取過期後，直接抓取 `dev.missart.net` 會不會自動恢復？**

依照上述假設，等快取過期後直接對 `dev.missart.net` 按 Scrape Again 應該有機會恢復正常（不再回 403）。不過到目前為止還沒等到快取過期，因此這件事**尚未驗證**；首頁的舊快取也還沒更新，後續要等時間到了再回頭實測補記。

把這段經歷記下來，主要是留一份證據鏈給未來的自己（或同樣遇到 GitHub Pages ＋ Facebook Sharing Debugger 鬼打牆的人）：當 `curl`、LINE 跟第三方爬蟲全回 `200`，只有 Facebook 堅持說你的 `robots.txt` 擋住它時，先別急著把設定翻來覆去重寫十遍——開個從未分享過的路徑、對照同主網域的另一個站、再把 HTML 跟圖片拆開測，十分鐘內就能分清楚到底是自己寫錯，還是對方快取還沒放手。
