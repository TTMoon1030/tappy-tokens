# 踢踢怎麼來的

[English](character.en.md)

![踢踢在廚房切菜、翻鍋、攪湯](images/busy.webp)

用 [Blender](https://www.blender.org/) 5.3 建模和算圖，都在 `art/`：

- `model.py`：主角（頭、身體、手腳融成同一塊曲面，每一格重新捏一次）和大冰美的造型，還有單人動畫用的小桌子。
- `place.py`：每個環境共用的部分：弧形台面、踢踢的位置、去背、影子、轉身、每一段動作的長度。
- `saucer.py`、`kitchen.py`、`office.py`：三個環境，各自只寫有什麼家具、手怎麼動。
- `blend.sh`：排隊跑 Blender，最多同時兩個，電腦才不會太吃力。
- `render.py`：單人的每種狀態，用 Cycles 一格一格算成透明底 PNG。
- 首頁的畫面疊成兩張圖，各有自己的大小上限，才放得下高解析度。後面是房間，完全不動；前面是去背的踢踢，加上會變的東西（燈、火焰、辦公室的螢幕），由 `hooks/saucer.ts`、`hooks/kitchen.ts`、`hooks/office.ts` 即時畫。踢踢落在台面上的影子是「有他」和「沒他」兩張相減得來的。
- 要再加一個環境：在 `art/` 繼承 `place.py` 的 `Place` 拍好，`pack.cjs` 的 `PLACES` 加一筆，照 `hooks/kitchen.ts` 寫前後兩層，再到 `hooks/places.ts` 和 `types` 的 `Place` 補一筆，設定頁就會出現。
- 40 像素的小頭像不在這裡，整顆都是 `hooks/badge.ts` 用向量畫的。改小頭像要用 100% 縮放、實際大小看，兩倍解析度的預覽會騙人。
- `pack.cjs`：把 PNG 壓成 AVIF，寫進 `hooks/film/`（產生出來的，不要手改）。忙碌時身體有幾段不動，打包時算出每一格都一樣的部分只存一張，每格只存手和手上的東西；哪幾段不動由 Python 那邊的 `YAW` 決定，跟著 json 一起過來。

小工具執行時只播放拍好的圖，不跑 3D。重拍（用 RTX 4060 算圖）：

```
blender -b --factory-startup -P render.py -- shots look           先看每種狀態各一張
blender -b --factory-startup -P render.py -- shots coffee mood:idle mood:tired mood:think mood:type mood:read mood:team mood:wait mood:done mood:oops mood:sleep
blender -b --factory-startup -P saucer.py -- shots look           先看飛碟裡的每個動作
blender -b --factory-startup -P saucer.py -- shots set            沒有人的房間，和要即時畫的東西在哪裡
blender -b --factory-startup -P saucer.py -- shots busy wait calm nap cheer
（kitchen.py、office.py 一樣）
npm install
node pack.cjs shots ../hooks/film
blender -b --factory-startup -P saucer.py -- . save               存成 saucer.blend，用 Blender 打開就能看模型
```

Mac 上把 `blender` 換成 `/Applications/Blender.app/Contents/MacOS/Blender`；算圖會自動用顯示卡（Mac 是 Metal，其他是 OPTIX 或 CUDA）。

靈感參考（只借點子，沒有用它們的程式或圖）：[clawd-on-desk](https://github.com/rullerzhou-afk/clawd-on-desk)、[crosspet](https://github.com/lokicorvus/crosspet)。

造型守則（改造型時照著走）：

- **一塊會發光的珊瑚色瓷器**：頭頂粉白、往下漸層到橘紅。頭、身體、手腳一體成形，沒有接縫、合模線或任何細線；整體要圓。
- **臉上只有兩顆發光的白眼睛**：不加框、不加嘴巴，頭上也不放東西。表情和進行中都靠眼睛（直的、轉圈、笑眼、> <、閉眼）。
- **大小兩版同一個角色**：3D 和 `hooks/badge.ts` 的小頭像要一致，改一邊要跟著改另一邊。兩邊顏色一樣：頭頂粉白、下巴蜜桃，小頭像的白眼睛靠底下一圈珊瑚色眼窩撐住對比。
- **環境要簡單乾淨**：大塊面、淺色、圓角，東西少而大，縮到面板寬度也看得懂。珊瑚色留給主角和一兩個重點。
- **背景不動**：窗外、牆面、燈都不晃、不閃，看久了才不會頭暈。會動的只有踢踢和他正在用的東西。
- **照情境設計，不一定要有螢幕**：飛碟用燈帶和按鈕、廚房用爐火和計時器表示狀態。有螢幕的地方只放符號，不放文字。
- **等你回覆一定看得出來**：停手、舉手揮，旁邊有紅色驚嘆號。
- **省電**：圖裡有一樣東西在動，整張就要重畫。所以動的都放前面那張，一律跟著換格的節拍一格一格換（`onBeat`、`breathe`），不用連續的動畫；測試會檢查。
- **合乎物理**：
  - 他用的每樣東西都正對著他、手搆得到，都離他 1.2 左右。
  - 身體面向哪裡，才能操作哪裡；先轉身、手再落下。轉身前先往反方向蓄力，轉到了多轉一點再回正，手慢半拍。
  - 動作一律連續：手從一個地方到另一個地方要看得到移動過程，不能瞬間換位置。多半每秒 15～25 格。
  - 手真的碰到按鍵、真的握著油門、鍋柄、刀和湯匙；每個零件都有底座或支架，沒有東西飄在半空。
  - 亮光要對得上他的動作：敲到哪個鍵、哪一格按下去，寫在 `saucer.py` 的 `LEFT`、`RIGHT` 和 `saucer.ts` 的 `HITS`，改一邊要跟著改另一邊。
