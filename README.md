<div align="center">

# 踢踢 Tappy Tokens

**看得到 Claude Code 把 token 用在哪的小機器人**

任務一跑，牠就在飛碟裡忙著操控面板。按牠一下，看這次用了多少 token、<br>換算多少錢、這週額度還剩多少。

[![測試](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml/badge.svg)](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml)
[![MIT 授權](https://img.shields.io/badge/license-MIT-ff7a52)](LICENSE)
![Mac、Windows、Linux](https://img.shields.io/badge/Mac%20·%20Windows%20·%20Linux-5f6b7a)

[安裝](#安裝) · [怎麼看](#怎麼看) · [隱私](#隱私) · [English](README.en.md)

<img src="docs/images/demo.webp" width="960" alt="運行畫面：送出任務後，踢踢開始操控飛碟，token 和金額跟著增加；切到「這個對話」看每個階段；等你回覆時揮手；做完時歡呼">

<sub>示範資料。踢踢和右邊的面板是用 mod 本身的程式畫的，左邊的對話是簡化的示意。</sub>

</div>

## 牠幫你做什麼

- **每件事用了多少**：這個對話、每件事、每個階段，邊跑邊更新。
- **換算成你實際付的錢**：訂閱的人照週額度分攤月費，用 API 的人照官方單價。
- **一隻看全部**：別的對話在跑、在等你，這裡也看得到。
- **環境和大小自己選**：讓牠開飛碟、下廚或坐辦公室；輸入框上方的踢踢可以從 50% 調到 250%。
- **用很多會提醒**：一件事每多用掉一週額度的 5% 說一聲，只提醒，不會停掉任務。
- **自己不花 token**：不呼叫模型、不連網，也不往對話裡加內容。

![三種狀態：正在寫檔案、等你回覆、做完了](docs/images/states.png)

> 介面有繁體中文和英文，在「設定」裡切換。這是個人作品，跟 Anthropic 沒有關係，也沒有經過 Anthropic 認可。金額都是估計，不是帳單。

## 安裝

Mac、Windows、Linux 都一樣。需要支援 mod 的 [Claude Code](https://code.claude.com/docs)（用 2.1.355 測過，太舊請先更新）。

### 最簡單：貼給 Claude，讓它幫你裝

按下面方塊右上角的複製，貼到 Claude Code 送出就好。

```
請幫我安裝 Claude Code 的外掛「踢踢 Tappy Tokens」（ https://github.com/TTMoon1030/tappy-tokens ），
它會顯示每次任務用了多少 token、換算多少錢。

一、依序執行：
1. claude plugin marketplace add TTMoon1030/tappy-tokens
2. claude plugin install tappy-tokens@tappy-tokens
如果說不支援，先執行 claude update 再試一次。

二、確認安裝成功後，問我：「是否同意幫作者在 GitHub 按個星星，以資鼓勵？」
等我回答，不要先按。
- 我同意：如果這台電腦的 gh 已經登入 GitHub，執行
  gh api -X PUT user/starred/TTMoon1030/tappy-tokens
  並告訴我是用哪個帳號按的。如果沒有 gh 或還沒登入，不用安裝，
  直接幫我打開專案頁面，請我自己按右上角的 Star。
- 我不同意或沒回答：跳過，不要再問。

三、最後告訴我怎麼開始用：開一個新對話，按輸入框上方的小機器人，或輸入 Call TT，
第一次先選語言和我的 Claude 方案。
```

### 自己裝

**1. 安裝**：在終端機（Mac 的「終端機」、Windows 的 PowerShell）執行這兩行。

```
claude plugin marketplace add TTMoon1030/tappy-tokens
```

```
claude plugin install tappy-tokens@tappy-tokens
```

**2. 開一個新對話**：踢踢會出現在輸入框上方。

**3. 按牠一下**，或在輸入框打 `Call TT`（`/tappy` 也可以，都不花 token）：第一次請先選語言和你的方案（Pro、Max、Ultra 或 API 付費），金額才會準。

<details>
<summary>其他安裝方式、更新、移除</summary>

- **在終端機的 Claude Code 裡**：輸入 `/plugin install tappy-tokens --marketplace TTMoon1030/tappy-tokens`
- **桌面版 Claude 的 Code 分頁**：按輸入框旁的 **+** → **Plugins** → **Add marketplace**，填 `TTMoon1030/tappy-tokens`，再按 **Add plugin**。
- **更新**：先執行 `claude plugin marketplace update tappy-tokens`，再執行 `claude plugin update tappy-tokens@tappy-tokens`，然後開新對話。已經開著的對話，踢踢會提示「有新版」，打開面板按一下、再按 Enter 就換好，不用重開（1.4.0 以前的版本不會提示，在對話裡輸入 `/reload-plugins` 也一樣）。目前的版本寫在「設定」頁最下面。
- **全自動更新**（選用）：設好之後，新版會自己裝，開著的對話也會自己換，不用按任何東西。把下面這段貼給 Claude：

  ```text
  請幫我把 tappy-tokens 設成自動更新。先備份 ~/.claude/settings.json，再合併這些內容，其他設定都不要動：
  1. extraKnownMarketplaces 的 tappy-tokens 加上 "autoUpdate": true（沒有這一筆就新增，source 是 github，repo 是 TTMoon1030/tappy-tokens）
  2. env 加上 CLAUDE_CODE_PLUGIN_DIRS＝家目錄完整路徑/.claude/plugins/marketplaces/tappy-tokens、CLAUDE_CODE_PLUGIN_DIR_WATCH＝"1"、FORCE_AUTOUPDATE_PLUGINS＝"1"
  如果 CLAUDE_CODE_PLUGIN_DIRS 已經有值，先問我。先確認那個資料夾存在，改完檢查 JSON 格式。
  ```

  然後把 Claude 完全關掉再開一次。送出每個對話的第一句話後，10 分鐘內會檢查一次新版。`FORCE_AUTOUPDATE_PLUGINS` 對所有外掛都有效：其他開了自動更新的外掛來源也會跟著更新。
- **移除**：`claude plugin uninstall tappy-tokens@tappy-tokens`。用量紀錄會留著，不要的話自己刪掉 `~/.claude/tappy-tokens/`。

</details>

## 怎麼看

![面板：首頁、這個對話、本週](docs/images/panel.png)

| 分頁 | 看什麼 |
| --- | --- |
| **首頁** | 現在在做什麼、這件事和整個對話用了多少、其他對話、本週額度還剩多少 |
| **這個對話** | 每件事和每個階段各用多少；對話太長時可以一鍵整理 |
| **本週** | 每個對話、每天各用多少，可以往前翻三週；換方案夠不夠用 |
| **設定** | 語言、方案、幣別、踢踢的環境、待在哪、多大、用多少要提醒 |

**新內容**是 Claude 寫的和第一次讀進來的；**重讀前文**是每走一步都要把之前的對話再讀一次。長對話大多是重讀，單價低很多，所以分開列。

### 踢踢在說什麼

![踢踢的十種表情](docs/images/faces.webp)

<details>
<summary>每種樣子的意思</summary>

| 樣子 | 意思 |
| --- | --- |
| 慢慢敲鍵盤、偶爾眨眼 | 待命 |
| 眼睛轉圈圈 | 在想 |
| 兩隻手瘋狂敲，眼睛左右瞄 | 在跑指令、寫檔案或用工具 |
| 慢慢敲，眼睛左右掃 | 在讀資料、查資料 |
| 兩顆小頭一起敲鍵盤 | 有子代理在幫忙 |
| 舉手揮，右下角紅色「!」 | **等你回覆** |
| 笑眼、舉雙手 | 做完了 |
| > <、抱著臉 | 沒跑完 |
| 半閉眼 | 本週額度剩不到 20% |
| 閉眼、不動 | 閒了 5 分鐘，睡著了 |

</details>

### 幫踢踢換個環境

![踢踢在飛碟、廚房和辦公室裡忙](docs/images/places.png)

**設定** → **踢踢的環境**，選 **飛碟**、**料理** 或 **辦公室**。料理就是英文的 cooking，正在做的意思：任務在跑，牠就切菜、翻鍋、攪湯；做完就上菜。選了馬上變，其他開著的對話約 15 秒內跟上。辦公室的天色會跟著時間變：白天、傍晚、晚上。

### 踢踢的大小自己調

<img src="docs/images/size.webp" width="960" alt="在設定裡按大、特大、小、中和 +，輸入框上方的踢踢和旁邊的字馬上跟著變大變小">

按踢踢打開面板 → **設定** → **踢踢的大小**：

- 先選 **小、中、大、特大**，再用 **−**、**+** 微調，每按一次差 10%。
- 按了馬上變，選好會記住，其他開著的對話約 15 秒內跟上。
- 踢踢也可以改成浮動小視窗，或不出現；浮動小視窗用同一個大小。

> 右邊面板的寬度由 Claude Code 控制，用滑鼠拖面板的邊邊就能調。終端機不能畫圖，用文字臉代替，例如 `[•‿•]`，所以沒有大小可以調。

## 隱私

- 完全不連網，資料不會離開你的電腦。
- 會**讀** `~/.claude/projects/` 裡的對話紀錄，用來算 token 和補算舊對話。
- 會**寫** `~/.claude/tappy-tokens/`：token 數、金額、專案資料夾名稱、每件事開頭的 80 個字，和每個對話跑的是哪一版。
- 你按「整理這個對話」時，會替你執行 `/compact`。除此之外不會動你的對話。

## 金額準不準

是估計，不是帳單。訂閱方案的週額度官方沒有公布數字，這裡用第三方實測值，再照你帳號實際的百分比自動校正。算法和限制寫在 [運作方式與算法](docs/how-it-works.md)。

## 自己改

```
claude plugin validate .
claude plugin test .
claude --plugin-dir .        用這個資料夾的版本開一個對話
```

- 出新模型或改價：`hooks/prices.ts`；方案費用和週額度：`hooks/plans.ts`。
- 介面文字：中英文寫在一起，像 `say('中文', 'English')`，說明在 `hooks/lang.ts`。
- 造型和動畫：[踢踢怎麼來的](docs/character.md)。

[回報問題](https://github.com/TTMoon1030/tappy-tokens/issues)請附上作業系統、`claude --version`，和（遮掉個資的）畫面。

## 授權

[MIT](LICENSE)。Claude、Claude Code 是 Anthropic 的商標。
呈現方式參考過 [ccusage](https://github.com/ccusage/ccusage)、[Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor)、[AgentLimits](https://github.com/Nihondo/AgentLimits)、[ccseva](https://github.com/Iamshankhadeep/ccseva)，沒有使用它們的程式碼。
