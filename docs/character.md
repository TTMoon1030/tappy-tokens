# 踢踢怎麼來的

[English](character.en.md)

![踢踢在弧形工作台前轉來轉去打字](images/busy.gif)

用 [Blender](https://www.blender.org/) 5.3 建模和算圖，都在 `art/`：

- `model.py`：主角（頭、身體、手腳融成同一塊曲面，每一格重新捏一次）、桌子和裝置、大冰美的造型。
- `render.py`：每種狀態的動作，用 Cycles 一格一格算成透明底 PNG。首頁的工作台分三層：沒有人的桌子（`set`）、螢幕內容（`hooks/scenery.ts` 即時畫，所以會動）、去背的主角；主角落在桌上的影子是「有他」和「沒他」兩張相減得來的。40 像素的小頭像不在這裡，整顆都是 `hooks/badge.ts` 用向量畫的。改小頭像要用 100% 縮放、實際大小看，兩倍解析度的預覽會騙人。
- `pack.cjs`：把 PNG 壓成 AVIF 長條，寫進 `hooks/film/`（產生出來的，不要手改）。打字時身體不動，所以身體（`desk:body`）只存一張，每格只存手；`HOLDS` 要跟 `render.py` 的 `is_steady` 一致。

小工具執行時只播放拍好的圖，不跑 3D。重拍（RTX 4060 同時開兩個 Blender 約半小時）：

```
blender -b --factory-startup -P render.py -- shots look:mood     先看每種狀態各一張（工作台是 look:desk）
blender -b --factory-startup -P render.py -- shots set coffee desk:busy desk:body desk:wait desk:calm desk:nap desk:cheer
blender -b --factory-startup -P render.py -- shots mood:idle mood:tired mood:think mood:type mood:read mood:team mood:wait mood:done mood:oops mood:sleep
npm install
node pack.cjs shots ../hooks/film
blender -b --factory-startup -P render.py -- . save              存成 tappy-tokens.blend，用 Blender 打開就能看模型
```

Mac 上把 `blender` 換成 `/Applications/Blender.app/Contents/MacOS/Blender`；算圖會自動用顯示卡（Mac 是 Metal，其他是 OPTIX 或 CUDA）。

靈感參考（只借點子，沒有用它們的程式或圖）：[clawd-on-desk](https://github.com/rullerzhou-afk/clawd-on-desk)、[crosspet](https://github.com/lokicorvus/crosspet)。

造型守則（改造型時照著走）：

- **一塊會發光的珊瑚色瓷器**：頭頂粉白、往下漸層到橘紅。頭、身體、手腳一體成形，沒有接縫、合模線或任何細線；整體要圓。
- **臉上只有兩顆發光的白眼睛**：不加框、不加嘴巴，頭上也不放東西。表情和進行中都靠眼睛（直的、轉圈、笑眼、> <、閉眼）。
- **大小兩版同一個角色**：3D 和 `hooks/badge.ts` 的小頭像要一致，改一邊要跟著改另一邊。兩邊顏色一樣：頭頂粉白、下巴蜜桃，小頭像的白眼睛靠底下一圈珊瑚色眼窩撐住對比。
- **裝置退到後面**：桌子白色、裝置深灰和銀色，只有少數按鍵和一台筆電是珊瑚色，主角才跳得出來。
- **合乎物理**：
  - 他用的每台裝置都正對著他。`Desk` 用角度擺東西，螢幕一定朝圓心；鏡頭看不到正面的螢幕（兩台筆電）就只看到背面，不能為了好看轉過來。
  - 身體面向哪台，才能打哪台；先轉身、手再落下。轉身前先往反方向蓄力，轉到了多轉一點再回正，手慢半拍。
  - 動作一律連續：手從鍵盤到手機、從打字到轉身都要看得到移動過程，不能瞬間換位置。多半每秒 15～25 格。
  - 手真的碰到按鍵（`Desk.TOUCH`），腳踩地，大螢幕站在自己的腳架上，沒有東西飄在半空。
  - 螢幕上的變化要對得上他的動作：時間表是 `render.py` 的 `YAW` 和 `scenery.ts` 的 `TURNS`，改一邊要跟著改另一邊。

