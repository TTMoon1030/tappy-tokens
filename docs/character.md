# 踢踢怎麼來的

[English](character.en.md)

![踢踢在飛碟裡轉來轉去操控面板](images/busy.webp)

用 [Blender](https://www.blender.org/) 5.3 建模和算圖，都在 `art/`：

- `model.py`：主角（頭、身體、手腳融成同一塊曲面，每一格重新捏一次）和大冰美的造型，還有單人動畫用的小桌子。
- `office.py`：可以選的另一個環境，白色弧形工作台的辦公室。
- `saucer/`：首頁的飛碟駕駛艙。`kit.py` 是共用的規格（座標、操控台曲面）、材質（拉絲鈦、皮革、玻璃）和基本零件；`hull.py` 圓頂和艙體、`console.py` 操控台本體、`front.py` 正面和右側的儀表、`side.py` 油門和兩翼的螢幕、`space.py` 窗外的行星；`light.py` 打光和鏡位，`film.py` 組裝和動作。`peek.py` 看單一模組，一律透過 `blend.sh` 排隊，才不會同時開太多個 Blender。
- `render.py`：單人的每種狀態，用 Cycles 一格一格算成透明底 PNG。
- 首頁的畫面由後到前：窗外和螢幕內容（`hooks/space.ts`、`hooks/saucer.ts` 即時畫，所以會動）、駕駛艙（窗外和螢幕是透明的洞）、去背的踢踢。後兩張分成兩張圖疊起來，各有自己的大小上限，才放得下高解析度。踢踢落在面板上的影子是「有他」和「沒他」兩張相減得來的；他身上的珊瑚色光則是拍駕駛艙時就映在金屬上。
- 要再加一個環境：照 `hooks/stage.ts` 的兩層做法畫好（後面 `pane` 貼螢幕內容，前面 `actor` 播踢踢），在 `hooks/places.ts` 和 `types` 的 `Place` 補一筆，設定頁就會出現。
- 40 像素的小頭像不在這裡，整顆都是 `hooks/badge.ts` 用向量畫的。改小頭像要用 100% 縮放、實際大小看，兩倍解析度的預覽會騙人。
- `pack.cjs`：把 PNG 壓成 AVIF，寫進 `hooks/film/`（產生出來的，不要手改）。操作面板時身體不動，所以打包時算出每一格都一樣的部分只存一張，每格只存手和油門；`HOLDS` 要跟 `film.py` 的 `FRONT`、`LEFT`、`RIGHT` 一致，但各少最後一格，那一格頭已經開始轉了。

小工具執行時只播放拍好的圖，不跑 3D。重拍（RTX 4060 同時開兩個 Blender 約半小時）：

```
blender -b --factory-startup -P render.py -- shots look           先看每種狀態各一張
blender -b --factory-startup -P render.py -- shots coffee mood:idle mood:tired mood:think mood:type mood:read mood:team mood:wait mood:done mood:oops mood:sleep
blender -b --factory-startup -P saucer/film.py -- shots look      先看飛碟裡的每個動作
blender -b --factory-startup -P saucer/film.py -- shots set
blender -b --factory-startup -P saucer/film.py -- shots busy wait calm nap cheer
blender -b --factory-startup -P saucer/space.py -- shots          窗外的行星和衛星
blender -b --factory-startup -P office.py -- shots set            辦公室
blender -b --factory-startup -P office.py -- shots busy wait calm nap cheer
npm install
node pack.cjs shots ../hooks/film
blender -b --factory-startup -P saucer/film.py -- . save          存成 tappy-tokens.blend，用 Blender 打開就能看模型
```

Mac 上把 `blender` 換成 `/Applications/Blender.app/Contents/MacOS/Blender`；算圖會自動用顯示卡（Mac 是 Metal，其他是 OPTIX 或 CUDA）。

靈感參考（只借點子，沒有用它們的程式或圖）：[clawd-on-desk](https://github.com/rullerzhou-afk/clawd-on-desk)、[crosspet](https://github.com/lokicorvus/crosspet)。

造型守則（改造型時照著走）：

- **一塊會發光的珊瑚色瓷器**：頭頂粉白、往下漸層到橘紅。頭、身體、手腳一體成形，沒有接縫、合模線或任何細線；整體要圓。
- **臉上只有兩顆發光的白眼睛**：不加框、不加嘴巴，頭上也不放東西。表情和進行中都靠眼睛（直的、轉圈、笑眼、> <、閉眼）。
- **大小兩版同一個角色**：3D 和 `hooks/badge.ts` 的小頭像要一致，改一邊要跟著改另一邊。兩邊顏色一樣：頭頂粉白、下巴蜜桃，小頭像的白眼睛靠底下一圈珊瑚色眼窩撐住對比。
- **飛碟的東西都有用處**：溫暖的鈦灰、深色面板、皮革，燈只用琥珀、暖白和一點薄荷綠；紅色只給兩個保險開關和「等你回覆」的警示，珊瑚色只屬於主角，他才跳得出來。不要螢光綠的駭客風。
- **螢幕和窗外是挖空的**：內容墊在房間那張圖後面，前面的零件自然會擋住它。不要疊在最上層，會壓到別的東西。
- **合乎物理**：
  - 他用的每樣東西都正對著他、手搆得到（按鍵在半徑 1.13 左右，油門推到底約 1.3）。`kit.mount` 用角度擺東西，會貼著操控台的曲面，螢幕一定朝向他。
  - 身體面向哪裡，才能操作哪裡；先轉身、手再落下。轉身前先往反方向蓄力，轉到了多轉一點再回正，手慢半拍。
  - 動作一律連續：手從按鍵到點火鈕、從推油門到轉身都要看得到移動過程，不能瞬間換位置。多半每秒 15～25 格。
  - 手真的碰到按鍵（`kit.TOUCH`）、真的握著油門的橫桿（`film.py` 的 `gripping`），每個零件都有底座、支架或螺絲，沒有東西飄在半空。
  - 飛碟的反應要對得上他的動作：推油門、點火時星星才拉成線，轉到哪邊就往哪邊傾斜。時間表是 `film.py` 的 `YAW`、`PUSH`、`IGNITE` 和 `saucer.ts` 的 `TURNS`（傾斜、加速、按鍵的亮光都從它算出來），改一邊要跟著改另一邊。

