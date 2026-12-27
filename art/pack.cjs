// 把 render.py 和每個環境（office.py、saucer.py、kitchen.py）拍好的 PNG 壓成 AVIF 長條（同樣大小比 WebP 清楚很多，長寬都能放大一倍），寫成小工具能讀的檔案。
// 用法：node pack.cjs <PNG 資料夾> <輸出資料夾> [node_modules 位置] [只做哪幾段，例如 saucer,kitchen 或 idle,think]
const fs = require('node:fs'); const path = require('node:path')
const [shots, out] = process.argv.slice(2); const sharp = require(path.join(process.argv[4] ?? path.join(__dirname, 'node_modules'), 'sharp'))
const only = process.argv[5]?.split(','); const wanted = name => only === undefined || only.includes(name)
const all = fs.readdirSync(shots); const framesOf = name => all.filter(f => f.startsWith(`${name}-`) && f.endsWith('.png')).sort().map(f => path.join(shots, f))
const BLINK = [4200, ...Array(13).fill(52)]
// 每段的格數在 render.py 的 MOODS；這裡是一格幾毫秒，乘起來就是一輪多久。
const MOODS = { idle: { ms: BLINK }, tired: { ms: 96, still: 7 }, think: { ms: 62, still: 6 }, type: { ms: 40, still: 15, sharp: 288 }, read: { ms: 62, still: 4 }, team: { ms: 52, still: 6 }, wait: { ms: 46, still: 3 }, done: { ms: 43, loops: 3 }, oops: { ms: 58, still: 8 }, sleep: { ms: 1000 } }
// 每個環境的每一段：count 是該有幾格，少一格，後面的身體和手就會全部錯開。busy 的格數和哪幾格身體不動，由 Python 那邊的 YAW 決定，跟著 json 一起過來。
const CLIPS = { wait: { ms: 66, still: 2, count: 16 }, calm: { ms: BLINK, count: 14 }, nap: { ms: 1000, count: 1 }, cheer: { ms: 48, loops: 3, still: 8, count: 16 } }
// 環境：忙碌時一格幾毫秒、減少動態時停在哪一格、螢幕的平面大小（跟 hooks/office.ts 的 GLASS 一致）、背景是不是透明的（辦公室的牆和地板跟著天色變，所以另外畫）。
const PLACES = {
  office: { ms: 40, still: 15, glass: { wide_left: [200, 103], wide_right: [200, 103], tablet: [96, 69], phone: [42, 76], rack: [66, 140] }, isClear: true },
  saucer: { ms: 50, still: 1, room: 121_000 },
  kitchen: { ms: 50, still: 1, room: 121_500 },
}
// 環境裡主角那一格的像素；畫面上佔 280×214，存兩倍。
const CELL = { width: 560, height: 428 }
// 小工具一張圖最多 131,072 個字，扣掉即時畫的部分剩這麼多。
const ROOM = { back: 122_000, front: 115_000 }
// 單人的每一格：畫面上最大 144，存這麼大放到 Retina 螢幕也夠。
const SHARP = 320
const HEAD = '// 由 art/render.py 和 art/pack.cjs 產生，不要手改。\n'
const r = n => Number(n.toFixed(3)); const kb = s => `${(s.length / 1024).toFixed(0)}KB`
// 地上的影子到邊緣要慢慢淡掉，不然會看到一條切線。
const fade = async (png, w, h, soft) => !soft ? png : sharp(png).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${w * 0.035}"/></filter></defs><rect x="${w * 0.075}" y="-${h}" width="${w * 0.85}" height="${h * (soft === 'sides' ? 2.4 : 1.94)}" rx="${w * 0.2}" fill="#fff" filter="url(#b)"/></svg>`), blend: 'dest-in' }]).png().toBuffer()
// 影子裡看不到的雜訊很佔空間：純黑的部分抹勻，比 faint 還淡的拿掉。
const calm = async (png, faint) => {
  const { data, info: { width: w, height: h } } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const isShade = p => data[p + 3] < 200 && data[p] < 40
  const shade = Float32Array.from({ length: w * h }, (_, i) => (isShade(i * 4) ? data[i * 4 + 3] : 0)); const out = Buffer.from(data)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4; if (!isShade(p)) continue
    let sum = 0, n = 0
    for (let j = Math.max(0, y - 3); j <= Math.min(h - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(w - 1, x + 3); i++) if (isShade((j * w + i) * 4)) { sum += shade[j * w + i]; n++ }
    const a = Math.max(0, Math.round((sum / n - faint) * 1.25 / 6) * 6); out[p] = out[p + 1] = out[p + 2] = 0; out[p + 3] = a
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
}
// 人物外圍透明的地方先塗上旁邊的顏色，壓縮後邊緣才不會冒出雜點。
const bleed = async png => {
  const { data, info: { width: w, height: h } } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const known = Uint8Array.from({ length: w * h }, (_, i) => (data[i * 4 + 3] > 60 && data[i * 4] > 90 ? 1 : 0))
  for (let turn = 0; turn < 8; turn++) {
    const found = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (known[i] || data[i * 4 + 3] > 0) continue
      const sum = [0, 0, 0]; let n = 0
      for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let k = Math.max(0, x - 1); k <= Math.min(w - 1, x + 1); k++) if (known[j * w + k]) { for (let c = 0; c < 3; c++) sum[c] += data[(j * w + k) * 4 + c]; n++ }
      if (n > 0) found.push([i, sum.map(one => one / n)])
    }
    for (const [i, color] of found) { data.set(color, i * 4); known[i] = 1 }
  }
  return data
}
// 只取影子，縮成 1/k；家具蓋住的地方用旁邊的影子補滿，邊緣才不會有一圈亮的。
const shadow = async (png, w, h, k) => {
  const data = await sharp(png).ensureAlpha().raw().toBuffer(); const W = Math.ceil(w / k), H = Math.ceil(h / k)
  const sum = new Float32Array(W * H), count = new Float32Array(W * H)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y * w + x) * 4; if (data[p + 3] < 235 && data[p] < 40) { const i = Math.floor(y / k) * W + Math.floor(x / k); sum[i] += data[p + 3]; count[i]++ } }
  let known = Array.from(sum, (one, i) => (count[i] > k * k * 0.5 ? one / count[i] : -1))
  while (known.includes(-1)) known = known.map((one, i) => {
    if (one >= 0) return one
    const near = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => { const x = i % W + dx, y = Math.floor(i / W) + dy; return x >= 0 && x < W && y >= 0 && y < H ? known[y * W + x] : -1 }).filter(v => v >= 0)
    return near.length === 0 ? -1 : near.reduce((a, b) => a + b, 0) / near.length
  })
  const alpha = await sharp(Buffer.from(known.map(Math.round)), { raw: { width: W, height: H, channels: 1 } }).blur(0.8).extractChannel(0).raw().toBuffer()
  const out = Buffer.alloc(W * H * 4); for (let i = 0; i < W * H; i++) out[i * 4 + 3] = alpha[i]
  return (await sharp(out, { raw: { width: W, height: H, channels: 4 } }).avif({ quality: 80, effort: 7 }).toBuffer()).toString('base64')
}
// 操作面板的時候身體不動，只有手（和油門）在動：不動的部分存一張，每格只留不一樣的地方，省下來的空間拿去提高畫質。
// 一組格子裡大家都一樣的部分：每一點取中間值，手偶爾經過的地方就會被別格蓋掉；透明度取最小的，才不會有哪一格擦不掉。
const common = async (pngs, w, h) => {
  const all = await Promise.all(pngs.map(png => sharp(png).ensureAlpha().raw().toBuffer())); const out = Buffer.alloc(w * h * 4); const half = Math.floor(all.length / 2)
  for (let p = 0; p < out.length; p += 4) {
    out[p + 3] = Math.min(...all.map(one => one[p + 3])); if (out[p + 3] === 0) continue
    // 三個顏色要來自同一格，不然會混出沒有的顏色。
    const pick = all.map(one => [one[p] + one[p + 1] + one[p + 2], one]).sort((a, b) => a[0] - b[0])[half][1]
    for (let c = 0; c < 3; c++) out[p + c] = pick[p + c]
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
}
// 轉身的時候整個人都在動，但桌上的東西（鍋子、刀、湯匙）沒動：六成以上的格子都一樣的地方才算，其他留空。
// 他自己的珊瑚色也不算：頭的中間每一格都差不多，拆開來反而多出一堆破碎的邊，更佔空間。
const isHim = ([red, green, blue]) => red > 215 && red - green > 7 && green >= blue && green - blue < 55
const resting = async (pngs, w, h) => {
  const all = await Promise.all(pngs.map(png => sharp(png).ensureAlpha().raw().toBuffer())); const out = Buffer.alloc(w * h * 4); const half = Math.floor(all.length / 2)
  // 從頭的中間往外找，連在一起的珊瑚色就是他；磨菇和刀面顏色也像，但沒有連著。
  const mid = Buffer.alloc(w * h * 4), him = new Uint8Array(w * h), next = [Math.round(h * 0.3) * w + Math.round(w / 2)]
  for (let p = 0; p < mid.length; p += 4) [...all].sort((a, b) => a[p] + a[p + 1] + a[p + 2] + a[p + 3] - b[p] - b[p + 1] - b[p + 2] - b[p + 3])[half].copy(mid, p, p, p + 4)
  // 四周都是他的顏色才往外走，不會順著零星的雜點跑到旁邊的東西上；走完再往外補幾點，蓋住邊緣。
  const same = Uint8Array.from({ length: w * h }, (_, i) => (mid[i * 4 + 3] > 0 && isHim(mid.subarray(i * 4, i * 4 + 3)) ? 255 : 0))
  const near = async (one, k, least) => { const soft = await sharp(Buffer.from(one), { raw: { width: w, height: h, channels: 1 } }).blur(k).extractChannel(0).raw().toBuffer(); return Uint8Array.from(soft, v => (v > least ? 255 : 0)) }
  const inside = await near(same, 2, 235)
  while (next.length > 0) { const i = next.pop(); if (him[i] || !inside[i]) continue; him[i] = 255; if (i % w > 0) next.push(i - 1); if (i % w < w - 1) next.push(i + 1); if (i >= w) next.push(i - w); if (i < w * (h - 1)) next.push(i + w) }
  const his = await near(him, 3, 12)
  const lowest = i => Math.min(...all.map(one => one[i * 4 + 3]))
  const keep = Uint8Array.from({ length: w * h }, (_, i) => {
    const p = i * 4; if (mid[p + 3] === 0 || his[i]) return 0
    const alike = all.filter(one => [0, 1, 2, 3].every(c => Math.abs(one[p + c] - mid[p + c]) < 36)).length
    // 疊在底下的東西，任何一格都不能比它更透明，不然會擦不掉。
    return alike < all.length * 0.6 || lowest(i) < mid[p + 3] - 36 ? 0 : 255
  })
  // 零星的小洞補起來，零星的小點拿掉；不然畫面上會看到雜點。
  const tidy = await near(keep, 1.6, 120)
  for (let i = 0; i < w * h; i++) if (tidy[i] && !his[i] && mid[i * 4 + 3] > 0) { mid.copy(out, i * 4, i * 4, i * 4 + 3); out[i * 4 + 3] = lowest(i) }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
}
const armsOnly = async (full, body, w, h, least = 3) => {
  const [a, b] = await Promise.all([full, body].map(png => sharp(png).ensureAlpha().raw().toBuffer())); const out = Buffer.alloc(w * h * 4)
  // 差異先抹勻再判斷，算圖的細小雜訊才不會被當成手；抹得夠開，手裡面也不會有破洞，邊緣平整才壓得小。
  const gap = Buffer.from(Uint8Array.from({ length: w * h }, (_, i) => Math.min(255, Math.max(...[0, 1, 2].map(c => Math.abs(a[i * 4 + c] * a[i * 4 + 3] - b[i * 4 + c] * b[i * 4 + 3]) / 255), Math.abs(a[i * 4 + 3] - b[i * 4 + 3])) * 4)))
  const soft = await sharp(gap, { raw: { width: w, height: h, channels: 1 } }).blur(3.2).extractChannel(0).raw().toBuffer()
  for (let i = 0; i < w * h; i++) {
    const p = i * 4, A = a[p + 3] / 255, B = b[p + 3] / 255
    // 疊回身體上要剛好等於原圖：不透明的身體上用遮罩，其他地方照透明度反推。
    const mask = Math.min(1, Math.max(0, (soft[i] / 4 - least) / 3)); const alpha = Math.min(1, Math.max(B > 0.98 ? mask : 0, B < 1 ? 1 - (1 - A) / (1 - B) : 0))
    // 差一點點的是算圖的雜訊；半透明的邊緣會把它放大成一圈毛邊，所以不算。
    if (alpha < 0.02 || soft[i] < least * 5) continue
    for (let c = 0; c < 3; c++) out[p + c] = Math.max(0, Math.min(255, (a[p + c] * A - (1 - alpha) * b[p + c] * B) / alpha))
    out[p + 3] = Math.round(alpha * 255)
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
}
// 放得進去的最高畫質；二分搜尋，不用一級一級試。
const fit = async (image, quality, limit, name) => {
  const encode = async q => (await image().avif({ quality: q, effort: 5 }).toBuffer()).toString('base64')
  let low = 16, high = quality, best = { image: await encode(high), q: high }
  if (best.image.length <= limit) return best
  best = undefined
  while (low <= high) { const q = Math.floor((low + high) / 2); const image = await encode(q); if (image.length <= limit) { best = { image, q }; low = q + 1 } else high = q - 1 }
  if (best === undefined) throw new Error(`${name}：畫質降到 16 還是超過 ${limit} 字`)
  return best
}
const strip = async (files, w, h, quality, limit, { soft = false, holds = [] } = {}) => {
  const read = async f => { const one = sharp(f); return calm(await fade(await one.resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).png().toBuffer(), w, h, soft), soft ? 8 : 60) }
  const heldBy = i => holds.findIndex(frames => frames.includes(i))
  // 一列放不下就換列；一張圖最寬 16,384 點。
  const sheet = async (cells, k = 1) => {
    const W = Math.round(w * k), H = Math.round(h * k)
    const columns = Math.min(cells.length, Math.floor(16_000 / W)); const wide = W * columns, tall = H * Math.ceil(cells.length / columns); const raw = Buffer.alloc(wide * tall * 4)
    await Promise.all(cells.map(async (png, i) => {
      const cell = await bleed(k === 1 ? png : await sharp(png).resize(W, H, { kernel: 'lanczos3', fit: 'fill' }).png().toBuffer()); const left = (i % columns) * W, top = Math.floor(i / columns) * H
      for (let y = 0; y < H; y++) cell.copy(raw, ((top + y) * wide + left) * 4, y * W * 4, (y + 1) * W * 4)
    }))
    return { columns, image: () => sharp(raw, { raw: { width: wide, height: tall, channels: 4 } }) }
  }
  const full = await Promise.all(files.map(read))
  if (holds.length === 0) { const { columns, image } = await sheet(full); return { ...await fit(image, quality, limit, files[0]), more: { columns } } }
  const still = await Promise.all(holds.map(frames => common(frames.map(i => full[i]), w, h)))
  still.push(await resting(full.filter((_, i) => heldBy(i) < 0), w, h))
  const cells = await Promise.all(full.map((one, i) => armsOnly(one, still[heldBy(i) < 0 ? holds.length : heldBy(i)], w, h, heldBy(i) < 0 ? 9 : 3)))
  // 分三張存。不動的身體看得最久，畫質最高；手小一點；轉身那幾格本來就有動態模糊，最小。
  const turns = cells.filter((_, i) => heldBy(i) < 0), arms = cells.filter((_, i) => heldBy(i) >= 0)
  const steady = await fit((await sheet(still)).image, 72, Math.round(limit * 0.24), '身體'); const rest = limit - steady.image.length
  // 會動的看不出色彩細節，色彩存一半的解析度，空間拿去換清晰度。轉身和手用同樣的畫質，加起來剛好放得下。手上的東西多（甩鍋、菜在飛）畫質會太低，就把手縮小一點再試：糊一點比一格一格的雜塊好看。
  const turnSheet = await sheet(turns, 0.58); let armSheet, turn, arm
  for (const k of [0.8, 0.7, 0.6]) {
    armSheet = await sheet(arms, k); turn = undefined; const encode = async (one, q) => (await one.image().avif({ quality: q, effort: 7, chromaSubsampling: '4:2:0' }).toBuffer()).toString('base64')
    for (let low = 16, high = 60; low <= high;) { const q = Math.floor((low + high) / 2); const [x, y] = await Promise.all([encode(turnSheet, q), encode(armSheet, q)]); if (x.length + y.length <= rest) { turn = { image: x, q }; arm = { image: y, q: `${q}×${k}` }; low = q + 1 } else high = q - 1 }
    if (turn?.q >= 26) break
  }
  if (turn === undefined) throw new Error(`${files[0]}：畫質降到 16 還是超過 ${limit} 字`)
  let t = 0, a = 0
  return { image: turn.image, q: `${turn.q}（身體 q${steady.q}、手 q${arm.q}）`, more: { columns: turnSheet.columns, frame: files.map((_, i) => (heldBy(i) < 0 ? t++ : a++)), body: files.map((_, i) => heldBy(i)), rest: holds.length, arms: { columns: armSheet.columns, count: arms.length, image: arm.image }, bodies: steady.image } }
}
// 肚子上的電池放大一點，縮到 128 像素還看得到。
const wider = ([o, x, y], k = 0.16) => [[o[0] - (x[0] - o[0]) * k - (y[0] - o[0]) * k, o[1] - (x[1] - o[1]) * k - (y[1] - o[1]) * k], [x[0] + (x[0] - o[0]) * k - (y[0] - o[0]) * k, x[1] + (x[1] - o[1]) * k - (y[1] - o[1]) * k], [y[0] - (x[0] - o[0]) * k + (y[0] - o[0]) * k, y[1] - (x[1] - o[1]) * k + (y[1] - o[1]) * k]]
// 把平面的內容貼到每面螢幕上的矩陣。鏡頭有透視，四個角不會剛好是平行四邊形：取兩邊的平均，差的那一點由螢幕的框蓋住。
const onScreens = (seen, sizes) => {
  const half = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return Object.fromEntries(Object.entries(sizes).map(([name, [w, h]]) => {
    const [a, b, c, d] = seen[name]; const left = half(a, c), right = half(b, d), up = half(a, b), down = half(c, d), mid = half(left, right)
    const x = [(right[0] - left[0]) / w, (right[1] - left[1]) / w], y = [(down[0] - up[0]) / h, (down[1] - up[1]) / h]
    return [name, [...x, ...y, mid[0] - x[0] * w / 2 - y[0] * h / 2, mid[1] - x[1] * w / 2 - y[1] * h / 2].map(r)]
  }))
}
const timing = ({ ms, still = 0, loops = 0 }, n) => ({ still, loops, ms: Array.isArray(ms) ? ms : Array(n).fill(ms) })
;(async () => {
  fs.mkdirSync(out, { recursive: true }); const write = (name, body) => fs.writeFileSync(path.join(out, `${name}.ts`), HEAD + body)
  const report = await Promise.all(Object.entries(MOODS).filter(([kind]) => wanted(kind)).map(async ([kind, clip]) => {
    const files = framesOf(`mood-${kind}`); const belly = JSON.parse(fs.readFileSync(path.join(shots, `mood-${kind}.json`))); const { width } = await sharp(files[0]).metadata(); const said = []; let body = "import type { Reel } from '../robot'\n"
    const size = 208; const made = await strip(files, clip.sharp ?? SHARP, clip.sharp ?? SHARP, 62, 118_000, { soft: true })
    const matrix = belly.map(spots => { const [o, x, y] = (kind === 'type' ? spots : wider(spots)).map(([x, y]) => [x * size, y * size]); return [(x[0] - o[0]) / 100, (x[1] - o[1]) / 100, (y[0] - o[0]) / 56, (y[1] - o[1]) / 56, o[0], o[1]].map(r) })
    body += `\nexport const big: Reel = {\n  ...${JSON.stringify({ size, ...timing(clip, files.length), belly: matrix })},\n  image: '${made.image}',\n}\n`; said.push(`${kb(made.image)} q${made.q}`)
    write(kind, body); return `${kind}: ${said.join(', ')}`
  }))
  for (const [place, { ms, still, glass, isClear, room: front = ROOM.front }] of Object.entries(PLACES).filter(([place]) => wanted(place))) {
    const { yaw, steady, ...spots } = JSON.parse(fs.readFileSync(path.join(shots, `${place}.json`))); const photo = path.join(shots, `${place}.png`); let body = "import type { Strip } from '../stage'\n"
    const put = (name, note, value) => { body += `\n/** ${note} */\nexport const ${name} = ${value}\n` }
    if (isClear) {
      // 影子又大又模糊：另外存成很小的一張，放大後照樣平滑；家具那張就不用帶影子。
      const room = await sharp(photo).ensureAlpha().png().toBuffer(); const { width, height } = await sharp(room).metadata()
      const clean = await calm(room, 300); const set = await fit(() => sharp(clean), 80, ROOM.back, place); const shade = await shadow(room, width, height, 15)
      put('set', '沒有人的房間；牆和地板是透明的。', `'${set.image}'`); put('shade', '房間的影子，很小一張，放大來用。', `'${shade}'`); report.push(`${place} 背景 ${kb(set.image)} q${set.q}`)
    } else {
      const set = await fit(() => sharp(photo).removeAlpha(), 84, ROOM.back, place); put('set', '沒有人的背景。', `'${set.image}'`); report.push(`${place} 背景 ${kb(set.image)} q${set.q}`)
    }
    const { screens = {}, points } = Object.entries(spots).reduce((all, [name, spot]) => { if (glass?.[name]) all.screens[name] = spot; else all.points[name] = spot.map(one => one.map(n => Number(n.toFixed(1)))); return all }, { screens: {}, points: {} })
    if (glass) put('screens', '把平面的內容貼到每面螢幕上的矩陣。', JSON.stringify(onScreens(screens, glass)))
    put('spots', '會變的東西畫在畫面上的哪裡，見 art/ 裡這個環境的 places()。', `${JSON.stringify(points)} as const`)
    const reels = await Promise.all(Object.entries({ busy: { ms, still, count: yaw.length }, ...CLIPS }).map(async ([kind, clip]) => {
      const files = framesOf(`${place}-${kind}`); if (files.length !== clip.count) throw new Error(`${place}-${kind} 有 ${files.length} 格，應該是 ${clip.count} 格`)
      const { image, q, more } = await strip(files, CELL.width, CELL.height, 70, front, { holds: kind === 'busy' ? steady : [] })
      report.push(`${place} ${kind}: ${kb(image)} q${q}`)
      return `\nexport const ${kind}: Strip = {\n  ...${JSON.stringify({ width: 280, height: 214, ...timing(clip, files.length), ...more })},\n  image: '${image}',\n}\n`
    }))
    write(place, body + reels.join(''))
  }
  if (wanted('coffee')) {
  const coffee = await strip(framesOf('coffee'), 202, 280, 62, 60_000); write('coffee', `/** 十一格：從空杯到全滿。 */\nexport const coffee = '${coffee.image}'\n`)
  report.push(`coffee ${kb(coffee.image)} q${coffee.q}`)
  }
  console.log(report.join('\n'))
})()
