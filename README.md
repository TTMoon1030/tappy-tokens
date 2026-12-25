# 踢踢 Tappy Tokens

[English](README.en.md)

看得到 Claude Code 把 token 用在哪的小機器人。任務一跑，牠就在好幾台裝置間瘋狂打字；按牠一下，看這次任務用了多少 token、換算多少錢、這週額度還剩多少。

![踢踢在弧形工作台前轉來轉去打字](docs/images/busy.gif)

- **每件事用了多少**：這個對話、每件事、每個階段，邊跑邊更新。
- **換算成你實際付的錢**：訂閱的人照週額度分攤月費，用 API 的人照官方單價。
- **一隻看全部**：別的對話在跑、在等你，這裡也看得到。
- **用很多會提醒**：一件事每多用掉一週額度的 5% 說一聲，只提醒，不會停掉任務。
- **自己不花 token**：不呼叫模型、不連網，也不往對話裡加內容。

![面板：首頁、這個對話、本週](docs/images/panel.png)

> 介面目前只有繁體中文。這是個人作品，跟 Anthropic 沒有關係，也沒有經過 Anthropic 認可。金額都是估計，不是帳單。

## 安裝

Mac、Windows、Linux 都一樣。需要支援 mod 的 [Claude Code](https://code.claude.com/docs)（用 2.1.355 測過，太舊請先更新）。

在終端機的 Claude Code 裡輸入：

```
/plugin install tappy-tokens --marketplace TTMoon1030/tappy-tokens
```

或直接在終端機（Mac 的「終端機」、Windows 的 PowerShell）執行：

```
claude plugin marketplace add TTMoon1030/tappy-tokens
claude plugin install tappy-tokens@tappy-tokens
```

桌面版 Claude 的 Code 分頁：按輸入框旁的 **+** → **Plugins** → **Add marketplace**，填 `TTMoon1030/tappy-tokens`，再按 **Add plugin**。

裝好後**開一個新對話**，踢踢就會出現在輸入框上方。按牠，或輸入 `/tappy`，會打開面板；第一次請先選你的方案（Pro、Max、Ultra 或 API 付費），金額才會準。

更新：`claude plugin marketplace update tappy-tokens`，再執行 `claude plugin update tappy-tokens@tappy-tokens`。
移除：`claude plugin uninstall tappy-tokens@tappy-tokens`。用量紀錄會留著，不要的話自己刪掉 `~/.claude/tappy-tokens/`。

## 踢踢在說什麼

![踢踢的十種表情](docs/images/faces.png)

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

踢踢可以待在輸入框上方、變成浮動小視窗、或不出現，在「設定」裡選。終端機不能畫圖，用文字臉代替，例如 `[•‿•]`。

## 隱私

- 完全不連網，資料不會離開你的電腦。
- 會**讀** `~/.claude/projects/` 裡的對話紀錄，用來算 token 和補算舊對話。
- 會**寫** `~/.claude/tappy-tokens/`：token 數、金額、專案資料夾名稱，和每件事開頭的 80 個字。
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
- 造型和動畫：[踢踢怎麼來的](docs/character.md)。

回報問題請附上作業系統、`claude --version`，和（遮掉個資的）畫面。

## 授權

[MIT](LICENSE)。Claude、Claude Code 是 Anthropic 的商標。
呈現方式參考過 [ccusage](https://github.com/ccusage/ccusage)、[Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor)、[AgentLimits](https://github.com/Nihondo/AgentLimits)、[ccseva](https://github.com/Iamshankhadeep/ccseva)，沒有使用它們的程式碼。
