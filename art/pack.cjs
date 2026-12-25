// 把 render.py 拍好的 PNG 壓成 AVIF 長條（同樣大小比 WebP 清楚很多，長寬都能放大一倍），寫成小工具能讀的檔案。
// 用法：node pack.cjs <PNG 資料夾> <輸出資料夾> [node_modules 位置] [只做哪幾段，例如 desk 或 idle,think]
const fs = require('node:fs'); const path = require('node:path')
const [shots, out] = process.argv.slice(2); const sharp = require(path.join(process.argv[4] ?? path.join(__dirname, 'node_modules'), 'sharp'))
const only = process.argv[5]?.split(','); const wanted = name => only === undefined || only.includes(name)
const all = fs.readdirSync(shots); const framesOf = name => all.filter(f => f.startsWith(`${name}-`) && f.endsWith('.png')).sort().map(f => path.join(shots, f))
const BLINK = [4200, ...Array(13).fill(52)]
// 每段的格數在 render.py 的 MOODS 和 OFFICE；這裡是一格幾毫秒，乘起來就是一輪多久。
const MOODS = { idle: { ms: BLINK }, tired: { ms: 96, still: 7 }, think: { ms: 62, still: 6 }, type: { ms: 40, still: 15, sharp: 288 }, read: { ms: 62, still: 4 }, team: { ms: 52, still: 6 }, wait: { ms: 46, still: 3 }, done: { ms: 43, loops: 3 }, oops: { ms: 58, still: 8 }, sleep: { ms: 1000 } }
const DESK = { busy: { ms: 40, still: 15 }, wait: { ms: 66, still: 2 }, calm: { ms: BLINK }, nap: { ms: 1000 }, cheer: { ms: 48, loops: 3, still: 8 } }
// 工作台上主角那一格的像素；畫面上佔 280×214，存 1.6 倍，面板在 Retina 螢幕上剛好一點對一點。
const CELL = { width: 448, height: 342 }
// 單人的每一格：畫面上最大 144，存這麼大放到 Retina 螢幕也夠。
const SHARP = 320
// 每面螢幕的平面大小，跟 hooks/scenery.ts 的 GLASS 一致。
const GLASS = { wide_left: [200, 101], wide_right: [200, 101], tablet: [96, 68], phone: [42, 80], rack: [66, 140] }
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
// 打字的時候身體不動，只有手在敲：身體存一張，每格只留跟身體不一樣的地方（手和手的影子），省下來的空間拿去提高畫質。
const HOLDS = { front: [0, 1, 2, 3, 4, 5], left: [13, 14, 15, 16, 17], right: [26, 27, 28, 29, 30] }
const armsOnly = async (full, body, w, h) => {
  const [a, b] = await Promise.all([full, body].map(png => sharp(png).ensureAlpha().raw().toBuffer())); const out = Buffer.alloc(w * h * 4)
  // 差異先抹勻再判斷，算圖的細小雜訊才不會被當成手。
  const gap = Buffer.from(Uint8Array.from({ length: w * h }, (_, i) => Math.min(255, Math.max(...[0, 1, 2].map(c => Math.abs(a[i * 4 + c] * a[i * 4 + 3] - b[i * 4 + c] * b[i * 4 + 3]) / 255), Math.abs(a[i * 4 + 3] - b[i * 4 + 3])) * 4)))
  const soft = await sharp(gap, { raw: { width: w, height: h, channels: 1 } }).blur(1.2).extractChannel(0).raw().toBuffer()
  for (let i = 0; i < w * h; i++) {
    const p = i * 4, A = a[p + 3] / 255, B = b[p + 3] / 255
    // 疊回身體上要剛好等於原圖：不透明的身體上用遮罩，其他地方照透明度反推。
    const mask = Math.min(1, Math.max(0, (soft[i] / 4 - 4) / 7)); const alpha = Math.min(1, Math.max(B > 0.98 ? mask : 0, B < 1 ? 1 - (1 - A) / (1 - B) : 0))
    if (alpha < 0.02) continue
    for (let c = 0; c < 3; c++) out[p + c] = Math.max(0, Math.min(255, (a[p + c] * A - (1 - alpha) * b[p + c] * B) / alpha))
    out[p + 3] = Math.round(alpha * 255)
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
}
const strip = async (files, w, h, quality, limit, cut, soft = false, bodies = []) => {
  const read = async f => { let one = sharp(f); if (cut) one = one.extract(cut); return calm(await fade(await one.resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).png().toBuffer(), w, h, soft), soft ? 8 : 40) }
  const still = await Promise.all(bodies.map(read)); const holds = bodies.length > 0 ? Object.values(HOLDS) : []
  const cells = [...await Promise.all(files.map(async (f, i) => { const at = holds.findIndex(frames => frames.includes(i)); const full = await read(f); return at < 0 ? full : armsOnly(full, still[at], w, h) })), ...still]
  // 一列放不下就換列；一張圖最寬 16,384 點。
  const columns = Math.min(cells.length, Math.floor(16_000 / w)); const wide = w * columns, tall = h * Math.ceil(cells.length / columns); const raw = Buffer.alloc(wide * tall * 4)
  await Promise.all(cells.map(async (png, i) => {
    const cell = await bleed(png); const left = (i % columns) * w, top = Math.floor(i / columns) * h
    for (let y = 0; y < h; y++) cell.copy(raw, ((top + y) * wide + left) * 4, y * w * 4, (y + 1) * w * 4)
  }))
  const body = holds.length > 0 && { columns, body: files.map((_, i) => { const at = holds.findIndex(frames => frames.includes(i)); return at < 0 ? -1 : files.length + at }) }
  // 放得進去的最高畫質；二分搜尋，不用一級一級試。
  const encode = async q => (await sharp(raw, { raw: { width: wide, height: tall, channels: 4 } }).avif({ quality: q, effort: 4 }).toBuffer()).toString('base64')
  let low = 20, high = quality, best = { image: await encode(high), q: high, body }
  if (best.image.length <= limit) return best
  best = undefined
  while (low <= high) { const q = Math.floor((low + high) / 2); const image = await encode(q); if (image.length <= limit) { best = { image, q, body }; low = q + 1 } else high = q - 1 }
  if (best === undefined) throw new Error(`${files[0]}：畫質降到 20 還是超過 ${limit} 字`)
  return best
}
// 肚子上的數字放大一點，縮到 128 像素還看得到。
const wider = ([o, x, y], k = 0.16) => [[o[0] - (x[0] - o[0]) * k - (y[0] - o[0]) * k, o[1] - (x[1] - o[1]) * k - (y[1] - o[1]) * k], [x[0] + (x[0] - o[0]) * k - (y[0] - o[0]) * k, x[1] + (x[1] - o[1]) * k - (y[1] - o[1]) * k], [y[0] - (x[0] - o[0]) * k + (y[0] - o[0]) * k, y[1] - (x[1] - o[1]) * k + (y[1] - o[1]) * k]]
const timing = ({ ms, still = 0, loops = 0 }, n) => ({ still, loops, ms: Array.isArray(ms) ? ms : Array(n).fill(ms) })
;(async () => {
  fs.mkdirSync(out, { recursive: true }); const write = (name, body) => fs.writeFileSync(path.join(out, `${name}.ts`), HEAD + body)
  const report = await Promise.all(Object.entries(MOODS).filter(([kind]) => wanted(kind)).map(async ([kind, clip]) => {
    const files = framesOf(`mood-${kind}`); const belly = JSON.parse(fs.readFileSync(path.join(shots, `mood-${kind}.json`))); const { width } = await sharp(files[0]).metadata(); const said = []; let body = "import type { Reel } from '../robot'\n"
    const size = 208; const made = await strip(files, clip.sharp ?? SHARP, clip.sharp ?? SHARP, 62, 118_000, undefined, true)
    const matrix = belly.map(spots => { const [o, x, y] = (kind === 'type' ? spots : wider(spots)).map(([x, y]) => [x * size, y * size]); return [(x[0] - o[0]) / 100, (x[1] - o[1]) / 100, (y[0] - o[0]) / 56, (y[1] - o[1]) / 56, o[0], o[1]].map(r) })
    body += `\nexport const big: Reel = {\n  ...${JSON.stringify({ size, ...timing(clip, files.length), belly: matrix })},\n  image: '${made.image}',\n}\n`; said.push(`${kb(made.image)} q${made.q}`)
    write(kind, body); return `${kind}: ${said.join(', ')}`
  }))
  if (wanted('desk')) {
  // 房間的影子又大又模糊：另外存成很小的一張，放大後照樣平滑；家具那張就不用帶影子。
  const room = await sharp(path.join(shots, 'set.png')).resize(1200, 500, { fit: 'fill' }).png().toBuffer()
  const set = await sharp(await calm(room, 300)).avif({ quality: 48, effort: 7 }).toBuffer()
  const shade = await shadow(room, 1200, 500, 10)
  const seen = JSON.parse(fs.readFileSync(path.join(shots, 'set.json')))
  const screens = Object.fromEntries(Object.entries(GLASS).map(([name, [w, h]]) => { const [o, x, y] = seen[name]; return [name, [(x[0] - o[0]) / w, (x[1] - o[1]) / w, (y[0] - o[0]) / h, (y[1] - o[1]) / h, o[0], o[1]].map(r)] }))
  let desk = `import type { Strip } from '../scenery'\n\n/** 沒有人的工作台。 */\nexport const set = '${set.toString('base64')}'\n\n/** 房間的影子，很小一張，放大來用。 */\nexport const shade = '${shade}'\n\n/** 把平面的內容貼到每面螢幕上的矩陣。 */\nexport const screens = ${JSON.stringify(screens)}\n`
  report.push(`set ${kb(set.toString('base64'))}, shade ${kb(shade)}`)
  for (const [kind, clip] of Object.entries(DESK)) { const files = framesOf(`desk-${kind}`); const { image, q, body } = await strip(files, CELL.width, CELL.height, 62, kind === 'busy' ? 96_000 : 95_000, undefined, false, kind === 'busy' ? framesOf('desk-body') : []); report.push(`desk ${kind}: ${kb(image)} q${q}`); desk += `\nexport const ${kind}: Strip = {\n  ...${JSON.stringify({ width: 280, height: 214, ...timing(clip, files.length), ...body })},\n  image: '${image}',\n}\n` }
  write('desk', desk)
  }
  if (wanted('coffee')) {
  const coffee = await strip(framesOf('coffee'), 202, 280, 62, 60_000); write('coffee', `/** 十一格：從空杯到全滿。 */\nexport const coffee = '${coffee.image}'\n`)
  report.push(`coffee ${kb(coffee.image)} q${coffee.q}`)
  }
  console.log(report.join('\n'))
})()
