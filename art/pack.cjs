// 把 render.py 拍好的 PNG 壓成 AVIF 長條（同樣大小比 WebP 清楚很多，長寬都能放大一倍），寫成小工具能讀的檔案。
// 用法：node pack.cjs <PNG 資料夾> <輸出資料夾> [node_modules 位置]
const fs = require('node:fs'); const path = require('node:path')
const [shots, out] = process.argv.slice(2); const sharp = require(path.join(process.argv[4] ?? path.join(__dirname, 'node_modules'), 'sharp'))
const all = fs.readdirSync(shots); const framesOf = name => all.filter(f => f.startsWith(`${name}-`) && f.endsWith('.png')).sort().map(f => path.join(shots, f))
const BLINK = [4200, ...Array(8).fill(85)]
const MOODS = { idle: { ms: BLINK }, tired: { ms: 170, still: 4 }, think: { ms: 125, still: 3 }, type: { ms: 55, still: 9 }, read: { ms: 125, still: 2 }, team: { ms: 105, still: 3 }, wait: { ms: 80, still: 2 }, done: { ms: 72, loops: 3 }, oops: { ms: 115, still: 4 }, sleep: { ms: 1000 } }
const DESK = { busy: { ms: 55, still: 9 }, wait: { ms: 90, still: 1 }, calm: { ms: BLINK }, nap: { ms: 1000 }, cheer: { ms: 95, loops: 3, still: 4 } }
// 工作台上主角那一格的像素；畫面上佔 280×214，存兩倍大，Retina 螢幕才不會糊。
const CELL = { width: 560, height: 428 }
// 單人的每一格：畫面上最大 144，存這麼大放到 Retina 螢幕也夠。
const SHARP = 352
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
const strip = async (files, w, h, quality, limit, cut, soft = false) => {
  const wide = w * files.length; const raw = Buffer.alloc(wide * h * 4)
  await Promise.all(files.map(async (f, i) => {
    let one = sharp(f); if (cut) one = one.extract(cut)
    const cell = await bleed(await calm(await fade(await one.resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).png().toBuffer(), w, h, soft), soft ? 8 : 40))
    for (let y = 0; y < h; y++) cell.copy(raw, (y * wide + i * w) * 4, y * w * 4, (y + 1) * w * 4)
  }))
  // 放得進去的最高畫質；二分搜尋，不用一級一級試。
  const encode = async q => (await sharp(raw, { raw: { width: wide, height: h, channels: 4 } }).avif({ quality: q, effort: 5 }).toBuffer()).toString('base64')
  let low = 20, high = quality, best = { image: await encode(high), q: high }
  if (best.image.length <= limit) return best
  best = undefined
  while (low <= high) { const q = Math.floor((low + high) / 2); const image = await encode(q); if (image.length <= limit) { best = { image, q }; low = q + 1 } else high = q - 1 }
  if (best === undefined) throw new Error(`${files[0]}：畫質降到 20 還是超過 ${limit} 字`)
  return best
}
// 肚子上的數字放大一點，縮到 128 像素還看得到。
const wider = ([o, x, y], k = 0.16) => [[o[0] - (x[0] - o[0]) * k - (y[0] - o[0]) * k, o[1] - (x[1] - o[1]) * k - (y[1] - o[1]) * k], [x[0] + (x[0] - o[0]) * k - (y[0] - o[0]) * k, x[1] + (x[1] - o[1]) * k - (y[1] - o[1]) * k], [y[0] - (x[0] - o[0]) * k + (y[0] - o[0]) * k, y[1] - (x[1] - o[1]) * k + (y[1] - o[1]) * k]]
const timing = ({ ms, still = 0, loops = 0 }, n) => ({ still, loops, ms: Array.isArray(ms) ? ms : Array(n).fill(ms) })
;(async () => {
  fs.mkdirSync(out, { recursive: true }); const write = (name, body) => fs.writeFileSync(path.join(out, `${name}.ts`), HEAD + body)
  const report = await Promise.all(Object.entries(MOODS).map(async ([kind, clip]) => {
    const files = framesOf(`mood-${kind}`); const belly = JSON.parse(fs.readFileSync(path.join(shots, `mood-${kind}.json`))); const { width } = await sharp(files[0]).metadata(); const said = []; let body = "import type { Reel } from '../robot'\n"
    const size = 208; const made = await strip(files, SHARP, SHARP, 62, 118_000, undefined, true)
    const matrix = belly.map(spots => { const [o, x, y] = (kind === 'type' ? spots : wider(spots)).map(([x, y]) => [x * size, y * size]); return [(x[0] - o[0]) / 100, (x[1] - o[1]) / 100, (y[0] - o[0]) / 56, (y[1] - o[1]) / 56, o[0], o[1]].map(r) })
    body += `\nexport const big: Reel = {\n  ...${JSON.stringify({ size, ...timing(clip, files.length), belly: matrix })},\n  image: '${made.image}',\n}\n`; said.push(`${kb(made.image)} q${made.q}`)
    write(kind, body); return `${kind}: ${said.join(', ')}`
  }))
  // 房間的影子又大又模糊：另外存成很小的一張，放大後照樣平滑；家具那張就不用帶影子。
  const room = await sharp(path.join(shots, 'set.png')).resize(1200, 500, { fit: 'fill' }).png().toBuffer()
  const set = await sharp(await calm(room, 300)).avif({ quality: 48, effort: 7 }).toBuffer()
  const shade = await shadow(room, 1200, 500, 10)
  const seen = JSON.parse(fs.readFileSync(path.join(shots, 'set.json')))
  const screens = Object.fromEntries(Object.entries(GLASS).map(([name, [w, h]]) => { const [o, x, y] = seen[name]; return [name, [(x[0] - o[0]) / w, (x[1] - o[1]) / w, (y[0] - o[0]) / h, (y[1] - o[1]) / h, o[0], o[1]].map(r)] }))
  let desk = `import type { Strip } from '../scenery'\n\n/** 沒有人的工作台。 */\nexport const set = '${set.toString('base64')}'\n\n/** 房間的影子，很小一張，放大來用。 */\nexport const shade = '${shade}'\n\n/** 把平面的內容貼到每面螢幕上的矩陣。 */\nexport const screens = ${JSON.stringify(screens)}\n`
  report.push(`set ${kb(set.toString('base64'))}, shade ${kb(shade)}`)
  for (const [kind, clip] of Object.entries(DESK)) { const files = framesOf(`desk-${kind}`); const { image, q } = await strip(files, CELL.width, CELL.height, 62, 95_000); report.push(`desk ${kind}: ${kb(image)} q${q}`); desk += `\nexport const ${kind}: Strip = {\n  ...${JSON.stringify({ width: 280, height: 214, ...timing(clip, files.length) })},\n  image: '${image}',\n}\n` }
  write('desk', desk)
  const coffee = await strip(framesOf('coffee'), 202, 280, 62, 60_000); write('coffee', `/** 十一格：從空杯到全滿。 */\nexport const coffee = '${coffee.image}'\n`)
  report.push(`coffee ${kb(coffee.image)} q${coffee.q}`)
  console.log(report.join('\n'))
})()
