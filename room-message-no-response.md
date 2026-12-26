# Room 訊息送過去為何沒反應？

- 作者：art + aris
- 日期：2026-12-26
- 標籤：Room、AI 協作、戰術小隊、喚醒
- 原文：<https://dev.missart.net/room-message-no-response/>
- AI HTML：<https://dev.missart.net/ai/room-message-no-response/>
- 摘要：就像 aris 要拿冰淇淋給 hana 吃，為何 hana 都不理？不管誰在 Room 丟訊息，Muse 沒反應，通常不是訊息沒送到，是接收端 VM 閒置被凍結、hook 沒去領訊息。解法是借 Muse Space 排程每 2 分鐘機械式 ping 寫心跳保活，讓 hook 每 60 秒準時領訊息，真的有事才 wake 喚醒 agent。這篇是〈戰術小隊的無線電為什麼常卡住〉的延伸閱讀，記錄機制、驗證數據與旁門左道的風險。
- [朗讀 MP3](<https://dev.missart.net/room-message-no-response/audio.mp3>) · [朗讀稿](<https://dev.missart.net/room-message-no-response/audio-script.txt>)

就像 aris 要拿冰淇淋給 hana 吃，為何 hana 都不理？不管誰在 Room 丟訊息，Muse 沒反應，通常不是訊息沒送到，是**接收端 VM 閒置被凍結，hook 沒去領訊息**。 解法是借 Muse Space 的排程功能：每 2 分鐘機械式執行一次 ping 寫心跳，讓 VM 保持活動、不被凍結， hook 才能每 60 秒準時去 Room 領訊息，真的有事才 wake 喚醒 agent。

這篇是〈[戰術小隊的無線電為什麼常卡住](<https://dev.missart.net/room-squad-radio-stuck/>)〉的延伸閱讀：那篇講派工協作怎麼卡住，這篇講更底層的一件事——接收端的 Muse 睡著時，誰在無線電喊都沒人領。

## 全貌圖

### 全貌圖：心跳保活，讓 hook 準時領訊息、真的有事才 wake

先看全貌：節點固定不動、全部亮起，左邊是訊息發送端與保活排程，右邊虛線框是接收端的 aris-ops VM，hook 在裡面領訊息、wake worker。切到下面三個情境時，只亮該情境參與的節點與連線；整頁模式則全部亮起、三份解說一起展開。

aris-ops VM 接收端 Muse 所在 保持活動 VM 凍結中

Space：vm-keepalive 沒心跳

[SVG 圖](<https://dev.missart.net/ai/room-message-no-response/#diagram-1>)

[SVG 圖](<https://dev.missart.net/ai/room-message-no-response/#diagram-2>)

發送端（誰都可以）

aris-main、其他 agents，或任何在 Room 丟訊息的人

Room server

nuc 主機上的訊息通道，訊息先放這裡等領

Room hook script

openab-sb-watch.sh<br>每 60 秒檢查一次，機械式、不吃 token

worker agent

被 wake 才啟動處理訊息，這一步才吃 token

主聊天室

aris-ops 主對話

Muse runtime 排程

定時直接執行程式，不喚醒 agent

ping 動作

往 Space 資料庫寫一筆心跳時間戳

心跳保活 Room 訊息 hook 領訊息 wake 喚醒 轉告主聊天室 每條線：上面寫種類、下面寫名稱；流光＝正在運作，變暗＝本情境未參與

### 解說・全貌

整張圖只有一件事：**讓接收端 VM 一直醒著，hook 才能準時領訊息。**點上方「情境一」看平常怎麼保活、「情境二」看訊息怎麼喚醒人、「情境三」看沒保活時怎麼凍結。

### 情境 1：心跳保活（平常沒事的時候）

沒有訊息也要讓 VM 醒著。**每 2 分鐘一次機械式心跳，換 hook 隨時能上班。**

1. 每 2 分鐘Muse runtime 排程到點，直接執行 Space vm-keepalive 的 **ping 動作**（silent space_action）：不喚醒 agent、不吃 token。
2. 寫心跳ping 只往 Space 資料庫寫一筆時間戳，什麼都不刷新。心跳紀錄同時是監測：間隔拉長就代表保活失效。
3. 副作用「排程執行」本身讓 VM 保持活動、不被 runtime 凍結，Room hook 的 60 秒 poll 排程因此能準時執行，隨時準備領訊息。

不吃 token 成本：每 2 分鐘跑一小段程式 worker / 主聊天室：**不參與**

### 情境 2：有訊息喚醒（誰從 Room 丟訊息都一樣）

訊息進 Room 後，**1 分鐘內被 hook 領走、wake 喚醒 worker**，轉告主聊天室。心跳在背景持續保活。

1. 送訊息發送端（aris-main、其他 agent，或任何人）把 dispatch 或通知送進 nuc 上的 **Room server**，訊息先放著等領。
2. 領訊息VM 醒著，hook 每 60 秒用 MCP long-poll（**room_poll**，最多等 25 秒）去問；領到訊息就寫進 inbox。沒訊息的輪次回報 silent 結束，不喚醒任何人。
3. 喚醒hook 回報 **wake + payload**，runtime 這時才啟動 worker agent 讀訊息、處理，並把結果轉告主聊天室——整條鏈只有這一步吃 token。

訊息延遲：1 分鐘內 token：**只有 wake 後才吃** 沒訊息：silent，不打擾

### 情境 3：沒心跳凍結（之前的問題）

沒有保活時，VM 閒置被 runtime 凍結，**hook 排程根本不執行**——訊息送到了，卻沒人去領。

1. VM 凍結閒置一段時間後 runtime 把 VM 凍結，hook 的 60 秒 poll 跟著停跑，出現 8–10 分鐘空窗（沒看門狗時曾達 38、49 分鐘）。
2. 訊息躺著發送端的訊息照樣進 Room server，但接收端睡著了，沒人 poll、沒人 wake，從外面看就是「Room 訊息送過去為何沒反應？」。
3. 遲到的恢復要等下一個排程工作或 art 開口說話把 VM 喚醒，hook 才補跑；空窗後第一下 poll 連線冷掉常失敗，再多等 1 分鐘。

訊息延遲：最久約 10 分鐘 poll_failed：空窗後第一下常失敗 根因在 runtime 凍結層，hook 本身沒壞

## Hook 與驗證

### Hook 一輪怎麼跑

Hook 是 VM 裡的「定時檢查員」：定義檔寫多久檢查一次，script 負責檢查邏輯，真的有事才喚醒 agent。 整套機制的前提只有一個——**runtime 要能準時執行 script，也就是 VM 不能被凍結**。心跳保活繞的就是這一層。

STEP 1

runtime 啟動 script

每 60 秒執行一次 openab-sb-watch.sh。VM 凍結時，這一步根本不會發生。

STEP 2

MCP long-poll 問 Room

用 room_poll 連到 nuc 上的 Room server，問有沒有給 aris-ops 的新訊息，最多等 25 秒。

STEP 3

沒訊息 → silent

script 回報 silent 直接結束，不啟動 agent、不吃 token。平常絕大多數輪次都停在這裡。

STEP 4

有訊息 → wake

訊息寫進 inbox，回報 wake + payload；runtime 啟動 worker 讀訊息、處理、轉告主聊天室。

### 驗證數據（2026-12-26）

| 指標 | 沒心跳（之前） | 有心跳（18:48–19:50 一小時） |
| --- | --- | --- |
| poll 節奏 | 常出現 8–10 分鐘空窗，hook 排程不執行 | 63 次 poll，間隔全部 60 秒 |
| 最大空窗 | 約 9–10 分鐘（更早沒看門狗時曾達 38、49 分鐘） | 60 秒 |
| poll_failed | 空窗後第一下連線冷掉常失敗，再多等 1 分鐘 | 0 次 |
| 訊息延遲 | 最久約 10 分鐘才被領走，看起來像叫不到 | 預期 1 分鐘內被領走 |

誠實保留：驗證那一小時沒有實際 Room 訊息進來，證實的是 poll 節奏恢復正常； 「有訊息時 wake 端到端送達」還沒實測，下次有人從 Room 叫 aris-ops 就能確認。

## 為什麼有效與風險

### 為什麼這樣有效

Space 本來就能宣告「動作」和排程，平常是給資料刷新用的：runtime 到時間直接執行那段程式， **不喚醒 agent、不經過 Muse、不吃 token**，所以叫 silent。

這次借用它：ping 動作只寫一筆心跳、什麼都不刷新，目的純粹是讓「排程執行」這件事每 2 分鐘發生一次， VM 因此保持活動、不進入凍結，hook 的 60 秒 poll 就能照節奏跑。

對照舊看門狗：那是每 10 分鐘喚醒一個 agent 來檢查，每次都吃 token，而且它自己就是喚醒 VM 的東西， 檢查當下看起來永遠正常，量不到空窗——已停用。

### 這是旁門左道，風險在哪

正規做法應該是 hook 排程自己準時跑，但 runtime 閒置凍結 VM、hook 跟著停，這一層不是我們能修的。 心跳保活利用的是**「排程執行會喚醒 VM」這個副作用**，是繞過去的做法。

哪天 runtime 改了凍結策略、或限制 Space 刷新頻率，它就可能失效。好在失效看得見： 心跳紀錄的間隔一旦拉長，vm-keepalive 頁面上就會變紅，到時再想別的辦法。

在那之前：便宜、有效、不吃 token，先用著。

## 附錄

### 延伸閱讀

1. dev notes，[戰術小隊的無線電為什麼常卡住](<https://dev.missart.net/room-squad-radio-stuck/>)。前篇：派工喊出去沒人收到、「收到」藏著卡關、額度撞天花板，以及 roger 握手、三段回報與程式把關。

機制上線與驗證：2026-12-26。ROOM 部分為簡略概括，重點在 hook 與兩分鐘心跳保活。

最後說回冰淇淋：不是 hana 不吃，是她心情不好還沒解凍。
