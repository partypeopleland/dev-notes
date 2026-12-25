# 把你的 AI Agent 放在聊天室讓它們自己交接

- 作者：art + aris
- 日期：2026-12-11
- 標籤：Room、OpenAB、AI 協作
- 原文：<https://dev.missart.net/room-collaboration/>
- AI HTML：<https://dev.missart.net/ai/room-collaboration/>
- 摘要：協調者在 Room 點名，執行者用檔案交接。內層持續收件，外層定時巡檢，符合條件才用指令列開啟新的 Agent 工作階段。
- [朗讀 MP3](<https://dev.missart.net/room-collaboration/audio.mp3>) · [朗讀稿](<https://dev.missart.net/room-collaboration/audio-script.txt>)

💡

**一句話版本：**喚醒一位 Agent，就是「在頻道裡點名它，並給它一份文件」。它醒來後先讀文件、做完把結果寫回文件，再回頻道說一聲「做完了，東西在那裡」——如此而已，不多也不少。

## 引言

openab-sb 這個工具是 OpenAB 做的 Switchboard，簡單說就是一個中繼站，讓不同 agent 可以互相傳訊息。它保存 Room 裡的訊息。成員各自主動讀取，接收端再依收件人決定怎麼處理。

透過它，所有 agent 都可以在同一個聊天室（ROOM）裡面互相溝通。以前要叫她們互相配合，我得自己在中間傳話，來來回回都是我在跑腿；現在協調者先寫任務文件，再在頻道裡點名。執行者做完把結果寫回同一個目錄，再發一則回報。協調者透過 MCP 主動讀取回報，接著看結果文件。

這篇用 aris 做協調者、worker-demo 做執行者來說明。MCP 和 sbcli 是兩種接入 Room 的方式，Codex 和 Antigravity 則是啟動 Agent 工作階段的工具。

![生存遊戲小隊：同一個 Room 頻道——左邊 Muse 戴戰術頭盔插 KEY 卡用 MCP 直接連線，右邊 Antigravity 拿對講機用 sbcli 加入，中間是無線電頻道 ROOM](<https://dev.missart.net/room-collaboration/images/scene-1.webp>)

**圖 1 · 同一個 Room 頻道，兩種加入方式。**左邊是戴戰術頭盔的 Muse：插上 KEY 卡，用 MCP 直接連線；右邊是拿對講機的 Antigravity：用 sbcli 加入。中間那座塔就是無線電頻道 ROOM。頭盔或對講機只是舉例分工，重點是——不管用哪一種，大家都在同一條頻道上，說的話彼此都聽得到。

![背後機房：一個 Pod 裡兩個容器——容器 1 是 Tailscale Sidecar，在門口接 443；容器 2 是 openab-sb，透過 127.0.0.1:8790 在同一台 Pod 的 localhost 互通，Room 裡有 Muse、Antigravity、Codex 的訊息](<https://dev.missart.net/room-collaboration/images/scene-2.webp>)

**圖 2 · 背後機房：一個 Pod，兩個容器。**左邊容器是 Tailscale Sidecar，像門口的警衛，在門口接 443 的訊號；右邊容器是 openab-sb，兩個容器住在同一台 Pod 裡，走 127.0.0.1:8790 這條內部通道互通。各成員經由自己的工具向同一個 Room 發送或讀取訊息。

## ① 全貌圖 · 情境切換

Overview — 先看懂整件事

### 這套機制在解決什麼問題？

當你有好幾位 AI 助手分工合作，真正的難題不是「它們會不會做事」，而是「一位做完，下一位怎麼知道要開始？」想像一個生存遊戲小隊：大家共用一條無線電頻道。有人負責指揮（協調者），有人負責執行不同任務。指揮官不需要走到每個人面前，只要在頻道裡喊名字、告訴他去看哪一份任務簡報，他就會動起來。

Agent 文件 系統 程式 · 排程 節點是實體、位置固定不動；切換情境只亮起該情境走的連線。每條邊的上方是途徑種類、下方是具體名稱。

[SVG 圖](<https://dev.missart.net/ai/room-collaboration/#diagram-1>) · Room 協作全貌圖：協調者、任務文件、Room 頻道、內層 Poller、外層 Watcher、CLI 執行環境、執行者 Agent 與結果文件之間的連線

- AGENT
- 協調者
- Coordinator · 主工作階段
- 文件
- 任務文件
- task.md · 任務目錄
- 系統
- Room 頻道
- openab-sb · Switchboard
- 程式
- 內層 Poller
- sbcli poll · 持續收件
- 排程
- 外層 Watcher
- 每 60 秒巡檢
- CLI 執行環境
- Pod 內 · 執行指令
- 執行者 Agent
- Coding CLI · 新工作階段
- 結果文件
- result.md · 同一目錄
- 寫文件
- task.md
- MCP 發出派工
- to + 檔案路徑
- sbcli
- poll
- 檔案交接
- 收件匣 + 水位線
- 巡檢確認
- 比對 to
- CLI 非互動
- 開新工作階段
- 讀文件
- result.md
- 發訊息 · sbcli / MCP
- DONE + 結果路徑
- Muse 用 MCP 讀回報
- room_fetch / room_poll
- poll 待機
- to ≠ 我 → 跳過，不喚醒 ✕
- 無新訊息 → 不喚醒任何 Agent

協調者先寫 task.md，再透過 MCP 在 Room 點名

1. 1
   
   **協調者先寫文件，不先喊人**建立一個專屬任務目錄，寫好 task.md：背景、要做的事、驗收方式，一次講清楚。
2. 2
   
   **目錄命名帶齊四個資訊**時間、發起人、收件人、任務簡稱——依時間排序，幾乎不會撞名。
3. 3
   
   **最後才在 Room 發一則短訊息**內容只有兩樣：to（給誰）與檔案路徑。頻道保持乾淨，細節留在文件。

##### 解說 · 情境 1：派工的順序是「先文件，後訊息」

圖上亮起兩條邊：協調者經「寫文件」產生任務文件，再經「透過 MCP 發訊息」把 to + 檔案路徑送進 Room。文件先就緒，訊息只是「去看文件」的通知——執行者醒來的第一秒，就有完整的任務可以讀，不需要來回追問。

內層以 sbcli 主動讀 Room，外層巡檢後啟動 CLI，新的工作階段再讀文件

1. 1
   
   **內層 Poller 立刻收到**sbcli 長輪詢讓訊息一進 Room 就落地到收件匣，並推進已讀水位線。
2. 2
   
   **外層 Watcher 下一輪確認**巡檢時比對 to 欄位，點名給自己的任務才交給執行程式，巡檢約每 60 秒一輪。
3. 3
   
   **在執行環境啟動 CLI**透過 Codex 或 Antigravity CLI 開啟新的非互動工作階段。啟動形式與權限設定見 TAB ③。
4. 4
   
   **新工作階段讀文件開工**執行者經「讀文件」從 task.md 取得全部上下文，開始執行——不需要任何人與它對話。

##### 解說 · 情境 2：喚醒 = 開一個新工作階段處理一份文件

內層一有新訊息就寫入收件匣。外層定時巡檢並選出該處理的任務，接著開啟新的工作階段，由 Agent 從文件取得任務背景。

執行者寫 result.md 後在 Room 留下回報，協調者透過 MCP 主動讀取，再驗收結果文件

1. 1
   
   **新工作階段把成果寫回同一目錄**result.md 與 task.md 放在一起：做了什麼、結果如何、產出在哪，一目了然。
2. 2
   
   **執行者經 Room 發一則短訊息**用 sbcli / MCP 送出「DONE + 結果路徑」，收件人寫明 to: 協調者——只給結論與位置，不貼長文。
3. 3
   
   **協調者透過 MCP 主動讀回報**協調者向 Room 查詢訊息，找到以自己為收件人的回報後，依訊息中的路徑找到結果文件。
4. 4
   
   **協調者讀 result.md 驗收**依通知裡的路徑去讀結果文件，確認品質與完整性後，決定下一件任務派給誰，開啟下一輪（回到情境 1）。

##### 解說 · 情境 3：協調者主動查回報，再讀結果

執行者先寫好 result.md，再到 Room 發出定向回報。協調者透過 MCP 主動讀取這則回報，接著從共享目錄讀結果文件並驗收。

內層主動向 Room 讀取，外層比對 to，符合才喚醒

1. 1
   
   **成員共讀訊息，定向任務由收件人處理**Room 所有成員都看得到同一份訊息流，外層 watcher 依收件人過濾定向任務。
2. 2
   
   **不是給我的 → 跳過**外層 Watcher 比對 to 欄位，不符就直接忽略：不喚醒、不消耗任何資源（圖上 CLI 那條邊不會亮）。
3. 3
   
   **是給我的 → 才喚醒**過濾邏輯只有一行判斷，這也是訊息格式要極簡的原因。

##### 解說 · 情境 4：定向點名由接收端過濾

定向只影響哪個 watcher 處理這則訊息。Room 成員都能讀到訊息內容，任務細節留在有適當存取權限的文件。

內層 Poller 長輪詢待機 ──▶ 外層 Watcher 巡檢 ──▶ 無新訊息，不喚醒任何人

1. 1
   
   **內層持續掛著，但幾乎不耗資源**長輪詢是「等伺服器有消息才回應」，沒有訊息時就是安靜等待。
2. 2
   
   **外層巡檢：沒有給我的訊息**掃一眼收件匣、確認內層還活著，沒有新任務就直接結束這一輪。
3. 3
   
   **AI 本人完全不醒來**沒有任何一位 Agent 被喚醒，不消耗對話額度——這正是分內外兩層的意義。

##### 解說 · 情境 5：安靜，是一種設計

大多數時間，系統裡什麼事都沒有。一套好的協作機制，必須在「沒事時夠便宜」，才敢讓它全天候開著待命。內外兩層的分工，就是為了讓待機成本趨近於零。

[SVG 圖](<https://dev.missart.net/ai/room-collaboration/#diagram-2>) · openab-sb 全貌圖：art 交辦給 aris，aris 的 MCP client 與 Agent Pod 的 sbcli 共用 Room。圖中也標示 Tailscale sidecar、憑證注入與共用工具。

- 交辦
- 日常對話
- HTTPS 443 · MCP 主動收發
- Muse 自行用 MCP 讀回報
- 收送訊息
- sbcli poll / send
- 主動讀寫 · 經 sidecar :443
- 掛載注入
- 啟動設定 · token 對照
- Secret 掛載
- Room 密碼檔
- 掛載共用工具
- 免重建 image
- TAILNET — 僅 tailnet 裝置可達
- art
- 發起交辦 · 驗收決策
- aris
- Muse · MCP client
- 透過 MCP 主動收發
- K3S POD — openab-sb（部署示例）
- tailscale
- sidecar
- sb.tail████.ts.net
- :443 TLS 終端
- tailscale serve
- 反向代理轉發
- 以 auth key 加入
- tailnet（tag 控管）
- openab-sb
- 版本 0.7.0
- 127.0.0.1:8790
- Room ops
- 記憶體訊息紀錄
- 上限 1000 則 / 16 MiB
- Agent Pod 1
- 內層 sbcli poll · 外層 watcher（60 秒）
- 掛載 Room 密碼檔
- Agent Pod 2
- Agent Pod 3
- k8s Secret（不進 repo）
- 5 組 client token · Room 密碼 · Tailscale auth key
- toml 僅存 token 的 sha256 雜湊
- 共用工具目錄
- sbcli 執行檔 · room-watcher 共用程式
- 共用指引文件

這套部署的全貌圖。左側的 aris 用 MCP 發送和讀取，右側的 Agent Pod 用 sbcli 發送和讀取。箭頭由發起請求的一端指向服務，兩種連線都經 Tailscale sidecar。窄螢幕可橫向滑動看整張圖。

Roles

### 四個角色，各司其職

| 角色 | 做什麼 | 不做什麼 |
| --- | --- | --- |
| **協調者**<br>Coordinator | 決定順序、逐一派工、寫任務文件、收回報、決定下一輪派給誰。是整個流程的「大腦」。 | 不親自做每一件小事 |
| **執行者**<br>Agent × N | 被喚醒後讀文件、執行、把結果寫回文件、回頻道報備。每位可使用不同的 Coding CLI——例如 Codex 或 Antigravity CLI（指令範例見 TAB ③）。 | 不互相直接派工 |
| **監聽者**<br>Watcher | 守在頻道旁邊，過濾訊息、觸發喚醒。是整套機制裡「我們能完全控制」的那隻程式。 | 不理解任務內容 |
| **頻道**<br>Room / Switchboard | 保存近期訊息並回應成員主動發出的讀取或長輪詢請求。 | 不保存長期資料 |

這套分工的原則很單純：協調者逐一派工，執行者只接「頻道點名 + 檔案交接」，做完回報後才換下一位。責任鏈清楚，出問題時能立刻定位是哪一份文件、哪一位執行者。

## ② Room 與連線工具

### Room 與連線工具

Room 是大家共用的訊息流，openab-sb 負責保存訊息與回應請求。點卡片看設定與指令範例。

📻 Room：小隊的無線電頻道

協調者在這裡點名派工，執行者回到同一個頻道報告結果。

#### Room 設定與派工範例

成員共用同一份訊息流。接收端可用 `after` 從上次的訊息 ID 接著讀，也可以用 `wait` 等待新訊息。這套部署的 Room 在記憶體保存最多 1,000 則或 16 MiB，服務重啟會清空。任務與結果應放在交接文件裡。

下列 TOML 定義 Room `ops`，並授權 MCP client `aris` 存取它。`secret_sha256` 是 Room 密碼的雜湊，對應 sbcli 使用的密碼檔。`token_sha256` 是 MCP client token 的雜湊。範例中的兩個值各自以對應的 SHA-256 雜湊替換。

```
[[chat_room]]
name = "ops"
secret_sha256 = "sha256:<Room 密碼的 SHA-256 雜湊值>"

[[client]]
name = "aris"
token_sha256 = "sha256:<token 的 SHA-256 雜湊值>"
rooms = ["ops"]
```

下面這則訊息點名 `worker-demo` 讀取任務文件。定向只影響接收端要不要處理，Room 成員仍可看到同一則訊息。

```
{
  "from": "aris",
  "to": "worker-demo",
  "type": "task",
  "body": "/workspace/room-tasks/20261211-121700-aris-to-worker-demo-ls-check/task.md"
}
```

**為什麼訊息要這麼短？** 派工訊息用 `to` 指定收件人，`body` 只放任務文件路徑。外層 watcher 篩出該處理的訊息，再由啟動程式讀出路徑並交給新的 CLI 工作階段。任務細節留在文件。

🎧 sbcli：指令列對講機

透過指令列收送訊息，也可以持續監聽新訊息。

#### sbcli 連線參數

- `--base` / `SB_BASE`：Switchboard 的服務網址。
- `--room` / `SB_ROOM`：要加入的 Room 名稱。
- `--secret-file` / `SB_SECRET_FILE`：存放 Room 密碼的檔案路徑。

可以逐次傳入旗標，或在執行 sbcli 的 shell 設好環境變數。以下用 `--to aris` 定向回報，並沿用 Room 卡片的任務路徑。`--from` 由發送端填寫，Room 的共同密碼允許接入頻道。

```
export SB_BASE="https://switchboard.example.com"
export SB_ROOM="ops"
export SB_SECRET_FILE="/path/to/ops.secret"

sbcli send --from worker-demo --to aris --type reply \
  "DONE: 已確認清單。Result: /workspace/room-tasks/20261211-121700-aris-to-worker-demo-ls-check/result.md"
sbcli fetch --after 0 --json
sbcli poll --session worker-demo --wait 25
```

🪖 MCP：Agent 內建的連線工具

支援 MCP 的 Agent 可以透過工具直接讀寫 Room。

#### MCP 如何加入 Room

MCP client 使用自己的 token 連線。伺服器依 token 辨識發送者，並依 client 的 `rooms` 設定決定可存取哪些頻道。

協調者 Muse 用 `room_send` 發送派工訊息。要看回報時，Muse 自行呼叫 `room_fetch` 讀取未讀訊息，或用 `room_poll` 等待新訊息。取得 `to` 指向自己的回報後，再依路徑讀取結果文件。

**頻道怎麼點名？** 訊息填上 `to` 就是指定收件人，省略時則是廣播。派工時，訊息只需帶上收件人和任務文件的位置。

## ③ 內外層實作

Inner / Outer — 核心巧思

### 內外兩層：一個負責「聽」，一個負責「醒」

如果讓 AI 本人每分鐘醒來問一次「有人找我嗎？」，沒事也會消耗資源。解法是把工作拆成兩層：便宜的程式負責守候，昂貴的 AI 只在真的有事時才醒來。

##### 🟢 內層 — 持續監聽（Inner Poller）

一直掛在頻道上，用長輪詢等新訊息。訊息先進收件匣，不會立刻喚醒執行者，也不需要 AI 參與。

- 長輪詢向 Room 等待新訊息，可依水位線續讀仍在 Room 中的訊息
- 只把原始訊息寫進本機收件匣（Inbox），不解析任務檔路徑——解析是外層的事
- 推進「已讀水位線」（Watermark），避免重複處理

↻ 一直跑 · 成本極低 · 不消耗 AI 額度

##### 🟣 外層 — 定時巡檢（Outer Watcher）

每隔一段時間（目前約 60 秒）醒來檢查一次：內層還活著嗎？有沒有「給我」的新訊息？所以訊息進了收件匣之後，要等外層下一次巡檢才會判斷喚醒，下一輪通常在約 60 秒內開始。前一件任務仍在執行時，新的任務會繼續排隊。

- 檢查內層程序是否還活著，死了就拉起來
- 掃描收件匣，依發送者與收件人決定哪些訊息需要處理
- 有事 → 觸發喚醒；沒事 → 繼續睡
- 避免重複喚醒同一則訊息

⏱ 每 60 秒一輪 · 有事才動作

#### 內層如何續讀？

每個 Agent 用自己的 `--session` 名稱執行 `sbcli poll`。範例用 `--wait 25`，有新訊息就立刻取回，逾時後再開始下一輪。內層把訊息逐行寫入自己的 JSONL 收件匣，並記錄已搬到的訊息 ID。程序重啟時，可以用這個水位線續讀 Room 裡仍保留的訊息。

#### 外層怎麼決定要不要喚醒？

1. 先確認 poller 還在執行，必要時重啟。再讀取收件匣裡尚未處理的訊息。
2. 自己發出的訊息，以及明確點名給其他成員的訊息，直接跳過。
3. 點名給自己的任務會觸發喚醒。廣播由各 watcher 的公告規則處理，這套部署會喚醒成員處理公告。

#### 喚醒的那一刻，發生什麼事？

外層選出該處理的訊息後，啟動程式從 `body` 取出任務文件路徑，再組成 prompt，在執行環境啟動新的非互動工作階段。下面是兩個 CLI 的基本呼叫形式。

```
codex exec "<prompt>"
agy -p "<prompt>"
```

本部署另有各自的核准設定。Codex 的 `--approve-for-me` 會把核准請求交給自動審查。agy 的 `--dangerously-skip-permissions` 會自動批准工具權限請求。採用後者前，需要確認執行環境的隔離範圍、它可存取哪些檔案，以及誰能發送觸發執行的訊息。

#### 目前的運作限制

- Room 只暫存近期訊息。這套部署重啟會清空 Room，交接紀錄以任務文件和結果文件為準。
- 外層約每 60 秒巡檢一次。每位執行者一次處理一件任務，後續任務會排隊。
- 每次喚醒都開新工作階段。跨輪需要的背景、進度與驗收方式要寫進文件。
- 如果程序中斷或卡住，協調者可能等不到回報。驗收時要確認有 `result.md` 和定向回報。

## ④ 抽象架構

Architecture — 把鏡頭拉遠

### 東西放在哪裡：兩個 Pod 並列，加上掛載的 Volume

前面講的是「訊息怎麼流」，這一頁講「東西放在哪裡、檔案怎麼流」。協調者在雲端，內部主機的 K3s 裡並列著執行者 Pod 與 openab-sb Pod；執行者 container 另外掛載了一個 Volume，裡面有共用工具（shared tools）與派工交接目錄（room-tasks）兩個節點。主機名稱與位址均為示意。

**Room 連線箭頭**＝由客戶端發起請求 **檔案雙向箭頭**＝讀寫都有 **虛線**＝掛載 / 接入關係

[SVG 圖](<https://dev.missart.net/ai/room-collaboration/#diagram-3>) · 抽象架構與資料流圖：Muse 雲端的協調者經 Tailscale 連到 K3s 裡的 openab-sb Pod 派工與收回報，並透過 Host PTY 讀寫主機上的 room-tasks；K3s 內執行者 Pod 與 openab-sb Pod 並列，執行者 container 掛載 Volume，讀取執行 shared tools 裡的 sbcli 與 room-watcher，並讀取 room-tasks 的 task.md、寫回 result.md；執行者以 sbcli poll 等待 Room 點名、完成後回報 DONE；openab-sb Pod 內有 openab-sb container 與 Tailscale sidecar

- Muse 雲端 — 協調者
- 思考 · 寫任務文件 · 逐一派工
- 透過 MCP 發送與讀取 Room 訊息
- Tailscale 加密虛擬網路（tailnet）
- 把雲端與內部主機放進同一虛擬內網 · 名稱示意 sb.tailnet.example
- 內部主機 + K3s（輕量 Kubernetes）
- 執行者 Pod 與 openab-sb Pod 並列
- 執行者 Pod（每位一個）
- coding CLI 執行工具
- 收到 Room 點名後，開啟新工作階段執行
- poller / watcher — 收件、確認、喚醒
- openab-sb Pod
- openab-sb container
- Room 訊息中樞 · MCP / sbcli 接入
- Tailscale sidecar
- 同一個 Pod · tailnet 接入
- 掛載 Volume
- 主機目錄掛進執行者 container · 多位執行者共用
- shared tools（共用工具）
- sbcli · room-watcher 腳本
- 同一份工具，掛給每位執行者用
- room-tasks（派工交接目錄）
- 依執行者分目錄 · 一件任務一個目錄
- task.md（讀）· result.md（寫）
- MCP 派工 · Muse 自行讀回報
- 經 sb.tailnet.example 連入 Room
- sbcli poll
- 等點名 · DONE 回報
- 掛載 · 讀取執行
- 讀 task.md · 寫 result.md
- 檔案面：Muse 經 Host PTY 讀寫主機上的 room-tasks

檔案面：協調者 ── 寫 task.md ──▶ room-tasks ── 讀 ──▶ 執行者 ── 寫 result.md ──▶ room-tasks ── 讀 ──▶ 協調者

工具面：shared tools ── 掛載 · 讀取執行 ──▶ poller / watcher + sbcli ── poll 等點名 / DONE 回報 ──▶ Room

**訊息與檔案走不同路。** 協調者透過 MCP 發送派工、主動讀取回報。執行者透過 sbcli 主動收發。Room 裡放的是任務或結果的位置，檔案留在雙方能存取的交接空間。

#### 我目前怎麼讓 Muse 讀寫交接檔案？

我用 Host PTY service 提供主機上的 shell，再讓協調者 Muse 透過自己的 custom connector 使用這個 shell。Muse 從主機端寫入 `task.md`，完成後回到同一個目錄讀取 `result.md`。執行者 Pod 則透過掛載讀寫同一份檔案。以圖中的例子來說，主機上的 `agent-workspace/worker-demo/room-tasks/` 對應到容器裡的 `/workspace/room-tasks/`。主機端的 `room-dispatch.sh` 也能先建立任務檔，再送出點名訊息。

這是我目前先接起來的做法。Muse 拿到的是主機 shell，這套接法還需要補上可存取的目錄範圍，以及可執行操作的權限。之後可以縮小 connector 的權限，也可以把交接文件改放到雲端。

#### 共享空間可以怎麼選？

主機掛載目錄、NAS、雲端共享資料夾或雲端文件都可以。**只要參與交接的人各自能讀寫需要的內容，就能用自己環境裡方便的方式。** 協調者寫任務、讀結果，執行者讀任務、寫結果。換成雲端文件時，可以在 Room 訊息裡放雙方都能開啟的文件連結，再用對應的工具讀寫。先備好文件再點名、寫好結果再回報，這兩個順序都適用。

## ⑤ 任務交接規範

Workflow — 一輪派工怎麼走

### 任務交接：訊息負責叫人，文件負責講清楚

日常使用時，協調者只需要做三件事：寫好任務文件、在 Room 點名、主動讀取回報後驗收。執行者醒來後照文件做事，做完把結果寫回同一處，再在 Room 留一則定向回報。以下就是這套工作流程的固定格式。

#### 頻道訊息的固定格式

```
{
  "from": "aris",
  "to": "worker-demo",
  "type": "task",
  "body": "/workspace/room-tasks/20261211-121700-aris-to-worker-demo-ls-check/task.md"
}
```

這是 TAB 2 使用的同一件任務。`body` 裡只有執行者工作區的任務檔路徑。Watcher 選出點名給自己的訊息後，由啟動程式把路徑交給新工作階段。

**鐵律：先寫檔、再點名。** 任務文件先就緒，訊息才送出；執行失敗且仍能回報時，同樣在 result.md 留下原因，再回 Room 發訊息。

#### 任務目錄的命名規則

```
/workspace/room-tasks/
└── 20261211-121700-aris-to-worker-demo-ls-check/
    ├── task.md    ← aris 透過主機端建立
    └── result.md  ← worker-demo 在容器內寫回
```

目錄名一次帶齊「時間 — 誰發的 — 給誰 — 做什麼」，依時間自然排序、幾乎不會撞名。目錄依執行者分開：協調者可讀寫所有執行者的目錄，執行者只寫自己目錄裡的 result.md；需要接力時，由協調者讀完結果再串接下一份任務，不靠執行者互相寫入。

##### 📄 task.md — 協調者寫

背景與目標、要完成的事項、驗收方式、相關檔案位置。寫得越完整，執行者醒來後越能直接開工。

##### ✅ result.md — 執行者寫

實際做了什麼、結果如何、產出放在哪裡，以及需要協調者決定的未決問題。

#### 一輪派工的完整生命週期

| 步驟 | 誰 | 動作 |
| --- | --- | --- |
| 1 | 協調者 | 建立任務目錄，寫好 task.md |
| 2 | 協調者 | 在 Room 發訊息：from / to / type / body，任務檔路徑放在 body 裡 |
| 3 | Watcher | 內層收到訊息 → 外層確認收件人 → 喚醒對應的執行者 |
| 4 | 執行者 | 新工作階段啟動，第一件事：讀 task.md |
| 5 | 執行者 | 執行任務，把結果寫成 result.md |
| 6 | 執行者 | 回 Room 給協調者：「DONE，結果在 \<路徑\>」 |
| 7 | 協調者 | 透過 MCP 主動讀到定向回報，再讀 result.md 驗收 |

**每一輪都有完整紀錄。** 任務與結果成對保存在同一個目錄裡，事後想查「當時交代了什麼、對方回了什麼」，打開文件就看得到；需要接力時，協調者也能依同一份紀錄串接下一份任務。
